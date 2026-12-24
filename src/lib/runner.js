// Runs the platform steps in parallel, keeps the run state the popup shows,
// schedules alarms and answers the extension pages.

import { ALARMS, PLATFORMS, PLATFORM_NAMES, ST } from './constants.js';
import { hasConsent, consentedStores, giveConsent, getAccountName, getSettings, saveSettings, read, write, update, addLog, setAttention, clearAttention } from './storage.js';
import { openWorkerTab, closeWorkerTab, closeOrphanWorkerTabs, collapseGroup, keepAlive, setBadge, notify, focusTab } from './browser.js';
import { runEpic } from './epic.js';
import { runFab } from './fab.js';
import { bundleUrl, listingUrl } from './fab-parse.js';
import { runSteam } from './steam.js';
import { runGog } from './gog.js';
import { runIndiegala } from './indiegala.js';
import { runPrime, openCodes, forgetCode } from './prime.js';
import { runItch } from './itch.js';
import { runHumble } from './humble.js';
import { signedOutStores } from './attention.js';
import { openStore, popupOpened, setRunner } from './signin.js';
import { setCheckoutAttentionHandler, checkoutJobFor, cancelCheckoutJobs } from './checkout.js';
import { errorMessage, sleep } from './util.js';
import { t, applyLanguageSetting } from './i18n.js';

const RUNNERS = { epic: runEpic, fab: runFab, steam: runSteam, gog: runGog, indiegala: runIndiegala, prime: runPrime, itch: runItch, humble: runHumble };

const reasonLabel = (reason) => (['periodic', 'kickoff', 'promo', 'manual', 'signin', 'visit'].includes(reason) ? t(`reason.${reason}`) : reason);

const live = new Map(); // platform -> context of its running step

/* ------------------------------ context ------------------------------- */

function makeContext(platform, settings, reason) {
  const tabs = new Set(); // that are open
  let opening = 0;
  let phaseTimer = null;
  let pendingPhase = null;
  let end;
  let leave;
  const ctx = {
    platform,
    settings,
    manual: reason === 'manual',
    nextChanges: [],
    over: new Promise((resolve) => (leave = resolve)),
    // The step has ended, and the store may start again.
    leave() {
      if (live.get(platform) === ctx) live.delete(platform);
      leave();
    },
    // The step starts, for the first time or after an interruption.
    begin() {
      ctx.cancelled = false;
      ctx.goesOn = false;
      ctx.summary = null;
      // Fails when the step is stopped, for what has no tab that is closed.
      ctx.stopped = new Promise((_, reject) => {
        end = () => reject(new Error(t('status.stopped')));
      });
      ctx.stopped.catch(() => {}); // most are not stopped
    },
    // Ends whatever the step is waiting for and closes its tabs.
    //   goesOn: only an interruption, after which the step starts again.
    stop({ goesOn = false } = {}) {
      ctx.cancelled = true;
      ctx.goesOn = goesOn;
      end();
      cancelCheckoutJobs(platform);
      return ctx.closeAll();
    },
    get hasTab() {
      return tabs.size + opening > 0;
    },
    sleep: (ms) => Promise.race([sleep(ms), ctx.stopped]),
    async openTab(url) {
      if (ctx.cancelled) throw new Error(t('status.stopped'));
      const { background, showWorkerTabs, tabs: mode } = ctx.settings;
      const opened = (id) => {
        tabs.add(id);
        if (ctx.cancelled) ctx.closeTab(id); // in the meantime
      };
      opening += 1;
      const id = await openWorkerTab(url, { active: showWorkerTabs && !background, grouped: mode !== 'single', collapsed: background, opened }).finally(() => (opening -= 1));
      if (ctx.cancelled) throw new Error(t('status.stopped')); // while the page was loading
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
  ctx.begin();
  return ctx;
}

/* -------------------------------- run --------------------------------- */

export function isBusy() {
  return live.size > 0;
}

// The stores that may run: switched on, and the user has agreed to them.
//   only: one store or a list of them.
async function storesInUse(settings, only) {
  const agreed = await consentedStores();
  return agreed.filter((p) => settings[p].enabled && (!only || [only].flat().includes(p)));
}

// Starts every enabled platform (or only opts.only) that is not already
// running; they all run at the same time.
export async function runAll(reason, opts = {}) {
  if (!(await hasConsent())) return { skipped: 'consent' };
  const settings = await getSettings();
  await applyLanguageSetting(settings.language);
  if (!settings.enabled && !opts.force) return { skipped: 'disabled' };
  const wanted = await storesInUse(settings, opts.only);
  if (!wanted.length) return { skipped: 'nothing' };
  const platforms = wanted.filter((p) => !live.has(p));
  if (!platforms.length) return { skipped: 'running' };

  const nothingRunning = live.size === 0;
  // Reserve the platforms right away (no await in between), so two quick
  // "run now" clicks cannot start the same platform twice.
  const ctxs = platforms.map((p) => makeContext(p, settings, reason));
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
    for (const ctx of ctxs) ctx.leave();
    keepAlive(false);
    await refreshBadge();
  }
}

// Nobody waits for the end of this one.
export function startRun(reason, options) {
  runAll(reason, options).catch((e) => addLog('error', 'system', t('log.startFailed', { error: errorMessage(e) })));
}

// One platform step. Its tab is closed and its state cleared as soon as it
// ends, independently of the other platforms.
async function runPlatform(ctx) {
  const p = ctx.platform;
  const claimed = []; // also before an interruption
  let result;
  for (;;) {
    try {
      result = await RUNNERS[p](ctx);
    } catch (e) {
      // "Stop" ends whatever it was doing with an error.
      if (!ctx.cancelled) await addLog('error', p, t('log.unexpected', { error: errorMessage(e) }));
      result = { claimed: [], ...ctx.summary, error: errorMessage(e) }; // what was added until then counts
    }
    await ctx.closeAll().catch(() => {}); // tabs already gone
    claimed.push(...result.claimed);
    if (!ctx.goesOn) break;
    ctx.setPhase(t('phase.starting'));
    ctx.begin();
  }
  if (ctx.cancelled) await addLog('info', p, t('log.stopped', { name: PLATFORM_NAMES[p] }));
  ctx.leave();
  await update('run', {}, (r) => {
    const active = { ...(r.active || {}) };
    delete active[p];
    return { ...r, active, running: Object.keys(active).length > 0 };
  });
  await refreshBadge();
  return { ...result, claimed };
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

// Stops one platform, or all of them, right away: that ends whatever it is
// waiting for (page loads, checkouts, requests), and its tabs are closed.
export async function stopRun(platform) {
  const running = [...live.values()].filter((ctx) => !platform || ctx.platform === platform);
  await Promise.all(running.map((ctx) => ctx.stop()));
  if (!platform) await closeOrphanWorkerTabs(); // also what an earlier run has left behind
  return running.length > 0;
}

// "Pause" stops everything and "Resume" goes on with it. Nothing starts by
// itself in between.
async function pause() {
  const running = [...live.values()].filter((ctx) => !ctx.cancelled || ctx.goesOn).map((ctx) => ctx.platform);
  await changeSettings({ enabled: false });
  await startWithResume(running);
  await stopRun();
}

const startWithResume = (platforms) => update('state', {}, (st) => ({ ...st, paused: [...new Set([...(st.paused || []), ...platforms])] }));

async function resume() {
  await changeSettings({ enabled: true });
  const { paused = [] } = await read('state', {});
  while (paused.some((p) => live.has(p) && live.get(p).cancelled)) await sleep(100); // still ending
  if (!(await getSettings()).enabled) return; // paused again in the meantime
  await update('state', {}, ({ paused: done, ...rest }) => rest);
  if (paused.length) await startNow(paused);
}

// What the user chooses about tabs counts at once. A store whose tab is not
// wanted any more leaves it and goes on without one, or in the background.
async function useTabsLike({ background, tabs, showWorkerTabs }) {
  const leaving = [];
  for (const ctx of live.values()) {
    const before = ctx.settings;
    ctx.settings = { ...before, background, tabs, showWorkerTabs };
    const inFront = before.showWorkerTabs && !before.background;
    const unwanted = (background && !before.background) || (inFront && !showWorkerTabs);
    if (unwanted && ctx.hasTab && !ctx.cancelled) leaving.push(ctx);
  }
  if (!leaving.length) return;
  await addLog('info', 'system', t('log.background', { platforms: leaving.map((ctx) => PLATFORM_NAMES[ctx.platform]).join(', ') }));
  await Promise.all(leaving.map((ctx) => ctx.stop({ goesOn: true })));
  if (background) await collapseGroup(); // which the first of them may be back in by now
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
// worker instance died mid-run. The tabs of that run are still open.
export async function recoverInterruptedRun() {
  let died = false;
  await update('run', {}, (r) => {
    died = live.size === 0 && (r.running || Object.keys(r.active || {}).length > 0);
    return died ? { ...r, running: false, active: {}, lastFinishedAt: Date.now(), lastSummary: t('log.interrupted') } : r;
  });
  if (died) await closeOrphanWorkerTabs({ unlessActive: true });
}

/* --------------------------- attention UI ----------------------------- */

const IN_TAB_KINDS = ['captcha', 'pin', 'agreement'];

export function installAttentionHandlers() {
  setRunner({
    stepEnds: (platform) => live.has(platform) && live.get(platform).over,
    start: async (platform, reason) => ((await getSettings()).enabled ? startRun(reason, { only: platform }) : startWithResume([platform])),
  });
  setCheckoutAttentionHandler(async (job, msg) => {
    const platform = PLATFORMS.includes(job.platform) ? job.platform : 'epic';
    const kind = IN_TAB_KINDS.includes(msg.kind) ? msg.kind : 'captcha';
    const key = `attn.${kind}`;
    const text = `${job.title}: ${t(key)}`;
    await setAttention(platform, { kind, key, title: job.title, tabId: job.tabId });
    await addLog('warn', platform, text);
    const s = await getSettings();
    if (s.notifyOnAttention) {
      await notify(`fgu-attn-${platform}`, t('notify.attnTitle', { name: PLATFORM_NAMES[platform] }), text, { requireInteraction: true });
    }
    await refreshBadge();
  });
}

export async function openAttention(platform) {
  const a = (await read('attention', {}))[platform] || {};
  // Checkout steps (captcha, PIN, agreement) are done in the worker tab.
  if (IN_TAB_KINDS.includes(a.kind)) {
    const job = checkoutJobFor(platform);
    const tab = job ? job.tabId : a.tabId;
    if (tab !== null && tab !== undefined && (await focusTab(tab))) return;
  }
  // A game that the user claims themselves: the page is all they need.
  if (a.kind === 'claim') await clearAttention(platform);
  await openStore(platform, a);
}

// The page of the store that waits for a sign-in; for several of them the
// settings page, which links to all.
export async function openSignIn() {
  const stores = await signedOutStores();
  if (stores.length === 1) return openAttention(stores[0]);
  return chrome.runtime.openOptionsPage();
}

/* ------------------------------ status -------------------------------- */

function withItemStatus(list, items) {
  return (list || []).map((w) => {
    const rec = w.key ? items[w.key] : null;
    return { ...w, status: rec ? rec.s : null, message: rec && rec.s !== 'claimed' && rec.s !== 'owned' ? rec.m || null : null };
  });
}

const stillFree = (g) => !g.endDate || g.endDate > Date.now();
// Not shown: what itch.io only gives as a download.
const toKeep = (found) => found && { ...found, items: found.items.filter((g) => stillFree(g) && g.status !== ST.UNAVAILABLE) };
// Everything that is free at Humble Bundle is left to the user.
const forUser = (found) => found && { ...found, items: found.items.filter(stillFree).map((g) => ({ ...g, status: ST.NEEDS_USER })) };

export async function getStatus() {
  const keys = ['run', 'state', 'stats', 'attention', 'log', 'epic:weekly', 'fab:limited', 'fab:state', 'epic:items', 'epic:catalog', 'steam:state', 'gog:scan'];
  for (const p of ['steam', 'gog', 'indiegala', 'prime', 'itch', 'humble']) keys.push(`${p}:giveaways`, `${p}:items`);
  const data = await chrome.storage.local.get(keys);
  const settings = await getSettings();
  const items = data['epic:items'] || {};
  const counts = {};
  for (const rec of Object.values(items)) counts[rec.s] = (counts[rec.s] || 0) + 1;
  const weekly = data['epic:weekly'] || null;
  if (weekly) weekly.current = withItemStatus(weekly.current, items);
  const { failed = {}, bundles = {}, scan: fabScan = null } = data['fab:state'] || {};
  const fabFailed = Object.entries(failed)
    .map(([uid, f]) => ({ uid, title: f.t || uid, message: f.m || '', retryAt: f.retryAt || null, url: bundles[uid] ? bundleUrl(uid) : listingUrl(uid) }))
    .sort((a, b) => (a.retryAt || 0) - (b.retryAt || 0));
  const giveaways = (p) => data[`${p}:giveaways`] && { ...data[`${p}:giveaways`], items: withItemStatus(data[`${p}:giveaways`].items, data[`${p}:items`] || {}) };
  const steamState = data['steam:state'] || {};
  const catalog = data['epic:catalog'];
  const catalogSize = catalog && catalog.lists ? Object.values(catalog.lists).reduce((n, l) => n + l.length, 0) : 0;
  const alarms = await chrome.alarms.getAll();
  const upcoming = alarms.map((a) => a.scheduledTime).filter((t) => t > Date.now());
  const agreed = await consentedStores();
  return {
    consent: agreed.length > 0,
    newStores: PLATFORMS.filter((p) => !agreed.includes(p)), // the user has not agreed to these yet
    newStoresHidden: !!(data.state && data.state.newStoresHidden),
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
    fabScan,
    fabFailed,
    steamGiveaways: giveaways('steam') || null,
    steamScan: steamState.scan || null,
    steamCooldownUntil: steamState.cooldownUntil && steamState.cooldownUntil > Date.now() ? steamState.cooldownUntil : null,
    steamAccount: await getAccountName('steam'),
    gogGiveaways: giveaways('gog') || null,
    gogScan: data['gog:scan'] || null,
    gogAccount: await getAccountName('gog'),
    indiegalaGiveaways: giveaways('indiegala') || null,
    primeGiveaways: giveaways('prime') || null,
    primeCodes: await openCodes(),
    itchGiveaways: toKeep(giveaways('itch')) || null,
    itchAccount: await getAccountName('itch'),
    humbleGiveaways: forUser(giveaways('humble')) || null,
    nextRunAt: upcoming.length ? Math.min(...upcoming) : null,
  };
}

/* --------------------------- UI commands ------------------------------ */

// Forgets what was done with a store's items, so that everything is looked at
// again. Kept: Steam's counter of added licenses, which is the store's own
// limit, and codes of Prime Gaming that have not been redeemed.
const forget = (...keys) => chrome.storage.local.remove(keys);
const RESET = {
  epic: () => forget('epic:items', 'epic:catalog'),
  fab: () => forget('fab:state', 'fab:limited'),
  steam: async () => {
    await update('steam:state', {}, (st) => ({ activations: st.activations || [], cooldownUntil: st.cooldownUntil || 0 }));
    await forget('steam:items', 'steam:giveaways');
  },
  gog: () => forget('gog:items', 'gog:catalog', 'gog:scan', 'gog:giveaways'),
  indiegala: () => forget('indiegala:items', 'indiegala:giveaways'),
  prime: () => forget('prime:items', 'prime:giveaways'),
  itch: () => forget('itch:items', 'itch:giveaways', 'itch:scan'),
  humble: () => forget('humble:giveaways'),
};

async function changeSettings(patch) {
  const s = await saveSettings(patch);
  await applyLanguageSetting(s.language);
  for (const p of PLATFORMS) {
    if (s[p].enabled) continue;
    await stopRun(p);
    await clearAttention(p);
  }
  await scheduleAlarms();
  await useTabsLike(s);
  await refreshBadge();
  return s;
}

// Starts what is not running yet, because the user asked for it.
async function startNow(only) {
  if (!(await hasConsent())) return { started: false, reason: 'consent' };
  const wanted = await storesInUse(await getSettings(), only);
  const free = wanted.filter((p) => !live.has(p));
  if (!free.length) return { started: false, reason: wanted.length ? 'running' : 'nothing' };
  // Takes the place of the run that is planned after a start or an update.
  if (!only) await chrome.alarms.clear(ALARMS.KICKOFF);
  startRun('manual', { force: true, only });
  return { started: true, platforms: free };
}

export async function handleUiMessage(msg) {
  switch (msg.type) {
    case 'ui:getStatus':
      return getStatus();
    case 'ui:consent':
      // About every store of this version; which ones are used is a setting.
      await giveConsent();
      await scheduleAlarms();
      return startNow(null);
    case 'ui:hideNewStores':
      await update('state', {}, (st) => ({ ...st, newStoresHidden: true }));
      return { ok: true };
    case 'ui:runNow':
      return startNow(PLATFORMS.includes(msg.only) ? msg.only : null);
    case 'ui:stop':
      return { stopped: await stopRun(PLATFORMS.includes(msg.platform) ? msg.platform : null) };
    case 'ui:pause':
      await pause();
      return { ok: true };
    case 'ui:resume':
      await resume();
      return { ok: true };
    case 'ui:saveSettings':
      return { settings: await changeSettings(msg.patch || {}) };
    case 'ui:seen':
      popupOpened().catch(() => {});
      await update('state', {}, (st) => ({ ...st, unseenClaims: 0 }));
      await refreshBadge();
      return { ok: true };
    case 'ui:signIn':
      if (!PLATFORMS.includes(msg.platform)) return { error: 'unknown store' };
      await openStore(msg.platform, { kind: 'login' });
      return { ok: true };
    case 'ui:openAttention':
      await openAttention(msg.platform);
      return { ok: true };
    case 'ui:dismissAttention':
      await clearAttention(msg.platform);
      await refreshBadge();
      return { ok: true };
    case 'ui:codeDone':
      await forgetCode(String(msg.key));
      return { ok: true };
    case 'ui:reset':
      if (!RESET[msg.platform]) return { error: 'unknown store' };
      await RESET[msg.platform]();
      await forget(`${msg.platform}:access`);
      await addLog('info', msg.platform, t('log.reset', { name: PLATFORM_NAMES[msg.platform] }));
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
