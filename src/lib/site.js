// How a store is reached. Looking needs no tab: the service worker sends the
// same requests as the store's own pages, with the user's session. A tab is
// opened when something is to be claimed, and closed when there is nothing left
// to do. In the background the claims go without one, too.
//
// Not every browser sends the session along with such requests, and a store may
// first want its own check of the browser. So "signed out" only counts when a
// tab says the same and the store cannot renew the session by itself, and what a
// store refuses is tried once more in a tab.

import { PLATFORMS, PLATFORM_NAMES } from './constants.js';
import { addLog, clearAttention, read, update } from './storage.js';
import { execInTab, navigate, tabUrl, waitForLoad, TabClosedError } from './browser.js';
import { endStep } from './attention.js';
import { newSummary } from './ledger.js';
import { pageFetch } from './page-functions.js';
import { errorMessage } from './util.js';
import { t } from './i18n.js';

const TRUST_MS = 20 * 3600e3; // how long a run goes by what an earlier one found out
const CHECK_TRIES = 3;
const IDLE_MS = 20e3; // a tab in which nothing is claimed for this long is closed
const RENEW_MS = 20e3; // how long a store has to renew the session
const NETWORK_MS = 60e3; // how long a run waits for the network
const MAX_REFUSALS = 3; // in a row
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
// while the user has it run in the background.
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

// The browser drops every field that is null from the objects it hands to a
// tab, and GOG takes no order without one of those. So a body goes there as text.
const withBody = ({ json, ...opts } = {}) => ({ ...opts, body: JSON.stringify(json) });

// The two ways to send a request to a store: without a tab, and from a tab that
// is there. Both are called like pageFetch, with `json` for a body.
const directly = (ctx, { home, origin }) => (url, opts) => request(ctx, new URL(url, home).href, withBody(opts), origin);
const fromTab = (tabId) => async (url, opts) => (await execInTab(tabId, pageFetch, [url, withBody(opts)])) || { ok: false, status: 0, error: t('common.noResponse'), json: null };

// A computer that wakes up starts a run before it has a network again.
//   -> whether there was none at first and there is one now
export async function networkIsBack(ctx, url) {
  const until = Date.now() + NETWORK_MS;
  for (let waited = false; ; waited = true) {
    try {
      const signal = AbortSignal.timeout(10e3);
      await Promise.race([fetch(url, { method: 'HEAD', credentials: 'omit', redirect: 'manual', cache: 'no-store', signal }), ctx.stopped]);
      return waited;
    } catch {
      if (ctx.cancelled || Date.now() > until) return false;
    }
    await ctx.sleep(3000);
  }
}

/* ------------------------------ the store ------------------------------ */

// A store is described by:
// home: the page that a tab opens. login: the one where the user signs in.
// origin: its address, if it also uses other hosts.
// hosts: where its pages are, if not only where `home` is.
// renew: the page that renews the session (see constants.js), if there is one.
// look(api, tabId): what it says about the session: { loaded, loggedIn, … }, or
//   why it does not say anything: { challenge, status, error }. api is one of
//   the two above; tabId is null without a tab.
async function ask(ctx, store, tabId = null) {
  try {
    return await store.look(tabId === null ? directly(ctx, store) : fromTab(tabId), tabId);
  } catch (e) {
    if (ctx.cancelled || e instanceof TabClosedError) throw e;
    return { loaded: false, error: errorMessage(e) };
  }
}

// Which says nothing about the store, as it may be the network that is missing.
const noAnswer = ({ loaded, status, challenge }) => !loaded && !status && !challenge;

// The same question outside of a run.
export function askStore(platform, store, tabId) {
  return ask({ platform, stopped: new Promise(() => {}) }, store, tabId).catch(() => ({ loaded: false }));
}

// Whether an address is one of the store's pages, and not the one that renews
// the session.
export function isPageOf({ home, hosts = [new URL(home).hostname], renew }, url) {
  try {
    const { hostname, pathname } = new URL(url);
    return hosts.includes(hostname) && !(renew && pathname === new URL(renew).pathname);
  } catch {
    return false; // not an address that the extension may see
  }
}

async function openSite(ctx, store) {
  const { home, renew } = store;
  const name = PLATFORM_NAMES[ctx.platform];
  const known = await read(memory(ctx.platform), {}); // what -> when it was found out
  const remember = async (what, at = Date.now()) => {
    known[what] = at;
    await update(memory(ctx.platform), {}, (all) => ({ ...all, [what]: at }));
  };
  const needsTab = async (what) => {
    await remember(what);
    await addLog('info', ctx.platform, t('log.needsTab', { name }));
  };

  let tabId = null;
  let tabInfo = null; // what the store says in the tab
  let usedAt = 0;
  let refusals = 0;
  // The store's check of the browser usually finishes by itself and loads the
  // page again. It is never touched. An error can come from such a load, too.
  const askInTab = async () => {
    let info = await ask(ctx, store, tabId);
    for (let i = 0; i < CHECK_TRIES && (info.challenge || (info.error && !i)); i += 1) {
      ctx.setPhase(t('phase.waitingPage'));
      await waitForLoad(tabId, { timeoutMs: 20000, requireLoadingEvent: true });
      info = await ask(ctx, store, tabId);
    }
    return info;
  };

  const claimsDirectly = () => site.direct && ctx.settings.background && !lately(known.claimInTab);

  const site = {
    info: null, // what look() has found
    stopped: null, // why the store cannot be used right now; the user has been told by then
    direct: !lately(known.lookInTab), // looks without a tab

    get tabId() {
      return tabId;
    },

    async api(url, opts) {
      if (site.direct) return directly(ctx, store)(url, opts);
      await site.openTab();
      return fromTab(tabId)(url, opts);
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

    // The session of a store can end before the one of the account behind it.
    // As long as the user is signed in there, one page renews it and leads
    // straight back. If it does not, it shows a form, which is left to the user:
    // the tab is closed. In front of the user this is not done, as they would
    // see that form come and go.
    //   -> whether it has led back
    async renew() {
      if (!renew || (ctx.settings.showWorkerTabs && !ctx.settings.background)) return false;
      await site.openTab();
      await navigate(tabId, renew);
      const until = Date.now() + RENEW_MS;
      while (!isPageOf(store, await tabUrl(tabId))) {
        if (Date.now() > until) {
          await site.close();
          return false;
        }
        await ctx.sleep(500);
      }
      await waitForLoad(tabId, { requireLoadingEvent: false });
      const info = await askInTab();
      if (info.loaded) site.info = tabInfo = info;
      if (site.info.loggedIn) await addLog('info', ctx.platform, t('log.renewed', { name }));
      return true;
    },

    // Whether the user is signed out by now. The claims can have taken the tab to
    // a page that does not say so.
    async hasEnded() {
      let now;
      if (site.direct) now = await ask(ctx, store);
      else if (tabId === null) now = await site.openTab();
      else {
        await navigate(tabId, home);
        now = await askInTab();
      }
      return !!now.loaded && !now.loggedIn;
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
    // A store that refuses it has not always ended the session. When it still
    // says that the user is signed in, a sign-in would not help: the claim has
    // failed, and a few of those in a row end the step.
    async claim(attempt) {
      const direct = claimsDirectly();
      if (direct) {
        const answer = await attempt(directly(ctx, store), null);
        if (answer.kind === 'ok' && !lately(known.claimed)) await remember('claimed');
        // Where claims have worked like this, it is about this one item.
        if (!REFUSED.includes(answer.kind) || (answer.kind === 'failed' && lately(known.claimed))) return answer;
      }
      if ((await site.openTab()).challenge) return { kind: 'challenge' };
      const answer = await attempt(fromTab(tabId), tabId);
      usedAt = Date.now();
      if (direct && !REFUSED.includes(answer.kind)) await needsTab('claimInTab');
      if (!['auth', 'terms'].includes(answer.kind)) {
        refusals = 0;
        return answer;
      }
      if (await site.hasEnded()) {
        const renewed = (await site.renew()) && site.info.loggedIn;
        return renewed ? attempt(fromTab(tabId), tabId) : { ...answer, kind: 'auth' };
      }
      if (answer.kind === 'terms') return answer;
      refusals += 1;
      return { ...answer, message: answer.message || t('common.notConfirmed', { name }), kind: refusals < MAX_REFUSALS ? 'failed' : 'errors' };
    },
  };

  ctx.setPhase(t('phase.openingStore'));
  const lookDirectly = () => (site.direct ? ask(ctx, store) : { loaded: false });
  let first = await lookDirectly();
  if (noAnswer(first) && (await networkIsBack(ctx, home))) first = await lookDirectly();
  if (first.loaded && (first.loggedIn || (!ctx.manual && lately(known.signedOut)))) site.info = first;
  else {
    await site.openTab();
    if (site.info.loaded && !site.info.loggedIn && (ctx.manual || !lately(known.signedOut))) {
      await site.renew();
      if (!site.info.loggedIn) await remember('signedOut');
    }
    if (site.info.loaded && site.direct) {
      // The session may be a new one by now, so it is asked once more.
      const now = first.loaded && !site.info.loggedIn ? first : await ask(ctx, store);
      site.direct = !!now.loaded && now.loggedIn === site.info.loggedIn;
      if (site.direct) await site.close();
      else if (!noAnswer(now)) await needsTab('lookInTab');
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
    else await addLog('warn', ctx.platform, t('log.pageNotLoaded', { name, what: error || (status ? `HTTP ${status}` : t('common.noResponse')) }));
  }
  return site;
}

// The step of a store: work(site, summary) -> why it stopped early, if it did.
export async function visitStore(ctx, store, work) {
  const summary = (ctx.summary = newSummary());
  const site = await openSite(ctx, store);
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
