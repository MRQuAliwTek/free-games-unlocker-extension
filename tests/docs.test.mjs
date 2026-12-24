// README.md and its translations: same parts in every language, working links
// and pictures, and the button names of the real interface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import en from '../src/i18n/en.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
// The interface speaks more languages than there are readmes.
const CODES = { 'pt-BR': 'pt', 'zh-CN': 'zh' };
const translated = readdirSync(new URL('docs/', root)).flatMap((name) => {
  const [, language] = name.match(/^README\.(.+)\.md$/) || [];
  return language ? [{ code: CODES[language] || language, file: `docs/${name}` }] : [];
});
const docs = [{ code: 'en', file: 'README.md' }, ...translated].map((d) => ({ ...d, text: read(d.file) }));
const textsOf = (code) => (code === 'en' ? en : JSON.parse(read(`src/i18n/${code}.json`)));
const translation = (text) => text.replace(/\n## Development\n[\s\S]*?(?=\n## )/, '');
const local = (text) => [...text.matchAll(/\]\(([^)]+)\)|src="([^"]+)"/g)].map((m) => m[1] || m[2]).filter((link) => !/^https:/.test(link));

test('each readme links to all others', () => {
  assert.ok(docs.length >= 12);
  for (const { file, text } of docs) {
    const row = text.split('\n').find((line) => line.includes(' · '));
    assert.equal(row.split(' · ').length, docs.length, file);
    const linked = [...row.matchAll(/\]\(([^)]+)\)/g)].map((m) => new URL(m[1], new URL(file, root)).href);
    assert.deepEqual(new Set(linked), new Set(docs.filter((d) => d.file !== file).map((d) => new URL(d.file, root).href)), file);
  }
});

test('all local links and pictures of the documents exist', () => {
  for (const file of [...docs.map((d) => d.file), 'PRIVACY.md', 'docs/PRIVACY.tr.md']) {
    const links = local(read(file));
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

test('the readmes use the real names of the buttons and settings', () => {
  for (const { code, file, text } of docs) {
    const t = textsOf(code);
    for (const key of ['consent.agree', 'popup.startAll', 'popup.stopAll', 'popup.run', 'popup.stop', 'popup.pause', 'popup.redeem', 'popup.codeDone']) assert.ok(text.includes(`**${t[key]}**`), `${file}: ${key}`);
    for (const key of ['opt.modeTitle', 'opt.runOnStartup', 'opt.interval', 'opt.tabs', 'opt.showTabs', 'opt.autoAccept']) assert.ok(text.includes(`| ${t[key]} |`), `${file}: ${key}`);
    for (const key of ['opt.epicAddons', 'opt.epicMax', 'opt.fabChannel', 'opt.steamMax', 'opt.gogGiveaways', 'opt.itchOthers']) assert.ok(text.includes(`: ${t[key]} |`), `${file}: ${key}`);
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
