// Content script for Epic's sign-in pages. If a checkout was redirected here and
// the page does not lead back by itself, the background stops the step and asks
// you to sign in yourself. This script never reads or fills anything on the page.
(() => {
  try {
    chrome.runtime.sendMessage({ type: 'epic:loginPage' }).catch(() => {});
  } catch (e) {
    /* extension reloaded */
  }
})();
