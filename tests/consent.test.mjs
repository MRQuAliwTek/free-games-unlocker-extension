// Before the user has agreed on the settings page nothing may run: no store
// page is opened and no request is sent, whatever wakes the extension up. The
// same goes for a store that a later version adds. The real service worker
// runs here against a stand-in for the browser's APIs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, local, session, visit, fresh, requests, until } from './fixtures/browser.mjs';
import { PLATFORMS } from '../src/lib/constants.js';

const HOSTS = {
  epic: 'store.epicgames.com',
  fab: 'www.fab.com',
  steam: 'store.steampowered.com',
  gog: 'www.gog.com',
  indiegala: 'freebies.indiegala.com',
  prime: 'luna.amazon.com',
  itch: 'itch.io',
  humble: 'www.humblebundle.com',
};
// Humble Bundle does not allow automatic tools: off until the user turns it on.
const IN_USE = PLATFORMS.filter((p) => p !== 'humble');

// What the stores answer while nobody is signed in there, or while someone is.
const panel = (name) => `<div class="user_panel_widget">${name ? `<span class="user_name">${name}</span>` : '<a href="/login">Log in</a>'}</div>`;
const answers = (signedIn) => ({
  'www.fab.com/i/users/me': [signedIn ? 200 : 401, {}],
  'store.steampowered.com/about/': [200, `<script>g_sessionID = "s"; g_AccountID = ${signedIn ? 7 : 0};</script>${signedIn ? '<span id="account_pulldown">SteamName</span>' : ''}`],
  'www.gog.com/userData.json': [200, { isLoggedIn: signedIn, username: signedIn ? 'GogName' : '' }],
  'freebies.indiegala.com/': [200, `<script>const userIsLogged = ${signedIn};</script><input name="csrfmiddlewaretoken" value="t"/>`],
  'luna.amazon.com/claims/home': [200, `<input name='csrf-key' value='t' />`],
  'luna.amazon.com/graphql': [200, { data: { currentUser: { isSignedIn: signedIn }, games: { items: [] } } }],
  'itch.io/games/on-sale': [200, panel(signedIn && 'ItchName')],
  'itch.io/games/on-sale.xml': [200, '<rss></rss>'],
});
const pages = (signedIn) => ({
  [HOSTS.epic]: { querySelector: () => ({ getAttribute: (name) => (name === 'displayname' ? 'EpicName' : String(signedIn)) }) },
  [HOSTS.humble]: { scripts: [{ textContent: `self.__next_f.push(${JSON.stringify([1, '{"id":"1","displayPrice":{}}'])})` }] },
});
const everywhere = (signedIn) => visit({ answer: ({ url }) => answers(signedIn)[url.host + url.pathname], page: ({ host }) => pages(signedIn)[host] });

await import('../src/background.js');
const { onInstalled, onStartup, onMessage } = chrome.runtime;

// The popup and the settings page talk to the service worker like this.
const send = (type, more = {}) =>
  new Promise((resolve) => onMessage.fire({ type, ...more }, { id: 'self', url: 'chrome-extension://self/ui/options.html' }, resolve));
function startWith(data) {
  fresh(data);
  everywhere(false);
}
// What left the extension: tabs and requests.
const outside = () => [...browser.opened.filter((url) => url !== 'settings page'), ...requests.map((r) => r.url.href)];
const visited = () => PLATFORMS.filter((p) => outside().some((url) => new URL(url).host === HOSTS[p]));
const forgetVisits = () => ((browser.opened = []), (requests.length = 0));
const finished = () => until(async () => !(await send('ui:getStatus')).busy);

/* --------------------------------- tests ------------------------------- */

test('a new installation opens the settings page and does nothing else until the user agrees', async () => {
  startWith({});
  await onInstalled.fire({ reason: 'install' });
  assert.deepEqual(browser.opened, ['settings page']);

  // Everything that starts a run once the user has agreed:
  await onStartup.fire();
  await chrome.windows.onCreated.fire({ type: 'normal', incognito: false });
  for (const name of ['periodic', 'kickoff', 'promo']) await chrome.alarms.onAlarm.fire({ name });
  assert.deepEqual(await send('ui:runNow'), { started: false, reason: 'consent' });
  await send('ui:saveSettings');
  await onInstalled.fire({ reason: 'update', previousVersion: '1.4.0' }); // an update is no consent
  await new Promise((r) => setTimeout(r));

  assert.deepEqual(outside(), [], 'nothing was opened or requested');
  assert.equal(browser.alarms.size, 0, 'nothing is scheduled');
  assert.equal(browser.badge, '!', 'the icon shows that the user is needed');
  assert.equal((await send('ui:getStatus')).consent, false);
});

test('agreeing starts the first run and the schedule', async () => {
  startWith({});
  session.data = { 'account:epic': 'Someone', 'account:steam': 'Someone' }; // signed out since
  assert.deepEqual(await send('ui:consent'), { started: true, platforms: IN_USE });
  assert.ok(local.data.consent.at > Date.now() - 5000, 'the time of the consent is kept');
  assert.deepEqual(local.data.consent.stores, PLATFORMS, 'and which stores it is about');
  assert.ok(browser.alarms.has('periodic'));
  await finished();
  assert.deepEqual(visited(), IN_USE);
  const status = await send('ui:getStatus');
  assert.equal(status.consent, true);
  assert.deepEqual(status.newStores, []);
  assert.deepEqual([status.epicAccount, status.steamAccount], [null, null], 'names of signed-out accounts are gone');
  for (const p of IN_USE) assert.equal(status.attention[p].kind, 'login', `${p} asks for a sign-in`);
  assert.deepEqual([...new Set(browser.notified.map((n) => n.split(':')[0]))], ['fgu-login'], 'one notification for all of them');
});

test('a run that the user starts replaces the one that was planned', async () => {
  startWith({ consent: { at: 1, stores: PLATFORMS } });
  await onInstalled.fire({ reason: 'update', previousVersion: '1.6.0' });
  assert.ok(browser.alarms.has('kickoff'), 'an update plans a run');
  assert.deepEqual((await send('ui:runNow', { only: 'fab' })).platforms, ['fab']);
  assert.ok(browser.alarms.has('kickoff'), 'the other stores still wait for it');
  await finished();
  assert.deepEqual((await send('ui:runNow')).platforms, IN_USE);
  assert.ok(!browser.alarms.has('kickoff'), 'all of them have just been started');
  await finished();
});

const NEW = PLATFORMS.filter((p) => !['epic', 'fab', 'steam'].includes(p)); // since 1.5

test('stores that a new version adds wait until the user has agreed to them', async () => {
  startWith({ consent: { at: 1 } }); // given to 1.4 or 1.5, which had three stores
  await onInstalled.fire({ reason: 'update', previousVersion: '1.5.0' });
  assert.deepEqual((await send('ui:runNow')).platforms, ['epic', 'fab', 'steam']);
  await finished();
  assert.deepEqual(visited(), ['epic', 'fab', 'steam']);
  assert.deepEqual(await send('ui:runNow', { only: 'gog' }), { started: false, reason: 'nothing' });
  let status = await send('ui:getStatus');
  assert.deepEqual([status.newStores, status.newStoresHidden], [NEW, false]);

  await send('ui:hideNewStores');
  status = await send('ui:getStatus');
  assert.deepEqual([status.newStores, status.newStoresHidden], [NEW, true], 'hiding the note is no consent');

  forgetVisits();
  assert.deepEqual((await send('ui:consent')).platforms, IN_USE);
  await finished();
  assert.deepEqual(visited(), IN_USE);
  assert.deepEqual((await send('ui:getStatus')).newStores, []);
});

test('a store that is switched off is left alone', async () => {
  startWith({ consent: { at: 1, stores: PLATFORMS }, attention: { gog: { kind: 'login' } } });
  await send('ui:saveSettings', { patch: { gog: { enabled: false }, prime: { enabled: false }, itch: { enabled: false } } });
  assert.equal(local.data.attention.gog, null, 'and does not ask for a sign-in any more');
  assert.deepEqual(await send('ui:runNow', { only: 'gog' }), { started: false, reason: 'nothing' });
  assert.deepEqual((await send('ui:runNow')).platforms, ['epic', 'fab', 'steam', 'indiegala']);
  await finished();
  assert.deepEqual(visited(), ['epic', 'fab', 'steam', 'indiegala']);
});

test('Humble Bundle is only opened once the user has turned it on', async () => {
  startWith({ consent: { at: 1, stores: PLATFORMS } });
  await chrome.alarms.onAlarm.fire({ name: 'periodic' });
  await until(() => outside().length > 0);
  await finished();
  assert.deepEqual(await send('ui:runNow', { only: 'humble' }), { started: false, reason: 'nothing' });
  assert.deepEqual(visited(), IN_USE);

  forgetVisits();
  await send('ui:saveSettings', { patch: { humble: { enabled: true } } });
  assert.deepEqual((await send('ui:runNow')).platforms, PLATFORMS);
  await finished();
  assert.deepEqual(visited(), PLATFORMS);
  assert.ok(!(await send('ui:getStatus')).attention.humble, 'nothing is free there, and no sign-in is needed');
});

test('resetting a store forgets its items, but no code that is still to be redeemed', async () => {
  const items = Object.fromEntries(PLATFORMS.filter((p) => !['fab', 'humble'].includes(p)).map((p) => [`${p}:items`, { x: { t: 'X', s: 'claimed', at: 1, n: 0 } }]));
  const codes = { x: { title: 'X', store: 'GOG', url: 'https://luna.amazon.com/', code: 'ABCD-EFGH', at: 1 } };
  startWith({ consent: { at: 1, stores: PLATFORMS }, ...items, 'fab:state': { failed: { x: {} } }, 'steam:state': { activations: [1], scan: {} }, 'gog:catalog': {}, 'gog:scan': {}, 'itch:scan': {}, 'itch:giveaways': { items: [] }, 'humble:giveaways': { items: [] }, 'prime:codes': codes, 'fab:access': { signedOut: 1 } });
  for (const platform of PLATFORMS) assert.deepEqual(await send('ui:reset', { platform }), { ok: true }, platform);
  const left = Object.keys(local.data).filter((k) => k.includes(':'));
  assert.deepEqual(left.sort(), ['prime:codes', 'steam:state']);
  assert.deepEqual(local.data['steam:state'], { activations: [1], cooldownUntil: 0 }, 'the limit of Steam is not forgotten either');

  assert.equal((await send('ui:getStatus')).primeCodes[0].code, 'ABCD-EFGH');
  await send('ui:codeDone', { key: 'x' });
  assert.deepEqual((await send('ui:getStatus')).primeCodes, []);
  assert.doesNotMatch(JSON.stringify(local.data), /ABCD-EFGH/);
  assert.equal((await send('ui:reset', { platform: 'other' })).error, 'unknown store');
});

test('the popup shows what itch.io lets one keep, and leaves Humble Bundle to the user', async () => {
  const game = (key, endDate = null) => ({ key, title: key, url: `https://example.com/${key}`, image: null, endDate });
  startWith({
    consent: { at: 1, stores: PLATFORMS },
    'itch:giveaways': { fetchedAt: 1, items: [game('open'), game('added'), game('download'), game('over', 1)] },
    'itch:items': { added: { t: 'added', s: 'claimed', at: 1, n: 0 }, download: { t: 'download', s: 'unavailable', at: 1, n: 0 } },
    'humble:giveaways': { fetchedAt: 1, items: [game('free'), game('over', 1)] },
    attention: { humble: { kind: 'claim', key: 'attn.humble.free', params: { titles: 'free' }, url: 'https://www.humblebundle.com/store/free' } },
  });
  const { itchGiveaways, humbleGiveaways } = await send('ui:getStatus');
  assert.deepEqual(itchGiveaways.items.map((g) => [g.key, g.status]), [['open', null], ['added', 'claimed']]);
  assert.deepEqual(humbleGiveaways.items.map((g) => [g.key, g.status]), [['free', 'needs_user']]);

  await send('ui:openAttention', { platform: 'humble' });
  assert.deepEqual(browser.opened, ['https://www.humblebundle.com/store/free']);
  assert.equal((await send('ui:getStatus')).attention.humble, null, 'opening the page is all the note asks for');
});

test('an installation that an earlier version has already run carries on without asking', async () => {
  startWith({ run: { lastFinishedAt: 1 }, state: { epicAccount: 'Someone', steamAccount: 'Someone', unseenClaims: 2 } });
  await onInstalled.fire({ reason: 'update', previousVersion: '1.3.4' });
  const status = await send('ui:getStatus');
  assert.equal(status.consent, true);
  assert.deepEqual(status.newStores, NEW, 'with the stores that it knew');
  assert.deepEqual([...browser.alarms.keys()].sort(), ['kickoff', 'periodic']);
  assert.deepEqual(browser.opened, [], 'the settings page does not open');
  assert.deepEqual(local.data.state, { unseenClaims: 2 }, 'account names are removed from the disk');
});

test('an update gives everything that has failed another chance', async () => {
  const failed = { Rock: { n: 3, t: 'Rock', m: 'Something went wrong', retryAt: 4e12 } };
  startWith({ consent: { at: 1, stores: PLATFORMS }, 'epic:items': { a: { s: 'failed' }, b: { s: 'not_free' }, c: { s: 'claimed' }, d: { s: 'requires_base' } }, 'fab:state': { failed } });
  await onInstalled.fire({ reason: 'update', previousVersion: '1.7.0' });
  assert.deepEqual(Object.keys(local.data['epic:items']), ['c', 'd']);
  assert.deepEqual(local.data['fab:state'].failed, { Rock: { ...failed.Rock, n: 0, retryAt: 0 } }, 'Fab would take days to find it again');
});

test('account names are never written to the disk', async () => {
  startWith({ consent: { at: 1, stores: PLATFORMS } });
  everywhere(true);
  await send('ui:runNow');
  await finished();
  const status = await send('ui:getStatus');
  assert.deepEqual([status.epicAccount, status.steamAccount, status.gogAccount, status.itchAccount], ['EpicName', 'SteamName', 'GogName', 'ItchName']);
  assert.doesNotMatch(JSON.stringify(await send('ui:export')), /EpicName|SteamName|GogName|ItchName/);
});
