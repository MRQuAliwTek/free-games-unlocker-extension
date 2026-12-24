// Content script for Epic's checkout page (every frame):
//   https://store.epicgames.com/purchase*          (Epic Games Store, opened directly)
//   https://payment-website-pci.ol.epicgames.com/* (the checkout frame the store's
//                                                   product page opens for "Get")
//   https://www.fab.com/payment/*                  (Fab "Buy now", same checkout app)
//
// It does nothing unless the background service worker confirms that this
// exact tab + frame is running a claim job, so checkouts you open yourself are
// never touched. It never solves captchas and never enters any data: when the
// checkout asks for a captcha, a parental PIN or (by default) an agreement, it
// pauses and the extension notifies you. It only confirms an order when the
// order is free: a "Place Order" button only with a total of 0, an
// "Add to library" button (free checkouts) only when the page says it is free.
// Results are sent as codes; the extension words them in the user's language.
(() => {
  if (window.__fguPurchaseScript) return;
  window.__fguPurchaseScript = true;

  const POLL_MS = 600;
  const NO_BUTTON_MS = 45e3;
  const AFTER_CLICK_MS = { epic: 90e3, fab: 25e3 }; // Fab: the extension then asks Fab itself
  const ATTENTION_MS = 10 * 60e3;

  const RX = {
    success:
      /thanks for your order|thank you for your order|thanks for buying|thank you for buying|order (is )?complete|purchase complete|added to (your )?library|now in your library|sipari[sş]in(iz)? i[cç]in te[sş]ekk[uü]r|k[uü]t[uü]phanene eklendi|k[uü]t[uü]phaneye eklendi/i,
    owned: /you already own|already in your library|already own this|already purchased|zaten sahipsin|zaten sahipsiniz|zaten k[uü]t[uü]phanende/i,
    region: /unavailable in your (region|country)|not available in your (region|country)|b[oö]lgende kullan[ıi]lam|b[oö]lgenizde kullan[ıi]lam|[uü]lkende kullan[ıi]lam/i,
    base: /requires? (the )?base game|base game (is )?required|(must|need to) own the base game|ana oyun gerek/i,
    login: /account id is missing|please sign in to continue|sign in to continue/i,
    security: /complete (a|the) security check|one more step|verify (that )?you are (a )?human|g[uü]venlik (kontrol[uü]n[uü]|do[gğ]rulamas[ıi]n[ıi]) tamamla/i,
    httpError: /^(4\d\d|5\d\d)\b/,
    // The order step: "Place Order" (paid or free orders) ...
    placeOrder:
      /^(place order|sipari[sş] ver|sipari[sş]i ver|sipari[sş]i tamamla|bestellung aufgeben|passer (la )?commande|realizar pedido|efectuar pedido|effettua (l'|l’)?ordine|fazer pedido|finalizar pedido|оформить заказ|złóż zamówienie|注文する|주문하기|下订单|提交订单)$/i,
    // ... or, on a free checkout, "Add to library".
    addToLibrary:
      /^(add to (my )?library|k[uü]t[uü]phaneye ekle|k[uü]t[uü]phaneme ekle|kitapl[ıi][gğ]a ekle|zur bibliothek hinzuf[uü]gen|ajouter [àa] (la|ma) biblioth[eè]que|a[nñ]adir a (la|mi) biblioteca|agregar a (la|mi) biblioteca|aggiungi alla (mia )?libreria|adicionar [àa] (minha )?biblioteca|добавить в библиотеку|dodaj do biblioteki|ライブラリに追加|라이브러리에 추가|添加到库|加入库|添加到游戏库)$/i,
    // A page that states the item is free (needed before "Add to library").
    freeText: /this is free|it'?s free|\bfree\b|[uü]cretsiz|kostenlos|gratuit|gratis|gratuito|бесплатно|darmowe|za darmo|無料|무료|免费|(^|[^\d.,])0[.,]00\b/i,
    agree: /^(i accept|i agree|accept|agree|accept and continue|kabul ediyorum|kabul et|onayl[ıi]yorum)$/i,
    // Interstitials before the order step (device warnings, "you own part of
    // this bundle" ...). The total is still checked before any order.
    proceed: /^(continue|yes, buy now|devam|devam et|evet, [sş]imdi sat[ıi]n al)$/i,
  };

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function send(msg) {
    try {
      return chrome.runtime.sendMessage(msg).catch(() => null);
    } catch (e) {
      return Promise.resolve(null); // extension reloaded
    }
  }

  function bodyText() {
    return norm(document.body ? document.body.innerText : '');
  }

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  }

  function onScreen(el) {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
  }

  function visibleButtons() {
    return Array.from(document.querySelectorAll('button, [role="button"]')).filter(visible);
  }

  function findButton(rx) {
    for (const b of visibleButtons()) {
      if (rx.test(norm(b.innerText || b.textContent))) return b;
    }
    return null;
  }

  const lines = () => (document.body ? document.body.innerText : '').split('\n').map(norm).filter(Boolean);

  // What the page shows, for the log: button labels and the start of the text,
  // or, if there is any, the text that was not there before.
  function pageSummary(before) {
    const labels = visibleButtons()
      .map((b) => norm(b.innerText || b.textContent || b.getAttribute('aria-label')))
      .filter((t) => t && t.length <= 40);
    const news = before ? lines().filter((line) => !before.has(line)).join(' ') : '';
    return { buttons: [...new Set(labels)].slice(0, 6), page: (news || bodyText()).slice(0, 140) };
  }

  // The button that confirms the order: { btn, kind: 'order' | 'library' } or null.
  function orderButton() {
    const order = findButton(RX.placeOrder);
    if (order) return { btn: order, kind: 'order' };
    const byClass = document.querySelector('button.payment-order-confirm__btn, .payment-order-confirm__btn button');
    if (visible(byClass)) return { btn: byClass, kind: RX.addToLibrary.test(norm(byClass.innerText)) ? 'library' : 'order' };
    const library = findButton(RX.addToLibrary);
    return library ? { btn: library, kind: 'library' } : null;
  }

  function isBusy(btn) {
    return (
      btn.disabled ||
      btn.getAttribute('aria-disabled') === 'true' ||
      !!btn.querySelector('.payment-loading--loading, [class*="loading--loading"], [class*="spinner"]')
    );
  }

  // hCaptcha / Talon / Arkose. The challenge is large; the hCaptcha checkbox
  // widget is only ~300x78, so frames of that size count too. Invisible
  // widgets are 0-sized or off-screen and are ignored.
  function captchaVisible() {
    for (const f of document.querySelectorAll('iframe')) {
      const sig = `${f.src || ''} ${f.title || ''} ${f.id || ''} ${f.name || ''}`;
      if (!/captcha|talon|arkose|funcaptcha/i.test(sig)) continue;
      const r = f.getBoundingClientRect();
      if (r.width >= 100 && r.height >= 60 && visible(f) && onScreen(f)) return true;
    }
    const boxes = document.querySelectorAll('#h_captcha_challenge_checkout_free_prod, .h_captcha_challenge, [class*="captcha-challenge"], [id*="talon_frame"]');
    for (const el of boxes) {
      const r = el.getBoundingClientRect();
      if (r.width >= 100 && r.height >= 60 && visible(el) && onScreen(el)) return true;
    }
    return false;
  }

  function pinVisible() {
    const el = document.querySelector('.payment-pin-code, input.payment-pin-code__input, input[id*="pin-code" i], input[name*="pincode" i]');
    return !!el && visible(el);
  }

  function agreementDialog() {
    const btn = findButton(RX.agree);
    if (!btn) return null;
    const scope = btn.closest('[role="dialog"], [aria-modal="true"], [class*="modal"], [class*="dialog"], form') || document;
    const boxes = Array.from(scope.querySelectorAll('input[type="checkbox"]')).filter((b) => !b.checked && !b.disabled);
    return { btn, boxes };
  }

  function acceptAgreement(a) {
    for (const box of a.boxes) box.click();
    setTimeout(() => {
      if (!a.btn.disabled) a.btn.click();
    }, 400);
  }

  function errorText() {
    const nodes = document.querySelectorAll('.payment__errors, [class*="payment-error"], [class*="error-message"], [role="alert"]');
    for (const n of nodes) {
      if (!visible(n)) continue;
      const t = norm(n.innerText || n.textContent);
      if (t.length > 3) return { text: t.slice(0, 200), page: false };
    }
    const t = bodyText();
    if (RX.httpError.test(t) && t.length < 400) return { text: t.slice(0, 200), page: true };
    return null;
  }

  // Reads the "Total" row of the order summary. Returns { value, text } where
  // value is 0 for a free order, > 0 otherwise, or null if no total was found.
  function orderTotal() {
    const labelRx = /^(order total|total|toplam|sipari[sş] toplam[ıi]|gesamt|gesamtsumme|totale|итого|razem|合計|합계|总计):?$/i;
    const stripRx = /order total:?|sipari[sş] toplam[ıi]:?|gesamtsumme:?|gesamt:?|totale:?|total:?|toplam:?|итого:?|razem:?|合計:?|합계:?|总计:?/gi;
    const labels = Array.from(document.querySelectorAll('span, div, p, dt, dd, th, td, strong, b, h2, h3, h4, label')).filter(
      (el) => el.childElementCount === 0 && labelRx.test(norm(el.textContent)) && visible(el),
    );
    for (const label of labels) {
      let node = label;
      for (let depth = 0; depth < 4 && node.parentElement; depth++) {
        node = node.parentElement;
        const t = norm(node.innerText || node.textContent);
        const rest = t.replace(stripRx, ' ');
        const nums = rest.match(/\d[\d.,\s]*/g);
        if (nums && nums.length) {
          const digits = nums[nums.length - 1].replace(/\D/g, '');
          return { value: /^0+$/.test(digits) ? 0 : Number(digits), text: t.slice(0, 80) };
        }
        if (/\bfree\b|[uü]cretsiz/i.test(rest)) return { value: 0, text: t.slice(0, 80) };
      }
    }
    return null;
  }

  function snippet(text, rx) {
    const m = text.match(new RegExp(`.{0,60}(${rx.source}).{0,60}`, 'i'));
    return m ? m[0] : '';
  }

  // Is the item in the account's library? true / false / null (unknown).
  async function entitled(job) {
    try {
      if (job.platform === 'fab') {
        if (!job.listingUid) return null;
        const res = await fetch(`${location.origin}/i/users/me/listings-states?listing_ids=${encodeURIComponent(job.listingUid)}`, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return null;
        const json = await res.json();
        const list = Array.isArray(json) ? json : json && Array.isArray(json.results) ? json.results : [];
        const it = list.find((x) => x && x.uid === job.listingUid);
        return it ? !!(it.acquired ?? it.isAcquired) : null;
      }
      // Epic's library API is only reachable from the store's own pages; the
      // extension checks the library itself for the checkout frame.
      if (location.hostname !== 'store.epicgames.com') return null;
      const query =
        'query fguEntOne($ns: String!, $id: String!) { Launcher { entitledOfferItems(namespace: $ns, offerId: $id) { entitledToAllItemsInOffer entitledToAnyItemInOffer } } }';
      const res = await fetch(`${location.origin}/graphql`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables: { ns: job.ns, id: job.offerId } }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      const e = json && json.data && json.data.Launcher && json.data.Launcher.entitledOfferItems;
      return e ? !!e.entitledToAllItemsInOffer : null;
    } catch (e) {
      return null;
    }
  }

  async function run() {
    const job = await send({ type: 'checkout:getJob' });
    if (!job || !job.key) return;
    // The browser freezes the pages of a collapsed tab group, but not one that
    // holds a lock.
    if (navigator.locks) navigator.locks.request('stay-awake', { mode: 'shared' }, () => new Promise(() => {}));
    const afterClickMs = AFTER_CLICK_MS[job.platform] || AFTER_CLICK_MS.epic;

    const st = {
      done: false,
      clicks: 0,
      clickedAt: 0,
      attention: null,
      attentionAt: 0,
      entCheckAt: 0,
      errSince: 0,
      errBaseline: null,
      agreedAt: 0,
      proceeds: 0,
      proceedAt: 0,
      unclear: false,
      before: null,
    };
    const started = Date.now();
    const heartbeat = setInterval(() => send({ type: 'checkout:heartbeat', key: job.key }), 10e3);

    // message: page text worth showing as-is; detail: { code, ... } worded by the extension.
    const finish = (status, message, via, detail) => {
      if (st.done) return;
      st.done = true;
      clearInterval(heartbeat);
      send({ type: 'checkout:result', key: job.key, status, message: message || '', via: via || '', detail: detail || null });
    };
    const needUser = (kind) => {
      if (st.attention === kind) return;
      st.attention = kind;
      st.attentionAt = Date.now();
      send({ type: 'checkout:attention', key: job.key, kind });
    };

    if ((await entitled(job)) === true) return finish('owned', '', 'check');

    while (!st.done) {
      const now = Date.now();
      const text = bodyText();

      if (RX.success.test(text)) return finish('claimed', '', 'text');
      if (RX.owned.test(text)) return finish('owned', '', 'text');
      const found = orderButton();
      if (RX.login.test(text) && !found) return finish('login_required');
      if (RX.region.test(text)) return finish('unavailable', snippet(text, RX.region));
      if (RX.base.test(text)) return finish('requires_base', snippet(text, RX.base));

      if (captchaVisible() || (RX.security.test(text) && !found)) {
        needUser('captcha');
      } else if (pinVisible()) {
        needUser('pin');
      } else {
        // Once the user was asked for something, only the long ATTENTION_MS
        // limit applies; the flow below still continues after they acted.
        const agreement = agreementDialog();
        if (agreement) {
          if (job.autoAccept) {
            if (now - st.agreedAt > 3000) {
              acceptAgreement(agreement);
              st.agreedAt = now;
            }
          } else {
            needUser('agreement');
          }
        } else if (found && !isBusy(found.btn) && st.clicks < 2 && (st.clicks === 0 || now - st.clickedAt > 15e3)) {
          const total = orderTotal();
          const isZero = !!total && total.value === 0;
          if (total && !isZero) return finish('not_free', '', '', { code: 'notFree', total: total.text });
          // "Place Order" can charge: it is not pressed before the page shows a
          // total of 0. "Add to library" cannot, but it is still only pressed
          // when the page says the item is free. Both can be there before the
          // price is, so keep looking.
          st.unclear = !isZero && !(found.kind === 'library' && RX.freeText.test(text));
          if (!st.unclear) {
            if (st.clicks === 0) {
              const e = errorText();
              st.errBaseline = e ? e.text : null; // notices already on the page are not errors
              st.before = new Set(lines());
            }
            found.btn.click();
            st.clicks += 1;
            st.clickedAt = now;
          }
        } else if (!found && st.proceeds < 3 && now - st.proceedAt > 5000) {
          const proceed = findButton(RX.proceed);
          if (proceed && !proceed.disabled) {
            proceed.click();
            st.proceeds += 1;
            st.proceedAt = now;
          }
        }
      }

      if (st.clicks > 0 && now - st.entCheckAt > 4000) {
        st.entCheckAt = now;
        if ((await entitled(job)) === true) return finish('claimed', '', 'check');
      }

      // An error is fatal when nothing can be ordered (no order button), or
      // when a new one shows up after the order was placed.
      const err = errorText();
      const fatal = err && !st.attention && (err.page || !found || (st.clicks > 0 && err.text !== st.errBaseline));
      if (fatal) {
        if (!st.errSince) st.errSince = now;
        else if (now - st.errSince > 5000) return finish(err.page ? 'no_button' : 'error', err.text, err.page ? 'page_error' : '');
      } else {
        st.errSince = 0;
      }

      if (st.attention) {
        if (now - st.attentionAt > ATTENTION_MS) return finish('needs_user_timeout', st.attention, '', { code: 'needsUser', kind: st.attention });
      } else if (!st.clicks && now - started > NO_BUTTON_MS) {
        if (found && st.unclear && found.kind === 'library') return finish('not_free', '', '', { code: 'notFree', total: text.slice(0, 80) });
        if (found && st.unclear) return finish('error', '', '', { code: 'noTotal', ...pageSummary() });
        return finish('no_button', '', '', { code: found ? 'buttonInactive' : 'noButton', error: err ? err.text : null, ...pageSummary() });
      } else if (st.clicks && now - st.clickedAt > afterClickMs) {
        return finish('error', '', '', { code: 'noConfirmation', ...pageSummary(st.before) });
      }
      await sleep(POLL_MS);
    }
  }

  run();
})();
