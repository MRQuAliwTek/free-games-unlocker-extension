// Translations. The service worker and the extension pages each keep their own
// current language (set from settings.language; 'auto' = the browser's UI
// language). Missing keys fall back to English, then to the key itself.

import tr from '../i18n/tr.js';
import en from '../i18n/en.js';
import de from '../i18n/de.js';
import fr from '../i18n/fr.js';
import es from '../i18n/es.js';
import it from '../i18n/it.js';
import pt from '../i18n/pt.js';
import ru from '../i18n/ru.js';
import pl from '../i18n/pl.js';
import ja from '../i18n/ja.js';
import ko from '../i18n/ko.js';
import zh from '../i18n/zh.js';

// Native names; `locale` is used for dates and relative times.
export const LANGUAGES = [
  { code: 'tr', name: 'Türkçe', locale: 'tr-TR' },
  { code: 'en', name: 'English', locale: 'en-US' },
  { code: 'de', name: 'Deutsch', locale: 'de-DE' },
  { code: 'fr', name: 'Français', locale: 'fr-FR' },
  { code: 'es', name: 'Español', locale: 'es-ES' },
  { code: 'it', name: 'Italiano', locale: 'it-IT' },
  { code: 'pt', name: 'Português (Brasil)', locale: 'pt-BR' },
  { code: 'ru', name: 'Русский', locale: 'ru-RU' },
  { code: 'pl', name: 'Polski', locale: 'pl-PL' },
  { code: 'ja', name: '日本語', locale: 'ja-JP' },
  { code: 'ko', name: '한국어', locale: 'ko-KR' },
  { code: 'zh', name: '简体中文', locale: 'zh-CN' },
];

export const DICTIONARIES = { tr, en, de, fr, es, it, pt, ru, pl, ja, ko, zh };
export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code);

let current = 'en';

// settings.language ('auto' or a code) + the browser UI language -> a code.
export function resolveLanguage(setting, uiLanguage) {
  if (setting && setting !== 'auto' && DICTIONARIES[setting]) return setting;
  const lang = String(uiLanguage || 'en').toLowerCase().replace('_', '-');
  const base = lang.split('-')[0];
  return DICTIONARIES[base] ? base : 'en';
}

export function browserLanguage() {
  try {
    return chrome.i18n.getUILanguage();
  } catch {
    return (globalThis.navigator && globalThis.navigator.language) || 'en';
  }
}

export function setLanguage(code) {
  current = DICTIONARIES[code] ? code : 'en';
  return current;
}

// Applies settings.language; returns the code in use.
export function applyLanguageSetting(setting) {
  return setLanguage(resolveLanguage(setting, browserLanguage()));
}

export function getLanguage() {
  return current;
}

export function localeTag(code = current) {
  const l = LANGUAGES.find((x) => x.code === code);
  return l ? l.locale : 'en-US';
}

export function t(key, params) {
  const s = (DICTIONARIES[current] && DICTIONARIES[current][key]) ?? en[key] ?? key;
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (params[k] === undefined || params[k] === null ? m : String(params[k])));
}

// Extension pages: fills elements marked with data-i18n (text),
// data-i18n-title, data-i18n-aria (aria-label) and data-i18n-placeholder.
export function translateDom(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
  if (root.documentElement) root.documentElement.lang = current;
}
