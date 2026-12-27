// Run against the built production server before Railway promotes a release.
import assert from 'node:assert/strict';
import { once } from 'node:events';

process.env.PORT = '0';
process.env.HOST = '127.0.0.1';
const { web } = await import('./server.mjs');
if (!web.listening) await once(web, 'listening');
try {
  const base = 'http://127.0.0.1:' + web.address().port;
  async function mutable(path) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    for (const header of ['cache-control', 'cdn-cache-control', 'cloudflare-cdn-cache-control']) {
      assert.match(response.headers.get(header) ?? '', /\bno-store\b/, path + ' ' + header);
    }
    return response.text();
  }
  const { entry } = JSON.parse(await mutable('/version.json'));
  assert.match(entry, /^\/assets\/index-[\w-]+\.js$/);
  for (const path of ['/', '/index.html', '/sw.js', '/sw.js?release=' + entry.split('/').pop()]) {
    assert.ok((await mutable(path)).includes(entry.slice(1)), path + ' must reference ' + entry);
  }
  await mutable('/manifest.webmanifest');
  const asset = await fetch(base + entry);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('cache-control') ?? '', /immutable/);
  await asset.body.cancel();
  console.log('Release and cache headers verified', entry);
} finally {
  web.close();
}
