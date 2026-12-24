// Cover pictures in the popup: they may only come from the stores' own
// picture servers, and the browser enforces the same list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pictureUrl } from '../src/lib/util.js';
import { PICTURE_DOMAINS, PLATFORMS } from '../src/lib/constants.js';

test('only https pictures on the store’s own domain are used', () => {
  assert.equal(pictureUrl('https://media.fab.com/a.jpg', 'fab.com'), 'https://media.fab.com/a.jpg');
  assert.equal(pictureUrl('https://fab.com/a.jpg', 'fab.com'), 'https://fab.com/a.jpg');
  for (const url of ['http://media.fab.com/a.jpg', 'https://media.fab.com.example.org/a.jpg', 'https://notfab.com/a.jpg', 'https://example.org/?fab.com', 'data:image/png;base64,AA==', 'javascript:alert(1)', '/a.jpg', '', null, undefined]) {
    assert.equal(pictureUrl(url, 'fab.com'), null, String(url));
  }
});

test('the content security policy allows pictures from exactly those domains', () => {
  const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const policy = Object.fromEntries(manifest.content_security_policy.extension_pages.split(';').map((part) => part.trim().split(/\s+/)).map(([name, ...sources]) => [name, sources]));
  assert.deepEqual(Object.keys(PICTURE_DOMAINS).sort(), [...PLATFORMS].sort());
  // Humble Bundle rents its picture server; the other hosts there are not its own.
  const source = (platform, domain) => `https://${platform === 'humble' ? '' : '*.'}${domain}`;
  assert.deepEqual(policy['img-src'].sort(), ["'self'", 'data:', ...Object.entries(PICTURE_DOMAINS).map((x) => source(...x))].sort());
  assert.deepEqual(policy['script-src'], ["'self'"]);
  assert.deepEqual(policy['object-src'], ["'none'"]);
});
