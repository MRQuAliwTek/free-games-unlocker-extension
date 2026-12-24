// Before the user has agreed on the settings page nothing may run: no store
// page is opened and no request is sent, whatever wakes the extension up. The
// same goes for a store that a later version adds. The real service worker
// runs here against a stand-in for the browser's APIs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORMS } from '../src/lib/constants.js';

/* ------------------------ stand-in for the browser --------------------- */

const listeners = {};
const event = (name) => ({ addListener: (fn) => (listeners[name] = fn), removeListener: () => {} });
const storageArea = () => {
  const area = {
    data: {},
    async get(keys) {
      const wanted = keys === null ? Object.keys(area.data) : [keys].flat().filter((k) => k in area.data);
      return structuredClone(Object.fromEntries(wanted.map((k) => [k, area.data[k]])));
    },
    async set(values) {
      Object.assign(area.data, structuredClone(values));
    },
    async remove(keys) {
      for (const k of [keys].flat()) delete area.data[k];
    },
  };
  return area;
};
const local = storageArea();
const session = storageArea();
const alarms = new Map();
let opened = []; // everything that left the extension: tabs and requests
let badge = '';
let notified = [];
// What the store pages answer: they loaded, but nobody is signed in.
const PAGES = {
  epicPageInfo: { navFound: true, loggedIn: false },
  steamPageInfo: { storeLoaded: true, loggedIn: false },
  gogPageInfo: { loaded: true, loggedIn: false, sections: 9, giveaway: null },
  indiegalaPageInfo: { loaded: true, loggedIn: false, cards: [] },
  primePageInfo: { loaded: true, host: 'luna.amazon.com' },
  pageFetch: (url) => (url === '/graphql' ? { ok: true, status: 200, json: { data: { currentUser: { isSignedIn: false }, games: { items: [] } } } } : { ok: false, status: 401 }),
};
const HOSTS = {
  epic: 'store.epicgames.com',
  fab: 'www.fab.com',
  steam: 'store.steampowered.com',
  gog: 'www.gog.com',
  indiegala: 'freebies.indiegala.com',
  prime: 'luna.amazon.com',
};

globalThis.fetch = async (url) => {
  opened.push(String(url));
  return { ok: true, status: 200, json: async () => ({}) };
};
globalThis.chrome = {
  storage: { local, session, onChanged: event('storage') },
  alarms: {
    create: async (name, info) => alarms.set(name, info),
    clear: async (name) => alarms.delete(name),
    get: async (name) => alarms.get(name),
    getAll: async () => [...alarms].map(([name, info]) => ({ name, scheduledTime: Date.now() + (info.delayInMinutes || 1) * 60e3 })),
    onAlarm: event('alarm'),
  },
  tabs: {
    create: async ({ url }) => ({ id: opened.push(url) }),
    get: async (id) => ({ id, status: 'complete' }),
    remove: async () => {},
    onUpdated: event('tabUpdated'),
    onRemoved: event('tabRemoved'),
  },
  windows: {
    WINDOW_ID_NONE: -1,
    getLastFocused: async () => ({ id: 1 }),
    getAll: async () => [{ id: 1, incognito: false }],
    onCreated: event('window'),
  },
  scripting: {
    executeScript: async ({ func, args = [] }) => {
      const answer = PAGES[func.name];
      return [{ result: typeof answer === 'function' ? answer(...args) : answer }];
    },
  },
  action: { setBadgeText: async ({ text }) => (badge = text), setBadgeBackgroundColor: async () => {} },
  notifications: { create: async (id) => notified.push(id), onClicked: event('notification') },
  runtime: {
    id: 'self',
    getURL: (path) => `chrome-extension://self/${path}`,
    getManifest: () => ({ version: '1.4.0' }),
    getPlatformInfo: async () => ({}),
    openOptionsPage: async () => opened.push('settings page'),
    onInstalled: event('installed'),
    onStartup: event('startup'),
    onMessage: event('message'),
  },
  i18n: { getUILanguage: () => 'en' },
};

await import('../src/background.js');

// The popup and the settings page talk to the service worker like this.
const send = (type, more = {}) =>
  new Promise((resolve) => listeners.message({ type, ...more }, { id: 'self', url: 'chrome-extension://self/ui/options.html' }, resolve));
const settle = () => new Promise((r) => setTimeout(r, 30));
async function until(check) {
  for (let i = 0; i < 200 && !(await check()); i++) await settle();
  assert.ok(await check(), `still waiting for: ${check}`);
}
function startWith(data) {
  local.data = structuredClone(data);
  session.data = {};
  alarms.clear();
  opened = [];
  notified = [];
}
const outside = () => opened.filter((x) => x !== 'settings page');
const visited = () => PLATFORMS.filter((p) => outside().some((url) => new URL(url).host === HOSTS[p]));
const finished = () => until(async () => !(await send('ui:getStatus')).busy);

/* --------------------------------- tests ------------------------------- */

test('a new installation opens the settings page and does nothing else until the user agrees', async () => {
  startWith({});
  await listeners.installed({ reason: 'install' });
  assert.deepEqual(opened, ['settings page']);

  // Everything that starts a run once the user has agreed:
  await listeners.startup();
  await listeners.window({ type: 'normal', incognito: false });
  for (const name of ['periodic', 'kickoff', 'promo']) await listeners.alarm({ name });
  assert.deepEqual(await send('ui:runNow'), { started: false, reason: 'consent' });
  await send('ui:saveSettings');
  await listeners.installed({ reason: 'update', previousVersion: '1.4.0' }); // an update is no consent
  await settle();

  assert.deepEqual(outside(), [], 'nothing was opened or requested');
  assert.equal(alarms.size, 0, 'nothing is scheduled');
  assert.equal(badge, '!', 'the icon shows that the user is needed');
  assert.equal((await send('ui:getStatus')).consent, false);
});

test('agreeing starts the first run and the schedule', async () => {
  startWith({});
  session.data = { 'account:epic': 'Someone', 'account:steam': 'Someone' }; // signed out since
  assert.deepEqual(await send('ui:consent'), { started: true, platforms: PLATFORMS });
  assert.ok(local.data.consent.at > Date.now() - 5000, 'the time of the consent is kept');
  assert.deepEqual(local.data.consent.stores, PLATFORMS, 'and which stores it is about');
  assert.ok(alarms.has('periodic'));
  await finished();
  assert.deepEqual(visited(), PLATFORMS);
  const status = await send('ui:getStatus');
  assert.equal(status.consent, true);
  assert.deepEqual(status.newStores, []);
  assert.deepEqual([status.epicAccount, status.steamAccount], [null, null], 'names of signed-out accounts are gone');
  for (const p of PLATFORMS) assert.equal(status.attention[p].kind, 'login', `${p} asks for a sign-in`);
  assert.deepEqual([...new Set(notified)], ['fgu-login'], 'one notification for all of them');
});

test('a run that the user starts replaces the one that was planned', async () => {
  startWith({ consent: { at: 1, stores: PLATFORMS } });
  await listeners.installed({ reason: 'update', previousVersion: '1.6.0' });
  assert.ok(alarms.has('kickoff'), 'an update plans a run');
  assert.deepEqual((await send('ui:runNow', { only: 'fab' })).platforms, ['fab']);
  assert.ok(alarms.has('kickoff'), 'the other stores still wait for it');
  await finished();
  assert.deepEqual((await send('ui:runNow')).platforms, PLATFORMS);
  assert.ok(!alarms.has('kickoff'), 'all of them have just been started');
  await finished();
});

test('stores that a new version adds wait until the user has agreed to them', async () => {
  startWith({ consent: { at: 1 } }); // given to 1.4 or 1.5, which had three stores
  await listeners.installed({ reason: 'update', previousVersion: '1.5.0' });
  assert.deepEqual((await send('ui:runNow')).platforms, ['epic', 'fab', 'steam']);
  await finished();
  assert.deepEqual(visited(), ['epic', 'fab', 'steam']);
  assert.deepEqual(await send('ui:runNow', { only: 'gog' }), { started: false, reason: 'nothing' });
  let status = await send('ui:getStatus');
  assert.deepEqual([status.newStores, status.newStoresHidden], [['gog', 'indiegala', 'prime'], false]);

  await send('ui:hideNewStores');
  status = await send('ui:getStatus');
  assert.deepEqual([status.newStores.length, status.newStoresHidden], [3, true], 'hiding the note is no consent');

  opened = [];
  assert.deepEqual((await send('ui:consent')).platforms, PLATFORMS);
  await finished();
  assert.deepEqual(visited(), PLATFORMS);
  assert.deepEqual((await send('ui:getStatus')).newStores, []);
});

test('a store that is switched off is left alone', async () => {
  startWith({ consent: { at: 1, stores: PLATFORMS }, attention: { gog: { kind: 'login' } } });
  await send('ui:saveSettings', { patch: { gog: { enabled: false }, prime: { enabled: false } } });
  assert.equal(local.data.attention.gog, null, 'and does not ask for a sign-in any more');
  assert.deepEqual(await send('ui:runNow', { only: 'gog' }), { started: false, reason: 'nothing' });
  assert.deepEqual((await send('ui:runNow')).platforms, ['epic', 'fab', 'steam', 'indiegala']);
  await finished();
  assert.deepEqual(visited(), ['epic', 'fab', 'steam', 'indiegala']);
});

test('resetting a store forgets its items, but no code that is still to be redeemed', async () => {
  const items = Object.fromEntries(PLATFORMS.filter((p) => p !== 'fab').map((p) => [`${p}:items`, { x: { t: 'X', s: 'claimed', at: 1, n: 0 } }]));
  const codes = { x: { title: 'X', store: 'GOG', url: 'https://luna.amazon.com/', code: 'ABCD-EFGH', at: 1 } };
  startWith({ consent: { at: 1, stores: PLATFORMS }, ...items, 'fab:state': { failed: { x: {} } }, 'steam:state': { activations: [1], scan: {} }, 'gog:catalog': {}, 'gog:scan': {}, 'prime:codes': codes });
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

test('an installation that an earlier version has already run carries on without asking', async () => {
  startWith({ run: { lastFinishedAt: 1 }, state: { epicAccount: 'Someone', steamAccount: 'Someone', unseenClaims: 2 } });
  await listeners.installed({ reason: 'update', previousVersion: '1.3.4' });
  const status = await send('ui:getStatus');
  assert.equal(status.consent, true);
  assert.deepEqual(status.newStores, ['gog', 'indiegala', 'prime'], 'with the stores that it knew');
  assert.deepEqual([...alarms.keys()].sort(), ['kickoff', 'periodic']);
  assert.deepEqual(opened, [], 'the settings page does not open');
  assert.deepEqual(local.data.state, { unseenClaims: 2 }, 'account names are removed from the disk');
});

test('account names are never written to the disk', async () => {
  startWith({ consent: { at: 1, stores: PLATFORMS } });
  const { epicPageInfo, steamPageInfo, gogPageInfo } = PAGES;
  PAGES.epicPageInfo = { navFound: true, loggedIn: true, displayName: 'EpicName' };
  PAGES.steamPageInfo = { storeLoaded: true, loggedIn: true, accountName: 'SteamName' };
  PAGES.gogPageInfo = { ...gogPageInfo, loggedIn: true, accountName: 'GogName' };
  try {
    await send('ui:runNow');
    await finished();
    const status = await send('ui:getStatus');
    assert.deepEqual([status.epicAccount, status.steamAccount, status.gogAccount], ['EpicName', 'SteamName', 'GogName']);
    assert.doesNotMatch(JSON.stringify(await send('ui:export')), /EpicName|SteamName|GogName/);
  } finally {
    Object.assign(PAGES, { epicPageInfo, steamPageInfo, gogPageInfo });
  }
});
