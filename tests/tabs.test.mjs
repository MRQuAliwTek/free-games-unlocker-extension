// The tabs that the extension opens: one group for all of them, and nothing is
// left behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, local, visit, fresh } from './fixtures/browser.mjs';
import { run } from './fixtures/run.mjs';
import { openWorkerTab, closeWorkerTab, closeOrphanWorkerTabs, focusTab } from '../src/lib/browser.js';
import { recoverInterruptedRun } from '../src/lib/runner.js';

const PAGES = ['https://www.fab.com/', 'https://www.gog.com/en/', 'https://itch.io/games/on-sale'];
const open = (url, more) => openWorkerTab(url, { grouped: true, ...more });
const groupIds = () => [...browser.tabs.values()].map((tab) => tab.groupId);

test('stores that start together share one group, which goes with its last tab', async () => {
  fresh();
  const ids = await Promise.all(PAGES.map((url) => open(url)));
  assert.equal(browser.groups.size, 1);
  const [group] = browser.groups.values();
  assert.deepEqual([group.title, groupIds()], ['Free Games Unlocker', [group.id, group.id, group.id]]);
  assert.ok([...browser.tabs.values()].every((tab) => !tab.active), 'in the background');
  assert.deepEqual(browser.locks, ids.map((id) => `${id} stay-awake`), 'the pages go on in a collapsed group, too');

  await closeWorkerTab(ids[0]);
  assert.deepEqual([browser.groups.size, local.data.workerTabs], [1, ids.slice(1)]);
  await open(PAGES[0]);
  assert.equal(browser.groups.size, 1, 'later tabs join it');
  await closeOrphanWorkerTabs();
  assert.deepEqual([browser.tabs.size, browser.groups.size, local.data.workerTabs], [0, 0, []]);
});

test('the user can do without the group', async () => {
  for (const [tabs, count] of [['group', 1], ['single', 0]]) {
    fresh(); // no store answers, so a tab has a look
    await run('gog', { tabs });
    assert.deepEqual([browser.created.length, browser.grouped.length], [1, count], tabs);
  }
});

test('a tab works outside of a group as well', async () => {
  fresh();
  const { group, query } = { ...chrome.tabs, ...chrome.tabGroups };
  chrome.tabGroups.query = async () => [{ id: 999, windowId: 1 }]; // closed in the meantime
  await open(PAGES[0]);
  chrome.tabGroups.query = query;
  assert.deepEqual([...browser.groups.values()].map((g) => g.title), ['Free Games Unlocker'], 'then it gets a new one');

  fresh();
  chrome.tabs.group = async () => {
    throw new Error('Tabs can only be moved to and from normal windows.');
  };
  const { warn } = console;
  console.warn = () => {};
  await open(PAGES[0]);
  Object.assign(console, { warn });
  chrome.tabs.group = group;
  assert.deepEqual(groupIds(), [-1]);
});

test('what an earlier run has left open is closed, and nothing of the user', async () => {
  fresh();
  const known = await openWorkerTab(PAGES[0]);
  // The browser has brought the group back after a crash, with new ids.
  await open('https://store.epicgames.com/free-games?lang=en-US');
  await open('https://example.com/');
  await open(PAGES[1], { active: true });
  const user = await chrome.tabs.create({ url: PAGES[2] });
  local.data.workerTabs = [known];
  await closeOrphanWorkerTabs();
  assert.deepEqual([...browser.tabs.values()].map((tab) => tab.url), ['https://example.com/', PAGES[1], PAGES[2]]);
  assert.equal(browser.tabs.get(user.id).groupId, -1);
});

test('the tabs of an interrupted run go as soon as the extension is awake again', async () => {
  fresh();
  const [, watched] = [await open(PAGES[0]), await open(PAGES[1], { active: true })];
  await recoverInterruptedRun();
  assert.equal(browser.tabs.size, 2, 'no run was interrupted');

  local.data.run = { running: true, active: { fab: { startedAt: 1 } } };
  await recoverInterruptedRun();
  assert.deepEqual([[...browser.tabs.keys()], local.data.workerTabs], [[watched], [watched]], 'but not the one that the user is looking at');
  assert.deepEqual([local.data.run.running, local.data.run.active], [false, {}]);
  await run('itch'); // which closes that one, too
});

test('a tab that needs the user comes out of a collapsed group', async () => {
  fresh();
  const id = await open(PAGES[0]);
  const [group] = browser.groups.values();
  group.collapsed = true;
  assert.equal(await focusTab(id), true);
  assert.deepEqual([group.collapsed, browser.tabs.get(id).active], [false, true]);
  assert.equal(await focusTab(12345), false);
});

test('the user can close a tab, which ends that step', async () => {
  fresh();
  visit({ arrived: (tab) => chrome.tabs.remove(tab.id) });
  await assert.rejects(run('itch', { tabs: 'single' }), /work tab was closed/);
  assert.deepEqual(local.data.run.active, {});
});
