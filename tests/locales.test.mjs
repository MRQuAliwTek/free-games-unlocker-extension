// The texts the browser and the stores show: name and short description
// (_locales) and the long store description (store/description). The texts of
// the UI itself are covered by i18n.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LANGUAGES } from '../src/lib/i18n.js';

const root = new URL('../', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

// Chrome and the stores know no plain "pt" or "zh"; those need a region.
const folderOf = ({ code, locale }) => (['pt', 'zh'].includes(code) ? locale.replace('-', '_') : code);
const folders = LANGUAGES.map(folderOf);
const messagesOf = (folder) => readJson(`_locales/${folder}/messages.json`);

test('every UI language has its own store name and description', () => {
  const manifest = readJson('manifest.json');
  assert.equal(manifest.default_locale, 'en');
  assert.equal(manifest.name, '__MSG_extensionName__');
  assert.equal(manifest.description, '__MSG_extensionDescription__');
  assert.deepEqual(readdirSync(new URL('_locales/', root)).sort(), [...folders].sort());
  for (const key of ['extensionName', 'extensionDescription']) {
    const texts = folders.map((f) => messagesOf(f)[key].message);
    assert.equal(new Set(texts).size, folders.length, `${key}: a language still has another one's text`);
  }
});

test('store texts keep the brand, name the three stores and fit the limits', () => {
  for (const folder of folders) {
    const messages = messagesOf(folder);
    assert.deepEqual(Object.keys(messages).sort(), ['extensionDescription', 'extensionName'], folder);
    const name = messages.extensionName.message;
    const description = messages.extensionDescription.message;
    assert.match(name, /^Free Games Unlocker( – \S.*)?$/, folder);
    assert.ok(name.length <= 75, `${folder}: name has ${name.length} characters`);
    assert.ok(description.length <= 132, `${folder}: description has ${description.length} characters`);
    for (const store of ['Epic Games Store', 'Fab', 'Steam']) assert.ok(description.includes(store), `${folder}: ${store}`);
  }
});

// "free" is the word a store text repeats most easily.
const FREE = {
  en: /free/gi, tr: /ücretsiz/gi, de: /gratis|kostenlos/gi, fr: /gratuit/gi, es: /gratis|gratuit/gi, it: /gratis|gratuit/gi,
  pt_BR: /grátis|gratuit|de graça/gi, ru: /бесплатн/gi, pl: /darmow|za darmo/gi, ja: /無料/g, ko: /무료/g, zh_CN: /免费/g,
};

test('the long store description exists in every language and follows the store rules', () => {
  const dir = new URL('store/description/', root);
  assert.deepEqual(readdirSync(dir).sort(), folders.map((f) => `${f}.txt`).sort());
  const read = (folder) => readFileSync(new URL(`${folder}.txt`, dir), 'utf8').trimEnd();
  // Same sections and bullets everywhere: no language promises more or less.
  const layout = (text) => text.split('\n').map((line) => (line === '' ? ' ' : line.startsWith('• ') ? '•' : 'T')).join('');
  const expected = layout(read('en'));
  assert.equal(new Set(folders.map(read)).size, folders.length, 'a text was copied untranslated');
  for (const folder of folders) {
    const text = read(folder);
    assert.equal(layout(text), expected, `${folder}: sections or bullets differ from English`);
    // Edge: 250 to 10,000 characters and no mention of another browser.
    assert.ok(text.length >= 250 && text.length <= 10000, `${folder}: ${text.length} characters`);
    assert.doesNotMatch(text, /chrom|firefox|safari|brave|\bedge\b|\bopera\b/i, folder);
    // Chrome: a keyword repeated more than 5 times counts as keyword spam.
    for (const name of ['Free Games', 'Epic Games', 'Fab', 'Steam']) {
      const count = text.split(name).length - 1;
      assert.ok(count >= 1 && count <= 5, `${folder}: "${name}" ${count} times`);
    }
    const free = (text.match(FREE[folder]) || []).length;
    assert.ok(free >= 1 && free <= 5, `${folder}: "free" ${free} times`);
  }
});
