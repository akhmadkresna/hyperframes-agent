import Jimp from "jimp";

const prev = "D:/AI/hyperframes-agent/projects/odoo-float-preview";
const img = await Jimp.read(`${prev}/renders/src-preview.jpg`);
const lum = (x, y) => {
  const p = Jimp.intToRGBA(img.getPixelColor(x, y));
  return 0.2126 * p.r + 0.7152 * p.g + 0.0722 * p.b;
};

let left = 0;
for (let x = 80; x < 500; x++) {
  let hit = 0;
  for (let y = 200; y < 850; y += 2) {
    const L = lum(x, y);
    if (L > 18 && L < 80) hit++;
  }
  if (hit > 250) {
    left = x;
    break;
  }
}
let right = 1919;
for (let x = 1840; x > 500; x--) {
  let hit = 0;
  for (let y = 200; y < 850; y += 2) {
    const L = lum(x, y);
    if (L > 18 && L < 80) hit++;
  }
  if (hit > 250) {
    right = x;
    break;
  }
}
let top = 0;
for (let y = 0; y < 200; y++) {
  let hit = 0,
    n = 0;
  for (let x = left + 20; x < right - 20; x += 2) {
    n++;
    const L = lum(x, y);
    if (L > 18 && L < 80) hit++;
  }
  if (hit / n > 0.55) {
    top = y;
    break;
  }
}
let bottom = 1020;
for (let y = 1020; y >= 800; y--) {
  let hit = 0,
    n = 0;
  for (let x = left + 20; x < right - 20; x += 2) {
    n++;
    const L = lum(x, y);
    if (L > 18 && L < 80) hit++;
  }
  if (hit / n > 0.5) {
    bottom = y;
    break;
  }
}

const inset = 8;
const title = 38;
const crop = {
  x: left + inset,
  y: top + title + inset,
  w: right - left + 1 - inset * 2,
  h: bottom - top + 1 - title - inset * 2,
};
console.log(JSON.stringify({ left, right, top, bottom, crop }, null, 2));
await img.clone().crop(crop.x, crop.y, crop.w, crop.h).writeAsync(`${prev}/renders/tight-crop.jpg`);
