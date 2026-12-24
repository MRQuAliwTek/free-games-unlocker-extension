// How a store is reached. Looking needs no tab: the service worker sends the
// same requests as the store's own pages, with the user's session. A tab is
// opened when something is to be claimed, and closed when there is nothing left
// to do. With the setting "no tabs" the claims go without one, too.
//
// Not every browser sends the session along with such requests, and a store may
// first want its own check of the browser. So "signed out" only counts when a
// tab says the same, and what a store refuses is tried once more in a tab.

import { PLATFORMS, PLATFORM_NAMES } from './constants.js';
import { addLog, clearAttention, read, update } from './storage.js';
import { execInTab, waitForLoad, TabClosedError } from './browser.js';
import { endStep } from './attention.js';
import { newSummary } from './ledger.js';
import { pageFetch } from './page-functions.js';
import { errorMessage } from './util.js';
import { t } from './i18n.js';

const TRUST_MS = 20 * 3600e3; // how long a run goes by what an earlier one found out
const CHECK_TRIES = 3;
const IDLE_MS = 20e3; // a tab in which nothing is claimed for this long is closed
const REFUSED = ['auth', 'terms', 'challenge', 'failed'];

const lately = (at) => Date.now() - (at || 0) < TRUST_MS;
const memory = (platform) => `${platform}:access`;

/* ------------------------- requests without a tab ---------------------- */

// The browser names the extension as the origin of such requests, which some
// stores refuse. A rule puts in the store's own address. It is only about the
// extension's requests, and gone once the browser is closed.
const rules = new Map(); // platform -> what its rule says

async function useOrigin(platform, host, origin) {
  const says = `${host} ${origin}`;
  if (rules.get(platform) === says) return;
  const id = PLATFORMS.indexOf(platform) + 1;
  const condition = { initiatorDomains: [chrome.runtime.id], requestDomains: [host], requestMethods: ['post'], resourceTypes: ['xmlhttprequest'] };
  const requestHeaders = [
    { header: 'origin', operation: 'set', value: origin },
    { header: 'referer', operation: 'set', value: `${origin}/` },
  ];
  try {
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id], addRules: [{ id, condition, action: { type: 'modifyHeaders', requestHeaders } }] });
    rules.set(platform, says);
  } catch (e) {
    console.warn('no rule for', host, e); // the store decides whether it minds
  }
}

// The token that a store keeps in a cookie. The extension may only read cookies
// while the user has chosen to go without tabs.
async function tokenFrom(url, names) {
  try {
    for (const name of names) {
      const cookie = await chrome.cookies.get({ url, name });
      if (cookie && cookie.value) return decodeURIComponent(cookie.value);
    }
  } catch {
    /* it may not */
  }
  return null;
}

async function request(ctx, url, { csrfCookie, requireCsrf, ...opts } = {}, origin = new URL(url).origin) {
  if (ctx.cancelled) throw new Error(t('status.stopped'));
  if (csrfCookie) {
    const token = await tokenFrom(url, [csrfCookie].flat());
    if (token) opts.headers = { ...opts.headers, 'X-CSRFToken': token };
    else if (requireCsrf) return { ok: false, status: 0, error: 'csrf_missing', json: null };
  }
  if (opts.method === 'POST') await useOrigin(ctx.platform, new URL(url).hostname, origin);
  return Promise.race([pageFetch(url, opts), ctx.stopped]);
}

/* ------------------------------ the store ------------------------------ */

// home: the page that a tab opens.
// origin: the store's address, if it also uses other hosts.
// look(api, tabId): what the store says about the session: { loaded, loggedIn,
//   … }, or why it does not say anything: { challenge, status, error }.
//   api(url, options) sends a request (see pageFetch); tabId is null without a
//   tab.
async function openSite(ctx, { home, origin, look }) {
  const known = await read(memory(ctx.platform), {}); // what -> when it was found out
  const remember = async (what, at = Date.now()) => {
    known[what] = at;
    await update(memory(ctx.platform), {}, (all) => ({ ...all, [what]: at }));
  };
  const needsTab = async (what) => {
    await remember(what);
    await addLog('info', ctx.platform, t('log.needsTab', { name: PLATFORM_NAMES[ctx.platform] }));
  };

  let tabId = null;
  let tabInfo = null; // what the store says in the tab
  let usedAt = 0;
  const directly = (url, opts) => request(ctx, new URL(url, home).href, opts, origin);
  const inTab = async (url, opts) => (await execInTab(tabId, pageFetch, [url, opts || {}])) || { ok: false, status: 0, error: t('common.noResponse'), json: null };

  const ask = async (api, id = null) => {
    try {
      return await look(api, id);
    } catch (e) {
      if (ctx.cancelled || e instanceof TabClosedError) throw e;
      return { loaded: false, error: errorMessage(e) };
    }
  };
  // The store's check of the browser usually finishes by itself and loads the
  // page again. It is never touched. An error can come from such a load, too.
  const askInTab = async () => {
    let info = await ask(inTab, tabId);
    for (let i = 0; i < CHECK_TRIES && (info.challenge || (info.error && !i)); i += 1) {
      ctx.setPhase(t('phase.waitingPage'));
      await waitForLoad(tabId, { timeoutMs: 20000, requireLoadingEvent: true });
      info = await ask(inTab, tabId);
    }
    return info;
  };

  const claimsDirectly = () => site.direct && ctx.settings.tabs === 'none' && !lately(known.claimInTab);

  const site = {
    info: null, // what look() has found
    stopped: null, // why the store cannot be used right now; the user has been told by then
    direct: !lately(known.lookInTab), // looks without a tab

    get tabId() {
      return tabId;
    },

    async api(url, opts) {
      if (site.direct) return directly(url, opts);
      await site.openTab();
      return inTab(url, opts);
    },

    async openTab() {
      if (tabId === null) {
        tabId = await ctx.openTab(home);
        usedAt = Date.now();
        tabInfo = await askInTab();
        if (tabInfo.loaded || !site.info) site.info = tabInfo;
      }
      return tabInfo;
    },

    async close() {
      if (tabId === null) return;
      const id = tabId;
      tabId = null;
      await ctx.closeTab(id);
    },

    // There is nothing to claim at the moment: the tab goes when that lasts, and
    // at once when the next claim can do without it.
    async rest() {
      if (claimsDirectly() || (site.direct && Date.now() - usedAt > IDLE_MS)) await site.close();
    },

    // attempt(api, tabId) claims something -> { kind, … }
    async claim(attempt) {
      const direct = claimsDirectly();
      if (direct) {
        const answer = await attempt(directly, null);
        if (answer.kind === 'ok' && !lately(known.claimed)) await remember('claimed');
        // Where claims have worked like this, it is about this one item.
        if (!REFUSED.includes(answer.kind) || (answer.kind === 'failed' && lately(known.claimed))) return answer;
      }
      if ((await site.openTab()).challenge) return { kind: 'challenge' };
      const answer = await attempt(inTab, tabId);
      usedAt = Date.now();
      if (direct && !REFUSED.includes(answer.kind)) await needsTab('claimInTab');
      return answer;
    },
  };

  ctx.setPhase(t('phase.openingStore'));
  const first = site.direct ? await ask(directly) : { loaded: false };
  if (first.loaded && (first.loggedIn || (!ctx.manual && lately(known.signedOut)))) site.info = first;
  else {
    await site.openTab();
    if (site.info.loaded && site.direct) {
      // Loading the page may have renewed the session, so it is asked once more.
      const { loaded, loggedIn } = site.info.loggedIn ? await ask(directly) : first;
      site.direct = !!loaded && loggedIn === site.info.loggedIn;
      if (!site.direct) await needsTab('lookInTab');
      else {
        if (!loggedIn) await remember('signedOut');
        await site.close();
      }
    }
  }
  if (site.info.loggedIn) {
    if (known.signedOut) await remember('signedOut', 0);
    await clearAttention(ctx.platform, ['login', 'challenge']);
  }

  if (!site.info.loaded) {
    const { challenge, status, error } = site.info;
    site.stopped = challenge ? 'challenge' : 'unreachable';
    if (challenge) await endStep(ctx, 'challenge');
    else await addLog('warn', ctx.platform, t('log.pageNotLoaded', { name: PLATFORM_NAMES[ctx.platform], what: error || (status ? `HTTP ${status}` : t('common.noResponse')) }));
  }
  return site;
}

// The step of a store: work(site, summary) -> why it stopped early, if it did.
export async function visitStore(ctx, where, work) {
  const summary = (ctx.summary = newSummary());
  const site = await openSite(ctx, where);
  try {
    summary.stopped = site.stopped || (await work(site, summary)) || null;
    return summary;
  } finally {
    await site.close();
  }
}

// A page of the store as parse(answer, address) understands it, or why there is
// none (see look() above).
export async function readPage(api, url, parse) {
  const { ok, json, text, url: address, status, challenge, error } = await api(url, { maxText: 4e6 });
  return { ...(ok ? parse(json || text, address) : { loaded: false }), status, challenge, error };
}

// The user is about to sign in, so what is known about the session ends.
export function forgetSession(platform) {
  return update(memory(platform), {}, (known) => ({ ...known, signedOut: 0 }));
}
