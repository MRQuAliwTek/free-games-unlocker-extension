// Small helpers without any chrome.* dependency (safe to unit test in Node).

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The result of a promise, or an error when it takes longer than that.
export function inTime(promise, ms, message) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export function jitter(min, max) {
  const lo = Math.max(0, Number(min) || 0);
  const hi = Math.max(lo, Number(max) || lo);
  return Math.round(lo + Math.random() * (hi - lo));
}

export function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// Returns a new object: `patch` merged over `base`, recursively for plain objects.
export function deepMerge(base, patch) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (!isPlainObject(patch)) return out;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    out[k] = isPlainObject(v) && isPlainObject(base?.[k]) ? deepMerge(base[k], v) : v;
  }
  return out;
}

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function parseDate(s) {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

// The address of a picture, if it is an https one on the given domain.
export function pictureUrl(url, domain) {
  try {
    const { protocol, hostname, href } = new URL(url);
    return protocol === 'https:' && (hostname === domain || hostname.endsWith(`.${domain}`)) ? href : null;
  } catch (e) {
    return null;
  }
}

export function errorMessage(e) {
  if (!e) return 'Unknown error';
  if (typeof e === 'string') return e;
  return e.message || String(e);
}

// Two-letter country code guessed from a BCP-47 language tag ("tr-TR" -> "TR").
export function countryFromLanguage(lang) {
  if (!lang || typeof lang !== 'string') return 'US';
  const parts = lang.replace('_', '-').split('-');
  if (parts[1] && /^[a-z]{2}$/i.test(parts[1])) return parts[1].toUpperCase();
  const byLang = { tr: 'TR', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', ru: 'RU', pl: 'PL', ja: 'JP', ko: 'KR', pt: 'BR', nl: 'NL', uk: 'UA', zh: 'CN', ar: 'SA', en: 'US' };
  return byLang[parts[0].toLowerCase()] || 'US';
}
