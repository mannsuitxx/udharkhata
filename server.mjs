import { createServer } from 'node:http';
import sirv from 'sirv';

// Only content-hashed Vite assets can safely outlive a deployment.
const serve = sirv('dist', {
  single: true,
  setHeaders(res, path) {
    if (/^\/?assets\/.*-[\w-]{8}\.[\w]+$/.test(path)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return;
    }
    res.setHeader('Cache-Control', 'no-store, max-age=0, must-revalidate');
    res.setHeader('CDN-Cache-Control', 'no-store');
    res.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
  }
});

export const web = createServer((req, res) => {
  if (/^\/admin\/?(?:\?|$)/.test(req.url || '') || req.url?.includes('code=')) {
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex');
  }
  if (req.url?.split('?')[0] === '/download') {
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
    return res.end();
  }
  serve(req, res);
}).listen(Number(process.env.PORT || 4173), process.env.HOST || '0.0.0.0');
