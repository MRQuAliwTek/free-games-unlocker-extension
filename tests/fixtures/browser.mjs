// Stand-ins for the browser and for the stores. The real modules of the
// extension run against them. As in the browser, only plain data gets into the
// storage and into the scripts of a page, and only the text of those scripts.
import { AsyncLocalStorage } from 'node:async_hooks';

const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

// Pauses are over at once, and the clock is put forward instead. What limits the
// time that something may take is left as it is, but no test has to wait for it.
const { setTimeout: wait, setInterval: repeat } = globalThis;
const now = Date.now;
let skipped = 0;
export const skip = (ms) => (skipped += ms);
Date.now = () => now() + skipped;
globalThis.setTimeout = (fn, ms = 0, ...args) => {
  if (ms >= 30e3) return wait(fn, ms, ...args).unref();
  return wait(() => {
    skip(ms);
    fn(...args);
  }, 0);
};
globalThis.setInterval = (fn) => repeat(fn, 5);
export async function until(check) {
  const limit = now() + 10e3;
  while (!(await check())) {
    if (now() > limit) throw new Error(`still waiting for: ${check}`);
    await new Promise((r) => wait(r, 5));
  }
}

function area() {
  const self = {
    data: {},
    get: async (keys) => plain(keys === null ? self.data : Object.fromEntries([keys].flat().filter((k) => k in self.data).map((k) => [k, self.data[k]]))),
    set: async (values) => void Object.assign(self.data, plain(values)),
    remove: async (keys) => [keys].flat().forEach((k) => delete self.data[k]),
  };
  return self;
}
export const local = area();
export const session = area();

function event() {
  const listeners = new Set();
  return {
    addListener: (fn) => listeners.add(fn),
    removeListener: (fn) => listeners.delete(fn),
    fire: (...args) => Promise.all([...listeners].map((fn) => fn(...args))),
  };
}

/* ------------------------------- the browser --------------------------- */

export const browser = {
  tabs: new Map(),
  groups: new Map(),
  alarms: new Map(),
  rules: new Map(), // the rules that change the headers of requests
};
let nextId = 1;

const find = (what, id) => {
  if (!browser[what].has(id)) throw new Error(`No ${what} with id: ${id}.`);
  return browser[what].get(id);
};
function goTo(tab, url) {
  tab.url = stores.leadsTo(url);
  browser.opened.push(url);
  for (const status of ['loading', 'complete']) chrome.tabs.onUpdated.fire(tab.id, { status });
  stores.arrived(tab);
}

globalThis.chrome = {
  storage: { local, session, onChanged: event() },
  tabs: {
    create: async ({ url, windowId = 1, active = true }) => {
      const tab = { id: nextId++, windowId, active, groupId: -1, status: 'complete' };
      browser.tabs.set(tab.id, tab);
      browser.created.push(url);
      goTo(tab, url);
      return { ...tab };
    },
    update: async (id, { url, ...changes }) => {
      const tab = Object.assign(find('tabs', id), changes);
      if (url) goTo(tab, url);
      return { ...tab };
    },
    get: async (id) => ({ ...find('tabs', id) }),
    query: async ({ groupId }) => [...browser.tabs.values()].filter((tab) => tab.groupId === groupId).map((tab) => ({ ...tab })),
    remove: async (id) => {
      const { groupId } = find('tabs', id);
      browser.tabs.delete(id);
      if (![...browser.tabs.values()].some((tab) => tab.groupId === groupId)) browser.groups.delete(groupId);
      chrome.tabs.onRemoved.fire(id);
    },
    group: async ({ tabIds, groupId, createProperties }) => {
      const group = groupId === undefined ? { id: nextId++, title: '', color: 'grey', collapsed: false, ...createProperties } : find('groups', groupId);
      browser.groups.set(group.id, group);
      find('tabs', tabIds).groupId = group.id;
      browser.grouped.push(tabIds);
      return group.id;
    },
    onUpdated: event(),
    onRemoved: event(),
  },
  tabGroups: {
    query: async ({ title }) => [...browser.groups.values()].filter((group) => group.title === title).map((group) => ({ ...group })),
    update: async (id, changes) => ({ ...Object.assign(find('groups', id), changes) }),
  },
  windows: {
    WINDOW_ID_NONE: -1,
    getLastFocused: async () => ({ id: 1 }),
    getAll: async () => [{ id: 1, incognito: false }],
    update: async () => {},
    onCreated: event(),
  },
  scripting: {
    executeScript: async ({ target: { tabId }, func, args = [] }) => {
      const page = { tabId, url: new URL(find('tabs', tabId).url) };
      const { onRemoved } = chrome.tabs;
      let gone;
      const closed = new Promise((_, reject) => onRemoved.addListener((gone = (id) => id === tabId && reject(new Error('The tab was closed.')))));
      const answer = inPage.run(page, async () => (0, eval)(`(${func})`)(...plain(args)));
      const result = await Promise.race([answer, closed]).finally(() => onRemoved.removeListener(gone));
      return [{ result: plain(result) ?? null }];
    },
  },
  declarativeNetRequest: {
    updateSessionRules: async ({ removeRuleIds, addRules }) => {
      for (const id of removeRuleIds) browser.rules.delete(id);
      for (const rule of addRules) browser.rules.set(rule.id, plain(rule));
    },
  },
  alarms: {
    create: async (name, info) => browser.alarms.set(name, info),
    clear: async (name) => browser.alarms.delete(name),
    get: async (name) => browser.alarms.get(name),
    getAll: async () => [...browser.alarms].map(([name, info]) => ({ name, scheduledTime: info.when || Date.now() + (info.delayInMinutes || 1) * 60e3 })),
    onAlarm: event(),
  },
  action: { setBadgeText: async ({ text }) => (browser.badge = text), setBadgeBackgroundColor: async () => {} },
  notifications: { create: async (id, { message }) => browser.notified.push(`${id}: ${message}`), onClicked: event() },
  runtime: {
    id: 'self',
    getURL: (path) => `chrome-extension://self/${path}`,
    getManifest: () => ({ version: '1.8.2' }),
    getPlatformInfo: async () => ({}),
    openOptionsPage: async () => browser.opened.push('settings page'),
    onInstalled: event(),
    onStartup: event(),
    onMessage: event(),
  },
  i18n: { getUILanguage: () => 'en' },
};

// The extension may read cookies while the user has it run in the background.
export function allowCookies(allowed) {
  if (allowed) chrome.cookies = { get: async ({ url, name }) => ({ value: stores.cookies(new URL(url))[name] }) };
  else delete chrome.cookies;
}

/* -------------------------------- the web ------------------------------ */

const inPage = new AsyncLocalStorage(); // the page whose script is running
export const stores = {};
export const requests = [];
export const asked = (pattern) => requests.filter((r) => pattern.test(r.what));

// Where a request says it comes from, which the extension's rules can change.
function originOf(page, { host }) {
  if (page) return page.url.origin;
  const rule = [...browser.rules.values()].find(({ condition }) => condition.requestDomains.includes(host));
  return rule ? rule.action.requestHeaders.find(({ header }) => header === 'origin').value : 'chrome-extension://self';
}

// Requests of the extension itself have no page that an address without a host
// could belong to.
globalThis.fetch = async (address, { method = 'GET', headers = {}, body, credentials } = {}) => {
  const page = inPage.getStore();
  const url = new URL(address, page && page.url);
  const request = {
    what: `${method} ${url.host}${url.pathname}`,
    method,
    url,
    path: url.pathname,
    query: url.searchParams,
    body: typeof body === 'string' ? JSON.parse(body) : body && Object.fromEntries(body),
    header: (name) => headers[name],
    cookies: credentials === 'include',
    origin: method === 'GET' ? null : originOf(page, url),
    inTab: !!page,
    tabs: browser.tabs.size, // that are open at that moment
  };
  requests.push(request);
  const [status, answer, { url: end = url.href, ...more } = {}] = (await stores.answer(request)) || [404, 'not found'];
  const response = new Response(typeof answer === 'string' ? answer : JSON.stringify(answer), { status, headers: more });
  return Object.defineProperty(response, 'url', { value: end });
};

const emptyPage = { title: 'Store', readyState: 'complete', scripts: [], body: { innerText: '' }, querySelector: () => null, querySelectorAll: () => [] };
const ofPage = (what) => ({ configurable: true, get: () => (inPage.getStore() ? what(inPage.getStore()) : undefined) });
Object.defineProperties(globalThis, {
  self: { value: globalThis },
  window: { value: globalThis },
  location: ofPage(({ url }) => url),
  document: ofPage(({ url }) => ({ ...emptyPage, cookie: Object.entries(stores.cookies(url)).map((c) => c.join('=')).join('; '), ...stores.page(url) })),
  navigator: { value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', locks: { request: (name) => browser.locks.push(`${inPage.getStore().tabId} ${name}`) } } },
});

/* ------------------------------ a new start ---------------------------- */

// site: what differs from an empty web.
//   answer(request) -> [status, text or JSON, { url: where it ended, headers }]
//   page(url) -> what the scripts of a page find in its document
//   cookies(url), leadsTo(url): where a tab ends up, arrived(tab)
export function visit(site) {
  Object.assign(stores, { answer: () => null, page: () => ({}), cookies: () => ({}), leadsTo: (url) => url, arrived: () => {} }, site);
}

export function fresh(data = {}) {
  local.data = plain(data);
  session.data = {};
  for (const list of ['tabs', 'groups', 'alarms']) browser[list].clear();
  Object.assign(browser, { created: [], opened: [], grouped: [], notified: [], locks: [], badge: '' });
  requests.length = 0;
  allowCookies(false);
  visit({});
}
fresh();
