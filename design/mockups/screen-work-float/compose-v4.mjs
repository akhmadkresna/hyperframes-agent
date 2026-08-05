/**
 * v4 — agreed look: open-window crop, soft float, NO titlebar, no edge stroke,
 * clean soft shadow, PiP without orange border.
 */
import Jimp from "jimp";

const W = 1920;
const H = 1080;
const WHITE = 0xffffffff;
const RADIUS = 40;
const WIN_W = 1460;
const WIN_H = 860;

/** Soft (anti-aliased) rounded-rect mask */
function roundRectMaskAA(w, h, r) {
  const mask = new Jimp(w, h, 0x00000000);
  const rr = Math.min(r, Math.floor(Math.min(w, h) / 2));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let d = 0; // 0 inside, >0 outside distance proxy
      if (x < rr && y < rr) {
        const dx = rr - x - 0.5;
        const dy = rr - y - 0.5;
        d = Math.sqrt(dx * dx + dy * dy) - rr;
      } else if (x >= w - rr && y < rr) {
        const dx = x - (w - rr) + 0.5;
        const dy = rr - y - 0.5;
        d = Math.sqrt(dx * dx + dy * dy) - rr;
      } else if (x < rr && y >= h - rr) {
        const dx = rr - x - 0.5;
        const dy = y - (h - rr) + 0.5;
        d = Math.sqrt(dx * dx + dy * dy) - rr;
      } else if (x >= w - rr && y >= h - rr) {
        const dx = x - (w - rr) + 0.5;
        const dy = y - (h - rr) + 0.5;
        d = Math.sqrt(dx * dx + dy * dy) - rr;
      }
      let a;
      if (d <= -0.75) a = 255;
      else if (d >= 0.75) a = 0;
      else a = Math.round((0.75 - d) * (255 / 1.5));
      mask.setPixelColor(Jimp.rgbaToInt(255, 255, 255, a), x, y);
    }
  }
  return mask;
}

function applyRoundMask(img, r) {
  img.mask(roundRectMaskAA(img.bitmap.width, img.bitmap.height, r), 0, 0);
  return img;
}

/**
 * Soft float shadow without a hard perimeter ring.
 * Plate is inset so the blur peak sits under the window; only soft falloff shows outside.
 */
function softShadow(canvas, x, y, w, h, r) {
  const inset = 10;
  const pad = 56;
  const oy = 18;
  const pw = Math.max(8, w - inset * 2);
  const ph = Math.max(8, h - inset * 2);
  const pr = Math.max(4, r - inset);
  const sw = w + pad * 2;
  const sh = h + pad * 2;
  const shadow = new Jimp(sw, sh, 0x00000000);
  const plate = new Jimp(pw, ph, Jimp.rgbaToInt(0, 0, 0, 70));
  applyRoundMask(plate, pr);
  shadow.composite(plate, pad + inset, pad + inset);
  shadow.blur(36);
  canvas.composite(shadow, x - pad, y - pad + oy);
}

async function buildWindow(contentPath) {
  const content = await Jimp.read(contentPath);
  content.cover(WIN_W, WIN_H);
  applyRoundMask(content, RADIUS);
  // no stroke / no hairline
  return content;
}

async function addPip(stage) {
  const pip = await Jimp.read("./pip.jpg");
  const pw = 260;
  const ph = 390;
  pip.cover(pw, ph);
  applyRoundMask(pip, 18);
  const px = W - pw - 64;
  const py = H - ph - 56;
  // soft pip shadow only — no yellow/orange border
  softShadow(stage, px, py, pw, ph, 18);
  stage.composite(pip, px, py);
}

async function label(stage, text) {
  try {
    const font = await Jimp.loadFont(Jimp.FONT_SANS_16_BLACK);
    stage.print(font, 40, 28, text);
  } catch {
    /* ignore */
  }
}

async function compose(contentPath, outPath, caption) {
  const stage = new Jimp(W, H, WHITE);
  const win = await buildWindow(contentPath);
  const x = Math.round((W - win.bitmap.width) / 2);
  const y = Math.round((H - win.bitmap.height) / 2) - 8;
  softShadow(stage, x, y, win.bitmap.width, win.bitmap.height, RADIUS);
  stage.composite(win, x, y);
  await addPip(stage);
  if (caption) await label(stage, caption);
  await stage.writeAsync(outPath);
  console.log("wrote", outPath);
}

async function ensureCrops() {
  const img = await Jimp.read("./src245.jpg");
  const left = 195,
    right = 1745,
    top = 31,
    bottom = 1020;
  const w = right - left + 1;
  const h = bottom - top + 1;
  const th = 38;
  await img
    .clone()
    .crop(left, top + th, w, h - th)
    .writeAsync("./claude-content.jpg");

  // page-only odoo if missing geometry from prior run
  try {
    await Jimp.read("./odoo-page.jpg");
  } catch {
    const odoo = await Jimp.read("./src80.jpg");
    await odoo.clone().crop(257, 162, 1442, 837).writeAsync("./odoo-page.jpg");
  }
}

await ensureCrops();
await compose(
  "./claude-content.jpg",
  "./v4-agreed.png",
  "Agreed  ·  soft float  ·  no titlebar  ·  no PiP border",
);
await compose("./odoo-page.jpg", "./v4-agreed-odoo.png", "Browser beat  ·  same treatment");
console.log("done");
