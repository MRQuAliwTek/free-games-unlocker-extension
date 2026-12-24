// Service worker entry point: wires browser events to the runner.

import { ALARMS, DEFAULT_SETTINGS, PLATFORMS } from './lib/constants.js';
import { read, write, update, addLog, getSettings, hasConsent } from './lib/storage.js';
import { handleCheckoutMessage, checkoutTabRemoved } from './lib/checkout.js';
import { pageLoaded, tabClosed, watchesPages } from './lib/signin.js';
import {
  startRun,
  scheduleAlarms,
  kickoff,
  recoverInterruptedRun,
  installAttentionHandlers,
  handleUiMessage,
  refreshBadge,
  openAttention,
  openSignIn,
  isBusy,
} from './lib/runner.js';
import { applyLanguageSetting, t } from './lib/i18n.js';
import { errorMessage } from './lib/util.js';

// A browser (re)opened after this long counts as a fresh start.
const FRESH_START_GAP_MS = 20 * 60e3;
const STARTUP_DELAY_MIN = 0.5; // the shortest alarm Chrome allows

// Every handler waits for the language from the settings.
const ready = getSettings()
  .then((s) => applyLanguageSetting(s.language))
  .catch(() => applyLanguageSetting('auto'));

installAttentionHandlers();
ready.then(() => recoverInterruptedRun()).then(refreshBadge).catch(() => {});

// The pages that load are followed only while a store waits for the user. What
// has woken the worker up can be one of them, so it starts with that.
const onPage = async (...event) => {
  await ready;
  await pageLoaded(...event);
};
chrome.tabs.onUpdated.addListener(onPage);

// The cards for the user have changed.
function followAttention(attention) {
  chrome.tabs.onUpdated[watchesPages(attention) ? 'addListener' : 'removeListener'](onPage);
  // A notification goes with its card.
  for (const p of PLATFORMS) if (!attention[p]) chrome.notifications.clear(`fgu-attn-${p}`);
  if (!PLATFORMS.some((p) => attention[p] && attention[p].kind === 'login')) chrome.notifications.clear('fgu-login');
}
read('attention', {}).then(followAttention);

chrome.runtime.onInstalled.addListener(async (details) => {
  await ready;
  const stored = await read('settings', null);
  if (!stored) await write('settings', DEFAULT_SETTINGS);
  await scheduleAlarms();
  await refreshBadge();
  if (details.reason === 'install') {
    await addLog('info', 'system', t('log.installed'));
    chrome.runtime.openOptionsPage().catch(() => {}); // asks for the consent that everything waits for
  } else if (details.reason === 'update') {
    await forgetSavedAccountNames();
    await retryFailedAfterUpdate();
    await addLog('info', 'system', t('log.updated', { version: chrome.runtime.getManifest().version }));
    await kickoff(STARTUP_DELAY_MIN);
  }
});

// Versions before 1.4 saved the account names on the disk.
async function forgetSavedAccountNames() {
  await update('state', {}, ({ epicAccount, steamAccount, ...rest }) => rest);
}

// An update usually fixes what made items fail, so they are tried again. Fab
// keeps them, as it could take days until its list gets to them again.
async function retryFailedAfterUpdate() {
  await update('fab:state', {}, (st) => ({ ...st, failed: Object.fromEntries(Object.entries(st.failed || {}).map(([uid, f]) => [uid, { ...f, n: 0, retryAt: 0 }])) }));
  for (const key of ['epic', 'steam', 'gog', 'indiegala', 'prime', 'itch'].map((p) => `${p}:items`)) {
    await update(key, {}, (items) => {
      for (const [id, rec] of Object.entries(items)) {
        if (rec && (rec.s === 'failed' || rec.s === 'not_free')) delete items[id];
      }
      return items;
    });
  }
}

// Runs all platforms shortly after the browser starts.
async function startupRun() {
  await ready;
  const s = await getSettings();
  if (s.enabled && s.runOnStartup) await kickoff(STARTUP_DELAY_MIN);
}

chrome.runtime.onStartup.addListener(async () => {
  await ready;
  await scheduleAlarms();
  await refreshBadge();
  await startupRun();
});

// Browsers that keep running in the background (Chrome's "continue running
// background apps", Edge's startup boost) do not fire onStartup when a window
// is opened again: the first normal window after a while counts as a start.
chrome.windows.onCreated.addListener(async (win) => {
  if (!win || win.type !== 'normal' || win.incognito) return;
  await ready;
  if (isBusy() || !(await hasConsent())) return;
  const windows = await chrome.windows.getAll({ windowTypes: ['normal'] });
  if (windows.filter((w) => !w.incognito).length !== 1) return;
  const run = await read('run', {});
  const last = Math.max(run.lastFinishedAt || 0, ...Object.values(run.active || {}).map((a) => a.startedAt || 0));
  if (Date.now() - last > FRESH_START_GAP_MS) await startupRun();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (![ALARMS.PERIODIC, ALARMS.KICKOFF, ALARMS.PROMO].includes(alarm.name)) return;
  await ready;
  startRun(alarm.name);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string' || sender.id !== chrome.runtime.id) return false;

  // From our content scripts on the checkout and sign-in pages.
  if (msg.type.startsWith('checkout:') || msg.type === 'epic:loginPage') {
    sendResponse(handleCheckoutMessage(msg, sender));
    return false;
  }

  // From the popup / options pages only.
  const fromExtensionPage = !sender.tab && typeof sender.url === 'string' && sender.url.startsWith(chrome.runtime.getURL(''));
  const fromExtensionTab = sender.tab && typeof sender.url === 'string' && sender.url.startsWith(chrome.runtime.getURL(''));
  if (msg.type.startsWith('ui:') && (fromExtensionPage || fromExtensionTab)) {
    ready
      .then(() => handleUiMessage(msg))
      .then(sendResponse, (e) => sendResponse({ error: errorMessage(e) }));
    return true;
  }
  return false;
});

chrome.tabs.onRemoved.addListener(async (tabId, info) => {
  checkoutTabRemoved(tabId);
  await ready;
  await tabClosed(tabId, info);
});

chrome.notifications.onClicked.addListener(async (id) => {
  chrome.notifications.clear(id);
  const store = PLATFORMS.find((p) => id === `fgu-attn-${p}`);
  if (store) return openAttention(store);
  if (id === 'fgu-login') return openSignIn();
  if (id === 'fgu-claimed') {
    try {
      await chrome.action.openPopup();
    } catch {
      /* needs a focused window on some versions */
    }
  }
  return undefined;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.settings && changes.settings.newValue) applyLanguageSetting(changes.settings.newValue.language);
  if (changes.attention) followAttention(changes.attention.newValue || {});
  if (changes.attention || changes.settings || changes.consent) refreshBadge();
});
