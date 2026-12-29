// Capture only the public first screen. No real accounts, API calls or analytics during the build.
import {execFileSync} from 'node:child_process';
import {readFile, readdir, writeFile, unlink} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {chromium} from 'playwright';

const dir = process.argv[2] ?? 'dist/almonium-fe/browser';
const indexPath = join(dir, 'index.html');
// Re-running the script on a built directory must measure the original request order.
const index = (await readFile(indexPath, 'utf8'))
  .replace(/<link data-startup [^>]+>/g, '')
  .replace(/<script id="startup-monitor">[\s\S]*?<\/script>/g, '');
const monitor = await readFile(new URL('./startup-monitor.js', import.meta.url), 'utf8');

function withHints(html, api, modules, landingFonts) {
  // CSS follows the inlined critical styles. Start its download early without changing the cascade.
  const css = html.match(/<link rel="stylesheet" href="(styles-[\w-]+\.css)"/)?.[1];
  const hints = [
    `<link data-startup rel="preconnect" href="${api}">`,
    ...(css ? [`<link data-startup rel="preload" href="/${css}" as="style">`] : []),
    ...(landingFonts ?? []).map(file => `<link data-startup rel="preload" href="/media/${file}" as="font" type="font/woff2" crossorigin>`),
  ];
  const scripts = modules.map(path => `<link data-startup rel="modulepreload" href="${path}" fetchpriority="low">`);
  // On the homepage, don't let speculative JS requests compete with the render-blocking stylesheet.
  // A classic script after that stylesheet runs as soon as the CSS is ready.
  const preload = landingFonts
    ? `<template id="landing-modules">${scripts.join('')}</template>`
      + '<script>document.head.append(document.getElementById("landing-modules").content)</script>'
    : scripts.join('');
  // Both entry documents need the monitor even if main.js never downloads.
  if (!html.includes('<title>')) throw new Error('Missing startup monitor insertion point');
  return html.replace('<title>', () => '<script id="startup-monitor">' + monitor + '</script><title>')
    .replace('</title>', '</title>' + hints.join('')).replace('</head>', preload + '</head>');
}

const browser = await chromium.launch({channel: 'chrome'});
try {
  const page = await browser.newPage({serviceWorkers: 'block', locale: 'en'});
  // Snapshot requests at the first render, before analytics or deferred sections load.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('app-landing .hero')) return;
      observer.disconnect();
      window.firstScreenModules = performance.getEntriesByType('resource')
        .map(entry => new URL(entry.name))
        .filter(url => url.origin === location.origin && /^\/chunk-[\w-]+\.js$/.test(url.pathname))
        .map(url => url.pathname);
    });
    observer.observe(document, {childList: true, subtree: true});
  });
  // The session request starts after bootstrap imports, before the router loads a page.
  let api;
  const bootstrap = new Set();
  await page.route('**/*', route => {
    const {origin, pathname} = new URL(route.request().url());
    if (pathname === '/v1/users/me') api = origin;
    if (origin !== 'https://preview.invalid') return route.abort();
    if (!api && /^\/chunk-[\w-]+\.js$/.test(pathname)) bootstrap.add(pathname);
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
      .filter(style => style.textContent.includes('.hero-copy') || style.textContent.includes('.demo-source') || style.textContent.includes('.public-brand'));
    if (styles.length !== 3) throw new Error('Missing public navigation or landing styles');
    return '<div id="landing-preview">' + styles.map(style => style.outerHTML).join('')
      + '<style>@media(max-width:690px){#landing-preview .public-links{display:none}}</style>'
      + navbar.outerHTML + main.closest('app-landing').outerHTML + '</div>';
  });
  const chunks = [...new Set(await page.evaluate(() => window.firstScreenModules))].sort();
  if (!api || !bootstrap.size || chunks.length <= bootstrap.size) throw new Error('Missing startup requests');
  const fonts = (await readdir(join(dir, 'media'))).filter(file =>
    /^(literata-latin-600|ibm-plex-sans-latin-400)-normal-[\w-]+\.woff2$/.test(file));
  await writeFile(indexPath, withHints(index, api, [...bootstrap].sort()));
  const html = withHints(index, api, chunks, fonts)
    .replace('<app-root>', () => preview + '<app-root>')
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
