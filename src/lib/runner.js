// Runs the platform steps (each in its own worker tab, in parallel), keeps the
// run state the popup shows, schedules alarms and answers the extension pages.

import { ALARMS, EPIC, FAB, STEAM, PLATFORMS, PLATFORM_NAMES } from './constants.js';
import { hasConsent, giveConsent, getAccountName, getSettings, saveSettings, read, write, update, addLog, setAttention, clearAttention, bumpStats } from './storage.js';
import { openWorkerTab, closeWorkerTab, closeOrphanWorkerTabs, keepAlive, setBadge, notify, focusTab } from './browser.js';
import { runEpic } from './epic.js';
import { runFab } from './fab.js';
import { runSteam } from './steam.js';
import { setCheckoutAttentionHandler, checkoutJobFor, cancelCheckoutJobs } from './checkout.js';
import { errorMessage } from './util.js';
import { t, applyLanguageSetting } from './i18n.js';

const RUNNERS = { epic: runEpic, fab: runFab, steam: runSteam };

const reasonLabel = (reason) => (['periodic', 'kickoff', 'promo', 'manual'].includes(reason) ? t(`reason.${reason}`) : reason);

const live = new Map(); // platform -> context of its running step

/* ------------------------------ context ------------------------------- */

function makeContext(platform, settings) {
  const tabs = new Set();
  let phaseTimer = null;
  let pendingPhase = null;
  const ctx = {
    platform,
    settings,
    cancelled: false,
    nextChanges: [],
    async openTab(url) {
      const id = await openWorkerTab(url, { active: settings.showWorkerTabs });
      tabs.add(id);
      return id;
    },
    async closeTab(id) {
      if (!tabs.has(id)) return;
      tabs.delete(id);
      await closeWorkerTab(id);
    },
    async closeAll() {
      for (const id of [...tabs]) await ctx.closeTab(id);
    },
    hintNextChange(ts) {
      if (ts && ts > Date.now()) ctx.nextChanges.push(ts);
    },
    // The popup shows one phase line per running platform.
    setPhase(text) {
      pendingPhase = text;
      if (phaseTimer) return;
      phaseTimer = setTimeout(() => {
        phaseTimer = null;
        const phase = pendingPhase;
        update('run', {}, (r) => {
          const active = { ...(r.active || {}) };
          if (!active[platform]) return r;
          active[platform] = { ...active[platform], phase, heartbeatAt: Date.now() };
          return { ...r, active };
        });
      }, 800);
    },
  };
  return ctx;
}

/* -------------------------------- run --------------------------------- */

export function isBusy() {
  return live.size > 0;
}

// Starts every enabled platform (or only opts.only) that is not already
// running; each one runs in its own tab at the same time as the others.
export async function runAll(reason, opts = {}) {
  if (!(await hasConsent())) return { skipped: 'consent' };
  const settings = await getSettings();
  applyLanguageSetting(settings.language);
  if (!settings.enabled && !opts.force) return { skipped: 'disabled' };
  const wanted = PLATFORMS.filter((p) => settings[p].enabled && (!opts.only || opts.only === p));
  if (!wanted.length) return { skipped: 'nothing' };
  const platforms = wanted.filter((p) => !live.has(p));
  if (!platforms.length) return { skipped: 'running' };

  const nothingRunning = live.size === 0;
  // Reserve the platforms right away (no await in between), so two quick
  // "run now" clicks cannot start the same platform twice.
  const ctxs = platforms.map((p) => makeContext(p, settings));
  for (const c of ctxs) live.set(c.platform, c);
  keepAlive(true);
  try {
    if (nothingRunning) await closeOrphanWorkerTabs(); // left behind by a run that died
    const startedAt = Date.now();
    await update('run', {}, (r) => {
      const active = { ...(r.active || {}) };
      for (const p of platforms) active[p] = { reason, startedAt, heartbeatAt: startedAt, phase: t('phase.starting') };
      return { ...r, running: true, active };
    });
    await refreshBadge();
    await addLog('info', 'system', t('log.runStarted', { reason: reasonLabel(reason), platforms: platforms.map((p) => PLATFORM_NAMES[p]).join(', ') }));

    const results = await Promise.all(ctxs.map((ctx) => runPlatform(ctx)));
    const byPlatform = Object.fromEntries(platforms.map((p, i) => [p, results[i]]));
    await finishRun(ctxs, byPlatform, reason, settings);
    return { started: platforms, results: byPlatform };
  } finally {
    for (const c of ctxs) if (live.get(c.platform) === c) live.delete(c.platform);
    keepAlive(false);
    await refreshBadge();
  }
}

// One platform step. Its tab is closed and its state cleared as soon as it
// ends, independently of the other platforms.
async function runPlatform(ctx) {
  const p = ctx.platform;
  let result = { claimed: [] };
  try {
    result = (await RUNNERS[p](ctx)) || result;
  } catch (e) {
    // "Stop" closes the platform's tab, which ends whatever it was doing.
    if (ctx.cancelled) await addLog('info', p, t('log.stopped', { name: PLATFORM_NAMES[p] }));
    else await addLog('error', p, t('log.unexpected', { error: errorMessage(e) }));
    result = { claimed: [], error: errorMessage(e) };
  } finally {
    try {
      await ctx.closeAll();
    } catch {
      /* tabs already gone */
    }
    if (live.get(p) === ctx) live.delete(p);
    await update('run', {}, (r) => {
      const active = { ...(r.active || {}) };
      delete active[p];
      return { ...r, active, running: Object.keys(active).length > 0 };
    });
  }
  await bumpStats(p, (result.claimed || []).length);
  await refreshBadge();
  return result;
}

async function finishRun(ctxs, results, reason, settings) {
  const cancelled = ctxs.some((c) => c.cancelled);
  const parts = Object.entries(results).map(
    ([p, r]) => t('log.partAdded', { name: PLATFORM_NAMES[p], count: (r.claimed || []).length }) + (r.remaining ? `, ${t('log.partQueued', { count: r.remaining })}` : ''),
  );
  const summary = parts.join(' • ');
  await addLog(cancelled ? 'warn' : 'info', 'system', t(cancelled ? 'log.runStopped' : 'log.runFinished', { reason: reasonLabel(reason), summary }));
  await update('run', {}, (r) => ({ ...r, lastFinishedAt: Date.now(), lastReason: reason, lastSummary: summary }));

  const withClaims = Object.entries(results).filter(([, r]) => r.claimed && r.claimed.length);
  const total = withClaims.reduce((n, [, r]) => n + r.claimed.length, 0);
  if (total > 0) {
    await update('state', {}, (st) => ({ ...st, unseenClaims: (st.unseenClaims || 0) + total }));
    if (settings.notifyOnClaim) {
      const lines = withClaims.map(([p, r]) => `${PLATFORM_NAMES[p]}: ${r.claimed.slice(0, 4).join(', ')}${r.claimed.length > 4 ? ` +${r.claimed.length - 4}` : ''}`);
      await notify('fgu-claimed', t('notify.claimedTitle', { count: total }), lines.join('\n'));
    }
  }

  const changes = ctxs.flatMap((c) => c.nextChanges);
  if (changes.length) await schedulePromo(Math.min(...changes));
}

// Stops one platform, or all of them, right away: closing a platform's tab
// ends whatever it is waiting for (page loads, checkouts, requests).
export function stopRun(platform) {
  let stopped = false;
  for (const [p, ctx] of live) {
    if (platform && p !== platform) continue;
    ctx.cancelled = true;
    cancelCheckoutJobs(p); // releases a checkout job that is waiting
    ctx.closeAll().catch(() => {});
    stopped = true;
  }
  return stopped;
}

/* ------------------------------ badge --------------------------------- */

export async function refreshBadge() {
  if (live.size) return setBadge('…', '#2563eb');
  const [consent, attention, state, settings] = await Promise.all([hasConsent(), read('attention', {}), read('state', {}), getSettings()]);
  if (!consent || Object.values(attention).some(Boolean)) return setBadge('!', '#dc2626');
  if (!settings.enabled) return setBadge('off', '#6b7280');
  if (state.unseenClaims) return setBadge(String(Math.min(999, state.unseenClaims)), '#16a34a');
  return setBadge('', null);
}

/* ----------------------------- scheduling ----------------------------- */

export async function scheduleAlarms() {
  const s = await getSettings();
  if (!s.enabled || !(await hasConsent())) {
    await chrome.alarms.clear(ALARMS.PERIODIC);
    await chrome.alarms.clear(ALARMS.PROMO);
    return;
  }
  const period = Math.round(s.intervalHours * 60);
  const existing = await chrome.alarms.get(ALARMS.PERIODIC);
  if (!existing || existing.periodInMinutes !== period) {
    await chrome.alarms.create(ALARMS.PERIODIC, { delayInMinutes: period, periodInMinutes: period });
  }
}

// One extra run a few minutes after the next giveaway starts/ends.
export async function schedulePromo(ts) {
  const when = ts + 3 * 60e3;
  if (!Number.isFinite(when) || when < Date.now() + 60e3) return;
  const existing = await chrome.alarms.get(ALARMS.PROMO);
  if (existing && existing.scheduledTime > Date.now() && existing.scheduledTime <= when) return;
  await chrome.alarms.create(ALARMS.PROMO, { when });
}

export async function kickoff(delayMinutes = 1) {
  if (!(await hasConsent())) return;
  await chrome.alarms.create(ALARMS.KICKOFF, { delayInMinutes: delayMinutes });
}

// A persisted "running" state without a live run means the previous service
// worker instance died mid-run.
export async function recoverInterruptedRun() {
  await update('run', {}, (r) => {
    const stale = r.running || (r.active && Object.keys(r.active).length > 0);
    return stale && live.size === 0 ? { ...r, running: false, active: {}, lastFinishedAt: Date.now(), lastSummary: t('log.interrupted') } : r;
  });
}

/* --------------------------- attention UI ----------------------------- */

export function installAttentionHandler() {
  setCheckoutAttentionHandler(async (job, msg) => {
    const platform = PLATFORMS.includes(job.platform) ? job.platform : 'epic';
    const name = PLATFORM_NAMES[platform];
    const kind = IN_TAB_KINDS.includes(msg.kind) ? msg.kind : 'captcha';
    const text = t(`attn.${kind}`);
    await setAttention(platform, { kind, msg: text, title: job.title, tabId: job.tabId });
    await addLog('warn', platform, `${job.title}: ${text}`);
    const s = await getSettings();
    if (s.notifyOnAttention) {
      await notify(`fgu-attn-${platform}`, t('notify.attnTitle', { name }), `${job.title}: ${text}`, { requireInteraction: true });
    }
    await refreshBadge();
  });
}

const IN_TAB_KINDS = ['captcha', 'pin', 'agreement'];

export async function openAttention(platform) {
  const attention = await read('attention', {});
  const a = attention[platform];
  // Checkout steps (captcha, PIN, agreement) are done in the worker tab.
  if (a && IN_TAB_KINDS.includes(a.kind)) {
    const job = checkoutJobFor(platform);
    const tab = job ? job.tabId : a.tabId;
    if (tab !== null && tab !== undefined && (await focusTab(tab))) return;
  }
  const login = a && a.kind === 'login';
  const url = { epic: login ? EPIC.LOGIN_PAGE : EPIC.FREE_GAMES_PAGE, fab: FAB.HOME, steam: login ? STEAM.LOGIN_PAGE : STEAM.HOME }[platform];
  if (url) await chrome.tabs.create({ url, active: true });
}

/* ------------------------------ status -------------------------------- */

function withItemStatus(list, items) {
  return (list || []).map((w) => {
    const rec = w.key ? items[w.key] : null;
    return { ...w, status: rec ? rec.s : null, message: rec && rec.s !== 'claimed' && rec.s !== 'owned' ? rec.m || null : null };
  });
}

export async function getStatus() {
  const keys = ['run', 'stats', 'attention', 'log', 'epic:weekly', 'fab:limited', 'fab:state', 'epic:items', 'epic:catalog', 'steam:giveaways', 'steam:items', 'steam:state'];
  const data = await chrome.storage.local.get(keys);
  const settings = await getSettings();
  const items = data['epic:items'] || {};
  const counts = {};
  for (const rec of Object.values(items)) counts[rec.s] = (counts[rec.s] || 0) + 1;
  const weekly = data['epic:weekly'] || null;
  if (weekly) weekly.current = withItemStatus(weekly.current, items);
  const fabFailed = Object.entries((data['fab:state'] && data['fab:state'].failed) || {})
    .map(([uid, f]) => ({ uid, title: f.t || uid, message: f.m || '', retryAt: f.retryAt || null, url: `${FAB.ORIGIN}/listings/${uid}` }))
    .sort((a, b) => (a.retryAt || 0) - (b.retryAt || 0));
  const steamGiveaways = data['steam:giveaways'] ? { ...data['steam:giveaways'], items: withItemStatus(data['steam:giveaways'].items, data['steam:items'] || {}) } : null;
  const steamState = data['steam:state'] || {};
  const catalog = data['epic:catalog'];
  const catalogSize = catalog && catalog.lists ? Object.values(catalog.lists).reduce((n, l) => n + l.length, 0) : 0;
  const alarms = await chrome.alarms.getAll();
  const upcoming = alarms.map((a) => a.scheduledTime).filter((t) => t > Date.now());
  return {
    consent: await hasConsent(),
    settings,
    busy: live.size > 0,
    runningPlatforms: [...live.keys()],
    run: data.run || {},
    stats: data.stats || {},
    attention: data.attention || {},
    log: (data.log || []).slice(0, 80),
    epicWeekly: weekly,
    epicCounts: counts,
    epicCatalogSize: catalogSize,
    epicAccount: await getAccountName('epic'),
    fabLimited: data['fab:limited'] || null,
    fabScan: (data['fab:state'] && data['fab:state'].scan) || null,
    fabFailed,
    steamGiveaways,
    steamScan: steamState.scan || null,
    steamCooldownUntil: steamState.cooldownUntil && steamState.cooldownUntil > Date.now() ? steamState.cooldownUntil : null,
    steamAccount: await getAccountName('steam'),
    nextRunAt: upcoming.length ? Math.min(...upcoming) : null,
  };
}

/* --------------------------- UI commands ------------------------------ */

// Starts what is not running yet, because the user asked for it.
async function startNow(only) {
  if (!(await hasConsent())) return { started: false, reason: 'consent' };
  const settings = await getSettings();
  const wanted = PLATFORMS.filter((p) => settings[p].enabled && (!only || only === p));
  const free = wanted.filter((p) => !live.has(p));
  if (!free.length) return { started: false, reason: wanted.length ? 'running' : 'nothing' };
  runAll('manual', { force: true, only }).catch((e) => addLog('error', 'system', errorMessage(e)));
  return { started: true, platforms: free };
}

export async function handleUiMessage(msg) {
  switch (msg.type) {
    case 'ui:getStatus':
      return getStatus();
    case 'ui:consent':
      await giveConsent();
      await scheduleAlarms();
      return startNow(null);
    case 'ui:runNow':
      return startNow(PLATFORMS.includes(msg.only) ? msg.only : null);
    case 'ui:stop':
      return { stopped: stopRun(PLATFORMS.includes(msg.platform) ? msg.platform : null) };
    case 'ui:saveSettings': {
      const s = await saveSettings(msg.patch || {});
      applyLanguageSetting(s.language);
      await scheduleAlarms();
      await refreshBadge();
      return { settings: s };
    }
    case 'ui:seen':
      await update('state', {}, (st) => ({ ...st, unseenClaims: 0 }));
      await refreshBadge();
      return { ok: true };
    case 'ui:openAttention':
      await openAttention(msg.platform);
      return { ok: true };
    case 'ui:dismissAttention':
      await clearAttention(msg.platform);
      await refreshBadge();
      return { ok: true };
    case 'ui:resetFab':
      await write('fab:state', {});
      await write('fab:limited', null);
      await addLog('info', 'fab', t('log.resetFab'));
      return { ok: true };
    case 'ui:resetEpic':
      await write('epic:items', {});
      await write('epic:catalog', null);
      await addLog('info', 'epic', t('log.resetEpic'));
      return { ok: true };
    case 'ui:resetSteam':
      await update('steam:state', {}, (st) => ({ activations: st.activations || [], cooldownUntil: st.cooldownUntil || 0 }));
      await write('steam:items', {});
      await write('steam:giveaways', null);
      await addLog('info', 'steam', t('log.resetSteam'));
      return { ok: true };
    case 'ui:clearLog':
      await write('log', []);
      return { ok: true };
    case 'ui:export':
      return chrome.storage.local.get(null);
    default:
      return { error: 'unknown command' };
  }
}
