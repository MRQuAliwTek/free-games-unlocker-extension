// Builds the release zip: dist/free-games-unlocker-<version>.zip, with
// manifest.json at the root and only what the extension needs at runtime
// (plus the license); tests and tools stay out. The same zip can be uploaded
// to the Chrome Web Store / Edge Add-ons or unpacked and loaded by hand.
// Runs tools/check.mjs first. No dependencies.
// Run: npm run pack   (or: node tools/pack.mjs)
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const INCLUDE = ['manifest.json', 'LICENSE', '_locales', 'icons', 'src', 'ui'];
const SKIP = (name) => name.startsWith('.') || /^(thumbs\.db|desktop\.ini)$/i.test(name) || name.endsWith('.map');

// 1) The project must pass the static check.
execFileSync(process.execPath, [join(root, 'tools', 'check.mjs')], { stdio: 'inherit' });

// 2) Files to pack.
const files = [];
function add(abs) {
  const st = statSync(abs);
  if (st.isDirectory()) {
    for (const name of readdirSync(abs).sort()) if (!SKIP(name)) add(join(abs, name));
  } else {
    files.push({ abs, name: relative(root, abs).split(sep).join('/'), mtime: st.mtime });
  }
}
for (const entry of INCLUDE) add(join(root, entry));

const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const names = new Set(files.map((f) => f.name));
const needed = [
  `_locales/${manifest.default_locale}/messages.json`,
  manifest.background.service_worker,
  manifest.action.default_popup,
  manifest.options_ui.page,
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
  ...manifest.content_scripts.flatMap((c) => c.js),
];
const missing = needed.filter((f) => !names.has(f));
if (missing.length) {
  console.error(`The zip would miss files the manifest uses: ${missing.join(', ')}`);
  process.exit(1);
}

// 3) A plain zip (deflate, UTF-8 names, forward slashes).
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

const parts = [];
const central = [];
let offset = 0;
let rawTotal = 0;
for (const f of files) {
  const data = readFileSync(f.abs);
  const deflated = deflateRawSync(data, { level: 9 });
  const method = deflated.length < data.length ? 8 : 0;
  const body = method === 8 ? deflated : data;
  const name = Buffer.from(f.name, 'utf8');
  const crc = crc32(data);
  const { time, date } = dosTime(f.mtime);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // version needed to extract (2.0)
  local.writeUInt16LE(0x0800, 6); // file names are UTF-8
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  parts.push(local, name, body);

  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(20, 4); // made by: 2.0
  entry.writeUInt16LE(20, 6);
  entry.writeUInt16LE(0x0800, 8);
  entry.writeUInt16LE(method, 10);
  entry.writeUInt16LE(time, 12);
  entry.writeUInt16LE(date, 14);
  entry.writeUInt32LE(crc, 16);
  entry.writeUInt32LE(body.length, 20);
  entry.writeUInt32LE(data.length, 24);
  entry.writeUInt16LE(name.length, 28);
  entry.writeUInt32LE(offset, 42); // extra, comment, disk and attributes stay 0
  central.push(entry, name);

  offset += local.length + name.length + body.length;
  rawTotal += data.length;
}
const directory = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);

const zip = Buffer.concat([...parts, directory, end]);
const outDir = join(root, 'dist');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, `free-games-unlocker-${manifest.version}.zip`);
writeFileSync(out, zip);
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`Packed ${files.length} files (${kb(rawTotal)}) into ${relative(root, out)} (${kb(zip.length)}).`);
