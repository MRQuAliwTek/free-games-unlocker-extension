// Signing in, at every store: the extension notices it and goes on by itself. It
// does not ask for it as long as the store can renew the session, nor because
// the network is missing. The real service worker runs here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browser, local, session, fresh, requests, asked, load, until } from './fixtures/browser.mjs';
import { HOSTS, everywhere } from './fixtures/stores.mjs';
import { run, start, tell, logged } from './fixtures/run.mjs';
import { PLATFORMS, PLATFORM_NAMES } from '../src/lib/constants.js';
import { store as epic } from '../src/lib/epic.js';
import { store as fab } from '../src/lib/fab.js';
import { store as steam } from '../src/lib/steam.js';
import { store as gog } from '../src/lib/gog.js';
import { store as indiegala } from '../src/lib/indiegala.js';
import { store as prime } from '../src/lib/prime.js';
import { store as itch } from '../src/lib/itch.js';

await import('../src/background.js');

const STORES = { epic, fab, steam, gog, indiegala, prime, itch };
const IN_USE = Object.keys(STORES);

// Where the user signs in, and where that leads to.
const FORM = {
  epic: 'https://www.epicgames.com/id/login',
  fab: 'https://www.epicgames.com/id/login',
  steam: 'https://store.steampowered.com/login/',
  gog: 'https://www.gog.com/en/#openlogin',
  indiegala: 'https://www.indiegala.com/login',
  prime: 'https://luna.amazon.com/claims/home',
  itch: 'https://itch.io/login',
};
const END = {
  epic: 'https://store.epicgames.com/free-games?lang=en-US',
  fab: 'https://www.fab.com/',
  steam: 'https://store.steampowered.com/',
  gog: 'https://www.gog.com/en/',
  indiegala: 'https://www.indiegala.com/library',
  prime: 'https://luna.amazon.com/claims/home',
  itch: 'https://itch.io/my-feed',
};
const WEEKLY = { fetchedAt: 1, current: [{ title: 'Game', key: 'ns:a', offer: ['ns', 'a'] }], upcoming: [] };

// sessions: the stores where the user is signed in. accounts: those that the
// sign-in page leads straight back to, as the user is signed in to the account.
// sent: whether the browser sends the session along when there is no tab.
let sessions;
let accounts;
function begin({ signedInTo = [], withAccount = [], sent = true, ...more } = {}) {
  fresh({ 'epic:weekly': WEEKLY, consent: { at: 1, stores: PLATFORMS } });
  sessions = new Set(signedInTo);
  accounts = new Set(withAccount);
  everywhere((p, { inTab }) => sessions.has(p) && (sent || inTab), {
    leadsTo: (url) => {
      const p = IN_USE.find((s) => [STORES[s].login, STORES[s].renew].includes(url));
      if (!p) return url;
      if (!accounts.has(p)) return FORM[p];
      sessions.add(p);
      return END[p];
    },
    ...more,
  });
}
const card = (p) => (local.data.attention || {})[p] || null;
const kind = (p) => (card(p) ? card(p).kind : null);
const access = (p) => local.data[`${p}:access`] || {};
const runs = () => logged(/^Run finished/);
async function settled() {
  for (let turns = 0; turns < 50; turns += 1) await new Promise(setImmediate);
}
// When this many runs are over, and nothing goes on after that.
async function again(n) {
  await until(() => runs() === n);
  await settled();
  assert.deepEqual([runs(), local.data.run.running], [n, false]);
}

// The store asks for a sign-in, and the user goes to the page for it.
async function askedFor(p, settings) {
  assert.deepEqual([(await run(p, settings)).stopped, kind(p)], ['login', 'login'], p);
  return goToSignIn(p);
}
async function goToSignIn(p) {
  await tell('ui:openAttention', { platform: p });
  const tab = [...browser.tabs.values()].at(-1);
  await until(() => tab.status === 'complete');
  return tab;
}
function signIn(p) {
  sessions.add(p);
  accounts.add(p);
}

test('every store goes on by itself once the user has signed in', async () => {
  for (const p of IN_USE) {
    begin();
    const tab = await askedFor(p);
    assert.deepEqual([tab.url, tab.active, [...browser.notifications.keys()]], [FORM[p], true, ['fgu-login']]);
    signIn(p);
    load(tab.id, END[p]);
    await again(2);
    assert.deepEqual([card(p), local.data.run.lastReason, logged(new RegExp(`^Run started \\(signed in\\): ${PLATFORM_NAMES[p]}`))], [null, 'signin', 1], p);
    assert.deepEqual([[...browser.tabs.keys()], [...browser.notifications]], [[tab.id], []], 'the tab is left to the user');
  }
});

test('a sign-in page that leads straight back is enough', async () => {
  for (const p of IN_USE) {
    begin();
    await run(p);
    accounts.add(p); // since then, for example at another store
    await tell('ui:openAttention', { platform: p });
    await again(2);
    assert.deepEqual([card(p), browser.opened.at(-1)], [null, STORES[p].login], p);
  }
});

test('a session that has ended is renewed without the user, where the store does that', async () => {
  for (const p of IN_USE) {
    begin({ withAccount: [p] });
    const { stopped } = await run(p);
    if (!STORES[p].renew) {
      assert.deepEqual(browser.opened, [STORES[p].home], `${p}: no other page is opened`);
      continue;
    }
    assert.deepEqual([stopped, card(p), browser.notified], [null, null, []], p);
    assert.deepEqual([browser.created, browser.opened], [[STORES[p].home], [STORES[p].home, STORES[p].renew]], 'in the tab that is there');
    assert.equal(logged(/the session had ended and was renewed by itself/), 1);
    await run(p);
    assert.deepEqual(browser.created, [], 'after that no tab is needed');

    // Being signed out once does not mean that for ever.
    begin();
    await run(p);
    signIn(p);
    await run(p);
    assert.equal(card(p), null, 'the run has seen it itself');
    sessions.delete(p);
    assert.deepEqual([(await run(p)).stopped, card(p)], [null, null]);
  }
  assert.deepEqual(IN_USE.filter((p) => STORES[p].renew), ['epic', 'steam', 'gog']);
});

test('the page for that is closed when it wants something from the user', async () => {
  for (const p of ['epic', 'steam', 'gog']) {
    begin();
    assert.deepEqual([(await run(p)).stopped, kind(p)], ['login', 'login'], p); // which leaves no tab open
    assert.deepEqual(browser.opened, [STORES[p].home, STORES[p].renew]);
    await run(p);
    assert.deepEqual(browser.created, [], 'and not opened again for a while');
    await run(p, {}, 'manual');
    assert.equal(browser.created.length, 1, 'unless the user starts the run');

    // In front of the user a form would come and go.
    for (const [settings, renews] of [[{ showWorkerTabs: true }, false], [{ showWorkerTabs: true, background: true }, true]]) {
      begin();
      await run(p, settings);
      assert.equal(browser.opened.includes(STORES[p].renew), renews);
    }
  }
});

/* ----------------------------- the network ----------------------------- */

// Nothing answers until then, and a tab shows the error page of the browser.
const offline = (seconds, more) => {
  const until = Date.now() + seconds * 1000;
  const missing = () => Date.now() < until;
  return {
    answer: () => {
      if (missing()) throw new TypeError('Failed to fetch');
    },
    arrived: (tab) => (tab.failed = missing()),
    ...more,
  };
};

test('a run that starts before the network is back waits for it', async () => {
  for (const p of IN_USE) {
    begin({ signedInTo: [p], ...offline(33) });
    assert.equal((await run(p)).stopped, null, p);
    assert.deepEqual([card(p), browser.created, access(p)], [null, [], {}], 'as if nothing had been');
    if (p === 'epic') assert.ok(local.data['epic:weekly'].fetchedAt > 1, 'this week’s games, too');
  }
});

test('without a network nobody is taken for signed out', async () => {
  for (const p of IN_USE) {
    begin({ signedInTo: [p], ...offline(Infinity) });
    assert.equal((await run(p)).stopped, 'unreachable', p);
    assert.deepEqual([card(p), browser.notified, access(p)], [null, [], {}], 'and nothing is learned from it');
  }

  // Epic's page comes from the cache of the browser and cannot find out who is
  // signed in.
  begin({ signedInTo: ['epic'], ...offline(Infinity, { arrived: () => {}, page: () => ({ querySelector: () => ({ getAttribute: () => 'false' }) }) }) });
  assert.equal((await run('epic')).stopped, 'unreachable');
  assert.equal(card('epic'), null);

  // Something keeps the requests of the extension itself back, and only those.
  for (const p of IN_USE) {
    begin({
      signedInTo: [p],
      answer: ({ inTab, method }) => {
        if (!inTab && method !== 'HEAD') throw new TypeError('Failed to fetch');
      },
    });
    assert.deepEqual([(await run(p)).stopped, card(p), browser.created.length, access(p)], [null, null, 1, {}], p);
  }
});

/* -------------------------- wherever they like ------------------------- */

test('the user can sign in on their own, and the popup looks again, too', async () => {
  for (const p of IN_USE) {
    begin();
    await run(p);
    signIn(p);
    // The extension knows nothing about the site where IndieGala keeps the account.
    await chrome.tabs.create({ url: p === 'indiegala' ? STORES[p].home : END[p] });
    await again(2);
    assert.deepEqual([card(p), browser.tabs.size], [null, 1], p);

    begin();
    await run(p);
    signIn(p);
    await tell('ui:seen');
    await again(2);
    assert.equal(card(p), null, p);
  }
});

test('closing the tab where the user has signed in counts as well', async () => {
  for (const p of IN_USE) {
    begin();
    const tab = await askedFor(p);
    signIn(p); // without another page
    await chrome.tabs.remove(tab.id);
    await again(2);
    assert.equal(card(p), null, p);
  }
});

test('some browsers only let a store know it in a tab', async () => {
  for (const p of IN_USE) {
    begin({ sent: false });
    const tab = await askedFor(p);
    await start(p); // which still finds nobody signed in
    signIn(p);
    await load(tab.id, END[p]);
    // The extension sees nothing of the page where IndieGala's sign-in ends.
    if (p === 'indiegala') await tell('ui:runNow', { platform: p });
    await again(3);
    assert.equal(card(p), null, p);
    assert.ok(access(p).lookInTab, 'and it keeps that in mind');
  }

  // The first run after a visit to the sign-in page looks in a tab again.
  begin({ sent: false });
  const tab = await askedFor('indiegala');
  signIn('indiegala');
  await load(tab.id, END.indiegala);
  await start('indiegala');
  assert.equal(card('indiegala'), null);
});

test('a store can take a moment until it knows who has signed in', async () => {
  begin();
  await run('steam');
  requests.length = 0;
  everywhere((p) => sessions.has(p), { answer: () => void (requests.length === 2 && sessions.add('steam')) });
  await chrome.tabs.create({ url: END.steam });
  await again(2);
  assert.equal(card('steam'), null);
});

test('pages that load while nobody has signed in start nothing', async () => {
  for (const p of IN_USE) {
    begin();
    const tab = await askedFor(p);
    requests.length = 0;
    for (const url of [FORM[p], STORES[p].home, FORM[p]]) await load(tab.id, url);
    await load(tab.id, 'https://example.com/');
    await chrome.tabs.remove(tab.id);
    await tell('ui:seen');
    assert.deepEqual([runs(), kind(p), browser.tabs.size], [1, 'login', 0], p);
    assert.ok(requests.length <= 6 * 8, `${p}: ${requests.length} requests`);
  }
});

test('the store is not asked more often than needed', async () => {
  begin();
  const tab = await askedFor('steam');
  await settled();
  requests.length = 0;
  for (const change of [{ status: 'loading' }, { title: 'Sign In' }, { favIconUrl: 'https://store.steampowered.com/favicon.ico' }]) await chrome.tabs.onUpdated.fire(tab.id, change, { ...tab });
  assert.deepEqual(requests, [], 'only pages that have loaded count');
  await Promise.all(Array.from({ length: 5 }, () => load(tab.id, FORM.steam)));
  assert.ok(requests.length <= 6, `${requests.length} requests for five pages at once`);
  await chrome.tabs.remove(tab.id);

  await run('steam', {}, 'manual');
  requests.length = 0;
  await settled();
  assert.deepEqual(requests, [], 'the tabs of the extension itself do not count');
});

test('the pages that load are followed only as long as a store waits', async () => {
  const { onUpdated } = chrome.tabs;
  begin();
  await run('gog');
  await run('itch');
  assert.deepEqual([onUpdated.hasListeners(), [...browser.notifications.keys()]], [true, ['fgu-login']]);
  signIn('gog');
  await chrome.tabs.create({ url: END.gog });
  await again(3);
  assert.deepEqual([onUpdated.hasListeners(), browser.notifications.size], [true, 1], 'itch.io still does');
  await tell('ui:dismissAttention', { platform: 'itch' });
  assert.deepEqual([onUpdated.hasListeners(), browser.notifications.size], [false, 0]);

  // What the user has done elsewhere is none of its business.
  requests.length = 0;
  await chrome.tabs.create({ url: END.itch });
  await tell('ui:seen');
  assert.deepEqual([requests, runs()], [[], 3]);
});

/* ------------------------------ at any time ---------------------------- */

test('a sign-in while the store is at work is noticed when it is done', async () => {
  begin();
  await run('fab');
  let answer; // is on its way, and has been true when the store sent it
  everywhere((p) => sessions.has(p), { answer: ({ path, inTab }) => path === '/i/users/me' && inTab && !answer && new Promise((resolve) => (answer = () => resolve([401, {}]))) });
  requests.length = 0;
  const running = start('fab', {}, 'manual');
  await until(() => answer);
  signIn('fab');
  await chrome.tabs.create({ url: END.fab });
  await until(() => [...browser.tabs.values()].every((tab) => tab.status === 'complete'));
  assert.deepEqual([runs(), asked(/users\/me/).length], [1, 2], 'it does not get in the way');
  answer();
  assert.equal((await running).results.fab.stopped, 'login');
  await again(3);
  assert.deepEqual([card('fab'), local.data.run.lastReason], [null, 'signin']);
});

test('a sign-in while the store is being asked is noticed, too', async () => {
  begin();
  await run('gog');
  let answer; // is on its way, as above
  everywhere((p) => sessions.has(p), { answer: ({ path }) => path === '/userData.json' && !answer && new Promise((resolve) => (answer = () => resolve([200, { isLoggedIn: false }]))) });
  await tell('ui:seen');
  await until(() => answer);
  signIn('gog');
  await chrome.tabs.create({ url: END.gog });
  await settled();
  assert.deepEqual([runs(), kind('gog')], [1, 'login']);
  answer();
  await again(2);
  assert.equal(card('gog'), null);
});

test('while everything is paused nothing starts, but "Resume" knows about it', async () => {
  begin();
  const tab = await askedFor('gog');
  await tell('ui:pause');
  signIn('gog');
  await load(tab.id, END.gog);
  await until(() => !card('gog'));
  await until(() => local.data.state.paused.length);
  assert.deepEqual([runs(), local.data.state.paused], [1, ['gog']]);
  await tell('ui:resume');
  await again(2);
  assert.deepEqual([card('gog'), logged(/^Run started \(started by you\): GOG/)], [null, 1]);
});

/* ---------------------- what else the user has to do ------------------- */

test('a check of the browser is noticed in the tab that was opened for it', async () => {
  const CHECK = [403, '<html>Just a moment</html>', { 'cf-mitigated': 'challenge' }];
  for (const p of IN_USE) {
    let checking = true;
    const check = { answer: ({ url }) => checking && url.host === HOSTS[p] && CHECK };
    if (p === 'epic') check.page = () => (checking ? { title: 'Just a moment...' } : { querySelector: () => ({ getAttribute: () => 'true' }) });
    begin({ signedInTo: [p], ...check });
    const ask = async (n) => {
      checking = true;
      assert.equal((await run(p, { [p]: {} }, 'manual')).stopped, 'challenge', p);
      assert.deepEqual([runs(), kind(p), [...browser.notifications.keys()]], [n, 'challenge', [`fgu-attn-${p}`]]);
      return goToSignIn(p);
    };

    let tab = await ask(1);
    assert.equal(tab.url, STORES[p].home);
    assert.deepEqual(asked(/^HEAD/), [], 'an answer like that shows that the network is there');
    await load(tab.id, STORES[p].home);
    assert.deepEqual([runs(), kind(p)], [1, 'challenge'], 'it has not let the user through yet');
    checking = false;
    await load(tab.id, STORES[p].home);
    await again(2);
    assert.deepEqual([card(p), logged(/^Run started \(after your visit to the site\)/), browser.notifications.size], [null, 1, 0], p);
    await chrome.tabs.remove(tab.id);
    assert.equal(runs(), 2);

    tab = await ask(3);
    await chrome.tabs.remove(tab.id);
    checking = false;
    await again(4);
    assert.equal(card(p), null);
  }
});

test('what only the user knows about counts once they close the page', async () => {
  for (const waiting of [{ kind: 'terms', key: 'attn.fab.terms' }, { kind: 'link', key: 'attn.prime.link', url: 'https://luna.amazon.com/claims/x' }]) {
    const p = waiting.kind === 'terms' ? 'fab' : 'prime';
    begin({ signedInTo: [p] });
    await local.set({ attention: { [p]: waiting } });
    const tab = await goToSignIn(p);
    assert.equal(tab.url, waiting.url || STORES[p].home);
    await load(tab.id, STORES[p].home);
    assert.deepEqual([runs(), kind(p)], [0, waiting.kind]);
    await chrome.tabs.remove(tab.id);
    await again(1);
    assert.deepEqual([card(p), local.data.run.lastReason], [null, 'visit']);
  }

  // Whether a checkout still wants something only shows in the next one.
  begin({ signedInTo: ['epic'] });
  await local.set({ attention: { epic: { kind: 'captcha', key: 'attn.captcha' } } });
  await chrome.tabs.remove((await goToSignIn('epic')).id);
  await settled();
  assert.deepEqual([runs(), kind('epic')], [0, 'captcha']);
});

test('a window that is closed starts nothing', async () => {
  begin({ signedInTo: ['fab'] });
  await local.set({ attention: { fab: { kind: 'terms', key: 'attn.fab.terms' } } });
  const tab = await goToSignIn('fab');
  browser.tabs.delete(tab.id);
  await chrome.tabs.onRemoved.fire(tab.id, { windowId: 1, isWindowClosing: true });
  assert.deepEqual([kind('fab'), local.data.run, session.data], ['terms', undefined, {}]);
});

test('the checkout wants a sign-in of its own, which is done when the tab is back at the store', async () => {
  for (const p of ['epic', 'fab']) {
    begin({ signedInTo: [p] });
    const waiting = { [p]: { kind: 'account', key: 'attn.login', params: { name: p } } };
    await local.set({ attention: waiting });
    await chrome.tabs.create({ url: END[p] }); // the store says all the time that the user is signed in
    await tell('ui:seen');
    await settled();
    assert.deepEqual([kind(p), local.data.run], ['account', undefined]);

    tell('ui:openAttention', { platform: p });
    await until(() => [...browser.tabs.values()].at(-1).status === 'loading');
    await tell('ui:seen'); // Fab's sign-in starts at an address of Fab
    await settled();
    let tab = [...browser.tabs.values()].at(-1);
    assert.deepEqual([tab.url, tab.status, kind(p)], [FORM[p], 'complete', 'account'], p);
    await load(tab.id, END[p]);
    await again(1);
    assert.deepEqual([card(p), local.data.run.lastReason], [null, 'signin']);

    // If that has not helped, the same tab is not good for another try.
    await local.set({ attention: waiting });
    await load(tab.id, END[p]);
    await chrome.tabs.remove(tab.id);
    await settled();
    assert.deepEqual([runs(), kind(p)], [1, 'account']);

    tab = await goToSignIn(p);
    await chrome.tabs.remove(tab.id); // wherever it was
    await again(2);
    assert.equal(card(p), null);
  }
});

test('the links of the settings page lead to the same pages', () => {
  const html = readFileSync(new URL('../ui/options.html', import.meta.url), 'utf8');
  const links = [...html.matchAll(/<a class="btn" data-platform="(\w+)" href="([^"]+)"/g)].map(([, p, href]) => [p, href.replaceAll('&amp;', '&')]);
  assert.deepEqual(links, IN_USE.map((p) => [p, STORES[p].login || STORES[p].home]));
});

test('a sign-in from the settings page is noticed as well', async () => {
  for (const p of IN_USE) {
    begin();
    await run(p);
    await tell('ui:signIn', { platform: p });
    const tab = [...browser.tabs.values()].at(-1);
    await until(() => tab.status === 'complete');
    assert.equal(tab.url, FORM[p], p);
    signIn(p);
    await chrome.tabs.remove(tab.id);
    await again(2);
    assert.equal(card(p), null, p);
  }
});
