// Functions injected into the stores' tabs with chrome.scripting.executeScript.
// They are serialized, so each one must be completely self-contained: no
// imports, no references to outer variables. They never throw; failures are
// returned as data.

// A request to a store. In the store's tab the cookies, the Origin/Referer
// headers and Cloudflare clearance are the site's own; the service worker uses
// the same function for requests without a tab (see site.js).
//   csrfCookie: the cookie, or cookies, with the token for the header
//     X-CSRFToken. requireCsrf: does not ask without it.
//   form, urlencoded: the fields of a form. body: JSON, as text.
//   grab: { name: regular expression } returns those pieces of a long page.
//   anonymous: sends no cookies (for services that answer only such requests).
//   redirect: 'manual' does not follow one.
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
    let body;
    if (o.form) {
      body = new FormData();
      Object.keys(o.form).forEach((k) => body.append(k, o.form[k]));
    } else if (o.urlencoded) {
      body = new URLSearchParams(o.urlencoded); // application/x-www-form-urlencoded
    } else if (o.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = o.body;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), o.timeoutMs || 30000);
    const res = await fetch(url, {
      method: o.method || 'GET',
      headers,
      body,
      credentials: o.anonymous ? 'omit' : 'include',
      redirect: o.redirect || 'follow',
      cache: 'no-cache',
      signal: controller.signal,
    });
    const text = await res.text();
    clearTimeout(timer);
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
      url: res.url,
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

// Epic store page: login state, and the giveaways that the free games page
// shows as "Free Now".
export async function epicPageInfo(waitMs) {
  // Cloudflare interstitial ("Just a moment…" in any language). It is never
  // interacted with: the caller waits for the browser to finish it on its own.
  const isChallenge = () =>
    !!(window._cf_chl_opt || document.querySelector('script[src*="/cdn-cgi/challenge-platform/"], #challenge-form, #challenge-running, .cf-turnstile')) ||
    /just a moment|bir dakika|attention required|verify you are human|checking your browser/i.test(document.title);
  const title = () => document.title.slice(0, 80);
  const limit = Date.now() + (waitMs || 15000);
  let nav = null;
  let navSeenAt = 0;
  while (Date.now() < limit) {
    nav = document.querySelector('egs-navigation');
    if (!nav && isChallenge()) return { loaded: false, challenge: true, title: title() };
    if (nav) {
      if (!navSeenAt) navSeenAt = Date.now();
      if (nav.getAttribute('isloggedin') === 'true') break;
      // The attribute flips to "true" once the session check finishes.
      if (Date.now() - navSeenAt > 8000) break;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  const name = nav ? nav.getAttribute('displayname') : null;
  const freeNow = new Map();
  document.querySelectorAll('a[href]').forEach((a) => {
    const m = (a.getAttribute('href') || '').match(/^(?:https:\/\/store\.epicgames\.com)?(?:\/[a-z]{2}(?:-[A-Z]{2})?)?\/(p|bundles)\/([A-Za-z0-9._-]+)/);
    if (m && /\bfree now\b/i.test(a.innerText || a.textContent || '')) freeNow.set(m[2], { slug: m[2], pageType: m[1] });
  });
  const bodyText = ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').trim();
  return {
    loaded: !!nav,
    loggedIn: !!nav && nav.getAttribute('isloggedin') === 'true',
    displayName: name && name !== 'null' ? name : null,
    freeNow: Array.from(freeNow.values()),
    challenge: !nav && (isChallenge() || /verify you are human|checking your browser/i.test(bodyText.slice(0, 400))),
    title: title(),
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
