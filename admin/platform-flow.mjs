import { createServer } from 'vite';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';

// Isolate the identity provider and cloud sync. All access and admin operations use the SQL migration.
export async function flow({ rpc, shop, platform, owner, id, access }) {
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
    await ctx.exposeFunction('fixtureQuery', (op, args) => {
      const answer = queue.then(async () => {
        if (op === 'uk_access') {
          await shop();
          return { owner, allowed: await access() };
        }
        await platform();
        return rpc(args.op, args.args);
      });
      queue = answer.catch(() => {});
      return answer;
    });
    await ctx.route('**/*', (r) => {
      const url = r.request().url();
      if (!url.startsWith(origin)) return r.abort();
      if (url === origin + 'seed') return r.fulfill({ contentType: 'text/html', body: '<html></html>' });
      if (url.includes('/src/db/syncEngine.ts'))
        return r.fulfill({
          contentType: 'application/javascript',
          body: `
     export const fetchRemoteShopForOwner=async()=>null,syncWithCloud=async()=>({status:'synced'})
   `,
        });
      if (url.includes('/src/lib/supabase.ts'))
        return r.fulfill({
          contentType: 'application/javascript',
          body: `
     export const platformRoute=location.pathname==='/admin',isSupabaseConfigured=true
     export const supabase={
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
    for (const width of [320, 360, 768, 1280]) {
      await admin.setViewportSize({ width, height: 800 });
      assert.ok(
        await admin.evaluate(() => document.querySelector('.platform').scrollWidth <= innerWidth),
      );
      if (process.env.SCREENSHOTS) await admin.screenshot({ path: 'dist/owner' + width + '.png' });
    }
    await admin.setViewportSize({ width: 360, height: 780 });
    await admin.getByText('Ends in the next 7 days').click();
    await admin.locator('.shoprow').click();
    await click('Shop payments');
    await admin.getByText(/Example · Paid through/).waitFor();
    await click('Dashboard');
    await click('Manage shops');
    await admin.locator('.shoprow').click();
    await click('View khata · logged');
    await admin.getByText(/Asha/).waitFor();
    await click('Back to shop');
    await click('Shop activity');
    await admin.getByLabel('Action', { exact: true }).selectOption('ledger');
    await click('Search');
    await admin.getByText('Viewed khata New Shop').first().waitFor();
    assert.equal(await admin.getByText('Recorded payment New Shop').count(), 0);
    await click('New Shop');
    admin.on('dialog', (d) => d.accept());
    for (const action of ['Pause shop', 'Reactivate']) {
      await admin.getByLabel('Reason', { exact: true }).fill('Browser test');
      await click(action);
      await admin.getByText('Saved', { exact: true }).waitFor();
      await main.evaluate(() => window.dispatchEvent(new Event('online')));
      if (action === 'Pause shop') {
        await main.getByText('Shop paused', { exact: true }).waitFor();
        assert.equal(await main.locator('#customer-search').count(), 0);
        await click('Activity');
        await admin
          .locator('section')
          .filter({ hasText: 'Browser test' })
          .getByText('Paused shop New Shop')
          .waitFor();
        await click('Shops');
        await admin.locator('.shoprow').click();
      } else await main.locator('#customer-search').waitFor();
    }
    assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await admin.getByText('Remove shop', { exact: true }).first().click();
    await admin.getByLabel('Type the shop name to confirm').fill('New Shop');
    await admin.getByLabel('Removal reason').fill('Remove fixture');
    await click('Remove shop');
    await admin.getByText('New Shop · Removed').click();
    await admin.getByLabel('Restore reason').fill('Restore fixture');
    await click('Restore shop');
    await admin.getByRole('button', { name: 'Reactivate' }).waitFor();
    console.log('Browser flow passed with simulated identity and local PostgreSQL');
  } finally {
    await browser.close();
    await vite.close();
  }
}
