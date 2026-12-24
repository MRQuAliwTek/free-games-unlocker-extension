// Pure helpers for itch.io's lists of sales (no chrome.* usage; unit tested).

import { PICTURE_DOMAINS } from './constants.js';
import { decodeEntities, tags, attribute, tagOfClass, fromClass, textAfter, fieldsOf } from './html.js';
import { parseDate, pictureUrl } from './util.js';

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
      return m ? decodeEntities(m[1]).trim() : '';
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

// The header of itch.io's own pages and of the download pages has a link to
// sign in with, or the account; the menus come after it. The pages of the games
// have none.
const panelOf = (html) => fromClass(html, 'user_panel_widget').split('header_dropdown')[0];
const hasSignIn = (panel) => tags(panel, 'a').some((tag) => /^(https:\/\/itch\.io)?\/login$/.test(attribute(tag, 'href')));

export function parseHeader(html) {
  const panel = panelOf(html);
  return { loaded: !!panel, loggedIn: !!panel && !hasSignIn(panel), accountName: textAfter(panel, tagOfClass(panel, 'user_name')).slice(0, 60) || null };
}

// The page of a game: whether it is in the library, and the token of its forms.
export function parseGame(html) {
  const token = tags(html, 'meta').find((tag) => attribute(tag, 'name') === 'csrf_token');
  return { owned: !!tagOfClass(html, 'ownership_reason'), token: attribute(token, 'value') };
}

// The download page of a game. claim: the form that adds the game to the
// library, { action, fields }, or null when there is none.
export function parseDownload(html) {
  const box = fromClass(html, 'claim_to_download_box').split('</form>')[0];
  const [form] = tags(box, 'form');
  return { loaded: !!tagOfClass(html, 'game_download_page'), signedOut: hasSignIn(panelOf(html)), claim: form ? { action: attribute(form, 'action') || '', fields: fieldsOf(box) } : null };
}
