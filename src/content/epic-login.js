// Content script for Epic's sign-in pages. If a claim job was redirected here,
// the background stops the Epic step and asks you to sign in yourself. This
// script never reads or fills anything on the page.
(() => {
  try {
    chrome.runtime.sendMessage({ type: 'epic:loginPage' }).catch(() => {});
  } catch (e) {
    /* extension reloaded */
  }
})();
