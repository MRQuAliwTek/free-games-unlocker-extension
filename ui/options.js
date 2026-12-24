import { FAB_CHANNELS, PLATFORM_NAMES } from '../src/lib/constants.js';
import { t, LANGUAGES, applyLanguageSetting, translateDom } from '../src/lib/i18n.js';
import { send, el } from './shared.js';

const inputs = Array.from(document.querySelectorAll('[data-key]'));
let toastTimer = null;
let appliedLanguage = null;

function toast(text) {
  const node = document.getElementById('toast');
  node.textContent = text;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 1600);
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), obj);
}

function patchFor(path, value) {
  const keys = path.split('.');
  const patch = {};
  let cur = patch;
  keys.forEach((k, i) => {
    if (i === keys.length - 1) cur[k] = value;
    else cur = cur[k] = {};
  });
  return patch;
}

// Texts that are not plain data-i18n elements.
function renderTexts() {
  document.title = t('opt.pageTitle');
  const lang = document.getElementById('languageSelect');
  const keep = lang.value;
  lang.replaceChildren(el('option', { value: 'auto', text: t('opt.languageAuto') }), ...LANGUAGES.map((l) => el('option', { value: l.code, text: l.name })));
  lang.value = keep || 'auto';
  const channel = document.getElementById('channelSelect');
  const keepChannel = channel.value;
  channel.replaceChildren(...FAB_CHANNELS.map((c) => el('option', { value: c.value, text: c.labelKey ? t(c.labelKey) : c.label })));
  channel.value = keepChannel;
  for (const text of document.querySelectorAll('[data-needs-mode] .text')) text.dataset.onlyAll = t('opt.onlyAll');
}

async function applyLanguage(setting) {
  if (appliedLanguage === setting) return;
  appliedLanguage = setting;
  await applyLanguageSetting(setting);
  translateDom();
  renderTexts();
}

async function fill(settings) {
  await applyLanguage(settings.language);
  for (const input of inputs) {
    const value = getPath(settings, input.dataset.key);
    if (input.type === 'checkbox') input.checked = !!value;
    else if (input.type === 'radio') input.checked = input.value === String(value);
    else input.value = value ?? '';
  }
  // Rows that only matter when every free item is claimed.
  for (const row of document.querySelectorAll('[data-needs-mode]')) {
    row.classList.toggle('dim', row.dataset.needsMode !== settings.claimMode);
  }
}

// A store is not touched before the user has agreed to it, and "Start all now"
// waits for the first consent too. After an update that brings new stores, only
// those are asked about.
function applyConsent({ consent, newStores }) {
  document.getElementById('consent').hidden = !newStores.length;
  for (const pick of document.querySelectorAll('.pick')) pick.hidden = !newStores.includes(pick.dataset.platform);
  document.getElementById('runNow').disabled = !consent;
}

const startText = (r) => t(r && r.started ? 'opt.started' : r && r.reason === 'nothing' ? 'opt.nothingEnabled' : 'opt.alreadyRunning');

function readValue(input) {
  if (input.type === 'checkbox') return input.checked;
  if (input.type === 'number') return Number(input.value);
  return input.value.trim();
}

// Without tabs the extension needs the tokens that Fab and IndieGala keep in a
// cookie. It may read cookies only as long as that is chosen.
async function useCookies(on) {
  const cookies = { permissions: ['cookies'] };
  if (on) return chrome.permissions.request(cookies).catch(() => false);
  await chrome.permissions.remove(cookies).catch(() => {});
  return true;
}

async function save(input) {
  const { key } = input.dataset;
  const value = readValue(input);
  const allowed = key !== 'tabs' || (await useCookies(value === 'none'));
  const res = allowed && (await send('ui:saveSettings', { patch: patchFor(key, value) }));
  if (res && res.settings) {
    await fill(res.settings); // shows the sanitized values (clamped numbers etc.)
    toast(t('opt.saved'));
  } else {
    await fill((await send('ui:getStatus')).settings);
    toast(t('opt.saveFailed'));
  }
}

async function init() {
  const status = await send('ui:getStatus');
  await fill(status.settings);
  applyConsent(status);
  for (const input of inputs) {
    input.addEventListener('change', () => {
      if (input.type !== 'radio' || input.checked) save(input);
    });
  }

  const agree = document.getElementById('agree');
  agree.addEventListener('click', async () => {
    agree.disabled = true;
    try {
      const r = await send('ui:consent');
      if (r.error) throw new Error(r.error);
      applyConsent(await send('ui:getStatus'));
      toast(startText(r));
    } catch (e) {
      toast(t('opt.error', { error: e.message }));
    } finally {
      agree.disabled = false;
    }
  });
  document.getElementById('runNow').addEventListener('click', async () => toast(startText(await send('ui:runNow'))));
  for (const btn of document.querySelectorAll('[data-reset]')) {
    const platform = btn.dataset.reset;
    const name = PLATFORM_NAMES[platform];
    btn.addEventListener('click', async () => {
      if (!confirm(`${name}: ${t('opt.resetHint')}`)) return;
      await send('ui:reset', { platform });
      toast(t('log.reset', { name }));
    });
  }
  document.getElementById('clearLog').addEventListener('click', async () => {
    await send('ui:clearLog');
    toast(t('opt.logCleared'));
  });
  document.getElementById('export').addEventListener('click', async () => {
    const data = await send('ui:export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `free-games-unlocker-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
}

// Marks the part of the page on screen in the side menu.
function followScroll() {
  const links = [...document.querySelectorAll('nav a')];
  const parts = links.map((a) => document.querySelector(a.hash));
  const mark = () => {
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    const at = atEnd && scrollY > 0 ? parts.length - 1 : Math.max(0, parts.findLastIndex((part) => part.getBoundingClientRect().top < innerHeight / 3));
    links.forEach((a, i) => a.classList.toggle('here', i === at));
  };
  addEventListener('scroll', mark, { passive: true });
  addEventListener('resize', mark);
  mark();
}

init()
  .then(followScroll)
  .catch((e) => toast(t('opt.error', { error: e.message || e })));
