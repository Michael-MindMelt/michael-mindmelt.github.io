import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// This runs after the original markup and all referenced assets have been checked.
export function enhance(output) {
  const css = output.get('/assets/style.css').toString().replaceAll('url(manrope.woff2)', 'url(/assets/manrope.woff2)');
  const js = output.get('/assets/site.js').toString();
  const logo = 'data:image/svg+xml;base64,' + Buffer.from(output.get('/assets/ml.svg')).toString('base64');
  assert(!/<\/style|@import\b/i.test(css) && !/<\/script|<!--/i.test(js), 'Unexpected inline markup');
  for (const [, url] of css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) {
    assert(url.startsWith('data:') || (url.startsWith('/assets/') && output.has(url.split('?')[0])), 'Unresolved CSS asset');
  }
  const worker = '/ml-sw.js';
  const ux = '(' + browser.toString() + ')(' + JSON.stringify(worker) + ');';
  for (const [file, src] of output) {
    if (!file.endsWith('/index.html')) continue;
    const html = src.toString()
      .replace(/<link rel="preload" as="font"[^>]*>/g, '')
      .replace(/<link rel="stylesheet" href="\/assets\/style\.css(?:\?v=[\w.-]+)?">/, () => '<style>' + css + '</style>')
      .replace(/<script src="\/assets\/site\.js(?:\?v=[\w.-]+)?" defer><\/script>/, '')
      .replaceAll('"/assets/ml.svg"', '"' + logo + '"')
      .replace('</body>', () => '<script>' + js + '\n</script><script>' + ux + '</script></body>');
    assert(html.includes('<style>') && html.includes(logo) && html.includes(ux));
    assert(!/<script src=|<link rel="stylesheet"/i.test(html), 'Unexpected blocking resource');
    output.set(file, html);
  }
  // Only small, public, visited files qualify. The worker has no prefetch list.
  const manifest = {};
  let remaining = 4 * 1024 * 1024;
  for (const file of [...output.keys()].sort()) {
    if (!/\/index\.html$|^\/assets\/[\w-]+\.(?:avif|webp|png|jpe?g|woff2)$/i.test(file) || file.endsWith('-demo.webp')) continue;
    const data = output.get(file), size = Buffer.byteLength(data);
    if (size > Math.min(remaining, 384 * 1024)) continue;
    manifest[file.replace(/index\.html$/, '')] = [size, createHash('sha256').update(data).digest('hex')];
    remaining -= size;
  }
  output.set(worker, '(' + offline.toString() + ')(' + JSON.stringify(manifest) + ');\n');
  return output;
}

function browser(worker) {
  const retried = new WeakSet();
  function retry(img) {
    if (!(img instanceof HTMLImageElement) || retried.has(img) || !img.complete || img.naturalWidth ||
        (img.currentSrc && img.currentSrc !== img.src) || img.closest('dialog') || img.nextElementSibling?.matches('.case-play') || !img.src) return;
    const url = new URL(img.src);
    if (url.origin !== location.origin || !url.pathname.startsWith('/assets/') ||
        url.pathname.endsWith('-demo.webp') || url.search || img.srcset) return;
    retried.add(img);
    setTimeout(() => {
      if (!img.isConnected || img.src !== url.href || img.naturalWidth) return;
      url.search = '?ml-retry=1';
      img.src = url.href;
    }, 600);
  }
  document.addEventListener('error', event => retry(event.target), true);
  for (const img of document.images) retry(img);

  if (!('serviceWorker' in navigator) || !window.isSecureContext || window.top !== window) return;
  async function start() {
    const sw = navigator.serviceWorker;
    const prior = await sw.getRegistration('/');
    const existing = prior?.active || prior?.waiting || prior?.installing;
    if (existing && existing.scriptURL !== location.origin + worker) return;
    await sw.register(worker, { scope: '/', updateViaCache: 'none' });
    if (sw.controller) return;
    // The first page is already open when the worker installs. Reuse the browser's
    // HTTP cache, without fetching pages, posters or demos the reader hasn't seen.
    const active = (await sw.ready).active;
    if (active?.scriptURL !== location.origin + worker) return;
    const seen = new Set();
    function remember(img) {
      if (!(img instanceof HTMLImageElement) || !img.complete || !img.naturalWidth || !img.src) return;
      const url = new URL(img.currentSrc || img.src);
      if (url.origin !== location.origin || !url.pathname.startsWith('/assets/') || seen.has(url.pathname)) return;
      seen.add(url.pathname);
      active.postMessage({ type: 'seen', path: url.pathname });
    }
    active.postMessage({ type: 'seen', path: location.pathname });
    for (const img of document.images) remember(img);
    document.addEventListener('load', event => remember(event.target), true);
  }
  const run = () => start().catch(() => {});
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 1200 });
  else setTimeout(run, 0);
}

function offline(files) {
  const cacheName = 'ml-portfolio-v1';
  const maxAge = 7 * 24 * 3600 * 1000;
  const allowed = path => Object.hasOwn(files, path);
  async function save(path, response) {
    if (response.status !== 200 || response.redirected || response.type === 'opaque' ||
        /\bno-store\b/i.test(response.headers.get('cache-control') || '')) return;
    const [size, expected] = files[path];
    const data = await response.arrayBuffer();
    if (data.byteLength !== size) return;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    if (Array.from(digest, n => n.toString(16).padStart(2,'0')).join('') !== expected) return;
    const headers = new Headers(response.headers);
    headers.delete('content-encoding');
    headers.delete('content-length');
    headers.delete('vary');
    headers.set('X-ML-Saved', String(Date.now()));
    headers.set('X-ML-Hash', expected);
    await (await caches.open(cacheName)).put(path, new Response(data, { headers }));
  }
  async function lastGood(path) {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(path);
    if (!hit) return;
    if (allowed(path) && hit.headers.get('X-ML-Hash') === files[path][1] &&
        Number(hit.headers.get('X-ML-Saved')) > Date.now() - maxAge) return hit;
    await cache.delete(path);
  }
  self.addEventListener('activate', event => {
    // Keep only current content. Normal worker activation protects existing tabs.
    event.waitUntil(caches.open(cacheName).then(c => c.keys()).then(keys =>
      Promise.all(keys.map(key => lastGood(new URL(key.url).pathname)))).catch(() => {}));
  });
  self.addEventListener('message', event => {
    const { type, path } = event.data || {};
    if (type !== 'seen' || !allowed(path) || event.source?.type !== 'window') return;
    const source = new URL(event.source.url);
    if (source.origin !== self.location.origin || !allowed(source.pathname) ||
        !(path.startsWith('/assets/') || path === source.pathname)) return;
    // Initial navigation may bypass the worker. Never initiate a new download here.
    event.waitUntil(fetch(path, { mode: 'same-origin', cache: 'only-if-cached', redirect: 'error' })
      .then(response => save(path, response)).catch(() => {}));
  });
  self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url), path = url.pathname;
    if (request.method !== 'GET' || url.origin !== self.location.origin || !allowed(path) ||
        request.headers.has('range') || request.headers.has('authorization') ||
        (url.search && !(path.startsWith('/assets/') && url.search === '?ml-retry=1'))) return;
    const previous = lastGood(path).catch(() => undefined);
    const network = fetch(request, { cache: path.endsWith('/') ? 'no-cache' : 'default' });
    // Revalidate even when the connection is too slow and a cached copy wins.
    event.waitUntil(network.then(response => save(path, response.clone())).catch(() => {}));
    const online = network.then(
      async response => response.status >= 500 ? (await previous || response) : response,
      async error => { const hit = await previous; if (hit) return hit; throw error; });
    const fallback = previous.then(hit => hit ? new Promise(resolve => setTimeout(() => resolve(hit), 2200)) : online);
    event.respondWith(Promise.race([online, fallback]));
  });
}
