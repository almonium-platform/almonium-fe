import {onCLS, onFCP, onINP, onLCP, onTTFB, type Metric} from 'web-vitals';

/** Group the original document, even when the router has since changed the URL. */
export function entryPage(path: string): string {
  if (path === '/') return 'landing';
  switch (path.split('/')[1]) {
    case 'books':
    case 'read':
    case 'reader': return 'books';
    case 'discover': return 'discover';
    default: return 'other';
  }
}

function duration(start: number, end: number): number {
  return Math.round(Math.max(0, end - start));
}

export function networkTimings(nav: PerformanceNavigationTiming) {
  return {
    dns: duration(nav.domainLookupStart, nav.domainLookupEnd),
    connect: duration(nav.connectStart, nav.connectEnd),
    // A reused connection has no handshake. TLS is part of connect, not additional time.
    tls: nav.secureConnectionStart > 0 ? duration(nav.secureConnectionStart, nav.connectEnd) : 0,
    wait: duration(nav.requestStart, nav.responseStart),
  };
}

export function monitorPerformance(initialPath: string): void {
  const page = entryPage(initialPath);
  const screen = window.innerWidth <= 640 ? 'compact' : 'wide';
  const sent = new Set<Metric['name']>();

  // Keep only the first finalized sample per metric. A hidden tab may become visible
  // and report again. A back/forward cache restore did not fetch a new document.
  function report(metric: Metric, nav?: PerformanceNavigationTiming) {
    const {name, value, navigationType} = metric;
    if (sent.has(name) || navigationType === 'back-forward-cache' || navigationType === 'soft-navigation') return;
    if (!Number.isFinite(value) || value < 0) return;
    sent.add(name);
    const rounded = name === 'CLS' ? value.toFixed(4) : String(Math.round(value));
    const params = new URLSearchParams({page, screen, metric: name, value: rounded});
    if (nav) {
      for (const [key, ms] of Object.entries(networkTimings(nav))) params.set(key, String(ms));
    }
    // sendBeacon includes credentials and the document referrer. Never forward the
    // performance entry itself, which can contain URLs, DOM nodes or lookup text.
    void fetch('/_rum?' + params.toString(), {
      method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      mode: 'same-origin', redirect: 'error',
    }).catch(() => { /* Best effort, including while offline or leaving the page. */ });
  }

  onTTFB(metric => {
    const entry = metric.entries[0];
    if (entry && 'domainLookupStart' in entry) report(metric, entry);
  });
  onFCP(report);
  onLCP(report);
  onINP(report);
  onCLS(report);
}
