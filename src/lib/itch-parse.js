// Pure helpers for itch.io's lists of sales (no chrome.* usage; unit tested).

import { PICTURE_DOMAINS } from './constants.js';
import { parseDate, pictureUrl } from './util.js';

const SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (text) =>
  text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    if (name) return SIGNS[name.toLowerCase()] || all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

// "https://someone.itch.io/some-game" -> "someone.itch.io/some-game"
export function keyOf(url) {
  try {
    const u = new URL(url);
    const m = /^\/([\w-]+)\/?$/.exec(u.pathname);
    return u.protocol === 'https:' && /^[\w-]+\.itch\.io$/.test(u.host) && m ? `${u.host}/${m[1]}` : null;
  } catch {
    return null;
  }
}

// A page of a list of sales, which itch.io also gives as a feed (.xml)
//   -> { count, free: [{ key, title, url, image, endDate }] }, or null when the
// answer is something else. free: what costs nothing right now.
export function parseSales(xml, now = Date.now()) {
  if (typeof xml !== 'string' || !/<rss\b/.test(xml)) return null;
  const items = xml.split('<item>').slice(1);
  const free = [];
  for (const item of items) {
    const field = (name) => {
      const m = new RegExp(`<${name}>([^<]*)</${name}>`).exec(item);
      return m ? plain(m[1]).trim() : '';
    };
    const key = keyOf(field('link'));
    const title = field('plainTitle');
    const price = field('price');
    const endDate = parseDate(field('saleends'));
    if (!key || !title || field('discountpercent') !== '100' || !/0/.test(price) || /[1-9]/.test(price)) continue;
    if (endDate && endDate <= now) continue;
    free.push({ key, title, url: `https://${key}`, image: pictureUrl(field('imageurl'), PICTURE_DOMAINS.itch), endDate });
  }
  return { count: items.length, free };
}
