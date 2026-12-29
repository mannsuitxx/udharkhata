import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { counterHandler } from './counter-api.mjs';
import { chromium } from 'playwright';
import { createServer as viteServer } from 'vite';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

export async function testCounter({ db, id, owner, admin, rpc }) {
  const as = (uid) => db.exec("reset role;set role authenticated;set test.uid='" + uid + "'");
  const query = async (fn, op, args) =>
    (await db.query('select public.' + fn + '($1,$2::jsonb) r', [op, JSON.stringify(args)])).rows[0]
      .r;
  let queue = Promise.resolve();
  function serverCall(fn, op, args) {
    const task = queue.then(async () => {
      if (fn === 'counter_guest') await db.exec('reset role;set role service_role');
      else await as(['usage', 'block'].includes(op) ? admin : owner);
      if (fn === 'uk_access') return (await db.query('select public.uk_access() r')).rows[0].r;
      if (fn === 'read' && ['shops', 'customers', 'transactions'].includes(op))
        return (await db.query('select * from public.' + op + ' order by server_updated_at,id'))
          .rows;
      return query(fn, op, args);
    });
    queue = task.catch(() => {});
    return task;
  }
  const manage = (op, args = {}) => serverCall('counter_owner', op, { shop: id, ...args });
  const inbox = async () => (await manage('inbox')).rows;
  const count = async () => {
    await as(owner);
    return (await db.query('select count(*)::int n from transactions')).rows[0].n;
  };
  const handle = counterHandler(serverCall, randomBytes(32).toString('hex'));
  const server = createServer((req, res) => handle(req, res, req.url));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  async function api(a, code = 200) {
    const res = await fetch(base + '/api/counter', {
      method: 'POST',
      headers: { authorization: 'Bearer fixture', 'content-type': 'application/json' },
      body: JSON.stringify(a),
    });
    assert.equal(res.status, code, JSON.stringify([a.op, await res.clone().text()]));
    return res.json();
  }
  const rnd = () => randomBytes(32).toString('hex');
  try {
    await db.exec('set role anon');
    await assert.rejects(query('counter_guest', 'info', {}), /permission/);
    await assert.rejects(query('counter_owner', 'inbox', { shop: id }), /permission/);
    await as(admin);
    await assert.rejects(query('counter_owner', 'inbox', { shop: id }), /denied/);
    await as(owner);
    await assert.rejects(db.query('select * from counter.requests'), /permission/);
    await assert.rejects(query('counter_owner', 'block', { shop: id }), /Admin/);
    await manage('settings', { enabled: true, maximum: 1000 });
    const { token } = await api({ op: 'qr', shop: id });
    const info = await api({ op: 'info', token });
    assert.deepEqual(Object.keys(info).sort(), ['maximum', 'name', 'scope']);
    assert.equal(info.name, 'Shop');
    await api({ op: 'info', token: 'bogus' }, 410);
    const send = {
      op: 'send',
      name: 'Tara',
      phone: '9876543210',
      item: 'Tea',
      device: rnd(),
      receipt: rnd(),
      amount: 20,
      token,
    };
    for (const amount of [-1, 0, 1001, 3.5]) await api({ ...send, amount }, 400);
    await api({ ...send, phone: '123' }, 400);
    await Promise.all([api(send), api(send)]);
    assert.equal((await inbox()).length, 1);
    assert.equal(await count(), 0);
    const first = (await inbox())[0].id;
    await assert.rejects(manage('bulk', { ids: [first] }), /Link/);
    await assert.rejects(manage('approve', { id: first }), /Link/);
    await assert.rejects(manage('approve', { id: first, link: crypto.randomUUID() }));
    await Promise.all([1, 2].map(() => manage('approve', { id: first, amount: 30, link: 'new' })));
    assert.equal(await count(), 1);
    assert.deepEqual(await api({ op: 'status', receipt: send.receipt }), {
      amount: 30,
      requested: 20,
      status: 'approved',
    });
    assert.deepEqual(await api({ op: 'status', receipt: rnd() }), { status: 'missing' });
    console.log(
      'Private guest response, authorization, amount checks, duplicate submit, new device, correction and retry passed',
    );
    await api({ ...send, receipt: rnd() });
    const repeat = (await inbox())[0];
    assert.ok(repeat.linked);
    await api({ ...send, device: rnd(), receipt: rnd() });
    const other = (await inbox())[1];
    assert.equal(other.linked, null);
    await assert.rejects(manage('bulk', { ids: [repeat.id, other.id] }), /Link/);
    assert.equal(await count(), 1);
    await manage('bulk', { ids: [repeat.id] });
    await manage('reject', { id: other.id });
    assert.equal(await count(), 2);
    const [device] = await manage('devices');
    await manage('revoke', { id: device.id });
    await api({ ...send, receipt: rnd() });
    const revoked = (await inbox())[0];
    assert.equal(revoked.linked, null);
    await manage('approve', { id: revoked.id, link: repeat.linked });
    await api({ ...send, receipt: rnd() });
    const exp = (await inbox())[0];
    await db.exec(
      "reset role;update counter.requests set expires_at=now()-interval '1 minute' where status='pending'",
    );
    await assert.rejects(manage('approve', { id: exp.id }), /closed/);
    assert.ok((await manage('history')).rows.some((x) => x.status === 'expired'));
    assert.equal(await count(), 3);
    console.log(
      'Repeat, mixed bulk rollback, rejection, unlink, existing link and expiration passed',
    );
    await api({ ...send, receipt: rnd() });
    await api({ ...send, receipt: rnd() }, 429);
    const wait = (await inbox())[0];
    await as(admin);
    await rpc('pause', { id, reason: 'Test', confirm: 'Shop' });
    await api({ ...send, receipt: rnd() }, 410);
    await assert.rejects(manage('approve', { id: wait.id }), /denied/);
    await as(admin);
    await rpc('reactivate', { id, reason: 'Test' });
    await manage('block', { blocked: true, reason: 'fixture' });
    await api({ op: 'info', token }, 410);
    await manage('block', { blocked: false, reason: 'fixture' });
    await manage('rotate');
    await api({ op: 'info', token }, 410);
    await manage('approve', { id: wait.id });
    assert.equal(await count(), 4);
    assert.equal((await manage('usage')).approved, 4);
    console.log('Rate limit, pause, admin block, QR replacement and preserved requests passed');
    await as(owner);
    const clientId = (await db.query('select id from customers limit 1')).rows[0].id;
    const ordinary =
      "insert into transactions(id,shop_id,customer_id,type,amount,date) values(gen_random_uuid(),$1,$2,'gave',10,current_date)";
    await db.query(ordinary, [id, clientId]);
    await db.query("update transactions set note='Manual change' where counter_request_id is null");
    await assert.rejects(
      db.query(
        'update transactions set counter_request_id=null where counter_request_id is not null',
      ),
    );
    await db.exec('reset role;delete from transactions where counter_request_id is null');
    console.log('Normal ledger insert, edit and provenance guard passed');
    await manage('settings', { enabled: false, maximum: 1000 });
    await browserFlow({ base, serverCall, id, owner, inbox, count });
  } finally {
    server.close();
  }
}

async function browserFlow({ base, serverCall, id, owner, inbox, count }) {
  const vite = await viteServer({
    server: { host: '127.0.0.1', port: 5319, proxy: { '/api/counter': base, '/counter': base } },
    logLevel: 'error',
  });
  await vite.listen();
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const browser = await chromium.launch({
    executablePath: existsSync(chrome) ? chrome : undefined,
  });
  try {
    const url = vite.resolvedUrls.local[0];
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 770 },
      serviceWorkers: 'block',
    });
    ctx.setDefaultTimeout(12000);
    await ctx.exposeFunction('fixture', serverCall);
    await ctx.route('**/*', (r) => {
      if (!r.request().url().startsWith(url)) return r.abort();
      if (r.request().url().includes('/src/lib/supabase.ts'))
        return r.fulfill({
          contentType: 'application/javascript',
          body: `
    export const isSupabaseConfigured=true;
    export const supabase={auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})},rpc(fn,{op,args}={}){
      const p=window.fixture(fn,op,args).then(data=>({data}));p.abortSignal=()=>p;return p
    },from(table){return {select(){return this},eq(){return this},gte(){return this},order(){return this},limit(){return this},
     or(){return {data:[]}},maybeSingle(){return {data:null}},then(resolve,reject){window.fixture('read',table).then(data=>resolve({data}),reject)}}}}
   `,
        });
      if (r.request().url() === url)
        return r.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh'
    RefreshRuntime.injectIntoGlobalHook(window)
    window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
    const {Counter}=await import('/src/Counter.tsx');
    const React=(await import('/node_modules/.vite/deps/react.js')).default;
    const {createRoot}=(await import('/node_modules/.vite/deps/react-dom_client.js')).default;
    await import('/src/index.css');
    const {db}=await import('/src/db/dexie.ts');
    const {syncWithCloud}=await import('/src/db/syncEngine.ts');
    window.ledger=db;
    await db.shops.put({id:'${id}',ownerId:'${owner}',syncStatus:'synced',updatedAt:1});
    localStorage.setItem('udhaar_khata_lang','en');window.locale=(await import('/src/i18n/index.ts')).default;
    const {RushModePage}=await import('/src/pages/RushModePage.tsx');
    const root=createRoot(document.querySelector('#root'));
    window.renderOwner=async rush=>{
    const customers=await db.customers.toArray();
    const summaries=customers.map(customer=>({customer,pending:0}));
    root.render(React.createElement(React.Fragment,null,React.createElement(Counter,{summaries,rush,settings:!rush,shop:{shopName:'Shop',id:'${id}',ownerId:'${owner}'},sync:async()=>(await syncWithCloud('${id}')).status==='synced'}),rush&&React.createElement(RushModePage,{summaries,customers,newCustomerId:null}))) }; await window.renderOwner(false);
   </script>`,
        });
      return r.continue();
    });
    const main = await ctx.newPage();
    main.on('pageerror', (e) => console.error('Owner', e.message));
    main.on('dialog', (d) => d.accept());
    await main.addInitScript(() => {
      window.tones = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        window.tones.push({ hz: this.frequency.value, state: this.context.state });
        return start.apply(this, args);
      };
    });
    await main.goto(url);
    await main.locator('.cq-open').first().click();
    for (const [lang, label] of [
      ['hi', 'विनतियाँ स्वीकार करें'],
      ['mr', 'विनंत्या स्वीकारा'],
      ['gu', 'વિનંતીઓ સ્વીકારો'],
    ]) {
      await main.evaluate((lang) => window.locale.changeLanguage(lang), lang);
      await main.getByLabel(label).waitFor();
    }
    await main.getByText('અવાજ તપાસો').click();
    await main.waitForFunction(() => window.tones.length === 2);
    await main.evaluate(() => window.locale.changeLanguage('en'));
    await main.getByLabel('Accept requests').check();
    await main.getByText('Save settings', { exact: true }).click();
    await main.getByText('Settings saved', { exact: true }).waitFor();
    const scan = async () => {
      const png = await main.locator('.cq-poster img').getAttribute('src');
      const { data, width, height } = PNG.sync.read(Buffer.from(png.split(',')[1], 'base64'));
      return jsQR(new Uint8ClampedArray(data), width, height).data;
    };
    const qr = await scan();
    assert.ok(qr.startsWith(url + 'counter#'));
    const download = main.waitForEvent('download');
    await main.getByText('Download', { exact: true }).click();
    const file = await download;
    const png = PNG.sync.read(readFileSync(await file.path()));
    assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data, qr);
    await main.emulateMedia({ media: 'print' });
    assert.ok(await main.locator('.cq-poster').isVisible());
    assert.ok((await main.pdf({ format: 'A4' })).length > 10000);
    await main.emulateMedia({ media: 'screen' });
    console.log('Downloaded QR decoded and browser print PDF generated');
    const guest = await browser.newPage({ viewport: { width: 340, height: 740 } });
    guest.setDefaultTimeout(12000);
    guest.on('pageerror', (e) => console.error('Customer', e.message));
    await guest.goto(qr);
    await guest.locator('#name').fill('રમેશ Patel');
    await guest.locator('#phone').fill('9765432100');
    for (const lang of ['gu', 'hi', 'en']) {
      await guest.selectOption('#lang', lang);
      assert.equal(await guest.evaluate(() => document.documentElement.lang), lang);
      assert.ok(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await guest.getByText('₹20', { exact: true }).click();
    if (process.env.SCREENSHOTS)
      await guest.screenshot({ path: 'supabase/.temp/guest-counter.png' });
    await guest.context().setOffline(true);
    await guest.locator('.primary').click();
    await guest.getByText(/NOT sent/).waitFor();
    assert.equal((await inbox()).length, 0);
    await guest.context().setOffline(false);
    await ctx.setOffline(true);
    await guest.locator('#retry').click();
    await guest.getByText('Waiting for approval').waitFor();
    assert.equal((await inbox()).length, 1);
    await ctx.setOffline(false);
    const click = (name) => main.getByRole('button', { name, exact: true }).click();
    await click('Pending');
    await click('Link or create');
    await main.getByLabel('Link customer').selectOption('new');
    await main.locator('input[name=amount]').fill('40');
    await click('Link & approve');
    await guest.getByText('Approved', { exact: true }).waitFor();
    assert.equal(await guest.locator('#value').innerText(), '₹40');
    assert.equal(await count(), 5);
    await guest.reload();
    await guest.locator('#another').click();
    await guest.locator('#who').waitFor();
    await guest.getByText('₹10', { exact: true }).click();
    await guest.route(
      '**/api/counter',
      async (route) => {
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        await route.abort();
      },
      { times: 1 },
    );
    await guest.locator('.primary').click();
    await guest.getByText(/Checking delivery/).waitFor();
    await guest.locator('#retry').click();
    await guest.getByText('Waiting for approval').waitFor();
    assert.equal((await inbox()).length, 1);
    console.log('Lost response recovered without duplicate');
    await main.getByLabel('Select રમેશ Patel').check();
    await main.getByText(/Approve selected/).click();
    await guest.getByText('Approved', { exact: true }).waitFor();
    assert.equal(await count(), 6);
    await main.waitForFunction(async () => (await window.ledger.transactions.count()) === 6);
    assert.equal(
      await main.evaluate(async () => {
        const c = await window.ledger.customers.where('name').equals('રમેશ Patel').first();
        const tx = await window.ledger.transactions.where('customerId').equals(c.id).toArray();
        return tx.reduce((s, t) => s + (t.type === 'gave' ? t.amount : -t.amount), 0);
      }),
      50,
    );
    console.log('Owner sync engine pulled approved ₹40 + ₹10 to IndexedDB');
    await guest.locator('#another').click();
    await guest.getByText('Not you?').click();
    assert.equal(await guest.inputValue('#phone'), '');
    await main.getByLabel('Close', { exact: true }).click();
    await main.evaluate(() => window.renderOwner(true));
    await main.fill('#rush-amount', '125');
    await main.fill('#rush-customer', 'Ramesh Patel');
    await main.locator('.rush-matches').getByText('રમેશ Patel').first().waitFor();
    await main.evaluate(async () => {
      await window.locale.changeLanguage('gu');
      window.tones = [];
    });
    await guest.fill('#name', 'Ramesh पटेल');
    await guest.fill('#phone', '+91 ૯૭૬૫૪ ૩૨૧૦૦');
    assert.equal(await guest.inputValue('#phone'), '9765432100');
    await guest.getByText('₹20', { exact: true }).click();
    await guest.locator('.primary').click();
    const direct = main.locator('.cq-direct');
    await direct.filter({ hasText: 'જોડી મંજૂર કરો' }).waitFor();
    assert.match(await direct.innerText(), /રમેશ Patel/);
    assert.equal(await main.locator('dialog[open]').count(), 0);
    assert.equal(await main.locator('.cq-rush input[type=checkbox]').count(), 0);
    assert.deepEqual(await main.evaluate(() => window.tones.map((t) => t.hz)), [740, 990]);
    assert.ok(await main.evaluate(() => window.tones.every((t) => t.state === 'running')));
    await main.getByText(/બીજું ખાતું/).click();
    await main
      .locator('.cq-picker')
      .getByText(/એક જ નંબર/)
      .waitFor();
    await main.getByText('રદ કરો', { exact: true }).click();
    assert.ok(await main.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.SCREENSHOTS)
      await main.screenshot({ path: 'supabase/.temp/owner-counter.png' });
    await direct.click();
    console.log('GU/HI/MR controls, live Gujarati alert tones and one-tap linking passed');
    await guest.getByText('Approved', { exact: true }).waitFor();
    await guest.locator('#another').click();
    await guest.getByText('₹10', { exact: true }).click();
    await guest.locator('.primary').click();
    await main.locator('.cq-rush .cq-actions .cq-main').waitFor();
    if (process.env.SCREENSHOTS) await main.screenshot({ path: 'supabase/.temp/rush-counter.png' });
    await main.locator('.cq-rush .cq-actions .cq-main').click();
    await guest.getByText('Approved', { exact: true }).waitFor();
    await main.waitForFunction(async () => (await window.ledger.transactions.count()) === 8);
    assert.equal(await main.locator('#rush-amount').inputValue(), '125');
    assert.equal(await main.locator('#rush-customer').inputValue(), 'Ramesh Patel');
    assert.equal(
      await main.evaluate(async () => {
        const saved = await window.ledger.customers.where('name').equals('રમેશ Patel').first();
        return window.ledger.transactions.where('customerId').equals(saved.id).count();
      }),
      4,
    );
    console.log(
      'Mixed name and phone linked to the saved khata, inline approval preserved Rush draft',
    );
    await main.evaluate(() => window.locale.changeLanguage('en'));
    await main.evaluate(() => window.renderOwner(false));
    await main.locator('.cq-open').first().click();
    await click('Settings');
    await click('Replace QR');
    await main.getByText(/QR replaced/).waitFor();
    await guest.goto(qr);
    await guest.reload();
    await guest.getByText(/QR unavailable/).waitFor();
    assert.notEqual(await scan(), qr);
    console.log(
      'Mobile browser QR decoding, languages, offline, new, edit, repeat, bulk, forget and rotation passed',
    );
  } finally {
    await browser.close();
    await vite.close();
  }
}
