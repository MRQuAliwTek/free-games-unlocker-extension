// README.md and its translations: same parts in every language, working links
// and pictures, and the button names of the real interface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { LANGUAGES } from '../src/lib/i18n.js';

const root = new URL('../', import.meta.url);
const FILES = { en: 'README.md', pt: 'docs/README.pt-BR.md', zh: 'docs/README.zh-CN.md' };
const codes = readdirSync(new URL('src/i18n/', root)).map((name) => name.replace('.js', ''));
const docs = codes.map((code) => {
  const file = FILES[code] || `docs/README.${code}.md`;
  return { code, file, text: readFileSync(new URL(file, root), 'utf8') };
});
const translation = (text) => text.replace(/\n## Development\n[\s\S]*?(?=\n## )/, '');
const local = (text) => [...text.matchAll(/\]\(([^)]+)\)|src="([^"]+)"/g)].map((m) => m[1] || m[2]).filter((link) => !/^https:/.test(link));

test('there is a readme for every language of the interface, and each links to all others', () => {
  assert.equal(docs.length, LANGUAGES.length);
  assert.equal(readdirSync(new URL('docs/', root)).filter((name) => name.startsWith('README')).length, codes.length - 1);
  for (const { file, text } of docs) {
    const row = text.split('\n').find((line) => line.includes(' · '));
    assert.equal(row.split(' · ').length, codes.length, file);
    const linked = [...row.matchAll(/\]\(([^)]+)\)/g)].map((m) => new URL(m[1], new URL(file, root)).href);
    assert.deepEqual(new Set(linked), new Set(docs.filter((d) => d.file !== file).map((d) => new URL(d.file, root).href)), file);
  }
});

test('all local links and pictures of the documents exist', () => {
  for (const file of [...docs.map((d) => d.file), 'PRIVACY.md', 'docs/PRIVACY.tr.md']) {
    const links = local(readFileSync(new URL(file, root), 'utf8'));
    assert.ok(links.length > 0, file);
    for (const link of links) assert.ok(existsSync(new URL(link.replace(/#.*/, ''), new URL(file, root))), `${file}: ${link}`);
  }
});

test('the translations have the same parts as the English readme', () => {
  const shape = (text) => translation(text).split('\n').map((line) => (line.match(/^(#+ |\d\. |- |\| |<|$)/) || ['text'])[0]).join(',');
  const english = shape(docs.find((d) => d.code === 'en').text);
  // The translations end with a line that points to the English readme.
  for (const { code, file, text } of docs) if (code !== 'en') assert.equal(shape(text), `${english},text,`, file);
});

test('the readmes use the real names of the buttons and settings', async () => {
  for (const { code, file, text } of docs) {
    const t = (await import(`../src/i18n/${code}.js`)).default;
    for (const key of ['consent.agree', 'popup.startAll', 'popup.stopAll', 'popup.run', 'popup.stop', 'popup.pause']) assert.ok(text.includes(`**${t[key]}**`), `${file}: ${key}`);
    for (const key of ['opt.modeTitle', 'opt.runOnStartup', 'opt.interval', 'opt.showTabs', 'opt.autoAccept']) assert.ok(text.includes(`| ${t[key]} |`), `${file}: ${key}`);
    for (const key of ['opt.epicAddons', 'opt.epicMax', 'opt.fabChannel', 'opt.steamMax']) assert.ok(text.includes(`: ${t[key]} |`), `${file}: ${key}`);
  }
});

// Next to a letter, ** only works on the side of a letter or number.
test('bold text closes everywhere', () => {
  const sign = (char) => /[\p{P}\p{S}]/u.test(char);
  const letter = (char) => /[\p{L}\p{N}]/u.test(char);
  for (const { file, text } of docs) {
    for (const line of text.split('\n')) {
      const pieces = line.split('**');
      assert.equal(pieces.length % 2, 1, `${file}: ${line}`);
      for (let i = 1; i < pieces.length; i += 2) {
        assert.ok(!(sign(pieces[i][0]) && letter(pieces[i - 1].slice(-1))), `${file}: ${line}`);
        assert.ok(!(sign(pieces[i].slice(-1)) && letter(pieces[i + 1][0])), `${file}: ${line}`);
      }
    }
  }
});
