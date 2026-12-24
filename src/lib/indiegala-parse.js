// Pure helpers for IndieGala's freebies (no chrome.* usage; unit tested).

import { INDIEGALA, PICTURE_DOMAINS } from './constants.js';
import { tags, attribute, tagOfClass, textAfter, fieldsOf } from './html.js';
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

// The freebies page: who is signed in, the token of its requests, and its
// cards as games: [{ key, title, url, image, id }]. Every picture's address
// holds the id of its product.
export function parseFreebies(html) {
  const token = fieldsOf(html).csrfmiddlewaretoken || null;
  const logged = /\buserIsLogged\s*=\s*(true|false)/i.exec(html);
  const games = new Map();
  for (const card of String(html || '').split(/class="[^"]*\bproducts-col-inner\b/).slice(1)) {
    const link = tags(card, 'a')[0];
    const slug = slugOf(attribute(link, 'href') || '');
    const title = textAfter(card, tagOfClass(card, 'product-title'));
    if (!slug || !title || games.has(slug)) continue;
    const picture = tags(card, 'img')[0];
    const image = attribute(picture, 'data-img-src') || attribute(picture, 'src') || '';
    const id = new RegExp(`/products/(${UUID})/`, 'i').exec(image);
    games.set(slug, { key: slug, title, url: `${INDIEGALA.HOME}${slug}`, image: pictureUrl(image, PICTURE_DOMAINS.indiegala), id: id ? id[1] : null });
  }
  return { loaded: !!token && !!logged, loggedIn: !!logged && logged[1].toLowerCase() === 'true', token, games: [...games.values()] };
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
