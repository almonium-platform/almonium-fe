import {environment} from '../../../environments/environment';

/** Only paths enter analytics. Dictionary pages put the headword in the path itself. */
export function analyticsPath(url: string): string {
  const path = url.split(/[?#;]/, 1)[0];
  return path.startsWith('/dictionary/') ? '/dictionary' : path;
}

type AnalyticsWindow = Window & {recordPage?: (id: string, path: string) => void};

let tag: Promise<AnalyticsWindow | null> | undefined;

/** Google can track history independently of manual pageviews. Give it a separate,
 * fixed document without a referrer, form fields or access to app navigation events. */
export function recordPageView(url: string): void {
  const path = analyticsPath(url);
  tag ??= new Promise(resolve => {
    const frame = document.createElement('iframe');
    // A display:none frame has zero scroll height, which GA counts as a completed scroll.
    frame.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:1px;height:1px;border:0';
    frame.tabIndex = -1;
    frame.title = 'Analytics';
    frame.referrerPolicy = 'no-referrer';
    frame.onload = () => resolve(frame.contentWindow);
    frame.onerror = () => resolve(null);
    frame.src = '/assets/analytics.html';
    document.body.append(frame);
  });
  void tag.then(client => client?.recordPage?.(environment.googleAnalyticsId, path));
}
