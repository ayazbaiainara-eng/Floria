// Общие функции для магазина и админки

const $ = (id) => document.getElementById(id);
const money = (n) => `${n.toLocaleString("ru-RU")} ₸`;

// Текст от людей вставляем в страницу только через esc(), иначе в нём может оказаться чужой код
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const longDate = (iso) => new Date(`${iso}T12:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

// plural(5, "цветок", "цветка", "цветов") -> "5 цветов"
function plural(n, one, few, many) {
  const d = n % 10, h = n % 100;
  const word = d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  return `${n} ${word}`;
}

let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("is-visible"), 3000);
}

// Запрос к серверу. body: объект (уйдёт как JSON) или файл
async function api(method, route, body) {
  const isFile = body instanceof Blob;
  let res;
  try {
    res = await fetch(`/api/${route}`, {
      method,
      headers: body ? { "Content-Type": isFile ? body.type : "application/json" } : {},
      body: isFile ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Нет связи с сервером. Проверьте, что он запущен.");
  }
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}

// Картинка товара: фото или рисунок, если фото нет
function productImage(p) {
  return p.photo
    ? `<img src="${esc(p.photo)}" alt="" loading="lazy">`
    : drawBouquet(mixStems(p.stems), p.category === "pot" ? "pot" : "wrap");
}

// Файл открыли напрямую, без сервера: переходим на запущенный магазин или подсказываем, как его включить
if (location.protocol === "file:") {
  const site = "http://localhost:3000";
  document.body.innerHTML = `<p style="padding:40px">Сайт қосылмаған. Floria папкасындағы start.bat файлын екі рет басыңыз, сосын <a href="${site}">сайтты ашыңыз</a>.</p>`;
  fetch(site, { mode: "no-cors" }).then(() => location.replace(site)).catch(() => {});
}
