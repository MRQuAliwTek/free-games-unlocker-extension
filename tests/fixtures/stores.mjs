// All stores at once, as far as every run needs them: who is signed in, and
// nothing that could be claimed. The answers have the shapes of 2026-12-24.
import { visit } from './browser.mjs';

export const HOSTS = {
  epic: 'store.epicgames.com',
  fab: 'www.fab.com',
  steam: 'store.steampowered.com',
  gog: 'www.gog.com',
  indiegala: 'freebies.indiegala.com',
  prime: 'luna.amazon.com',
  itch: 'itch.io',
  humble: 'www.humblebundle.com',
};

const panel = (name) => `<div class="user_panel_widget">${name ? `<span class="user_name">${name}</span>` : '<a href="/login">Log in</a>'}</div>`;
const NOW_FREE = [{ promotionalOffers: [{ startDate: '2020-01-01T00:00:00Z', endDate: '2099-01-01T00:00:00Z', discountSetting: { discountPercentage: 0 } }] }];
const giveaway = { id: 'a', namespace: 'ns', title: 'Game', price: { totalPrice: { discountPrice: 0, originalPrice: 1999 } }, promotions: { promotionalOffers: NOW_FREE, upcomingPromotionalOffers: [] } };
const answers = (is) => ({
  'store-site-backend-static.ak.epicgames.com/freeGamesPromotions': [200, { data: { Catalog: { searchStore: { elements: [giveaway] } } } }],
  'store.epicgames.com/graphql': [200, is('epic') ? { data: { Launcher: { e0: { namespace: 'ns', offerId: 'a', entitledToAllItemsInOffer: true } } } } : { errors: [{ status: 401 }] }],
  'www.fab.com/i/users/me': [is('fab') ? 200 : 401, {}],
  'www.fab.com/i/listings/search': [200, { results: [], cursors: { next: null }, aggregations: { totalListings: { value: 0 } } }],
  'store.steampowered.com/about/': [200, `<script>g_sessionID = "s"; g_AccountID = ${is('steam') ? 7 : 0};</script>${is('steam') ? '<span id="account_pulldown">SteamName</span>' : ''}`],
  'store.steampowered.com/dynamicstore/userdata/': [200, { rgOwnedPackages: [], rgOwnedApps: [] }],
  'www.gog.com/userData.json': [200, { isLoggedIn: is('gog'), username: is('gog') ? 'GogName' : '' }],
  'freebies.indiegala.com/': [200, `<script>const userIsLogged = ${is('indiegala')};</script><input name="csrfmiddlewaretoken" value="t"/>`],
  'luna.amazon.com/claims/home': [200, `<input name='csrf-key' value='t' />`],
  'luna.amazon.com/graphql': [200, { data: { currentUser: { isSignedIn: is('prime') }, games: { items: [] } } }],
  'itch.io/games/on-sale': [200, panel(is('itch') && 'ItchName')],
  'itch.io/games/on-sale.xml': [200, '<rss></rss>'],
});
const pages = (is) => ({
  [HOSTS.epic]: { querySelector: () => ({ getAttribute: (name) => (name === 'displayname' ? 'EpicName' : String(is('epic'))) }) },
  [HOSTS.humble]: { scripts: [{ textContent: `self.__next_f.push(${JSON.stringify([1, '{"id":"1","displayPrice":{}}'])})` }] },
});

// signedIn(store, request) -> whether the user is, as far as the request says so
// answer(request): what is answered instead, if anything
export const everywhere = (signedIn, { answer = () => null, ...more } = {}) =>
  visit({
    answer: async (request) => (await answer(request)) || answers((p) => signedIn(p, request))[request.url.host + request.path],
    page: ({ host }) => pages((p) => signedIn(p, { inTab: true }))[host],
    ...more,
  });
