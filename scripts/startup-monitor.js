// Inlined before any application code. Only these fixed outcomes leave the page.
(() => {
  // A manual retry asks for fresh HTML past Angular's service worker. Remove only
  // our trailing marker before routing, without re-encoding the original query.
  const marker = 'ngsw-bypass=almonium-retry';
  const url = new URL(location.href);
  if (url.search === '?' + marker || url.search.endsWith('&' + marker)) {
    url.search = url.search.slice(0, -marker.length - 1);
    history.replaceState(history.state, '', url);
  }

  const section = location.pathname.split('/')[1];
  const page = location.pathname === '/' ? 'landing' : section === 'discover' ? 'discover'
    : ['books', 'read', 'reader'].includes(section) ? 'books' : 'other';
  const screen = innerWidth <= 640 ? 'compact' : 'wide';
  const listeners = new AbortController();
  const options = {signal: listeners.signal, capture: true};
  let timer;
  let dialog;
  let reported = false;

  function report(outcome) {
    // Our own scripts and tests drive production too; an automated browser is not a visitor.
    if (reported || navigator.webdriver || navigator.doNotTrack === '1' || navigator.globalPrivacyControl || !window.fetch) return;
    reported = true;
    const ms = Math.min(999999, Math.round(performance.now()));
    const endpoint = '/_rum?page=' + page + '&screen=' + screen + '&metric=BOOT_' + outcome + '&value=' + ms;
    fetch(endpoint, {
      method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      mode: 'same-origin', redirect: 'error', priority: 'low'
    }).catch(() => {});
  }

  function recover(outcome) {
    clearTimeout(timer);
    report(outcome);
    if (!dialog) {
      // The app, its styles and even the body may still be unavailable.
      dialog = document.createElement('dialog');
      dialog.id = 'startup-recovery';
      dialog.setAttribute('aria-labelledby', 'startup-title');
      dialog.setAttribute('aria-describedby', 'startup-detail');
      dialog.innerHTML = `
        <style>
          #startup-recovery { margin:auto; box-sizing:border-box; width:min(25rem,92vw); padding:2rem;
            border:none; border-radius:20px; background:Canvas; color:CanvasText;
            box-shadow:0 16px 60px #210f242b; font:16px/1.5 system-ui,sans-serif; text-align:left }
          #startup-recovery::backdrop { background:rgba(28,16,31,.56) }
          #startup-recovery strong { color:light-dark(#7d2060,#f5acd7); font-size:18px }
          #startup-title { margin:1rem 0 .5rem; font:650 24px/1.25 system-ui,sans-serif; color:inherit }
          #startup-detail { margin:0 0 1.5rem; color:inherit; opacity:.8; font:inherit }
          #startup-recovery button { display:flex; align-items:center; justify-content:center; gap:.55rem;
            width:100%; min-height:46px; border:0; border-radius:12px; cursor:pointer;
            background:#7d2060; color:white; font:600 16px system-ui,sans-serif }
          #startup-recovery button:focus-visible { outline:2px solid CanvasText; outline-offset:3px }
        </style>
        <strong>Almonium</strong>
        <h1 id="startup-title"></h1>
        <p id="startup-detail"></p>
        <button type="button" autofocus>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 2v6h-6"/>
          </svg>Try again
        </button>`;
      dialog.addEventListener('cancel', event => event.preventDefault());
      dialog.querySelector('button').onclick = () => {
        const target = new URL(location.href);
        target.search += (target.search ? '&' : '?') + marker;
        location.replace(target);
      };
      (document.body || document.documentElement).append(dialog);
    }
    const slow = outcome === 'TIMEOUT';
    dialog.querySelector('h1').textContent = slow ? 'This is taking longer than usual' : 'We couldn’t open this page';
    dialog.querySelector('p').textContent = !navigator.onLine ? 'You’re offline. Reconnect and try again.'
      : slow ? 'You can keep waiting here or try loading the page again.' : 'Check your connection and try again.';
    if (!dialog.open) dialog.showModal();
  }

  function watchVisibleStartup() {
    clearTimeout(timer);
    if (!dialog && !document.hidden) timer = setTimeout(() => recover('TIMEOUT'), 15000);
  }

  addEventListener('error', event => {
    // Ignore images, speculative preloads, extensions and third-party scripts.
    const script = event.target instanceof HTMLScriptElement;
    const source = script ? event.target.src : event.filename;
    if (!source || !source.startsWith(location.origin + '/')) return;
    if (/^\/(main|polyfills|chunk)-[\w-]{8}\.js$/.test(source.slice(location.origin.length))) {
      recover(script ? 'SCRIPT' : 'ERROR');
    }
  }, options);
  addEventListener('almonium-ready', () => {
    listeners.abort();
    clearTimeout(timer);
    dialog?.close();
    dialog?.remove();
    report('OK');
  }, options);
  addEventListener('almonium-bootstrap-failed', () => recover('ERROR'), options);
  addEventListener('pagehide', event => {
    if (!event.persisted) {
      clearTimeout(timer);
      listeners.abort();
    }
    report('EXIT');
  }, options);
  document.addEventListener('visibilitychange', watchVisibleStartup, options);
  watchVisibleStartup();
})();
