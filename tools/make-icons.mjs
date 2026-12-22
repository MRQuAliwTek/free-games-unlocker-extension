// Generates icons/icon{16,32,48,128}.png (an open padlock whose body is a game
// pad) and the same icon for the store pages (store/icon-*.png) without any
// dependency: signed-distance shapes, supersampling and a minimal PNG encoder.
// The pages in ui/ have the same drawing as inline SVG.
// Run: node tools/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distances (negative = inside).
function roundRect(x, y, x0, y0, x1, y1, r) {
  const dx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r;
  const dy = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

const circle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;

const plus = (x, y, cx, cy, arm, w, r) =>
  Math.min(roundRect(x, y, cx - arm, cy - w, cx + arm, cy + w, r), roundRect(x, y, cx - w, cy - arm, cx + w, cy + arm, r));

// The shackle: a half circle on two legs; `left` ends in the air.
function shackle(x, y, { x0, x1, top, left, right, w }) {
  const r = (x1 - x0) / 2;
  const leg = (lx, end) => Math.hypot(x - lx, y - Math.max(top + r, Math.min(end, y)));
  const arc = y <= top + r ? Math.abs(Math.hypot(x - x0 - r, y - top - r) - r) : Infinity;
  return Math.min(arc, leg(x0, left), leg(x1, right)) - w / 2;
}

const YELLOW = [255, 210, 63];
const INK = [21, 22, 29];
const WHITE = [255, 255, 255];
const PINK = [255, 111, 145];
const BLUE = [79, 191, 255];

// The drawing on a 128 x 128 grid. Small icons get fewer and thicker parts
// that sit on whole pixels (one pixel is 8 units at 16 px, 4 at 32 px).
const LARGE = {
  tile: [4, 4, 124, 124, 31],
  shackle: { x0: 43, x1: 85, top: 20, left: 46, right: 70, w: 11.5 },
  body: [19, 57, 109, 107, 22],
  pad: [45, 82, 12.5, 4.5, 2.4],
  pink: [91, 76, 6],
  blue: [76.5, 88, 6],
};
const DRAWINGS = {
  16: {
    tile: [0, 0, 128, 128, 30],
    shackle: { x0: 40, x1: 88, top: 24, left: 36, right: 70, w: 16 },
    body: [16, 56, 112, 112, 22],
    pad: [44, 84, 12, 4, 0],
    pink: [92, 76, 7],
    blue: [76, 92, 7],
  },
  32: {
    tile: [0, 0, 128, 128, 30],
    shackle: { x0: 42, x1: 86, top: 18, left: 44, right: 70, w: 12 },
    body: [16, 56, 112, 112, 23],
    pad: [44, 84, 14, 4, 1],
    pink: [92, 78, 6.5],
    blue: [76, 90, 6.5],
  },
};

function sample(d, x, y) {
  if (roundRect(x, y, ...d.tile) > 0) return null;
  if (roundRect(x, y, ...d.body) < 0) {
    if (plus(x, y, ...d.pad) < 0) return WHITE;
    if (circle(x, y, ...d.pink) < 0) return PINK;
    if (circle(x, y, ...d.blue) < 0) return BLUE;
    return INK;
  }
  return shackle(x, y, d.shackle) < 0 ? INK : YELLOW;
}

// `tile` is the width of the tile in px, centered on a transparent square of
// `size` px. Without it the drawing fills the square.
function render(size, { tile = 0, ss = 8 } = {}) {
  const drawing = DRAWINGS[size] || LARGE;
  const width = tile ? (tile * 128) / (drawing.tile[2] - drawing.tile[0]) : size;
  const offset = (size - width) / 2;
  const at = (p, s) => ((p + (s + 0.5) / ss - offset) / width) * 128;
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      let hits = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = sample(drawing, at(px, sx), at(py, sy));
          if (!c) continue;
          c.forEach((v, i) => (sum[i] += v));
          hits += 1;
        }
      }
      if (!hits) continue;
      const o = (py * size + px) * 4;
      sum.forEach((v, i) => (rgba[o + i] = Math.round(v / hits)));
      rgba[o + 3] = Math.round((hits / (ss * ss)) * 255);
    }
  }
  return rgba;
}

const files = [
  ...[16, 32, 48, 128].map((size) => [`icons/icon${size}.png`, size]),
  // Uploaded in the store dashboards, not packed. Chrome Web Store wants a
  // 96 px tile with 16 px of transparent space around it; Edge wants 300x300.
  ['store/icon-chrome-128.png', 128, { tile: 96 }],
  ['store/icon-edge-300.png', 300],
];
for (const [path, size, options] of files) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), encodePng(size, render(size, options)));
  console.log(path);
}
