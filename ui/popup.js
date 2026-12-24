import { PLATFORMS, PLATFORM_NAMES } from '../src/lib/constants.js';
import { redeemUrl } from '../src/lib/prime-parse.js';
import { t, applyLanguageSetting, translateDom, localeTag, isolate } from '../src/lib/i18n.js';
import { send, useCookies, relTime, dateTime, clock, el, icon, statusMark, statusText } from './shared.js';

const $ = (id) => document.getElementById(id);
let status = null;
let refreshTimer = null;
let appliedLanguage = null;

const ATTENTION_ACTION = {
  login: 'attnAction.login',
  account: 'attnAction.login',
  captcha: 'attnAction.tab',
  pin: 'attnAction.tab',
  agreement: 'attnAction.tab',
  terms: 'attnAction.terms',
  challenge: 'attnAction.challenge',
};

// Longer lists show this many items until the user asks for all of them.
const FIRST_ITEMS = 4;
const expanded = new Set();

const isRunning = (s, p) => (s.runningPlatforms || []).includes(p);

// "Ready · last run 5 minutes ago" -> ["Ready", "last run 5 minutes ago"]: the
// first part is the headline. Every language has the same separators.
function split(text) {
  const at = text.search(/ [—·] /);
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 3)];
}

const sentence = (text) => text.charAt(0).toLocaleUpperCase(localeTag()) + text.slice(1);

function setButton(btn, name, text) {
  redraw(btn, [name, text], () => [icon(name), el('span', { text })]);
}

// Things are rebuilt only when their data changed: pictures would flicker, and
// a click on something that is just being replaced would be lost.
const drawn = new WeakMap();
function redraw(node, data, build) {
  const key = JSON.stringify([appliedLanguage, data]);
  if (drawn.get(node) === key) return;
  drawn.set(node, key);
  node.replaceChildren(...build());
}

/* -------------------------------- stores -------------------------------- */

const chip = (p) => el('span', { class: 'chip', 'aria-hidden': 'true', text: PLATFORM_NAMES[p][0] });

// Every store has a counter that leads to its card. There is only room for the
// first word of its name.
function buildStore(p) {
  const count = el('b', { text: '0' });
  $('counters').append(el('a', { class: 'stat', 'data-platform': p, href: `#${p}`, title: PLATFORM_NAMES[p] }, count, el('span', { text: PLATFORM_NAMES[p].split(' ')[0] })));
  const parts = {
    count,
    about: el('small'),
    button: el('button', { class: 'btn small run-one', onclick: () => pressStore(p) }),
    codes: el('div', { class: 'codes', hidden: true }),
    list: el('ul', { class: p === 'epic' ? 'games covers' : 'games' }),
    foot: el('div', { class: 'foot' }),
    failed: el('div'),
  };
  parts.card = el(
    'section',
    { class: 'card', id: p, 'data-platform': p },
    el('div', { class: 'card-head' }, chip(p), el('h2', {}, PLATFORM_NAMES[p], parts.about), parts.button),
    parts.codes,
    parts.list,
    parts.foot,
    parts.failed,
  );
  $('stores').append(parts.card);
  return parts;
}
const stores = Object.fromEntries(PLATFORMS.map((p) => [p, buildStore(p)]));

// Runs or stops one store, or turns it on.
async function pressStore(p) {
  const { button } = stores[p];
  button.disabled = true;
  try {
    if (status && isRunning(status, p)) await send('ui:stop', { platform: p });
    else if (status && !usable(status, p)) await turnOn(p);
    else await start({ only: p });
  } finally {
    setTimeout(refresh, 600);
  }
}

// A store that is new to the user is agreed to on the settings page first.
function turnOn(p) {
  return status.newStores.includes(p) ? openOptions() : send('ui:saveSettings', { patch: { [p]: { enabled: true } } });
}

const usable = (s, p) => s.settings[p].enabled && !s.newStores.includes(p);

function renderStores(s) {
  $('stores').hidden = !s.consent; // nothing to show before the first run
  const active = (s.run && s.run.active) || {};
  for (const p of PLATFORMS) {
    const { count, card, button, about } = stores[p];
    // Nothing to count at Humble Bundle, where the user claims the games.
    count.textContent = p === 'humble' ? '–' : ((s.stats[p] && s.stats[p].claimed) || 0).toLocaleString(localeTag());
    const on = usable(s, p);
    const running = isRunning(s, p);
    const text = t(running ? 'popup.stop' : on ? 'popup.run' : 'popup.turnOn');
    if (running || on) setButton(button, running ? 'stop' : 'play', text);
    else redraw(button, text, () => [text]);
    button.disabled = false;
    const phase = running && active[p] ? active[p].phase : '';
    about.textContent = phase || (on ? t(p === 'prime' ? 'popup.withPrime' : 'popup.freeNow') : '');
    about.title = phase || '';
    card.classList.toggle('busy', !!phase);
    card.classList.toggle('off', !on && !running);
  }
}

const link = (url, attrs, ...children) => el(url ? 'a' : 'span', url ? { href: url, target: '_blank', rel: 'noopener', ...attrs } : attrs, ...children);

// note: why the item failed / was skipped, shown under the title.
function nameOf({ title, url }, sub, note) {
  return el(
    'div',
    { class: 'name' },
    link(url, { title }, el('bdi', { text: title })),
    sub ? el('small', { text: sub }) : null,
    note ? el('small', { class: 'reason', text: note, title: note }) : null,
  );
}

// A free item with the store's picture of it. large: a big picture with the
// status written on it; otherwise a small one beside the text.
function gameItem(g, { large = false, lazy = false } = {}) {
  const picture = g.image && el('img', { src: g.image, alt: '', decoding: 'async', loading: lazy && 'lazy', referrerpolicy: 'no-referrer', draggable: 'false', onerror: (e) => e.target.remove() });
  const until = g.endDate ? t('popup.lastDay', { date: dateTime(g.endDate) }) : '';
  return el(
    'li',
    { class: 'game' },
    el('div', { class: 'cover' }, link(g.url, { class: 'art', tabindex: '-1', 'aria-hidden': 'true' }, picture), statusMark(g.status, large)),
    nameOf(g, large ? until : [statusText(g.status), until].filter(Boolean).join(' · '), g.message),
  );
}

const inLibrary = (g) => g.status === 'claimed' || g.status === 'owned';

// The free items of a store, or the reason why there is none. What is not in
// the library yet comes first in a long list.
function renderGames(p, found, options) {
  const { list } = stores[p];
  const items = (found && found.items) || [];
  const all = expanded.has(p) || items.length <= FIRST_ITEMS + 1;
  redraw(list, [!!found, items, all], () => {
    if (!items.length) return [el('li', { class: 'empty', text: t(found ? 'popup.none' : 'popup.notChecked') })];
    const shown = all ? items : [...items].sort((a, b) => inLibrary(a) - inLibrary(b)).slice(0, FIRST_ITEMS);
    const more = el('button', { class: 'btn small', text: t('popup.showAll', { count: items.length }), onclick: () => expanded.add(p) && renderGames(p, found, options) });
    return [...shown.map((g) => gameItem(g, { ...options, lazy: expanded.has(p) })), all ? null : el('li', { class: 'more' }, more)].filter(Boolean);
  });
}

// Lines of small print under a store's items.
function renderFoot(p, ...lines) {
  stores[p].foot.replaceChildren(...lines.filter(Boolean).map((text) => el('p', { text })));
}

const account = (name) => name && t('popup.account', { name });

function renderEpic(s) {
  const w = s.epicWeekly;
  renderGames('epic', w && { items: w.current }, { large: true });
  const next = w && w.upcoming && w.upcoming[0];
  const c = s.epicCounts || {};
  renderFoot(
    'epic',
    next && t('popup.next', { title: next.mystery ? t('popup.mystery') : next.title, date: dateTime(next.startDate) }),
    s.settings.claimMode === 'all' && s.epicCatalogSize && t('popup.scanProgress', { done: (c.claimed || 0) + (c.owned || 0), total: s.epicCatalogSize }),
    account(s.epicAccount),
  );
}

function renderFab(s) {
  renderGames('fab', s.fabLimited);
  const scan = s.settings.claimMode === 'all' && s.fabScan;
  const underWay = scan && !scan.fullScanDone;
  renderFoot(
    'fab',
    underWay && scan.total && t('popup.scanProgress', { done: Math.max(0, scan.total - scan.left), total: scan.total }),
    scan && (underWay ? t('popup.scanning') : t('popup.scanDone', { date: dateTime(scan.lastFullScanAt) })),
  );

  const failed = Array.isArray(s.fabFailed) ? s.fabFailed : [];
  redraw(stores.fab.failed, failed, () => {
    if (!failed.length) return [];
    const items = failed.map((x) => el('li', { class: 'game plain' }, nameOf(x, x.retryAt ? t('popup.retryAt', { date: dateTime(x.retryAt) }) : '', x.message || t('popup.noReason'))));
    return [el('details', { class: 'failed' }, el('summary', { text: t('popup.failedSummary', { count: failed.length }) }), el('ul', { class: 'games' }, items))];
  });
}

function renderSteam(s) {
  renderGames('steam', s.steamGiveaways);
  const scan = s.settings.claimMode === 'all' && s.steamScan;
  renderFoot(
    'steam',
    scan && (scan.fullScanDone ? t('popup.scanDone', { date: dateTime(scan.lastFullScanAt) }) : scan.total && t('popup.scanProgress', { done: Math.min(scan.start, scan.total), total: scan.total })),
    s.steamCooldownUntil && t('popup.steamCooldown', { time: clock(s.steamCooldownUntil) }),
    account(s.steamAccount),
  );
}

function renderGog(s) {
  renderGames('gog', s.gogGiveaways);
  const scan = s.settings.claimMode === 'all' && s.gogScan;
  renderFoot('gog', scan && scan.total && t('popup.scanProgress', { done: scan.done, total: scan.total }), account(s.gogAccount));
}

function renderPrime(s) {
  const g = s.primeGiveaways;
  renderGames('prime', g);
  renderFoot('prime', g && g.member === false && t('prime.noMember'));

  // Codes stay here until the user has redeemed them.
  const codes = s.primeCodes || [];
  const box = stores.prime.codes;
  box.hidden = !codes.length;
  redraw(box, codes, () => [
    el('h3', { text: t('popup.codes') }),
    ...codes.map((c) =>
      el(
        'div',
        { class: 'code' },
        nameOf(c, c.store),
        el('code', { text: c.code }),
        el(
          'div',
          { class: 'row' },
          link(redeemUrl(c), { class: 'btn small primary', text: t('popup.redeem') }),
          el('button', { class: 'btn small', text: t('popup.codeDone'), onclick: () => send('ui:codeDone', { key: c.key }).then(refresh) }),
        ),
      ),
    ),
  ]);
}

/* -------------------------------- header -------------------------------- */

async function applyLanguage(s) {
  if (appliedLanguage === s.settings.language) return;
  await applyLanguageSetting(s.settings.language);
  appliedLanguage = s.settings.language;
  translateDom();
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
  $('toggleBtn').hidden = $('backgroundRow').hidden = !s.consent;
  $('background').checked = s.settings.background;
  $('lockpad').classList.toggle('closed', !running && (!s.consent || !s.settings.enabled));
  $('modeText').textContent = t(s.settings.claimMode === 'discounted' ? 'popup.mode.discounted' : 'popup.mode.all');
  $('nextRun').textContent = s.settings.enabled && s.nextRunAt ? relTime(s.nextRunAt) : '—';
  $('nextRun').title = s.nextRunAt ? dateTime(s.nextRunAt) : '';
}

/* ------------------------------ needs you ------------------------------- */

const box = (look, ...children) => el('div', { class: `alert-box ${look}` }, ...children);
const buttons = (...children) => el('div', { class: 'row' }, ...children);
const button = (text, onclick, primary) => el('button', { class: primary ? 'btn small primary' : 'btn small', text, onclick });
const dismiss = (...platforms) => Promise.all(platforms.map((platform) => send('ui:dismissAttention', { platform }))).then(refresh);
const goTo = (platform) => send('ui:openAttention', { platform }).then(() => window.close());

const signedOut = (a) => !!a && a.kind === 'login';
// What a store needed the last time is just being looked at again.
const ASKED_AGAIN = ['login', 'account', 'challenge'];
const cardOf = (s, p) => (isRunning(s, p) && s.attention[p] && ASKED_AGAIN.includes(s.attention[p].kind) ? null : s.attention[p]);

const attentionText = (a) => (a.key ? `${a.title ? `${isolate(a.title)}: ` : ''}${t(a.key, a.params)}` : a.msg || t('popup.attention'));

function renderAttention(s) {
  const node = $('attention');
  const attention = Object.fromEntries(PLATFORMS.map((p) => [p, cardOf(s, p)]));
  redraw(node, [s.consent, s.newStores, s.newStoresHidden, attention], () => attentionBoxes(s, attention));
  node.hidden = !node.childElementCount;
}

function attentionBoxes(s, attention) {
  const boxes = [];
  if (!s.consent) {
    boxes.push(box('ask', el('p', { text: t('consent.popup') }), buttons(button(t('attnAction.open'), openOptions, true))));
  } else if (s.newStores.length && !s.newStoresHidden) {
    const names = s.newStores.map((p) => PLATFORM_NAMES[p]).join(', ');
    boxes.push(
      box(
        'ask',
        el('p', { text: t('popup.newStores', { names }) }),
        buttons(button(t('attnAction.open'), openOptions, true), button(t('popup.dismiss'), () => send('ui:hideNewStores').then(refresh))),
      ),
    );
  }
  for (const p of PLATFORMS) {
    const a = attention[p];
    if (!a || signedOut(a)) continue;
    const text = attentionText(a);
    const named = text.replace(/^\u2068/, '').startsWith(PLATFORM_NAMES[p]);
    boxes.push(
      box(
        '',
        el('p', {}, named ? null : el('strong', { text: `${PLATFORM_NAMES[p]}: ` }), text),
        buttons(button(t(ATTENTION_ACTION[a.kind] || 'attnAction.open'), () => goTo(p), true), button(t('popup.dismiss'), () => dismiss(p))),
      ),
    );
  }
  const out = PLATFORMS.filter((p) => signedOut(attention[p]));
  if (out.length) {
    boxes.push(
      box(
        '',
        el('button', { class: 'icon-btn close', title: t('popup.dismiss'), 'aria-label': t('popup.dismiss'), onclick: () => dismiss(...out) }, icon('close')),
        el('p', { text: t('popup.signIn') }),
        ...out.map((p) =>
          el(
            'div',
            { class: 'sign-in', 'data-platform': p },
            chip(p),
            el('b', { text: PLATFORM_NAMES[p] }),
            button(t('attnAction.login'), () => goTo(p), true),
            button(t('popup.turnOff'), () => send('ui:saveSettings', { patch: { [p]: { enabled: false } } }).then(refresh)),
          ),
        ),
      ),
    );
  }
  return boxes;
}

/* --------------------------------- log ---------------------------------- */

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
  redraw($('log'), entries, () => (entries.length ? entries.map(logLine) : [el('li', { class: 'muted', text: t('popup.noLog') })]));
}

/* ------------------------------- the page ------------------------------- */

async function render(s) {
  status = s;
  await applyLanguage(s);
  renderHeader(s);
  renderAttention(s);
  renderStores(s);
  renderEpic(s);
  renderFab(s);
  renderSteam(s);
  renderGog(s);
  renderGames('indiegala', s.indiegalaGiveaways);
  renderPrime(s);
  renderGames('itch', s.itchGiveaways);
  renderFoot('itch', account(s.itchAccount));
  renderGames('humble', s.humbleGiveaways);
  renderLog(s);
}

async function refresh() {
  try {
    const s = await send('ui:getStatus');
    if (s && !s.error) await render(s);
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

$('toggleBtn').addEventListener('click', async () => {
  await send(status && status.settings.enabled ? 'ui:pause' : 'ui:resume');
  refresh();
});

$('background').addEventListener('change', async ({ target: { checked } }) => {
  await useCookies(checked);
  await send('ui:saveSettings', { patch: { background: checked } });
  refresh();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') scheduleRefresh();
});

refresh();
send('ui:seen').catch(() => {});
setInterval(refresh, 15000); // keeps relative times fresh
