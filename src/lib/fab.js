// Fab (www.fab.com, the Unreal Engine marketplace). Permanently free listings
// are added with the request the site makes for "Add to My Library". Listings
// that are free through a time-limited 100% discount ("Limited-Time Free") and
// free bundles are bought for 0 through Epic's checkout, like the site's "Buy
// now".

import { FAB } from './constants.js';
import { addLog, countClaimed, read, write, update, clearAttention } from './storage.js';
import { execInTab, navigate, tabWhere } from './browser.js';
import { askUser, requireLogin, requireCheck } from './attention.js';
import { visitStore } from './site.js';
import { fabConfigSnippet, fabListingCta } from './page-functions.js';
import { startCheckoutJob, checkoutJobOfTab } from './checkout.js';
import {
  buildSearchUrl,
  buildStatesUrl,
  parseStates,
  parseSearch,
  parseCount,
  parseBlade,
  pickLicense,
  classifyAddResult,
  listingUrl,
  bundleUrl,
  retryAfterMs,
  fabCheckoutUrl,
  fabSalesChannel,
  namespaceFromConfig,
} from './fab-parse.js';
import { sleep, jitter, chunk, parseDate, errorMessage } from './util.js';
import { t } from './i18n.js';
import { describeCheckout, kindLabel } from './messages.js';

const CSRF = [FAB.CSRF_COOKIE, 'csrftoken'];
const FAIL_RETRY_MS = 24 * 3600e3;
const FAIL_GIVE_UP_MS = 30 * 24 * 3600e3;
const FAIL_GIVE_UP_AFTER = 3;
const LIMITED_QUICK_RETRIES = 6;
const PAGE_SIZE = 24;

const urlOf = (c) => (c.bundle ? bundleUrl(c.uid) : listingUrl(c.uid));

// The reason of a classified POST result (see classifyAddResult) for the log.
function addResultText(k) {
  if (k.code === 'csrfMissing') return t('fab.csrfMissing');
  if (k.code === 'noResponse') return t('common.noResponse');
  return k.message || '';
}

function looksLikeChallenge(r) {
  return !!(r && (r.challenge || (r.text && /just a moment|bir dakika|cf-chl|challenge-platform/i.test(r.text))));
}

// Who is signed in. An account without a Fab profile gets a 404.
async function look(api) {
  const me = await api('/i/users/me', { csrfCookie: CSRF });
  if (looksLikeChallenge(me)) return { loaded: false, challenge: true };
  const signedOut = me.status === 401 || me.status === 403;
  return { loaded: me.ok || signedOut || me.status === 404, loggedIn: !signedOut, status: me.status, error: me.error };
}

export const runFab = (ctx) =>
  visitStore(ctx, { home: FAB.HOME, look }, async (site, summary) => {
    const s = ctx.settings.fab;
    const allFree = ctx.settings.claimMode === 'all';

    // GET with rate-limit handling.
    const request = async (url) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await site.api(url, { csrfCookie: CSRF });
        if (r.status === 429) {
          const wait = retryAfterMs(r.retryAfter);
          await addLog('info', 'fab', t('fab.rateWait', { seconds: Math.round(wait / 1000) }));
          await ctx.sleep(wait);
          continue;
        }
        return r;
      }
      return { ok: false, status: 429 };
    };

    const stored = await read('fab:state', {});
    const failed = { ...(stored.failed || {}) }; // uid -> { n, t: title, m: message, retryAt }
    const bundles = { ...(stored.bundles || {}) }; // uid -> { t: title, o: offer id, done }
    let { bundlesAfter = 0 } = stored; // the user did not see to the last one: not before this time
    // Where the pass through every free listing is: in its first part or in the
    // second one, which begins at `from`. Up to 1.7 it had only the second.
    const scan = { fullScanDone: false, cursor: null, lastFullScanAt: 0, channel: s.channel, part: 0, from: null, ...(stored.scan || {}) };
    if (stored.scan && stored.scan.part === undefined) scan.from = scan.cursor;
    const persist = () => update('fab:state', {}, (st) => ({ ...st, failed, bundles, bundlesAfter, scan }));

    // 1) Limited-time free list. It is public, so the popup shows it even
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
    const blade = await request('/i/blades/free_content_blade');
    if (blade.ok && blade.json) {
      limited = parseBlade(blade.json, s.preferProfessional);
      await saveLimited(limited, new Map());
      const ends = limited.map((i) => parseDate(i.endDate)).filter(Boolean).sort((a, b) => a - b);
      if (ends.length) ctx.hintNextChange(ends[0]);
    } else {
      await addLog('warn', 'fab', t('fab.bladeFailed', { status: blade.status }));
    }

    if (!site.info.loggedIn) {
      await requireLogin(ctx, 'attn.fab.login');
      return 'login';
    }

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
    // A run can add a thousand listings, so the log has one line for each page
    // of them.
    let added = [];
    const logAdded = async () => {
      if (!added.length) return;
      const titles = added.map((c) => c.title);
      const title = titles.length > 4 ? `${titles.slice(0, 3).join(', ')} +${titles.length - 3}` : titles.join(', ');
      const url = added.length === 1 ? listingUrl(added[0].uid) : null;
      added = [];
      await addLog('success', 'fab', t('log.added', { title }), { url });
    };
    // how: '' | 'freeOrder' | 'listingPage'
    const markClaimed = async (c, how) => {
      delete failed[c.uid];
      budget -= 1;
      summary.claimed.push(c.title);
      await countClaimed('fab');
      if (how) await addLog('success', 'fab', t(how === 'freeOrder' ? 'log.addedFreeOrder' : 'log.addedListingPage', { title: c.title }), { url: urlOf(c) });
      else added.push(c);
      return 'claimed';
    };

    // uid -> acquired? (null when the API did not answer usefully)
    const getStates = async (uids) => {
      const out = new Map();
      for (const part of chunk(uids, PAGE_SIZE)) {
        const r = await request(buildStatesUrl(part));
        if (r.status === 401 || r.status === 403) {
          stop = 'auth';
          await requireLogin(ctx, 'attn.fab.session');
          return null;
        }
        const map = r.ok ? parseStates(r.json) : null;
        if (!map) {
          stop = 'states';
          await addLog('warn', 'fab', t('fab.statesFailed', { status: r.status }));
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
        k = await site.claim(async (api) => classifyAddResult(await api(url, { method: 'POST', form, csrfCookie: CSRF, requireCsrf: true })));
        if (k.kind === 'rate') {
          await addLog('info', 'fab', t('fab.rateWait', { seconds: Math.round(k.waitMs / 1000) }));
          await ctx.sleep(k.waitMs);
          if (attempt === 2) stop = 'rate';
          continue;
        }
        if (k.kind === 'retry' && attempt < 2) {
          await ctx.sleep(3000 * (attempt + 1));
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
        await askUser(ctx, { kind: 'terms', key: 'attn.fab.terms' });
        return 'stopped';
      }
      if (k.kind === 'auth') {
        stop = 'auth';
        await askUser(ctx, { kind: 'login', key: 'attn.fab.auth', params: { detail: addResultText(k) || 'HTTP 403' } });
        return 'stopped';
      }
      if (k.kind === 'challenge') {
        stop = 'challenge';
        await requireCheck(ctx);
        return 'stopped';
      }
      return null;
    };

    const fail = async (c, message) => {
      markFailed(c, message);
      await addLog('warn', 'fab', t('log.failed', { title: c.title, reason: message || t('common.unknownError') }), { url: urlOf(c) });
      return 'failed';
    };

    // A bundle cannot be added to the library. Its turn comes at the end.
    const laterAsBundle = (c, offerId) => {
      delete failed[c.uid];
      bundles[c.uid] = { t: c.title, o: offerId };
      return 'later';
    };

    // Permanently free: "Add to My Library".
    const addToLibrary = async (c, offerId) => {
      const k = await post(`/i/listings/${encodeURIComponent(c.uid)}/add-to-library`, { offer_id: offerId });
      if (k.kind === 'ok') return markClaimed(c);
      if (k.kind === 'failed' && /\bbundle\b/i.test(k.message)) return laterAsBundle(c, offerId);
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
        await ctx.sleep(2500);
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
        await requireLogin(ctx, 'attn.fab.checkoutLogin');
        return 'stopped';
      }
      if (res.status === 'needs_user_timeout') {
        stop = 'needs_user';
        await addLog('warn', 'fab', t('log.needsUserTimeout', { what: kindLabel(res.detail ? res.detail.kind : res.message), title: c.title }), { url: urlOf(c) });
        return 'stopped';
      }
      return null;
    };

    // Where a checkout that never answered ended up, for the log.
    const whereIs = async () => (await tabWhere(site.tabId)) || t('checkout.unseenAddress');
    const describe = async (res) => {
      const text = describeCheckout(res);
      if (res.status === 'timeout' && !res.contacted) return t('checkout.where', { message: text, where: await whereIs() });
      return text;
    };

    // Route 1: Epic's checkout page for the offer, opened directly.
    const checkoutDirect = async (tabId, c, offerId) => {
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
    const checkoutOnListingPage = async (tabId, c) => {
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

      await site.openTab();
      const { tabId } = site;
      let res = await checkoutDirect(tabId, c, offerId);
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
      if (c.bundle) return fail(c, first); // its page has no licenses to check
      await addLog('info', 'fab', t('fab.tryListingPage', { title: c.title, first }), { url: listingUrl(c.uid) });

      res = await checkoutOnListingPage(tabId, c);
      ended = await stopFor(c, res);
      if (ended) return ended;
      await ctx.sleep(3000); // let the site finish recording the order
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
        if (d.ok && d.json) pick = pickLicense(d.json.licenses, s.preferProfessional) || pick;
        if (!pick && c.again && (d.ok || d.status === 404)) {
          delete failed[c.uid]; // it is no longer free
          return 'gone';
        }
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
      try {
        for (const c of cands) {
          if (stop) break;
          if (states.get(c.uid) === true) {
            known += 1;
            delete failed[c.uid];
            delete bundles[c.uid];
            if (outcome) outcome.set(c.uid, 'owned');
            continue;
          }
          if (c.bundle) {
            if (bundles[c.uid]) known += 1;
            else laterAsBundle(c, c.offerId);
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
          await ctx.sleep(jitter(s.delayMs, Math.round(s.delayMs * 1.6)));
        }
      } finally {
        await logAdded();
      }
      await site.rest();
      return { allKnown: known === cands.length };
    };

    // 2) Claim the limited-time free content (rotates every couple of weeks).
    if (limited && limited.length) {
      ctx.setPhase(t('phase.fabLimitedClaim'));
      const outcome = new Map();
      await processBatch(limited, outcome, { limitedTime: true });
      await saveLimited(limited, outcome);
    }

    // 3) Every free listing ("all" mode): the newest ones, what failed before,
    //    and a pass through all of them that goes on where the last run stopped.
    if (allFree && !stop) {
      const now = Date.now();
      if (scan.channel !== s.channel || (scan.fullScanDone && now - (scan.lastFullScanAt || 0) > s.rescanDays * 24 * 3600e3)) {
        Object.assign(scan, { fullScanDone: false, cursor: null, part: 0, from: null, channel: s.channel });
      }
      let pagesRead = 0;

      const walk = async (startCursor, { maxPages, types, stopWhenKnown, onPage }) => {
        let cursor = startCursor;
        for (let page = 0; page < maxPages; page++) {
          if (stop) return { cursor, done: false };
          ctx.setPhase(t('phase.fabScan', { page: pagesRead + 1 }));
          const r = await request(buildSearchUrl({ channel: s.channel, cursor, types }));
          if (!r.ok || !r.json) {
            await addLog('warn', 'fab', t('fab.searchFailed', { status: r.status }));
            stop = stop || 'search';
            return { cursor, done: false };
          }
          pagesRead += 1;
          const { items, next } = parseSearch(r.json, s.preferProfessional);
          const res = await processBatch(items);
          if (stop) return { cursor, done: false }; // this page is not finished: resume here
          if (onPage) await onPage(next, items.length);
          if (stopWhenKnown && res.allKnown) return { cursor: next, done: false };
          if (!next) return { cursor: null, done: true };
          cursor = next;
          await ctx.sleep(jitter(500, 1100));
        }
        return { cursor, done: false };
      };

      await walk(null, { maxPages: scan.fullScanDone ? 10 : 2, stopWhenKnown: true });

      const again = Object.keys(failed).filter((uid) => !blocked(uid) && !bundles[uid]);
      for (const part of chunk(again, PAGE_SIZE)) {
        if (!stop) await processBatch(part.map((uid) => ({ uid, title: failed[uid].t || uid, needsDetail: true, again: true })));
      }

      if (!scan.fullScanDone && !stop) {
        const countFrom = async (cursor) => parseCount((await request(buildSearchUrl({ channel: s.channel, cursor, count: true }))).json);
        scan.total = await countFrom(null);
        scan.left = await countFrom(scan.part ? scan.cursor : scan.from);
      }
      while (!scan.fullScanDone && !stop && pagesRead < s.maxPagesPerRun) {
        const { cursor, done } = await walk(scan.cursor, {
          maxPages: s.maxPagesPerRun - pagesRead,
          types: scan.part ? [] : FAB.SMALL_TYPES,
          onPage: async (next, count) => {
            scan.cursor = next;
            if (scan.part && scan.left) scan.left = Math.max(0, scan.left - count);
            await persist();
          },
        });
        scan.cursor = cursor;
        if (!done) break;
        if (scan.part) {
          Object.assign(scan, { fullScanDone: true, lastFullScanAt: Date.now(), part: 0, from: null });
          await addLog('info', 'fab', t('fab.scanDone'));
        } else Object.assign(scan, { part: 1, cursor: scan.from });
      }

      // Free bundles. Each one takes a whole checkout, so they come last.
      for (const [uid, bundle] of Object.entries(bundles)) {
        if ((stop && stop !== 'budget') || checkoutsLeft <= 0 || Date.now() < bundlesAfter) break;
        if (bundle.done || blocked(uid)) continue;
        const result = await buyForFree({ uid, title: bundle.t, bundle: true }, bundle.o);
        if (result === 'claimed' || result === 'owned') bundle.done = true;
        else if (stop === 'needs_user') bundlesAfter = Date.now() + FAIL_RETRY_MS; // asks once a day at most
        await persist();
        await ctx.sleep(jitter(s.delayMs, Math.round(s.delayMs * 1.6)));
      }
    }

    await persist();
    if (stop && stop !== 'budget') return stop;
    await clearAttention('fab');
    return null;
  });
