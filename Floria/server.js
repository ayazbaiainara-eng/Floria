// Сервер магазина. Запуск: node server.js, затем откройте http://localhost:3000
// Забыли пароль админа: остановите сервер и выполните node server.js --reset-admin
// Всё хранится в папке data: db.json (товары, заказы, настройки) и uploads (фото).

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { promisify } = require("node:util");
const seed = require("./seed.js");

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "127.0.0.1"; // сайт виден только на этом компьютере
const PUBLIC = path.join(__dirname, "public");
const DATA = process.env.DATA_DIR || path.join(__dirname, "data");
const UPLOADS = path.join(DATA, "uploads");
const DB_FILE = path.join(DATA, "db.json");

const CATEGORIES = { mix: "Букеты", mono: "Монобукеты", pot: "В горшках" };
const TIMES = ["9:00–12:00", "12:00–15:00", "15:00–18:00", "18:00–21:00"];
const STATUSES = ["new", "assembling", "delivering", "done", "cancelled"];
// Цветы, которые админ отмечает у товара, а клиент выбирает в фильтре
const FLOWERS = [
  "Розы", "Кустовые розы", "Пионовидные розы", "Пионы", "Тюльпаны", "Хризантемы", "Гортензии", "Эустомы", "Ранункулюсы",
  "Гвоздики", "Лилии", "Орхидеи", "Альстромерии", "Ромашки", "Подсолнухи", "Ирисы", "Каллы", "Гипсофила", "Лаванда", "Эвкалипт",
];
const COLORS = ["#F9C6D8", "#BFDDF2", "#FFE08A", "#CFE5C4"];

/* ---------- Хранилище ---------- */

fs.mkdirSync(UPLOADS, { recursive: true });
const db = fs.existsSync(DB_FILE)
  ? JSON.parse(fs.readFileSync(DB_FILE, "utf8"))
  : { admin: null, nextOrder: 1001, orders: [], ...structuredClone(seed) };

// Дополняем базу, созданную прошлой версией сайта
const STEM_FLOWERS = {
  rose: "Розы", peony: "Пионы", tulip: "Тюльпаны", daisy: "Ромашки",
  sunflower: "Подсолнухи", lavender: "Лаванда", eucalyptus: "Эвкалипт",
};
db.settings.cities ??= [db.settings.city || "Астана", ...seed.settings.cities].filter((c, i, all) => all.indexOf(c) === i);
db.settings.whatsapp ??= "";
delete db.settings.city;
for (const p of db.products) p.flowers ??= Object.keys(p.stems || {}).map((t) => STEM_FLOWERS[t]);

function save() {
  // Сначала пишем во временный файл, чтобы сбой не испортил базу
  fs.writeFileSync(`${DB_FILE}.tmp`, JSON.stringify(db, null, 2));
  fs.renameSync(`${DB_FILE}.tmp`, DB_FILE);
}

if (process.argv.includes("--reset-admin")) {
  db.admin = null;
  save();
  console.log("Вход сброшен. Запустите node server.js и задайте новый пароль на странице /admin");
  process.exit();
}
save();

function deletePhoto(url) {
  if (url) fs.rmSync(path.join(UPLOADS, path.basename(url)), { force: true });
}

/* ---------- Помощники ---------- */

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (message, status = 400) => { throw new HttpError(status, message); };

function text(value, label, max, required = true) {
  const s = typeof value === "string" ? value.trim() : "";
  if (required && !s) fail(`Заполните поле «${label}»`);
  if (s.length > max) fail(`Поле «${label}» длиннее ${max} символов`);
  return s;
}

function amount(value, label, min = 0) {
  if (!Number.isInteger(value) || value < min || value > 10_000_000) fail(`Проверьте поле «${label}»: нужно целое число от ${min}`);
  return value;
}

function photoUrl(value) {
  if (!value) return "";
  if (!/^\/uploads\/[0-9a-f]{32}\.(jpg|png|webp)$/.test(value) || !fs.existsSync(path.join(UPLOADS, path.basename(value)))) {
    fail("Фото не найдено, загрузите его ещё раз");
  }
  return value;
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail("Файл слишком большой", 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  if (!/^application\/json/.test(req.headers["content-type"] || "")) fail("Нужен JSON", 415);
  let data;
  try { data = JSON.parse((await readBody(req, 100_000)).toString("utf8")); }
  catch (e) { if (e instanceof HttpError) throw e; fail("Неверный JSON"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("Неверный запрос");
  return data;
}

// Не больше max попыток за окно времени
const attempts = new Map();
function limit(key, max, minutes) {
  const now = Date.now();
  if (attempts.size > 5000) for (const [k, a] of attempts) if (a.until < now) attempts.delete(k);
  let entry = attempts.get(key);
  if (!entry || entry.until < now) attempts.set(key, entry = { count: 0, until: now + minutes * 60_000 });
  if (++entry.count > max) fail("Слишком много попыток. Попробуйте через несколько минут.", 429);
}

const localDate = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

/* ---------- Вход администратора ---------- */

const scrypt = promisify(crypto.scrypt);
const sessions = new Map(); // токен -> срок действия
const SESSION_MS = 12 * 60 * 60 * 1000;

const sessionToken = (req) => /(?:^|;\s*)session=([0-9a-f]{64})/.exec(req.headers.cookie || "")?.[1];

function isAdmin(req) {
  const token = sessionToken(req);
  const expires = token && sessions.get(token);
  if (expires && expires > Date.now()) return true;
  sessions.delete(token);
  return false;
}

function startSession(res) {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, Date.now() + SESSION_MS);
  res.setHeader("Set-Cookie", `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`);
}

// Первый пароль можно задать только с этого же компьютера
function isLocal(req) {
  const ip = req.socket.remoteAddress;
  const host = (req.headers.host || "").replace(/:\d+$/, "");
  return ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip) && ["localhost", "127.0.0.1"].includes(host);
}

async function setupAdmin(req, res) {
  if (db.admin) fail("Администратор уже создан", 409);
  if (!isLocal(req)) fail("Пароль задаётся на компьютере, где запущен сервер", 403);
  const body = await readJson(req);
  const login = text(body.login, "Логин", 50);
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8 || password.length > 200) fail("Пароль должен быть не короче 8 символов");
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)).toString("hex");
  if (db.admin) fail("Администратор уже создан", 409);
  db.admin = { login, salt, hash }; // сам пароль не хранится
  save();
  startSession(res);
}

async function login(req, res) {
  limit(`login:${req.socket.remoteAddress}`, 10, 10);
  const body = await readJson(req);
  if (!db.admin) fail("Администратор ещё не создан", 409);
  const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
  const hash = await scrypt(password, db.admin.salt, 64);
  const passwordOk = crypto.timingSafeEqual(hash, Buffer.from(db.admin.hash, "hex"));
  if (!passwordOk || String(body.login).trim() !== db.admin.login) fail("Неверный логин или пароль", 401);
  attempts.delete(`login:${req.socket.remoteAddress}`);
  startSession(res);
}

/* ---------- Магазин ---------- */

function shopData() {
  const { kaspiLink, kaspiQr, ...settings } = db.settings;
  return { settings, stems: db.stems, categories: CATEGORIES, times: TIMES, products: db.products.filter((p) => p.visible) };
}

// Цены всегда считает сервер, чтобы их нельзя было подменить в браузере
function orderLine(key, qty) {
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) fail("Проверьте количество в корзине");
  if (!key.startsWith("custom:")) {
    const p = db.products.find((x) => x.id === key && x.visible);
    if (!p) fail("Одного из товаров больше нет в продаже. Обновите страницу.", 409);
    return { name: p.name, text: p.text, price: p.price, qty };
  }
  let counts;
  try { counts = JSON.parse(key.slice(7)); } catch { /* проверка ниже */ }
  const entries = Object.entries(counts || {});
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  const valid = entries.length && total <= db.settings.maxStems &&
    entries.every(([t, n]) => Object.hasOwn(db.stems, t) && Number.isInteger(n) && n > 0);
  if (!valid) fail("Не получилось прочитать состав вашего букета. Соберите его заново.");
  return {
    name: "Букет из конструктора",
    text: entries.map(([t, n]) => `${db.stems[t].name.toLowerCase()} ${n}`).join(", "),
    price: entries.reduce((sum, [t, n]) => sum + db.stems[t].price * n, 0),
    qty,
  };
}

function createOrder(body) {
  const cart = Object.entries(body.items && typeof body.items === "object" ? body.items : {});
  if (!cart.length) fail("Корзина пуста");
  if (cart.length > 50) fail("Слишком много позиций в корзине");
  const items = cart.map(([key, qty]) => orderLine(key, qty));

  if (!db.settings.cities.includes(body.city)) fail("В этот город больше не доставляем. Обновите страницу и выберите другой.", 409);

  const phone = text(body.phone, "Телефон", 30);
  const digits = phone.replace(/\D/g, "").length;
  if (digits < 10 || digits > 15) fail("Введите номер телефона полностью");

  const now = new Date();
  const date = text(body.date, "Дата", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || date < localDate(now)) fail("Выберите другую дату доставки");
  if (!TIMES.includes(body.time)) fail("Выберите время доставки");
  if (date === localDate(now) && parseInt(body.time, 10) <= now.getHours()) fail("Это время уже прошло, выберите другое");

  const goods = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const delivery = goods >= db.settings.freeDeliveryFrom ? 0 : db.settings.deliveryPrice;
  if (body.total !== goods + delivery) fail("Цены изменились. Обновите страницу и проверьте корзину.", 409);

  const order = {
    number: db.nextOrder,
    token: crypto.randomBytes(16).toString("hex"), // по нему клиент видит только свой заказ
    createdAt: now.toISOString(),
    name: text(body.name, "Имя", 100),
    phone,
    city: body.city,
    address: text(body.address, "Адрес доставки", 300),
    date,
    time: body.time,
    card: text(body.card, "Текст открытки", 200, false),
    items, delivery, total: goods + delivery,
    payment: "waiting", // waiting -> claimed (клиент сказал, что оплатил) -> paid (админ проверил)
    status: "new",
  };
  db.nextOrder++;
  db.orders.unshift(order);
  save();
  return order;
}

const orderForClient = (o) => ({
  number: o.number, token: o.token, date: o.date, time: o.time, total: o.total,
  payment: o.payment, status: o.status,
  kaspiLink: db.settings.kaspiLink, kaspiQr: db.settings.kaspiQr,
});

/* ---------- Действия администратора ---------- */

function productFrom(body, old) {
  const product = {
    ...old,
    name: text(body.name, "Название", 80),
    text: text(body.text, "Описание", 500),
    price: amount(body.price, "Цена", 1),
    category: Object.hasOwn(CATEGORIES, body.category) ? body.category : fail("Выберите категорию"),
    color: COLORS.includes(body.color) ? body.color : old?.color || COLORS[0],
    photo: photoUrl(body.photo),
    flowers: FLOWERS.filter((f) => Array.isArray(body.flowers) && body.flowers.includes(f)),
    visible: body.visible !== false,
  };
  if (!product.photo && !product.stems) fail("Добавьте фото");
  return product;
}

async function savePhoto(req) {
  const file = await readBody(req, 8 * 1024 * 1024);
  // Тип определяем по содержимому, а не по имени файла
  const ext =
    file.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "jpg" :
    file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "png" :
    file.toString("latin1", 0, 4) === "RIFF" && file.toString("latin1", 8, 12) === "WEBP" ? "webp" :
    fail("Подходят фото JPG, PNG или WebP");
  const name = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS, name), file);
  return { url: `/uploads/${name}` };
}

function saveSettings(body) {
  const kaspiLink = text(body.kaspiLink, "Ссылка Kaspi Pay", 500, false);
  if (kaspiLink) {
    let url;
    try { url = new URL(kaspiLink); } catch { /* проверка ниже */ }
    if (url?.protocol !== "https:" || !/(^|\.)kaspi\.kz$/.test(url.hostname)) {
      fail("Ссылка Kaspi Pay должна начинаться с https:// и вести на сайт kaspi.kz");
    }
  }
  // Номер WhatsApp храним только цифрами: 8 700 … и 700 … превращаем в 7700…
  let whatsapp = text(body.whatsapp, "Номер WhatsApp", 30, false).replace(/\D/g, "");
  if (whatsapp.length === 11 && whatsapp[0] === "8") whatsapp = `7${whatsapp.slice(1)}`;
  if (whatsapp.length === 10) whatsapp = `7${whatsapp}`;
  if (whatsapp && (whatsapp.length < 11 || whatsapp.length > 15)) fail("Введите номер WhatsApp полностью, например +7 700 000 00 00");

  const cities = [...new Set(text(body.cities, "Города", 1000).split(",").map((c) => c.trim()).filter(Boolean))];
  if (!cities.length) fail("Укажите хотя бы один город");
  const prices = Object.fromEntries(Object.entries(db.stems).map(([t, s]) => [t, amount(body.stems?.[t], s.name, 1)]));
  const settings = {
    ...db.settings,
    kaspiLink,
    kaspiQr: photoUrl(body.kaspiQr),
    deliveryPrice: amount(body.deliveryPrice, "Цена доставки"),
    freeDeliveryFrom: amount(body.freeDeliveryFrom, "Бесплатная доставка от"),
    cities,
    whatsapp,
    address: text(body.address, "Адрес магазина", 200, false),
    phone: text(body.phone, "Телефон магазина", 30, false),
    email: text(body.email, "Почта", 100, false),
  };
  const oldQr = db.settings.kaspiQr;
  db.settings = settings;
  for (const [t, price] of Object.entries(prices)) db.stems[t].price = price;
  save();
  if (oldQr !== settings.kaspiQr) deletePhoto(oldQr);
}

/* ---------- Маршруты ---------- */

async function api(req, res, route) {
  const is = (method, pattern) => req.method === method && new RegExp(`^${pattern}$`).exec(route);
  let m;

  if (is("GET", "shop")) return shopData();
  if (is("POST", "orders")) {
    limit(`order:${req.socket.remoteAddress}`, 30, 10);
    return orderForClient(createOrder(await readJson(req)));
  }
  if ((m = is("GET", "orders/([0-9a-f]{32})") || is("POST", "orders/([0-9a-f]{32})/claim"))) {
    const order = db.orders.find((o) => o.token === m[1]) || fail("Заказ не найден", 404);
    if (req.method === "POST" && order.payment === "waiting" && order.status !== "cancelled") {
      order.payment = "claimed";
      save();
    }
    return orderForClient(order);
  }

  if (is("GET", "session")) return { admin: isAdmin(req), needsSetup: !db.admin };
  if (is("POST", "setup")) return void (await setupAdmin(req, res));
  if (is("POST", "login")) return void (await login(req, res));
  if (is("POST", "logout")) {
    sessions.delete(sessionToken(req));
    res.setHeader("Set-Cookie", "session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
    return;
  }

  // Всё, что ниже, доступно только после входа
  if (!route.startsWith("admin/")) fail("Не найдено", 404);
  if (!isAdmin(req)) fail("Войдите как администратор", 401);

  if (is("GET", "admin/data")) {
    return { products: db.products, settings: db.settings, stems: db.stems, categories: CATEGORIES, colors: COLORS, flowers: FLOWERS };
  }
  if (is("GET", "admin/orders")) return db.orders;
  if (is("POST", "admin/photos")) return savePhoto(req);
  if (is("PUT", "admin/settings")) return saveSettings(await readJson(req));

  if (is("POST", "admin/products")) {
    db.products.unshift({ id: crypto.randomUUID(), ...productFrom(await readJson(req)) });
    return save();
  }
  if ((m = is("PUT", "admin/products/([\\w-]+)"))) {
    const body = await readJson(req);
    const index = db.products.findIndex((p) => p.id === m[1]);
    if (index < 0) fail("Товар не найден", 404);
    const old = db.products[index];
    db.products[index] = productFrom(body, old);
    save();
    if (old.photo !== db.products[index].photo) deletePhoto(old.photo);
    return;
  }
  if ((m = is("DELETE", "admin/products/([\\w-]+)"))) {
    const index = db.products.findIndex((p) => p.id === m[1]);
    if (index < 0) fail("Товар не найден", 404);
    const [removed] = db.products.splice(index, 1);
    save();
    return deletePhoto(removed.photo);
  }
  if ((m = is("PUT", "admin/orders/(\\d+)"))) {
    const body = await readJson(req);
    const order = db.orders.find((o) => o.number === Number(m[1])) || fail("Заказ не найден", 404);
    if (body.status !== undefined && !STATUSES.includes(body.status)) fail("Неизвестный статус");
    if (body.payment !== undefined && !["waiting", "paid"].includes(body.payment)) fail("Неизвестный статус оплаты");
    if (body.status) order.status = body.status;
    if (body.payment) order.payment = body.payment;
    return save();
  }
  fail("Не найдено", 404);
}

const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
};

function sendFile(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") fail("Не найдено", 404);
  const isUpload = pathname.startsWith("/uploads/");
  const root = isUpload ? UPLOADS : PUBLIC;
  const name = { "/": "/index.html", "/admin": "/admin.html" }[pathname] || (isUpload ? pathname.slice(8) : pathname);
  const file = path.join(root, name);
  const type = TYPES[path.extname(file)];
  if (!file.startsWith(root + path.sep) || !type || !fs.existsSync(file)) fail("Страница не найдена", 404);
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
  res.end(req.method === "HEAD" ? undefined : fs.readFileSync(file));
}

const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; " +
    "img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  try {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { fail("Неверный адрес"); }
    if (!pathname.startsWith("/api/")) return sendFile(req, res, pathname);

    // Чужие сайты не могут отправлять запросы от имени администратора
    const { origin, host } = req.headers;
    if (origin && req.method !== "GET" && origin.replace(/^https?:\/\//, "") !== host) fail("Запрос с другого сайта", 403);

    const result = await api(req, res, pathname.slice(5));
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(result ?? { ok: true }));
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    if (res.headersSent) return res.destroy();
    res.writeHead(e.status || 500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: e instanceof HttpError ? e.message : "Ошибка сервера. Попробуйте ещё раз." }));
  }
});

// С флагом --open сервер сам открывает сайт в браузере (так его запускают start.bat и VS Code)
const SITE = `http://localhost:${PORT}`;
function openBrowser() {
  if (!process.argv.includes("--open")) return;
  const [command, ...args] =
    process.platform === "win32" ? ["explorer.exe", SITE] :
    process.platform === "darwin" ? ["open", SITE] : ["xdg-open", SITE];
  spawn(command, args, { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
}

server.on("error", async (e) => {
  if (e.code !== "EADDRINUSE") { console.error(e); process.exit(1); }
  // Порт занят: если это уже запущенный магазин, просто открываем его
  const running = await fetch(`${SITE}/api/session`).then((r) => r.json()).then((d) => "needsSetup" in d).catch(() => false);
  if (!running) { console.error(`Порт ${PORT} занят другой программой. Закройте её и запустите магазин снова.`); process.exit(1); }
  console.log(`Магазин уже запущен: ${SITE}`);
  openBrowser();
});
server.listen(PORT, HOST, () => {
  console.log(`Магазин:  ${SITE}`);
  console.log(`Админка:  ${SITE}/admin`);
  console.log("Чтобы остановить, нажмите Ctrl+C");
  openBrowser();
});
