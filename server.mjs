import { createServer } from 'node:http';
import sirv from 'sirv';

// Only content-hashed Vite assets can safely outlive a deployment.
const serve = sirv('dist', {
  single: true,
  setHeaders(res, path) {
    res.setHeader('Cache-Control', /^\/?assets\/.*-[\w-]{8}\.[\w]+$/.test(path)
      ? 'public, max-age=31536000, immutable'
      : 'no-store, max-age=0, must-revalidate');
  }
});

export const web = createServer((req, res) => {
  if (req.url?.split('?')[0] === '/download') {
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
    return res.end();
  }
  serve(req, res);
}).listen(Number(process.env.PORT || 4173), process.env.HOST || '0.0.0.0');
