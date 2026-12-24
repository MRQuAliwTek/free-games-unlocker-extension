// itch.io: what a 100% discount makes free for a while and its developer lets
// one keep. The lists of sales are read page by page, as far as a run needs
// them, and every game is added the way its page does it. Games that are always
// free can only be downloaded there, so both modes do the same here.

import { ITCH, PLATFORM_NAMES, ST } from './constants.js';
import { addLog, read, write, setAccountName } from './storage.js';
import { navigate } from './browser.js';
import { endStep } from './attention.js';
import { openLedger } from './ledger.js';
import { visitStore, readPage } from './site.js';
import { parseHeader, parseSales, parseGame, parseDownload } from './itch-parse.js';
import { jitter } from './util.js';
import { t } from './i18n.js';

const MAX_ERRORS = 3; // in a row

const look = (api) => readPage(api, ITCH.HOME, parseHeader);

export const runItch = (ctx) =>
  visitStore(ctx, { home: ITCH.HOME, look }, async (site, summary) => {
    const max = ctx.settings.itch.maxClaimsPerRun;
    const { loggedIn, accountName } = site.info;
    await setAccountName('itch', accountName);

    const ledger = await openLedger('itch', summary);
    const open = (games) => games.filter((g) => ledger.due(g.key, { giveaway: true }));
    // While signed out, one page is enough for the popup to show something.
    const games = await findGames(ctx, site, loggedIn ? { pages: ITCH.PAGES_PER_RUN, enough: (found) => open(found).length >= max } : { pages: 1 });
    if (!loggedIn) return endStep(ctx, 'login');

    let errors = 0;
    for (const game of open(games)) {
      if (summary.claimed.length >= max) break;
      ctx.setPhase(game.title);
      const answer = await site.claim((api, tabId) => claim(api, tabId, game));
      const why = await endStep(ctx, answer.kind);
      if (why) return why;
      errors = answer.kind === 'failed' ? errors + 1 : 0;
      if (answer.kind === 'ok') await ledger.added(game);
      else if (answer.kind === 'owned') await ledger.owned(game);
      else if (answer.kind === 'download') await ledger.note(game, ST.UNAVAILABLE); // free, but nothing to keep
      else await ledger.failed(game, answer.message || t('common.notConfirmed', { name: PLATFORM_NAMES.itch }));
      if (errors === MAX_ERRORS) {
        await addLog('warn', 'itch', t('log.tooManyErrors', { name: PLATFORM_NAMES.itch }));
        return 'errors';
      }
      await ctx.sleep(jitter(2500, 5000));
    }
    const left = open(games).length;
    if (left) summary.remaining = left;
    return null;
  });

// "Download" on the page of a game leads to a page that offers to keep it.
async function claim(api, tabId, game) {
  if (tabId !== null) await navigate(tabId, game.url);
  const isOwned = async () => (await readPage(api, game.url, parseGame)).owned === true;
  const failed = (message) => ({ kind: 'failed', message });

  const page = await readPage(api, game.url, parseGame);
  if (page.owned) return { kind: 'owned' };
  const { json, status, error } = await api(`${game.url}/download_url`, { method: 'POST', urlencoded: { csrf_token: page.token || '' } });
  if (!json || typeof json.url !== 'string') return failed(json && json.errors ? String(json.errors).slice(0, 200) : error || `HTTP ${status}`);

  const onItsSite = (url) => new URL(url).origin === new URL(game.url).origin;
  const address = new URL(json.url, game.url).href;
  if (!onItsSite(address)) return failed(new URL(address).host);
  const download = await readPage(api, address, parseDownload);
  if (!download.loaded) return failed(download.error || `HTTP ${download.status}`);
  if (!download.claim) return { kind: 'download' };
  if (download.signedOut) return { kind: 'auth' };
  const target = new URL(download.claim.action, address).href;
  if (!onItsSite(target)) return failed(new URL(target).host);
  await api(target, { method: 'POST', urlencoded: download.claim.fields, redirect: 'manual' });

  // Counts only once the site says so itself: on the page of the game, or by
  // not asking for it any more on the download page.
  if (await isOwned()) return { kind: 'ok' };
  const again = await readPage(api, address, parseDownload);
  return again.loaded && !again.claim ? { kind: 'ok' } : failed();
}

// What is free right now, as far as the lists have been read, with what ends
// first in front. A run reads on where the last one stopped, until there is
// enough to do; a list that has been read to its end is due again a day later.
async function findGames(ctx, site, { pages, enough = () => false }) {
  const scan = await read('itch:scan', {}); // list -> { page, doneAt }
  let games = (await read('itch:giveaways', { items: [] })).items.filter((g) => !g.endDate || g.endDate > Date.now());
  let left = pages;

  for (const list of ctx.settings.itch.others ? [...ITCH.GAMES, ...ITCH.OTHERS] : ITCH.GAMES) {
    let { page = 1, doneAt = 0 } = scan[list] || {};
    while ((page > 1 || Date.now() - doneAt > ITCH.RESCAN_MS) && left > 0 && !enough(games)) {
      left -= 1;
      ctx.setPhase(t('phase.collecting'));
      const { ok, text, status } = await site.api(`/${list}/on-sale.xml?page=${page}`, { maxText: 1e6 });
      const sales = ok ? parseSales(text) : null;
      const atEnd = sales ? !sales.count : status === 404 && page > 1;
      if (!sales && !atEnd) {
        await addLog('warn', 'itch', t('log.pageNotLoaded', { name: PLATFORM_NAMES.itch, what: `HTTP ${status}` }));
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
      await ctx.sleep(jitter(400, 900));
    }
  }
  return games;
}
