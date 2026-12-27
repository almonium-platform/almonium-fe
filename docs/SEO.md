# Search engines for books, chapters and the dictionary

**Last updated:** 2026-12-24
**Backlog it tracks:** `../almonium-be/docs/ALMONIUM_BACKLOG.md` items 2.1 (server-rendered
public pages), 2.2 (sitemap, canonical URLs, Book markup) and 2.17 (public dictionary).

The public catalogue is the acquisition surface: `/books/{editionSlug}` (the book
page) and `/books/{editionSlug}/{sequence}` (a chapter in the reader). Both are
public routes with no login wall. This document says what is in place, how to
check it, and what to do next, in order.

## Decision so far

- **Books and chapters.** The sitemap, robots.txt, canonical URLs and
  JSON-LD work with the client-rendered app, and every book added later shows up
  in the sitemap without any further work. Googlebot renders JavaScript, in a
  delayed second pass; Bing, most AI crawlers and link previews mostly do not.
- **Book SSR waits** until the book and reader pages stop changing weekly, or until
  Search Console shows chapters not being indexed (see step 5 below). The cost of
  SSR does not grow with the number of books, so waiting costs nothing.
- **Content that ranks is ours, not Gutenberg's.** Bare public-domain chapter
  text is duplicate content. The companion translation, CEFR level, chapter
  descriptions and word lists are what only Almonium has; they must be in the
  rendered page.

## What is in place

| Piece | Where | Behaviour |
|---|---|---|
| Books and public pages | `almonium-be` `SitemapOpenController` + `BookSitemapService` at `GET /v1/public/sitemap-books.xml` and `/v1/public/sitemap-books-{n}.xml` from the second file on | Public pages (`/`, `/read`, `/discover`, `/play`, `/pricing`, legal), author and series pages, every catalogue book, and each chapter by its **processor sequence** (not 1..n; a book can start at chapter 11). Chapter sequences come from the processor's `/public/editions/chapter-sequences/` in one call. The document is rebuilt every hour (`SitemapRefreshTask`) and served from memory in milliseconds; a failed rebuild keeps the last good one, and until the processor first answers books are listed without chapters. Withdrawn books are excluded by the entity. URLs use `app.web-domain`. |
| Sitemap index and child XML files on the app domain | `almonium-infra` `nginx-configs/spa.conf` (copied to this repo's `nginx.conf`) | Proxied to the API of the same environment, like the certificate routes. |
| `robots.txt` | `public/robots.txt` (production), nginx (staging) | Production: disallows signed-in areas, private reader, shared links, profiles and Discover opened on a word (`/discover*?text=`); points at the sitemap. Staging: nginx answers `Disallow: /`. |
| Staging noindex | `spa.conf` | Every staging response carries `X-Robots-Tag: noindex, nofollow`. Other hosts sharing the file (famsub) are untouched. |
| Head tags | `src/app/shared/seo/page-seo.service.ts` | One owner for title, description, canonical link, Open Graph and JSON-LD; `clear()` on leaving the page. Canonical/`og:url` use `environment.feUrl` and drop the query (`?parallel=` companion), so each chapter is one page to a search engine. |
| Book page | `sections/read/book/book.component.ts` | schema.org `Book`: name, author, description, `inLanguage`, `educationalLevel` (CEFR), cover. |
| Chapter page | `sections/read/reader/reader.component.ts` | schema.org `Chapter` with `position`, `url`, `isPartOf` Book. Private imports (`/reader/private/…`) get a title only: no canonical, no JSON-LD. |
| Default description | `src/index.html` | For pages that set none, and for crawlers that run no JavaScript. |
| Tests | `page-seo.service.spec.ts`, `e2e/chapter-vocabulary.spec.ts`, `BookSitemapServiceTest` | Canonical, JSON-LD and clean-up across book → chapter → chapter navigation. |

## Dictionary

`/sitemap.xml` is the single index to submit. It links to
`/sitemap-books.xml` for existing pages, books, chapters and summaries
(cut into files of 40,000 addresses at most since 25 December 2026: the first
keeps that address, the rest are `/sitemap-books-2.xml` and on, a book and its
chapters always in one file),
`/sitemap-dictionary.xml` for the hub and language directories, and one
`/sitemap-dictionary-{language}-{part}.xml` per batch of up to 10,000
published headwords. The backend checks Lexicon every five minutes. Allow
time after a restart for the dictionary maps to appear.

Since 26 December 2026 the index gives each file a `<lastmod>`: the newest
date of a page in it. This is the signal that brings a search engine back to
a file that changed; without it Google re-read all 54 files at its own pace.
A dictionary page's date is its entry's last change in Lexicon. A book and
its chapters share the date their text last differed in the backend's own
copy (`book_text_copy.changed_at`), which stays put when Studio is merely
asked again. Pages with no known date (the public pages, summaries, the
dictionary directories, a book not copied yet) carry none rather than a guess.

Every dictionary page links to Discover opened on its word
(`/discover/de?text=Haus`). `robots.txt` closes those addresses
(`Disallow: /discover*?text=`, 24 December 2026): there is one for every
word, and it shows a crawler nothing its dictionary page does not. That day
ClaudeBot and GPTBot asked for 12 pages a second, 3,287 of 7,107 in ten
minutes being such addresses. `/discover` and `/discover/de` stay open and in
the sitemap. This is a block on crawling, not a noindex: if Search Console
shows these addresses as "Indexed, though blocked by robots.txt", mark the
link on the dictionary page (`DictionaryPages` in the backend)
`rel="nofollow"`.

The public footer and Discover use ordinary links. Nginx sends
`/dictionary`, its subpaths and the sitemap files to Spring as anonymous
requests. Keep these paths out of Angular service worker navigation.
The local Angular server uses `proxy.local.cjs` with the backend on port 9998.
To check a deployment, fetch a sitemap URL such as `/dictionary/de/Haus`
with JavaScript disabled. Verify the canonical URL, definition, example and
Discover link in the HTML. Check a missing word returns 404. Inspect a
sample from each language in Search Console.

## Book summaries

The public footer links to `/summaries`. Each reviewed English original with
`hasSummary` links to `/summaries/{workSlug}`. This is one client-rendered
page for both the short plot and all chapter recaps, with an Article about the
Book, a canonical URL and direct links to the original chapter sequences.
The API adds the index and eligible summaries to the existing sitemap. Nginx
checks `/public/summary-pages/{workSlug}` before serving the app shell.
The summaries API applies the same country restrictions as the reader.

A book's summary also exists in the language of each of our translations of
the book, at `/summaries/{workSlug}/{language}` (`/summaries/great-expectations/fr`).
The translated book's page links to it through `summaryPath`. Every version
names the others with `hreflang` links and a row of language links under the
byline, its document title is in its own language (`summaryPageTitle`), and the
sitemap lists each one. Nginx checks
`/public/summary-pages/{workSlug}/{language}` the same way.

After deployment inspect a summary in Search Console, including the rendered
recaps and links. Check the original book page still shows no spoilers.

## Checklist after deploy

1. `curl -s https://staging.almonium.com/robots.txt` shows `Disallow: /`, and
   `curl -sI https://staging.almonium.com/books/x | grep -i x-robots` shows noindex.
2. `curl -s https://almonium.com/robots.txt` shows the production file with the
   `Sitemap:` line.
3. Check `/sitemap.xml` for the book and dictionary files.
   `curl -s https://almonium.com/sitemap-books.xml | head` lists books and chapter
   URLs. If a book has no chapter URLs, the backend log has
   `Sitemap lists {slug} without chapters`.
4. Open a book and a chapter, inspect `<head>`: one `link[rel=canonical]`, one
   `application/ld+json`. Paste the URL into
   <https://search.google.com/test/rich-results>.

## Backlog, in order

### 1. Google Search Console (owner, ~30 min) — do first

- Add the **domain property** `almonium.com` (DNS TXT record at Porkbun; this
  covers every subdomain and protocol).
- Submit `https://almonium.com/sitemap.xml`.
- URL Inspection → *Test live URL* on one book page and one chapter page. The
  rendered HTML screenshot answers whether client rendering is enough.
- Do the same in Bing Webmaster Tools (it can import from Search Console); Bing
  also feeds DuckDuckGo and several AI assistants.

### 2. Real "not found" for missing books and chapters

On a direct visit to `/books/:slug` or `/books/:slug/:sequence`, nginx asks the
product API whether the route exists. The API checks the published shelf and,
for chapter URLs, the Studio's exact chapter sequences. An existing page serves
Angular, a missing page serves `book-not-found.html` with HTTP 404, and a Studio
lookup failure returns HTTP 503. Requests for book and chapter content still
apply the reader's country restrictions.

Every other path is checked against the app's own pages (7 December 2026).
On `almonium.com` and staging, nginx's `$almonium_app_page` map lists the
top-level routes of `src/app/app.routes.ts`; a path outside it (`/nonsense`,
`/pricing/x`) is answered **404** with the app, which shows its not-found page.
Before, it was a 200 that Search Console counts as a soft 404. A new top-level
route must be added to that map, or its direct visits answer 404. Other hosts
sharing the file (famsub) keep the old behaviour.

A path ending in a slash (`/books/x/`, `/pricing/`) answers **301** to the same
path without it, query kept, so each page has one address
(`$almonium_slash_redirect`, Almonium hosts only). The bundle's folders
(`assets`, `chat`, `email`, `icons`, `media`) are left out, since nginx adds the
slash back to a folder and the two would loop; a new top-level folder in
`public/` joins that list.

Sign-in and account pages (`/auth`, `/login`, `/reset-password`, `/logout`,
`/change-email`, `/verify-email`) answer `X-Robots-Tag: noindex` on production
and are no longer in `robots.txt` (7 December 2026). A robots.txt block only
stops crawling: Google indexed `/auth` from links without reading it
("Indexed, though blocked by robots.txt"). It has to fetch a page to see its
noindex, so a page that must leave search is unblocked, not blocked.

### 3. Richer pages and markup (S–M)

- Landing (`/`) and catalogue (`/read`) through `PageSeoService.describe`, so
  they carry canonical and Open Graph tags too (the landing page is the most
  important page).
- Book JSON-LD `hasPart` with the chapter list, and `workExample`/`translationOfWork`
  between editions of one work (`workSlug`).
- `hreflang` alternates between the language editions of one work, both in the
  head and in the sitemap (`xhtml:link`).
- `og:image` for the book page: the cover exists, but a generated 1200×630 card
  (as `CertificateImageRenderer` does) unfurls better.
- Make sure the chapter descriptions, level estimate and chapter words render as
  text on the chapter page (they do today; keep it that way when redesigning).

### 4. Sitemap at scale (S, when the catalogue grows)

- Done 2026-11-27: one bulk processor call and an hourly in-memory build. At 475
  books the per-book calls took ~130 s and timed out on staging and production;
  the request now takes under 10 ms and the rebuild ~0.4 s.
- Done 2026-12-26: `<lastmod>` on books, chapters and every file in the index
  (see "Dictionary" above). Summaries still have no date: Studio's summary
  index sends none. Do not fake one (Google ignores sitemaps whose lastmod is
  always "now").
- Split the book file further before it reaches 50,000 URLs.

### 5. Hybrid SSR for `/books/**` (L) — backlog 2.1

**When:** the book/reader pages are stable, and either Search Console shows
chapters stuck in *Discovered – currently not indexed* / *Crawled – currently
not indexed*, or Bing/AI-crawler traffic matters.

**Shape:** `ng add @angular/ssr`, then in `app.routes.server.ts`
`RenderMode.Server` for `books/:slug` and `books/:slug/:sequence`, and
`RenderMode.Client` for `**`. Everything else stays a client app.

**Work it involves:**

- *Browser-only code on those routes* must not run on the server: guard with
  `isPlatformBrowser` or move to `afterNextRender`. Known suspects:
  `ReaderPositionStorage` and other `localStorage` use, `ReaderDomService`,
  scroll/resize listeners in the reader, `matchMedia`, Firebase initialisers in
  `app.config.ts`/`initializers/`, Stream chat, `gtag`. The inline theme script
  in `index.html` is fine (it runs in the browser only).
- *Data:* the public book, chapters and text endpoints need no cookies or CSRF;
  use `HttpClient` with `withFetch()` and let `TransferState` (default HTTP
  transfer cache) stop the browser from fetching them again.
- *Status codes:* Preserve the existing 404 for missing books and chapters with
  `RESPONSE_INIT` when Angular handles the response.
- *i18n:* runtime `$localize` must load the right locale per request on the
  server (see the i18n memory/README note).
- *Deploy:* the container becomes a Node server (Angular's `server.mjs`), or
  nginx in front of it for static assets. That changes this repo's `Dockerfile`
  and the infra `services/almonium-fe` Compose file and `spa.conf`; memory on the
  ARM64 host goes up by one Node process per environment.
- *Alternative:* build-time prerendering (`RenderMode.Prerender` +
  `getPrerenderParams` reading the catalogue) keeps nginx static, but needs a
  rebuild for every new book and makes the image grow with the chapter count.
  Fine for book pages, a stretch for chapters.
- *Stop-gap if needed before SSR:* the certificate pattern (nginx hands known
  crawlers a bare HTML page from the API) works for books too, but Google calls
  it a workaround, and the two versions must say the same thing.

### 6. Content that only Almonium has (ongoing) — backlog 2.3

"50 useful words from *Book*" pages and similar, built from the processor's
artifacts. These can rank where the bare text cannot.
