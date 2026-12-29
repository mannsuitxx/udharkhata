import { createServer } from 'vite';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';

// Simulate identity and empty pulls. Customer writes and access checks use local PostgreSQL.
export async function flow({ rpc, counter, shop, platform, owner, id, access, push, restoreRevenue }) {
  const vite = await createServer({ server: { host: '127.0.0.1', port: 5295 }, logLevel: 'error' });
  await vite.listen();
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const browser = await chromium.launch({ executablePath: existsSync(chrome) ? chrome : undefined });
  try {
    const origin = vite.resolvedUrls.local[0];
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 780 },
      serviceWorkers: 'block',
    });
    ctx.setDefaultTimeout(8500);
    let queue = Promise.resolve();
    let writes = 0;
    let delayCoupons = false;
    await ctx.exposeFunction('fixtureQuery', (op, args) => {
      const answer = queue.then(async () => {
        if (op === 'counter_owner') return counter(args);
        if (op === 'sync_upsert_customers_v2') {
          writes++;
          await push(args.p_rows);
          return null;
        }
        if (op === 'uk_access') {
          await shop();
          return { owner, allowed: await access() };
        }
        await platform();
        return rpc(args.op, args.args);
      });
      queue = answer.catch(() => {});
      if (delayCoupons && args?.op === 'coupons')
        return answer.then(async (data) => {
          await new Promise((resolve) => setTimeout(resolve, 700));
          return data;
        });
      return answer;
    });
    await ctx.route('**/*', (r) => {
      const url = r.request().url();
      if (!url.startsWith(origin)) return r.abort();
      if (url === origin + 'seed') return r.fulfill({ contentType: 'text/html', body: '<html></html>' });
      if (url.includes('/src/lib/supabase.ts'))
        return r.fulfill({
          contentType: 'application/javascript',
          body: `
     export const platformRoute=location.pathname==='/admin',isSupabaseConfigured=true
     export const supabase={
       from(){return {data:[],select(){return this},eq(){return this},order(){return this},limit(){return this},gte(){return this},maybeSingle(){return {data:null}}}},
       auth:{getSession:async()=>({data:{session:platformRoute&&!sessionStorage.signed?null:{user:{id:'${owner}'}}}}),
        signInWithOAuth:async()=>{sessionStorage.signed='yes';location.reload();return {}},
        onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
        mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1'}}),
          listFactors:async()=>({data:{totp:[{id:'fixture'}]}}),challengeAndVerify:async()=>({})}},
       rpc(op,args){const p=window.fixtureQuery(op,args).then(data=>({data}));p.abortSignal=()=>p;return p}
     }
   `,
        });
      return r.continue();
    });
    const main = await ctx.newPage(),
      admin = await ctx.newPage();
    for (const p of [main, admin]) p.on('pageerror', (e) => console.error(e.message));
    await main.goto(origin + 'seed');
    await main.evaluate(
      async ({ owner, id }) => {
        const { db } = await import('/src/db/dexie.ts');
        const { DEFAULT_SETTINGS } = await import('/src/db/repository.ts');
        localStorage.setItem('udhaar_khata_lang', 'en');
        await db.settings.put({
          ...DEFAULT_SETTINGS,
          language: 'en',
          activeOwnerId: owner,
          activeShopId: id,
        });
        await db.shops.put({
          ownerId: owner,
          id,
          shopName: 'New Shop',
          ownerName: 'Owner',
          overdueDays: 30,
          language: 'en',
          createdAt: 1,
          updatedAt: 1,
          syncStatus: 'synced',
        });
      },
      { owner, id },
    );
    await main.goto(origin);
    await main.locator('#customer-search').waitFor();
    await admin.goto(origin + 'admin');
    const click = (label) => admin.getByRole('button', { name: label, exact: true }).click();
    await click('Continue with Google');
    await admin.getByLabel('Authenticator code').fill('123456');
    await click('Verify and open');
    await admin.getByText('Ends in the next 7 days').waitFor();
    await admin.locator('.revenue.compact').waitFor();
    assert.equal(await admin.locator('.bars').count(), 0);
    if (process.env.SCREENSHOTS)
      await admin.screenshot({ path: 'dist/empty-revenue.png', animations: 'disabled' });
    await restoreRevenue();
    await click('Refresh');
    await admin.locator('.bars').waitFor();
    delayCoupons = true;
    await click('Coupons');
    await click('Plans');
    await admin.locator('.screen.plans').waitFor();
    await admin.waitForTimeout(800);
    assert.ok(await admin.locator('.screen.plans').isVisible());
    delayCoupons = false;
    await click('Coupons');
    await admin.locator('.screen.coupons').waitFor();
    await click('Dashboard');
    await admin.locator('.screen.dashboard').waitFor();
    assert.equal(await admin.getByText('Set up passkey').isVisible(), false);
    await admin.getByText('Settings', { exact: true }).click();
    await admin.getByText('Set up passkey').waitFor();
    await admin.getByText('Settings', { exact: true }).click();
    for (const width of [320, 360, 768, 1280]) {
      await admin.setViewportSize({ width, height: 800 });
      assert.ok(
        await admin.evaluate(() => document.querySelector('.platform').scrollWidth <= innerWidth),
      );
      if (process.env.SCREENSHOTS)
        await admin.screenshot({ path: 'dist/owner' + width + '.png', animations: 'disabled' });
    }
    await admin.setViewportSize({ width: 360, height: 780 });
    await admin.getByText('Ends in the next 7 days').click();
    await admin.locator('.shoprow').click();
    await click('Shop payments');
    await admin.getByText(/Example · Paid through/).waitFor();
    await click('Dashboard');
    await admin.getByText('Inactive for 30 days').click();
    await admin.getByText(/No shops match/).waitFor();
    await click('Plans');
    await admin.getByText('1 shop using this plan').waitFor();
    await click('Shops');
    await admin.getByText(/No shops match/).waitFor();
    assert.equal(await admin.getByLabel('Filter', { exact: true }).inputValue(), 'Inactive');
    await click('Clear filters');
    await admin.locator('.shoprow').waitFor();
    console.log('Compact revenue, rapid navigation and filter restoration passed');
    await click('Dashboard');
    await click('Manage shops');
    await admin.locator('input[name="search"]').fill('New Shop');
    await click('Search');
    await admin.locator('.reset-filter').waitFor();
    await click('Payments');
    await admin.locator('.screen.payments').waitFor();
    await click('Shops');
    await admin.locator('.shoprow').waitFor();
    assert.equal(await admin.locator('input[name="search"]').inputValue(), 'New Shop');
    await click('Clear filters');
    await admin.locator('fieldset[aria-busy=false]').waitFor();
    if (process.env.SCREENSHOTS)
      await admin.screenshot({ path: 'dist/shops.png', animations: 'disabled' });
    await admin.locator('.shoprow').click();
    await admin.getByText(/Last app visit/).waitFor();
    await admin.getByText('0 requests · 0 approved · Allowed').waitFor();
    await admin.getByLabel('Counter QR reason').fill('Test shop only');
    admin.once('dialog', dialog => dialog.accept());
    await click('Block Counter QR');
    await admin.getByText('0 requests · 0 approved · Blocked').waitFor();
    admin.once('dialog', dialog => dialog.accept());
    await click('Allow Counter QR');
    await admin.getByText('0 requests · 0 approved · Allowed').waitFor();
    console.log('Admin Counter QR usage, block and re-enable passed');
    if (process.env.SCREENSHOTS)
      await admin.screenshot({ path: 'dist/shop-detail.png', animations: 'disabled' });
    await click('View khata · logged');
    await admin.getByText(/Asha/).waitFor();
    await click('Back to shop');
    await click('Shop activity');
    await admin.getByLabel('Action', { exact: true }).selectOption('ledger');
    await admin.locator('fieldset[aria-busy=false]').waitFor();
    await admin.getByText('Viewed khata New Shop').first().waitFor();
    assert.equal(await admin.getByText('Recorded payment New Shop').count(), 0);
    await click('New Shop');
    const dialogs = [];
    admin.on('dialog', (d) => {
      dialogs.push(d.message());
      return d.accept();
    });
    for (const action of ['Pause shop', 'Reactivate']) {
      await admin.getByLabel('Reason', { exact: true }).fill('Browser test');
      await click(action);
      await admin.getByText('Saved', { exact: true }).waitFor();
      if (action === 'Pause shop') {
        await main.getByText('Shop paused', { exact: true }).waitFor({ timeout: 22000 });
        assert.equal(await main.locator('#customer-search').count(), 0);
        await click('Activity');
        await admin
          .locator('section')
          .filter({ hasText: 'Browser test' })
          .getByText('Paused shop New Shop')
          .waitFor();
        await click('Shops');
        await admin.locator('.shoprow').click();
      } else await main.locator('#customer-search').waitFor({ timeout: 22000 });
    }
    console.log('Already logged-in shop blocked and reactivated by polling');
    const network = await ctx.newCDPSession(main);
    await network.send('Network.enable');
    const offline = async (value) => {
      await network.send('Network.emulateNetworkConditions', {
        offline: value,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
      await main.waitForFunction((v) => navigator.onLine !== v, value);
    };
    await main.evaluate(async () => {
      const { db } = await import('/src/db/dexie.ts');
      window.fixtureDb = db;
      window.syncNow = (await import('/src/db/syncEngine.ts')).syncWithCloud;
    });
    await offline(true);
    const pendingId = await main.evaluate(async (shopId) => {
      const id = crypto.randomUUID();
      await window.fixtureDb.customers.put({
        id,
        shopId,
        name: 'Queued test',
        syncStatus: 'pending',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      return id;
    }, id);
    const pending = () =>
      main.evaluate(async (key) => (await window.fixtureDb.customers.get(key)).syncStatus, pendingId);
    assert.equal((await main.evaluate((id) => window.syncNow(id), id)).status, 'offline');
    await admin.getByLabel('Reason', { exact: true }).fill('Offline test');
    await click('Pause shop');
    await admin.getByRole('button', { name: 'Reactivate' }).waitFor();
    await offline(false);
    await main.getByText('Shop paused', { exact: true }).waitFor();
    assert.equal((await main.evaluate((id) => window.syncNow(id), id)).status, 'error');
    assert.equal(writes, 0);
    assert.equal(await pending(), 'pending');
    await offline(true);
    await main.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await main.getByText('Shop paused', { exact: true }).waitFor();
    await admin.getByLabel('Reason', { exact: true }).fill('Restore offline shop');
    await click('Reactivate');
    await admin.getByRole('button', { name: 'Pause shop' }).waitFor();
    await offline(false);
    await main.locator('#customer-search').waitFor();
    for (let attempt = 0; attempt < 50 && (await pending()) === 'pending'; attempt++)
      await main.waitForTimeout(100);
    assert.equal(await pending(), 'synced', 'queued test record should sync on reactivation');
    assert.equal(writes, 1);
    console.log('Offline pause blocked sync. Queued customer synced once after reactivation');
    assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await admin.getByText('Remove shop', { exact: true }).first().click();
    await admin.getByLabel('Type New Shop to confirm removal').fill('New Shop');
    await admin.getByLabel('Removal reason').fill('Remove fixture');
    await click('Remove shop');
    await admin.getByText('New Shop · Removed').click();
    await admin.getByLabel('Restore reason').fill('Restore fixture');
    await click('Restore shop');
    await admin.getByRole('button', { name: 'Reactivate' }).waitFor();
    assert.ok(dialogs.some((message) => message.includes('Pause access for New Shop')));
    assert.ok(dialogs.some((message) => message.includes('Remove New Shop')));
    console.log('Browser flow passed with simulated identity and local PostgreSQL');
  } finally {
    await browser.close();
    await vite.close();
  }
}
