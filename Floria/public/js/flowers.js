// Рисует цветы и букеты в SVG, поэтому сайту не нужны картинки.

// Повторяет фигуру по кругу count раз
function ring(count, shape, offset = 0) {
  let out = "";
  for (let i = 0; i < count; i++) {
    out += `<g transform="rotate(${(360 / count) * i + offset})">${shape}</g>`;
  }
  return out;
}

// Каждый цветок нарисован вокруг точки (0, 0)
const FLOWER_ART = {
  rose: () =>
    ring(5, `<circle cy="-17" r="19" fill="#C4202B"/>`) +
    ring(5, `<circle cy="-10" r="15" fill="#E2382F"/>`, 36) +
    `<circle r="15" fill="#C4202B"/>
     <path d="M-9 2a9 9 0 1 1 9 9a6 6 0 1 1 5-9a3 3 0 0 1-5 2" fill="none" stroke="#FF8A7A" stroke-width="3" stroke-linecap="round"/>`,

  peony: () =>
    ring(9, `<circle cy="-27" r="14" fill="#F07FAE"/>`) +
    ring(8, `<circle cy="-18" r="12" fill="#F8A5C6"/>`, 20) +
    ring(6, `<circle cy="-9" r="9" fill="#FCCBDD"/>`, 10) +
    `<circle r="7" fill="#F2B21B"/>`,

  tulip: () =>
    `<path d="M-23-22C-30 10-16 28 0 28S30 10 23-22L10-8 0-32-10-8Z" fill="#F7B500"/>
     <path d="M0-32C-17-8-15 18 0 28 15 18 17-8 0-32Z" fill="#FFD34D"/>`,

  daisy: () =>
    ring(12, `<ellipse cy="-19" rx="6" ry="13" fill="#fff"/>`) +
    `<circle r="10" fill="#F2A900"/>`,

  sunflower: () =>
    ring(14, `<path d="M0-44C9-32 9-20 0-12-9-20-9-32 0-44Z" fill="#E99200"/>`, 13) +
    ring(14, `<path d="M0-41C9-31 9-20 0-12-9-20-9-31 0-41Z" fill="#FFC21A"/>`) +
    `<circle r="19" fill="#5A2E17"/><circle r="11" fill="#7C4524"/>`,

  lavender: () => {
    let out = `<path d="M0 42V-30" stroke="#2F7A4F" stroke-width="3"/>`;
    for (let i = 0; i < 6; i++) {
      const y = 20 - i * 11, r = 8 - i * 0.7;
      out += `<ellipse cx="-6" cy="${y}" rx="${r}" ry="6" fill="#7A5BC0"/>
              <ellipse cx="6" cy="${y - 4}" rx="${r}" ry="6" fill="#9B7EDB"/>`;
    }
    return out + `<ellipse cy="-42" rx="4" ry="7" fill="#9B7EDB"/>`;
  },

  eucalyptus: () => {
    let out = `<path d="M0 46V-40" stroke="#2F7A4F" stroke-width="3"/>`;
    for (let i = 0; i < 4; i++) {
      const y = 30 - i * 20, r = 13 - i * 1.5;
      out += `<circle cx="-13" cy="${y}" r="${r}" fill="#4F9A78"/>
              <circle cx="13" cy="${y - 8}" r="${r}" fill="#78B798"/>`;
    }
    return out + `<circle cy="-44" r="8" fill="#4F9A78"/>`;
  },
};

const TALL = ["lavender", "eucalyptus"]; // веточки стоят позади, веером

function flowerIcon(type) {
  return `<svg viewBox="-52 -54 104 104" aria-hidden="true">${FLOWER_ART[type]()}</svg>`;
}

// { rose: 2, daisy: 1 } -> чередующийся список ["rose", "daisy", "rose"]
function mixStems(counts) {
  return Object.entries(counts)
    .flatMap(([type, n]) => Array.from({ length: n }, (_, i) => ({ type, at: (i + 0.5) / n })))
    .sort((a, b) => a.at - b.at)
    .map((s) => s.type);
}

// Места стеблей. Место зависит только от номера, поэтому при добавлении нового
// цветка остальные не сдвигаются.
function placeStems(list, onlyTall, spread) {
  let heads = 0, sprigs = 0;
  return list.map((type) => {
    if (TALL.includes(type)) {
      const i = sprigs++;
      const side = i % 2 ? 1 : -1;
      const step = Math.ceil(i / 2);
      const angle = onlyTall
        ? side * ((step * 9) % 50)
        : side * (14 + ((Math.floor(i / 2) * 23) % spread));
      const length = onlyTall ? 205 - (i % 3) * 32 : 275 - Math.abs(angle) * 0.7;
      const rad = (angle * Math.PI) / 180;
      return { type, x: 220 + Math.sin(rad) * length, y: 375 - Math.cos(rad) * length, angle, tall: true };
    }
    const i = heads++;
    const turn = i * 2.39996 + 0.6; // «золотой угол», как у семян подсолнуха
    const radius = 33 * Math.sqrt(i + 0.15);
    const x = 220 + Math.cos(turn) * radius;
    const y = 205 + Math.sin(turn) * radius * 0.82;
    return { type, x, y, angle: (x - 220) * 0.22, tall: false };
  });
}

// container: "vase" (ваза), "wrap" (бумага) или "pot" (горшок)
// newIndex: номер только что добавленного цветка, он появится с анимацией
function drawBouquet(list, container, newIndex = -1) {
  const onlyTall = list.every((t) => TALL.includes(t));
  const placed = placeStems(list, onlyTall, container === "wrap" ? 30 : 62).map((s, i) => ({ ...s, isNew: i === newIndex }));
  const neckY = container === "pot" ? 375 : 390;

  const stems = placed
    .map((s) => `<path d="M${s.x} ${s.y}Q${220 + (s.x - 220) * 0.35} ${(s.y + neckY) / 2} ${220 + (s.x - 220) * 0.12} ${neckY + 20}"/>`)
    .join("");

  const head = (s) =>
    `<g transform="translate(${s.x} ${s.y}) rotate(${s.angle})"><g${s.isNew ? ' class="new-flower"' : ""}>${FLOWER_ART[s.type]()}</g></g>`;
  // Сначала веточки, потом цветы сверху вниз: нижние оказываются ближе к нам
  const back = placed.filter((s) => s.tall).map(head).join("");
  const front = placed.filter((s) => !s.tall).sort((a, b) => a.y - b.y).map(head).join("");

  const leaf = (x, y, r, size = 1) =>
    `<path transform="translate(${x} ${y}) rotate(${r}) scale(${size})" d="M0 0C-24-24-20-62 0-84 20-62 24-24 0 0Z" fill="#2F7A4F"/>`;

  let behind = "", over = "";
  if (container === "wrap") {
    behind = `<path d="M70 215 130 165 220 190 310 165 370 215 245 420H195Z" fill="#C99B66"/>`;
    over = `<path d="M196 410 168 490H272L244 410Z" fill="#2F7A4F"/>
      <path d="M70 215 225 325 252 420H188Z" fill="#E3BE8C"/>
      <path d="M370 215 205 335 188 420H252Z" fill="#D6AC76"/>
      <path d="M184 404H256V422H184Z" fill="#C4202B"/>
      <path d="M220 413 190 452M220 413 246 456" stroke="#C4202B" stroke-width="7" stroke-linecap="round"/>`;
  } else if (container === "pot") {
    behind = list.length ? leaf(200, 390, -42) + leaf(240, 390, 42) + leaf(212, 385, -14) + leaf(228, 385, 16) : "";
    over = `<path d="M150 392H290L274 490H166Z" fill="#B7472A"/><path d="M140 370H300V402H140Z" fill="#D65F3C"/>`;
  } else {
    behind = list.length ? leaf(205, 392, -56, 1.1) + leaf(235, 392, 56, 1.1) : "";
    over = `<path d="M176 380H264C260 412 300 428 300 470 300 506 272 520 220 520S140 506 140 470C140 428 180 412 176 380Z" fill="#23408E"/>
      <path d="M144 452C180 468 260 468 296 452 302 462 301 478 298 486 260 502 180 502 142 486 139 478 138 462 144 452Z" fill="#fff"/>
      <path d="M170 374H270V388H170Z" fill="#1A3070"/>`;
  }

  return `<svg viewBox="0 0 440 530" aria-hidden="true">
    ${container === "wrap" ? behind : ""}
    <g fill="none" stroke="#2F7A4F" stroke-width="5" stroke-linecap="round">${stems}</g>
    ${container === "wrap" ? "" : behind}
    ${back}${container === "wrap" ? over + front : front + over}
  </svg>`;
}
