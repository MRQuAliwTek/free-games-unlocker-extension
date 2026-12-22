import test from 'node:test';
import assert from 'node:assert/strict';
import { DICTIONARIES, LANGUAGES, resolveLanguage, setLanguage, t, localeTag } from '../src/lib/i18n.js';
import { describeCheckout } from '../src/lib/messages.js';

const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every language has exactly the English keys, with the same placeholders', () => {
  const ref = DICTIONARIES.en;
  const refKeys = Object.keys(ref).sort();
  assert.ok(refKeys.length > 200);
  for (const { code } of LANGUAGES) {
    const dict = DICTIONARIES[code];
    assert.ok(dict, `missing dictionary ${code}`);
    const keys = Object.keys(dict).sort();
    assert.deepEqual(keys.filter((k) => !ref[k]), [], `${code}: unknown keys`);
    assert.deepEqual(refKeys.filter((k) => !(k in dict)), [], `${code}: missing keys`);
    for (const k of refKeys) {
      assert.equal(typeof dict[k], 'string', `${code}.${k}`);
      assert.ok(dict[k].trim().length > 0, `${code}.${k} is empty`);
      assert.deepEqual(placeholders(dict[k]), placeholders(ref[k]), `${code}.${k}: placeholders differ`);
    }
  }
});

test('the language list covers many languages and the browser language picks one', () => {
  assert.ok(LANGUAGES.length >= 12);
  assert.equal(resolveLanguage('auto', 'tr-TR'), 'tr');
  assert.equal(resolveLanguage('auto', 'pt-BR'), 'pt');
  assert.equal(resolveLanguage('auto', 'zh_CN'), 'zh');
  assert.equal(resolveLanguage('auto', 'xx-YY'), 'en');
  assert.equal(resolveLanguage('de', 'tr'), 'de', 'an explicit choice wins over the browser');
  assert.equal(resolveLanguage('klingon', 'fr'), 'fr');
  assert.equal(resolveLanguage(undefined, undefined), 'en');
});

test('t() fills placeholders and falls back to English, then to the key', () => {
  setLanguage('tr');
  assert.equal(t('log.added', { title: 'Frostscape' }), 'Kütüphaneye eklendi: Frostscape');
  assert.equal(localeTag(), 'tr-TR');
  assert.equal(t('no.such.key'), 'no.such.key');
  setLanguage('de');
  assert.equal(t('popup.startAll'), 'Alle starten');
  assert.equal(t('log.partAdded', { name: 'Fab' }), 'Fab: {count} hinzugefügt', 'unknown params stay visible');
  setLanguage('nope');
  assert.equal(t('popup.stopAll'), 'Stop all');
});

test('checkout results arrive as codes and are worded in the current language', () => {
  setLanguage('en');
  const noButton = { status: 'no_button', detail: { code: 'noButton', buttons: ['close', 'Add to library'], page: 'Checkout … This is free.' } };
  assert.equal(describeCheckout(noButton), 'No order button found. Buttons: close | Add to library. Page: “Checkout … This is free.”');
  setLanguage('tr');
  assert.equal(describeCheckout(noButton), 'Sipariş butonu bulunamadı. Butonlar: close | Add to library. Sayfa: “Checkout … This is free.”');
  assert.equal(describeCheckout({ status: 'not_free', detail: { code: 'notFree', total: 'Total ₺10,00' } }), 'Sipariş toplamı sıfır değil: Total ₺10,00');
  assert.equal(describeCheckout({ status: 'error', detail: { code: 'noTotal', buttons: ['Place Order'], page: 'x' } }), 'Sipariş toplamı okunamadı, bu yüzden sipariş verilmedi. Butonlar: Place Order. Sayfa: “x”');
  assert.equal(describeCheckout({ status: 'timeout', detail: { code: 'noScript' } }), 'Ödeme sayfasında eklentinin betiği hiç çalışmadı');
  assert.equal(describeCheckout({ status: 'error', message: 'Something went wrong' }), 'Something went wrong', 'page text is shown as-is');
  assert.equal(describeCheckout({ status: 'error', detail: { code: 'noConfirmation', buttons: [], page: 'x' } }), 'Sipariş onayı alınamadı. Sayfa: “x”');
  setLanguage('en');
});
