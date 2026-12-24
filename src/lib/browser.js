// Tab, scripting, notification and badge helpers for the service worker.

import { STORE_HOSTS } from './constants.js';
import { update } from './storage.js';
import { inTime } from './util.js';
import { t } from './i18n.js';

// A page that is frozen or stuck would never answer a script.
const SCRIPT_TIMEOUT_MS = 2 * 60e3;
const CLOSE_TIMEOUT_MS = 5000;

export class TabClosedError extends Error {
  constructor() {
    super(t('error.tabClosed'));
    this.name = 'TabClosedError';
  }
}

/* --------------------------- worker tabs ------------------------------ */

// The tab group of the extension, which all of its tabs share. Not every browser
// has tab groups.
const GROUP = { title: 'Free Games Unlocker', color: 'blue' };

const ownGroups = async () => (chrome.tabGroups ? chrome.tabGroups.query({ title: GROUP.title }) : []);

// Opens a tab the extension drives. It is inactive (background) unless the
// user enabled "show worker tabs" in the settings.
//   grouped: together with the extension's other tabs in one tab group.
//   collapsed: that group is closed, so that only its name can be seen.
//   opened(tabId): called as soon as there is a tab, before its page has loaded.
export async function openWorkerTab(url, { active = false, grouped = false, collapsed = false, opened = () => {} } = {}) {
  let tabId;
  // One after the other, so that stores that start together find the same group.
  await update('workerTabs', [], async (ids) => {
    const [group] = grouped ? await ownGroups() : [];
    const tab = await createTab(url, active, group && group.windowId);
    tabId = tab.id;
    if (grouped) await intoGroup(tab, group, collapsed);
    return [...ids, tabId];
  });
  opened(tabId);
  await waitForLoad(tabId, { requireLoadingEvent: false });
  // A network hiccup leaves the browser's own error page: try again a little later.
  for (let attempt = 0; attempt < 2 && (await showsErrorPage(tabId)); attempt++) {
    await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
    await navigate(tabId, url, { wait: true }).catch(() => {});
  }
  return tabId;
}

async function createTab(url, active, windowId) {
  if (windowId === undefined) {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
    if (!win || win.id === chrome.windows.WINDOW_ID_NONE) return (await chrome.windows.create({ url, focused: false, state: 'minimized' })).tabs[0];
    windowId = win.id;
  }
  return chrome.tabs.create({ windowId, url, active });
}

// A tab that cannot be grouped works just as well outside.
async function intoGroup(tab, group, collapsed) {
  if (group) {
    const joined = await chrome.tabs.group({ tabIds: tab.id, groupId: group.id }).catch(() => null);
    if (joined !== null) return; // else its last tab has just been closed
  }
  try {
    const groupId = await chrome.tabs.group({ tabIds: tab.id, createProperties: { windowId: tab.windowId } });
    await chrome.tabGroups.update(groupId, { ...GROUP, collapsed });
  } catch (e) {
    console.warn('no tab group', e);
  }
}

// Closes the group, which leaves only its name to be seen.
export async function collapseGroup() {
  for (const { id } of await ownGroups()) await chrome.tabGroups.update(id, { collapsed: true }).catch(() => {}); // it is gone
}

// True when the tab shows the browser's error page (offline, DNS failure ...).
async function showsErrorPage(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: () => true });
    return false;
  } catch (e) {
    return /error page/i.test(String((e && e.message) || e));
  }
}

// The browser freezes the pages of a group that the user has collapsed. A page
// that holds a lock goes on, so the extension's pages get one when they load.
function holdLock() {
  if (navigator.locks) navigator.locks.request('stay-awake', { mode: 'shared' }, () => new Promise(() => {}));
}

export async function closeWorkerTab(tabId) {
  if (tabId === undefined || tabId === null) return;
  try {
    await inTime(chrome.tabs.remove(tabId), CLOSE_TIMEOUT_MS);
  } catch {
    /* already closed, or its page does not let it go */
  }
  await update('workerTabs', [], (ids) => ids.filter((id) => id !== tabId));
}

// Closes tabs left behind by a run that was interrupted (browser crash,
// service worker killed ...). A browser that brings its last tabs back when it
// starts gives them new ids; those are known by the group they are in.
//   unlessActive: not the tab that the user is looking at.
export async function closeOrphanWorkerTabs({ unlessActive = false } = {}) {
  // No new tab can be opened until this is done.
  await update('workerTabs', [], async (known) => {
    const ids = new Set(known);
    for (const group of await ownGroups()) {
      for (const tab of await chrome.tabs.query({ groupId: group.id })) if (!tab.active && isStorePage(tab.url)) ids.add(tab.id);
    }
    const left = [];
    for (const id of ids) {
      try {
        if (unlessActive && (await chrome.tabs.get(id)).active) left.push(id);
        else await inTime(chrome.tabs.remove(id), CLOSE_TIMEOUT_MS);
      } catch {
        /* gone, or its page does not let it go */
      }
    }
    return left;
  });
}

function isStorePage(url) {
  try {
    const { hostname } = new URL(url);
    return STORE_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
  } catch {
    return false; // not an address that the extension may see
  }
}

export async function focusTab(tabId) {
  try {
    const tab = await chrome.tabs.update(tabId, { active: true });
    if (tab.groupId > 0 && chrome.tabGroups) await chrome.tabGroups.update(tab.groupId, { collapsed: false });
    await chrome.windows.update(tab.windowId, { focused: true, state: 'normal' });
    return true;
  } catch {
    return false;
  }
}

// The tab's address, or null when the extension may not see it (an address
// outside its host permissions) or the tab is gone.
export async function tabUrl(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    return tab.url || tab.pendingUrl || null;
  } catch {
    return null;
  }
}

// "host/path" of the tab's address, for the log (null when it cannot be seen).
export async function tabWhere(tabId) {
  const url = await tabUrl(tabId);
  if (!url) return null;
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`.slice(0, 80);
  } catch {
    return String(url).slice(0, 80);
  }
}

export async function tabExists(tabId) {
  try {
    await chrome.tabs.get(tabId);
    return true;
  } catch {
    return false;
  }
}

// Resolves when the tab finished loading. With requireLoadingEvent the tab must
// first report "loading" (used right after navigating, when the old document is
// still "complete").
export async function waitForLoad(tabId, options) {
  const loaded = await loadEnds(tabId, options);
  await chrome.scripting.executeScript({ target: { tabId }, func: holdLock }).catch(() => {}); // no page to hold it
  return loaded;
}

function loadEnds(tabId, { timeoutMs = 45000, requireLoadingEvent = true } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let sawLoading = !requireLoadingEvent;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      if (err) reject(err);
      else resolve(value);
    };
    const onUpdated = (id, info) => {
      if (id !== tabId) return;
      if (info.status === 'loading') sawLoading = true;
      if (info.status === 'complete' && sawLoading) finish(null, true);
    };
    const onRemoved = (id) => {
      if (id === tabId) finish(new TabClosedError());
    };
    const timer = setTimeout(() => finish(null, false), timeoutMs); // slow page: carry on anyway
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    if (!requireLoadingEvent) {
      chrome.tabs.get(tabId).then(
        (tab) => {
          if (tab.status === 'complete') finish(null, true);
        },
        () => finish(new TabClosedError()),
      );
    }
  });
}

export async function navigate(tabId, url, { wait = true, timeoutMs = 45000 } = {}) {
  const loaded = wait ? waitForLoad(tabId, { timeoutMs, requireLoadingEvent: true }) : null;
  try {
    await chrome.tabs.update(tabId, { url });
  } catch {
    throw new TabClosedError();
  }
  if (loaded) await loaded;
}

// Runs a self-contained function inside the tab and returns its result.
// world: 'MAIN' (page context: requests look exactly like the site's own) or
// 'ISOLATED' (content-script context).
export async function execInTab(tabId, func, args = [], world = 'MAIN') {
  let results;
  try {
    results = await inTime(chrome.scripting.executeScript({ target: { tabId }, world, func, args }), SCRIPT_TIMEOUT_MS, t('common.noResponse'));
  } catch (e) {
    if (!(await tabExists(tabId))) throw new TabClosedError();
    throw e;
  }
  const first = results && results[0];
  if (!first) throw new Error(t('error.noScriptResult'));
  if (first.error) throw new Error(first.error.message || String(first.error));
  return first.result;
}

/* ----------------------------- keep-alive ----------------------------- */

// An MV3 service worker is stopped after ~30 s without events. Extension API
// calls reset that timer, so a cheap call every 20 s keeps a long run alive.
let keepAliveTimer = null;
let keepAliveRefs = 0;

export function keepAlive(on) {
  keepAliveRefs = Math.max(0, keepAliveRefs + (on ? 1 : -1));
  if (keepAliveRefs > 0 && !keepAliveTimer) {
    keepAliveTimer = setInterval(() => {
      chrome.runtime.getPlatformInfo().catch(() => {});
    }, 20000);
  } else if (keepAliveRefs === 0 && keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

/* --------------------------- notifications ---------------------------- */

export async function notify(id, title, message, { requireInteraction = false } = {}) {
  try {
    await chrome.notifications.create(id, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message: String(message).slice(0, 400),
      priority: requireInteraction ? 2 : 0,
      requireInteraction,
    });
  } catch (e) {
    console.warn('notification failed', e);
  }
}

/* -------------------------------- badge -------------------------------- */

export async function setBadge(text, color) {
  try {
    await chrome.action.setBadgeText({ text: text || '' });
    if (color) await chrome.action.setBadgeBackgroundColor({ color });
  } catch {
    /* ignore */
  }
}
