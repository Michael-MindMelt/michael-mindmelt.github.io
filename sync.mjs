import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile, appendFile, readFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { enhance } from './fast.mjs';

const primary = 'https://games.michaellilili.chatgpt.site';
const mirror = 'https://michael-mindmelt.github.io';
const required = ['/', '/en/', '/drakheir/', '/en/drakheir/', '/court-of-awe/', '/en/court-of-awe/'];
const output = new Map();
const assets = new Map();
const offline = process.argv[2] === '--dist' && !process.env.GITHUB_ACTIONS;

async function get(path) {
  if (offline) return readFile(process.argv[3] + path.split('?')[0] + (path.endsWith('/') ? 'index.html' : ''));
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(primary + path, { cache:'no-store', redirect:'error', signal:AbortSignal.timeout(25000) });
      assert.equal(res.status, 200, path + ' HTTP ' + res.status);
      const bytes = Buffer.from(await res.arrayBuffer());
      assert(bytes.length > 0 && bytes.length < 24 * 1024 * 1024, 'Unexpected file size at ' + path);
      return bytes;
    } catch (error) {
      if (attempt === 3) throw error;
      await sleep(1500 * attempt);
    }
  }
}
async function pool(items, use) {
  const it = items.values();
  await Promise.all(Array.from({length:4}, async () => { for (const item of it) await use(item); }));
}
function addAsset(path) {
  assert(/^\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:webp|jpe?g|png|svg|woff2|js|css|avif|gif|mp4|txt)(?:\?v=[\w.-]+)?$/i.test(path), 'Unsupported asset path');
  const file = path.split('?')[0];
  assert(!assets.has(file) || assets.get(file) === path, 'Inconsistent asset versions: ' + file);
  assets.set(file,path);
}
const sitemap = (await get('/sitemap.xml')).toString();
const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([,link]) => {
  const u = new URL(link);
  assert(u.origin === primary && /^\/(?:[a-z0-9-]+\/)*$/.test(u.pathname) && link === primary + u.pathname);
  return u.pathname;
});
assert(pages.length <= 100 && new Set(pages).size === pages.length && required.every(path => pages.includes(path)), 'Incomplete sitemap');
await pool(pages, async path => {
  const page = (await get(path)).toString().replaceAll('\r\n','\n');
  const footer = page.lastIndexOf('</footer>');
  assert(footer > 0 && page.includes('</body></html>') && page.includes('rel="canonical" href="' + primary + path + '"'));
  // Do not carry over the primary host's injected scripts or site verification.
  const html = (page.slice(0, footer + 9) + '</body></html>')
    .replace(/<meta name="(?:google-site-verification|msvalidate\.01)"[^>]*>\s*/gi, '')
    .replaceAll(primary + '/assets/', mirror + '/assets/')
    .replace('property="og:url" content="' + primary, 'property="og:url" content="' + mirror);
  assert(html.includes('Michael Li') && html.includes('<main id="main"') && html.includes('</main>'));
  assert(!/google-site-verification|msvalidate\.01|cdn-cgi|cloudflareinsights|mailto:|feishu\.cn/i.test(html));
  assert(html.includes('property="og:url" content="' + mirror + path + '"'));
  assert(!html.slice(html.indexOf('<body')).includes(primary), 'Page body depends on primary host');
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]);
  assert(scripts.length === 2 && scripts[0] === '<script type="application/ld+json">' && /^<script src="\/assets\/site\.js(\?v=[\w.-]+)?" defer>$/.test(scripts[1]), 'Unexpected script');
  for (const [,asset] of html.matchAll(/(?:href|src|data-motion)="(\/assets\/[^"]+)"/g)) addAsset(asset);
  for (const [,route] of html.matchAll(/<a [^>]*href="(\/[^"#?]*)/g)) {
    assert(route.startsWith('/assets/') || pages.includes(route), 'Unmirrored route: ' + route);
  }
  output.set(path + 'index.html', html);
});
addAsset('/assets/Manrope-LICENSE.txt');
await pool(assets, async path => {
  const bytes = await get(path);
  assert(!/^\s*(?:<!doctype html|<html)/i.test(bytes.subarray(0,120).toString()), 'Invalid asset: ' + path);
  const file = path.split('?')[0];
  if (file.endsWith('.css')) {
    for (const [,ref] of bytes.toString().matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) {
      if (ref.startsWith('data:')) continue;
      const u = new URL(ref,primary + file);
      assert(u.origin === primary && assets.has(u.pathname), 'Missing stylesheet asset');
    }
  }
  output.set(file,bytes);
});
enhance(output);
output.set('/robots.txt', 'User-agent: *\nAllow: /\n');
const hash = createHash('sha256');
for (const path of [...output.keys()].sort()) hash.update(path).update('\0').update(createHash('sha256').update(output.get(path)).digest());
const revision = hash.digest('hex');
output.set('/revision.txt', revision + '\n');
let changed = true;
if (process.env.GITHUB_EVENT_NAME === 'schedule') {
  const res = await fetch(mirror + '/revision.txt', {signal:AbortSignal.timeout(15000), redirect:'error'});
  changed = res.status !== 200 || (await res.text()).trim() !== revision;
}
if (changed) {
  const folder = await mkdtemp('.build-');
  for (const [path,body] of output) {
    await mkdir(dirname(folder + path),{recursive:true});
    await writeFile(folder + path,body);
  }
  await rename(folder, '_site');
}
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\n');
console.log({ pages:pages.length, assets:assets.size, revision, changed });
