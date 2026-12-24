// The buttons that are pressed on the product pages of Epic and Fab: the one
// that gets the item, never one of the cart's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { epicProductCta, fabListingCta } from '../src/lib/page-functions.js';

globalThis.Node = { DOCUMENT_POSITION_FOLLOWING: 4 };
globalThis.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });

// buttons: [text, class, disabled]. license: what is chosen on a page of Fab.
//   -> the texts of the buttons that are pressed there
function page(buttons, license = '') {
  const pressed = [];
  const list = buttons.map(([innerText, className = '', disabled = false]) => ({
    innerText,
    className,
    disabled,
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 200, height: 40 }),
    click: () => pressed.push(innerText),
  }));
  const aside = { innerText: [license, ...buttons.map(([text]) => text)].join(' '), querySelectorAll: () => list };
  const select = { innerText: license, closest: () => aside, compareDocumentPosition: () => 4 };
  globalThis.document = { querySelector: (what) => (what === '#license-select' ? select : aside), querySelectorAll: () => list };
  return pressed;
}

test('Epic: "Get" is pressed, whether the game is in the cart or not', async () => {
  for (const cart of ['Add To Cart', 'View In Cart']) {
    const pressed = page([[cart], ['Get'], ['Wishlist']]);
    assert.deepEqual(await epicProductCta(true, 1), { state: 'clicked' });
    assert.deepEqual(pressed, ['Get']);
  }
  const pressed = page([['Buy Now'], ['View In Cart'], ['Check Out']]);
  assert.deepEqual([await epicProductCta(true, 1), pressed], [{ state: 'not_found' }, []], 'and nothing else');
});

test('Fab: "Buy now" is pressed, whether the item is in the cart or not', async () => {
  const [main, second] = ['fabkit-Button--primary', 'fabkit-Button--secondary'];
  for (const cart of ['Add to cart', 'View cart']) {
    const pressed = page([['Buy now', main], [cart, second], ['Add to wishlist', second]], 'Personal $19.99 Free -100%');
    assert.deepEqual(await fabListingCta(true, 1), { state: 'clicked', label: 'Buy now' });
    assert.deepEqual(pressed, ['Buy now']);
  }
  const busy = page([['Buy now', main, true], ['View cart', second]], 'Personal $19.99 Free -100%');
  assert.deepEqual([(await fabListingCta(true, 1)).state, busy], ['not_found', []]);
  const paid = page([['Buy now', main], ['View cart', second]], 'Personal $19.99');
  assert.deepEqual([(await fabListingCta(true, 1)).state, paid], ['not_free', []]);
});
