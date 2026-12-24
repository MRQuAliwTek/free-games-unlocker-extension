// Tab, scripting, notification and badge helpers for the service worker.

import { PLATFORM_NAMES } from './constants.js';
import { addLog, read, update } from './storage.js';
import { t } from './i18n.js';

export class TabClosedError extends Error {
  constructor() {
    super(t('error.tabClosed'));
    this.name = 'TabClosedError';
  }
}

/* --------------------------- worker tabs ------------------------------ */

async function rememberTab(tabId, add) {
  await update('workerTabs', [], (ids) => {
    const set = new Set(ids);
    if (add) set.add(tabId);
    else set.delete(tabId);
    return [...set];
  });
}

// Opens a tab the extension drives. It is inactive (background) unless the
// user enabled "show worker tabs" in the settings.
export async function openWorkerTab(url, { active = false } = {}) {
  let windowId;
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
    windowId = win?.id;
  } catch {
    windowId = undefined;
  }
  let tabId;
  if (windowId === undefined || windowId === chrome.windows.WINDOW_ID_NONE) {
    const win = await chrome.windows.create({ url, focused: false, state: 'minimized' });
    tabId = win.tabs[0].id;
  } else {
    const tab = await chrome.tabs.create({ windowId, url, active });
    tabId = tab.id;
  }
  await rememberTab(tabId, true);
  await waitForLoad(tabId, { requireLoadingEvent: false });
  // A network hiccup leaves the browser's own error page: try again a little later.
  for (let attempt = 0; attempt < 2 && (await showsErrorPage(tabId)); attempt++) {
    await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
    await navigate(tabId, url, { wait: true }).catch(() => {});
  }
  return tabId;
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

export async function closeWorkerTab(tabId) {
  if (tabId === undefined || tabId === null) return;
  try {
    await chrome.tabs.remove(tabId);
  } catch {
    /* already closed */
  }
  await rememberTab(tabId, false);
}

// Closes tabs left behind by a run that was interrupted (browser crash,
// service worker killed ...).
export async function closeOrphanWorkerTabs() {
  const ids = await read('workerTabs', []);
  for (const id of ids) {
    try {
      await chrome.tabs.remove(id);
    } catch {
      /* gone */
    }
  }
  await update('workerTabs', [], () => []);
}

export async function focusTab(tabId) {
  try {
    const tab = await chrome.tabs.update(tabId, { active: true });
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
export function waitForLoad(tabId, { timeoutMs = 45000, requireLoadingEvent = true } = {}) {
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
    results = await chrome.scripting.executeScript({ target: { tabId }, world, func, args });
  } catch (e) {
    if (!(await tabExists(tabId))) throw new TabClosedError();
    throw e;
  }
  const first = results && results[0];
  if (!first) throw new Error(t('error.noScriptResult'));
  if (first.error) throw new Error(first.error.message || String(first.error));
  return first.result;
}

// What a page script says about the page of a store, or null when the page did
// not load properly (the log says so).
export async function storePageInfo(ctx, tabId, func, waitMs = 15000) {
  const info = await execInTab(tabId, func, [waitMs]).catch(() => null);
  if (info && (info.loaded || info.challenge)) return info;
  const what = info ? `“${info.title || t('common.untitled')}”` : t('common.scriptFailed');
  await addLog('warn', ctx.platform, t('log.pageNotLoaded', { name: PLATFORM_NAMES[ctx.platform], what }));
  return null;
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
