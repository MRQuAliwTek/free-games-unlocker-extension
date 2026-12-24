// IndieGala: the games on its freebies page. Each one is added with the request
// that the "Add to library" button of its page makes, inside a tab of
// freebies.indiegala.com. IndieGala has no other permanently free games, so
// both modes do the same here.

import { INDIEGALA, PLATFORM_NAMES } from './constants.js';
import { addLog, write, clearAttention } from './storage.js';
import { execInTab } from './browser.js';
import { requireLogin, requireCheck } from './attention.js';
import { openLedger, newSummary } from './ledger.js';
import { pageFetch, indiegalaPageInfo } from './page-functions.js';
import { parseFreebies, addUrl, classifyAdd, PRODUCT_ID } from './indiegala-parse.js';
import { sleep, jitter } from './util.js';
import { t } from './i18n.js';

const FORM_TOKEN = { selector: 'input[name="csrfmiddlewaretoken"]' };
const POST = {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
  tokenHeaders: { 'X-CSRFToken': FORM_TOKEN, 'X-CSRF-Token': FORM_TOKEN },
};

export async function runIndiegala(ctx) {
  const summary = newSummary();
  const stopFor = async (what, ask) => {
    await ask(ctx);
    summary.stopped = what;
    return summary;
  };

  ctx.setPhase(t('phase.openingStore'));
  const tabId = await ctx.openTab(INDIEGALA.HOME);
  try {
    const api = (url, opts) => execInTab(tabId, pageFetch, [url, opts || {}]);
    const info = await execInTab(tabId, indiegalaPageInfo, [15000]).catch(() => null);
    if (info && info.challenge) return await stopFor('challenge', requireCheck);
    if (!info || !info.loaded) {
      const what = info ? `“${info.title || t('common.untitled')}”` : t('common.scriptFailed');
      await addLog('warn', 'indiegala', t('log.pageNotLoaded', { name: PLATFORM_NAMES.indiegala, what }));
      summary.stopped = 'unreachable';
      return summary;
    }
    const games = parseFreebies(info.cards);
    await write('indiegala:giveaways', { fetchedAt: Date.now(), items: games });
    if (!info.loggedIn) return await stopFor('login', requireLogin);
    await clearAttention('indiegala');

    const ledger = await openLedger('indiegala', summary);
    for (const game of games) {
      if (ctx.cancelled) break;
      if (ledger.has(game.key) || !ledger.due(game.key, { giveaway: true })) continue;
      ctx.setPhase(game.title);
      const page = await api(game.url, { grab: { id: PRODUCT_ID } });
      const id = (page && page.found && page.found.id) || game.id;
      const answer = id ? classifyAdd(await api(addUrl(id, game.key), POST)) : { kind: 'failed', message: t('indiegala.noId') };
      if (answer.kind === 'ok') await ledger.added(game);
      else if (answer.kind === 'owned') await ledger.owned(game);
      else if (answer.kind === 'challenge') return await stopFor('challenge', requireCheck);
      else if (answer.kind === 'auth') return await stopFor('auth', requireLogin);
      else await ledger.failed(game, answer.message);
      await sleep(jitter(2000, 4000));
    }
    if (ctx.cancelled) summary.stopped = 'cancelled';
    return summary;
  } finally {
    await ctx.closeTab(tabId);
  }
}
