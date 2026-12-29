import { createServer } from 'vite';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
const server = await createServer({ server: { host: 'localhost', port: 5289 }, logLevel: 'error' });
await server.listen();
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath: existsSync(chrome) ? chrome : undefined });
try {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      hasPrf: true,
    },
  });
  const url = server.resolvedUrls.local[0] + 'admin';
  // Wait for the initial auth check before injecting synthetic storage.
  const ready = () => page.locator('button:enabled').filter({hasText:'Continue with Google'}).waitFor();
  await page.goto(url);
  await ready();
  await page.evaluate(async () => {
    const m = await import('/src/adminPasskey.ts');
    await m.adminStorage.setItem('uk-platform', 'fixture one');
    await m.remember();
    await m.adminStorage.setItem('uk-platform', 'fixture two');
  });
  await page.reload();
  await ready();
  assert.equal(
    await page.evaluate(async () => {
      const m = await import('/src/adminPasskey.ts');
      return (
        (await m.adminStorage.getItem('uk-platform')) === null &&
        !JSON.stringify(localStorage).includes('fixture')
      );
    }),
    true,
  );
  assert.equal(
    await page.evaluate(async () => {
      const m = await import('/src/adminPasskey.ts');
      await m.unlockPasskey();
      const value = await m.adminStorage.getItem('uk-platform');
      m.forget();
      return value === 'fixture two' && !m.canUnlock();
    }),
    true,
  );
  console.log('Virtual passkey enrollment, lock, unlock, refresh and removal passed');
} finally {
  await browser.close();
  await server.close();
}
