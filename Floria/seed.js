// Начальные данные. Сервер берёт их один раз, при первом запуске.
// Потом товары, цены и контакты меняются на странице /admin, а не здесь.

const settings = {
  currency: "₸",
  deliveryPrice: 1500,
  freeDeliveryFrom: 20000,
  maxStems: 25,
  cities: ["Астана", "Алматы", "Шымкент"],
  whatsapp: "",
  address: "",
  phone: "",
  email: "",
  kaspiLink: "",
  kaspiQr: "",
};

// Цветы для конструктора букета: цена за один стебель
const stems = {
  rose:       { name: "Роза",       price: 900 },
  peony:      { name: "Пион",       price: 1800 },
  tulip:      { name: "Тюльпан",    price: 600 },
  daisy:      { name: "Ромашка",    price: 400 },
  sunflower:  { name: "Подсолнух",  price: 1100 },
  lavender:   { name: "Лаванда",    price: 350 },
  eucalyptus: { name: "Эвкалипт",   price: 500 },
};

// stems: состав, по которому рисуется картинка, пока у товара нет фото
const products = [
  { id: "july",     name: "Июль на даче",     category: "mix",  price: 12900, color: "#F9C6D8",
    text: "Ромашки, подсолнухи и лаванда",
    stems: { sunflower: 3, daisy: 6, lavender: 4, eucalyptus: 2 } },
  { id: "roses",    name: "Одиннадцать роз",  category: "mono", price: 10900, color: "#BFDDF2",
    text: "Красные розы, 60 см",
    stems: { rose: 11 } },
  { id: "peonies",  name: "Семь пионов",      category: "mono", price: 13900, color: "#FFE08A",
    text: "Розовые пионы с эвкалиптом",
    stems: { peony: 7, eucalyptus: 4 } },
  { id: "lavpot",   name: "Лаванда",          category: "pot",  price: 5900,  color: "#CFE5C4",
    text: "Горшок 14 см, любит солнце",
    stems: { lavender: 11 } },
  { id: "date",     name: "Первое свидание",  category: "mix",  price: 11500, color: "#FFE08A",
    text: "Розы, тюльпаны и ромашки",
    stems: { rose: 4, tulip: 4, daisy: 4, eucalyptus: 3 } },
  { id: "tulips",   name: "Пятнадцать тюльпанов", category: "mono", price: 8900, color: "#CFE5C4",
    text: "Жёлтые тюльпаны в бумаге",
    stems: { tulip: 15 } },
  { id: "daisypot", name: "Садовая ромашка",  category: "pot",  price: 4500,  color: "#F9C6D8",
    text: "Горшок 12 см, поливать через день",
    stems: { daisy: 8 } },
  { id: "mom",      name: "Маме",             category: "mix",  price: 16900, color: "#BFDDF2",
    text: "Пионы, розы и лаванда",
    stems: { peony: 5, rose: 5, lavender: 4, eucalyptus: 3 } },
  { id: "sunpot",   name: "Карликовый подсолнух", category: "pot", price: 5200, color: "#BFDDF2",
    text: "Горшок 16 см, для светлого окна",
    stems: { sunflower: 4 } },
].map((p) => ({ ...p, photo: "", visible: true }));

module.exports = { settings, stems, products };
