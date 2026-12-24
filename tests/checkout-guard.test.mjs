// The extension's promise about money: "Place Order" is only pressed when the
// page shows a total of 0. Runs the real checkout script (a content script)
// against a small stand-in for the page, on a virtual clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/content/epic-purchase.js', import.meta.url), 'utf8');
const box = { getBoundingClientRect: () => ({ width: 200, height: 40, top: 0, left: 0, right: 200, bottom: 40 }) };

// page(ms) describes what is on screen: { button, text, total } where total is
// the amount in the "Total" row, or undefined while there is no such row.
async function checkout(page) {
  let clock = 0;
  let result = null;
  const clicks = [];
  const timers = [];
  const now = () => (clicks.length ? { text: 'Thanks for your order!' } : page(clock));
  const text = () => {
    const p = now();
    return [p.text, p.total === undefined ? '' : `Total ${p.total}`, p.button].filter(Boolean).join(' ');
  };
  const buttons = () => {
    const { button } = now();
    return button
      ? [{ ...box, innerText: button, disabled: false, getAttribute: () => null, querySelector: () => null, click: () => clicks.push(clock) }]
      : [];
  };
  const totalLabels = () => {
    const { total } = now();
    return total === undefined ? [] : [{ ...box, childElementCount: 0, textContent: 'Total', parentElement: { innerText: `Total ${total}` } }];
  };
  vm.runInNewContext(source, {
    window: { innerWidth: 1280, innerHeight: 800 },
    document: {
      get body() {
        return { innerText: text() };
      },
      querySelector: () => null,
      querySelectorAll: (selector) => (selector.startsWith('button') ? buttons() : selector.startsWith('span') ? totalLabels() : []),
    },
    location: { origin: 'https://store.epicgames.com', hostname: 'store.epicgames.com' },
    navigator: {},
    getComputedStyle: () => ({ visibility: 'visible', display: 'block', opacity: '1' }),
    fetch: async () => ({ ok: false }),
    chrome: {
      runtime: {
        sendMessage: async (m) => {
          if (m.type === 'checkout:result') result = m;
          return m.type === 'checkout:getJob' ? { key: 'job', platform: 'epic', ns: 'ns', offerId: 'offer', autoAccept: false } : null;
        },
      },
    },
    Date: { now: () => clock },
    setTimeout: (fn, ms) => timers.push({ at: clock + ms, fn }),
    setInterval: () => 0,
    clearInterval: () => {},
  });
  for (;;) {
    await new Promise(setImmediate); // let the script's promises settle
    if (result || !timers.length) break;
    timers.sort((a, b) => a.at - b.at);
    const next = timers.shift();
    clock = next.at;
    next.fn();
  }
  return { status: result && result.status, code: result && result.detail && result.detail.code, clicks };
}

const order = (total) => ({ button: 'Place Order', text: 'Some Game', total });
const from = (ms, later, before) => (t) => (t >= ms ? later : before);

test('a total of 0 is ordered once', async () => {
  const r = await checkout(() => order('₺0,00'));
  assert.equal(r.status, 'claimed');
  assert.equal(r.clicks.length, 1);
});

test('any other total is never ordered', async () => {
  const r = await checkout(() => order('₺10,00'));
  assert.deepEqual(r, { status: 'not_free', code: 'notFree', clicks: [] });
});

test('something that costs money beside the free item is never ordered', async () => {
  for (const button of ['Place Order', 'Add to library']) {
    const r = await checkout(() => ({ button, text: 'Some Game $0.00 This is free. Something out of the cart $19.99', total: '$19.99' }));
    assert.deepEqual(r, { status: 'not_free', code: 'notFree', clicks: [] });
  }
});

test('without a readable total nothing is ordered', async () => {
  const r = await checkout(() => order(undefined));
  assert.deepEqual(r, { status: 'error', code: 'noTotal', clicks: [] });
});

test('a total that shows up late is waited for', async () => {
  const free = await checkout(from(4000, order('$0.00'), order(undefined)));
  assert.equal(free.status, 'claimed');
  assert.equal(free.clicks.length, 1);
  assert.ok(free.clicks[0] >= 4000, `pressed after ${free.clicks[0]} ms, before the total was there`);
  const paid = await checkout(from(4000, order('$19.99'), order(undefined)));
  assert.deepEqual(paid, { status: 'not_free', code: 'notFree', clicks: [] });
});

test('"Add to library" needs a page that says the item is free', async () => {
  const free = await checkout(() => ({ button: 'Add to library', text: 'TRY 0.00 This is free. Add it to your library to get started.' }));
  assert.equal(free.status, 'claimed');
  assert.equal(free.clicks.length, 1);
  const unclear = await checkout(() => ({ button: 'Add to library', text: 'TRY 12.99' }));
  assert.deepEqual(unclear, { status: 'not_free', code: 'notFree', clicks: [] });

  // The button can be there before the price is.
  const late = await checkout(from(6000, { button: 'Add to library', text: 'TRY 0.00 This is free.' }, { button: 'Add to library', text: 'Checkout' }));
  assert.deepEqual([late.status, late.clicks.length], ['claimed', 1]);
  assert.ok(late.clicks[0] >= 6000, `pressed after ${late.clicks[0]} ms, before the page said that it is free`);
});
