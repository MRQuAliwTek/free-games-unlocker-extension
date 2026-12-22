// Steam: free-to-keep giveaways (time-limited 100% discounts) and, in "all"
// mode, every free game. Licenses are added with the request the store's own
// "Add to Account" button makes (AddFreeLicense in the store's JS:
// POST /freelicense/addfreelicense/<subid> with ajax=true&sessionid=...),
// inside a store.steampowered.com tab. Steam lets an account add only about
// 30 free licenses per 1.5 hours, so the ~24,000 free games of the "all" mode
// are worked through slowly, run after run.

import { STEAM, ST } from './constants.js';
import { addLog, read, write, recordItems, setAccountName, shouldAttempt, setAttention, clearAttention } from './storage.js';
import { execInTab, notify } from './browser.js';
import { pageFetch, steamPageInfo } from './page-functions.js';
import {
  buildSearchUrl,
  parseSearchResults,
  isFreeToKeepRow,
  pickFreeSub,
  parseUserData,
  classifyLicenseResult,
  recentActivations,
  appUrl,
  subUrl,
} from './steam-parse.js';
import { sleep, jitter } from './util.js';
import { t, localeTag } from './i18n.js';
import { PLATFORM_NAMES } from './constants.js';

// Giveaways end; a failed one is retried on every run until it failed this often.
const GIVEAWAY_QUICK_RETRIES = 4;
// Stops that only mean "this run's share is used up".
const QUOTA_STOPS = ['budget', 'limit', 'details', 'cooldown'];

async function requireLogin(ctx) {
  const msg = t('attn.steam.login');
  await setAttention('steam', { kind: 'login', msg });
  await addLog('warn', 'steam', msg);
  if (ctx.settings.notifyOnAttention) {
    await notify('fgu-attn-steam', t('notify.loginTitle', { name: PLATFORM_NAMES.steam }), t('notify.loginBody.steam'), { requireInteraction: true });
  }
}

// The reason of a classified license result (see classifyLicenseResult).
function licenseText(k) {
  if (k.code === 'noResponse') return t('common.noResponse');
  if (k.code) return t(`steamErr.${k.code}`, { detail: k.detail });
  return k.message || t('common.unknownError');
}

const rowKey = (row) => (row.kind === 'sub' ? `sub:${row.subid}` : `app:${row.appid}`);
const rowUrl = (row) => (row.kind === 'sub' ? subUrl(row.subid) : appUrl(row.appid));

export async function runSteam(ctx) {
  const s = ctx.settings.steam;
  const allFree = ctx.settings.claimMode === 'all';
  const summary = { claimed: [], owned: 0, failed: 0, stopped: null };

  ctx.setPhase(t('phase.openingStore'));
  const tabId = await ctx.openTab(STEAM.HOME);
  try {
    const api = (url, opts) => execInTab(tabId, pageFetch, [url, opts || {}]);

    // 1) Session.
    const info = await execInTab(tabId, steamPageInfo, [15000]).catch(() => null);
    if (!info || !info.storeLoaded) {
      const what = info ? `“${info.title || t('common.untitled')}”` : t('common.scriptFailed');
      await addLog('warn', 'steam', t('log.pageNotLoaded', { name: PLATFORM_NAMES.steam, what }));
      summary.stopped = 'unreachable';
      return summary;
    }

    // 2) Current free-to-keep giveaways. The search is public, so the popup
    //    shows them even while signed out; they are claimed further below.
    ctx.setPhase(t('phase.steamGiveaways'));
    const sr = await api(buildSearchUrl({ kind: 'discounted', count: 50 })).catch(() => null);
    let giveawayRows = null;
    if (sr && sr.ok && sr.json) {
      giveawayRows = parseSearchResults(sr.json).rows.filter(isFreeToKeepRow);
      await write('steam:giveaways', { fetchedAt: Date.now(), items: giveawayRows.map((r) => ({ key: rowKey(r), title: r.title, url: rowUrl(r), image: r.image })) });
    } else {
      await addLog('warn', 'steam', t('steam.giveawaysFailed', { status: sr ? sr.status : '?' }));
    }

    await setAccountName('steam', info.loggedIn ? info.accountName : null);
    if (!info.loggedIn) {
      await requireLogin(ctx);
      summary.stopped = 'login';
      return summary;
    }
    await clearAttention('steam', ['login']);

    // 3) What the account already owns.
    const ud = await api(`/dynamicstore/userdata/?t=${Date.now()}`);
    const owned = ud && ud.ok ? parseUserData(ud.json) : null;
    if (!owned) {
      await addLog('warn', 'steam', t('steam.userdataFailed', { status: ud ? ud.status : '?' }));
      summary.stopped = 'userdata';
      return summary;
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
      const r = await api(`/api/appdetails?appids=${appid}&filters=basic,packages,package_groups,price_overview`);
      await sleep(jitter(700, 1400));
      if (r && r.status === 429) {
        stop = stop || 'details';
        await addLog('info', 'steam', t('steam.detailsLimit'));
        return null;
      }
      return r && r.ok && r.json ? r.json[String(appid)] || null : null;
    };

    // Adds one free license: 'claimed' | 'owned' | 'skipped' | 'failed' | 'stopped'.
    const activate = async (item) => {
      if (ctx.cancelled) {
        stop = 'cancelled';
        return 'stopped';
      }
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
      const r = await api(`/freelicense/addfreelicense/${item.subid}`, { method: 'POST', urlencoded: { ajax: 'true', sessionid: info.sessionId } });
      state.activations.push(Date.now()); // failed attempts count against the limit too
      await persist();
      const k = classifyLicenseResult(r);
      const reason = licenseText(k);
      let result;
      switch (k.kind) {
        case 'ok':
          claimsLeft -= 1;
          owned.packages.add(item.subid);
          if (item.appid) owned.apps.add(item.appid);
          summary.claimed.push(item.title);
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
          stop = 'auth';
          await requireLogin(ctx);
          result = 'stopped';
          break;
        default:
          summary.failed += 1;
          await note(item.key, item.title, ST.FAILED, reason);
          await addLog('warn', 'steam', t('log.failed', { title: item.title, reason }), { url: item.url });
          result = 'failed';
      }
      await sleep(jitter(2500, 5000));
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

    // 4) Claim the giveaways (both modes).
    for (const row of giveawayRows || []) {
      if (stop || ctx.cancelled) break;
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

    // 5) Every free game ("all" mode): a resumable pass over the whole list
    //    (Steam's own order, popular first), then the newest page every run.
    if (allFree && !stop && !ctx.cancelled) {
      const scan = state.scan;
      if (scan.fullScanDone && Date.now() - (scan.lastFullScanAt || 0) > s.rescanDays * 864e5) {
        Object.assign(scan, { fullScanDone: false, start: 0 });
      }
      const processRows = async (rows) => {
        for (const row of rows) {
          if (stop || ctx.cancelled) return;
          if (row.kind !== 'app' || !row.appid || ownsApp(row.appid)) continue;
          if (!due(rowKey(row), false)) continue;
          await claimApp(row, false);
        }
      };

      // New releases only once the first full pass (popular games first) is
      // done, so they do not use up this run's appdetails budget before it.
      if (scan.fullScanDone) {
        ctx.setPhase(t('phase.steamNew'));
        const r = await api(buildSearchUrl({ kind: 'games', count: STEAM.SEARCH_PAGE_SIZE, newest: true }));
        if (r && r.ok && r.json) await processRows(parseSearchResults(r.json).rows);
      }

      let pages = 0;
      while (!stop && !ctx.cancelled && !scan.fullScanDone && pages < s.maxPagesPerRun) {
        ctx.setPhase(t('phase.steamScan', { done: scan.start, total: scan.total || '?' }));
        const r = await api(buildSearchUrl({ kind: 'games', start: scan.start, count: STEAM.SEARCH_PAGE_SIZE }));
        if (!r || !r.ok || !r.json) {
          await addLog('warn', 'steam', t('steam.searchFailed', { status: r ? r.status : '?' }));
          break;
        }
        const page = parseSearchResults(r.json);
        pages += 1;
        if (page.total !== null) scan.total = page.total;
        await processRows(page.rows);
        if (stop || ctx.cancelled) break; // this page is not finished: resume here
        if (!page.rows.length || scan.start + page.rows.length >= (scan.total || 0)) {
          Object.assign(scan, { fullScanDone: true, lastFullScanAt: Date.now(), start: 0 });
          await addLog('info', 'steam', t('steam.scanDone'));
        } else {
          scan.start += page.rows.length;
        }
        await persist();
        await sleep(jitter(800, 1600));
      }
    }

    await persist();
    if (ctx.cancelled) stop = 'cancelled';
    if (stop === 'limit') await addLog('info', 'steam', t('steam.limitReached', { count: STEAM.ACTIVATION_LIMIT }));
    summary.stopped = stop && !QUOTA_STOPS.includes(stop) ? stop : null;
    if (!stop || QUOTA_STOPS.includes(stop)) await clearAttention('steam');
    return summary;
  } finally {
    await ctx.closeTab(tabId);
  }
}
