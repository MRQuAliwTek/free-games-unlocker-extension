import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildSearchUrl,
  parseCount,
  buildStatesUrl,
  parseStates,
  licenseMode,
  tierIsFreeNow,
  pickLicense,
  chooseOffer,
  parseSearch,
  parseBlade,
  classifyAddResult,
  retryAfterMs,
  fabCheckoutUrl,
  fabSalesChannel,
  namespaceFromConfig,
} from '../src/lib/fab-parse.js';

// The live "limited-time free" blade of 2026-12-18 (trimmed).
const liveBlade = JSON.parse(readFileSync(new URL('./fixtures/fab-blade-2026-12-18.json', import.meta.url), 'utf8'));

// Shapes mirror what /i/listings/search returned on 2026-12-17.
const FREE_TIER = '45da1a2f292a46c78dab0c98c5181e9a_USD_0_1701881379100';
const PAID_TIER = '45da1a2f292a46c78dab0c98c5181e9a_USD_8499_1701881415796';
const search = {
  cursors: { next: 'bz0wJnA9MjAyNi0xMi0xNw==', previous: null },
  next: 'https://www.fab.com/i/listings/search?cursor=bz0wJnA9MjAyNi0xMi0xNw%3D%3D&is_free=1&sort_by=-createdAt',
  results: [
    {
      uid: 'both-free',
      title: 'Both licenses free',
      licenses: [
        { name: 'Personal', priceTier: FREE_TIER, uid: 'l1' },
        { name: 'Professional', priceTier: FREE_TIER, uid: 'l2' },
      ],
      startingPrice: { offerId: 'start-1', priceTierId: FREE_TIER, price: 0 },
    },
    {
      uid: 'personal-only',
      title: 'Personal free, Professional paid',
      licenses: [
        { name: 'Personal', priceTier: FREE_TIER, uid: 'l1' },
        { name: 'Professional', priceTier: PAID_TIER, uid: 'l2' },
      ],
      startingPrice: { offerId: 'start-2', priceTierId: FREE_TIER, price: 0 },
    },
    {
      uid: 'cc-by',
      title: 'CC-BY asset',
      licenses: [{ name: 'CC-BY', priceTier: FREE_TIER, uid: 'l3' }],
      startingPrice: { offerId: 'start-3', priceTierId: FREE_TIER, price: 0 },
    },
    { uid: 'no-start', title: 'No starting price', licenses: [], startingPrice: null },
    { title: 'missing uid' },
  ],
};

test('search URL and states URL', () => {
  assert.equal(buildSearchUrl(), '/i/listings/search?is_free=1&sort_by=-createdAt');
  assert.equal(buildSearchUrl({ channel: 'unreal-engine', cursor: 'a=b' }), '/i/listings/search?is_free=1&sort_by=-createdAt&channels=unreal-engine&cursor=a%3Db');
  assert.equal(buildSearchUrl({ types: ['audio', 'decal'], cursor: 'c' }), '/i/listings/search?is_free=1&sort_by=-createdAt&listing_types=audio&listing_types=decal&cursor=c');
  assert.equal(buildStatesUrl(['a', 'b']), '/i/users/me/listings-states?listing_ids=a&listing_ids=b');
});

test('how many free listings there are', () => {
  assert.equal(buildSearchUrl({ cursor: 'c', count: true }), '/i/listings/search?is_free=1&sort_by=-createdAt&cursor=c&aggregate_on=category_per_listing_type&count=0');
  assert.equal(parseCount({ results: [], aggregations: { totalListings: { value: 49022 } } }), 49022);
  for (const other of [null, {}, { aggregations: {} }]) assert.equal(parseCount(other), null);
});

test('a free bundle is ordered, as its page does it', () => {
  const [bundle] = parseSearch({ results: [{ ...search.results[0], listingType: 'bundle' }] }, true).items;
  assert.deepEqual(bundle, { uid: 'both-free', title: 'Both licenses free', offerId: 'start-1', mode: 'checkout', needsDetail: false, bundle: true });
});

test('parseSearch: offer ids and when the listing detail is needed', () => {
  const { items, next } = parseSearch(search, true);
  assert.equal(next, 'bz0wJnA9MjAyNi0xMi0xNw==');
  assert.equal(items.length, 4);
  const byUid = Object.fromEntries(items.map((i) => [i.uid, i]));
  assert.deepEqual(byUid['both-free'], { uid: 'both-free', title: 'Both licenses free', offerId: 'start-1', mode: 'library', needsDetail: true });
  assert.equal(byUid['personal-only'].needsDetail, false);
  assert.equal(byUid['personal-only'].offerId, 'start-2');
  assert.equal(byUid['personal-only'].mode, 'library');
  assert.equal(byUid['no-start'].mode, null);
  assert.equal(byUid['cc-by'].needsDetail, false);
  assert.equal(byUid['no-start'].needsDetail, true);

  const cheap = parseSearch(search, false).items;
  assert.equal(cheap.find((i) => i.uid === 'both-free').needsDetail, false);
});

test('tier prices: id strings and objects with time-limited discounts', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  assert.equal(tierIsFreeNow(FREE_TIER), true);
  assert.equal(tierIsFreeNow(PAID_TIER), false);
  assert.equal(tierIsFreeNow({ price: 0 }), true);
  const limited = { price: 2050.1, discountedPrice: 0, discountStartDate: '2026-12-15T15:00:00Z', discountEndDate: '2026-12-29T14:59:00Z' };
  assert.equal(tierIsFreeNow(limited, now), true);
  assert.equal(tierIsFreeNow(limited, Date.parse('2026-12-30T00:00:00Z')), false);
  assert.equal(tierIsFreeNow({ price: 10, discountedPrice: null }, now), false);
  assert.equal(tierIsFreeNow(null), false);
});

test('licenseMode: price 0 goes to the library, a 100% discount needs the checkout', () => {
  const now = Date.parse('2026-12-18T09:00:00Z');
  const limited = { price: 2054.97, discountedPrice: 0, discountStartDate: '2026-12-15T15:00:00Z', discountEndDate: '2026-12-29T14:59:00Z' };
  assert.equal(licenseMode(FREE_TIER, now), 'library');
  assert.equal(licenseMode({ price: 0 }, now), 'library');
  assert.equal(licenseMode(limited, now), 'checkout');
  assert.equal(licenseMode(limited, Date.parse('2026-12-15T14:00:00Z')), null); // not started yet
  assert.equal(licenseMode(limited, Date.parse('2026-12-29T15:00:00Z')), null); // over
  assert.equal(licenseMode({ ...limited, discountedPrice: 5 }, now), null); // a sale, not free
  assert.equal(licenseMode(PAID_TIER, now), null);
  assert.equal(licenseMode(undefined, now), null);
});

test('pickLicense: preference first, then add-to-library over checkout', () => {
  const now = Date.parse('2026-12-18T09:00:00Z');
  const discounted = { price: 99, discountedPrice: 0, discountStartDate: '2026-12-15T15:00:00Z', discountEndDate: '2026-12-29T14:59:00Z' };
  const mixed = [
    { slug: 'personal', offerId: 'p', priceTier: { price: 0 } },
    { slug: 'professional', offerId: 'pro', priceTier: discounted },
  ];
  assert.deepEqual(pickLicense(mixed, true, now), { offerId: 'pro', mode: 'checkout', slug: 'professional' });
  assert.deepEqual(pickLicense(mixed, false, now), { offerId: 'p', mode: 'library', slug: 'personal' });
  const sameRank = [
    { name: 'Custom A', offerId: 'a', priceTier: discounted },
    { name: 'Custom B', offerId: 'b', priceTier: { price: 0 } },
  ];
  assert.equal(pickLicense(sameRank, true, now).offerId, 'b');
  assert.equal(pickLicense([{ slug: 'personal', priceTier: { price: 0 } }], true, now), null); // no offer id
  assert.equal(pickLicense([], true, now), null);
});

test('chooseOffer honours the license preference', () => {
  const licenses = [
    { slug: 'personal', offerId: 'p', priceTier: { price: 0 } },
    { slug: 'professional', offerId: 'pro', priceTier: { price: 0 } },
  ];
  assert.equal(chooseOffer(licenses, true), 'pro');
  assert.equal(chooseOffer(licenses, false), 'p');
  assert.equal(chooseOffer([{ slug: 'professional', offerId: 'pro', priceTier: { price: 4357.05 } }, { slug: 'personal', offerId: 'p', priceTier: { price: 0 } }], true), 'p');
  assert.equal(chooseOffer([{ slug: 'personal', offerId: 'p', priceTier: { price: 9 } }], true), null);
  assert.equal(chooseOffer(undefined, true), null);
});

test('parseBlade (limited-time free)', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const tier = (price) => ({ currencyCode: 'TRY', price, discountedPrice: 0, discountStartDate: '2026-12-15T15:00:00Z', discountEndDate: '2026-12-29T14:59:00Z' });
  const blade = {
    isLimitedFreeContent: true,
    tiles: [
      {
        listing: {
          uid: '26d11592-c261-4c4f-be68-30f25f0d837d',
          title: 'Inspection System Pro',
          thumbnails: [{ images: [640, 144, 320].map((width) => ({ width, url: `https://media.fab.com/image_previews/${width}.jpg` })) }],
          licenses: [
            { slug: 'personal', name: 'Kişisel', offerId: 'f37c', priceTier: tier(2050.1) },
            { slug: 'professional', name: 'Profesyonel', offerId: '8324', priceTier: tier(6151.34) },
          ],
        },
      },
      { listing: null },
    ],
  };
  const items = parseBlade(blade, true, now);
  assert.equal(items.length, 1);
  assert.equal(items[0].offerId, '8324');
  assert.equal(items[0].mode, 'checkout');
  assert.equal(items[0].endDate, '2026-12-29T14:59:00Z');
  assert.equal(items[0].image, 'https://media.fab.com/image_previews/320.jpg');
  assert.equal(parseBlade(blade, false, now)[0].offerId, 'f37c');
  assert.equal(parseBlade(blade, true, Date.parse('2027-01-05T00:00:00Z'))[0].needsDetail, true);
});

test('parseBlade on the live 2026-12-18 blade: all three need the checkout', () => {
  const now = Date.parse('2026-12-18T09:30:00Z');
  const items = parseBlade(liveBlade, true, now);
  assert.deepEqual(
    items.map((i) => [i.title, i.offerId, i.mode, i.needsDetail, i.endDate]),
    [
      ['Inspection System Pro by Moonville', '83243e152ccb4d4ebe2c6789eb483bee', 'checkout', false, '2026-12-29T14:59:00Z'],
      ['Frostscape', 'f68ab0b6d7814ebcb9e2b8661c511f74', 'checkout', false, '2026-12-29T14:59:00Z'],
      ['VLGS 2D Sidescroller Framework', '70d6c328e65b44ee87fc26e89f96ebe5', 'checkout', false, '2026-12-29T14:59:00Z'],
    ],
  );
  assert.equal(parseBlade(liveBlade, false, now)[0].offerId, 'f37cdd339e2540b7884b688517d3bac4');
});

test('Fab checkout URL matches the site', () => {
  const url = fabCheckoutUrl('83243e152ccb4d4ebe2c6789eb483bee', {
    base: 'https://www.fab.com/payment/web/purchase',
    namespace: '89efe5924d3d467c839449ab6ab52e7f',
    merchantGroup: 'UE_MKT',
    salesChannel: 'Windows-Store-FabWeb',
  });
  assert.equal(
    url,
    'https://www.fab.com/payment/web/purchase?highlightColor=26bbff&lang=en-US&merchantGroup=UE_MKT&offers=1-89efe5924d3d467c839449ab6ab52e7f-83243e152ccb4d4ebe2c6789eb483bee--&salesChannel=Windows-Store-FabWeb&showNavigation=true',
  );
  assert.equal(fabSalesChannel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'), 'Windows-Store-FabWeb');
  assert.equal(fabSalesChannel('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)'), 'Mac-Store-FabWeb');
  assert.equal(fabSalesChannel('Mozilla/5.0 (X11; Linux x86_64)'), 'Linux-Store-FabWeb');
  assert.equal(fabSalesChannel(''), 'Other-Store-FabWeb');
});

test('namespaceFromConfig reads the embedded site config', () => {
  assert.equal(namespaceFromConfig('"epicFabLiveNamespace": "89efe5924d3d467c839449ab6ab52e7f", "epicFabMerchantGroup": "UE_MKT"'), '89efe5924d3d467c839449ab6ab52e7f');
  assert.equal(namespaceFromConfig('"epicFabLiveNamespace":"0123456789abcdef0123456789abcdef"'), '0123456789abcdef0123456789abcdef');
  assert.equal(namespaceFromConfig('"epicFabLiveNamespace": "not-a-namespace"'), null);
  assert.equal(namespaceFromConfig(null), null);
});

test('parseStates', () => {
  const m = parseStates([{ uid: 'a', acquired: true }, { uid: 'b', acquired: false }, { foo: 1 }]);
  assert.equal(m.get('a'), true);
  assert.equal(m.get('b'), false);
  assert.equal(m.size, 2);
  assert.equal(parseStates({ detail: 'Authentication credentials were not provided.' }), null);
});

test('classifyAddResult', () => {
  assert.equal(classifyAddResult({ ok: true, status: 204 }).kind, 'ok');
  const rate = classifyAddResult({ ok: false, status: 429, retryAfter: '12', json: null });
  assert.equal(rate.kind, 'rate');
  assert.equal(rate.waitMs, 12000);
  assert.equal(classifyAddResult({ ok: false, status: 401, json: { detail: 'Not allowed' } }).kind, 'terms');
  assert.equal(classifyAddResult({ ok: false, status: 403, json: { detail: 'CSRF Failed' } }).kind, 'auth');
  assert.equal(classifyAddResult({ ok: false, status: 0, error: 'csrf_missing' }).kind, 'auth');
  assert.equal(classifyAddResult({ ok: false, status: 502, text: 'Bad gateway' }).kind, 'retry');
  assert.equal(classifyAddResult({ ok: false, status: 400, json: { detail: 'Listing already in library' } }).kind, 'owned');
  assert.equal(classifyAddResult({ ok: false, status: 400, json: { detail: 'Invalid offer' } }).kind, 'failed');
});

test('retryAfterMs', () => {
  assert.equal(retryAfterMs(null), 30000);
  assert.equal(retryAfterMs('5'), 5000);
  assert.equal(retryAfterMs('99999'), 600000);
  assert.equal(retryAfterMs('garbage'), 30000);
});
