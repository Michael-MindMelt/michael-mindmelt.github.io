import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { enhance } from './fast.mjs';
const origin = 'https://michael-mindmelt.github.io';
const pages = new Map();
for (const lang of ['', '/en']) {
  for (const route of ['/', '/drakheir/', '/court-of-awe/', '/team/']) {
    const path = lang + route;
    pages.set(path, await readFile(new URL('./pages' + path + 'index.html', import.meta.url), 'utf8'));
  }
}

assert.equal(process.argv.length, 2, 'Run node sync.mjs without a remote or source folder.');
assert.equal(origin, 'https://michael-mindmelt.github.io');
const required = ['/', '/drakheir/', '/court-of-awe/', '/team/'];
for (const path of required) {
  assert(pages.has(path) && pages.has('/en' + path), 'Missing translation for ' + path);
}

const output = new Map();
const assets = new Map();
function addAsset(path) {
  assert(/^\/assets\/[\w-]+\.(?:webp|jpe?g|png|svg|woff2|js|css|avif|gif|mp4|txt)(?:\?v=[\w.-]+)?$/i.test(path), 'Unsupported asset: ' + path);
  const file = path.split('?')[0];
  assert(!assets.has(file) || assets.get(file) === path, 'Inconsistent asset versions: ' + file);
  assets.set(file, path);
}

for (const [path, html] of pages) {
  assert(/^\/(?:[a-z0-9-]+\/)*$/.test(path), 'Invalid route: ' + path);
  const zh = path.replace(/^\/en\//, '/');
  const en = '/en' + zh;
  assert(html.includes('rel="canonical" href="' + origin + path + '"'));
  assert(html.includes('property="og:url" content="' + origin + path + '"'));
  assert(html.includes('property="og:image" content="' + origin + '/assets/'));
  assert(html.includes('href="' + (path === zh ? en : zh) + '" lang="'));
  for (const [lang, url] of [['zh-CN', zh], ['en', en], ['x-default', zh]]) {
    assert(pages.has(url) && html.includes('hreflang="' + lang + '" href="' + origin + url + '"'));
  }
  assert(html.includes('Michael Li') && html.includes('<main id="main"') && html.includes('</main>'));
  assert(!/google-site-verification|msvalidate\.01|cdn-cgi|cloudflareinsights|feishu\.cn|\.chatgpt\.site|127\.0\.0\.1|noindex|href="#\//i.test(html));
  assert(html.includes('href="mailto:michaelmindmelt@gmail.com"'));
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]);
  assert(scripts.length === 2 && scripts[0] === '<script type="application/ld+json">' && /^<script src="\/assets\/site\.js(?:\?v=[\w.-]+)?" defer>$/.test(scripts[1]), 'Unexpected script');
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)[1])['@graph'];
  assert(graph.some(item => item['@type'] === 'Person' && item['@id'] === origin + '/#michael-li'));
  assert(graph.some(item => item.url === origin + path && item['@id'] === origin + path + '#webpage'));
  for (const item of graph) assert(item['@id'].startsWith(origin + '/'), 'Unexpected entity ID');
  for (const [, asset] of html.matchAll(/(?:href|src|srcset|data-motion)="(\/assets\/[^"]+)"/g)) addAsset(asset);
  for (const [, target] of html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)) {
    const url = new URL(target, origin + path);
    if (url.href === 'mailto:michaelmindmelt@gmail.com') continue;
    if (url.origin !== origin) {
      assert.equal(url.protocol, 'https:', 'Unsupported link: ' + target);
      continue;
    }
    if (url.pathname.startsWith('/assets/')) continue;
    assert(pages.has(url.pathname), 'Missing route: ' + target);
    if (url.hash) assert(pages.get(url.pathname).includes('id="' + url.hash.slice(1) + '"'), 'Missing anchor: ' + target);
  }
  output.set(path + 'index.html', html);
}

addAsset('/assets/Manrope-LICENSE.txt');
for (const path of assets.keys()) {
  const bytes = await readFile(new URL('.' + path, import.meta.url));
  assert(bytes.length > 0 && bytes.length < 24 * 1024 * 1024, 'Unexpected file size: ' + path);
  assert(!/^\s*(?:<!doctype html|<html)/i.test(bytes.subarray(0, 120).toString()), 'Invalid asset: ' + path);
  if (path.endsWith('.css')) {
    for (const [, ref] of bytes.toString().matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) {
      if (ref.startsWith('data:')) continue;
      const url = new URL(ref, origin + path);
      assert(url.origin === origin && assets.has(url.pathname), 'Missing stylesheet asset');
    }
  }
  output.set(path, bytes);
}

enhance(output);
for (const [path, html] of output) {
  if (!path.endsWith('/index.html')) continue;
  assert(!/Local preview|127\.0\.0\.1|file:\/\/|id="portfolio"/i.test(html), 'Preview content: ' + path);
  if (path.endsWith('/drakheir/index.html')) {
    assert.equal(new Set([...html.matchAll(/<video src="(\/assets\/drakheir-spell-[a-z]+\.mp4)"/g)].map(m => m[1])).size, 6);
  }
}
const locations = [...pages.keys()].map(path => '<url><loc>' + origin + path + '</loc></url>');
output.set('/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + locations.join('\n') + '\n</urlset>\n');
output.set('/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n');

const hash = createHash('sha256');
for (const path of [...output.keys()].sort()) hash.update(path).update('\0').update(createHash('sha256').update(output.get(path)).digest());
const revision = hash.digest('hex');
output.set('/revision.txt', revision + '\n');
for (const [path, body] of output) {
  const file = join('_site', path);
  await mkdir(dirname(file), {recursive: true});
  await writeFile(file, body);
}
console.log({ pages: pages.size, assets: assets.size, revision });
