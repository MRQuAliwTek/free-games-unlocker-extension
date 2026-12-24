// Prime Gaming (on Amazon Luna): the games that come with a Prime membership.
// Each one is claimed with the request the "Get game" button of its page makes.
// Amazon puts it straight into the library of the store it belongs to, or gives
// a code for that store; codes are kept for the popup until the user has
// redeemed them. Only games that the account may claim at no cost are asked
// for. No trial is started and no account is linked.

import { PRIME, PLATFORM_NAMES, ST } from './constants.js';
import { addLog, read, write, update, clearAttention } from './storage.js';
import { askUser, endStep } from './attention.js';
import { openLedger } from './ledger.js';
import { visitStore, readPage } from './site.js';
import { OFFERS_QUERY, CLAIM_MUTATION, claimInput, parseHome, parseOffers, parseClaim } from './prime-parse.js';
import { jitter } from './util.js';
import { t } from './i18n.js';

const HEADERS = { 'Client-Id': 'CarboniteApp', 'prime-gaming-language': 'en-US' };
const CONFIRM_TRIES = 6;

// Games whose order was sent, until it is known how that went. A run can be
// interrupted in between, and the next one must not order again.
const ordered = new Set();

const ask = (api, { token, origin }, operationName, query, variables) =>
  api(`${origin}/graphql`, { method: 'POST', headers: { ...HEADERS, 'csrf-token': token }, json: { operationName, query, variables } });

// The games, and whether this account can take them.
//   page: { token, host, origin } of the claims page
async function offersOf(api, page) {
  const { ok, json, status, error } = await ask(api, page, 'FreeGames', OFFERS_QUERY, { pageSize: 999 });
  const offers = ok ? parseOffers(json, page) : null;
  return offers ? { ...page, ...offers, loggedIn: offers.signedIn } : { loaded: false, status, error };
}

async function look(api) {
  const page = await readPage(api, PRIME.CLAIMS, parseHome);
  return page.loaded ? offersOf(api, page) : page;
}

export const store = { home: PRIME.HOME, login: PRIME.HOME, hosts: PRIME.HOSTS, look };

export const runPrime = (ctx) =>
  visitStore(ctx, store, async (site, summary) => {
    const { loggedIn, member, games } = site.info;
    await write('prime:giveaways', { fetchedAt: Date.now(), member: loggedIn ? member : null, items: games.map(({ key, title, url, image, store, endDate }) => ({ key, title, url, image, store, endDate })) });
    if (!loggedIn) return endStep(ctx, 'login');
    if (!member) {
      await addLog('info', 'prime', t('prime.noMember'));
      return null;
    }

    const ledger = await openLedger('prime', summary);
    const taken = async (game, code) => {
      await ledger.added(game, code ? 'prime.addedCode' : game.store ? 'prime.added' : 'log.added', { store: game.store || PLATFORM_NAMES.prime });
      await keepCode(game, code);
    };
    const unlinked = [];
    for (const game of games) {
      const before = ledger.status(game.key);
      if (game.claimed) {
        if (before === ST.FAILED) await taken(game, game.code); // the order of an earlier run went through
        else if (before === ST.CLAIMED) await keepCode(game, game.code);
        else if (before !== ST.OWNED) await ledger.owned(game);
        continue;
      }
      if (game.needsLink) {
        if (before !== ST.NEEDS_USER) unlinked.push(game); // asked once per game, not on every run
        await ledger.note(game, ST.NEEDS_USER, t('prime.needsLink', { store: game.store || '?' }));
        continue;
      }
      if (!game.canClaim) {
        if (before !== ST.UNAVAILABLE) await ledger.skipped(game, ST.UNAVAILABLE, t('why.unavailable'));
        continue;
      }
      if (!ledger.due(game.key, { giveaway: true })) continue;

      ctx.setPhase(game.title);
      const answer = await site.claim((api) => claim(ctx, api, site.info, game)).catch(async (e) => {
        // The run ends here. Whether the order went through shows in the next one.
        if (ordered.has(game.key)) await ledger.note(game, ST.FAILED, t('common.notConfirmed', { name: PLATFORM_NAMES.prime }));
        throw e;
      });
      const why = await endStep(ctx, answer.kind);
      if (why) return why;
      if (answer.kind === 'ok') await taken(game, answer.code);
      else await ledger.failed(game, answer.message);
      await ctx.sleep(jitter(2500, 5000));
    }
    if (unlinked.length) await askForLink(ctx, unlinked);
    else if (!games.some((g) => g.needsLink)) await clearAttention('prime', ['link']);
    return null;
  });

async function claim(ctx, api, page, game) {
  let done = ordered.has(game.key) && (await confirmed(ctx, api, page, game));
  let answer = { kind: 'ok' };
  if (!done) {
    ordered.add(game.key);
    answer = parseClaim(await ask(api, page, 'placeOrdersDetailPage', CLAIM_MUTATION, claimInput(game.offerId)));
    done = answer.kind === 'ok' && (await confirmed(ctx, api, page, game));
  }
  ordered.delete(game.key);
  if (answer.kind !== 'ok') return answer;
  return done ? { kind: 'ok', code: answer.code || done.code } : { kind: 'unconfirmed', message: t('common.notConfirmed', { name: PLATFORM_NAMES.prime }) };
}

// A claim only counts once the list of games says so itself -> the game there.
async function confirmed(ctx, api, page, { key }) {
  for (let i = 0; i < CONFIRM_TRIES; i += 1) {
    await ctx.sleep(2500);
    const { games = [] } = await offersOf(api, page);
    const now = games.find((g) => g.key === key);
    if (now && now.claimed) return now;
  }
  return null;
}

// Some games come as a code for another store. A code the user has marked as
// done is forgotten, but its game stays in the list so that it is not shown
// again.
function keepCode(game, code) {
  if (!code) return undefined;
  return update('prime:codes', {}, (codes) => {
    if (!codes[game.key]) codes[game.key] = { title: game.title, store: game.store, url: game.url, code, at: Date.now() };
    return codes;
  });
}

export function forgetCode(key) {
  return update('prime:codes', {}, (codes) => {
    if (codes[key]) codes[key] = { done: true, at: Date.now() };
    return codes;
  });
}

export async function openCodes() {
  const codes = await read('prime:codes', {});
  return Object.entries(codes)
    .filter(([, c]) => c && c.code && !c.done)
    .map(([key, c]) => ({ key, ...c }))
    .sort((a, b) => b.at - a.at);
}

function askForLink(ctx, games) {
  const store = [...new Set(games.map((g) => g.store || '?'))].join(', ');
  return askUser(ctx, { kind: 'link', key: 'attn.prime.link', params: { titles: games.map((g) => g.title).join(', '), store }, url: games[0].url });
}
