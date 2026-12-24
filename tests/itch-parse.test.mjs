import test from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, parseSales, parseHeader, parseGame, parseDownload } from '../src/lib/itch-parse.js';

const NOW = Date.parse('2026-12-24T09:00:00Z');
const ENDS = 'Tue, 05 Jan 2027 18:00:00 GMT';

// An item of https://itch.io/games/on-sale.xml on 2026-12-24.
const item = ({ link = 'https://someone.itch.io/silent-night', title = 'Silent Night', price = '$0.00', off = 100, ends = ENDS, image = 'https://img.itch.zone/aW1nLzE=/315x250%23c/uetaYp.png' } = {}) =>
  `<item><guid>${link}</guid><title>${title} [${off}% Off] [${price}] [Adventure] [Windows]</title><plainTitle>${title}</plainTitle><imageurl>${image}</imageurl><price>${price}</price><currency>USD</currency><discountpercent>${off}</discountpercent><fullPrice>$1.00</fullPrice><saleends>${ends}</saleends><link>${link}</link><description><![CDATA[A short game.
<img alt="${title}" src="${image}"/>]]></description><pubDate>Sat, 03 Jan 2026 20:09:23 GMT</pubDate><platforms><windows>yes</windows></platforms></item>`;
const feed = (...items) => `<?xml version="1.0" encoding="UTF-8" ?><rss version="2.0"><channel><title>Top games on sale - itch.io</title><link>https://itch.io/games/on-sale</link>${items.join('')}</channel></rss>`;
const free = (...items) => parseSales(feed(...items.map(item)), NOW).free;

test('a list of sales: what a 100% discount makes free', () => {
  assert.deepEqual(parseSales(feed(item(), item({ off: 50, price: '$1.50' })), NOW), {
    count: 2,
    free: [{ key: 'someone.itch.io/silent-night', title: 'Silent Night', url: 'https://someone.itch.io/silent-night', image: 'https://img.itch.zone/aW1nLzE=/315x250%23c/uetaYp.png', endDate: Date.parse(ENDS) }],
  });
});

test('what still costs something, is always free or over is left out', () => {
  assert.deepEqual(free({ price: '$0.50' }), [], 'a price, whatever the discount says');
  assert.deepEqual(free({ off: 50 }), [], 'always free: the discount is on extras');
  assert.deepEqual(free({ price: '' }), [], 'no price');
  assert.deepEqual(free({ ends: 'Wed, 23 Dec 2026 18:00:00 GMT' }), [], 'over');
  assert.equal(free({ ends: '' })[0].endDate, null, 'the end can be missing');
  assert.equal(free({ price: '0,00 €' }).length, 1, 'in any currency');
});

test('titles, pictures and addresses', () => {
  assert.equal(free({ title: 'Cats &amp; Dogs &#39;26 &quot;&#x2665;&quot; &unknown;' })[0].title, 'Cats & Dogs \'26 "♥" &unknown;');
  assert.equal(free({ image: 'https://example.com/a.png' })[0].image, null);
  assert.deepEqual(free({ link: 'https://example.com/silent-night' }, { link: 'https://itch.io/silent-night' }, { title: '' }), []);
  assert.equal(keyOf('https://someone.itch.io/some_game/'), 'someone.itch.io/some_game');
  for (const other of ['http://someone.itch.io/game', 'https://someone.itch.io/', 'https://someone.itch.io/game/devlog', 'https://a.someone.itch.io.example.com/game', 'no address', null]) assert.equal(keyOf(other), null, String(other));
});

test('the end of a list and answers that are no list', () => {
  assert.deepEqual(parseSales(feed(), NOW), { count: 0, free: [] });
  for (const other of ['<html>Just a moment...</html>', '', null, undefined]) assert.equal(parseSales(other, NOW), null);
});

// The header is on itch.io's own pages and on the download pages.
const header = (inside) => `<div id="user_panel_1" class="user_panel_widget base_widget">${inside}</div></div><div data-target="site_promotion" class="header_dropdown"><a href="/login">not about the account</a></div>`;
const signIn = '<a data-register_action="header" class="panel_button" href="https://itch.io/login" data-label="log_in">Log in</a>';
const account = '<a class="user_link" href="https://player.itch.io"><span class="user_name">Rock &amp; Roll</span></a><a href="/login/other">Another account</a>';

test('who is signed in', () => {
  assert.deepEqual(parseHeader(header(account)), { loaded: true, loggedIn: true, accountName: 'Rock & Roll' });
  assert.deepEqual(parseHeader(header(signIn)), { loaded: true, loggedIn: false, accountName: null });
  assert.deepEqual(parseHeader('<html>Just a moment...</html>'), { loaded: false, loggedIn: false, accountName: null });
});

test('the pages of a game', () => {
  const token = '<meta name="csrf_token" value="a-token" />';
  assert.deepEqual(parseGame(`<head>${token}</head><p>You own this</p>`), { owned: false, token: 'a-token' });
  assert.deepEqual(parseGame(`<head>${token}</head><h2 class="ownership_reason">You own this</h2>`), { owned: true, token: 'a-token' });

  const page = '<div class="game_download_page page_widget base_widget">';
  const form = '<form method="post" action="https://someone.itch.io/game/claim-key?a=1&amp;sig=abc"><input type="hidden" name="csrf_token" value="another-token"/><button class="button">Claim</button></form>';
  assert.deepEqual(parseDownload(`${header(account)}${page}<div class="claim_to_download_box warning_box">${form}</div><form><input name="else" value="1"></form></div>`), {
    loaded: true,
    signedOut: false,
    claim: { action: 'https://someone.itch.io/game/claim-key?a=1&sig=abc', fields: { csrf_token: 'another-token' } },
  });
  assert.deepEqual(parseDownload(`${header(signIn)}${page}${form}</div>`), { loaded: true, signedOut: true, claim: null }, 'only the form that adds it to the library');
  assert.equal(parseDownload('<html>not found</html>').loaded, false);
});
