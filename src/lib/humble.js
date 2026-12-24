// Humble Bundle: tells the user when a game is free there for a while. The site
// does not allow automatic tools, so this store stays off until the user turns
// it on. Then its store page is opened once a day and read; the user claims the
// game themselves.

import { HUMBLE } from './constants.js';
import { read, write, clearAttention } from './storage.js';
import { storePageInfo } from './browser.js';
import { askUser } from './attention.js';
import { newSummary } from './ledger.js';
import { humblePageInfo } from './page-functions.js';
import { productsOf, freeProducts } from './humble-parse.js';
import { t } from './i18n.js';

export async function runHumble(ctx) {
  const summary = newSummary();
  const last = await read('humble:giveaways', { fetchedAt: 0, items: [] });
  if (!ctx.manual && Date.now() - last.fetchedAt < HUMBLE.LOOK_EVERY_MS) return summary;

  ctx.setPhase(t('phase.openingStore'));
  const tabId = await ctx.openTab(HUMBLE.HOME);
  try {
    const info = await storePageInfo(ctx, tabId, humblePageInfo);
    if (!info) {
      summary.stopped = 'unreachable';
      return summary;
    }
    const games = freeProducts(productsOf(info.data));
    await write('humble:giveaways', { fetchedAt: Date.now(), items: games });

    // Each game is told once.
    const known = new Set(last.items.map((g) => g.key));
    const fresh = games.filter((g) => !known.has(g.key));
    if (fresh.length || !games.length) await clearAttention('humble');
    if (fresh.length) {
      await askUser(ctx, {
        kind: 'claim',
        key: 'attn.humble.free',
        params: { titles: fresh.map((g) => g.title).join(', ') },
        url: fresh.length === 1 ? fresh[0].url : HUMBLE.HOME,
      });
    }
    return summary;
  } finally {
    await ctx.closeTab(tabId);
  }
}
