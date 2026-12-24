// Steam: free-to-keep giveaways (time-limited 100% discounts) and, in "all"
// mode, every free game. Licenses are added with the request the store's own
// "Add to Account" button makes (AddFreeLicense in the store's JS:
// POST /freelicense/addfreelicense/<subid> with ajax=true&sessionid=...).
// Steam lets an account add only about 30 free licenses per 1.5 hours, so the
// ~24,000 free games of the "all" mode are worked through slowly, run after
// run.

import { STEAM, ST } from './constants.js';
import { addLog, countClaimed, read, write, recordItems, setAccountName, shouldAttempt, clearAttention } from './storage.js';
import { endStep } from './attention.js';
import { visitStore, readPage } from './site.js';
import {
  buildSearchUrl,
  parseStorePage,
  parseSearchResults,
  isFreeToKeepRow,
  pickFreeSub,
  parseUserData,
  classifyLicenseResult,
  recentActivations,
  appUrl,
  subUrl,
} from './steam-parse.js';
import { jitter } from './util.js';
import { t, localeTag } from './i18n.js';

// Giveaways end; a failed one is retried on every run until it failed this often.
const GIVEAWAY_QUICK_RETRIES = 4;
// Stops that only mean "this run's share is used up".
const QUOTA_STOPS = ['budget', 'limit', 'details', 'cooldown'];

// The reason of a classified license result (see classifyLicenseResult).
function licenseText(k) {
  if (k.code === 'noResponse') return t('common.noResponse');
  if (k.code) return t(`steamErr.${k.code}`, { detail: k.detail });
  return k.message || t('common.unknownError');
}

const rowKey = (row) => (row.kind === 'sub' ? `sub:${row.subid}` : `app:${row.appid}`);
const rowUrl = (row) => (row.kind === 'sub' ? subUrl(row.subid) : appUrl(row.appid));

export const store = {
  home: STEAM.HOME,
  login: STEAM.LOGIN_PAGE,
  renew: STEAM.RENEW,
  look: (api) => readPage(api, STEAM.SMALL_PAGE, parseStorePage),
};

export const runSteam = (ctx) =>
  visitStore(ctx, store, async (site, summary) => {
    const s = ctx.settings.steam;
    const allFree = ctx.settings.claimMode === 'all';

    // 1) Current free-to-keep giveaways. The search is public, so the popup
    //    shows them even while signed out; they are claimed further below.
    ctx.setPhase(t('phase.steamGiveaways'));
    const sr = await site.api(buildSearchUrl({ kind: 'discounted', count: 50 }));
    let giveawayRows = null;
    if (sr.ok && sr.json) {
      giveawayRows = parseSearchResults(sr.json).rows.filter(isFreeToKeepRow);
      await write('steam:giveaways', { fetchedAt: Date.now(), items: giveawayRows.map((r) => ({ key: rowKey(r), title: r.title, url: rowUrl(r), image: r.image })) });
    } else {
      await addLog('warn', 'steam', t('steam.giveawaysFailed', { status: sr.status }));
    }

    await setAccountName('steam', site.info.loggedIn ? site.info.accountName : null);
    if (!site.info.loggedIn) return endStep(ctx, 'login');

    // 2) What the account already owns.
    const ud = await site.api(`/dynamicstore/userdata/?t=${Date.now()}`);
    const owned = ud.ok ? parseUserData(ud.json) : null;
    if (!owned) {
      await addLog('warn', 'steam', t('steam.userdataFailed', { status: ud.status }));
      return 'userdata';
    }

    const stored = await read('steam:state', {});
    const state = {
      activations: recentActivations(stored.activations, Date.now(), STEAM.ACTIVATION_WINDOW_MS),
      cooldownUntil: stored.cooldownUntil || 0,
      scan: { start: 0, total: null, fullScanDone: false, lastFullScanAt: 0, ...(stored.scan || {}) },
    };
    const persist = () => write('steam:state', state);
    const items = await read('steam:items', {});
    let claimsLeft = s.maxClaimsPerRun;
    let detailsLeft = STEAM.MAX_DETAILS_PER_RUN;
    let stop = null;

    if (Date.now() < state.cooldownUntil) {
      const until = new Date(state.cooldownUntil).toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' });
      await addLog('info', 'steam', t('steam.cooldownUntil', { time: until }));
    }

    const note = async (key, title, status, message) => {
      const all = await recordItems('steam:items', [{ id: key, title, status, message }]);
      items[key] = all[key];
    };
    const due = (key, giveaway) => {
      const rec = items[key];
      if (giveaway && rec && rec.s === ST.FAILED && (rec.n || 0) < GIVEAWAY_QUICK_RETRIES) return true;
      return shouldAttempt(rec, Date.now());
    };
    const ownsApp = (appid) => !!appid && owned.apps.has(appid);

    // /api/appdetails, which Steam limits to about 200 requests per 5 minutes.
    const details = async (appid) => {
      if (detailsLeft <= 0) {
        stop = stop || 'details';
        return null;
      }
      detailsLeft -= 1;
      const r = await site.api(`/api/appdetails?appids=${appid}&filters=basic,packages,package_groups,price_overview`);
      await ctx.sleep(jitter(700, 1400));
      if (r.status === 429) {
        stop = stop || 'details';
        await addLog('info', 'steam', t('steam.detailsLimit'));
        return null;
      }
      return r.ok && r.json ? r.json[String(appid)] || null : null;
    };

    // Adds one free license: 'claimed' | 'owned' | 'skipped' | 'failed' | 'stopped'.
    const activate = async (item) => {
      if (Date.now() < state.cooldownUntil) {
        stop = 'cooldown';
        return 'stopped';
      }
      if (claimsLeft <= 0) {
        stop = 'budget';
        return 'stopped';
      }
      state.activations = recentActivations(state.activations, Date.now(), STEAM.ACTIVATION_WINDOW_MS);
      if (state.activations.length >= STEAM.ACTIVATION_LIMIT) {
        stop = 'limit';
        return 'stopped';
      }

      ctx.setPhase(item.title);
      const k = await site.claim(async (api) => {
        const r = await api(`/freelicense/addfreelicense/${item.subid}`, { method: 'POST', urlencoded: { ajax: 'true', sessionid: site.info.sessionId } });
        state.activations.push(Date.now()); // failed attempts count against the limit too
        return classifyLicenseResult(r);
      });
      await persist();
      const reason = licenseText(k);
      let result;
      switch (k.kind) {
        case 'ok':
          claimsLeft -= 1;
          owned.packages.add(item.subid);
          if (item.appid) owned.apps.add(item.appid);
          summary.claimed.push(item.title);
          await countClaimed('steam');
          await note(item.key, item.title, ST.CLAIMED);
          await addLog('success', 'steam', t('log.added', { title: item.title }), { url: item.url });
          result = 'claimed';
          break;
        case 'owned':
          summary.owned += 1;
          owned.packages.add(item.subid);
          await note(item.key, item.title, ST.OWNED);
          result = 'owned';
          break;
        case 'requires_base':
          await note(item.key, item.title, ST.REQUIRES_BASE, reason);
          await addLog('info', 'steam', t('log.skipped', { reason: t('why.requiresBase'), title: item.title }), { url: item.url });
          result = 'skipped';
          break;
        case 'unavailable':
          await note(item.key, item.title, ST.UNAVAILABLE, reason);
          await addLog('info', 'steam', t('log.skipped', { reason, title: item.title }), { url: item.url });
          result = 'skipped';
          break;
        case 'rate':
          state.cooldownUntil = Date.now() + STEAM.RATE_COOLDOWN_MS;
          await persist();
          stop = 'rate';
          await addLog('warn', 'steam', t('steam.ratePause', { message: reason, title: item.title }));
          result = 'stopped';
          break;
        case 'auth':
        case 'challenge':
        case 'errors':
          stop = await endStep(ctx, k.kind);
          result = 'stopped';
          break;
        default:
          summary.failed += 1;
          await note(item.key, item.title, ST.FAILED, reason);
          await addLog('warn', 'steam', t('log.failed', { title: item.title, reason }), { url: item.url });
          result = 'failed';
      }
      await ctx.sleep(jitter(2500, 5000));
      return result;
    };

    // An app from a search row: its free license, and for a DLC that needs a
    // base game that is itself free, that base game first.
    const claimApp = async (row, giveaway) => {
      const key = rowKey(row);
      const url = rowUrl(row);
      const entry = await details(row.appid);
      if (!entry) return 'skipped'; // no answer now: retried next run
      if (!entry.success) {
        await note(key, row.title, ST.UNAVAILABLE, t('steam.noDetails'));
        return 'skipped';
      }
      const title = (entry.data && entry.data.name) || row.title;
      const pick = pickFreeSub(entry, { promoOnly: giveaway });
      if (!pick) {
        await note(key, title, ST.UNAVAILABLE, t(giveaway ? 'steam.noPromoSub' : 'steam.noFreeSub'));
        return 'skipped';
      }
      if (owned.packages.has(pick.subid)) {
        summary.owned += 1;
        await note(key, title, ST.OWNED);
        return 'owned';
      }
      if (pick.type === 'dlc' && pick.baseAppId && !ownsApp(pick.baseAppId)) {
        const baseEntry = await details(pick.baseAppId);
        if (!baseEntry) return 'skipped';
        const basePick = pickFreeSub(baseEntry, { promoOnly: false });
        const baseName = (baseEntry.data && baseEntry.data.name) || pick.baseName || String(pick.baseAppId);
        if (!basePick) {
          await note(key, title, ST.REQUIRES_BASE, t('steam.needsBase', { name: baseName }));
          await addLog('info', 'steam', t('steam.skippedNeedsBase', { name: baseName, title }), { url });
          return 'skipped';
        }
        const baseResult = await activate({ key: `app:${pick.baseAppId}`, title: baseName, subid: basePick.subid, appid: pick.baseAppId, url: appUrl(pick.baseAppId) });
        if (baseResult !== 'claimed' && baseResult !== 'owned') return baseResult;
      }
      return activate({ key, title, subid: pick.subid, appid: row.appid, url });
    };

    // 3) Claim the giveaways (both modes).
    for (const row of giveawayRows || []) {
      if (stop) break;
      const key = rowKey(row);
      if (row.kind === 'sub' ? owned.packages.has(row.subid) : ownsApp(row.appid)) {
        const rec = items[key];
        if (!rec || (rec.s !== ST.OWNED && rec.s !== ST.CLAIMED)) {
          summary.owned += 1;
          await note(key, row.title, ST.OWNED);
        }
        continue;
      }
      if (!due(key, true)) continue;
      ctx.setPhase(row.title);
      if (row.kind === 'sub') await activate({ key, title: row.title, subid: row.subid, url: rowUrl(row) });
      else await claimApp(row, true);
    }

    // 4) Every free game ("all" mode): a resumable pass over the whole list
    //    (Steam's own order, popular first), then the newest page every run.
    if (allFree && !stop) {
      const scan = state.scan;
      if (scan.fullScanDone && Date.now() - (scan.lastFullScanAt || 0) > s.rescanDays * 864e5) {
        Object.assign(scan, { fullScanDone: false, start: 0 });
      }
      const processRows = async (rows) => {
        for (const row of rows) {
          if (stop) return;
          if (row.kind !== 'app' || !row.appid || ownsApp(row.appid)) continue;
          if (!due(rowKey(row), false)) continue;
          await claimApp(row, false);
          await site.rest();
        }
      };

      // New releases only once the first full pass (popular games first) is
      // done, so they do not use up this run's appdetails budget before it.
      if (scan.fullScanDone) {
        ctx.setPhase(t('phase.steamNew'));
        const r = await site.api(buildSearchUrl({ kind: 'games', count: STEAM.SEARCH_PAGE_SIZE, newest: true }));
        if (r.ok && r.json) await processRows(parseSearchResults(r.json).rows);
      }

      let pages = 0;
      while (!stop && !scan.fullScanDone && pages < s.maxPagesPerRun) {
        ctx.setPhase(t('phase.steamScan', { done: scan.start, total: scan.total || '?' }));
        const r = await site.api(buildSearchUrl({ kind: 'games', start: scan.start, count: STEAM.SEARCH_PAGE_SIZE }));
        if (!r.ok || !r.json) {
          await addLog('warn', 'steam', t('steam.searchFailed', { status: r.status }));
          break;
        }
        const page = parseSearchResults(r.json);
        pages += 1;
        if (page.total !== null) scan.total = page.total;
        await processRows(page.rows);
        if (stop) break; // this page is not finished: resume here
        if (!page.rows.length || scan.start + page.rows.length >= (scan.total || 0)) {
          Object.assign(scan, { fullScanDone: true, lastFullScanAt: Date.now(), start: 0 });
          await addLog('info', 'steam', t('steam.scanDone'));
        } else {
          scan.start += page.rows.length;
        }
        await persist();
        await ctx.sleep(jitter(800, 1600));
      }
    }

    await persist();
    if (stop === 'limit') await addLog('info', 'steam', t('steam.limitReached', { count: STEAM.ACTIVATION_LIMIT }));
    if (stop && !QUOTA_STOPS.includes(stop)) return stop;
    await clearAttention('steam');
    return null;
  });
