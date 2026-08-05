import Jimp from "jimp";

const img = await Jimp.read("./src80.jpg");
const lum = (x, y) => {
  const p = Jimp.intToRGBA(img.getPixelColor(x, y));
  return 0.2126 * p.r + 0.7152 * p.g + 0.0722 * p.b;
};

let left = 0;
for (let x = 80; x < 500; x++) {
  let hit = 0;
  for (let y = 300; y < 900; y += 2) if (lum(x, y) > 200) hit++;
  if (hit > 200) {
    left = x;
    break;
  }
}
let right = 1919;
for (let x = 1840; x > 500; x--) {
  let hit = 0;
  for (let y = 300; y < 900; y += 2) if (lum(x, y) > 200) hit++;
  if (hit > 200) {
    right = x;
    break;
  }
}
let top = 0;
for (let y = 40; y < 400; y++) {
  let hit = 0,
    n = 0;
  for (let x = left; x <= right; x += 2) {
    n++;
    if (lum(x, y) > 200) hit++;
  }
  if (hit / n > 0.55) {
    top = y;
    break;
  }
}
let bottom = 1020;
for (let y = 1000; y >= 600; y--) {
  let hit = 0,
    n = 0;
  for (let x = left; x <= right; x += 2) {
    n++;
    if (lum(x, y) > 180) hit++;
  }
  if (hit / n > 0.4) {
    bottom = y;
    break;
  }
}

console.log({ left, right, top, bottom, w: right - left + 1, h: bottom - top + 1 });
await img
  .clone()
  .crop(left, top, right - left + 1, bottom - top + 1)
  .writeAsync("./odoo-page.jpg");
// full open browser window (no desk/taskbar)
await img.clone().crop(195, 31, 1551, 990).writeAsync("./odoo-window.jpg");
console.log("ok");
