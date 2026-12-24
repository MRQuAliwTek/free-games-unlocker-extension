// Pure helpers for Prime Gaming's data (no chrome.* usage; unit tested).

import { PRIME, PICTURE_DOMAINS } from './constants.js';
import { fieldsOf } from './html.js';
import { isPlainObject, parseDate, pictureUrl } from './util.js';

// The claims page asks for the same fields.
export const OFFERS_QUERY = `query FreeGames($pageSize: Int) {
  currentUser { isSignedIn isAmazonPrime isTwitchPrime }
  games: items(collectionType: FREE_GAMES, pageSize: $pageSize) {
    items {
      id
      isFGWP
      assets { title externalClaimLink cardMedia { defaultMedia { src1x type } } }
      offers {
        id
        startTime
        endTime
        offerSelfConnection {
          eligibility { isClaimed canClaim offerState missingRequiredAccountLink }
          orderInformation { id claimCode orderState }
        }
      }
    }
  }
}`;

export const CLAIM_MUTATION = `mutation placeOrdersDetailPage($input: PlaceOrdersInput!) {
  placeOrders(input: $input) {
    error { code }
    orderInformation { catalogOfferId claimCode id orderState }
  }
}`;

export const claimInput = (offerId) => ({
  input: { offerIds: [offerId], attributionChannel: JSON.stringify({ eventId: `ItemDetailRootPage:${offerId}`, page: 'ItemDetailPage' }) },
});

// Where a game goes: the end of its address says it ("/some-game-epic/dp/…").
const DESTINATIONS = [
  [/-epic$/, 'Epic Games'],
  [/-gog$/, 'GOG'],
  [/-(aga|amazon)$/, 'Amazon Games'],
  [/-(legacy|legacygames)$/, 'Legacy Games'],
  [/-(xbox|microsoft|ms|pc-xbox)$/, 'Microsoft'],
  [/-(ea|origin)$/, 'EA'],
  [/-(ubisoft|uplay)$/, 'Ubisoft'],
];

export const isPrimeHost = (host) => PRIME.HOSTS.includes(host);

// The claims page: the token of its requests, and the Luna address that Amazon
// has sent this country to.
export function parseHome(html, address) {
  const token = fieldsOf(html)['csrf-key'] || null;
  const { host, origin } = new URL(address);
  return { loaded: !!token && isPrimeHost(host), token, host, origin };
}

// "https://gaming.amazon.com/<name>/dp/<id>?…" -> the game's claim page and
// the store the game is delivered to.
export function claimPage(link, host = PRIME.HOSTS[0]) {
  try {
    const u = new URL(link);
    const m = /^(?:\/claims)?\/([\w%.-]+)\/dp\/([\w.-]+)\/?$/.exec(u.pathname);
    if (u.protocol !== 'https:' || !/^(gaming|luna)\.amazon\.[a-z.]+$/.test(u.hostname) || !m) return null;
    const name = m[1].toLowerCase();
    const to = DESTINATIONS.find(([rx]) => rx.test(name));
    return { url: `https://${isPrimeHost(host) ? host : PRIME.HOSTS[0]}/claims/${m[1]}/dp/${m[2]}`, store: to ? to[1] : null };
  } catch {
    return null;
  }
}

const bool = (v) => (typeof v === 'boolean' ? v : null);

// Orders come as a list. The code of one, for games redeemed at another store.
const codeOf = (orders) => {
  const found = [].concat(orders || []).find((o) => isPlainObject(o) && typeof o.claimCode === 'string' && o.claimCode.trim());
  return found ? found.claimCode.trim().slice(0, 200) : null;
};

function parseOffer(raw, now) {
  if (!isPlainObject(raw) || typeof raw.id !== 'string') return null;
  const self = raw.offerSelfConnection || {};
  const el = self.eligibility || {};
  const start = parseDate(raw.startTime);
  const endDate = parseDate(raw.endTime);
  const inTime = (!start || start <= now) && (!endDate || endDate > now);
  return {
    id: raw.id,
    endDate,
    live: el.offerState ? el.offerState === 'LIVE' : inTime,
    claimed: bool(el.isClaimed),
    canClaim: bool(el.canClaim),
    needsLink: el.missingRequiredAccountLink === true,
    code: codeOf(self.orderInformation),
  };
}

// The answer to OFFERS_QUERY -> { signedIn, member, games }, or null when it is
// something else. member: whether this account can take the games at all.
export function parseOffers(json, { host, now = Date.now() } = {}) {
  const data = isPlainObject(json) && isPlainObject(json.data) ? json.data : null;
  if (!data || !isPlainObject(data.currentUser) || !isPlainObject(data.games) || !Array.isArray(data.games.items)) return null;
  const games = [];
  for (const item of data.games.items) {
    if (!isPlainObject(item) || typeof item.id !== 'string') continue;
    const assets = isPlainObject(item.assets) ? item.assets : {};
    const title = typeof assets.title === 'string' ? assets.title.trim() : '';
    const page = claimPage(assets.externalClaimLink, host);
    const offers = (Array.isArray(item.offers) ? item.offers : []).map((o) => parseOffer(o, now)).filter((o) => o && o.live);
    // A game may list an older offer beside the current one.
    const offer = offers.find((o) => o.claimed) || offers.find((o) => o.canClaim) || offers[0];
    if (!title || !page || !offer) continue;
    const media = assets.cardMedia && assets.cardMedia.defaultMedia;
    games.push({ key: item.id, title, url: page.url, store: page.store, image: pictureUrl(media && media.src1x, PICTURE_DOMAINS.prime), offerId: offer.id, endDate: offer.endDate, claimed: offer.claimed, canClaim: offer.canClaim, needsLink: offer.needsLink, code: offer.code });
  }
  const user = data.currentUser;
  return {
    signedIn: user.isSignedIn === true,
    member: user.isAmazonPrime === true || user.isTwitchPrime === true || games.some((g) => g.canClaim || g.claimed),
    games,
  };
}

const FAILED_STATES = ['FAILED', 'FAILED_PARENTAL_CONTROL', 'ERRORED'];

// The answer to CLAIM_MUTATION: { kind: 'ok' | 'auth' | 'retry' | 'failed',
// message, code }. "ok" only means that the order was taken; whether the game
// is claimed is asked for afterwards (see OFFERS_QUERY).
export function parseClaim(r) {
  if (!r || r.status === 0 || r.status === 429) return { kind: 'retry', message: (r && r.error) || 'HTTP 429' };
  if (!r.ok || !isPlainObject(r.json)) return { kind: r.status === 401 ? 'auth' : 'failed', message: `HTTP ${r.status}` };
  const placed = isPlainObject(r.json.data) ? r.json.data.placeOrders : null;
  if (!isPlainObject(placed)) {
    const first = [].concat(r.json.errors || [])[0];
    return { kind: 'failed', message: String((first && first.message) || '').slice(0, 200) };
  }
  const error = placed.error && placed.error.code;
  if (error) return { kind: error === 'NOT_SIGNED_IN' ? 'auth' : 'failed', message: String(error) };
  const orders = [].concat(placed.orderInformation || []).filter(isPlainObject);
  const bad = orders.find((o) => FAILED_STATES.includes(o.orderState));
  return bad ? { kind: 'failed', message: bad.orderState } : { kind: 'ok', code: codeOf(orders) };
}

// Where a code is redeemed. GOG's page takes it from the address; for the
// other stores the game's page at Amazon shows the way.
export function redeemUrl({ store, code, url }) {
  return store === 'GOG' && /^[A-Z0-9-]{8,40}$/i.test(code || '') ? `https://www.gog.com/redeem/${encodeURIComponent(code)}` : url;
}
