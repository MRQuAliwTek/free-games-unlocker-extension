// Pure helpers for IndieGala's freebies (no chrome.* usage; unit tested).

import { INDIEGALA, PICTURE_DOMAINS } from './constants.js';
import { isPlainObject, pictureUrl } from './util.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

// The id a product page sends when something is added to the library:
// dataToSend['gala_page_id'] = '9303ce41-…'
export const PRODUCT_ID = `gala_page_id['"\\]]*\\s*=\\s*['"]([\\w-]{6,64})['"]`;

// "https://freebies.indiegala.com/some-game" -> "some-game"
export function slugOf(url) {
  try {
    const u = new URL(url, INDIEGALA.HOME);
    const m = /^\/([a-z0-9][a-z0-9_-]*)\/?$/i.exec(u.pathname);
    return u.origin === INDIEGALA.ORIGIN && m ? m[1] : null;
  } catch {
    return null;
  }
}

// The cards of the freebies page -> [{ key, title, url, image, id }]. Every
// picture's address holds the id of its product.
export function parseFreebies(cards) {
  const seen = new Set();
  const out = [];
  for (const card of Array.isArray(cards) ? cards : []) {
    const slug = slugOf(card.url);
    const title = String(card.title || '').trim();
    if (!slug || !title || seen.has(slug)) continue;
    seen.add(slug);
    const id = new RegExp(`/products/(${UUID})/`, 'i').exec(card.image || '');
    out.push({ key: slug, title, url: `${INDIEGALA.HOME}${slug}`, image: pictureUrl(card.image, PICTURE_DOMAINS.indiegala), id: id ? id[1] : null });
  }
  return out;
}

export const addUrl = (id, slug) => `/developers/ajax/add-to-library/${encodeURIComponent(id)}/${encodeURIComponent(slug)}/freebies`;

// The answer to adding: { status: "ok" } for a new one, "added" for one that
// is in the library already, "login" / "auth" without a session.
export function classifyAdd(r) {
  if (!r) return { kind: 'retry' };
  if (r.challenge) return { kind: 'challenge' };
  const status = isPlainObject(r.json) && typeof r.json.status === 'string' ? r.json.status : '';
  if (status === 'ok') return { kind: 'ok' };
  if (status === 'added') return { kind: 'owned' };
  if (status === 'login' || status === 'auth' || r.status === 401) return { kind: 'auth' };
  if (r.status === 0 || r.status === 429 || r.status >= 500) return { kind: 'retry', message: r.error || `HTTP ${r.status}` };
  return { kind: 'failed', message: (status || (r.ok ? '' : `HTTP ${r.status}`)).slice(0, 200) };
}
