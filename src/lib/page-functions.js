// Functions injected into store.epicgames.com / www.fab.com tabs with
// chrome.scripting.executeScript. They are serialized, so each one must be
// completely self-contained: no imports, no references to outer variables.
// They never throw; failures are returned as data.

// Generic same-origin fetch executed in the page context, so cookies, the
// Origin/Referer headers and Cloudflare clearance are the site's own.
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
      credentials: 'include',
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
    // Cloudflare marks its interstitial with this header (any language).
    const challenge = res.headers.get('cf-mitigated') === 'challenge' || (json === null && /challenge-platform|_cf_chl_opt|cf-chl-/i.test(text));
    return {
      ok: res.ok,
      status: res.status,
      retryAfter: res.headers.get('Retry-After'),
      challenge,
      json,
      text: json === null ? text.slice(0, 500) : null,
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
