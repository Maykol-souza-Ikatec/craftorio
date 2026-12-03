// A visual baseline of an element tolerates a size off by a pixel or two. Playwright takes an element's
// screenshot on the whole pixels around its box (floor of the top, ceil of the bottom), so a box at a
// fractional position measures 1390 px on one machine and 1391 px on the next with the same content,
// and toHaveScreenshot fails a size difference whatever maxDiffPixelRatio says (the Backlog Board,
// release 1.5.0). fitToBaseline(locator, name), called right before `toHaveScreenshot(name)`, gives the
// element the committed baseline's width and height when its own differ by SLACK px or less; a bigger
// difference is a real change and still fails, and with no baseline yet (a new one, or
// --update-snapshots recording it) the element keeps its own size.

const fs = require('fs');
const path = require('path');

const SLACK = 2;
const SCREENSHOTS = path.join(__dirname, '..', '__screenshots__');

// the baseline's file, as playwright.config.js's snapshotPathTemplate names it: <name>-<platform>.png
const baselineFile = (name) => path.join(SCREENSHOTS, `${name.replace(/\.png$/i, '')}-${process.platform}.png`);

// a PNG's width and height, from its IHDR chunk
function pngSize(file) {
  const head = Buffer.alloc(24);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, head, 0, 24, 0); } finally { fs.closeSync(fd); }
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

// the whole pixels Playwright's element screenshot takes around a CSS box
const enclosing = (box) => ({
  width: Math.ceil(box.x + box.width - 1e-3) - Math.floor(box.x + 1e-3),
  height: Math.ceil(box.y + box.height - 1e-3) - Math.floor(box.y + 1e-3),
});

async function fitToBaseline(locator, name) {
  const file = baselineFile(name);
  if (!fs.existsSync(file)) return;
  const want = pngSize(file);
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) return;
  const got = enclosing(box);
  const dw = want.width - got.width;
  const dh = want.height - got.height;
  if ((dw === 0 && dh === 0) || Math.abs(dw) > SLACK || Math.abs(dh) > SLACK) return;
  await locator.evaluate((el, size) => {
    el.style.boxSizing = 'border-box';
    for (const [prop, px] of [['width', size.width], ['height', size.height]]) {
      if (px == null) continue;
      el.style.setProperty(prop, `${px}px`, 'important');
      el.style.setProperty(`min-${prop}`, `${px}px`, 'important');
      el.style.setProperty(`max-${prop}`, `${px}px`, 'important');
    }
    el.style.overflow = 'hidden';
  }, { width: dw ? box.width + dw : null, height: dh ? box.height + dh : null });
}

module.exports = { fitToBaseline, SLACK, pngSize, enclosing };
