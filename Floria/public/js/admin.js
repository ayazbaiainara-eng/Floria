// Админка: вход, заказы, товары, настройки.

const STATUSES = { new: "Новый", assembling: "Собираем", delivering: "В доставке", done: "Доставлен", cancelled: "Отменён" };
const PAYMENTS = { waiting: "Не оплачен", claimed: "Клиент оплатил, проверьте", paid: "Оплачен" };

let data = null; // товары и настройки
let orders = [];

// Если сессия закончилась, возвращаем на страницу входа
async function adminApi(method, route, body) {
  try {
    return await api(method, `admin/${route}`, body);
  } catch (error) {
    if (error.status === 401) {
      if ($("productDialog").open) $("productDialog").close();
      showLogin(false);
    }
    throw error;
  }
}

/* ---------- Вход ---------- */

let setup = false;

function showLogin(needsSetup) {
  setup = needsSetup;
  data = null;
  $("adminView").hidden = true;
  $("loginView").hidden = false;
  $("loginTitle").textContent = setup ? "Создайте администратора" : "Вход в админку";
  $("loginButton").textContent = setup ? "Создать и войти" : "Войти";
  $("setupHint").hidden = $("repeatField").hidden = !setup;
  const { password, repeat } = $("loginForm").elements;
  password.autocomplete = setup ? "new-password" : "current-password";
  password.minLength = setup ? 8 : 0;
  repeat.required = setup;
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { login, password, repeat } = e.target.elements;
  $("loginError").textContent = "";
  if (setup && password.value !== repeat.value) {
    $("loginError").textContent = "Пароли не совпадают";
    return;
  }
  $("loginButton").disabled = true;
  try {
    await api("POST", setup ? "setup" : "login", { login: login.value, password: password.value });
    e.target.reset();
    await openAdmin();
  } catch (error) {
    $("loginError").textContent = error.message;
  } finally {
    $("loginButton").disabled = false;
  }
});

$("logout").addEventListener("click", async () => {
  try { await api("POST", "logout"); showLogin(false); } catch (error) { toast(error.message); }
});

async function openAdmin() {
  await loadData();
  await loadOrders();
  fillSettings();
  $("loginView").hidden = true;
  $("adminView").hidden = false;
  showTab("orders");
}

async function loadData() {
  data = await adminApi("GET", "data");
  renderProducts();
  $("whatsappWarning").hidden = Boolean(data.settings.whatsapp);
  $("kaspiWarning").hidden = Boolean(data.settings.kaspiLink || data.settings.kaspiQr);
}

function showTab(tab) {
  for (const name of ["orders", "products", "settings"]) $(name).hidden = name !== tab;
  document.querySelectorAll("[data-tab]").forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
}
$("tabs").addEventListener("click", (e) => {
  const button = e.target.closest("[data-tab]");
  if (button) showTab(button.dataset.tab);
});

/* ---------- Заказы ---------- */

async function loadOrders() {
  const fresh = await adminApi("GET", "orders");
  if (JSON.stringify(fresh) === JSON.stringify(orders) && $("orderList").children.length) return;
  orders = fresh;
  const newOnes = orders.filter((o) => o.status === "new").length;
  $("newCount").hidden = !newOnes;
  $("newCount").textContent = newOnes;
  $("orderList").innerHTML = orders.map((o) => `
    <li class="order-row ${["done", "cancelled"].includes(o.status) ? "is-closed" : ""}">
      <div>
        <h2>Заказ ${o.number}, ${money(o.total)}</h2>
        <p><span class="pay pay-${o.payment}">${PAYMENTS[o.payment]}</span></p>
        <p>Оформлен ${new Date(o.createdAt).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
        <p>Доставить ${longDate(o.date)}, ${esc(o.time)}</p>
      </div>
      <div>
        ${o.items.map((i) => `<p><strong>${esc(i.name)}, ${i.qty} шт.</strong> ${esc(i.text)}</p>`).join("")}
        <p class="card-text">${esc(o.name)}, <a href="tel:${esc(o.phone.replace(/[^\d+]/g, ""))}">${esc(o.phone)}</a><br>${o.city ? `${esc(o.city)}, ` : ""}${esc(o.address)}</p>
        ${o.card ? `<p class="card-text">Открытка: «${esc(o.card)}»</p>` : ""}
      </div>
      <div class="order-actions">
        <label>Статус
          <select data-status="${o.number}">
            ${Object.entries(STATUSES).map(([k, name]) => `<option value="${k}" ${k === o.status ? "selected" : ""}>${name}</option>`).join("")}
          </select>
        </label>
        ${o.payment === "paid"
          ? `<button class="text-button" type="button" data-pay="waiting" data-order="${o.number}">Отменить отметку об оплате</button>`
          : `<button class="button button-small" type="button" data-pay="paid" data-order="${o.number}">Оплата получена</button>`}
        ${o.payment === "claimed" ? `<button class="text-button" type="button" data-pay="waiting" data-order="${o.number}">Оплата не пришла</button>` : ""}
      </div>
    </li>`).join("") || "<li>Заказов пока нет. Новые появятся здесь сами.</li>";
}

async function updateOrder(number, change) {
  try {
    await adminApi("PUT", `orders/${number}`, change);
    toast(`Заказ ${number} обновлён`);
  } catch (error) {
    toast(error.message);
    orders = []; // вернёт на экран то, что записано на сервере
  }
  if (data) await loadOrders().catch((error) => toast(error.message));
}

$("orderList").addEventListener("change", (e) => {
  if (e.target.dataset.status) updateOrder(e.target.dataset.status, { status: e.target.value });
});
$("orderList").addEventListener("click", (e) => {
  const button = e.target.closest("[data-pay]");
  if (button) updateOrder(button.dataset.order, { payment: button.dataset.pay });
});

// Новые заказы подгружаются сами; не мешаем, если админ сейчас выбирает статус
setInterval(() => {
  if (data && document.activeElement?.tagName !== "SELECT") loadOrders().catch(() => {});
}, 10_000);

/* ---------- Фото ---------- */

// Уменьшает фото с телефона до 1400 px, чтобы сайт открывался быстро, и отправляет на сервер
async function uploadPhoto(file, type = "image/jpeg") {
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error("Этот файл не открывается как фото. Подойдёт JPG, PNG или WebP."); }
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((done) => canvas.toBlob(done, type, 0.86));
  return (await adminApi("POST", "photos", blob)).url;
}

/* ---------- Товары ---------- */

function renderProducts() {
  $("productList").innerHTML = data.products.map((p) => `
    <li class="product-row ${p.visible ? "" : "is-hidden"}">
      <div class="cart-image" style="background:${esc(p.color)}">${productImage(p)}</div>
      <div>
        <h3>${esc(p.name)}</h3>
        <p>${esc(p.text)}</p>
        <p>${esc(data.categories[p.category])}${p.visible ? "" : ", скрыт из магазина"}</p>
      </div>
      <strong>${money(p.price)}</strong>
      <button class="text-button" type="button" data-edit="${esc(p.id)}" aria-label="Изменить: ${esc(p.name)}">Изменить</button>
    </li>`).join("") || "<li>Товаров пока нет. Добавьте первый.</li>";
}

const productForm = $("productForm");
let editing = null;  // товар, который меняем, или null для нового
let photo = "";      // адрес фото на сервере

function showPhoto() {
  $("photoPreview").innerHTML = photo || editing?.stems
    ? productImage({ ...editing, photo })
    : "<p>Здесь появится фото</p>";
}

function openProduct(product) {
  editing = product;
  photo = product?.photo || "";
  productForm.reset();
  const f = productForm.elements;
  f.category.innerHTML = Object.entries(data.categories).map(([k, name]) => `<option value="${k}">${esc(name)}</option>`).join("");
  f.name.value = product?.name || "";
  f.text.value = product?.text || "";
  f.price.value = product?.price || "";
  f.category.value = product?.category || "mix";
  $("flowerPicker").innerHTML = data.flowers.map((name) =>
    `<label class="chip"><input type="checkbox" name="flower" value="${esc(name)}" ${product?.flowers.includes(name) ? "checked" : ""}>${esc(name)}</label>`).join("");
  f.visible.checked = product ? product.visible : true;
  $("productTitle").textContent = product ? "Изменить товар" : "Новый товар";
  $("deleteProduct").hidden = !product;
  $("productError").textContent = "";
  $("saveProduct").disabled = false;
  showPhoto();
  $("productDialog").showModal();
}

$("newProduct").addEventListener("click", () => openProduct(null));
$("closeProduct").addEventListener("click", () => $("productDialog").close());
$("productList").addEventListener("click", (e) => {
  const button = e.target.closest("[data-edit]");
  if (button) openProduct(data.products.find((p) => p.id === button.dataset.edit));
});

$("photoFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const target = editing;
  $("productError").textContent = "";
  $("saveProduct").disabled = true;
  try {
    const url = await uploadPhoto(file);
    if (editing === target && $("productDialog").open) { photo = url; showPhoto(); }
  } catch (error) {
    $("productError").textContent = error.message;
    e.target.value = "";
  } finally {
    $("saveProduct").disabled = false;
  }
});

productForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = productForm.elements;
  const product = {
    name: f.name.value, text: f.text.value, price: f.price.valueAsNumber,
    category: f.category.value, visible: f.visible.checked, photo,
    flowers: new FormData(productForm).getAll("flower"),
    color: editing?.color || data.colors[data.products.length % data.colors.length],
  };
  $("productError").textContent = "";
  $("saveProduct").disabled = true;
  try {
    await adminApi(editing ? "PUT" : "POST", editing ? `products/${editing.id}` : "products", product);
    $("productDialog").close();
    toast("Товар сохранён");
    await loadData();
  } catch (error) {
    $("productError").textContent = error.message;
  } finally {
    $("saveProduct").disabled = false;
  }
});

$("deleteProduct").addEventListener("click", async () => {
  if (!confirm(`Удалить «${editing.name}» навсегда? Чтобы только убрать товар из магазина, снимите галочку «Показывать в магазине».`)) return;
  try {
    await adminApi("DELETE", `products/${editing.id}`);
    $("productDialog").close();
    toast("Товар удалён");
    await loadData();
  } catch (error) {
    $("productError").textContent = error.message;
  }
});

/* ---------- Настройки ---------- */

const settingsForm = $("settingsForm");
const TEXT_FIELDS = ["kaspiLink", "whatsapp", "cities", "address", "phone", "email"];
const NUMBER_FIELDS = ["deliveryPrice", "freeDeliveryFrom"];
let qr = "";

function showQr() {
  $("qrPreview").hidden = !qr;
  if (qr) $("qrPreview").querySelector("img").src = qr;
}

function fillSettings() {
  for (const name of [...TEXT_FIELDS, ...NUMBER_FIELDS]) settingsForm.elements[name].value = data.settings[name];
  settingsForm.elements.cities.value = data.settings.cities.join(", ");
  settingsForm.elements.whatsapp.value = data.settings.whatsapp && `+${data.settings.whatsapp}`;
  $("stemPrices").innerHTML = Object.entries(data.stems).map(([type, s]) =>
    `<label>${esc(s.name)} <input data-stem-price="${type}" type="number" min="1" step="1" value="${s.price}" required></label>`).join("");
  $("qrFile").value = "";
  qr = data.settings.kaspiQr;
  showQr();
}

$("qrFile").addEventListener("change", async (e) => {
  if (!e.target.files[0]) return;
  $("settingsError").textContent = "";
  try {
    qr = await uploadPhoto(e.target.files[0], "image/png"); // PNG, чтобы код остался чётким
    showQr();
  } catch (error) {
    $("settingsError").textContent = error.message;
  }
});
$("removeQr").addEventListener("click", () => { qr = ""; $("qrFile").value = ""; showQr(); });

settingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = settingsForm.elements;
  const body = { kaspiQr: qr, stems: {} };
  for (const name of TEXT_FIELDS) body[name] = f[name].value;
  for (const name of NUMBER_FIELDS) body[name] = f[name].valueAsNumber;
  document.querySelectorAll("[data-stem-price]").forEach((i) => { body.stems[i.dataset.stemPrice] = i.valueAsNumber; });
  $("settingsError").textContent = "";
  try {
    await adminApi("PUT", "settings", body);
    await loadData();
    toast("Настройки сохранены");
  } catch (error) {
    $("settingsError").textContent = error.message;
  }
});

/* ---------- Запуск ---------- */

try {
  const session = await api("GET", "session");
  if (session.admin) await openAdmin();
  else showLogin(session.needsSetup);
} catch (error) {
  toast(error.message);
}
