import { FAB_CHANNELS } from '../src/lib/constants.js';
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

function applyLanguage(setting) {
  if (appliedLanguage === setting) return;
  appliedLanguage = setting;
  applyLanguageSetting(setting);
  translateDom();
  renderTexts();
}

function fill(settings) {
  applyLanguage(settings.language);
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

// Nothing runs before the user has agreed; "Start all now" waits for it too.
function applyConsent(agreed) {
  document.getElementById('consent').hidden = agreed;
  document.getElementById('runNow').disabled = !agreed;
}

const startText = (r) => t(r && r.started ? 'opt.started' : r && r.reason === 'nothing' ? 'opt.nothingEnabled' : 'opt.alreadyRunning');

function readValue(input) {
  if (input.type === 'checkbox') return input.checked;
  if (input.type === 'number') return Number(input.value);
  return input.value.trim();
}

async function save(input) {
  const res = await send('ui:saveSettings', { patch: patchFor(input.dataset.key, readValue(input)) });
  if (res && res.settings) {
    fill(res.settings); // shows the sanitized values (clamped numbers etc.)
    toast(t('opt.saved'));
  } else {
    toast(t('opt.saveFailed'));
  }
}

async function init() {
  const status = await send('ui:getStatus');
  renderTexts();
  fill(status.settings);
  applyConsent(status.consent);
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
      applyConsent(true);
      toast(startText(r));
    } catch (e) {
      agree.disabled = false;
      toast(t('opt.error', { error: e.message }));
    }
  });
  document.getElementById('runNow').addEventListener('click', async () => toast(startText(await send('ui:runNow'))));
  const reset = (id, type, confirmKey, doneKey) =>
    document.getElementById(id).addEventListener('click', async () => {
      if (!confirm(t(confirmKey))) return;
      await send(type);
      toast(t(doneKey));
    });
  reset('resetFab', 'ui:resetFab', 'opt.confirmResetFab', 'opt.resetFabDone');
  reset('resetEpic', 'ui:resetEpic', 'opt.confirmResetEpic', 'opt.resetEpicDone');
  reset('resetSteam', 'ui:resetSteam', 'opt.confirmResetSteam', 'opt.resetSteamDone');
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
