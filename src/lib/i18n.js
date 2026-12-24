// Translations. The service worker and the extension pages each keep their own
// current language (set from settings.language; 'auto' = the browser's UI
// language). English is always at hand; the text of another language
// (src/i18n/<code>.json) is read when it is needed. Missing keys fall back to
// English, then to the key itself.

import en from '../i18n/en.js';

// Native names; `locale` is used for dates, numbers and relative times. The
// texts are written with the digits 0-9, and so are the numbers in them (latn).
export const LANGUAGES = [
  { code: 'id', name: 'Bahasa Indonesia', locale: 'id-ID' },
  { code: 'ms', name: 'Bahasa Melayu', locale: 'ms-MY' },
  { code: 'ca', name: 'Català', locale: 'ca-ES' },
  { code: 'cs', name: 'Čeština', locale: 'cs-CZ' },
  { code: 'da', name: 'Dansk', locale: 'da-DK' },
  { code: 'de', name: 'Deutsch', locale: 'de-DE' },
  { code: 'et', name: 'Eesti', locale: 'et-EE' },
  { code: 'en', name: 'English', locale: 'en-US' },
  { code: 'es', name: 'Español (España)', locale: 'es-ES' },
  { code: 'es-419', name: 'Español (Latinoamérica)', locale: 'es-419' },
  { code: 'fil', name: 'Filipino', locale: 'fil-PH' },
  { code: 'fr', name: 'Français', locale: 'fr-FR' },
  { code: 'hr', name: 'Hrvatski', locale: 'hr-HR' },
  { code: 'it', name: 'Italiano', locale: 'it-IT' },
  { code: 'lv', name: 'Latviešu', locale: 'lv-LV' },
  { code: 'lt', name: 'Lietuvių', locale: 'lt-LT' },
  { code: 'hu', name: 'Magyar', locale: 'hu-HU' },
  { code: 'nl', name: 'Nederlands', locale: 'nl-NL' },
  { code: 'no', name: 'Norsk', locale: 'nb-NO' },
  { code: 'pl', name: 'Polski', locale: 'pl-PL' },
  { code: 'pt', name: 'Português (Brasil)', locale: 'pt-BR' },
  { code: 'pt-PT', name: 'Português (Portugal)', locale: 'pt-PT' },
  { code: 'ro', name: 'Română', locale: 'ro-RO' },
  { code: 'sk', name: 'Slovenčina', locale: 'sk-SK' },
  { code: 'sl', name: 'Slovenščina', locale: 'sl-SI' },
  { code: 'fi', name: 'Suomi', locale: 'fi-FI' },
  { code: 'sv', name: 'Svenska', locale: 'sv-SE' },
  { code: 'vi', name: 'Tiếng Việt', locale: 'vi-VN' },
  { code: 'tr', name: 'Türkçe', locale: 'tr-TR' },
  { code: 'el', name: 'Ελληνικά', locale: 'el-GR' },
  { code: 'bg', name: 'Български', locale: 'bg-BG' },
  { code: 'ru', name: 'Русский', locale: 'ru-RU' },
  { code: 'sr', name: 'Српски', locale: 'sr-RS' },
  { code: 'uk', name: 'Українська', locale: 'uk-UA' },
  { code: 'he', name: 'עברית', locale: 'he-IL', rtl: true },
  { code: 'ar', name: 'العربية', locale: 'ar-EG-u-nu-latn', rtl: true },
  { code: 'fa', name: 'فارسی', locale: 'fa-IR-u-nu-latn', rtl: true },
  { code: 'hi', name: 'हिन्दी', locale: 'hi-IN' },
  { code: 'bn', name: 'বাংলা', locale: 'bn-BD-u-nu-latn' },
  { code: 'th', name: 'ไทย', locale: 'th-TH' },
  { code: 'ko', name: '한국어', locale: 'ko-KR' },
  { code: 'ja', name: '日本語', locale: 'ja-JP' },
  { code: 'zh', name: '简体中文', locale: 'zh-CN' },
  { code: 'zh-TW', name: '繁體中文', locale: 'zh-TW' },
];

export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code);
const known = (code) => LANGUAGE_CODES.includes(code);

const dictionaries = { en };
let current = 'en';

// Other names that browsers use for some of the languages.
const SAME = { iw: 'he', in: 'id', tl: 'fil', nb: 'no', nn: 'no' };

// A browser's language tag -> the code of the closest language here.
function closest(tag) {
  const [first, ...rest] = String(tag || 'en').toLowerCase().replace(/_/g, '-').split('-');
  const base = SAME[first] || first;
  // Chinese is written in two ways, Portuguese and Spanish differ by region.
  if (base === 'zh') return rest.some((x) => ['hant', 'tw', 'hk', 'mo'].includes(x)) && !rest.includes('hans') ? 'zh-TW' : 'zh';
  if (base === 'pt') return rest.length && !rest.includes('br') ? 'pt-PT' : 'pt';
  if (base === 'es') return rest.length && !rest.includes('es') ? 'es-419' : 'es';
  return known(base) ? base : 'en';
}

// settings.language ('auto' or a code) + the browser UI language -> a code.
export function resolveLanguage(setting, uiLanguage) {
  return known(setting) ? setting : closest(uiLanguage);
}

export function browserLanguage() {
  try {
    return chrome.i18n.getUILanguage();
  } catch {
    return (globalThis.navigator && globalThis.navigator.language) || 'en';
  }
}

// Switches to a language, once its texts are read; returns the code in use.
export async function setLanguage(code) {
  if (known(code) && !dictionaries[code]) {
    try {
      dictionaries[code] = await (await fetch(new URL(`../i18n/${code}.json`, import.meta.url))).json();
    } catch (e) {
      console.warn(`no texts for ${code}`, e);
    }
  }
  current = dictionaries[code] ? code : 'en';
  return current;
}

// Applies settings.language; returns the code in use.
export function applyLanguageSetting(setting) {
  return setLanguage(resolveLanguage(setting, browserLanguage()));
}

export function getLanguage() {
  return current;
}

const infoOf = (code) => LANGUAGES.find((l) => l.code === code) || LANGUAGES.find((l) => l.code === 'en');

export const localeTag = (code = current) => infoOf(code).locale;

// A name inside a text that runs from right to left keeps its own direction,
// so that its punctuation stays where it belongs.
export const isolate = (text) => (infoOf(current).rtl ? `\u2068${text}\u2069` : String(text));

// Numbers are written the way the language writes them.
const shown = (value) => (typeof value === 'number' ? value.toLocaleString(localeTag()) : isolate(value));

export function t(key, params) {
  const s = dictionaries[current][key] ?? en[key] ?? key;
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (params[k] === undefined || params[k] === null ? m : shown(params[k])));
}

// Extension pages: fills elements marked with data-i18n (text),
// data-i18n-title, data-i18n-aria (aria-label) and data-i18n-placeholder.
export function translateDom(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
  if (root.documentElement) {
    root.documentElement.lang = localeTag();
    root.documentElement.dir = infoOf(current).rtl ? 'rtl' : 'ltr';
  }
}
