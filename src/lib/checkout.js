// Checkout jobs. Epic Games Store and Fab both sell through Epic's checkout
// page; src/content/epic-purchase.js runs there, asks for its tab's job,
// reports progress and the final result. Platforms run in parallel, so there
// is at most one job per worker tab (and one tab per platform).

const JOB_TIMEOUT_MS = 2 * 60e3;
const ATTENTION_TIMEOUT_MS = 10 * 60e3;
// The checkout script normally asks for its job a few seconds after the page
// loads; no contact at all means the checkout never opened where it can run.
const CONTACT_TIMEOUT_MS = 45e3;
// Epic's sign-in page leads straight back to the checkout as long as the user is
// signed in to the account. After this long it is up to them.
const SIGN_IN_TIMEOUT_MS = 30e3;

const jobs = new Map(); // tabId -> job
let attentionHandler = null;

// fn(job, msg) is called when the checkout needs the user (captcha, PIN ...).
export function setCheckoutAttentionHandler(fn) {
  attentionHandler = fn;
}

// spec: { platform: 'epic' | 'fab', tabId, key, title, offerId, autoAccept,
//         ns (Epic), listingUid (Fab), contactTimeoutMs }
// Returns the job; await job.promise for
// { status, message, via, detail: { code, ... } | null, contacted }
// (see describeCheckout in messages.js for the wording).
export function startCheckoutJob(spec) {
  const previous = jobs.get(spec.tabId);
  if (previous && !previous.done) previous.resolve({ status: 'cancelled' });
  let resolveFn;
  const startedAt = Date.now();
  const job = {
    ...spec,
    frameId: null,
    attention: null,
    contacted: false,
    signInBy: null, // while the tab shows the sign-in page
    done: false,
    deadline: startedAt + JOB_TIMEOUT_MS,
  };
  const contactDeadline = startedAt + (spec.contactTimeoutMs || CONTACT_TIMEOUT_MS);
  job.promise = new Promise((r) => {
    resolveFn = r;
  });
  job.resolve = (result) => {
    if (job.done) return;
    job.done = true;
    clearInterval(job.timer);
    if (jobs.get(job.tabId) === job) jobs.delete(job.tabId);
    resolveFn({ ...result, contacted: job.contacted });
  };
  job.timer = setInterval(() => {
    const now = Date.now();
    if (job.signInBy) {
      if (now > job.signInBy) job.resolve({ status: 'login_required' });
    } else if (!job.contacted && now > contactDeadline) {
      job.resolve({ status: 'timeout', detail: { code: 'noScript' } });
    } else if (now > job.deadline) {
      job.resolve(
        job.attention
          ? { status: 'needs_user_timeout', message: job.attention, detail: { code: 'needsUser', kind: job.attention } }
          : { status: 'timeout', detail: { code: 'timeout' } },
      );
    }
  }, 2000);
  jobs.set(spec.tabId, job);
  return job;
}

function jobForTab(tabId) {
  const job = tabId === undefined || tabId === null ? null : jobs.get(tabId);
  return job && !job.done ? job : null;
}

function ownsMessage(job, msg, sender) {
  return !!job && msg.key === job.key && job.frameId === sender.frameId;
}

// Messages from the content scripts. Returns the response object.
export function handleCheckoutMessage(msg, sender) {
  const job = jobForTab(sender.tab && sender.tab.id);
  switch (msg.type) {
    case 'checkout:getJob': {
      if (!job) return null;
      if (job.frameId === null) job.frameId = sender.frameId;
      if (job.frameId !== sender.frameId) return null;
      job.contacted = true;
      job.signInBy = null;
      return {
        key: job.key,
        platform: job.platform,
        ns: job.ns || null,
        offerId: job.offerId,
        listingUid: job.listingUid || null,
        title: job.title,
        autoAccept: !!job.autoAccept,
      };
    }
    case 'checkout:heartbeat':
      return ownsMessage(job, msg, sender) ? { ok: true } : null;
    case 'checkout:attention': {
      if (!ownsMessage(job, msg, sender)) return null;
      job.attention = msg.kind;
      job.deadline = Date.now() + ATTENTION_TIMEOUT_MS;
      if (attentionHandler) attentionHandler(job, msg);
      return { ok: true };
    }
    case 'checkout:result': {
      if (!ownsMessage(job, msg, sender)) return null;
      const detail = msg.detail && typeof msg.detail === 'object' ? msg.detail : null;
      job.resolve({ status: msg.status, message: String(msg.message || '').slice(0, 300), via: msg.via || '', detail });
      return { ok: true };
    }
    // The checkout (or the store) sent the tab to the Epic sign-in page.
    case 'epic:loginPage': {
      if (job && !job.signInBy) Object.assign(job, { signInBy: Date.now() + SIGN_IN_TIMEOUT_MS, frameId: null });
      return { ok: true };
    }
    default:
      return null;
  }
}

export function checkoutTabRemoved(tabId) {
  const job = jobForTab(tabId);
  if (job) job.resolve({ status: 'tab_closed' });
}

// Cancels the jobs of one platform, or all of them.
export function cancelCheckoutJobs(platform) {
  for (const job of [...jobs.values()]) {
    if (!platform || job.platform === platform) job.resolve({ status: 'cancelled' });
  }
}

export function checkoutJobFor(platform) {
  for (const job of jobs.values()) if (!job.done && job.platform === platform) return job;
  return null;
}

// The running job of a tab (or null).
export function checkoutJobOfTab(tabId) {
  return jobForTab(tabId);
}
