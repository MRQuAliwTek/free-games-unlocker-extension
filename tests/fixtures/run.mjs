// Runs one store like the extension does it, against the stand-ins.
import assert from 'node:assert/strict';
import { browser, local } from './browser.mjs';
import { PLATFORMS } from '../../src/lib/constants.js';
import { deepMerge } from '../../src/lib/util.js';
import { runAll, handleUiMessage } from '../../src/lib/runner.js';

// What the popup and the settings page tell the extension.
export const tell = (type, more) => handleUiMessage({ type, ...more });
export const choose = (patch) => tell('ui:saveSettings', { patch });

// stores: one or a list of them; all that are in use if there is none.
export function start(stores, settings = {}, reason = 'periodic') {
  const on = Object.fromEntries([stores || []].flat().map((store) => [store, { enabled: true }]));
  Object.assign(local.data, { consent: { at: 1, stores: PLATFORMS }, settings: deepMerge({ tabs: 'group', notifyOnClaim: false, ...on }, settings) });
  browser.created = [];
  return runAll(reason, { only: stores });
}

export async function run(store, settings, reason) {
  const { results } = await start(store, settings, reason);
  assert.deepEqual([...browser.tabs.values()], [], 'no tab stays open');
  assert.equal(results[store].error, undefined);
  return results[store];
}

export const results = (store) => Object.fromEntries(Object.entries(local.data[`${store}:items`] || {}).map(([key, r]) => [key, r.s]));
// What a store needs the user for.
export const waitsFor = (store) => ((local.data.attention || {})[store] || {}).kind;
export const logged = (pattern) => (local.data.log || []).filter((entry) => pattern.test(entry.msg)).length;
