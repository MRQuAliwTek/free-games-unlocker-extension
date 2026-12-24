import '../tools/file-fetch.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import en from '../src/i18n/en.js';
import { LANGUAGES, LANGUAGE_CODES, resolveLanguage, setLanguage, t, localeTag } from '../src/lib/i18n.js';
import { describeCheckout } from '../src/lib/messages.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const textsOf = (code) => (code === 'en' ? en : JSON.parse(read(`src/i18n/${code}.json`)));
const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every language has exactly the English keys, with the same placeholders', () => {
  const files = LANGUAGE_CODES.map((code) => (code === 'en' ? 'en.js' : `${code}.json`));
  assert.deepEqual(readdirSync(new URL('src/i18n/', root)).sort(), files.sort());
  const keys = Object.keys(en);
  assert.ok(keys.length > 200);
  for (const code of LANGUAGE_CODES) {
    const texts = textsOf(code);
    assert.deepEqual(Object.keys(texts), keys, `${code}: other keys, or in another order`);
    for (const k of keys) {
      assert.equal(typeof texts[k], 'string', `${code}.${k}`);
      assert.ok(texts[k].trim().length > 0, `${code}.${k} is empty`);
      assert.deepEqual(placeholders(texts[k]), placeholders(en[k]), `${code}.${k}: placeholders differ`);
    }
    // The popup makes a headline of what stands before these signs.
    for (const [k, sign] of Object.entries({ running: ' — ', paused: ' — ', readyLast: ' · ', readyNever: ' · ' })) {
      assert.equal(texts[`popup.${k}`].split(sign).length, 2, `${code}.popup.${k} needs one "${sign}"`);
    }
  }
});

// A key without a text would show up as it is.
test('there is a text for every key in the code', () => {
  const files = readdirSync(new URL('src/lib/', root)).map((name) => `src/lib/${name}`);
  const code = [...files, 'src/background.js', 'ui/popup.html', 'ui/popup.js', 'ui/options.html', 'ui/options.js'].map(read).join('\n');
  const used = [...code.matchAll(/\bt\(\s*'([\w.]+)'|data-i18n(?:-\w+)?="([\w.]+)"/g)].map((m) => m[1] || m[2]);
  assert.ok(used.length > 200);
  assert.deepEqual([...new Set(used)].filter((k) => !(k in en)), []);
});

test('the browser language picks the closest language', () => {
  assert.ok(LANGUAGES.length >= 44);
  assert.equal(new Set(LANGUAGES.map((l) => l.name)).size, LANGUAGES.length, 'two languages have the same name');
  const cases = {
    'tr-TR': 'tr', 'en-GB': 'en', 'de-CH': 'de', 'sr-Latn-RS': 'sr', 'xx-YY': 'en',
    pt: 'pt', 'pt-BR': 'pt', 'pt-PT': 'pt-PT', 'pt-AO': 'pt-PT',
    es: 'es', 'es-ES': 'es', 'es-419': 'es-419', 'es-MX': 'es-419',
    zh: 'zh', zh_CN: 'zh', 'zh-Hans-HK': 'zh', 'zh-TW': 'zh-TW', 'zh-Hant': 'zh-TW', 'zh-HK': 'zh-TW',
    nb: 'no', 'nn-NO': 'no', iw: 'he', in: 'id', tl: 'fil',
  };
  for (const [browser, code] of Object.entries(cases)) assert.equal(resolveLanguage('auto', browser), code, browser);
  assert.equal(resolveLanguage('de', 'tr'), 'de', 'an explicit choice wins over the browser');
  assert.equal(resolveLanguage('klingon', 'fr'), 'fr');
  assert.equal(resolveLanguage(undefined, undefined), 'en');
});

test('t() fills placeholders and falls back to English, then to the key', async () => {
  assert.equal(await setLanguage('tr'), 'tr');
  assert.equal(t('log.added', { title: 'Frostscape' }), 'Kütüphaneye eklendi: Frostscape');
  assert.equal(localeTag(), 'tr-TR');
  assert.equal(t('no.such.key'), 'no.such.key');
  await setLanguage('de');
  assert.equal(t('popup.startAll'), 'Alle starten');
  assert.equal(t('log.partAdded', { name: 'Fab' }), 'Fab: {count} hinzugefügt', 'unknown params stay visible');
  assert.equal(t('log.partAdded', { name: 'Fab', count: 1234 }), 'Fab: 1.234 hinzugefügt', 'numbers are written as in the language');
  assert.equal(await setLanguage('nope'), 'en');
  assert.equal(t('popup.stopAll'), 'Stop all');
});

test('a language whose texts cannot be read is shown in English', async () => {
  const { fetch } = globalThis;
  const { warn } = console;
  globalThis.fetch = async () => ({ json: async () => JSON.parse('') });
  console.warn = () => {};
  try {
    assert.equal(await setLanguage('fi'), 'en');
    assert.equal(t('popup.stopAll'), 'Stop all');
  } finally {
    globalThis.fetch = fetch;
    console.warn = warn;
  }
  assert.equal(await setLanguage('fi'), 'fi', 'the next try works');
});

test('checkout results arrive as codes and are worded in the current language', async () => {
  await setLanguage('en');
  const noButton = { status: 'no_button', detail: { code: 'noButton', buttons: ['close', 'Add to library'], page: 'Checkout … This is free.' } };
  assert.equal(describeCheckout(noButton), 'No order button found. Buttons: close | Add to library. Page: “Checkout … This is free.”');
  await setLanguage('tr');
  assert.equal(describeCheckout(noButton), 'Sipariş butonu bulunamadı. Butonlar: close | Add to library. Sayfa: “Checkout … This is free.”');
  assert.equal(describeCheckout({ status: 'not_free', detail: { code: 'notFree', total: 'Total ₺10,00' } }), 'Sipariş toplamı sıfır değil: Total ₺10,00');
  assert.equal(describeCheckout({ status: 'error', detail: { code: 'noTotal', buttons: ['Place Order'], page: 'x' } }), 'Sipariş toplamı okunamadı, bu yüzden sipariş verilmedi. Butonlar: Place Order. Sayfa: “x”');
  assert.equal(describeCheckout({ status: 'timeout', detail: { code: 'noScript' } }), 'Ödeme sayfasında eklentinin betiği hiç çalışmadı');
  assert.equal(describeCheckout({ status: 'error', message: 'Something went wrong' }), 'Something went wrong', 'page text is shown as-is');
  assert.equal(describeCheckout({ status: 'error', detail: { code: 'noConfirmation', buttons: [], page: 'x' } }), 'Sipariş onayı alınamadı. Sayfa: “x”');
  await setLanguage('en');
});
