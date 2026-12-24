// Makes the pictures for the store pages: store/screenshots/<language>/N-*.png
// (1280x800) and store/promo-*.png, all 24-bit PNG. The screenshots show the
// real popup and settings page with sample data next to a headline. Nothing is
// loaded from the internet and the extension itself does not run.
// Needs Edge or Chrome.
// Run: node tools/make-screenshots.mjs [language ...] [promo]
//      node tools/make-screenshots.mjs preview   (makes nothing and starts no
//      browser: serves the pages of the pictures, to look at them)
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import './file-fetch.mjs';
import { DEFAULT_SETTINGS, PLATFORMS, PLATFORM_NAMES } from '../src/lib/constants.js';
import { LANGUAGES, setLanguage, t } from '../src/lib/i18n.js';
import { CAPTIONS } from './screenshot-captions.mjs';
import { COVERS } from './sample-covers.mjs';
import { PROMOS, scenePage } from './store-art.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const WIDTH = 1280;
const HEIGHT = 800;
const WORKERS = 4;
const PREVIEW_PORT = 4173;
// The stores name two languages with a region.
const folderOf = (code) => ({ pt: 'pt_BR', zh: 'zh_CN' })[code] || code;

/* ----------------------------- sample data ---------------------------- */

// All titles are invented and their covers drawn for this project.
const cover = (name) => `/cover/${name}.svg`;
const HOUR = 3600e3;
const NOW = Date.UTC(2026, 11, 22, 13, 5); // 14:05 in TIMEZONE
const TIMEZONE = 'Europe/Berlin';
const SWITCH = Date.UTC(2026, 11, 23, 16); // the next change of the free games
const PRICE = { tr: '₺249,00', en: '$9.99', pt: 'R$ 49,99', ru: '$9.99', pl: '39,99 zł', ja: '¥1,200', ko: '₩12,000', zh: '¥48.00' };

// The status the service worker would send (see getStatus in runner.js).
function sampleStatus(lang) {
  const ago = (minutes) => NOW - minutes * 60e3;
  const log = (minutes, level, platform, msg) => ({ ts: ago(minutes), level, platform, msg });
  return {
    consent: true,
    newStores: [],
    settings: { ...structuredClone(DEFAULT_SETTINGS), language: lang },
    runningPlatforms: [],
    run: { lastFinishedAt: ago(12) },
    stats: { epic: { claimed: 27 }, fab: { claimed: 340 }, steam: { claimed: 45 }, gog: { claimed: 62 }, indiegala: { claimed: 18 }, prime: { claimed: 6 }, itch: { claimed: 31 } },
    attention: {},
    epicWeekly: {
      current: [
        { title: 'Tidewick Harbor', endDate: SWITCH, status: 'claimed', image: cover('tidewick') },
        { title: 'Lampmoth Lane', endDate: SWITCH, status: 'claimed', image: cover('lampmoth') },
      ],
      upcoming: [{ mystery: true, startDate: SWITCH }],
    },
    fabLimited: {
      items: [
        { title: 'Quillbrook Village Kit', endDate: SWITCH + 6 * 24 * HOUR, status: 'claimed', image: cover('quillbrook') },
        { title: 'Rainmantle Ambience Pack', endDate: SWITCH + 6 * 24 * HOUR, status: 'claimed', image: cover('rainmantle') },
      ],
    },
    fabScan: { fullScanDone: true, lastFullScanAt: NOW - 92 * HOUR },
    fabFailed: [],
    steamGiveaways: { items: [{ title: 'Paperlight Express', status: 'claimed', image: cover('paperlight') }] },
    steamScan: { start: 1200, total: 8214 },
    gogGiveaways: { items: [{ title: 'Orbit Orchardist', endDate: SWITCH + 2 * 24 * HOUR, status: 'claimed', image: cover('orbit') }] },
    gogScan: { done: 62, total: 156 },
    indiegalaGiveaways: { items: [{ title: 'Glasshollow', status: 'claimed', image: cover('glasshollow') }] },
    primeGiveaways: { member: true, items: [{ title: 'Sandsail Courier', endDate: SWITCH + 21 * 24 * HOUR, status: 'claimed', image: cover('sandsail') }] },
    primeCodes: [],
    itchGiveaways: { items: [{ title: 'Kettle Comet', endDate: SWITCH + 12 * 24 * HOUR, status: 'claimed', image: cover('kettle') }] },
    log: [
      log(12, 'success', 'fab', t('log.addedFreeOrder', { title: 'Rainmantle Ambience Pack' })),
      log(13, 'success', 'epic', t('log.added', { title: 'Lampmoth Lane' })),
      log(13, 'success', 'gog', t('log.added', { title: 'Orbit Orchardist' })),
      log(14, 'success', 'prime', t('log.added', { title: 'Sandsail Courier' })),
      log(14, 'success', 'steam', t('log.added', { title: 'Paperlight Express' })),
      log(14, 'success', 'itch', t('log.added', { title: 'Kettle Comet' })),
      log(15, 'success', 'indiegala', t('log.added', { title: 'Glasshollow' })),
      log(15, 'success', 'epic', t('log.added', { title: 'Tidewick Harbor' })),
    ],
    nextRunAt: NOW + 3.4 * HOUR,
  };
}

// One entry per picture; `status` turns the sample into the state it shows.
// The ground and the drawings of each picture are in store-art.mjs.
const SCENES = [
  {
    file: '1-one-button',
    page: 'popup',
    scale: 1.34,
    status(s) {
      s.runningPlatforms = PLATFORMS.filter((p) => s.settings[p].enabled);
      s.run.active = {
        epic: { phase: 'Tidewick Harbor' }, // while claiming, the phase is the title
        fab: { phase: t('phase.fabScan', { page: 12 }) },
        steam: { phase: t('phase.steamScan', { done: 1200, total: 8214 }) },
        gog: { phase: t('phase.gogOrder', { count: 10 }) },
        indiegala: { phase: 'Glasshollow' },
        prime: { phase: 'Sandsail Courier' },
        itch: { phase: t('phase.collecting') },
      };
      s.epicWeekly.current[1].status = null;
      s.epicWeekly.upcoming = [];
      s.fabLimited.items.length = 1;
      s.fabScan = null;
      s.steamScan = null;
    },
  },
  { file: '2-automatic', page: 'popup', scale: 1.25 },
  { file: '3-settings', page: 'options', scale: 1.17, scrollTo: '#mode' },
  {
    file: '4-no-cost',
    page: 'popup',
    scrollTo: '.card[data-platform="epic"] .card-head',
    status(s, lang) {
      const total = PRICE[lang] || '9,99 €';
      s.epicWeekly.current[1] = { title: 'Emberwharf', endDate: SWITCH, status: 'not_free', message: t('checkout.notFree', { total }), image: cover('emberwharf') };
      s.log.splice(1, 1);
      s.log.unshift({ ts: s.log[0].ts, level: 'warn', platform: 'epic', msg: t('log.skipped', { reason: t('why.notFreeCheckout'), title: 'Emberwharf' }) });
      s.fabLimited.items.length = 1;
      s.fabScan = null;
      s.steamScan = null;
    },
  },
  {
    file: '5-needs-you',
    page: 'popup',
    scale: 1.4,
    scrollTo: '.board',
    status(s) {
      s.attention = {
        epic: { kind: 'captcha', key: 'attn.captcha', title: 'Tidewick Harbor' },
        steam: { kind: 'login', key: 'attn.login', params: { name: PLATFORM_NAMES.steam } },
        gog: { kind: 'login', key: 'attn.login', params: { name: PLATFORM_NAMES.gog } },
      };
      s.epicWeekly.current[0].status = 'needs_user';
    },
  },
];

/* -------------------------------- pages ------------------------------- */

const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

// What the pages get instead of the extension's background.
const stub = (status, lang) => `<style>::-webkit-scrollbar { display: none; }</style><script>{
  const status = ${json(status)};
  Date.now = () => ${NOW};
  const nothing = () => {};
  Object.defineProperty(window, 'chrome', { configurable: true, value: {
    runtime: { sendMessage: async (m) => (m.type === 'ui:getStatus' ? structuredClone(status) : { ok: true }), openOptionsPage: nothing },
    storage: { onChanged: { addListener: nothing } },
    i18n: { getUILanguage: () => ${json(lang)} },
  } });
}</script>`;

const sceneHtml = (lang, n) => {
  const { page, scale = 1.52, scrollTo = '' } = SCENES[n];
  const [title, text] = CAPTIONS[lang][n];
  const { locale } = LANGUAGES.find((l) => l.code === lang);
  const html = scenePage({ locale, n, kind: page, scale, title, text, src: `/ui/${page}.html?lang=${lang}&n=${n}` });
  return html.replace('</body>', () => `<script>window.settled = (${settle})(${json(scrollTo)});</script></body>`);
};

// The start page of the preview.
const indexHtml = () => {
  const link = (url, text) => `<a href="${url}">${text}</a>`;
  const rows = Object.keys(CAPTIONS).map((lang) => `<p>${lang}: ${SCENES.map(({ file }, n) => link(`/scene?lang=${lang}&n=${n}`, file)).join(' · ')}</p>`);
  return `<!doctype html><title>Store pictures</title>${rows.join('')}<p>${Object.keys(PROMOS).map((name) => link(`/promo?name=${name}`, name)).join(' · ')}</p>`;
};

const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8' };

function respond(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const lang = url.searchParams.get('lang');
  const n = Number(url.searchParams.get('n'));
  const send = (type, body) => res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
  if (url.pathname === '/') return send(TYPES['.html'], indexHtml());
  if (url.pathname === '/scene') return send(TYPES['.html'], sceneHtml(lang, n));
  if (url.pathname === '/promo') return send(TYPES['.html'], PROMOS[url.searchParams.get('name')].html());
  if (url.pathname.startsWith('/cover/')) return send(TYPES['.svg'], COVERS[url.pathname.slice(7, -4)]);
  const path = normalize(url.pathname).replace(/^[\\/]+/, '');
  if (!/^(ui|src|icons)[\\/]/.test(path) || !existsSync(join(root, path))) return res.writeHead(404).end();
  const body = readFileSync(join(root, path));
  if (extname(path) !== '.html') return send(TYPES[extname(path)] || 'application/octet-stream', body);
  setLanguage(lang);
  const status = sampleStatus(lang);
  if (SCENES[n].status) SCENES[n].status(status, lang);
  return send(TYPES['.html'], body.toString('utf8').replace('<head>', () => `<head>${stub(status, lang)}`));
}

/* ------------------------------- browser ------------------------------ */

const BROWSERS = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A small DevTools client: call(method, params, sessionId) -> result.
async function connect(profile) {
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('cannot reach the browser')), { once: true });
  });
  const waiting = new Map();
  let last = 0;
  ws.addEventListener('message', (event) => {
    const m = JSON.parse(event.data);
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error) w.reject(new Error(m.error.message));
    else w.resolve(m.result);
  });
  return (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++last;
      waiting.set(id, { resolve, reject });
      setTimeout(() => waiting.delete(id) && reject(new Error(`${method}: no answer`)), 20000).unref();
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
}

// Runs in the browser: waits until a page is drawn completely; reports what
// does not fit.
async function whenDrawn(url) {
  while (!location.href.endsWith(url) || document.readyState !== 'complete') await new Promise((r) => setTimeout(r, 25));
  await Promise.all([document.fonts.ready, ...[...document.images].map((img) => img.decode())]);
  return window.settled || [];
}

// Runs in the scene page: waits for the framed page, then reports texts that
// do not fit.
async function settle(scrollTo) {
  const frame = document.querySelector('iframe');
  const inner = () => frame.contentDocument;
  for (let i = 0; i < 200; i++) {
    const node = inner() && inner().querySelector('#runBtn, #languageSelect option');
    if (inner() && inner().readyState === 'complete' && node && node.textContent && inner().querySelector('.games li, input:checked')) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  if (scrollTo) inner().defaultView.scrollTo({ top: inner().querySelector(scrollTo).getBoundingClientRect().top - 12, behavior: 'instant' });
  await document.fonts.ready;
  await Promise.all([...document.images, ...inner().images].map((img) => img.decode()));
  // The first fill of the page starts colour transitions: show their end. What
  // goes on for ever shows its start.
  await new Promise((r) => setTimeout(r, 30));
  for (const animation of inner().getAnimations()) {
    if (animation.effect.getTiming().iterations === Infinity) animation.cancel();
    else animation.finish();
  }
  // Long headlines get smaller until they fit: one line over the settings
  // page, up to three beside the popup, above the drawings.
  const main = document.querySelector('main');
  const [headline, text] = main.querySelectorAll('.text > *');
  const view = document.querySelector('.window').getBoundingClientRect();
  const beside = main.className === 'popup';
  const [right, bottom, lines] = beside ? [view.left - 14, 476, 3] : [innerWidth - 60, view.top - 14, 1];
  const box = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  };
  let size = parseFloat(getComputedStyle(headline).fontSize);
  const fits = () => headline.offsetHeight <= size * (lines * 1.14 + 0.1) && box(headline).right <= right && box(text).right <= right && box(text).bottom <= bottom;
  while (size > 44 && !fits()) headline.style.fontSize = `${(size -= 2)}px`;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const problems = fits() ? [] : ['the headline or the sentence does not fit'];
  const page = inner().documentElement;
  if (page.scrollWidth > page.clientWidth) problems.push('the framed page is wider than its frame');
  return problems;
}

/* --------------------------------- run -------------------------------- */

const wanted = process.argv.slice(2);
// Once the texts of a language are read, setLanguage() switches to it at once.
for (const lang of Object.keys(CAPTIONS)) await setLanguage(lang);
const server = createServer(respond);
const listen = (port) => new Promise((r) => server.listen(port, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`)));

if (wanted.includes('preview')) console.log(await listen(PREVIEW_PORT));
else process.exit((await makePictures()) ? 1 : 0);

function listJobs() {
  const languages = Object.keys(CAPTIONS).filter((code) => !wanted.length || wanted.includes(code) || wanted.includes(folderOf(code)));
  const jobs = languages.flatMap((lang) =>
    SCENES.map((scene, n) => ({ width: WIDTH, height: HEIGHT, url: `/scene?lang=${lang}&n=${n}`, path: join('store', 'screenshots', folderOf(lang), `${scene.file}.png`) })),
  );
  if (!wanted.length || wanted.includes('promo')) {
    for (const [name, { width, height }] of Object.entries(PROMOS)) jobs.push({ width, height, url: `/promo?name=${name}`, path: join('store', `${name}.png`) });
  }
  return jobs;
}

// Makes the pictures; returns how many problems it found.
async function makePictures() {
  const jobs = listJobs();
  const total = jobs.length;
  const base = await listen(0);
  const profile = mkdtempSync(join(tmpdir(), 'fgu-shots-'));
  const browser = spawn(
    BROWSERS.find((p) => p && existsSync(p)),
    [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
      // In a new profile this feature tries a Windows sign-in with an empty
      // password, and ten of those lock the Windows account (Chromium issue
      // 541310282). Only the last --disable-features counts: keep one list.
      '--disable-features=AutofillAiWalletPrivatePasses,msImplicitSignin',
      // Edge would connect the new profile to the Windows account and sync it.
      '--allow-browser-signin=false', '--disable-sync',
      '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const closed = new Promise((r) => browser.once('exit', r));
  let failed = 0;
  try {
    const call = await connect(profile);
    const work = async () => {
      // A window of its own: pages in the background are not drawn.
      const { browserContextId } = await call('Target.createBrowserContext');
      const { targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId, width: WIDTH, height: HEIGHT });
      const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
      const page = (method, params) => call(method, params, sessionId);
      await page('Page.enable');
      await page('Emulation.setTimezoneOverride', { timezoneId: TIMEZONE });
      await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { width, height, url, path } = job;
        await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await page('Page.navigate', { url: base + url });
        await sleep(150);
        const { result, exceptionDetails } = await page('Runtime.evaluate', { expression: `(${whenDrawn})(${json(url)})`, awaitPromise: true, returnByValue: true });
        if (exceptionDetails) throw new Error(`${path}: ${(exceptionDetails.exception && exceptionDetails.exception.description) || exceptionDetails.text}`);
        for (const problem of result.value) {
          failed += 1;
          console.log(`DOES NOT FIT  ${path}: ${problem}`);
        }
        const { data } = await page('Page.captureScreenshot', { format: 'png' });
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), Buffer.from(data, 'base64'));
      }
    };
    await Promise.all(Array.from({ length: Math.min(WORKERS, total) }, work));
    await call('Browser.close').catch(() => {});
    console.log(`${total} pictures in store/${failed ? `, ${failed} problem(s)` : ''}`);
  } finally {
    await Promise.race([closed, sleep(5000)]);
    if (browser.exitCode === null) browser.kill();
    server.close();
    await sleep(300);
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  return failed;
}
