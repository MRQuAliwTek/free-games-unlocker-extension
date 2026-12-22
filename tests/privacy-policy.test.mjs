// store/privacy-policy.html has to match what the extension does. These tests
// catch the parts that change most easily: permissions, addresses, button
// names and the log size. What the extension reads, saves or sends has to be
// compared by hand when the code changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOG_LIMIT, PICTURE_DOMAINS } from '../src/lib/constants.js';
import en from '../src/i18n/en.js';
import tr from '../src/i18n/tr.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const html = read('store/privacy-policy.html');
const manifest = JSON.parse(read('manifest.json'));

const part = (id) => {
  const match = html.match(new RegExp(`<article id="${id}"[\\s\\S]*?</article>`));
  assert.ok(match, `the page has a part "${id}"`);
  return match[0];
};
const parts = { english: part('english'), turkce: part('turkce') };

test('the policy names every permission, address and picture server, and no other', () => {
  const hosts = manifest.host_permissions.map((p) => new URL(p.replace('/*', '/')).host);
  const wanted = [...manifest.permissions, ...hosts, ...Object.values(PICTURE_DOMAINS)].sort();
  for (const [id, text] of Object.entries(parts)) {
    const named = [...text.matchAll(/<code>([^<]+)<\/code>/g)].map((m) => m[1]).sort();
    assert.deepEqual(named, wanted, id);
  }
});

test('the policy uses the real button names and log size', () => {
  assert.ok(parts.english.includes(`“${en['opt.export']}”`));
  assert.ok(parts.turkce.includes(`“${tr['opt.export']}”`));
  assert.match(parts.english, new RegExp(`the last ${LOG_LIMIT} entries`));
  assert.match(parts.turkce, new RegExp(`son ${LOG_LIMIT} kaydı`));
});

test('both languages have the same structure and date', () => {
  const shape = (text) => [...text.matchAll(/<(h1|h2|li|tr|p|a|time)\b[^>]*?(?:(?:href|datetime)="([^"]+)")?>/g)].map((m) => `${m[1]} ${m[2] || ''}`.trim());
  assert.deepEqual(shape(parts.turkce), shape(parts.english));
});

test('the page loads nothing from elsewhere and is ready to publish', () => {
  assert.doesNotMatch(html, /<script|<link|<iframe|@import|url\(/i);
  for (const [, src] of html.matchAll(/\ssrc="([^"]+)"/g)) assert.match(src, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
  assert.doesNotMatch(html, /__[A-Z]+__|TODO|example\.com|[\w.+-]+@[\w-]+\.\w+/);
});

// Chrome asks for the Limited Use sentence; Edge wants no other browser named.
test('the only browser name is the one in the Limited Use sentence', () => {
  for (const [id, text] of Object.entries(parts)) {
    const names = text.match(/chrom\w*|firefox|safari|brave|\bedge\b|\bopera\b/gi) || [];
    assert.deepEqual(names, ['Chrome'], id);
    assert.match(text, /Limited Use/, id);
  }
});

// PRIVACY.md and docs/PRIVACY.tr.md are the same text for the repository.
test('the policy in the repository says the same as the page', () => {
  const words = (text) => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const links = (text) => [...text.matchAll(/https:\/\/[^\s")]+/g)].map((m) => m[0]);
  for (const [id, file] of Object.entries({ english: 'PRIVACY.md', turkce: 'docs/PRIVACY.tr.md' })) {
    const md = read(file);
    assert.deepEqual(links(md), links(parts[id]), file);
    const page = parts[id].replace(/<h1>.*<\/h1>/, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&');
    const text = md.replace(/^# .*\n+.*\n/, '').replace(/\]\([^)]+\)/g, ']');
    assert.equal(words(text), words(page), file);
  }
});

test('the settings page names the same picture server', async () => {
  for (const code of ['tr', 'en', 'de', 'fr', 'es', 'it', 'pt', 'ru', 'pl', 'ja', 'ko', 'zh']) {
    const texts = (await import(`../src/i18n/${code}.js`)).default;
    for (const domain of Object.values(PICTURE_DOMAINS)) assert.ok(texts['opt.privacy'].includes(domain), `${code}: ${domain}`);
  }
});
