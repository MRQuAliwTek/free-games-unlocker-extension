import test from 'node:test';
import assert from 'node:assert/strict';
import { deepMerge, countryFromLanguage, chunk, jitter } from '../src/lib/util.js';
import { shouldAttempt, sanitizeSettings, migrateSettings } from '../src/lib/storage.js';
import { DEFAULT_SETTINGS, ST } from '../src/lib/constants.js';

test('deepMerge merges nested objects without mutating', () => {
  const base = { a: 1, n: { x: 1, y: 2 } };
  const out = deepMerge(base, { n: { y: 3 }, b: 2 });
  assert.deepEqual(out, { a: 1, n: { x: 1, y: 3 }, b: 2 });
  assert.deepEqual(base, { a: 1, n: { x: 1, y: 2 } });
});

test('countryFromLanguage', () => {
  assert.equal(countryFromLanguage('tr-TR'), 'TR');
  assert.equal(countryFromLanguage('tr'), 'TR');
  assert.equal(countryFromLanguage('en-GB'), 'GB');
  assert.equal(countryFromLanguage('xx'), 'US');
  assert.equal(countryFromLanguage(undefined), 'US');
});

test('chunk and jitter', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  for (let i = 0; i < 50; i++) {
    const v = jitter(10, 20);
    assert.ok(v >= 10 && v <= 20);
  }
});

test('shouldAttempt retry policy', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const ago = (h) => now - h * 3600e3;
  assert.equal(shouldAttempt(undefined, now), true);
  assert.equal(shouldAttempt({ s: ST.CLAIMED, at: ago(1000) }, now), false);
  assert.equal(shouldAttempt({ s: ST.OWNED, at: ago(1000) }, now), false);
  assert.equal(shouldAttempt({ s: ST.FAILED, at: ago(1), n: 1 }, now), false);
  assert.equal(shouldAttempt({ s: ST.FAILED, at: ago(7), n: 1 }, now), true);
  assert.equal(shouldAttempt({ s: ST.FAILED, at: ago(24), n: 4 }, now), false);
  assert.equal(shouldAttempt({ s: ST.FAILED, at: ago(24 * 8), n: 4 }, now), true);
  assert.equal(shouldAttempt({ s: ST.REQUIRES_BASE, at: ago(24) }, now), false);
  assert.equal(shouldAttempt({ s: ST.NEEDS_USER, at: ago(0) }, now), true);
});

test('sanitizeSettings clamps and normalises', () => {
  const s = sanitizeSettings({ intervalHours: 0, epic: { maxClaimsPerRun: 9999, minDelaySec: 50, maxDelaySec: 10, country: 'tr' }, fab: { channel: 'Bad Channel!', delayMs: 1 } });
  assert.equal(s.intervalHours, 1);
  assert.equal(s.epic.maxClaimsPerRun, 200);
  assert.equal(s.epic.maxDelaySec, 50, 'max delay is raised to the min delay');
  assert.equal(s.epic.country, 'TR');
  assert.equal(s.fab.channel, '');
  assert.equal(s.fab.delayMs, 500);
  assert.equal(s.epic.autoAcceptAgreements, false, 'agreements are never auto-accepted by default');
  assert.deepEqual(sanitizeSettings({}), sanitizeSettings(DEFAULT_SETTINGS));
});

test('claim mode: one of the two is always selected', () => {
  assert.equal(sanitizeSettings({}).claimMode, 'all');
  assert.equal(sanitizeSettings({ claimMode: 'discounted' }).claimMode, 'discounted');
  assert.equal(sanitizeSettings({ claimMode: 'both' }).claimMode, 'all');
  assert.equal(sanitizeSettings({ claimMode: null }).claimMode, 'all');
});

test('settings of 1.1 migrate to the claim mode', () => {
  // Defaults (everything on) -> all.
  assert.equal(migrateSettings({}).claimMode, 'all');
  assert.equal(migrateSettings({ epic: { weekly: true, freeGames: true }, fab: { allFree: true } }).claimMode, 'all');
  // Permanent free items switched off on both -> only giveaways.
  assert.equal(migrateSettings({ epic: { freeGames: false }, fab: { allFree: false } }).claimMode, 'discounted');
  // An explicit choice is kept.
  assert.equal(migrateSettings({ claimMode: 'discounted', epic: { freeGames: true } }).claimMode, 'discounted');
  // The switches the mode replaced are dropped.
  const s = sanitizeSettings(migrateSettings({ epic: { weekly: false, freeGames: false, freeAddons: true }, fab: { limitedTime: true, allFree: false } }));
  assert.equal(s.claimMode, 'discounted');
  assert.equal('weekly' in s.epic || 'freeGames' in s.epic, false);
  assert.equal('limitedTime' in s.fab || 'allFree' in s.fab, false);
  assert.equal(s.epic.freeAddons, true);
});

test('settings of 1.7 get the higher limits for Fab, unless the user had chosen others', () => {
  const limits = (stored) => {
    const { fab } = sanitizeSettings(migrateSettings(stored));
    return [fab.maxClaimsPerRun, fab.maxPagesPerRun];
  };
  const { maxClaimsPerRun, maxPagesPerRun } = DEFAULT_SETTINGS.fab;
  const old = { claimMode: 'all', fab: { maxClaimsPerRun: 150, maxPagesPerRun: 60, delayMs: 2000 } };
  assert.ok(maxClaimsPerRun > 150 && maxPagesPerRun > 60);
  assert.deepEqual(limits(old), [maxClaimsPerRun, maxPagesPerRun]);
  assert.equal(sanitizeSettings(migrateSettings(old)).fab.delayMs, 2000, 'the rest stays as it was');
  assert.deepEqual(limits({ ...old, fab: { maxClaimsPerRun: 40, maxPagesPerRun: 60 } }), [40, maxPagesPerRun]);
  assert.deepEqual(limits({ ...old, tabs: 'group' }), [150, 60], 'chosen since');
  assert.deepEqual(old.fab, { maxClaimsPerRun: 150, maxPagesPerRun: 60, delayMs: 2000 }, 'what is stored is not touched');
});

test('the tabs: in one group unless something else is chosen', () => {
  assert.equal(sanitizeSettings({}).tabs, 'group');
  for (const tabs of ['group', 'single']) assert.equal(sanitizeSettings({ tabs }).tabs, tabs);
  assert.equal(sanitizeSettings({ tabs: 'many' }).tabs, 'group');
});

test('whoever chose to work without tabs in 1.8.1 has it run in the background', () => {
  const settings = (stored) => {
    const { background, tabs, fab } = sanitizeSettings(migrateSettings({ claimMode: 'all', ...stored }));
    return [background, tabs, fab.maxClaimsPerRun];
  };
  const { maxClaimsPerRun } = DEFAULT_SETTINGS.fab;
  assert.deepEqual(settings({}), [false, 'group', maxClaimsPerRun]);
  assert.deepEqual(settings({ tabs: 'none' }), [true, 'group', maxClaimsPerRun]);
  assert.deepEqual(settings({ tabs: 'single', background: true }), [true, 'single', maxClaimsPerRun]);
});

test('Steam settings stay under the license limit', () => {
  const s = sanitizeSettings({ steam: { maxClaimsPerRun: 500, maxPagesPerRun: 0, rescanDays: 'x', enabled: 1 } });
  assert.equal(s.steam.maxClaimsPerRun, 25);
  assert.equal(s.steam.maxPagesPerRun, 1);
  assert.equal(s.steam.rescanDays, DEFAULT_SETTINGS.steam.rescanDays);
  assert.equal(s.steam.enabled, true);
});
