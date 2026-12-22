// Before the user has agreed on the settings page nothing may run: no store
// page is opened and no request is sent, whatever wakes the extension up. The
// real service worker runs here against a stand-in for the browser's APIs.
import test from 'node:test';
import assert from 'node:assert/strict';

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
  };
  return area;
};
const local = storageArea();
const session = storageArea();
const alarms = new Map();
let opened = []; // everything that left the extension: tabs and requests
let badge = '';
// What the store pages answer: they loaded, but nobody is signed in.
const PAGES = {
  epicPageInfo: { navFound: true, loggedIn: false },
  steamPageInfo: { storeLoaded: true, loggedIn: false },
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
  scripting: { executeScript: async ({ func }) => [{ result: PAGES[func.name] ?? { status: 401, ok: false } }] },
  action: { setBadgeText: async ({ text }) => (badge = text), setBadgeBackgroundColor: async () => {} },
  notifications: { create: async () => {}, onClicked: event('notification') },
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
const send = (type) =>
  new Promise((resolve) => listeners.message({ type }, { id: 'self', url: 'chrome-extension://self/ui/options.html' }, resolve));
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
}
const outside = () => opened.filter((x) => x !== 'settings page');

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
  assert.deepEqual(await send('ui:consent'), { started: true, platforms: ['epic', 'fab', 'steam'] });
  assert.ok(local.data.consent.at > Date.now() - 5000, 'the time of the consent is kept');
  assert.ok(alarms.has('periodic'));
  await until(async () => !(await send('ui:getStatus')).busy);
  for (const store of ['store.epicgames.com', 'www.fab.com', 'store.steampowered.com']) {
    assert.ok(outside().some((url) => new URL(url).host === store), `${store} was opened`);
  }
  const status = await send('ui:getStatus');
  assert.equal(status.consent, true);
  assert.deepEqual([status.epicAccount, status.steamAccount], [null, null], 'names of signed-out accounts are gone');
});

test('an installation that an earlier version has already run carries on without asking', async () => {
  startWith({ run: { lastFinishedAt: 1 }, state: { epicAccount: 'Someone', steamAccount: 'Someone', unseenClaims: 2 } });
  await listeners.installed({ reason: 'update', previousVersion: '1.3.4' });
  assert.equal((await send('ui:getStatus')).consent, true);
  assert.deepEqual([...alarms.keys()].sort(), ['kickoff', 'periodic']);
  assert.deepEqual(opened, [], 'the settings page does not open');
  assert.deepEqual(local.data.state, { unseenClaims: 2 }, 'account names are removed from the disk');
});

test('account names are never written to the disk', async () => {
  startWith({ consent: { at: 1 } });
  const { epicPageInfo, steamPageInfo } = PAGES;
  PAGES.epicPageInfo = { navFound: true, loggedIn: true, displayName: 'EpicName' };
  PAGES.steamPageInfo = { storeLoaded: true, loggedIn: true, accountName: 'SteamName' };
  try {
    await send('ui:runNow');
    await until(async () => !(await send('ui:getStatus')).busy);
    const status = await send('ui:getStatus');
    assert.deepEqual([status.epicAccount, status.steamAccount], ['EpicName', 'SteamName']);
    assert.doesNotMatch(JSON.stringify(await send('ui:export')), /EpicName|SteamName/);
  } finally {
    Object.assign(PAGES, { epicPageInfo, steamPageInfo });
  }
});
