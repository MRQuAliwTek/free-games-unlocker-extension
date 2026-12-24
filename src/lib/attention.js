// Asks the user for something that only they can do. It is shown in the popup
// and in the log and, if the settings allow it, as a notification.

import { PLATFORMS, PLATFORM_NAMES } from './constants.js';
import { addLog, read, setAttention } from './storage.js';
import { notify } from './browser.js';
import { t } from './i18n.js';

// The account to sign in with, where it has another name than the store.
const ACCOUNTS = { prime: 'Amazon' };

// The stores that wait for the user to sign in.
export async function signedOutStores() {
  const attention = await read('attention', {});
  return PLATFORMS.filter((p) => attention[p] && attention[p].kind === 'login');
}

// key, params: the text, kept as such so that the popup can show it in the
// language that is set by then. more: e.g. the page to open.
export async function askUser(ctx, { kind, key, params, ...more }) {
  const p = ctx.platform;
  const text = t(key, params);
  const before = (await read('attention', {}))[p];
  await setAttention(p, { kind, key, params, ...more });
  await addLog('warn', p, text);
  // Told once: after that the mark on the icon and the popup keep saying it.
  if (!ctx.settings.notifyOnAttention || (before && before.kind === kind)) return;
  if (kind === 'login') {
    // One notification for all stores that need a sign-in.
    const names = (await signedOutStores()).map((store) => PLATFORM_NAMES[store]).join(', ');
    await notify('fgu-login', t('notify.loginTitle', { name: names }), t('notify.loginBody'), { requireInteraction: true });
  } else {
    await notify(`fgu-attn-${p}`, t('notify.attnTitle', { name: PLATFORM_NAMES[p] }), text, { requireInteraction: true });
  }
}

export function requireLogin(ctx, key = 'attn.login') {
  return askUser(ctx, { kind: 'login', key, params: { name: ACCOUNTS[ctx.platform] || PLATFORM_NAMES[ctx.platform] } });
}

// The site's own check for browsers, which the extension never touches.
export function requireCheck(ctx) {
  return askUser(ctx, { kind: 'challenge', key: 'attn.challenge', params: { name: PLATFORM_NAMES[ctx.platform] } });
}

// Some answers of a store end its step until the user has seen to them
//   -> why, or null for all others
export async function endStep(ctx, answer) {
  if (answer === 'login' || answer === 'auth') await requireLogin(ctx);
  else if (answer === 'challenge') await requireCheck(ctx);
  else return null;
  return answer;
}
