import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildSearchUrl,
  parseSearchResults,
  isFreeToKeepRow,
  pickFreeSub,
  parseUserData,
  classifyLicenseResult,
  recentActivations,
  parseStorePage,
  appUrl,
  subUrl,
} from '../src/lib/steam-parse.js';

// Live public responses of 2026-12-18 (no account).
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const specials = fixture('steam-search-specials-2026-12-18.json');
const games = fixture('steam-search-games-2026-12-18.json');
const details = fixture('steam-appdetails-2026-12-18.json');

test('search URLs', () => {
  assert.equal(buildSearchUrl({ kind: 'discounted', count: 50 }), '/search/results/?query=&start=0&count=50&maxprice=free&specials=1&ndl=1&infinite=1');
  assert.equal(buildSearchUrl({ kind: 'games', start: 200 }), '/search/results/?query=&start=200&count=100&maxprice=free&category1=998&ndl=1&infinite=1');
  assert.equal(
    buildSearchUrl({ kind: 'games', newest: true }),
    '/search/results/?query=&start=0&count=100&maxprice=free&category1=998&sort_by=Released_DESC&ndl=1&infinite=1',
  );
  assert.equal(appUrl(570), 'https://store.steampowered.com/app/570/');
  assert.equal(subUrl(197846), 'https://store.steampowered.com/sub/197846/');
});

test('parseSearchResults: live "free through a sale" search', () => {
  const { rows, total } = parseSearchResults(specials);
  assert.equal(total, 4);
  assert.deepEqual(
    rows.map((r) => [r.kind, r.appid, r.title, r.discount, r.priceFinal, isFreeToKeepRow(r)]),
    [
      ['app', 24010, 'Train Simulator Classic', 80, 299, false], // on sale, not free
      ['app', 844890, 'World of Warships — Starter Pack: Ishizuchi', 100, 0, true],
      ['app', 222621, 'The Holiday Express', 100, 0, true],
      ['app', 4680240, 'Train Sim World® 7: Metrolink Holiday Train Pack', 100, 0, true],
    ],
  );
  assert.equal(rows[2].url, 'https://store.steampowered.com/app/222621/The_Holiday_Express/');
  for (const r of rows) assert.match(r.image, new RegExp(`^https://shared\\.[a-z]+\\.steamstatic\\.com/store_item_assets/steam/apps/${r.appid}/`));
});

test('parseSearchResults: live free games search and odd rows', () => {
  const { rows, total } = parseSearchResults(games);
  assert.equal(total, 24173);
  assert.deepEqual(
    rows.map((r) => r.appid),
    [730, 2694490, 570, 4262460, 3393110, 236390],
  );
  assert.ok(rows.every((r) => r.kind === 'app' && !isFreeToKeepRow(r)));

  const html = `
    <a href="https://store.steampowered.com/sub/123/?snr=1" data-ds-packageid="123" data-ds-appid="1,2" class="search_result_row" onmouseover="x( {&quot;a&quot;:1} )">
      <span class="title">Pack &amp; Co &#39;24</span>
      <div class="discount_block search_discount_block" data-price-final="0" data-bundlediscount="0" data-discount="100"></div>
    </a>
    <a href="https://store.steampowered.com/bundle/9/" data-ds-bundleid="9" class="search_result_row"><span class="title">Bundle</span>
      <div class="discount_block" data-price-final="0" data-discount="100"></div></a>
    <a href="https://example.com/">not a row</a>`;
  const odd = parseSearchResults({ results_html: html, total_count: '2' });
  assert.equal(odd.total, 2);
  assert.deepEqual(odd.rows[0], { kind: 'sub', appid: 1, subid: 123, bundleid: null, title: "Pack & Co '24", url: 'https://store.steampowered.com/sub/123/', discount: 100, priceFinal: 0, image: null });
  assert.equal(isFreeToKeepRow(odd.rows[0]), true);
  assert.equal(odd.rows[1].kind, 'bundle');
  assert.equal(isFreeToKeepRow(odd.rows[1]), false, 'bundles cannot be added as a free license');
  assert.deepEqual(parseSearchResults(null), { rows: [], total: null });
});

test('pickFreeSub: giveaway package vs free-to-play license', () => {
  assert.deepEqual(pickFreeSub(details['222621'], { promoOnly: true }), {
    subid: 1998885,
    promo: true,
    type: 'dlc',
    name: 'The Holiday Express',
    baseAppId: 24010,
    baseName: 'Train Simulator Classic',
  });
  assert.equal(pickFreeSub(details['844890'], { promoOnly: true }).baseAppId, 552990);
  // Dota 2 / CS2 are free to play: a free license, but no giveaway.
  assert.equal(pickFreeSub(details['570']).subid, 197846);
  assert.equal(pickFreeSub(details['570']).promo, false);
  assert.equal(pickFreeSub(details['730']).subid, 298963, 'the paid Prime upgrade is ignored');
  assert.equal(pickFreeSub(details['570'], { promoOnly: true }), null);
  assert.equal(pickFreeSub(details['999999999']), null);
  assert.equal(pickFreeSub(undefined), null);
});

test('parseUserData', () => {
  const owned = parseUserData({ rgOwnedApps: [570, '730'], rgOwnedPackages: [197846] });
  assert.equal(owned.apps.has(730), true);
  assert.equal(owned.packages.has(197846), true);
  assert.equal(parseUserData({ rgOwnedApps: [] }), null);
  assert.equal(parseUserData(null), null);
});

test('classifyLicenseResult', () => {
  assert.equal(classifyLicenseResult({ ok: true, status: 200, json: [] }).kind, 'ok');
  assert.equal(classifyLicenseResult({ ok: true, status: 200, json: null, text: '' }).kind, 'ok');
  assert.equal(classifyLicenseResult({ ok: false, status: 500, json: { purchaseresultdetail: 9 } }).kind, 'owned');
  assert.equal(classifyLicenseResult({ ok: true, status: 200, json: { purchaseresultdetail: 9 } }).kind, 'owned');
  assert.equal(classifyLicenseResult({ ok: false, status: 500, json: { purchaseresultdetail: 24 } }).kind, 'requires_base');
  assert.equal(classifyLicenseResult({ ok: false, status: 500, json: { purchaseresultdetail: 13 } }).kind, 'unavailable');
  assert.equal(classifyLicenseResult({ ok: false, status: 500, json: { purchaseresultdetail: 53 } }).kind, 'rate');
  assert.equal(classifyLicenseResult({ ok: false, status: 500, json: { error: 'You got rate limited, try again in an hour.' } }).kind, 'rate');
  assert.equal(classifyLicenseResult({ ok: false, status: 401, json: null }).kind, 'auth');
  assert.equal(classifyLicenseResult({ ok: false, status: 503, json: null }).kind, 'retry');
  assert.equal(classifyLicenseResult({ ok: false, status: 0, error: 'Failed to fetch' }).kind, 'retry');
  assert.deepEqual(classifyLicenseResult({ ok: false, status: 500, json: { purchaseresultdetail: 2 } }), { kind: 'failed', detail: 2, code: 'code' });
  assert.equal(classifyLicenseResult({ ok: false, status: 500, json: { purchaseresultdetail: 24 } }).code, 'needsBase');
  assert.equal(classifyLicenseResult(null).kind, 'retry');
});

test('recentActivations keeps the rolling window', () => {
  const now = 10_000_000;
  const win = 90 * 60e3;
  assert.deepEqual(recentActivations([now - win - 1, now - win + 1, now - 5, now + 50, 'x'], now, win), [now - win + 1, now - 5]);
  assert.deepEqual(recentActivations(undefined, now, win), []);
});

test('who is signed in, from any page of the store', () => {
  const page = (id, more = '') => `<html><script>\n\t\tvar g_AccountID = ${id};\n\t\tvar g_sessionID = "abc123";</script>${more}</html>`;
  const menu = '<span class="pulldown global_action_link persona_name_text_content" id="account_pulldown" onclick="ShowMenu( this, \'account_dropdown\' );">\n\t\tRock &amp; Roll\t</span>';
  assert.deepEqual(parseStorePage(page(42, menu)), { loaded: true, loggedIn: true, accountName: 'Rock & Roll', sessionId: 'abc123' });
  assert.deepEqual(parseStorePage(page(0)), { loaded: true, loggedIn: false, accountName: null, sessionId: 'abc123' });
  assert.equal(parseStorePage('<html>Access Denied</html>').loaded, false);
});
