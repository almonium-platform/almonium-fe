// Inlined before any application code. Only these fixed outcomes leave the page.
(() => {
  if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl || !window.fetch) return;
  const section = location.pathname.split('/')[1];
  const page = location.pathname === '/' ? 'landing' : section === 'discover' ? 'discover'
    : ['books', 'read', 'reader'].includes(section) ? 'books' : 'other';
  const screen = innerWidth <= 640 ? 'compact' : 'wide';
  const listeners = new AbortController();
  const options = {signal: listeners.signal, capture: true};
  let timer;

  function finish(outcome) {
    if (listeners.signal.aborted) return;
    listeners.abort();
    clearTimeout(timer);
    const ms = Math.min(999999, Math.round(performance.now()));
    const url = '/_rum?page=' + page + '&screen=' + screen + '&metric=BOOT_' + outcome + '&value=' + ms;
    fetch(url, {
      method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      mode: 'same-origin', redirect: 'error', priority: 'low'
    }).catch(() => {});
  }

  function watchVisibleStartup() {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(() => finish('TIMEOUT'), 15000);
  }

  addEventListener('error', event => {
    // Ignore images, speculative preloads, extensions and third-party scripts.
    const script = event.target instanceof HTMLScriptElement;
    const source = script ? event.target.src : event.filename;
    if (!source || !source.startsWith(location.origin + '/')) return;
    if (/^\/(main|polyfills|chunk)-[\w-]{8}\.js$/.test(source.slice(location.origin.length))) {
      finish(script ? 'SCRIPT' : 'ERROR');
    }
  }, options);
  addEventListener('almonium-ready', () => finish('OK'), options);
  addEventListener('almonium-bootstrap-failed', () => finish('ERROR'), options);
  addEventListener('pagehide', () => finish('EXIT'), options);
  document.addEventListener('visibilitychange', watchVisibleStartup, options);
  watchVisibleStartup();
})();
