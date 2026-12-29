import { clientsClaim } from 'workbox-core';
import { registerRoute } from 'workbox-routing';
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';

const manifest = self.__WB_MANIFEST;
self.skipWaiting();
clientsClaim();

// Handle navigation before Workbox's default precache route for / and index.html.
// Never persist HTML containing sign-in redirects or use a network cache for it.
registerRoute(({request, sameOrigin}) => sameOrigin && request.mode === 'navigate', async ({request}) => {
  try {
    const response = await fetch(request, { cache: 'no-store', signal: AbortSignal.timeout(6500) });
    if (response.status < 500) return response;
  } catch { /* Offline or timed out. The precached shell can still open IndexedDB. */ }
  if (new URL(request.url).pathname === '/counter') return new Response('Offline. Request NOT sent. Reconnect and reload. / ઇન્ટરનેટ નથી. વિનંતી મોકલાઈ નથી. / इंटरनेट नहीं है। अनुरोध नहीं भेजा गया।',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
  return (await matchPrecache('/index.html')) ?? Response.error();
});

precacheAndRoute(manifest);
cleanupOutdatedCaches();

self.addEventListener('message', event => {
  if (event.data?.type !== 'CHECK_SHELL') return;
  const current = manifest.some(entry => new URL(entry.url, self.location.origin).href === event.data.script);
  event.source?.postMessage({ type: 'SHELL_STATUS', current });
});
