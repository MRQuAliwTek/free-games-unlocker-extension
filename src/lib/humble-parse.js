// Pure helpers for Humble Bundle's store page (no chrome.* usage; unit tested).

import { HUMBLE, PICTURE_DOMAINS } from './constants.js';
import { isPlainObject, parseDate, pictureUrl } from './util.js';

const PRICE = '"displayPrice":{';

// The object of a text that starts at `from`, or null.
function objectAt(text, from) {
  let depth = 0;
  let quoted = false;
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (c === '\\') i += 1;
    else if (c === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (c === '{') depth += 1;
    else if (c === '}' && (depth -= 1) === 0) {
      try {
        return JSON.parse(text.slice(from, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

// The data the store page is built from -> its products, as the site has them.
export function productsOf(data) {
  const products = [];
  for (let at = data.indexOf(PRICE); at >= 0; at = data.indexOf(PRICE, at + 1)) {
    const product = objectAt(data, data.lastIndexOf('{"id":"', at));
    if (isPlainObject(product) && isPlainObject(product.displayPrice)) products.push(product);
  }
  return products;
}

const cents = (price) => (isPlainObject(price) && Number.isFinite(price.centAmount) ? price.centAmount : null);

// What normally costs money and is free right now
//   -> [{ key, title, url, image, endDate }]
export function freeProducts(products, now = Date.now()) {
  const free = new Map();
  for (const { slug, title, thumbnail, displayPrice } of products) {
    const endDate = parseDate(displayPrice.validUntil);
    if (cents(displayPrice.currentPrice) !== 0 || !(cents(displayPrice.basePrice) > 0) || (endDate && endDate <= now)) continue;
    if (typeof title !== 'string' || !/^[\w-]+$/.test(slug)) continue;
    free.set(slug, { key: slug, title: title.trim(), url: `${HUMBLE.HOME}/${slug}`, image: pictureUrl(thumbnail, PICTURE_DOMAINS.humble), endDate });
  }
  return [...free.values()];
}
