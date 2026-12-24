// Helpers shared by the popup and the options page.

import { t, localeTag } from '../src/lib/i18n.js';

export function send(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, ...payload });
}

// In the background the extension needs the tokens that Fab and IndieGala keep
// in a cookie. It may read cookies only as long as it is to run there; if it may
// not, these two stores still work in a tab.
export async function useCookies(on) {
  const cookies = { permissions: ['cookies'] };
  await (on ? chrome.permissions.request(cookies) : chrome.permissions.remove(cookies)).catch(() => {});
}

export function relTime(ts) {
  if (!ts) return '—';
  const diff = ts - Date.now();
  const abs = Math.abs(diff);
  if (abs < 45e3) return diff < 0 ? t('time.justNow') : t('time.soon');
  const rtf = new Intl.RelativeTimeFormat(localeTag(), { numeric: 'auto' });
  if (abs < 3600e3) return rtf.format(Math.round(diff / 60e3), 'minute');
  if (abs < 48 * 3600e3) return rtf.format(Math.round(diff / 3600e3), 'hour');
  return rtf.format(Math.round(diff / 864e5), 'day');
}

export function dateTime(ts) {
  if (!ts) return '';
  const time = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(time)) return '';
  return new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(time);
}

export function clock(ts) {
  return new Intl.DateTimeFormat(localeTag(), { hour: 'numeric', minute: '2-digit' }).format(ts);
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// One of the <symbol id="i-…"> drawings of the page.
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'i');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

const STATUS_LOOK = {
  claimed: ['ok', 'check'],
  owned: ['ok', 'check'],
  unavailable: ['warn', 'alert'],
  requires_base: ['warn', 'alert'],
  not_free: ['warn', 'alert'],
  failed: ['err', 'alert'],
  needs_user: ['warn', 'alert'],
  stopped: ['wait', 'clock'],
};

export const statusText = (status) => t(STATUS_LOOK[status] ? `status.${status}` : 'status.queued');

// The mark on an item's picture, with the words next to it if there is room.
export function statusMark(status, words) {
  const [look, name] = STATUS_LOOK[status] || ['wait', 'clock'];
  return el('span', { class: `mark ${look}`, title: words ? null : statusText(status) }, icon(name), words ? statusText(status) : null);
}
