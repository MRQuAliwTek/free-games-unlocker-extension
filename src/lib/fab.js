// Fab (www.fab.com, the Unreal Engine marketplace). Permanently free listings
// are added with the request the site makes for "Add to My Library"; listings
// that are free through a time-limited 100% discount ("Limited-Time Free")
// are bought for 0 through Epic's checkout, like the site's "Buy now".
// All requests run inside a fab.com tab.

import { FAB } from './constants.js';
import { addLog, read, write, update, setAttention, clearAttention } from './storage.js';
import { execInTab, navigate, notify, waitForLoad, tabWhere } from './browser.js';
import { pageFetch, fabConfigSnippet, fabListingCta } from './page-functions.js';
import { startCheckoutJob, checkoutJobOfTab } from './checkout.js';
import {
  buildSearchUrl,
  buildStatesUrl,
  parseStates,
  parseSearch,
  parseBlade,
  pickLicense,
  classifyAddResult,
  listingUrl,
  retryAfterMs,
  fabCheckoutUrl,
  fabSalesChannel,
  namespaceFromConfig,
} from './fab-parse.js';
import { sleep, jitter, chunk, parseDate, errorMessage } from './util.js';
import { t } from './i18n.js';
import { describeCheckout, kindLabel } from './messages.js';
import { PLATFORM_NAMES } from './constants.js';

const CSRF = [FAB.CSRF_COOKIE, 'csrftoken'];
const FAIL_RETRY_MS = 24 * 3600e3;
const FAIL_GIVE_UP_MS = 30 * 24 * 3600e3;
const FAIL_GIVE_UP_AFTER = 3;
const LIMITED_QUICK_RETRIES = 6;

// The reason of a classified POST result (see classifyAddResult) for the log.
function addResultText(k) {
  if (k.code === 'csrfMissing') return t('fab.csrfMissing');
  if (k.code === 'noResponse') return t('common.noResponse');
  return k.message || '';
}

function looksLikeChallenge(r) {
  return !!(r && (r.challenge || (r.text && /just a moment|bir dakika|cf-chl|challenge-platform/i.test(r.text))));
}

async function requireFab(ctx, kind, msg, notifyText) {
  await setAttention('fab', { kind, msg });
  await addLog('warn', 'fab', msg);
  if (ctx.settings.notifyOnAttention) {
    await notify('fgu-attn-fab', t('notify.attnTitle', { name: PLATFORM_NAMES.fab }), notifyText || msg, { requireInteraction: true });
  }
}

export async function runFab(ctx) {
  const s = ctx.settings.fab;
  const allFree = ctx.settings.claimMode === 'all';
  const summary = { claimed: [], owned: 0, failed: 0, stopped: null, pages: 0, fullScanDone: null };

  ctx.setPhase(t('phase.openingStore'));
  const tabId = await ctx.openTab(FAB.HOME);
  try {
    const api = (url, opts) => execInTab(tabId, pageFetch, [url, opts || {}]);

    // GET with rate-limit handling.
    const request = async (url) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await api(url, { csrfCookie: CSRF });
        if (r && r.status === 429) {
          const wait = retryAfterMs(r.retryAfter);
          await addLog('info', 'fab', t('fab.rateWait', { seconds: Math.round(wait / 1000) }));
          await sleep(wait);
          continue;
        }
        return r;
      }
      return { ok: false, status: 429 };
    };

    // 1) Session check. A Cloudflare check on the tab usually finishes by
    //    itself (the page reloads); it is never interacted with. A page that
    //    did not load at all (network error) counts as unreachable.
    const whoAmI = () => request('/i/users/me').catch((e) => ({ ok: false, status: 0, error: errorMessage(e) }));
    let me = await whoAmI();
    for (let attempt = 0; attempt < 2 && looksLikeChallenge(me); attempt++) {
      ctx.setPhase(t('phase.waitingPage'));
      await waitForLoad(tabId, { timeoutMs: 20000, requireLoadingEvent: true });
      me = await whoAmI();
    }
    if (looksLikeChallenge(me)) {
      await requireFab(ctx, 'challenge', t('attn.fab.challenge'));
      summary.stopped = 'challenge';
      return summary;
    }

    const stored = await read('fab:state', {});
    const failed = { ...(stored.failed || {}) };
    const scan = { fullScanDone: false, cursor: null, lastFullScanAt: 0, channel: s.channel, ...(stored.scan || {}) };
    const persist = () => update('fab:state', {}, (st) => ({ ...st, failed, scan }));

    // 2) Limited-time free list. It is public, so the popup shows it even
    //    while signed out; it is claimed further below.
    let limited = null;
    const saveLimited = (items, outcome) =>
      write('fab:limited', {
        fetchedAt: Date.now(),
        items: items.map((i) => {
          const status = outcome.get(i.uid) || null;
          const f = failed[i.uid];
          return { uid: i.uid, title: i.title, endDate: i.endDate, url: listingUrl(i.uid), image: i.image, status, message: status === 'failed' && f ? f.m : null };
        }),
      });
    ctx.setPhase(t('phase.fabLimited'));
    const blade = await request('/i/blades/free_content_blade').catch(() => null);
    if (blade && blade.ok && blade.json) {
      limited = parseBlade(blade.json, s.preferProfessional);
      await saveLimited(limited, new Map());
      const ends = limited.map((i) => parseDate(i.endDate)).filter(Boolean).sort((a, b) => a - b);
      if (ends.length) ctx.hintNextChange(ends[0]);
    } else {
      await addLog('warn', 'fab', t('fab.bladeFailed', { status: blade ? blade.status : '?' }));
    }

    if (me.status === 401 || me.status === 403) {
      await requireFab(ctx, 'login', t('attn.fab.login'), t('notify.loginBody.fab'));
      summary.stopped = 'login';
      return summary;
    }
    if (!me.ok && me.status !== 404) {
      await addLog('warn', 'fab', t('fab.unreachable', { status: me.status || me.error || '?' }));
      summary.stopped = 'unreachable';
      return summary;
    }
    await clearAttention('fab', ['login', 'challenge']);

    let budget = s.maxClaimsPerRun;
    let checkoutsLeft = FAB.MAX_CHECKOUTS_PER_RUN;
    let checkoutNamespace = null;
    let stop = null;

    const blocked = (uid, now = Date.now()) => {
      const f = failed[uid];
      return !!f && now < (f.retryAt || 0);
    };
    const markFailed = (c, message) => {
      const prev = failed[c.uid] || { n: 0 };
      const n = prev.n + 1;
      failed[c.uid] = { n, t: c.title, m: String(message || '').slice(0, 400), retryAt: Date.now() + (n >= FAIL_GIVE_UP_AFTER ? FAIL_GIVE_UP_MS : FAIL_RETRY_MS) };
      summary.failed += 1;
    };
    // how: '' | 'freeOrder' | 'listingPage'
    const markClaimed = async (c, how) => {
      delete failed[c.uid];
      budget -= 1;
      summary.claimed.push(c.title);
      const key = how === 'freeOrder' ? 'log.addedFreeOrder' : how === 'listingPage' ? 'log.addedListingPage' : 'log.added';
      await addLog('success', 'fab', t(key, { title: c.title }), { url: listingUrl(c.uid) });
      return 'claimed';
    };

    // uid -> acquired? (null when the API did not answer usefully)
    const getStates = async (uids) => {
      const out = new Map();
      for (const part of chunk(uids, 24)) {
        const r = await request(buildStatesUrl(part));
        if (r && (r.status === 401 || r.status === 403)) {
          stop = 'auth';
          await requireFab(ctx, 'login', t('attn.fab.session'));
          return null;
        }
        const map = r && r.ok ? parseStates(r.json) : null;
        if (!map) {
          stop = 'states';
          await addLog('warn', 'fab', t('fab.statesFailed', { status: r ? r.status : '?' }));
          return null;
        }
        for (const [k, v] of map) out.set(k, v);
      }
      return out;
    };

    // POST with the CSRF header; retries rate limits and server errors.
    // Returns the classified result (see classifyAddResult).
    const post = async (url, form) => {
      let k = { kind: 'retry', message: '' };
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await api(url, { method: 'POST', form, csrfCookie: CSRF, requireCsrf: true });
        k = classifyAddResult(r);
        if (k.kind === 'rate') {
          await addLog('info', 'fab', t('fab.rateWait', { seconds: Math.round(k.waitMs / 1000) }));
          await sleep(k.waitMs);
          if (attempt === 2) stop = 'rate';
          continue;
        }
        if (k.kind === 'retry' && attempt < 2) {
          await sleep(3000 * (attempt + 1));
          continue;
        }
        return k;
      }
      return k;
    };

    // Answers that stop the whole Fab step. Returns 'stopped' or null.
    const stopOn = async (k) => {
      if (k.kind === 'rate') return 'stopped';
      if (k.kind === 'terms') {
        stop = 'terms';
        await requireFab(ctx, 'terms', t('attn.fab.terms'));
        return 'stopped';
      }
      if (k.kind === 'auth') {
        stop = 'auth';
        await requireFab(ctx, 'login', t('attn.fab.auth', { detail: addResultText(k) || 'HTTP 403' }));
        return 'stopped';
      }
      return null;
    };

    const fail = async (c, message) => {
      markFailed(c, message);
      await addLog('warn', 'fab', t('log.failed', { title: c.title, reason: message || t('common.unknownError') }), { url: listingUrl(c.uid) });
      return 'failed';
    };

    // Permanently free: "Add to My Library".
    const addToLibrary = async (c, offerId) => {
      const k = await post(`/i/listings/${encodeURIComponent(c.uid)}/add-to-library`, { offer_id: offerId });
      if (k.kind === 'ok') return markClaimed(c);
      if (k.kind === 'owned') {
        summary.owned += 1;
        return 'owned';
      }
      return (await stopOn(k)) || fail(c, addResultText(k));
    };

    const acquiredNow = async (uid) => {
      const st = await request(buildStatesUrl([uid])).catch(() => null);
      const map = st && st.ok ? parseStates(st.json) : null;
      return map ? map.get(uid) === true : null;
    };

    // Resolves once Fab lists the item as acquired (polls); cancel() stops it.
    // The site's own checkout frame may close before the checkout script can
    // report, so Fab is asked directly as well.
    const watchAcquired = (uid, ms) => {
      let stopped = false;
      const promise = (async () => {
        const until = Date.now() + ms;
        while (!stopped && Date.now() < until) {
          await sleep(5000);
          if (!stopped && (await acquiredNow(uid)) === true) return { status: 'claimed', via: 'states' };
        }
        return new Promise(() => {}); // never: the checkout job decides
      })();
      return { promise, cancel: () => (stopped = true) };
    };

    // After a checkout attempt: the call the site makes after an order
    // (POST /i/payment/finalize), then ask Fab whether the item is owned now.
    const settle = async (c, offerId, res) => {
      const maybeBought = ['claimed', 'timeout', 'error', 'no_button'].includes(res.status);
      if (maybeBought) await post('/i/payment/finalize', { offer_ids: offerId });
      let acquired = null;
      for (let i = 0; i < 3; i++) {
        acquired = await acquiredNow(c.uid);
        if (acquired || !maybeBought) break;
        await sleep(2500);
      }
      return acquired === true;
    };

    // Checkout results that end the item (or the whole Fab step).
    const stopFor = async (c, res) => {
      if (res.status !== 'needs_user_timeout') await clearAttention('fab', ['captcha', 'pin', 'agreement']);
      if (res.status === 'tab_closed' || res.status === 'cancelled') {
        stop = res.status;
        return 'stopped';
      }
      if (res.status === 'login_required') {
        stop = 'auth';
        await requireFab(ctx, 'login', t('attn.fab.checkoutLogin'));
        return 'stopped';
      }
      if (res.status === 'needs_user_timeout') {
        stop = 'needs_user';
        await addLog('warn', 'fab', t('log.needsUserTimeout', { what: kindLabel(res.detail ? res.detail.kind : res.message), title: c.title }), { url: listingUrl(c.uid) });
        return 'stopped';
      }
      return null;
    };

    // Where a checkout that never answered ended up, for the log.
    const whereIs = async () => (await tabWhere(tabId)) || t('checkout.unseenAddress');
    const describe = async (res) => {
      const text = describeCheckout(res);
      if (res.status === 'timeout' && !res.contacted) return t('checkout.where', { message: text, where: await whereIs() });
      return text;
    };

    // Route 1: Epic's checkout page for the offer, opened directly.
    const checkoutDirect = async (c, offerId) => {
      if (!checkoutNamespace) {
        const snippet = await execInTab(tabId, fabConfigSnippet, ['epicFabLiveNamespace']).catch(() => null);
        checkoutNamespace = namespaceFromConfig(snippet) || FAB.OFFER_NAMESPACE;
      }
      const url = fabCheckoutUrl(offerId, {
        base: FAB.CHECKOUT_URL,
        namespace: checkoutNamespace,
        merchantGroup: FAB.MERCHANT_GROUP,
        salesChannel: fabSalesChannel(self.navigator ? self.navigator.userAgent : ''),
      });
      ctx.setPhase(t('phase.checkout', { title: c.title }));
      const job = startCheckoutJob({ platform: 'fab', tabId, key: `fab:${c.uid}`, listingUid: c.uid, offerId, title: c.title, autoAccept: ctx.settings.epic.autoAcceptAgreements });
      try {
        await navigate(tabId, url, { wait: false });
        const res = await job.promise;
        return { ...res, message: await describe(res) };
      } finally {
        const j = checkoutJobOfTab(tabId);
        if (j && j.key === job.key) j.resolve({ status: 'cancelled' });
      }
    };

    // Route 2: the listing page's own "Buy now" button, exactly what a person
    // does. The site opens the checkout in a frame (handled by the same
    // checkout script) and records the order itself afterwards. The site
    // picks the license (Personal when every license is free).
    const checkoutOnListingPage = async (c) => {
      ctx.setPhase(t('phase.listingPage', { title: c.title }));
      await navigate(tabId, listingUrl(c.uid), { wait: true });
      const job = startCheckoutJob({ platform: 'fab', tabId, key: `fab:${c.uid}:page`, listingUid: c.uid, offerId: null, title: c.title, autoAccept: ctx.settings.epic.autoAcceptAgreements, contactTimeoutMs: 60e3 });
      const watch = watchAcquired(c.uid, 150e3);
      try {
        const cta = await execInTab(tabId, fabListingCta, [true, 20000], 'ISOLATED').catch((e) => ({ state: 'error', message: errorMessage(e) }));
        if (!cta || cta.state !== 'clicked') {
          job.resolve({ status: 'cancelled' });
          if (cta && cta.state === 'owned') return { status: 'owned' };
          if (cta && cta.state === 'not_free') return { status: 'not_free', message: t('fab.listingNotFree', { message: cta.message || '' }) };
          return { status: 'no_button', message: t('fab.listingNoButton', { message: (cta && (cta.message || cta.state)) || t('common.scriptFailed') }) };
        }
        const res = await Promise.race([job.promise, watch.promise]);
        return { ...res, message: await describe(res) };
      } finally {
        watch.cancel();
        const j = checkoutJobOfTab(tabId);
        if (j && j.key === job.key) j.resolve({ status: 'cancelled' });
      }
    };

    // Free through a time-limited discount: the site's "Buy now" flow, i.e.
    // POST /i/cart/validate, Epic's checkout for 0 (driven by the checkout
    // content script, which never orders unless the total is 0), then
    // POST /i/payment/finalize. Route 2 runs when route 1 got nowhere.
    const buyForFree = async (c, offerId) => {
      if (checkoutsLeft <= 0) return 'deferred';
      checkoutsLeft -= 1;

      const v = await post('/i/cart/validate', { offer_ids: offerId });
      if (v.kind === 'owned') {
        summary.owned += 1;
        return 'owned';
      }
      if (v.kind !== 'ok') return (await stopOn(v)) || fail(c, t('fab.validateRejected', { message: addResultText(v) }));

      let res = await checkoutDirect(c, offerId);
      let ended = await stopFor(c, res);
      if (ended) return ended;
      await navigate(tabId, FAB.HOME, { wait: true }); // back on a regular page for the API calls
      if ((await settle(c, offerId, res)) || res.status === 'claimed') return markClaimed(c, 'freeOrder');
      if (res.status === 'owned') {
        summary.owned += 1;
        return 'owned';
      }
      if (res.status === 'not_free') return fail(c, t('fab.totalNotZero', { message: res.message }));
      const first = t('fab.checkoutPage', { message: res.message });
      await addLog('info', 'fab', t('fab.tryListingPage', { title: c.title, first }), { url: listingUrl(c.uid) });

      res = await checkoutOnListingPage(c);
      ended = await stopFor(c, res);
      if (ended) return ended;
      await sleep(3000); // let the site finish recording the order
      if ((await settle(c, offerId, res)) || res.status === 'claimed') return markClaimed(c, 'listingPage');
      if (res.status === 'owned') {
        summary.owned += 1;
        return 'owned';
      }
      return fail(c, t('fab.bothFailed', { first, message: res.message || res.status }));
    };

    const claim = async (c) => {
      ctx.setPhase(c.title);
      let pick = c.offerId ? { offerId: c.offerId, mode: c.mode || 'library' } : null;
      if (c.needsDetail || !pick) {
        const d = await request(`/i/listings/${encodeURIComponent(c.uid)}`);
        if (d && d.ok && d.json) pick = pickLicense(d.json.licenses, s.preferProfessional) || pick;
      }
      if (!pick) return fail(c, t('fab.noFreeLicense'));
      return pick.mode === 'checkout' ? buyForFree(c, pick.offerId) : addToLibrary(c, pick.offerId);
    };

    // Processes one batch of candidates. allKnown = nothing new in this batch.
    // limitedTime: those end within days, so a failed one is retried on every
    // run (up to LIMITED_QUICK_RETRIES failures) instead of after the back-off.
    const processBatch = async (cands, outcome, { limitedTime = false } = {}) => {
      if (!cands.length) return { allKnown: true };
      const states = await getStates(cands.map((c) => c.uid));
      if (!states) return { allKnown: false };
      let known = 0;
      for (const c of cands) {
        if (stop) break;
        if (ctx.cancelled) {
          stop = 'cancelled';
          break;
        }
        if (states.get(c.uid) === true) {
          known += 1;
          delete failed[c.uid];
          if (outcome) outcome.set(c.uid, 'owned');
          continue;
        }
        const quickRetry = limitedTime && (failed[c.uid] ? failed[c.uid].n : 0) < LIMITED_QUICK_RETRIES;
        if (!quickRetry && blocked(c.uid)) {
          known += 1;
          if (outcome) outcome.set(c.uid, 'failed');
          continue;
        }
        if (budget <= 0) {
          stop = 'budget';
          break;
        }
        const result = await claim(c);
        if (outcome) outcome.set(c.uid, result);
        await sleep(jitter(s.delayMs, Math.round(s.delayMs * 1.6)));
      }
      return { allKnown: known === cands.length };
    };

    // 3) Claim the limited-time free content (rotates every couple of weeks).
    if (limited && limited.length) {
      ctx.setPhase(t('phase.fabLimitedClaim'));
      const outcome = new Map();
      await processBatch(limited, outcome, { limitedTime: true });
      await saveLimited(limited, outcome);
    }

    // 4) Every free listing ("all" mode): newest first, then a resumable full pass.
    if (allFree && !stop) {
      if (scan.channel !== s.channel) Object.assign(scan, { fullScanDone: false, cursor: null, channel: s.channel });
      if (scan.fullScanDone && Date.now() - (scan.lastFullScanAt || 0) > s.rescanDays * 24 * 3600e3) {
        Object.assign(scan, { fullScanDone: false, cursor: null });
      }
      let pagesLeft = s.maxPagesPerRun;

      const walk = async (startCursor, { maxPages, stopWhenKnown, onPage }) => {
        let cursor = startCursor;
        for (let page = 0; page < maxPages; page++) {
          if (stop) return { cursor, done: false };
          ctx.setPhase(t('phase.fabScan', { page: summary.pages + 1 }));
          const r = await request(buildSearchUrl({ channel: s.channel, cursor }));
          if (!r || !r.ok || !r.json) {
            await addLog('warn', 'fab', t('fab.searchFailed', { status: r ? r.status : '?' }));
            stop = stop || 'search';
            return { cursor, done: false };
          }
          summary.pages += 1;
          pagesLeft -= 1;
          const { items, next } = parseSearch(r.json, s.preferProfessional);
          const res = await processBatch(items);
          if (stop) return { cursor, done: false }; // this page is not finished: resume here
          if (onPage) await onPage(next);
          if (stopWhenKnown && res.allKnown) return { cursor: next, done: false, reachedKnown: true };
          if (!next) return { cursor: null, done: true };
          cursor = next;
          await sleep(jitter(500, 1100));
        }
        return { cursor, done: false };
      };

      await walk(null, { maxPages: Math.min(pagesLeft, scan.fullScanDone ? 10 : 2), stopWhenKnown: true });

      if (!scan.fullScanDone && !stop && pagesLeft > 0) {
        const deep = await walk(scan.cursor, {
          maxPages: pagesLeft,
          stopWhenKnown: false,
          onPage: async (next) => {
            scan.cursor = next;
            await persist();
          },
        });
        if (deep.done) {
          Object.assign(scan, { fullScanDone: true, lastFullScanAt: Date.now(), cursor: null });
          await addLog('info', 'fab', t('fab.scanDone'));
        } else {
          scan.cursor = deep.cursor;
        }
      }
      summary.fullScanDone = scan.fullScanDone;
    }

    await persist();
    summary.stopped = summary.stopped || (stop && stop !== 'budget' ? stop : null);
    if (stop === 'budget') summary.budgetReached = true;
    if (!stop || stop === 'budget') await clearAttention('fab');
    return summary;
  } finally {
    await ctx.closeTab(tabId);
  }
}
