// Магазин для клиента: конструктор букета, каталог, корзина, заказ и оплата.

// Букет, который стоит в вазе при открытии сайта
const START_BOUQUET = [
  "peony", "rose", "daisy", "tulip", "sunflower", "rose", "daisy", "peony", "tulip",
  "eucalyptus", "lavender", "eucalyptus", "lavender",
];

// Товары, цены и контакты приходят с сервера
const shop = await api("GET", "shop").catch((e) => { toast(e.message); throw e; });
const { settings: SHOP, stems: STEMS, products: PRODUCTS, times: TIMES } = shop;
const deliveryText = `${money(SHOP.deliveryPrice)} по городу. Бесплатно при заказе от ${money(SHOP.freeDeliveryFrom)}.`;

/* ---------- Память браузера ---------- */

function load(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* просто не сохранится */ }
}

/* ---------- Конструктор букета ---------- */

let bouquet = [...START_BOUQUET];

const countStems = (list) => list.reduce((acc, t) => ({ ...acc, [t]: (acc[t] || 0) + 1 }), {});
const stemsPrice = (counts) => Object.entries(counts).reduce((sum, [t, n]) => sum + STEMS[t].price * n, 0);
const stemsText = (counts) => Object.entries(counts).map(([t, n]) => `${STEMS[t].name.toLowerCase()} ${n}`).join(", ");

$("stems").innerHTML = Object.entries(STEMS).map(([type, s]) => `
  <li class="stem">
    <span class="stem-icon">${flowerIcon(type)}</span>
    <span class="stem-name">${esc(s.name)}<small>${money(s.price)}</small></span>
    <span class="stepper">
      <button type="button" data-stem="${type}" data-step="-1" aria-label="Убрать: ${esc(s.name)}">−</button>
      <output data-count="${type}">0</output>
      <button type="button" data-stem="${type}" data-step="1" aria-label="Добавить: ${esc(s.name)}">+</button>
    </span>
  </li>`).join("");

function renderBouquet(newIndex) {
  const counts = countStems(bouquet);
  const full = bouquet.length >= SHOP.maxStems;

  $("vase").innerHTML = drawBouquet(bouquet, "vase", newIndex);
  $("vase").setAttribute("aria-label", bouquet.length ? `Ваш букет: ${stemsText(counts)}` : "Пустая ваза");

  document.querySelectorAll("[data-count]").forEach((el) => { el.textContent = counts[el.dataset.count] || 0; });
  document.querySelectorAll("[data-stem]").forEach((b) => {
    b.disabled = b.dataset.step === "1" ? full : !counts[b.dataset.stem];
  });

  $("addCustom").disabled = !bouquet.length;
  $("addCustom").textContent = bouquet.length ? `В корзину за ${money(stemsPrice(counts))}` : "Добавьте первый цветок";
  $("clearCustom").hidden = !bouquet.length;
  $("builderStatus").textContent =
    `В вазе ${plural(bouquet.length, "стебель", "стебля", "стеблей")}${full ? ", больше не поместится" : ""}.`;
}

$("stems").addEventListener("click", (e) => {
  const button = e.target.closest("[data-stem]");
  if (!button) return;
  const type = button.dataset.stem;
  if (button.dataset.step === "1") {
    if (bouquet.length >= SHOP.maxStems) return;
    bouquet.push(type);
    renderBouquet(bouquet.length - 1);
  } else {
    const index = bouquet.lastIndexOf(type);
    if (index >= 0) bouquet.splice(index, 1);
    renderBouquet();
  }
});

$("clearCustom").addEventListener("click", () => { bouquet = []; renderBouquet(); });

$("addCustom").addEventListener("click", () => {
  // Одинаковый состав даёт одинаковый ключ, поэтому такие букеты складываются в одну строку
  addToCart(`custom:${JSON.stringify(countStems([...bouquet].sort()))}`);
});

/* ---------- Каталог ---------- */

const SORTS = {
  popular: () => 0, // порядок из админки: новые сверху
  cheap: (a, b) => a.price - b.price,
  expensive: (a, b) => b.price - a.price,
};
const PAGE = 24; // сколько товаров показывать сразу
let shown = PAGE;

// В фильтре только те цветы, которые есть в продаже
const chip = (group, value, name) =>
  `<label class="chip"><input type="checkbox" name="${group}" value="${esc(value)}">${esc(name)}</label>`;
const flowersOnSale = [...new Set(PRODUCTS.flatMap((p) => p.flowers))].sort((a, b) => a.localeCompare(b, "ru"));
$("flowerFilter").innerHTML = flowersOnSale.map((f) => chip("flower", f, f)).join("");
$("categoryFilter").innerHTML = Object.entries(shop.categories).map(([k, name]) => chip("category", k, name)).join("");

// Цена: ползунок и поле показывают одно и то же число
const maxPrice = Math.ceil(Math.max(1000, ...PRODUCTS.map((p) => p.price)) / 1000) * 1000;
$("priceRange").max = $("priceTo").max = maxPrice;
for (const input of [$("priceRange"), $("priceTo")]) input.setAttribute("value", maxPrice); // к нему вернёт «Сбросить»
$("priceRange").addEventListener("input", () => { $("priceTo").value = $("priceRange").value; });
$("priceTo").addEventListener("input", () => { $("priceRange").value = $("priceTo").value || maxPrice; });

function renderProducts() {
  const chosen = new FormData($("filters"));
  const flowers = chosen.getAll("flower"), categories = chosen.getAll("category");
  const priceTo = $("priceTo").value === "" ? maxPrice : Number($("priceTo").value);
  const words = $("search").value.toLowerCase().split(/\s+/).filter(Boolean);

  const list = PRODUCTS.filter((p) => {
    const about = [p.name, p.text, shop.categories[p.category], ...p.flowers].join(" ").toLowerCase();
    return (!flowers.length || flowers.some((f) => p.flowers.includes(f)))
      && (!categories.length || categories.includes(p.category))
      && p.price <= priceTo
      && words.every((w) => about.includes(w));
  }).sort(SORTS[$("sort").value]);

  const active = flowers.length + categories.length + (priceTo < maxPrice ? 1 : 0);
  $("filterCount").textContent = active || "";
  $("resetFilters").hidden = !active && !words.length;
  $("found").textContent = plural(list.length, "товар", "товара", "товаров");
  $("nothing").hidden = list.length > 0;
  $("showMore").hidden = list.length <= shown;
  $("products").innerHTML = list.slice(0, shown).map((p) => `
    <li>
      <a class="card" href="#product/${esc(p.id)}" aria-label="${esc(p.name)}, ${money(p.price)}" style="background:${esc(p.color)}">
        ${productImage(p)}
        <span class="card-price">${money(p.price)}</span>
      </a>
    </li>`).join("");
}

function refilter() { shown = PAGE; renderProducts(); }
function resetFilters() { $("filters").reset(); $("search").value = ""; refilter(); }

$("filters").addEventListener("input", refilter);
$("filters").addEventListener("submit", (e) => e.preventDefault());
$("sort").addEventListener("change", refilter);
$("resetFilters").addEventListener("click", resetFilters);
$("nothingReset").addEventListener("click", resetFilters);
$("showMore").addEventListener("click", () => { shown += PAGE; renderProducts(); });
$("toggleFilters").addEventListener("click", () => {
  const open = $("filters").classList.toggle("is-open");
  $("toggleFilters").setAttribute("aria-expanded", open);
});

// Поиск работает с любой страницы: открывает каталог с результатами
$("search").addEventListener("input", () => {
  if ($("catalogView").hidden) location.hash = "catalog";
  refilter();
});
$("searchForm").addEventListener("submit", (e) => { e.preventDefault(); $("search").blur(); });

/* ---------- Страница товара ---------- */

function renderProduct(p) {
  $("productView").innerHTML = `
    <a class="back" href="#catalog">Назад в каталог</a>
    <div class="product-page">
      <div class="product-photo" style="background:${esc(p.color)}">${productImage(p)}</div>
      <div class="product-info">
        <h1>${esc(p.name)}</h1>
        <p class="product-price">${money(p.price)}</p>
        <p>${esc(p.text)}</p>
        ${p.flowers.length ? `<h2>Состав</h2><ul class="contents">${p.flowers.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
        <h2>Доставка</h2>
        <p>${esc(deliveryText)}</p>
        <button class="button" type="button" data-add="${esc(p.id)}">В корзину за ${money(p.price)}</button>
      </div>
    </div>`;
}
$("productView").addEventListener("click", (e) => {
  const button = e.target.closest("[data-add]");
  if (button) addToCart(button.dataset.add);
});

/* ---------- Переходы: #catalog, #product/…, #builder ---------- */

let catalogScroll = 0;

function openPage() {
  const [page, id] = location.hash.slice(1).split("/");
  if (page === "contacts" || page === "main") return; // обычная прокрутка по странице
  const product = page === "product" && PRODUCTS.find((p) => p.id === id);
  const view = product ? "productView" : page === "builder" ? "builderView" : "catalogView";
  for (const v of ["catalogView", "productView", "builderView"]) $(v).hidden = v !== view;
  if (product) renderProduct(product);
  else if (page === "product") toast("Этого товара больше нет в продаже");
  document.title = product ? `${product.name}, Floria` : "Floria, доставка цветов";
  // Из товара возвращаемся на то же место каталога
  scrollTo(0, view === "catalogView" ? catalogScroll : 0);
}
addEventListener("hashchange", openPage);
$("products").addEventListener("click", (e) => { if (e.target.closest(".card")) catalogScroll = scrollY; });

/* ---------- Корзина ---------- */

// Превращает ключ корзины в товар; null, если такого товара больше нет
function findItem(key) {
  if (!key.startsWith("custom:")) return PRODUCTS.find((p) => p.id === key) || null;
  try {
    const counts = JSON.parse(key.slice(7));
    const valid = Object.entries(counts).every(([t, n]) => STEMS[t] && Number.isInteger(n) && n > 0);
    return valid ? { name: "Ваш букет", text: stemsText(counts), price: stemsPrice(counts), stems: counts, color: "#F8E4E4", category: "mix" } : null;
  } catch { return null; }
}

// { ключ товара: количество }
let cart = Object.fromEntries(Object.entries(load("flower-shop-cart") || {})
  .filter(([k, n]) => findItem(k) && Number.isInteger(n) && n > 0 && n < 100));

function cartTotals() {
  const goods = Object.entries(cart).reduce((sum, [k, n]) => sum + findItem(k).price * n, 0);
  const delivery = goods >= SHOP.freeDeliveryFrom ? 0 : SHOP.deliveryPrice;
  return { goods, delivery, total: goods + delivery };
}

function updateCart() {
  store("flower-shop-cart", cart);
  const entries = Object.entries(cart);
  const { goods, delivery, total } = cartTotals();

  $("cartCount").textContent = entries.reduce((sum, [, n]) => sum + n, 0);
  $("cartEmpty").hidden = entries.length > 0;
  $("cartSummary").hidden = entries.length === 0;
  $("cartItems").innerHTML = entries.map(([key, n], i) => {
    const item = findItem(key);
    return `
      <li class="cart-item">
        <div class="cart-image" style="background:${esc(item.color)}">${productImage(item)}</div>
        <div>
          <h3>${esc(item.name)}</h3>
          <p>${esc(item.text)}</p>
          <div class="cart-line">
            <span class="stepper">
              <button type="button" data-line="${i}" data-step="-1" aria-label="Уменьшить: ${esc(item.name)}">−</button>
              <output>${n}</output>
              <button type="button" data-line="${i}" data-step="1" aria-label="Увеличить: ${esc(item.name)}" ${n >= 99 ? "disabled" : ""}>+</button>
            </span>
            <strong>${money(item.price * n)}</strong>
          </div>
        </div>
      </li>`;
  }).join("");

  $("totals").innerHTML = `
    <div><dt>Цветы</dt><dd>${money(goods)}</dd></div>
    <div><dt>Доставка</dt><dd>${delivery ? money(delivery) : "Бесплатно"}</dd></div>
    <div class="total"><dt>Итого</dt><dd>${money(total)}</dd></div>`;
  $("submitOrder").textContent = `Заказать за ${money(total)}`;
}

function addToCart(key) {
  cart[key] = Math.min((cart[key] || 0) + 1, 99);
  updateCart();
  toast(`${findItem(key).name}: добавлено в корзину`);
}

$("cartItems").addEventListener("click", (e) => {
  const button = e.target.closest("[data-line]");
  if (!button) return;
  const { line, step } = button.dataset;
  const key = Object.keys(cart)[line];
  cart[key] += Number(step);
  if (cart[key] <= 0) delete cart[key];
  updateCart();
  // Список перерисован, возвращаем фокус для тех, кто работает с клавиатуры
  ($("cartItems").querySelector(`[data-line="${line}"][data-step="${step}"]`) || $("closeCart")).focus();
});

/* ---------- Оформление заказа ---------- */

function showStep(step) {
  $("cartView").hidden = step !== "cart";
  $("checkout").hidden = step !== "checkout";
  $("order").hidden = step !== "order";
  $("cartTitle").textContent = { cart: "Корзина", checkout: "Оформление", order: "Ваш заказ" }[step];
  $("cart").scrollTop = 0;
}

// Дата в формате ГГГГ-ММ-ДД по местному времени
function localDate(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

$("openCart").addEventListener("click", () => { showStep("cart"); $("cart").showModal(); });
$("closeCart").addEventListener("click", () => $("cart").close());
$("cart").addEventListener("click", (e) => { if (e.target === $("cart")) $("cart").close(); });
$("backToCart").addEventListener("click", () => showStep("cart"));

const form = $("checkout");
form.elements.time.innerHTML = TIMES.map((t) => `<option>${esc(t)}</option>`).join("");

$("toCheckout").addEventListener("click", () => {
  const first = new Date();
  if (first.getHours() >= 18) first.setDate(first.getDate() + 1); // после 18:00 везём завтра
  form.elements.date.min = localDate(first);
  if (!form.elements.date.value || form.elements.date.value < form.elements.date.min) {
    form.elements.date.value = form.elements.date.min;
  }
  updateTimes();
  $("orderError").textContent = "";
  showStep("checkout");
  form.elements.name.focus();
});

// Сегодня нельзя выбрать интервал, который уже начался
function updateTimes() {
  const now = new Date();
  const today = form.elements.date.value === localDate(now);
  const options = [...form.elements.time.options];
  options.forEach((o) => { o.disabled = today && parseInt(o.text, 10) <= now.getHours(); });
  const selected = form.elements.time.selectedOptions[0];
  if (!selected || selected.disabled) {
    const free = options.find((o) => !o.disabled);
    if (free) free.selected = true;
  }
}
form.elements.date.addEventListener("change", updateTimes);

form.elements.phone.addEventListener("input", (e) => {
  const digits = e.target.value.replace(/\D/g, "").length;
  e.target.setCustomValidity(digits >= 10 && digits <= 15 ? "" : "Введите номер полностью, например +7 700 000 00 00");
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  $("submitOrder").disabled = true; // чтобы двойной щелчок не создал два заказа
  $("orderError").textContent = "";
  try {
    const order = await api("POST", "orders", {
      ...Object.fromEntries(new FormData(form)), city: $("city").value, items: cart, total: cartTotals().total,
    });
    store("flower-shop-order", { number: order.number, token: order.token });
    cart = {};
    updateCart();
    form.reset();
    showOrder(order);
    $("order").focus();
  } catch (error) {
    $("orderError").textContent = error.message;
  } finally {
    $("submitOrder").disabled = false;
  }
});

/* ---------- Оплата и статус заказа ---------- */

const STATUS_TEXT = {
  new: "Скоро начнём собирать букет.",
  assembling: "Собираем букет.",
  delivering: "Курьер уже везёт букет.",
  done: "Букет доставлен.",
};

function paymentBlock(o) {
  if (o.status === "cancelled") return `<p class="note">Заказ отменён.</p>`;
  if (o.payment === "paid") return `<p class="note">Оплата получена. ${STATUS_TEXT[o.status]}</p>`;
  if (o.payment === "claimed") return `<p class="note">Проверяем оплату. Когда она подтвердится, статус изменится здесь.</p>`;
  if (!o.kaspiLink && !o.kaspiQr) return `<p class="note">Мы свяжемся с вами по телефону, чтобы договориться об оплате через Kaspi.</p>`;
  const open = [o.kaspiLink && "нажмите «Оплатить в Kaspi»", o.kaspiQr && "отсканируйте QR-код в приложении Kaspi"].filter(Boolean).join(" или ");
  return `
    <ol>
      <li>${open[0].toUpperCase() + open.slice(1)}.</li>
      <li>Проверьте сумму: ${money(o.total)}. Если поле пустое, введите её сами.</li>
      <li>Если можно оставить сообщение, напишите «Заказ ${o.number}».</li>
      <li>Вернитесь сюда и нажмите «Я оплатил(а)».</li>
    </ol>
    ${o.kaspiQr ? `<img class="order-qr" src="${esc(o.kaspiQr)}" alt="QR-код для оплаты в Kaspi">` : ""}
    ${o.kaspiLink ? `<a class="button" href="${esc(o.kaspiLink)}" target="_blank" rel="noopener noreferrer">Оплатить в Kaspi</a>` : ""}
    <button class="button button-dark" type="button" data-claim>Я оплатил(а)</button>`;
}

let currentOrder = null;

function showOrder(o) {
  const changed = JSON.stringify(o) !== JSON.stringify(currentOrder);
  currentOrder = o;
  if (changed) {
    $("order").innerHTML = `
      <h3>Заказ ${o.number}</h3>
      <p class="order-sum">${money(o.total)}</p>
      <p>Доставка ${longDate(o.date)}, ${esc(o.time)}</p>
      ${paymentBlock(o)}`;
  }
  if ($("order").hidden) showStep("order");
  updateMyOrder();
}

function updateMyOrder() {
  const saved = load("flower-shop-order");
  $("myOrder").hidden = !saved;
  if (saved) $("myOrder").textContent = `Оплата и статус заказа ${saved.number}`;
}

$("myOrder").addEventListener("click", async () => {
  try {
    showOrder(await api("GET", `orders/${load("flower-shop-order").token}`));
  } catch (error) {
    if (error.status === 404) { store("flower-shop-order", null); updateMyOrder(); }
    toast(error.message);
  }
});

$("order").addEventListener("click", async (e) => {
  const button = e.target.closest("[data-claim]");
  if (!button) return;
  button.disabled = true;
  try {
    showOrder(await api("POST", `orders/${currentOrder.token}/claim`));
  } catch (error) {
    button.disabled = false;
    toast(error.message);
  }
});

// Пока заказ на экране, раз в 10 секунд узнаём его статус
setInterval(async () => {
  if (!$("cart").open || $("order").hidden) return;
  const { token } = currentOrder;
  const fresh = await api("GET", `orders/${token}`).catch(() => null);
  if (fresh && !$("order").hidden && currentOrder.token === token) showOrder(fresh);
}, 10_000);

/* ---------- Запуск ---------- */

$("deliveryPrice").textContent = deliveryText;

// Город запоминается в браузере и попадает в заказ
$("city").innerHTML = SHOP.cities.map((c) => `<option>${esc(c)}</option>`).join("");
const savedCity = load("flower-shop-city");
if (SHOP.cities.includes(savedCity)) $("city").value = savedCity;
$("orderCity").textContent = $("city").value;
$("city").addEventListener("change", () => {
  store("flower-shop-city", $("city").value);
  $("orderCity").textContent = $("city").value;
});

// Пока номер WhatsApp не задан, название ведёт в каталог
if (SHOP.whatsapp) {
  document.querySelectorAll("[data-whatsapp]").forEach((a) => {
    a.href = `https://wa.me/${SHOP.whatsapp}`;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.setAttribute("aria-label", "Floria, написать в WhatsApp");
  });
}

$("contactList").innerHTML = [
  SHOP.address && esc(SHOP.address),
  SHOP.phone && `<a href="tel:${esc(SHOP.phone.replace(/[^\d+]/g, ""))}">${esc(SHOP.phone)}</a>`,
  SHOP.email && `<a href="mailto:${esc(SHOP.email)}">${esc(SHOP.email)}</a>`,
].filter(Boolean).map((line) => `<p>${line}</p>`).join("");
renderBouquet();
renderProducts();
updateCart();
updateMyOrder();
if (!["", "#main", "#contacts"].includes(location.hash)) openPage();
