import {logger} from './app/shared/logger';
import {environment} from './environments/environment';
import {applyUiLocale, readUiLocalePreference, resolveUiLocale} from './app/services/ui-locale';

/**
 * The interface language is settled before the app is imported: `$localize` strings in module-level constants
 * evaluate on import, and they need the translations loaded by then. English needs no file and no wait.
 */
async function bootstrap(): Promise<void> {
  const devMode = !environment.production;
  const locale = resolveUiLocale(readUiLocalePreference(window.localStorage, devMode), navigator.languages, devMode);
  await applyUiLocale(locale, (message, error) => logger.warn(message, error));

  const [{bootstrapApplication}, {AppComponent}, {appConfig}] = await Promise.all([
    import('@angular/platform-browser'),
    import('./app/app.component'),
    import('./app/app.config'),
  ]);
  await bootstrapApplication(AppComponent, appConfig);
}

const initialPath = location.pathname;
bootstrap().then(() => {
  window.dispatchEvent(new Event('almonium-ready'));
  // An automated browser is one of our own scripts or tests, not a visitor.
  if (!environment.production || navigator.webdriver || navigator.doNotTrack === '1'
    || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)) return;
  // Buffered observers can read earlier paints. Leave the startup requests to Angular.
  requestAnimationFrame(() => setTimeout(() => {
    void import('./app/services/analytics/web-performance')
      .then(({monitorPerformance}) => monitorPerformance(initialPath))
      .catch(() => { /* Monitoring must not interfere with the app. */ });
  }));
}, (err: unknown) => {
  window.dispatchEvent(new Event('almonium-bootstrap-failed'));
  logger.error(err);
});
