// IndieGala: the games on its freebies page. Each one is added with the request
// that the "Add to library" button of its page makes. IndieGala has no other
// permanently free games, so both modes do the same here.

import { INDIEGALA } from './constants.js';
import { write } from './storage.js';
import { endStep } from './attention.js';
import { openLedger } from './ledger.js';
import { visitStore, readPage } from './site.js';
import { parseFreebies, addUrl, classifyAdd, PRODUCT_ID } from './indiegala-parse.js';
import { jitter } from './util.js';
import { t } from './i18n.js';

export const store = {
  home: INDIEGALA.HOME,
  login: INDIEGALA.LOGIN_PAGE,
  look: (api) => readPage(api, INDIEGALA.HOME, parseFreebies),
};

export const runIndiegala = (ctx) =>
  visitStore(ctx, store, async (site, summary) => {
    const { games, loggedIn } = site.info;
    await write('indiegala:giveaways', { fetchedAt: Date.now(), items: games });
    if (!loggedIn) return endStep(ctx, 'login');

    const ledger = await openLedger('indiegala', summary);
    for (const game of games) {
      if (ledger.has(game.key) || !ledger.due(game.key, { giveaway: true })) continue;
      ctx.setPhase(game.title);
      const answer = await site.claim((api) => add(api, game, site.info.token));
      const why = await endStep(ctx, answer.kind);
      if (why) return why;
      if (answer.kind === 'ok') await ledger.added(game);
      else if (answer.kind === 'owned') await ledger.owned(game);
      else await ledger.failed(game, answer.message);
      await ctx.sleep(jitter(2000, 4000));
    }
    return null;
  });

// token: the one in the page. The site keeps it in a cookie, too, and that one
// counts: its pages can come from a cache, with the token of somebody else.
async function add(api, game, token) {
  const { found } = await api(game.url, { grab: { id: PRODUCT_ID } });
  const id = (found && found.id) || game.id;
  if (!id) return { kind: 'failed', message: t('indiegala.noId') };
  const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRFToken': token };
  return classifyAdd(await api(addUrl(id, game.key), { method: 'POST', headers, csrfCookie: INDIEGALA.CSRF_COOKIE }));
}
