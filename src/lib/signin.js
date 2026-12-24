// What only the user can do at a store, above all signing in. As soon as it is
// done, the step of that store starts again by itself.
//
// The extension opens the page for it and looks again when that tab has loaded a
// page or is closed. The user may just as well go to the store on their own, so
// every page of it that has loaded counts, and so does opening the popup. Looking
// again means asking the store what each run asks first: who is signed in.
// Nothing is read from the tabs that the user has opened themselves.

import { PLATFORMS } from './constants.js';
import { clearAttention, read } from './storage.js';
import { keepAlive } from './browser.js';
import { askStore, forgetSession, isPageOf } from './site.js';
import { sleep } from './util.js';
import { store as epic } from './epic.js';
import { store as fab } from './fab.js';
import { store as steam } from './steam.js';
import { store as gog } from './gog.js';
import { store as indiegala } from './indiegala.js';
import { store as prime } from './prime.js';
import { store as itch } from './itch.js';
import { store as humble } from './humble.js';

const STORES = { epic, fab, steam, gog, indiegala, prime, itch, humble };

// What a store can wait for, by the kind of its card: those that a page of the
// store can end, and those that only the user knows about.
const ON_A_PAGE = ['login', 'account', 'challenge'];
const KINDS = [...ON_A_PAGE, 'terms', 'link'];

// A store can take a moment until it knows who has signed in.
const LOOKS = 2;
const PAUSE_MS = 5000;

let runner = null; // { stepEnds(platform), start(platform, reason) }
export function setRunner(r) {
  runner = r;
}

// The tab that was opened for the user, by store.
const tabKey = (platform) => `signIn:${platform}`;
const openTabs = () => chrome.storage.session.get(PLATFORMS.map(tabKey));
const forgetTab = (platform) => chrome.storage.session.remove(tabKey(platform));

// Opens the page where the user can do what the store waits for.
//   kind, url: of the card, if there is one.
export async function openStore(platform, { kind, url }) {
  const { home, login = home } = STORES[platform];
  const tab = await chrome.tabs.create({ url: url || (kind === 'login' || kind === 'account' ? login : home), active: true });
  await chrome.storage.session.set({ [tabKey(platform)]: tab.id });
  if (kind === 'login') await forgetSession(platform);
}

/* ------------------------- when to look again ------------------------- */

// Whether pages that load matter at the moment.
export const watchesPages = (attention) => PLATFORMS.some((p) => attention[p] && ON_A_PAGE.includes(attention[p].kind));

// For chrome.tabs.onUpdated.
export async function pageLoaded(tabId, { status }, { url }) {
  if (status !== 'complete' || (await read('workerTabs', [])).includes(tabId)) return;
  const tabs = await openTabs();
  await Promise.all(PLATFORMS.filter((p) => tabs[tabKey(p)] === tabId || isPageOf(STORES[p], url)).map((p) => lookAgain(p)));
}

// For chrome.tabs.onRemoved. A window that is closed takes the tab along, which
// says nothing, and nothing is to start when it is the last one.
const closed = new Set(); // stores whose tab the user has just closed
export async function tabClosed(tabId, { isWindowClosing }) {
  const tabs = await openTabs();
  await Promise.all(
    PLATFORMS.filter((p) => tabs[tabKey(p)] === tabId).map(async (p) => {
      await forgetTab(p);
      if (isWindowClosing) return;
      closed.add(p);
      await lookAgain(p);
    }),
  );
}

export function popupOpened() {
  return Promise.all(PLATFORMS.map((p) => lookAgain(p, 1)));
}

/* ------------------------------ looking ------------------------------- */

const looks = new Map(); // store -> how many are left

async function lookAgain(platform, times = LOOKS) {
  const busy = looks.has(platform);
  looks.set(platform, Math.max(times, looks.get(platform) || 0));
  if (busy) return;
  keepAlive(true);
  try {
    while (looks.get(platform)) {
      looks.set(platform, looks.get(platform) - 1);
      await runner.stepEnds(platform); // which may see it itself
      const { kind } = (await read('attention', {}))[platform] || {};
      if (!KINDS.includes(kind)) return;
      if (await isDone(platform, kind)) return void (await goOn(platform, kind));
      if (looks.get(platform)) await sleep(PAUSE_MS);
    }
  } finally {
    looks.delete(platform);
    closed.delete(platform);
    keepAlive(false);
  }
}

async function isDone(platform, kind) {
  const store = STORES[platform];
  const { [tabKey(platform)]: tabId } = await openTabs();
  const tab = tabId === undefined ? null : await chrome.tabs.get(tabId).catch(() => null);
  const there = !!tab && tab.status === 'complete' && isPageOf(store, tab.url); // it shows the store
  switch (kind) {
    case 'login': // not every browser lets the store say so without a tab
      return (await askStore(platform, store)).loggedIn || (there && (await askStore(platform, store, tabId)).loggedIn);
    case 'challenge':
      return closed.has(platform) || (there && (await askStore(platform, store, tabId)).loaded);
    case 'account': // the store itself does not know about it
      return closed.has(platform) || there;
    default:
      return closed.has(platform);
  }
}

async function goOn(platform, kind) {
  await forgetTab(platform); // one tab is good for one more try
  await forgetSession(platform);
  await clearAttention(platform);
  await runner.start(platform, kind === 'login' || kind === 'account' ? 'signin' : 'visit');
}
