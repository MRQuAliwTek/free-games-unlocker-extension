// The pictures for the store pages (store/, not packed): sizes and formats the
// stores ask for, and the same set in every UI language.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LANGUAGE_CODES } from '../src/lib/i18n.js';
import { CAPTIONS } from '../tools/screenshot-captions.mjs';

const store = new URL('../store/', import.meta.url);
// There are pictures for some of the languages; the stores show the English
// ones to everybody else.
const folders = Object.keys(CAPTIONS).map((code) => ({ pt: 'pt_BR', zh: 'zh_CN' })[code] || code);

// Color type 2 is RGB, 6 is RGB with transparency.
function pngInfo(path) {
  const png = readFileSync(new URL(path, store));
  assert.equal(png.toString('latin1', 1, 4), 'PNG', path);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), depth: png[24], colorType: png[25] };
}

test('store icons have the sizes the stores ask for', () => {
  assert.deepEqual(pngInfo('icon-chrome-128.png'), { width: 128, height: 128, depth: 8, colorType: 6 });
  assert.deepEqual(pngInfo('icon-edge-300.png'), { width: 300, height: 300, depth: 8, colorType: 6 });
});

test('promotional pictures have the sizes the stores ask for', () => {
  assert.deepEqual(pngInfo('promo-small-440x280.png'), { width: 440, height: 280, depth: 8, colorType: 2 });
  assert.deepEqual(pngInfo('promo-large-1400x560.png'), { width: 1400, height: 560, depth: 8, colorType: 2 });
});

test('every language with pictures has the same ones, 1280x800 and without transparency', () => {
  assert.deepEqual(readdirSync(new URL('screenshots/', store)).sort(), [...folders].sort());
  const expected = readdirSync(new URL('screenshots/en/', store)).sort();
  // Chrome takes 1 to 5 screenshots, Edge up to 6.
  assert.ok(expected.length >= 1 && expected.length <= 5);
  for (const folder of folders) {
    assert.deepEqual(readdirSync(new URL(`screenshots/${folder}/`, store)).sort(), expected, folder);
    for (const file of expected) {
      const path = `screenshots/${folder}/${file}`;
      assert.deepEqual(pngInfo(path), { width: 1280, height: 800, depth: 8, colorType: 2 }, path);
    }
  }
});

test('every screenshot has a translated headline and sentence', () => {
  assert.deepEqual(Object.keys(CAPTIONS).filter((code) => !LANGUAGE_CODES.includes(code)), []);
  const count = readdirSync(new URL('screenshots/en/', store)).length;
  for (const [lang, captions] of Object.entries(CAPTIONS)) {
    assert.equal(captions.length, count, lang);
    captions.forEach((pair, i) => {
      assert.equal(pair.length, 2, `${lang} ${i + 1}`);
      for (const [j, text] of pair.entries()) {
        assert.ok(text.trim(), `${lang} ${i + 1}`);
        if (lang !== 'en') assert.notEqual(text, CAPTIONS.en[i][j], `${lang} ${i + 1} was copied untranslated`);
        // Edge: no mention of another browser.
        assert.doesNotMatch(text, /chrom|firefox|safari|brave|\bedge\b|\bopera\b/i, lang);
      }
    });
  }
});
