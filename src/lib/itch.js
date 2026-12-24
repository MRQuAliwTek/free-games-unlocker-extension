// itch.io: what a 100% discount makes free for a while and its developer lets
// one keep. The lists of sales are read page by page, as far as a run needs
// them, and every game is added on its own page. Games that are always free can
// only be downloaded there, so both modes do the same here.

import { ITCH, PLATFORM_NAMES, ST } from './constants.js';
import { addLog, read, write, setAccountName, clearAttention } from './storage.js';
import { execInTab, navigate, storePageInfo, TabClosedError } from './browser.js';
import { requireLogin, requireCheck } from './attention.js';
import { openLedger, newSummary } from './ledger.js';
import { pageFetch, itchPageInfo, itchClaim } from './page-functions.js';
import { parseSales } from './itch-parse.js';
import { sleep, jitter, errorMessage } from './util.js';
import { t } from './i18n.js';

const MAX_ERRORS = 3; // in a row

export async function runItch(ctx) {
  const max = ctx.settings.itch.maxClaimsPerRun;
  const summary = newSummary();
  const stopFor = async (what, ask) => {
    await ask(ctx);
    summary.stopped = what;
    return summary;
  };

  ctx.setPhase(t('phase.openingStore'));
  const tabId = await ctx.openTab(ITCH.HOME);
  try {
    const info = await storePageInfo(ctx, tabId, itchPageInfo);
    if (!info) {
      summary.stopped = 'unreachable';
      return summary;
    }
    if (info.challenge) return await stopFor('challenge', requireCheck);
    await setAccountName('itch', info.accountName);

    const ledger = await openLedger('itch', summary);
    const open = (games) => games.filter((g) => ledger.due(g.key, { giveaway: true }));
    // While signed out, one page is enough for the popup to show something.
    const games = await findGames(ctx, tabId, info.loggedIn ? { pages: ITCH.PAGES_PER_RUN, enough: (found) => open(found).length >= max } : { pages: 1 });
    if (!info.loggedIn) return await stopFor('login', requireLogin);
    await clearAttention('itch');

    let errors = 0;
    for (const game of open(games)) {
      if (ctx.cancelled || summary.claimed.length >= max) break;
      ctx.setPhase(game.title);
      const { state, message } = await claim(tabId, game);
      errors = state === 'failed' ? errors + 1 : 0;
      if (state === 'claimed') await ledger.added(game);
      else if (state === 'owned') await ledger.owned(game);
      else if (state === 'download') await ledger.note(game, ST.UNAVAILABLE); // free, but nothing to keep
      else if (state === 'login') return await stopFor('auth', requireLogin);
      else await ledger.failed(game, message || t('common.notConfirmed', { name: PLATFORM_NAMES.itch }));
      if (errors === MAX_ERRORS) {
        await addLog('warn', 'itch', t('log.tooManyErrors', { name: PLATFORM_NAMES.itch }));
        summary.stopped = 'errors';
        break;
      }
      await sleep(jitter(2500, 5000));
    }
    if (ctx.cancelled) summary.stopped = 'cancelled';
    const left = open(games).length;
    if (left) summary.remaining = left;
    return summary;
  } finally {
    await ctx.closeTab(tabId);
  }
}

async function claim(tabId, game) {
  try {
    await navigate(tabId, game.url);
    return await execInTab(tabId, itchClaim, [], 'ISOLATED');
  } catch (e) {
    if (e instanceof TabClosedError) throw e;
    return { state: 'failed', message: errorMessage(e) };
  }
}

// What is free right now, as far as the lists have been read, with what ends
// first in front. A run reads on where the last one stopped, until there is
// enough to do; a list that has been read to its end is due again a day later.
async function findGames(ctx, tabId, { pages, enough = () => false }) {
  const scan = await read('itch:scan', {}); // list -> { page, doneAt }
  let games = (await read('itch:giveaways', { items: [] })).items.filter((g) => !g.endDate || g.endDate > Date.now());
  let left = pages;

  for (const list of ctx.settings.itch.others ? [...ITCH.GAMES, ...ITCH.OTHERS] : ITCH.GAMES) {
    let { page = 1, doneAt = 0 } = scan[list] || {};
    while ((page > 1 || Date.now() - doneAt > ITCH.RESCAN_MS) && left > 0 && !ctx.cancelled && !enough(games)) {
      left -= 1;
      ctx.setPhase(t('phase.collecting'));
      const r = await execInTab(tabId, pageFetch, [`/${list}/on-sale.xml?page=${page}`, { maxText: 1e6 }]);
      const sales = r && r.ok ? parseSales(r.text) : null;
      const atEnd = sales ? !sales.count : !!r && r.status === 404 && page > 1;
      if (!sales && !atEnd) {
        await addLog('warn', 'itch', t('log.pageNotLoaded', { name: PLATFORM_NAMES.itch, what: `HTTP ${r ? r.status : '?'}` }));
        return games;
      }
      if (atEnd) [page, doneAt] = [1, Date.now()];
      else {
        const keys = new Set(sales.free.map((g) => g.key));
        games = [...games.filter((g) => !keys.has(g.key)), ...sales.free].sort((a, b) => (a.endDate || Infinity) - (b.endDate || Infinity));
        page += 1;
      }
      scan[list] = { page, doneAt };
      await write('itch:giveaways', { fetchedAt: Date.now(), items: games });
      await write('itch:scan', scan);
      await sleep(jitter(400, 900));
    }
  }
  return games;
}
