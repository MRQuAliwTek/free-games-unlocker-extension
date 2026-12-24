import test from 'node:test';
import assert from 'node:assert/strict';
import { productsOf, freeProducts } from '../src/lib/humble-parse.js';

const NOW = Date.parse('2026-12-24T09:00:00Z');

// A product in the data of the store page on 2026-12-24.
const product = ({ slug = 'some-game', now = 0, before = 1999, until = '2026-12-31T18:00:00.000Z', ...more } = {}) => ({
  id: '6987057f-88f5-4df8-b7f8-2bfa78e584d4',
  productKey: slug,
  slug,
  url: `/store/${slug}`,
  title: 'Some "Game" {2}',
  thumbnail: 'https://hb-prd.imgix.net/product-media/816c6b1c.jpg',
  deliveryMethods: ['steam'],
  tag: '$undefined',
  displayPrice: {
    currentPrice: { type: 'centPrecision', centAmount: now, currencyCode: 'USD', fractionDigits: 2 },
    basePrice: { type: 'centPrecision', centAmount: before, currencyCode: 'USD', fractionDigits: 2 },
    isSale: true,
    country: 'US',
    validUntil: until,
  },
  value: null,
  productType: 'storefront-game-product',
  ...more,
});
const page = (...products) => `7b:"ProductsFeed"\n38:["$","$L7c",null,{"feedItems":[${products.map((value) => JSON.stringify({ relationTo: 'algolia-hit', value })).join()}]}]\n`;

test('the products in the data of the store page', () => {
  const products = [product(), product({ slug: 'another-game', now: 499 })];
  assert.deepEqual(productsOf(page(...products)), products);
  assert.deepEqual(productsOf(''), []);
  assert.deepEqual(productsOf('{"id":"1","displayPrice":{"currentPrice":'), [], 'cut off');
  assert.deepEqual(productsOf('"displayPrice":{}'), [], 'a price without a product');
});

test('free is what normally costs money and costs nothing right now', () => {
  const found = {
    key: 'some-game',
    title: 'Some "Game" {2}',
    url: 'https://www.humblebundle.com/store/some-game',
    image: 'https://hb-prd.imgix.net/product-media/816c6b1c.jpg',
    endDate: Date.parse('2026-12-31T18:00:00Z'),
  };
  assert.deepEqual(freeProducts([product(), product()], NOW), [found], 'once, even if the page shows it twice');
  assert.deepEqual(freeProducts([product({ until: '$undefined', thumbnail: 'https://example.com/a.jpg' })], NOW), [{ ...found, image: null, endDate: null }]);
  const others = [{ now: 1 }, { before: 0 }, { now: null }, { before: null }, { until: '2026-12-23T18:00:00.000Z' }, { slug: '../account' }, { title: null }];
  for (const other of others) assert.deepEqual(freeProducts([product(other)], NOW), [], JSON.stringify(other));
});
