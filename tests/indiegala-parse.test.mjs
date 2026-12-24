import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFreebies, slugOf, addUrl, classifyAdd, PRODUCT_ID } from '../src/lib/indiegala-parse.js';

const ID = '9303ce41-bad2-40e2-8b3f-728d85fcb2dc';
const image = `https://www.indiegalacdn.com/imgs/devs/freebies/products/${ID}/prodmain/1761983673.png`;

test('the cards of the freebies page', () => {
  const url = 'https://freebies.indiegala.com/my-darkest-witch';
  const cards = [
    { url, title: ' My Darkest Witch ', image },
    { url, title: 'The same again', image },
    { url: 'https://freebies.indiegala.com/no-picture', title: 'No picture', image: '' },
    { url: 'https://www.indiegala.com/store', title: 'Another site', image },
    { url: 'https://freebies.indiegala.com/', title: 'The page itself', image },
    { url: 'https://freebies.indiegala.com/no-title', title: '', image },
  ];
  assert.deepEqual(parseFreebies(cards), [
    { key: 'my-darkest-witch', title: 'My Darkest Witch', url, image, id: ID },
    { key: 'no-picture', title: 'No picture', url: 'https://freebies.indiegala.com/no-picture', image: null, id: null },
  ]);
  assert.deepEqual(parseFreebies(null), []);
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
