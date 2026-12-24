// Functions injected into the stores' tabs with chrome.scripting.executeScript.
// They are serialized, so each one must be completely self-contained: no
// imports, no references to outer variables. They never throw; failures are
// returned as data.

// Generic fetch executed in the page context, so cookies, the Origin/Referer
// headers and Cloudflare clearance are the site's own.
//   tokenHeaders: { header: { selector | global, prefix } } fills a header with
//     a token of the page (a form field or a variable); it stays in the page.
//   grab: { name: regular expression } returns those pieces of a long page.
//   anonymous: sends no cookies (for services that answer only such requests).
//   maxText: how much of an answer that is no JSON comes back.
export async function pageFetch(url, opts) {
  try {
    const o = opts || {};
    const headers = Object.assign({ Accept: 'application/json, text/plain, */*' }, o.headers || {});
    if (o.csrfCookie) {
      const names = Array.isArray(o.csrfCookie) ? o.csrfCookie : [o.csrfCookie];
      let token = null;
      for (const name of names) {
        const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
        if (m) {
          token = decodeURIComponent(m[1]);
          break;
        }
      }
      if (token) headers['X-CSRFToken'] = token;
      else if (o.requireCsrf) return { ok: false, status: 0, error: 'csrf_missing', json: null };
    }
    for (const name of Object.keys(o.tokenHeaders || {})) {
      const from = o.tokenHeaders[name];
      const field = from.selector && document.querySelector(from.selector);
      const token = from.global ? window[from.global] : field && field.value;
      if (typeof token !== 'string' || !token) return { ok: false, status: 0, error: 'token_missing', json: null };
      headers[name] = (from.prefix || '') + token;
    }
    let body;
    if (o.form) {
      body = new FormData();
      Object.keys(o.form).forEach((k) => body.append(k, o.form[k]));
    } else if (o.urlencoded) {
      body = new URLSearchParams(o.urlencoded); // application/x-www-form-urlencoded
    } else if (o.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(o.json);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), o.timeoutMs || 30000);
    const res = await fetch(url, {
      method: o.method || 'GET',
      headers,
      body,
      credentials: o.anonymous ? 'omit' : 'include',
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (e) {
      json = null;
    }
    // Cloudflare marks its interstitial with this header (any language). Its
    // scripts are on ordinary pages too, so they only count on a refusal.
    const challenge = res.headers.get('cf-mitigated') === 'challenge' || (json === null && !res.ok && /challenge-platform|_cf_chl_opt|cf-chl-/i.test(text));
    const found = {};
    for (const name of Object.keys(o.grab || {})) {
      const m = new RegExp(o.grab[name], 'i').exec(text);
      found[name] = m ? (m[1] || m[0]).slice(0, 200) : null;
    }
    return {
      ok: res.ok,
      status: res.status,
      retryAfter: res.headers.get('Retry-After'),
      challenge,
      json,
      text: json === null ? text.slice(0, o.maxText || 500) : null,
      found,
    };
  } catch (e) {
    return { ok: false, status: 0, error: String((e && e.message) || e), json: null };
  }
}

// fab.com page: the piece of the embedded site config around "key" (parsed by
// the caller, see namespaceFromConfig).
export function fabConfigSnippet(key) {
  try {
    const html = document.documentElement.innerHTML;
    const i = html.indexOf('"' + key + '"');
    return i === -1 ? null : html.slice(i, i + 160);
  } catch (e) {
    return null;
  }
}

// Fab listing page: presses the main button of the license box ("Hemen satın
// al" / "Buy now"), the way a person buys a limited-time free listing. Found
// by position, not by text, so it works in every site language: the first
// primary button after #license-select. Only pressed while the selected
// license shows -100%. Runs in the ISOLATED world.
export async function fabListingCta(click, waitMs) {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const ownedRx = /k[uü]t[uü]phanemde|k[uü]t[uü]phanede|in my library|view in (my )?library|in library|already own/i;
  const limit = Date.now() + (waitMs || 20000);
  let last = '';
  while (Date.now() < limit) {
    const select = document.querySelector('#license-select');
    const root = (select && select.closest('aside')) || document.querySelector('aside') || document.body;
    const sideText = norm(root ? root.innerText : '');
    last = sideText.slice(0, 160);
    if (!select && ownedRx.test(sideText)) return { state: 'owned' };
    if (select) {
      const licenseText = norm(select.innerText);
      if (!/-\s?100\s*%/.test(licenseText)) return { state: 'not_free', message: licenseText.slice(0, 120) };
      const after = Array.from(root.querySelectorAll('button, a[role="button"]')).filter(
        (b) => visible(b) && select.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      const primary = after.find((b) => /Button--primary/.test(String(b.className)) && !b.disabled && b.getAttribute('aria-disabled') !== 'true');
      if (primary) {
        const label = norm(primary.innerText).slice(0, 40);
        if (ownedRx.test(label)) return { state: 'owned' };
        if (click) primary.click();
        return { state: click ? 'clicked' : 'found', label };
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { state: 'not_found', message: last };
}

// Steam store page: session id (needed for POST requests) and login state.
export async function steamPageInfo(waitMs) {
  const limit = Date.now() + (waitMs || 15000);
  while (Date.now() < limit && !(typeof window.g_sessionID === 'string' && window.g_sessionID)) {
    await new Promise((r) => setTimeout(r, 400));
  }
  const sessionId = typeof window.g_sessionID === 'string' && window.g_sessionID ? window.g_sessionID : null;
  const accountId = Number(window.g_AccountID || 0);
  const pulldown = document.querySelector('#account_pulldown');
  return {
    storeLoaded: !!sessionId,
    loggedIn: accountId > 0 || !!pulldown,
    accountName: pulldown ? (pulldown.textContent || '').trim().slice(0, 60) : null,
    sessionId,
    title: document.title.slice(0, 80),
    url: location.href,
  };
}

// Epic store page: login state + the "Free" product links on the free games page.
export async function epicPageInfo(waitMs) {
  // Cloudflare interstitial ("Just a moment…" in any language). It is never
  // interacted with: the caller waits for the browser to finish it on its own.
  const isChallenge = () =>
    !!(window._cf_chl_opt || document.querySelector('script[src*="/cdn-cgi/challenge-platform/"], #challenge-form, #challenge-running, .cf-turnstile')) ||
    /just a moment|bir dakika|attention required|verify you are human|checking your browser/i.test(document.title);
  const limit = Date.now() + (waitMs || 15000);
  let nav = null;
  let navSeenAt = 0;
  while (Date.now() < limit) {
    if (!document.querySelector('egs-navigation') && isChallenge()) {
      return { challenge: true, loggedIn: false, navFound: false, links: [], title: document.title.slice(0, 80), url: location.href };
    }
    nav = document.querySelector('egs-navigation');
    if (nav) {
      if (!navSeenAt) navSeenAt = Date.now();
      if (nav.getAttribute('isloggedin') === 'true') break;
      // The attribute flips to "true" once the session check finishes.
      if (Date.now() - navSeenAt > 8000) break;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  const loggedIn = !!nav && nav.getAttribute('isloggedin') === 'true';
  const rawName = nav ? nav.getAttribute('displayname') : null;
  const seen = new Set();
  const links = [];
  document.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    const m = href.match(/^(?:https:\/\/store\.epicgames\.com)?(?:\/[a-z]{2}(?:-[A-Z]{2})?)?\/(p|bundles)\/([A-Za-z0-9._-]+)/);
    if (!m) return;
    const text = (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!/\bfree\b/i.test(text)) return;
    const id = m[1] + '/' + m[2];
    if (seen.has(id)) return;
    seen.add(id);
    links.push({ type: m[1], slug: m[2], text: text.slice(0, 140), freeNow: /free now/i.test(text) });
  });
  const bodyText = ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').trim();
  return {
    loggedIn,
    navFound: !!nav,
    displayName: rawName && rawName !== 'null' ? rawName : null,
    links,
    url: location.href,
    title: document.title.slice(0, 80),
    challenge: !nav && (isChallenge() || /verify you are human|checking your browser/i.test(bodyText.slice(0, 400))),
  };
}

// Product page fallback: finds the main "Get" button and clicks it. Runs in
// the ISOLATED world. Only plain "Get"/"In Library" style buttons are touched;
// age gates and paid buttons are left alone.
export async function epicProductCta(click, waitMs) {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const limit = Date.now() + (waitMs || 20000);
  while (Date.now() < limit) {
    const buttons = Array.from(document.querySelectorAll('button, a[role="button"]')).filter(visible);
    const texts = buttons.map((b) => norm(b.innerText || b.textContent));
    if (texts.some((t) => /^(in library|view in library|owned|in your library|kütüphanede|kitaplıkta)$/.test(t))) return { state: 'owned' };
    if (texts.some((t) => /requires base game|base game required|ana oyun gerekli/.test(t))) return { state: 'requires_base' };
    if (texts.some((t) => /^(coming soon|unavailable|yakında)$/.test(t))) return { state: 'unavailable' };
    const idx = texts.findIndex((t) => /^(get|free|al)$/.test(t));
    if (idx >= 0 && !buttons[idx].disabled) {
      if (click) buttons[idx].click();
      return { state: click ? 'clicked' : 'get' };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { state: 'not_found' };
}

// The checkout frames on the page ("host/path" of each), for the log when no
// checkout script answered.
export function epicCheckoutFrames() {
  const out = [];
  for (const frame of document.querySelectorAll('iframe')) {
    const src = frame.getAttribute('src') || '';
    if (!src || /^(about|javascript|data|blob):/i.test(src)) continue;
    try {
      const u = new URL(src, location.href);
      const where = `${u.host}${u.pathname}`;
      if (/purchase|payment|checkout/i.test(where)) out.push(where.slice(0, 80));
    } catch {
      /* not a URL */
    }
  }
  return [...new Set(out)].slice(0, 3);
}

// GOG's home page: login state, country, and the giveaway of the day. The page
// holds the data of its sections as JSON; `sections` is null when that is gone.
export async function gogPageInfo(waitMs) {
  const limit = Date.now() + (waitMs || 15000);
  const known = () => typeof window.gogAccessToken === 'string' || typeof window.gogAccessTokenNotAvailable !== 'undefined';
  while (Date.now() < limit && !known()) await new Promise((r) => setTimeout(r, 400));

  let user = null;
  try {
    const res = await fetch('/userData.json', { credentials: 'include', headers: { Accept: 'application/json' } });
    user = res.ok ? await res.json() : null;
  } catch (e) {
    user = null;
  }

  let sections = null;
  let giveaway = null;
  try {
    const node = document.getElementById('gogcom-store-state');
    let source = node && node.textContent;
    if (!source) {
      const html = await (await fetch('/en/', { credentials: 'include' })).text();
      source = (html.match(/<script id="gogcom-store-state" type="application\/json">([\s\S]*?)<\/script>/) || [])[1];
    }
    const state = JSON.parse(source);
    const keys = Object.keys(state);
    const page = keys.find((k) => /\/v1\/pages\/[^/?]+(\?|$)/.test(k));
    const list = page && state[page].body && state[page].body.sections;
    if (Array.isArray(list)) {
      sections = list.length;
      const section = list.find((x) => x && x.sectionType === 'GIVEAWAY_SECTION');
      const key = section && keys.find((k) => k.split('?')[0].endsWith('/sections/' + section.sectionId));
      const p = key && state[key].body && state[key].body.properties;
      if (p) giveaway = { endDate: p.endDate || null, product: p.product || null };
      else if (section) sections = null; // announced, but its data is not where it used to be
    }
  } catch (e) {
    sections = null;
  }
  return {
    loaded: !!user,
    loggedIn: !!user && user.isLoggedIn === true,
    accountName: user && typeof user.username === 'string' ? user.username.slice(0, 60) : null,
    country: user && typeof user.country === 'string' ? user.country : null,
    currency: user && user.selectedCurrency && typeof user.selectedCurrency.code === 'string' ? user.selectedCurrency.code : null,
    sections,
    giveaway,
    title: document.title.slice(0, 80),
  };
}

// IndieGala's freebies page: login state and the cards on it.
export async function indiegalaPageInfo(waitMs) {
  const limit = Date.now() + (waitMs || 15000);
  const cards = () => Array.from(document.querySelectorAll('.products-col-inner'));
  const token = () => document.querySelector('input[name="csrfmiddlewaretoken"]');
  while (Date.now() < limit && !(token() && cards().length)) await new Promise((r) => setTimeout(r, 400));
  const scripts = Array.from(document.scripts, (s) => (s.src ? '' : s.textContent)).join('\n');
  const logged = scripts.match(/userIsLogged\s*=\s*(true|false)/i);
  return {
    loaded: !!token() && !!logged,
    challenge: !token() && !!(window._cf_chl_opt || document.querySelector('script[src*="/cdn-cgi/challenge-platform/"], #challenge-form, .cf-turnstile')),
    loggedIn: !!logged && logged[1].toLowerCase() === 'true',
    cards: cards().map((card) => {
      const link = card.querySelector('a.fit-click, a[href]');
      const title = card.querySelector('.product-title');
      const img = card.querySelector('img');
      return {
        url: link ? link.href : '',
        title: title ? title.textContent.trim().slice(0, 200) : '',
        image: img ? img.getAttribute('data-img-src') || img.getAttribute('src') || '' : '',
      };
    }),
    title: document.title.slice(0, 80),
  };
}

// Prime Gaming's claims page: ready once the token of its requests is there.
export async function primePageInfo(waitMs) {
  const limit = Date.now() + (waitMs || 15000);
  const token = () => document.querySelector('input[name="csrf-key"]');
  while (Date.now() < limit && !token()) await new Promise((r) => setTimeout(r, 400));
  return { loaded: !!token(), host: location.hostname, title: document.title.slice(0, 80) };
}

// itch.io: who is signed in, as the header of its own pages says. The pages of
// the games have none.
export async function itchPageInfo(waitMs) {
  const limit = Date.now() + (waitMs || 15000);
  const panel = () => document.querySelector('.user_panel_widget');
  while (Date.now() < limit && !panel()) await new Promise((r) => setTimeout(r, 400));
  const name = document.querySelector('.user_panel_widget .user_name');
  return {
    loaded: !!panel(),
    challenge: !panel() && !!(window._cf_chl_opt || document.querySelector('script[src*="/cdn-cgi/challenge-platform/"], #challenge-form, .cf-turnstile')),
    loggedIn: !!panel() && !document.querySelector('.user_panel_widget a[href$="/login"]'),
    accountName: name ? name.textContent.trim().slice(0, 60) : null,
    title: document.title.slice(0, 80),
  };
}

// The page of a game on itch.io: adds it to the library with the steps of a
// visitor who wants it for free. The button leads to the download page, and
// what one may keep has a form for that there. Nothing is done with the form
// for payments. Runs in the ISOLATED world.
//   -> { state: 'claimed' | 'owned' | 'download' | 'login' | 'failed', message }
// download: it can only be downloaded, not kept.
export async function itchClaim() {
  const get = async (url) => {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return new DOMParser().parseFromString(await res.text(), 'text/html');
  };
  const post = (url, fields, redirect) => fetch(url, { method: 'POST', credentials: 'include', body: new URLSearchParams(fields), redirect });
  const owned = (doc) => !!doc.querySelector('.purchase_banner .ownership_reason');
  const formOf = (doc) => doc.querySelector('.claim_to_download_box form');
  try {
    if (owned(document)) return { state: 'owned' };
    const page = location.origin + location.pathname.replace(/\/$/, '');
    const token = document.querySelector('meta[name="csrf_token"]');
    const res = await post(page + '/download_url', { csrf_token: (token && token.getAttribute('value')) || '' }, 'follow');
    const answer = await res.json().catch(() => null);
    if (!answer || typeof answer.url !== 'string') return { state: 'failed', message: answer && answer.errors ? String(answer.errors).slice(0, 200) : 'HTTP ' + res.status };

    const download = await get(answer.url);
    const form = formOf(download);
    if (!form) return { state: 'download' };
    if (download.querySelector('.user_panel_widget a[href$="/login"]')) return { state: 'login' };
    const target = new URL(form.getAttribute('action'), answer.url);
    if (target.origin !== location.origin) return { state: 'failed', message: target.host };
    const fields = {};
    for (const input of form.querySelectorAll('input[name]')) fields[input.getAttribute('name')] = input.getAttribute('value') || '';
    await post(target.href, fields, 'manual');

    // Counts only once the site says so itself: on the page of the game, or by
    // not asking for it any more on the download page.
    if (owned(await get(page))) return { state: 'claimed' };
    const again = await get(answer.url);
    return { state: again.querySelector('.game_download_page') && !formOf(again) ? 'claimed' : 'failed' };
  } catch (e) {
    return { state: 'failed', message: String((e && e.message) || e).slice(0, 200) };
  }
}

// Humble Bundle's store page: the data it is built from, with the prices.
export async function humblePageInfo(waitMs) {
  const limit = Date.now() + (waitMs || 15000);
  // self.__next_f.push([1,"a piece of the data"])
  const read = () =>
    Array.from(document.scripts, (s) => {
      const m = s.src ? null : /__next_f\.push\((\[1,"[\s\S]*"\])\)/.exec(s.textContent);
      try {
        return m ? JSON.parse(m[1])[1] : '';
      } catch (e) {
        return '';
      }
    }).join('');
  let data = read();
  while (Date.now() < limit && !(document.readyState === 'complete' && data.includes('"displayPrice":{'))) {
    await new Promise((r) => setTimeout(r, 400));
    data = read();
  }
  return { loaded: data.includes('"displayPrice":{'), data, title: document.title.slice(0, 80) };
}
