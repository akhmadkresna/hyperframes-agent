/**
 * v3 mockups: tight open-window crop + unmistakable Mac chrome on white stage.
 * Composites in Jimp so radius/titlebar cannot get lost in CSS screenshot quirks.
 */
import Jimp from "jimp";
import { createRequire } from "module";
const require = createRequire(import.meta.url);

const W = 1920;
const H = 1080;
const WHITE = 0xffffffff;
const TITLE_H = 58;
const RADIUS = 52;
const DOT = 20;

function roundRectMask(w, h, r) {
  const mask = new Jimp(w, h, 0x00000000);
  const rr = Math.min(r, Math.floor(Math.min(w, h) / 2));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let inside = true;
      if (x < rr && y < rr) {
        const dx = rr - x - 0.5,
          dy = rr - y - 0.5;
        inside = dx * dx + dy * dy <= rr * rr;
      } else if (x >= w - rr && y < rr) {
        const dx = x - (w - rr) + 0.5,
          dy = rr - y - 0.5;
        inside = dx * dx + dy * dy <= rr * rr;
      } else if (x < rr && y >= h - rr) {
        const dx = rr - x - 0.5,
          dy = y - (h - rr) + 0.5;
        inside = dx * dx + dy * dy <= rr * rr;
      } else if (x >= w - rr && y >= h - rr) {
        const dx = x - (w - rr) + 0.5,
          dy = y - (h - rr) + 0.5;
        inside = dx * dx + dy * dy <= rr * rr;
      }
      if (inside) mask.setPixelColor(0xffffffff, x, y);
    }
  }
  return mask;
}

function applyRoundMask(img, r) {
  const mask = roundRectMask(img.bitmap.width, img.bitmap.height, r);
  img.mask(mask, 0, 0);
  return img;
}

function fillRoundRect(img, x0, y0, w, h, r, color) {
  const patch = new Jimp(w, h, color);
  applyRoundMask(patch, r);
  img.composite(patch, x0, y0);
}

function softShadow(canvas, x, y, w, h, r) {
  // layered soft drop shadow under floating window
  const layers = [
    { pad: 8, blur: 4, alpha: 0.08 },
    { pad: 18, blur: 12, alpha: 0.12 },
    { pad: 36, blur: 28, alpha: 0.16 },
  ];
  for (const L of layers) {
    const sw = w + L.pad * 2;
    const sh = h + L.pad * 2;
    const a = Math.round(L.alpha * 255);
    const col = Jimp.rgbaToInt(0, 0, 0, a);
    const shadow = new Jimp(sw, sh, 0x00000000);
    fillRoundRect(shadow, 0, 0, sw, sh, r + L.pad * 0.35, col);
    shadow.blur(L.blur);
    canvas.composite(shadow, x - L.pad, y - L.pad + 6);
  }
}

function drawTrafficLights(bar, x, y) {
  const colors = [0xff5f57ff, 0xfebc2eff, 0x28c840ff];
  colors.forEach((c, i) => {
    const cx = x + i * (DOT + 10);
    const cy = y;
    for (let py = -DOT; py <= DOT; py++) {
      for (let px = -DOT; px <= DOT; px++) {
        if (px * px + py * py <= (DOT / 2) * (DOT / 2)) {
          bar.setPixelColor(c, cx + px, cy + py);
        }
      }
    }
    // subtle rim
    const rim = Jimp.rgbaToInt(0, 0, 0, 40);
    const rad = DOT / 2;
    for (let a = 0; a < Math.PI * 2; a += 0.05) {
      const rx = Math.round(cx + Math.cos(a) * rad);
      const ry = Math.round(cy + Math.sin(a) * rad);
      if (rx >= 0 && ry >= 0 && rx < bar.bitmap.width && ry < bar.bitmap.height) {
        bar.setPixelColor(rim, rx, ry);
      }
    }
  });
}

async function drawTitleText(bar, text) {
  try {
    const font = await Jimp.loadFont(Jimp.FONT_SANS_16_BLACK);
    const tw = Jimp.measureText(font, text);
    const th = Jimp.measureTextHeight(font, text, tw);
    const x = Math.round((bar.bitmap.width - tw) / 2);
    const y = Math.round((TITLE_H - th) / 2);
    bar.print(font, x, y, text);
  } catch {
    // fonts optional
  }
}

async function buildMacWindow(contentPath, title, withTitlebar) {
  const content = await Jimp.read(contentPath);
  // Cover into a fixed stage window — no letterbox gaps
  const maxW = withTitlebar ? 1380 : 1460;
  const bodyH = withTitlebar ? 760 : 860;
  content.cover(maxW, bodyH);

  const winW = maxW;
  const winH = withTitlebar ? bodyH + TITLE_H : bodyH;

  const win = new Jimp(winW, winH, 0xf2f2f2ff);

  if (withTitlebar) {
    // classic Mac titlebar gradient (flat approx)
    const bar = new Jimp(winW, TITLE_H, 0xecececff);
    for (let y = 0; y < TITLE_H; y++) {
      const t = y / (TITLE_H - 1);
      const v = Math.round(250 - t * 28);
      const c = Jimp.rgbaToInt(v, v, v, 255);
      for (let x = 0; x < winW; x++) bar.setPixelColor(c, x, y);
    }
    // bottom hairline
    for (let x = 0; x < winW; x++) bar.setPixelColor(0xbdbdbdff, x, TITLE_H - 1);
    drawTrafficLights(bar, 28 + DOT / 2, Math.floor(TITLE_H / 2));
    await drawTitleText(bar, title);
    win.composite(bar, 0, 0);
    win.composite(content, 0, TITLE_H);
  } else {
    win.composite(content, 0, 0);
  }

  applyRoundMask(win, RADIUS);
  // Visible edge so soft radius reads on both light and dark content
  strokeRoundRect(win, RADIUS, Jimp.rgbaToInt(0, 0, 0, withTitlebar ? 45 : 70));
  return win;
}

function strokeRoundRect(img, r, color) {
  const w = img.bitmap.width;
  const h = img.bitmap.height;
  const rr = Math.min(r, Math.floor(Math.min(w, h) / 2));
  const set = (x, y) => {
    if (x >= 0 && y >= 0 && x < w && y < h) {
      const p = Jimp.intToRGBA(img.getPixelColor(x, y));
      if (p.a > 200) img.setPixelColor(color, x, y);
    }
  };
  for (let x = rr; x < w - rr; x++) {
    set(x, 0);
    set(x, h - 1);
  }
  for (let y = rr; y < h - rr; y++) {
    set(0, y);
    set(w - 1, y);
  }
  for (let a = 0; a < Math.PI / 2; a += 0.004) {
    const c = Math.cos(a),
      s = Math.sin(a);
    set(Math.round(rr - c * rr), Math.round(rr - s * rr));
    set(Math.round(w - 1 - rr + c * rr), Math.round(rr - s * rr));
    set(Math.round(rr - c * rr), Math.round(h - 1 - rr + s * rr));
    set(Math.round(w - 1 - rr + c * rr), Math.round(h - 1 - rr + s * rr));
  }
}

async function addPip(stage) {
  const pip = await Jimp.read("./pip.jpg");
  const pw = 260,
    ph = 390;
  pip.cover(pw, ph);
  applyRoundMask(pip, 18);
  // orange ring via larger underlay
  const ring = new Jimp(pw + 6, ph + 6, 0xf5a623ff);
  applyRoundMask(ring, 20);
  const px = W - pw - 64;
  const py = H - ph - 56;
  stage.composite(ring, px - 3, py - 3);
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

async function composeOption(name, contentPath, title, withTitlebar, outPath) {
  const stage = new Jimp(W, H, WHITE);
  const win = await buildMacWindow(contentPath, title, withTitlebar);
  const x = Math.round((W - win.bitmap.width) / 2);
  const y = Math.round((H - win.bitmap.height) / 2) - 10;
  softShadow(stage, x, y, win.bitmap.width, win.bitmap.height, RADIUS);
  stage.composite(win, x, y);
  await addPip(stage);
  await label(stage, name);
  await stage.writeAsync(outPath);
  console.log("wrote", outPath, win.bitmap.width + "x" + win.bitmap.height);
}

async function cropClaude() {
  const img = await Jimp.read("./src245.jpg");
  const left = 195,
    right = 1745,
    top = 31,
    bottom = 1020;
  const w = right - left + 1,
    h = bottom - top + 1;
  await img.clone().crop(left, top, w, h).writeAsync("./claude-window.jpg");
  const th = 38;
  await img
    .clone()
    .crop(left, top + th, w, h - th)
    .writeAsync("./claude-content.jpg");
  // Odoo/browser — same frame geometry in this footage
  const odoo = await Jimp.read("./src80.jpg");
  await odoo.clone().crop(left, top, w, h).writeAsync("./odoo-window.jpg");
  const bth = 88; // tabs + address
  await odoo
    .clone()
    .crop(left, top + bth, w, h - bth)
    .writeAsync("./odoo-content.jpg");
  console.log("crops ready");
}

async function sheet() {
  const a = await Jimp.read("./v3-option-a.png");
  const b = await Jimp.read("./v3-option-b.png");
  a.resize(960, 540);
  b.resize(960, 540);
  const s = new Jimp(1920, 1080, WHITE);
  s.composite(a, 0, 270);
  s.composite(b, 960, 270);
  try {
    const font = await Jimp.loadFont(Jimp.FONT_SANS_32_BLACK);
    s.print(font, 40, 80, "A  Mac titlebar + soft radius");
    s.print(font, 1000, 80, "B  Soft float only");
  } catch {
    /* ignore */
  }
  await s.writeAsync("./v3-sheet.png");
  console.log("wrote v3-sheet.png");
}

await cropClaude();
await composeOption(
  "Option A  ·  Mac titlebar + soft radius  ·  open-window crop",
  "./claude-content.jpg",
  "Claude",
  true,
  "./v3-option-a.png",
);
await composeOption(
  "Option B  ·  soft float only  ·  open-window crop",
  "./claude-content.jpg",
  "",
  false,
  "./v3-option-b.png",
);
// Bonus: Odoo beat with Mac chrome (content-only, no browser tabs)
await composeOption(
  "Option A (browser beat)  ·  Mac titlebar + soft radius",
  "./odoo-page.jpg",
  "odoo.com",
  true,
  "./v3-option-a-odoo.png",
);
await sheet();
console.log("done");
