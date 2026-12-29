# Almonium Frontend

Angular browser client for Almonium. The coordinated workspace also contains:

- `../almonium-be`: Spring Boot API and browser authentication/session backend;
- `../almonium-mobile`: Expo/React Native iOS and Android client using the same
  API with Firebase ID-token bearer authentication;
- `../almonium-infra`: deployment topology and Ansible/Compose automation for
  the server-hosted FE and BE services. Mobile releases use Expo/EAS rather
  than this server deployment path.

## Local development

Start the dev server in Docker (registers the `almonium-fe` stack in Portainer
alongside `almonium-be` and `almonium-studio`):

```bash
docker compose -f docker-compose.local.yaml up -d --build
```

The app serves at <http://localhost:9999> with live reload from the bind-mounted
checkout, while `node_modules` and `.angular` stay isolated in named volumes. On
start, the container checks `package-lock.json` and runs `npm ci` automatically
whenever dependencies have changed, so restarting `almonium-fe` from Portainer
after pulling new dependencies is enough.

To run natively on the host instead:

```bash
npm start
```

## Homepage startup

CI runs these steps before building the Nginx image. The second needs Chrome installed.

```bash
npm run build -- --configuration production
node scripts/prerender-landing.mjs dist/almonium-fe/browser
E2E_DIST=dist/almonium-fe/browser npm run test:e2e -- e2e/landing-startup.spec.ts
```

The script opens the built app in a clean browser with external requests blocked.
It saves the public header and first section as `landing.html`. Nginx serves this
file at `/` and falls back to `index.html` if it is absent. The public links work
while Angular checks the session. The first completed navigation removes the
preview. Other routes and the service worker continue to use `index.html`.

The build records which scripts load before the session request and which load
by the first render. Both pages start the stylesheet download and API connection
early. Only the homepage preloads the heading and body fonts and the landing
route modules. Its script preloads wait for the stylesheet so the text can paint
first. The service worker installs the first screen's scripts and loads other
routes on demand. Nginx caches
hashed bundles for one year and revalidates the stable `chat.css` URL. The chat
page loads that stylesheet before its own overrides. PostHog waits for the first
navigation and a browser frame while product events queue.

## Frontend compression

The staging and production images precompress text assets of at least 1 KiB
with Brotli and gzip after Angular generates the service worker manifest.
Nginx serves the original files to clients that support neither encoding.
`nginx-server.conf` loads the Alpine modules and enables static compression.
The shared SPA routes still come from `nginx.conf`, replaced by the infra
repository's `nginx-configs/spa.conf` mount on deploy.

To verify the headers and decoded bytes with a Brotli-capable curl, run
`bash scripts/check-compression.sh https://staging.almonium.com` or pass
the URL of a locally running production image. The development server on
port 9999 serves Angular directly.

## Blue-green deployment

Staging and production switch independently. The infra playbook starts the
next Nginx container, checks the homepage and its main JavaScript and CSS,
then switches Traefik. Check `X-Almonium-Deploy-Slot` and
`X-Almonium-Revision` with `curl -sSI https://almonium.com/` to see which
build is serving traffic. The old container stays up until the public
homepage matches the candidate. If verification fails, the playbook
restores the previous route.

Open tabs can still fetch missing hashed bundles and media from the previous
build for one release. Keep the fallback locations in `nginx.conf` in sync
with `nginx-configs/spa.conf` in the infra repository.

## Interface languages

The interface is written in English and marked for translation with Angular's
own i18n: `i18n` on any element that holds copy, `i18n-placeholder` and friends
on attributes, `$localize` around strings built in TypeScript. Ids are hashes of
the text, so a line that is reworded simply loses its old translations; nothing
is named by hand. A lint rule (`@angular-eslint/template/i18n`) fails the build
on unmarked copy, so the extraction below is complete by construction. The ops
console and the scratch route are excluded from the rule and never translated.

Translations load at runtime, before the app is imported (`src/main.ts`), so
there is one build for every language. The setting under **Settings → App →
App language** follows the browser until a language is picked, and a change
reloads the page. The choice is stored per device beside appearance.

```
npm run i18n
```

That extracts every marked message to `src/locale/messages.json` (the file to
hand to a translator) and stretches it into `src/assets/i18n/pseudo.json`, the
pseudo-locale: `[Šéţţîñĝš~~~~]`. Accents mark text that went through
translation, the tail is the surplus a longer language such as German brings,
and a missing bracket is a clipped end. A dev build offers it in the language
select; one pass through the app in it stands in for testing every language.
Text that appears unaccented in it is copy that never went through i18n. Rerun
the command after changing copy.

Adding a language: translate `messages.json` into `src/assets/i18n/<code>.json`
(same shape, `locale` set to the code), add one line to `UI_LOCALES` in
`src/app/services/ui-locale.ts`, and register its Angular locale data in
`applyUiLocale` for dates and numbers. Layouts already give text room: no
fixed widths on containers that hold copy, ellipsis only on user-generated
strings such as names and titles.

## Pageview privacy

Google Analytics runs in a separate document at `/assets/analytics.html`. A direct visit to
Discover can contain a word and a full sentence in the URL. Keep the Google tag out of the
app document so its automatic history and form listeners never observe those values.
Only pass the path to the frame. Query strings, fragments and dictionary headwords stay out
of pageviews. This also means Google Analytics does not see the original referring page,
campaign parameters or interactions with the app DOM.

PostHog masks lookup parameters and strips queries and fragments at send time, including
session and person properties. Keep new product events free of lookup content. The regression
checks live in `e2e/analytics-privacy.spec.ts` and `analytics.service.spec.ts`.

## Browser performance

[Grafana](https://almonium.grafana.net/d/almonium-web-performance/almonium-web-performance)
shows browser timings from staging and production. The prerender step inlines
`scripts/startup-monitor.js` in both entry documents, before the application
scripts. The monitor reports one outcome and elapsed milliseconds from
navigation start. It distinguishes a successful bootstrap, script load
failure, startup exception, a 15-second visible timeout and an early page
departure. A timeout or departure can occur without an error. The monitor
never transmits exception messages, stacks or script URLs. It reports nothing
from an automated browser (`navigator.webdriver`), and the collector does not
log known crawlers.

If a bundle or bootstrap fails, the same inline script shows a retry
dialog immediately. A stalled page shows it after 15 continuous visible
seconds. Angular can still finish and dismiss it. A manual retry bypasses
the Angular service worker for one navigation, removing the query marker
before routing. It preserves the destination, cookies and browser storage.
The dialog works even when reporting is disabled. Test both entry documents
with `E2E_DIST=dist/almonium-fe/browser npm run test:e2e -- e2e/web-performance.spec.ts`.

After Angular starts,
`web-performance.ts` loads the buffered Web Vitals observers. Development
builds, automated browsers (`navigator.webdriver`) and browsers with Do Not
Track or Global Privacy Control skip this collection.

Each Angular document reports the first sample of each available metric.
A TTFB report also includes DNS, connection, TLS and request wait times in
milliseconds. Connection includes TLS. Reused connections may report zero.
FCP and LCP measure rendering, INP measures interaction latency and CLS is
a unitless layout shift score. INP requires an interaction. Some measurements
arrive only when the document becomes hidden.

The page group describes the original navigation, even after in-app routing.
The screen group is compact up to 640 CSS pixels and wide above that. The
same-origin POST omits credentials and the referrer. Only category names and
numbers enter the report. Keep its schema in sync with the collector in
`nginx.conf` and the infra repository's `nginx-configs/spa.conf`. A browser
that never receives the HTML or cannot run the monitor or reach the collector
cannot report. Grafana also shows the external production homepage probe.

## Product analytics (PostHog)

All tracking goes through `AnalyticsService` (`src/app/services/analytics/`); nothing else imports
`posthog-js`. The key and host live in `posthog` in each `src/environments/environment*.ts`. The
public project key is committed in `environment.prod.ts` and `environment.staging.ts` (it ships in
the bundle anyway); `environment.ts` keeps it empty, so local dev and tests never load PostHog and
every call is a no-op. No CI variables are needed. Host: `https://eu.i.posthog.com`.

What is sent: the user is identified by the internal user id only (no email or name) and reset on
logout; every event carries `platform: web`. Pageviews come from PostHog's history-change capture.
Events: `signup`, `first_lookup`, `first_save` (once per user or guest on a device),
`review_session_completed`, `book_opened`, `book_progress` (`milestone` 25/50/75/100, once per book
on a device), `share_link_created`, `share_link_opened`, `subscribe_started`. A word or meaning shared
from Discover opens on the public dictionary page, which the backend serves without this client: that
page sends its own `share_link_opened` and `share_link_created` (`kind` `word` or `sense`, `place`
`dictionary`) to the same project. D1/D7/D30 return is a
PostHog retention insight, not an event. Autocapture is off and session replay is off, with inputs
masked should it ever be enabled.

## Greyed-controls harness

Every control that greys out on a condition rather than on a request in flight
carries one line saying what the reader still has to do. Those screens sit
behind a signed-in account and live backend state, which makes them awkward to
check by hand, so the harness gathers them onto one page with a toggle for each
blocking condition:

```
npm run harness
```

That writes `tools/disabled-states-harness.html` — open it from disk. Its CSS
is compiled from the real component `.less` files, so rerun it after a style
change; the markup and copy are mirrors, and each card names the template and
line it mirrors. Taiga textfields and switches, Font Awesome glyphs and the
shipping fonts are stand-ins, so read spacing as indicative and wording as
exact. The command also writes a gitignored `.artifact.html` twin, which is the
same page without the document wrapper, for publishing.

## Dependency updates

Dependabot (`.github/dependabot.yml`) opens its pull requests against
`develop`, never `main`. Angular and Taiga UI each move as one pull request,
majors included, because their packages only install at matching versions;
other minor and patch bumps come grouped, and any other major gets its own.

`.github/workflows/dependabot-triage.yaml` checks each of them on a GitHub
runner with the checks the deploy pipeline runs beside its build: `npm ci`,
lint, unit tests and a staging build. Claude Code then reviews the update and,
when a check failed, tries a small fix (`ng update` migrations for an Angular
major). It runs with no GitHub credentials and no web tools. The workflow
re-runs the checks itself and pushes Claude's edits to the pull request branch
only when they pass. GitHub Actions and Docker updates are reviewed, never
edited. The Playwright smoke tests still run only in the deploy pipeline.

The verdict is a label (`deps:safe`, `deps:ai-fixed`, `deps:needs-work`) and a
comment updated on each run. Nothing merges automatically: merging to
`develop` deploys staging and, by default, production. The job needs the
Dependabot secret `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`, then
`gh secret set CLAUDE_CODE_OAUTH_TOKEN --app dependabot`).
