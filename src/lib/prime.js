// Prime Gaming (on Amazon Luna): the games that come with a Prime membership.
// Each one is claimed with the request the "Get game" button of its page makes,
// inside a Luna tab. Amazon puts it straight into the library of the store it
// belongs to, or gives a code for that store; codes are kept for the popup
// until the user has redeemed them. Only games that the account may claim at no
// cost are asked for. No trial is started and no account is linked.

import { PRIME, PLATFORM_NAMES, ST } from './constants.js';
import { addLog, read, write, update, clearAttention } from './storage.js';
import { execInTab } from './browser.js';
import { askUser, requireLogin } from './attention.js';
import { openLedger, newSummary } from './ledger.js';
import { pageFetch, primePageInfo } from './page-functions.js';
import { OFFERS_QUERY, CLAIM_MUTATION, claimInput, parseOffers, parseClaim } from './prime-parse.js';
import { sleep, jitter } from './util.js';
import { t } from './i18n.js';

const HEADERS = { 'Client-Id': 'CarboniteApp', 'prime-gaming-language': 'en-US' };
const TOKEN = { 'csrf-token': { selector: 'input[name="csrf-key"]' } };
const CONFIRM_TRIES = 6;

export async function runPrime(ctx) {
  const summary = newSummary();
  ctx.setPhase(t('phase.openingStore'));
  const tabId = await ctx.openTab(PRIME.HOME);
  try {
    const info = await execInTab(tabId, primePageInfo, [20000]).catch(() => null);
    if (!info || !info.loaded) {
      const what = info ? `“${info.title || t('common.untitled')}”` : t('common.scriptFailed');
      await addLog('warn', 'prime', t('log.pageNotLoaded', { name: PLATFORM_NAMES.prime, what }));
      summary.stopped = 'unreachable';
      return summary;
    }
    const ask = (operationName, query, variables) => execInTab(tabId, pageFetch, ['/graphql', { method: 'POST', headers: HEADERS, tokenHeaders: TOKEN, json: { operationName, query, variables } }]);
    const list = async () => {
      const r = await ask('FreeGames', OFFERS_QUERY, { pageSize: 999 });
      return { status: r ? r.status : '?', offers: r && r.ok ? parseOffers(r.json, { host: info.host }) : null };
    };

    const { status, offers } = await list();
    if (!offers) {
      await addLog('warn', 'prime', t('prime.listFailed', { status }));
      summary.stopped = 'unreachable';
      return summary;
    }
    await write('prime:giveaways', { fetchedAt: Date.now(), member: offers.signedIn ? offers.member : null, items: offers.games.map(({ key, title, url, image, store, endDate }) => ({ key, title, url, image, store, endDate })) });
    if (!offers.signedIn) {
      await requireLogin(ctx);
      summary.stopped = 'login';
      return summary;
    }
    await clearAttention('prime', ['login']);
    if (!offers.member) {
      await addLog('info', 'prime', t('prime.noMember'));
      return summary;
    }

    const ledger = await openLedger('prime', summary);
    const taken = async (game, code) => {
      await ledger.added(game, code ? 'prime.addedCode' : game.store ? 'prime.added' : 'log.added', { store: game.store || PLATFORM_NAMES.prime });
      await keepCode(game, code);
    };
    const unlinked = [];
    for (const game of offers.games) {
      if (ctx.cancelled) break;
      const before = ledger.status(game.key);
      if (game.claimed) {
        if (before === ST.FAILED) await taken(game, game.code); // the order of an earlier run went through late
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
      const answer = await claim(ask, list, game);
      if (answer.kind === 'ok') await taken(game, answer.code);
      else if (answer.kind === 'auth') {
        await requireLogin(ctx);
        summary.stopped = 'auth';
        return summary;
      } else await ledger.failed(game, answer.message);
      await sleep(jitter(2500, 5000));
    }
    if (unlinked.length) await askForLink(ctx, unlinked);
    else if (!offers.games.some((g) => g.needsLink)) await clearAttention('prime', ['link']);
    if (ctx.cancelled) summary.stopped = 'cancelled';
    return summary;
  } finally {
    await ctx.closeTab(tabId);
  }
}

async function claim(ask, list, game) {
  const answer = parseClaim(await ask('placeOrdersDetailPage', CLAIM_MUTATION, claimInput(game.offerId)));
  if (answer.kind !== 'ok') return answer;
  // Counts only once the game's list says so itself.
  for (let i = 0; i < CONFIRM_TRIES; i += 1) {
    await sleep(2500);
    const { offers } = await list();
    const now = offers && offers.games.find((g) => g.key === game.key);
    if (now && now.claimed) return { kind: 'ok', code: answer.code || now.code };
  }
  return { kind: 'failed', message: t('common.notConfirmed', { name: PLATFORM_NAMES.prime }) };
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
