import { counterHandler } from './counter-api.mjs';
const counter = counterHandler();
import { createServer } from 'node:http';
import sirv from 'sirv';
import { readFileSync } from 'node:fs';

const adminHost = 'udharkhata-production.up.railway.app';
const adminHtml = readFileSync('dist/index.html', 'utf8')
  .replace(/<link[^>]+(?:manifest|apple-touch-icon)[^>]*>/gi, '')
  .replace('<title>Udhaar Khata</title>', '<title>Udhaar Khata Admin</title>');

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
  },
});

export const web = createServer((req, res) => {
  const portal = req.headers.host?.split(':')[0] === adminHost;
  const path = req.url?.split('?')[0];
  if (!portal && /^\/admin(?:\/|$)/i.test(path)) {
    res.writeHead(302, { Location: 'https://' + adminHost + '/admin', 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (portal) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader(
      'Content-Security-Policy',
      "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; worker-src 'none'; script-src 'self'; form-action 'self'",
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (path === '/' || path === '/admin' || path === '/admin/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(adminHtml);
    }
    if (!/^\/(assets|fonts|icons)\//.test(path)) {
      res.writeHead(404);
      return res.end();
    }
    return serve(req, res);
  }
  if (['/counter','/counter.js','/api/counter'].includes(path)) return counter(req,res,path);
  if (req.url?.includes('code=')) {
    res.setHeader(
      'Content-Security-Policy',
      "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
    );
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
