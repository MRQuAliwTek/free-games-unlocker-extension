// The tabs that the extension opens: one group for all of them, and nothing is
// left behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, local, visit, fresh, until, requests } from './fixtures/browser.mjs';
import { run, start, tell, choose, logged } from './fixtures/run.mjs';
import { PLATFORMS } from '../src/lib/constants.js';
import { openWorkerTab, closeWorkerTab, closeOrphanWorkerTabs, focusTab } from '../src/lib/browser.js';
import { recoverInterruptedRun, runAll, stopRun, getStatus } from '../src/lib/runner.js';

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

/* ------------------- while the stores are at work ---------------------- */

// No store answers, so each one opens a tab, whose page takes for ever.
const IN_USE = PLATFORMS.filter((p) => p !== 'humble');
const loading = () => visit({ answer: () => [503, ''], arrived: (tab) => (tab.status = 'loading') });
const allOpen = () => until(() => browser.tabs.size === IN_USE.length && browser.groups.size === 1);
const over = () => until(async () => !(await getStatus()).busy);

test('"Stop" closes a tab whose page is still loading, and only that of its store', async () => {
  fresh();
  loading();
  const running = start();
  await allOpen();
  assert.deepEqual(await tell('ui:stop', { platform: 'gog' }), { stopped: true });
  assert.equal([...browser.tabs.values()].some((tab) => /gog/.test(tab.url)), false);
  assert.equal(browser.tabs.size, IN_USE.length - 1);

  assert.deepEqual(await tell('ui:stop'), { stopped: true });
  assert.deepEqual([browser.tabs.size, local.data.workerTabs], [0, []]);
  await running;
  assert.equal(logged(/ stopped\.$/), IN_USE.length, 'the log has a line for each store');
  assert.deepEqual([local.data.run.running, logged(/^Run stopped/), await stopRun()], [false, 1, false]);
});

// Holds back what the browser does -> lets it go on.
function hold(what) {
  const real = chrome.tabs[what];
  let act;
  chrome.tabs[what] = (...args) => new Promise((resolve) => (act = () => resolve(real(...args))));
  return async () => {
    await until(() => act);
    chrome.tabs[what] = real;
    act();
  };
}

test('a tab that is just being opened is closed as well', async () => {
  for (const platform of [undefined, 'itch']) {
    fresh();
    loading();
    const open = hold('create');
    const running = start('itch');
    await until(async () => (await getStatus()).busy);
    await new Promise((r) => setTimeout(r));
    const stopping = tell('ui:stop', { platform });
    await open();
    await Promise.all([stopping, running]);
    assert.deepEqual([browser.created.length, browser.tabs.size, local.data.workerTabs], [1, 0, []]);
  }

  fresh();
  loading();
  const open = hold('create');
  const running = start('itch', { showWorkerTabs: true });
  await new Promise((r) => setTimeout(r));
  const leaving = choose({ background: true });
  await until(() => logged(/going on in the background/));
  await open();
  await leaving;
  await until(() => browser.created.length === 2);
  assert.deepEqual([...browser.tabs.values()].map((tab) => tab.active), [false]);
  await tell('ui:stop');
  await running;
});

// Its page may ask the user whether it is to be left.
test('a tab that does not close holds nothing up, and its store does not start twice', async () => {
  fresh();
  const work = async () => {
    visit({ answer: ({ inTab }) => (inTab ? new Promise(() => {}) : [503, '']) });
    requests.length = 0;
    const running = start('itch');
    await until(() => requests.some((r) => r.inTab));
    return [running, hold('remove')];
  };
  let [running, close] = await work();
  await tell('ui:pause');
  const resuming = tell('ui:resume');
  await until(async () => (await getStatus()).settings.enabled);
  await tell('ui:pause');
  await close();
  await Promise.all([running, resuming]);
  assert.deepEqual([browser.created.length, (await getStatus()).busy], [1, false], 'it is still paused');

  await tell('ui:resume');
  await until(() => browser.created.length === 2);
  await tell('ui:stop');
  await over();

  [running, close] = await work();
  await choose({ background: true });
  await tell('ui:stop');
  await close();
  await running;
  assert.equal(browser.created.length, 1, 'stopped before it went on');
});

test('a store that has no tab open is not interrupted', async () => {
  fresh();
  let answered;
  visit({ answer: () => new Promise((resolve) => (answered = resolve)) });
  const running = start('itch');
  await until(() => answered);
  await choose({ background: true });
  assert.deepEqual([requests.length, logged(/going on in the background/)], [1, 0]);
  await tell('ui:stop');
  await running;
});

test('"Pause" closes every tab, and "Resume" goes on with what was running', async () => {
  fresh();
  loading();
  const running = start(['gog', 'itch', 'steam']);
  await until(() => browser.tabs.size === 3);
  const left = await chrome.tabs.create({ url: PAGES[1], active: true }); // by a run that was interrupted
  local.data.workerTabs.push(left.id);
  const user = await chrome.tabs.create({ url: PAGES[1], active: true });

  tell('ui:stop', { platform: 'steam' });
  await tell('ui:pause');
  assert.deepEqual([...browser.tabs.keys()], [user.id], 'those of the user stay');
  await running;
  assert.deepEqual([(await getStatus()).settings.enabled, browser.alarms.size, browser.badge], [false, 0, 'off']);
  assert.deepEqual(await runAll('periodic'), { skipped: 'disabled' });

  visit({});
  browser.created = [];
  await tell('ui:resume');
  await over();
  assert.deepEqual(browser.created.map((url) => new URL(url).host).sort(), ['itch.io', 'www.gog.com']);
  assert.deepEqual([(await getStatus()).settings.enabled, browser.alarms.has('periodic'), local.data.state.paused], [true, true, undefined]);

  browser.created = [];
  await tell('ui:pause');
  await tell('ui:resume');
  await over();
  assert.deepEqual(browser.created, [], 'nothing was running this time');
});

test('"Resume" right after "Pause" loses nothing, and "Pause" right after that counts', async () => {
  fresh();
  loading();
  const running = start(['fab', 'itch']);
  await until(() => browser.tabs.size === 2);
  const pausing = tell('ui:pause');
  await until(async () => (await getStatus()).settings.enabled === false);
  const resuming = tell('ui:resume');
  await Promise.all([pausing, resuming, running]);
  await until(() => browser.tabs.size === 2);
  assert.deepEqual((await getStatus()).runningPlatforms.sort(), ['fab', 'itch']);

  const again = [tell('ui:pause'), tell('ui:resume'), tell('ui:pause')];
  await Promise.all(again);
  await over();
  assert.deepEqual([(await getStatus()).settings.enabled, browser.tabs.size], [false, 0]);
  await tell('ui:resume');
  await until(() => browser.tabs.size === 2);
  await tell('ui:stop');
  await over();
});

test('a store that is switched off while it works stops', async () => {
  fresh();
  loading();
  const running = start(['fab', 'itch']);
  await until(() => browser.tabs.size === 2);
  await choose({ fab: { enabled: false } });
  assert.deepEqual([...browser.tabs.values()].map((tab) => new URL(tab.url).host), ['itch.io']);
  await tell('ui:stop');
  await running;
});

test('sent to the background, the stores leave their tabs and go on', async () => {
  fresh();
  loading();
  const running = start(['fab', 'itch'], { showWorkerTabs: true });
  await until(() => browser.tabs.size === 2);
  const before = [...browser.tabs.values()];
  assert.ok(before.every((tab) => tab.active));

  await choose({ background: true });
  assert.ok(before.every((tab) => !browser.tabs.has(tab.id)));
  // Neither store answers without a tab, so both need one again.
  await until(() => browser.tabs.size === 2);
  assert.ok([...browser.tabs.values()].every((tab) => !tab.active), 'which is not in front any more');
  assert.deepEqual([...browser.groups.values()].map((group) => group.collapsed), [true]);
  assert.deepEqual([logged(/going on in the background: Fab, itch\.io\.$/), logged(/ stopped/)], [1, 0]);

  browser.created = [];
  await choose({ background: true, tabs: 'single' });
  await choose({ background: false });
  await choose({ intervalHours: 5 });
  assert.deepEqual([browser.created, browser.tabs.size], [[], 2], 'nothing else interrupts them');

  // A stop in the middle of that counts.
  await choose({ background: false, showWorkerTabs: true });
  const leaving = choose({ background: true });
  await tell('ui:stop');
  await Promise.all([leaving, running]);
  assert.deepEqual([browser.tabs.size, (await getStatus()).busy], [0, false]);
});

test('in the background the group is closed, although a tab of before is still in it', async () => {
  fresh();
  loading();
  const running = start(['fab', 'itch']);
  await until(() => browser.tabs.size === 2);
  const { remove } = chrome.tabs;
  const [slow] = browser.tabs.keys();
  chrome.tabs.remove = async (id) => {
    if (id === slow) await until(() => browser.created.length === 3); // the other store is back
    return remove(id);
  };
  await choose({ background: true });
  await until(() => browser.created.length === 4);
  chrome.tabs.remove = remove;
  assert.deepEqual([browser.tabs.size, [...browser.groups.values()].map((group) => group.collapsed)], [2, [true]]);
  await tell('ui:stop');
  await running;
});

test('work tabs that are not to be in front any more go to the background at once', async () => {
  fresh();
  loading();
  const running = start('itch', { showWorkerTabs: true, tabs: 'single' });
  await until(() => browser.tabs.size === 1);
  const [first] = browser.tabs.values();
  await choose({ showWorkerTabs: false });
  await until(() => browser.tabs.size === 1 && !browser.tabs.has(first.id));
  const [second] = browser.tabs.values();
  assert.deepEqual([first.active, second.active, second.groupId], [true, false, -1]);
  await tell('ui:stop');
  await running;
});
