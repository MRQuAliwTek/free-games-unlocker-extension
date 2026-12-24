import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHome, claimPage, parseOffers, parseClaim, claimInput, redeemUrl, isPrimeHost } from '../src/lib/prime-parse.js';

const NOW = Date.parse('2026-12-24T09:00:00Z');

// Shapes of luna.amazon.com/graphql on 2026-12-24.
const item = (name, { eligibility = null, orders = null, start = '2026-12-22T18:00:00Z', end = '2027-01-25T18:00:00Z' } = {}) => ({
  id: `amzn1.pg.item.${name}`,
  isFGWP: true,
  assets: {
    title: `Game ${name}`,
    externalClaimLink: `https://gaming.amazon.com/${name}/dp/amzn1.pg.item.${name}?ref_=SM_x`,
    cardMedia: { defaultMedia: { src1x: 'https://m.media-amazon.com/images/I/61S4c5YWsIL._SX256_.jpg', type: 'IMAGE' } },
  },
  offers: [{ id: `amzn1.pg.offer.${name}`, startTime: start, endTime: end, offerSelfConnection: { eligibility, orderInformation: orders } }],
});
const answer = (items, user = { isSignedIn: true, isAmazonPrime: true, isTwitchPrime: false }) => ({ data: { currentUser: user, games: { items } } });
const live = (over) => ({ isClaimed: false, canClaim: true, offerState: 'LIVE', missingRequiredAccountLink: false, ...over });

test('games, where they go and what can be done with them', () => {
  const { signedIn, member, games } = parseOffers(
    answer([
      item('unrailed-epic', { eligibility: live() }),
      item('old-gog', { eligibility: live({ isClaimed: true, canClaim: false }), orders: [{ id: 'o', claimCode: ' ABCD-1234 ', orderState: 'FULFILLED' }] }),
      item('other-aga', { eligibility: live({ canClaim: false, missingRequiredAccountLink: true }) }),
      item('over-epic', { eligibility: live({ offerState: 'EXPIRED' }) }),
    ]),
    { host: 'luna.amazon.de', now: NOW },
  );
  assert.deepEqual([signedIn, member], [true, true]);
  assert.deepEqual(games.map((g) => [g.title, g.store, g.claimed, g.canClaim, g.needsLink, g.code]), [
    ['Game unrailed-epic', 'Epic Games', false, true, false, null],
    ['Game old-gog', 'GOG', true, false, false, 'ABCD-1234'],
    ['Game other-aga', 'Amazon Games', false, false, true, null],
  ]);
  assert.equal(games[0].url, 'https://luna.amazon.de/claims/unrailed-epic/dp/amzn1.pg.item.unrailed-epic');
  assert.equal(games[0].offerId, 'amzn1.pg.offer.unrailed-epic');
});

test('the claims page and the address that Amazon has sent the country to', () => {
  const page = "<html><head>\n    <input type='hidden' name='csrf-key' value='a-token' />\n</head></html>";
  assert.deepEqual(parseHome(page, 'https://luna.amazon.de/claims/home?ref_=x'), { loaded: true, token: 'a-token', host: 'luna.amazon.de', origin: 'https://luna.amazon.de' });
  assert.equal(parseHome(page, 'https://www.amazon.com/ap/signin').loaded, false);
  assert.equal(parseHome('<html></html>', 'https://luna.amazon.com/claims/home').loaded, false);
});

test('without a sign-in or without Prime', () => {
  const guest = parseOffers(answer([item('a-epic'), item('later-epic', { start: '2027-01-01T00:00:00Z' })], { isSignedIn: false, isAmazonPrime: false, isTwitchPrime: false }), { host: 'luna.amazon.com', now: NOW });
  assert.deepEqual([guest.signedIn, guest.member, guest.games.length], [false, false, 1], 'games are listed as soon as their time has come');
  const noPrime = parseOffers(answer([item('a-epic', { eligibility: live({ canClaim: false }) })], { isSignedIn: true, isAmazonPrime: false, isTwitchPrime: false }), { now: NOW });
  assert.deepEqual([noPrime.signedIn, noPrime.member], [true, false]);
  assert.equal(parseOffers({ errors: [{ message: 'no' }] }), null);
  assert.equal(parseOffers(null), null);
});

test('claim pages are on Amazon only', () => {
  assert.equal(claimPage('https://gaming.amazon.com/x-gog/dp/amzn1.pg.item.1?ref_=1', 'evil.example').url, 'https://luna.amazon.com/claims/x-gog/dp/amzn1.pg.item.1');
  assert.equal(claimPage('https://luna.amazon.com/claims/x/dp/1').store, null);
  for (const bad of ['https://example.com/x/dp/1', 'http://gaming.amazon.com/x/dp/1', 'https://gaming.amazon.com/x', '', null]) assert.equal(claimPage(bad), null);
  assert.ok(isPrimeHost('luna.amazon.co.uk'));
  assert.ok(!isPrimeHost('luna.amazon.example'));
});

test('answers to a claim', () => {
  const claim = (placeOrders, more) => parseClaim({ ok: true, status: 200, json: { data: { placeOrders }, ...more } });
  assert.deepEqual(claim({ error: null, orderInformation: [{ orderState: 'IN_PROGRESS', claimCode: null }] }), { kind: 'ok', code: null });
  assert.equal(claim({ error: null, orderInformation: [{ claimCode: 'CODE-1' }] }).code, 'CODE-1');
  assert.equal(claim({ error: { code: 'NOT_SIGNED_IN' } }).kind, 'auth');
  assert.deepEqual(claim({ error: { code: 'OFFER_EXPIRED' } }), { kind: 'failed', message: 'OFFER_EXPIRED' });
  assert.equal(claim({ error: null, orderInformation: [{ orderState: 'FAILED' }] }).kind, 'failed');
  assert.deepEqual(claim(null, { errors: [{ message: 'broken' }] }), { kind: 'failed', message: 'broken' });
  assert.equal(parseClaim({ ok: false, status: 401 }).kind, 'auth');
  assert.equal(parseClaim({ ok: false, status: 429 }).kind, 'retry');
  assert.equal(parseClaim(null).kind, 'retry');
  assert.deepEqual(claimInput('offer-1').input.offerIds, ['offer-1']);
});

test('where a code is redeemed', () => {
  const url = 'https://luna.amazon.com/claims/x-gog/dp/1';
  assert.equal(redeemUrl({ store: 'GOG', code: 'ABCD-1234-EF', url }), 'https://www.gog.com/redeem/ABCD-1234-EF');
  assert.equal(redeemUrl({ store: 'GOG', code: '<script>', url }), url);
  assert.equal(redeemUrl({ store: 'Legacy Games', code: 'ABCD-1234-EF', url }), url);
});
