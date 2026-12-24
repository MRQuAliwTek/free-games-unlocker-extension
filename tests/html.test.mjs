import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, tags, attribute, tagOfClass, fromClass, textAfter, fieldsOf } from '../src/lib/html.js';

const page = `<!doctype html><title>A &amp; B</title>
<div class="panel wide" data-note="1 > 0"><a class='name' href="/user?a=1&amp;b=2">Some &#39;one&#x27; </a><br></div>
<div class="panels"><form action="/send"><input type="hidden" name="token" value='a"b'/><input name="empty"><input value="unnamed"></form></div>`;

test('tags and their attributes, whatever the quotes', () => {
  assert.equal(tags(page, 'input').length, 3);
  assert.deepEqual(tags(page, 'div').map((tag) => attribute(tag, 'data-note')), ['1 > 0', null]);
  assert.equal(attribute(tags(page, 'a')[0], 'href'), '/user?a=1&b=2');
  assert.deepEqual(tags(null, 'a'), []);
  assert.equal(attribute(undefined, 'href'), null);
});

test('things of a class', () => {
  assert.equal(textAfter(page, tagOfClass(page, 'name')), "Some 'one'");
  assert.equal(tagOfClass(page, 'pan'), null, 'the whole name counts');
  assert.ok(fromClass(page, 'panels').startsWith('<div class="panels"><form'));
  assert.equal(fromClass(page, 'other'), '');
  assert.equal(textAfter(page, null), '');
});

test('the fields of a form', () => {
  assert.deepEqual(fieldsOf(page), { token: 'a"b', empty: '' });
});

test('entities', () => {
  assert.equal(decodeEntities('A &amp; B &quot;C&quot; &#8482; &#x2122; &unknown; &#0;'), 'A & B "C" ™ ™ &unknown; &#0;');
});
