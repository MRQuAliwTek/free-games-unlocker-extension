// chrome.storage.local helpers with per-key serialization, the user's consent,
// settings, log and the per-item claim history.

import { DEFAULT_SETTINGS, PLATFORMS, FIRST_PLATFORMS, LOG_LIMIT, RETRY_AFTER, ST, FAILED_BACKOFF_AFTER, FAILED_LONG_BACKOFF, CLAIM_MODES, TAB_MODES, LEGACY_SETTING_KEYS } from './constants.js';
import { deepMerge, clampNumber, isPlainObject } from './util.js';
import { LANGUAGE_CODES } from './i18n.js';

const area = () => chrome.storage.local;
const locks = new Map();

// Serializes read-modify-write cycles on the same key (the service worker is
// single threaded, but awaits interleave).
function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  locks.set(key, run.catch(() => {}));
  return run;
}

export async function read(key, fallback) {
  const obj = await area().get(key);
  return obj[key] === undefined ? structuredClone(fallback) : obj[key];
}

export async function write(key, value) {
  await area().set({ [key]: value });
}

export function update(key, fallback, mutator) {
  return withLock(key, async () => {
    const current = await read(key, fallback);
    const result = await mutator(current);
    const next = result === undefined ? current : result;
    await write(key, next);
    return next;
  });
}

/* ------------------------------ consent ------------------------------- */

// No store is touched before the user has agreed on the settings page to what
// the extension does there (the extension stores require this). A consent names
// the stores it is about; one from before version 1.6 is about the first three.
// Versions before 1.4 did not ask at all: where one of them has already run,
// the extension carries on with those three.
export async function consentedStores() {
  const { consent, run } = await area().get(['consent', 'run']);
  if (consent && Array.isArray(consent.stores)) return PLATFORMS.filter((p) => consent.stores.includes(p));
  return consent || (run && run.lastFinishedAt) ? [...FIRST_PLATFORMS] : [];
}

export async function hasConsent() {
  return (await consentedStores()).length > 0;
}

// Agreeing is about every store of this version.
export function giveConsent() {
  return write('consent', { at: Date.now(), stores: PLATFORMS });
}

/* --------------------------- account names ---------------------------- */

// The popup shows which account is used. The names stay in memory and are gone
// when the browser is closed.
const accountKey = (platform) => `account:${platform}`;

export function setAccountName(platform, name) {
  return chrome.storage.session.set({ [accountKey(platform)]: name || null });
}

export async function getAccountName(platform) {
  const key = accountKey(platform);
  return (await chrome.storage.session.get(key))[key] || null;
}

/* ------------------------------ settings ------------------------------ */

export async function getSettings() {
  const stored = await read('settings', {});
  return sanitizeSettings(deepMerge(DEFAULT_SETTINGS, migrateSettings(stored)));
}

export async function saveSettings(patch) {
  return update('settings', {}, (stored) => sanitizeSettings(deepMerge(deepMerge(DEFAULT_SETTINGS, migrateSettings(stored)), patch)));
}

// Fab's limits per run until 1.7. Whoever still has them never chose them.
const OLD_FAB_LIMITS = { maxClaimsPerRun: 150, maxPagesPerRun: 60 };

// Settings saved by 1.1 and older had per-platform switches instead of the
// claim mode: anything "permanently free" switched on meant "all". Those of 1.7
// and older know nothing about tabs, and get the higher limits for Fab.
export function migrateSettings(stored) {
  const s = isPlainObject(stored) ? { ...stored } : {};
  if (!CLAIM_MODES.includes(s.claimMode)) {
    const e = isPlainObject(s.epic) ? s.epic : {};
    const f = isPlainObject(s.fab) ? s.fab : {};
    s.claimMode = e.freeGames !== false || f.allFree !== false ? 'all' : 'discounted';
  }
  if (!s.tabs && isPlainObject(s.fab)) {
    s.fab = Object.fromEntries(Object.entries(s.fab).filter(([k, v]) => OLD_FAB_LIMITS[k] !== v));
  }
  // Until 1.8.1 this was one of the choices about tabs.
  if (s.tabs === 'none') Object.assign(s, { tabs: 'group', background: true });
  return s;
}

export function sanitizeSettings(s) {
  const d = DEFAULT_SETTINGS;
  const out = deepMerge(d, s);
  out.enabled = !!out.enabled;
  out.intervalHours = clampNumber(out.intervalHours, 1, 24, d.intervalHours);
  out.background = !!out.background;
  out.tabs = TAB_MODES.includes(out.tabs) ? out.tabs : d.tabs;
  out.showWorkerTabs = !!out.showWorkerTabs;
  out.notifyOnClaim = !!out.notifyOnClaim;
  out.notifyOnAttention = !!out.notifyOnAttention;
  out.runOnStartup = !!out.runOnStartup;
  out.language = out.language === 'auto' || LANGUAGE_CODES.includes(out.language) ? out.language : 'auto';
  out.claimMode = CLAIM_MODES.includes(out.claimMode) ? out.claimMode : d.claimMode;
  for (const [platform, keys] of Object.entries(LEGACY_SETTING_KEYS)) {
    for (const k of keys) delete out[platform][k];
  }

  const e = out.epic;
  for (const k of ['enabled', 'freeAddons', 'demos', 'autoAcceptAgreements']) e[k] = !!e[k];
  e.maxClaimsPerRun = Math.round(clampNumber(e.maxClaimsPerRun, 0, 200, d.epic.maxClaimsPerRun));
  e.minDelaySec = clampNumber(e.minDelaySec, 3, 300, d.epic.minDelaySec);
  e.maxDelaySec = clampNumber(e.maxDelaySec, e.minDelaySec, 600, Math.max(e.minDelaySec, d.epic.maxDelaySec));
  e.country = typeof e.country === 'string' && /^[A-Za-z]{2}$/.test(e.country.trim()) ? e.country.trim().toUpperCase() : '';
  e.catalogCacheHours = clampNumber(e.catalogCacheHours, 1, 168, d.epic.catalogCacheHours);

  const f = out.fab;
  for (const k of ['enabled', 'preferProfessional']) f[k] = !!f[k];
  f.channel = typeof f.channel === 'string' && /^[a-z0-9-]{0,40}$/.test(f.channel) ? f.channel : '';
  f.maxClaimsPerRun = Math.round(clampNumber(f.maxClaimsPerRun, 0, 2000, d.fab.maxClaimsPerRun));
  f.maxPagesPerRun = Math.round(clampNumber(f.maxPagesPerRun, 1, 500, d.fab.maxPagesPerRun));
  f.delayMs = Math.round(clampNumber(f.delayMs, 500, 60000, d.fab.delayMs));
  f.rescanDays = clampNumber(f.rescanDays, 1, 90, d.fab.rescanDays);

  const st = out.steam;
  st.enabled = !!st.enabled;
  st.maxClaimsPerRun = Math.round(clampNumber(st.maxClaimsPerRun, 0, 25, d.steam.maxClaimsPerRun));
  st.maxPagesPerRun = Math.round(clampNumber(st.maxPagesPerRun, 1, 100, d.steam.maxPagesPerRun));
  st.rescanDays = clampNumber(st.rescanDays, 1, 90, d.steam.rescanDays);

  const g = out.gog;
  for (const k of ['enabled', 'giveaways', 'demos']) g[k] = !!g[k];
  g.maxClaimsPerRun = Math.round(clampNumber(g.maxClaimsPerRun, 0, 100, d.gog.maxClaimsPerRun));

  out.indiegala.enabled = !!out.indiegala.enabled;
  out.prime.enabled = !!out.prime.enabled;

  const i = out.itch;
  for (const k of ['enabled', 'others']) i[k] = !!i[k];
  i.maxClaimsPerRun = Math.round(clampNumber(i.maxClaimsPerRun, 0, 100, d.itch.maxClaimsPerRun));

  out.humble.enabled = !!out.humble.enabled;
  return out;
}

/* -------------------------------- log --------------------------------- */

// level: info | success | warn | error ; platform: one of PLATFORMS | system
export function addLog(level, platform, msg, extra = {}) {
  const entry = { ts: Date.now(), level, platform, msg, ...extra };
  return update('log', [], (log) => {
    log.unshift(entry);
    if (log.length > LOG_LIMIT) log.length = LOG_LIMIT;
    return log;
  });
}

/* ----------------------------- attention ------------------------------ */

// Things only the user can resolve (login, captcha, EULA ...), per platform.
export function setAttention(platform, info) {
  return update('attention', {}, (a) => {
    a[platform] = info ? { ...info, at: Date.now() } : null;
    return a;
  });
}

export function clearAttention(platform, kinds) {
  return update('attention', {}, (a) => {
    if (a[platform] && (!kinds || kinds.includes(a[platform].kind))) a[platform] = null;
    return a;
  });
}

/* ---------------------------- item history ---------------------------- */

export function shouldAttempt(record, now = Date.now()) {
  if (!record) return true;
  if (record.s === ST.FAILED && (record.n || 0) >= FAILED_BACKOFF_AFTER) {
    return now - (record.at || 0) >= FAILED_LONG_BACKOFF;
  }
  const wait = RETRY_AFTER[record.s];
  if (wait === null) return false;
  if (wait === undefined) return true;
  return now - (record.at || 0) >= wait;
}

export function recordItems(key, entries) {
  // entries: [{ id, title, status, message }]
  return update(key, {}, (items) => {
    const now = Date.now();
    for (const e of entries) {
      const prev = items[e.id] || {};
      const attempts = e.status === ST.FAILED ? (prev.s === ST.FAILED ? (prev.n || 0) + 1 : 1) : 0;
      items[e.id] = { t: e.title || prev.t || '', s: e.status, at: now, n: attempts };
      if (e.message) items[e.id].m = String(e.message).slice(0, 200);
      else delete items[e.id].m;
    }
    return items;
  });
}

// Counts an added item. At once, because not every run gets to its end.
export function countClaimed(platform) {
  return update('stats', {}, (st) => {
    st[platform] = { claimed: ((st[platform] && st[platform].claimed) || 0) + 1 };
    return st;
  });
}
