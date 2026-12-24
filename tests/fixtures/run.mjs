// Runs one store like the extension does it, against the stand-ins.
import assert from 'node:assert/strict';
import { browser, local } from './browser.mjs';
import { PLATFORMS } from '../../src/lib/constants.js';
import { deepMerge } from '../../src/lib/util.js';
import { runAll } from '../../src/lib/runner.js';

export async function run(store, settings = {}, reason = 'periodic') {
  Object.assign(local.data, { consent: { at: 1, stores: PLATFORMS }, settings: deepMerge({ tabs: 'group', notifyOnClaim: false, [store]: { enabled: true } }, settings) });
  browser.created = [];
  const { results } = await runAll(reason, { only: store });
  assert.deepEqual([...browser.tabs.values()], [], 'no tab stays open');
  assert.equal(results[store].error, undefined);
  return results[store];
}

export const results = (store) => Object.fromEntries(Object.entries(local.data[`${store}:items`] || {}).map(([key, r]) => [key, r.s]));
export const logged = (pattern) => local.data.log.filter((entry) => pattern.test(entry.msg)).length;
