// Words results that arrive as codes (from the checkout script or the
// checkout job manager) in the current language.

import { t } from './i18n.js';

// "captcha" / "parental PIN" / "agreement".
export function kindLabel(kind) {
  return t(`kind.${kind}`);
}

// A checkout result { status, message, detail } -> one line for the log/popup.
export function describeCheckout(res) {
  const d = res && res.detail;
  if (d && d.code) {
    let page = '';
    if (typeof d.page === 'string') {
      page = d.buttons && d.buttons.length ? t('checkout.pageShows', { buttons: d.buttons.join(' | '), page: d.page }) : t('checkout.pageText', { page: d.page });
    }
    switch (d.code) {
      case 'noButton':
      case 'noTotal':
      case 'buttonInactive':
      case 'noConfirmation': {
        const base = t(`checkout.${d.code}`) + (d.error ? ` (${d.error})` : '');
        return page ? `${base}. ${page}` : base;
      }
      case 'notFree':
        return t('checkout.notFree', { total: d.total || '' });
      case 'noScript':
        return t('checkout.noScript');
      case 'timeout':
        return t('checkout.timeout');
      case 'needsUser':
        return kindLabel(d.kind);
      default:
        break;
    }
  }
  return (res && (res.message || res.status)) || t('common.unknownError');
}
