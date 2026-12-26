// Run after npm run build. Simulate two deployments without editing dist or contacting Supabase.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';
const { web } = await import('./server.mjs');
if (!web.listening) await once(web, 'listening');
const base = 'http://127.0.0.1:' + web.address().port;
let proxy, browser;
try {
  const index = await fetch(base);
  const html = await index.text();
  const bundle = html.match(/assets\/index-[\w-]+\.js/)[0];
  for (const path of ['/', '/sw.js', '/index.html', '/version.json', '/manifest.webmanifest']) {
    assert.match((await fetch(base+path)).headers.get('cache-control'), /no-store/);
  }
  assert.match((await fetch(base+'/'+bundle)).headers.get('cache-control'), /immutable/);
  const oldBundle = 'assets/index-previous.js';
  let old = true;
  proxy = createServer(async (req,res) => {
    // A CDN may still return the legacy worker for the bare path.
    if (req.url === '/sw.js') {
      res.writeHead(200, {'Content-Type':'text/javascript'});
      res.end(`self.addEventListener('fetch', event => {
        if (event.request.mode === 'navigate' && !new URL(event.request.url).pathname.startsWith('/downloads/')) {
          event.respondWith(new Response('<html><title>Old release</title></html>', {headers:{'Content-Type':'text/html'}}));
        }
      });`);
      return;
    }
    if (req.url === '/fixture') {
      res.writeHead(200, {'Content-Type':'text/html'});
      res.end('<html></html>');
      return;
    }
    const path = req.url.replace(oldBundle,bundle);
    const r = await fetch(base+path);
    res.writeHead(r.status,{'Content-Type':r.headers.get('content-type') || 'application/octet-stream',
      'Cache-Control':r.headers.get('cache-control') || 'no-store'});
    if (old && /^\/(sw\.js|index\.html|version\.json|downloads\/refresh)?(\?|$)/.test(path)) {
      const body = (await r.text()).replaceAll(bundle,oldBundle)
        .replace(/"revision":"[a-z0-9]+","url":"index.html"/, '"revision":"previous","url":"index.html"');
      res.end(body);
    } else res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  await once(proxy,'listening');
  const origin = 'http://127.0.0.1:'+proxy.address().port;
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser = await chromium.launch({executablePath:existsSync(chrome) ? chrome : undefined});
  const context = await browser.newContext();
  await context.route('**/*',route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', e=>console.error(e.message));
  await page.addInitScript(()=>localStorage.setItem('udhaar_khata_lang','en'));
  await page.goto(origin + '/fixture');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.goto(origin);
  assert.equal(await page.title(),'Old release');
  await page.goto(origin + '/downloads/refresh');
  await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.includes('?release='));
  const active = () => page.locator('script[type=module]').getAttribute('src');
  assert.equal(await active(),'/'+oldBundle);
  assert.match(await page.evaluate(()=>navigator.serviceWorker.controller.scriptURL),/sw\.js\?release=index-previous\.js/);
  await page.locator('#auth-email').fill('unfinished@example.com');
  await page.evaluate(async () => {
    const request = indexedDB.open('release-check',1);
    request.onupgradeneeded = () => request.result.createObjectStore('ledger');
    await new Promise((resolve,reject) => {
      request.onerror = reject;
      request.onsuccess = () => {
        const tx = request.result.transaction('ledger','readwrite');
        tx.objectStore('ledger').put(1800,'pending');
        tx.oncomplete = () => { request.result.close();resolve(); };
      };
    });
  });
  // A shopkeeper reopens the ordinary URL without visiting any special route.
  const idle = await context.newPage();
  idle.setDefaultTimeout(15000);
  await idle.goto(origin);
  await idle.locator('#auth-email').waitFor();
  assert.equal(await idle.locator('script[type=module]').getAttribute('src'),'/'+oldBundle);
  old = false;
  await idle.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  await idle.waitForFunction(bundle => document.querySelector('script[type=module]')?.getAttribute('src') === '/' + bundle, bundle);
  assert.equal(idle.url(),origin+'/');
  await idle.close();
  await page.bringToFront();
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.getByRole('button',{name:'Refresh',exact:true}).waitFor();
  assert.equal(await page.locator('#auth-email').inputValue(),'unfinished@example.com');
  await page.locator('#auth-email').fill('');
  await page.locator('#auth-email').blur();
  await page.waitForFunction(bundle => document.querySelector('script[type=module]')?.getAttribute('src') === '/' + bundle, bundle);
  assert.equal(await active(),'/'+bundle);
  await page.locator('#auth-email').waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.includes('release=' + document.querySelector('script[type=module]').src.split('/').pop()));
  await context.setOffline(true);
  await page.reload();
  await page.locator('#auth-email').waitFor();
  assert.equal(await active(),'/'+bundle);
  assert.equal(await page.evaluate(()=>new Promise(resolve=>{
    const request = indexedDB.open('release-check');
    request.onsuccess=()=>{
      const read = request.result.transaction('ledger').objectStore('ledger').get('pending');
      read.onsuccess=()=>resolve(read.result);
    };
  })),1800);
  console.log('Normal homepage automatic upgrade, cache headers, two releases, draft preservation, offline reload and IndexedDB passed');
} finally {
  await browser?.close();
  proxy?.close();
  web.close();
}
