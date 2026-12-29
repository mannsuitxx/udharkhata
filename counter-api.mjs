import { createCipheriv, createDecipheriv, randomBytes, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('./counter.html', import.meta.url));
const script = readFileSync(new URL('./counter-client.js', import.meta.url));

async function rpc(fn, op, args, bearer) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const api = bearer
    ? process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY
    : process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !api) throw Error('Configuration');
  const result = await fetch(url + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: {
      apikey: api,
      ...(bearer ? { Authorization: bearer } : {}),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ op, args }),
    signal: AbortSignal.timeout(9000),
  });
  const data = await result.json();
  if (!result.ok) throw Error(result.status >= 500 ? 'Retry' : data.message);
  return data;
}

export function counterHandler(call = rpc, keyHex = process.env.COUNTER_KEY) {
  return async (req, res, path) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    if (path === '/counter' || path === '/counter.js') {
      res.setHeader(
        'Content-Type',
        path === '/counter' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
      );
      return res.end(path === '/counter' ? page : script);
    }
    const reply = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'application/json' ||
      req.headers['sec-fetch-site'] === 'cross-site'
    )
      return reply(403, {});
    if (!/^[a-f0-9]{64}$/i.test(keyHex || '')) return reply(503, {});
    const key = Buffer.from(keyHex, 'hex');
    const digest = (type, value) =>
      createHmac('sha256', key)
        .update(type + ':' + value)
        .digest('hex');
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 3000) return reply(413, {});
      }
      const a = JSON.parse(body);
      if (a.op === 'qr') {
        if (!/^Bearer .+/.test(req.headers.authorization || '')) return reply(403, {});
        const data = await call(
          'counter_owner',
          'token',
          { shop: a.shop },
          req.headers.authorization,
        );
        if (!data.token) return reply(403, {});
        const iv = randomBytes(12),
          enc = createCipheriv('aes-256-gcm', key, iv);
        const bytes = Buffer.concat([iv, enc.update(data.token), enc.final(), enc.getAuthTag()]);
        return reply(200, { token: bytes.toString('base64url') });
      }
      const valid = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
      if (a.op === 'status' && valid(a.receipt))
        return reply(
          200,
          await call('counter_guest', 'status', { receipt: digest('receipt', a.receipt) }),
        );
      if (!['send', 'info'].includes(a.op)) return reply(400, {});
      let token;
      try {
        const bytes = Buffer.from(a.token, 'base64url');
        const dec = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
        dec.setAuthTag(bytes.subarray(-16));
        token = Buffer.concat([dec.update(bytes.subarray(12, -16)), dec.final()]).toString();
      } catch {
        return reply(410, {});
      }
      if (a.op === 'info') {
        const info = await call('counter_guest', 'info', { token });
        return reply(200, {
          name: info.name,
          maximum: info.maximum,
          scope: digest('scope', info.scope),
        });
      }
      if (
        !valid(a.receipt) ||
        !valid(a.device) ||
        typeof a.name !== 'string' ||
        !a.name.trim() ||
        typeof a.item !== 'string' ||
        typeof a.phone !== 'string' ||
        !Number.isInteger(a.amount)
      )
        return reply(400, {});
      const ip =
        req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress;
      const data = await call('counter_guest', 'send', {
        token,
        receipt: digest('receipt', a.receipt),
        credential: digest('device', a.device),
        network: digest('network', ip),
        name: a.name.trim(),
        phone: a.phone,
        amount: a.amount,
        item: a.item.trim(),
      });
      return reply(200, data);
    } catch (e) {
      return reply({ 'Slow down': 429, Unavailable: 410, Invalid: 400 }[e.message] || 503, {});
    }
  };
}
