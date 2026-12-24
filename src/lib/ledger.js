// What a run does with each item of a store: the item history ("<store>:items"),
// the log and the run's summary, kept together.

import { ST } from './constants.js';
import { addLog, countClaimed, read, recordItems, shouldAttempt } from './storage.js';
import { t } from './i18n.js';

// Giveaways end; a failed one is tried on every run until it failed this often.
const QUICK_RETRIES = 4;

// item: { key, title, url }
export async function openLedger(platform, summary) {
  const store = `${platform}:items`;
  const items = await read(store, {});

  const note = async (item, status, message) => {
    items[item.key] = (await recordItems(store, [{ id: item.key, title: item.title, status, message }]))[item.key];
  };

  return {
    // Whether an earlier run has seen the item, and whether it is in the library.
    knows: (key) => !!items[key],
    has: (key) => !!items[key] && (items[key].s === ST.CLAIMED || items[key].s === ST.OWNED),
    status: (key) => (items[key] ? items[key].s : null),

    // Whether the item is to be tried now.
    due(key, { giveaway = false } = {}) {
      const rec = items[key];
      if (giveaway && rec && rec.s === ST.FAILED && (rec.n || 0) < QUICK_RETRIES) return true;
      return shouldAttempt(rec);
    },

    async added(item, text = 'log.added', params = {}) {
      summary.claimed.push(item.title);
      await countClaimed(platform);
      await note(item, ST.CLAIMED);
      await addLog('success', platform, t(text, { title: item.title, ...params }), { url: item.url });
    },

    async owned(item) {
      summary.owned += 1;
      await note(item, ST.OWNED);
    },

    async skipped(item, status, reason) {
      await note(item, status, reason);
      await addLog('info', platform, t('log.skipped', { reason, title: item.title }), { url: item.url });
    },

    async failed(item, reason) {
      const why = reason || t('common.unknownError');
      summary.failed += 1;
      await note(item, ST.FAILED, why);
      await addLog('warn', platform, t('log.failed', { title: item.title, reason: why }), { url: item.url });
    },

    note,
  };
}

export const newSummary = () => ({ claimed: [], owned: 0, failed: 0, stopped: null });
