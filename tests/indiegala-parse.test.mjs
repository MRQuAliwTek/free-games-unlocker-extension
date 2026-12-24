import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFreebies, slugOf, addUrl, classifyAdd, PRODUCT_ID } from '../src/lib/indiegala-parse.js';

const ID = '9303ce41-bad2-40e2-8b3f-728d85fcb2dc';
const image = `https://www.indiegalacdn.com/imgs/devs/freebies/products/${ID}/prodmain/1761983673.png`;

// As on the freebies page on 2026-12-24.
const card = ({ url, title, image: picture = image }) =>
  `<div class="col-3 products-col"><div class="products-col-inner box-shadow-1 relative"><a class="fit-click" href="${url}" title="Go to its page"></a><figure class="product-img"><img alt="" class="display-none async-img-load" data-img-src="${picture}"/></figure><figcaption class="product-title-cont"><div class="left product-title">${title}</div></figcaption></div></div>`;
const page = ({ cards = [], logged = 'true' }) => `<html><script>\n\tconst userIsLogged = ${logged};\n</script><input name="csrfmiddlewaretoken" type="hidden" value="a-token"/>${cards.map(card).join('')}</html>`;

test('the freebies page', () => {
  const url = 'https://freebies.indiegala.com/my-darkest-witch';
  const cards = [
    { url, title: ' My Darkest Witch &amp; Me ' },
    { url, title: 'The same again' },
    { url: 'https://freebies.indiegala.com/no-picture', title: 'No picture', image: '' },
    { url: 'https://www.indiegala.com/store', title: 'Another site' },
    { url: 'https://freebies.indiegala.com/', title: 'The page itself' },
    { url: 'https://freebies.indiegala.com/no-title', title: '' },
  ];
  assert.deepEqual(parseFreebies(page({ cards })), {
    loaded: true,
    loggedIn: true,
    token: 'a-token',
    games: [
      { key: 'my-darkest-witch', title: 'My Darkest Witch & Me', url, image, id: ID },
      { key: 'no-picture', title: 'No picture', url: 'https://freebies.indiegala.com/no-picture', image: null, id: null },
    ],
  });
  assert.equal(parseFreebies(page({ logged: 'false' })).loggedIn, false);
  for (const other of ['<html>Just a moment...</html>', '', null]) assert.equal(parseFreebies(other).loaded, false);
  assert.equal(slugOf('not an address//'), null);
});

test('the id of a product, as its page has it', () => {
  // From a product page on 2026-12-24.
  const page = `
		dataToSend['gala_page_type'] 		= 'showcase_product';
		dataToSend['gala_page_id'] 			= '${ID}';
		dataToSend['gala_page_name'] 		= 'My Darkest Witch';`;
  assert.equal(new RegExp(PRODUCT_ID).exec(page)[1], ID);
  assert.equal(new RegExp(PRODUCT_ID).exec(`dataToSend.gala_page_id = "${ID}";`)[1], ID);
  assert.equal(addUrl(ID, 'my-darkest-witch'), `/developers/ajax/add-to-library/${ID}/my-darkest-witch/freebies`);
});

test('answers to adding something', () => {
  const answer = (json, status = 200) => classifyAdd({ ok: status < 400, status, json }).kind;
  assert.equal(answer({ status: 'ok' }), 'ok');
  assert.equal(answer({ status: 'added' }), 'owned');
  assert.equal(answer({ status: 'login' }), 'auth');
  assert.equal(answer({ status: 'auth' }), 'auth');
  assert.equal(answer(null, 401), 'auth');
  assert.equal(answer(null, 429), 'retry');
  assert.equal(answer(null, 503), 'retry');
  assert.equal(answer({ status: 'something new' }), 'failed');
  assert.equal(classifyAdd({ ok: false, status: 403, challenge: true }).kind, 'challenge');
  assert.equal(classifyAdd(null).kind, 'retry');
});
