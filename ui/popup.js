import { PLATFORMS, PLATFORM_NAMES } from '../src/lib/constants.js';
import { t, applyLanguageSetting, translateDom } from '../src/lib/i18n.js';
import { send, relTime, dateTime, clock, el, icon, statusMark, statusText } from './shared.js';

const $ = (id) => document.getElementById(id);
let status = null;
let refreshTimer = null;
let appliedLanguage = null;

const ATTENTION_ACTION = {
  login: 'attnAction.login',
  captcha: 'attnAction.tab',
  pin: 'attnAction.tab',
  agreement: 'attnAction.tab',
  terms: 'attnAction.terms',
  challenge: 'attnAction.challenge',
};
// Attention messages that can be shown again in the current language.
const ATTENTION_TEXT = {
  'epic.login': 'attn.epic.login',
  'epic.challenge': 'attn.epic.challenge',
  'fab.challenge': 'attn.fab.challenge',
  'fab.terms': 'attn.fab.terms',
  'steam.login': 'attn.steam.login',
};
const IN_TAB = ['captcha', 'pin', 'agreement'];

const isRunning = (s, p) => (s.runningPlatforms || []).includes(p);

// "Ready · last run 5 minutes ago" -> ["Ready", "last run 5 minutes ago"]: the
// first part is the headline. Every language has the same separators.
function split(text) {
  const at = text.search(/ [—·] /);
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 3)];
}

const sentence = (text) => text.charAt(0).toLocaleUpperCase(document.documentElement.lang) + text.slice(1);

function setButton(btn, name, text) {
  btn.replaceChildren(icon(name), el('span', { text }));
}

// Lists are rebuilt only when their data changed; their pictures would flicker.
const drawn = new Map();
function redraw(id, data, build) {
  const key = JSON.stringify([appliedLanguage, data]);
  if (drawn.get(id) === key) return;
  drawn.set(id, key);
  $(id).replaceChildren(...build());
}

function applyLanguage(s) {
  if (appliedLanguage === s.settings.language) return;
  appliedLanguage = s.settings.language;
  applyLanguageSetting(appliedLanguage);
  translateDom();
  for (const node of document.querySelectorAll('[data-title]')) {
    const [name, what] = split(t(node.dataset.title));
    node.replaceChildren(name, el('small', { text: sentence(what) }));
  }
}

function headline(s) {
  const running = s.runningPlatforms || [];
  if (running.length) return t('popup.running', { names: running.map((p) => PLATFORM_NAMES[p]).join(', ') });
  if (!s.consent || Object.values(s.attention || {}).some(Boolean)) return t('popup.attention');
  if (!s.settings.enabled) return t('popup.paused');
  return s.run.lastFinishedAt ? t('popup.readyLast', { time: relTime(s.run.lastFinishedAt) }) : t('popup.readyNever');
}

function renderHeader(s) {
  const [title, text] = split(headline(s));
  const h1 = $('statusText');
  h1.textContent = title;
  h1.classList.remove('long');
  // Smaller letters for what does not fit into one line of large ones.
  h1.classList.toggle('long', h1.scrollWidth > h1.clientWidth || h1.offsetHeight > 48);
  $('statusSub').textContent = sentence(text);
  // One button for everything: starts every platform together, or stops them all.
  const running = (s.runningPlatforms || []).length > 0;
  setButton($('runBtn'), running ? 'stop' : 'play', t(running ? 'popup.stopAll' : 'popup.startAll'));
  document.querySelector('.hero').classList.toggle('running', running);
  setButton($('toggleBtn'), s.settings.enabled ? 'pause' : 'play', t(s.settings.enabled ? 'popup.pause' : 'popup.resume'));
  $('toggleBtn').hidden = !s.consent;
  $('lockpad').classList.toggle('closed', !running && (!s.consent || !s.settings.enabled));
  $('modeText').textContent = t(s.settings.claimMode === 'discounted' ? 'popup.mode.discounted' : 'popup.mode.all');
}

// Per-platform "run / stop" buttons and the live phase line of each card.
function renderCards(s) {
  const active = (s.run && s.run.active) || {};
  for (const p of PLATFORMS) {
    const card = document.querySelector(`.card[data-platform="${p}"]`);
    if (!card) continue;
    const enabled = s.settings[p] && s.settings[p].enabled;
    const running = isRunning(s, p);
    const btn = card.querySelector('.run-one');
    const text = t(running ? 'popup.stop' : enabled ? 'popup.run' : 'popup.off');
    if (running || enabled) setButton(btn, running ? 'stop' : 'play', text);
    else btn.textContent = text;
    btn.disabled = !running && !enabled;
    btn.title = enabled ? '' : t('popup.offHint');
    const phase = card.querySelector('.phase');
    const now = running && active[p] ? active[p].phase : '';
    phase.hidden = !now;
    phase.replaceChildren(el('span', { text: now, title: now }));
    card.classList.toggle('off', !enabled);
  }
}

function attentionText(platform, a) {
  if (IN_TAB.includes(a.kind)) return `${a.title ? `${a.title}: ` : ''}${t(`attn.${a.kind}`)}`;
  const key = ATTENTION_TEXT[`${platform}.${a.kind}`];
  return key ? t(key) : a.msg || t('popup.attnFallback');
}

function renderAttention(s) {
  const box = $('attention');
  box.replaceChildren();
  if (!s.consent) {
    box.append(
      el(
        'div',
        { class: 'alert-box ask' },
        el('p', { text: t('consent.popup') }),
        el('div', { class: 'row' }, el('button', { class: 'btn small primary', text: t('attnAction.open'), onclick: openOptions })),
      ),
    );
  }
  for (const platform of PLATFORMS) {
    const a = s.attention && s.attention[platform];
    if (!a) continue;
    box.append(
      el(
        'div',
        { class: 'alert-box' },
        el('p', {}, el('strong', { text: `${PLATFORM_NAMES[platform]}: ` }), attentionText(platform, a)),
        el(
          'div',
          { class: 'row' },
          el('button', { class: 'btn small primary', text: t(ATTENTION_ACTION[a.kind] || 'attnAction.open'), onclick: () => send('ui:openAttention', { platform }).then(() => window.close()) }),
          el('button', { class: 'btn small', text: t('popup.dismiss'), onclick: () => send('ui:dismissAttention', { platform }).then(refresh) }),
        ),
      ),
    );
  }
  box.hidden = !box.childElementCount;
}

function renderStats(s) {
  $('epicCount').textContent = (s.stats.epic && s.stats.epic.claimed) || 0;
  $('fabCount').textContent = (s.stats.fab && s.stats.fab.claimed) || 0;
  $('steamCount').textContent = (s.stats.steam && s.stats.steam.claimed) || 0;
  $('nextRun').textContent = s.settings.enabled && s.nextRunAt ? relTime(s.nextRunAt) : '—';
  $('nextRun').title = s.nextRunAt ? dateTime(s.nextRunAt) : '';
  const c = s.epicCounts || {};
  const owned = (c.claimed || 0) + (c.owned || 0);
  $('epicSummary').textContent = s.settings.claimMode === 'all' && s.epicCatalogSize ? t('popup.epicChecked', { owned, total: s.epicCatalogSize }) : '';
}

const link = (url, attrs, ...children) => el(url ? 'a' : 'span', url ? { href: url, target: '_blank', rel: 'noopener', ...attrs } : attrs, ...children);

// note: why the item failed / was skipped, shown under the title.
function nameOf({ title, url }, sub, note) {
  return el(
    'div',
    { class: 'name' },
    link(url, { text: title, title }),
    sub ? el('small', { text: sub }) : null,
    note ? el('small', { class: 'reason', text: note, title: note }) : null,
  );
}

// A free item with the store's picture of it. large: a big picture with the
// status written on it; otherwise a small one beside the text.
function gameItem(g, { large = false } = {}) {
  const picture = g.image && el('img', { src: g.image, alt: '', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false', onerror: (e) => e.target.remove() });
  const until = g.endDate ? t('popup.lastDay', { date: dateTime(g.endDate) }) : '';
  return el(
    'li',
    { class: 'game' },
    el('div', { class: 'cover' }, link(g.url, { class: 'art', tabindex: '-1', 'aria-hidden': 'true' }, picture), statusMark(g.status, large)),
    nameOf(g, large ? until : [statusText(g.status), until].filter(Boolean).join(' · '), g.message),
  );
}

// Every item of a list, or the reason why there is none.
function renderGames(id, found, items, noneKey, options) {
  redraw(id, [!!found, items, noneKey], () =>
    items && items.length ? items.map((g) => gameItem(g, options)) : [el('li', { class: 'empty', text: t(found ? noneKey : 'popup.notChecked') })],
  );
}

function renderWeekly(s) {
  const w = s.epicWeekly;
  renderGames('weeklyList', w, w && w.current, 'popup.epicNone', { large: true });
  const next = w && w.upcoming && w.upcoming[0];
  const parts = [];
  if (next) parts.push(t('popup.next', { title: next.mystery ? t('popup.mystery') : next.title, date: dateTime(next.startDate) }));
  if (s.epicAccount) parts.push(t('popup.account', { name: s.epicAccount }));
  $('upcoming').textContent = parts.join(' · ');
}

function renderFab(s) {
  const f = s.fabLimited;
  renderGames('fabList', f, f && f.items, 'popup.fabNone');
  const scan = s.fabScan;
  let foot = '';
  if (s.settings.claimMode === 'all' && scan) foot = scan.fullScanDone ? t('popup.fabScanDone', { date: dateTime(scan.lastFullScanAt) }) : t('popup.fabScanning');
  $('fabScan').textContent = foot;

  const failed = Array.isArray(s.fabFailed) ? s.fabFailed : [];
  const box = $('fabFailed');
  box.hidden = !failed.length;
  box.querySelector('summary').textContent = t('popup.failedSummary', { count: failed.length });
  redraw('fabFailedList', failed, () =>
    failed.map((x) => el('li', { class: 'game plain' }, nameOf(x, x.retryAt ? t('popup.retryAt', { date: dateTime(x.retryAt) }) : '', x.message || t('popup.noReason')))),
  );
}

function renderSteam(s) {
  const g = s.steamGiveaways;
  renderGames('steamList', g, g && g.items, 'popup.steamNone');
  const parts = [];
  if (s.settings.claimMode === 'all') {
    const scan = s.steamScan;
    if (scan && scan.fullScanDone) parts.push(t('popup.steamScanDone', { date: dateTime(scan.lastFullScanAt) }));
    else if (scan && scan.total) parts.push(t('popup.steamScanning', { done: Math.min(scan.start, scan.total), total: scan.total }));
  }
  if (s.steamCooldownUntil) parts.push(t('popup.steamCooldown', { time: clock(s.steamCooldownUntil) }));
  if (s.steamAccount) parts.push(t('popup.account', { name: s.steamAccount }));
  $('steamFoot').textContent = parts.join(' ');
}

function logLine(e) {
  const store = PLATFORMS.includes(e.platform) ? e.platform : null;
  return el(
    'li',
    { class: e.level, 'data-platform': store },
    el('span', { class: 'dot', role: 'img', 'aria-label': store && PLATFORM_NAMES[store], title: store && PLATFORM_NAMES[store] }),
    el('time', { text: Date.now() - e.ts > 20 * 3600e3 ? dateTime(e.ts) : clock(e.ts), title: dateTime(e.ts) }),
    el('span', { class: 'msg' }, link(e.url, { text: e.msg })),
  );
}

function renderLog(s) {
  const entries = s.log.slice(0, 60);
  redraw('log', entries, () => (entries.length ? entries.map(logLine) : [el('li', { class: 'muted', text: t('popup.noLog') })]));
}

function render(s) {
  status = s;
  applyLanguage(s);
  renderHeader(s);
  renderAttention(s);
  renderStats(s);
  renderCards(s);
  renderWeekly(s);
  renderFab(s);
  renderSteam(s);
  renderLog(s);
}

async function refresh() {
  try {
    const s = await send('ui:getStatus');
    if (s && !s.error) render(s);
  } catch (e) {
    $('statusText').textContent = t('popup.noBackground');
  }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 250);
}

const openOptions = (e) => {
  if (e) e.preventDefault();
  chrome.runtime.openOptionsPage();
};
$('openOptions').addEventListener('click', openOptions);
$('modeLink').addEventListener('click', openOptions);

// Before the user has agreed, starting leads to the settings page, which asks.
const start = (options) => (status && !status.consent ? openOptions() : send('ui:runNow', options));

// Starts all platforms at once, or stops all of them at once.
$('runBtn').addEventListener('click', async () => {
  $('runBtn').disabled = true;
  try {
    if (status && (status.runningPlatforms || []).length) await send('ui:stop');
    else await start();
  } finally {
    setTimeout(() => {
      $('runBtn').disabled = false;
      refresh();
    }, 600);
  }
});

for (const btn of document.querySelectorAll('.run-one')) {
  btn.addEventListener('click', async () => {
    const platform = btn.dataset.platform;
    btn.disabled = true;
    try {
      if (status && isRunning(status, platform)) await send('ui:stop', { platform });
      else await start({ only: platform });
    } finally {
      setTimeout(refresh, 600);
    }
  });
}

$('toggleBtn').addEventListener('click', async () => {
  const enabled = !(status && status.settings.enabled);
  await send('ui:saveSettings', { patch: { enabled } });
  refresh();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') scheduleRefresh();
});

refresh();
send('ui:seen').catch(() => {});
setInterval(refresh, 15000); // keeps relative times fresh
