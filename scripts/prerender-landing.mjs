// Capture only the public first screen. No real accounts, API calls or analytics during the build.
import {execFileSync} from 'node:child_process';
import {readFile, writeFile, unlink} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {chromium} from 'playwright';

const dir = process.argv[2] ?? 'dist/almonium-fe/browser';
const index = await readFile(join(dir, 'index.html'), 'utf8');
const browser = await chromium.launch({channel: 'chrome'});
try {
  const page = await browser.newPage({serviceWorkers: 'block', locale: 'en'});
  const chunks = new Set();
  await page.route('**/*', route => {
    const {origin, pathname} = new URL(route.request().url());
    if (origin !== 'https://preview.invalid') return route.abort();
    if (/^\/chunk-[\w-]+\.js$/.test(pathname)) chunks.add(pathname);
    if (pathname === '/') return route.fulfill({contentType: 'text/html', body: index});
    if (/^\/[\w-]+\.(js|css)$/.test(pathname)) return route.fulfill({path: join(dir, pathname)});
    return route.abort();
  });
  await page.goto('https://preview.invalid/');
  await page.locator('app-landing .hero h1').waitFor();
  await page.locator('app-public-navbar .public-links').waitFor();
  const preview = await page.evaluate(() => {
    const hero = document.querySelector('app-landing .hero');
    const main = hero.closest('main');
    main.replaceChildren(hero);
    main.closest('.landing-page').replaceChildren(main);
    const navbar = document.querySelector('app-public-navbar');
    // Wait for the verified session before offering sign-in or account actions.
    navbar.querySelector('.nav-actions').style.visibility = 'hidden';
    const styles = [...document.querySelectorAll('style')]
      .filter(style => style.textContent.includes('.hero-copy') || style.textContent.includes('.public-brand'));
    if (styles.length !== 2) throw new Error('Missing public navigation or landing styles');
    return '<div id="landing-preview">' + styles.map(style => style.outerHTML).join('')
      + '<style>@media(max-width:690px){#landing-preview .public-links{display:none}}</style>'
      + navbar.outerHTML + main.closest('app-landing').outerHTML + '</div>';
  });
  // Keep index.html and the service worker's hash of it unchanged for every other route.
  const html = index.replace('<app-root>', () => preview + '<app-root>')
    .replace('media="print" data-beasties-media="all"', 'media="all"');
  await writeFile(join(dir, 'landing.html'), html);

  // main.js imports the actual bootstrap code dynamically. Keep that code available offline,
  // without installing the reader, games, settings and every other route for a first visit.
  const config = JSON.parse(await readFile('ngsw-config.json', 'utf8'));
  config.assetGroups.find(group => group.name === 'app').resources.files.push(...chunks);
  const temporary = join(relative(process.cwd(), dir), '..', 'ngsw-landing.json');
  await writeFile(temporary, JSON.stringify(config));
  try {
    execFileSync(process.execPath, ['node_modules/@angular/service-worker/ngsw-config.js',
      relative(process.cwd(), dir), temporary], {stdio: 'inherit'});
  } finally {
    await unlink(temporary);
  }
} finally {
  await browser.close();
}
