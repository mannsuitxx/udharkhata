# Udhaar Khata

Offline-first, mobile-first digital khata (credit book) built for local shopkeepers in India (kirana stores, medical shops, tailors, vegetable vendors), running completely on **zero-cost free tiers**.

- **Zero-Cost Stack**: Supabase Free Tier (Auth + Postgres), Vercel / Netlify / Cloudflare Pages Free Hosting, IndexedDB (Dexie), and the browser Web Speech API. No paid APIs or SMS providers.
- **Offline-First & Installable PWA**: All entries save immediately to IndexedDB first, then sync in the background to Supabase Postgres when online using last-write-wins (`updatedAt`) conflict resolution and a `server_updated_at` pull cursor.
- **Private Multi-User Accounts**: **Google Sign-In** (primary) + **Email Magic Link** (fallback) with Postgres Row Level Security (RLS) so each shop owner can only access their own shop, customers, and transactions.
- **Simple, Jargon-Free UI**: Uses **Gave** and **Received**, large touch targets (`>=48px`), `₹` Indian number formatting (`₹1,25,000`), and icon+word status badges (`⏳ Pending`, `⚠️ Overdue`, `✅ Paid`).
- **4 Languages Included**: Gujarati (default), Hindi, English, and Marathi, with a one-tap top-bar switcher.
- **Voice Entry**: Uses the browser Web Speech API in the selected language with a draft confirmation screen before saving.
- **Security & Backup**: Optional local-only 4-digit PIN lock (never synced to the cloud), JSON/CSV export, and JSON restore.

---

## 1. Local Setup

```bash
npm install
```

Update `.env` (copied from `.env.example`, initialized with placeholders) with your Supabase project values:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Run the dev server, unit tests, or production build:

```bash
npm run dev
npm test
npm run build
```

---

### Collection tools and testing

Existing Supabase installations need [the collection plan migration](supabase/migrations/20261226000100_collection_plans.sql) before synchronizing credit limits and promised payment dates. New installations can use the complete schema. Plan changes stay pending until the server supports them.

- In Settings, enter a registered UPI ID and payee name or upload an existing static QR. The UPI ID and registered name sync to the shop account. An existing device can import them once if the shop has no saved payment record. Removing the payee in Settings prevents older devices from restoring it. An uploaded static QR image stays on the device until sign-out. Confirm the recipient in the payment app. An amount QR is a payment request. Always check the bank credit before recording a receipt.
- Open a customer and choose Collect by QR. Save the shop UPI details once and let the first sync finish. The balance is prefilled and can be changed for a partial payment. WhatsApp message opens a text draft with the amount, payee and UPI ID. Share QR sends the image through the system share sheet on supported devices.
- In Collection plan, leave either field blank to clear it. A credit limit triggers a warning. Summary shows positive balances with promised dates and current outstanding amounts by age. Monthly totals use transaction dates.
- Use Deleted entries under an active customer to restore an entry. Open Hisaab / PDF to choose dates and review the opening and closing balances. Include a QR for an outstanding balance through the most recent entry. Choose Download PDF to save a copy or Share PDF to open the device’s share menu. If file sharing is unavailable, attach the downloaded PDF manually. Receipts are next to received payments.
- Try “Ramesh balance” or “today collections” in voice entry. Use a unique full name. Spoken replies follow the voice setting. On Android, enable biometric unlock after setting a PIN. It requires enrolled strong biometrics.
- Run `npm test`, `npm run test:browser` and `npm run test:schema`. The browser smoke test uses an isolated profile and fake ledger. Install Chromium with `npx playwright install chromium` if Chrome is unavailable at the standard Windows path. The database check uses in-memory PostgreSQL with a simulated Supabase user.
- On Windows, `npm run apk:debug` builds a local Android test APK with bundled assets even when a hosted URL is configured. Use a separate test device or profile. A locally bundled app has a different WebView origin from the hosted version and does not automatically see its offline records.

### Website releases

Run `npm run build`, then `npm run test:updates`. The update test switches between two releases in one Chromium profile and verifies offline access and IndexedDB persistence.

Railway uses `npm start` to serve dist on PORT. HTML and the service worker must use no-store at the origin and any CDN. Only hashed assets get immutable caching. When moving from a cached static host, invalidate any stale CDN copies of /, /index.html and /sw.js once. Shopkeepers should keep their site data. The normal homepage checks the current bundle against an uncached version.json on startup, return, reconnect and every five minutes. Idle pages refresh automatically. Active edits postpone the refresh. The offline ledger stays in IndexedDB.

## 2. Supabase Free Project & Database Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**, paste the full contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   - The script is re-runnable and creates `shops`, `customers`, `transactions`, composite shop-customer foreign keys, `server_updated_at` triggers, 5-minute future `updated_at` clamping, RLS policies, and last-write-wins RPC upsert functions.
3. Go to **Project Settings → API** and copy:
   - **Project URL** → `VITE_SUPABASE_URL` in `.env`
   - **anon public key** → `VITE_SUPABASE_ANON_KEY` in `.env`

> **Important Note on Supabase Free Tier Pausing:**  
> Supabase free-tier projects automatically **pause after 7 days of inactivity** (no API requests). While paused, local entries still save safely to IndexedDB on the shopkeeper's phone, and you can wake the project anytime from your Supabase Dashboard (**Restore / Unpause project**). Encourage shopkeepers to also use **Settings → Export Backup (JSON/CSV)** regularly so they always keep a local backup file.

---

## 3. Enable Google Sign-In (Free, Primary Login)

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a free project.
2. Open **APIs & Services → OAuth consent screen**:
   - Choose **External** user type.
   - Fill in App name (`Udhaar Khata`), User support email, and Developer contact email, then save.
   - (If you keep the app in **Testing** mode, add test user Gmail addresses; to let any shopkeeper sign in, click **Publish App** — basic email/profile scopes require no paid verification.)
3. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins: `http://localhost:5173` and your production URL (e.g. `https://udhaar-khata.vercel.app`)
   - Authorized redirect URIs: copy the **Callback URL** shown in Supabase (**Authentication → Providers → Google**), which looks like:
     ```text
     https://<your-project-id>.supabase.co/auth/v1/callback
     ```
   - Copy the generated **Client ID** and **Client Secret**.
4. In Supabase Dashboard → **Authentication → Providers → Google**:
   - Toggle **Enable Sign in with Google** ON.
   - Paste the **Client ID** and **Client Secret** and click **Save**.
5. In Supabase Dashboard → **Authentication → URL Configuration**:
   - Set **Site URL** to your production URL (or `http://localhost:5173` for local testing).
   - Add both `http://localhost:5173` and your production URL under **Redirect URLs**.

---

## 4. Enable Email Magic Link Fallback with Free Custom SMTP (Brevo or Resend)

Supabase's built-in email sender is strictly rate-limited (~2 emails/hour) and meant only for quick prototyping. For reliable **Email Magic Link** fallback at zero cost, connect a free SMTP provider in Supabase:

### Option A: Brevo (formerly Sendinblue) — 300 free emails/day
1. Sign up for a free account at [brevo.com](https://www.brevo.com/).
2. Verify your sender email/domain under **Senders, Domains & Dedicated IPs**.
3. Go to **SMTP & API → SMTP** and copy your SMTP server (`smtp-relay.brevo.com`), port (`587`), login email, and SMTP key.

### Option B: Resend — 100 free emails/day (3,000/month)
1. Sign up for a free account at [resend.com](https://resend.com/) and verify your domain (or use onboarding test address for testing).
2. Create an API key under **API Keys**.
3. Use host `smtp.resend.com`, port `465` (or `587`), username `resend`, and your API key as the password.

### Connect SMTP in Supabase
1. In Supabase Dashboard, go to **Project Settings → Authentication → SMTP Settings** (or **Authentication → Emails / SMTP**).
2. Enable **Custom SMTP** and enter your Brevo or Resend host, port, username, password, and Sender email/name.
3. Under **Authentication → Providers → Email**, ensure **Enable Email provider** is ON.

---

## 5. Free Hosting (Vercel, Netlify, or Cloudflare Pages)

Push your repository to GitHub/GitLab (`.env` is ignored by `.gitignore`; never commit real keys).

### Vercel (Free Hobby Tier)
1. Import the repo at [vercel.com](https://vercel.com).
2. Framework Preset: **Vite** (`npm run build`, output directory `dist`).
3. Add Environment Variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Deploy, then add the deployed URL to Supabase **Redirect URLs** and Google **Authorized JavaScript origins**.

### Netlify (Free Starter Tier)
1. Import the repo at [app.netlify.com](https://app.netlify.com).
2. Build command: `npm run build`, Publish directory: `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Site configuration → Environment variables**.
4. Deploy and add the URL to Supabase **Redirect URLs** and Google **Authorized JavaScript origins**.

### Cloudflare Pages (Free Tier)
1. Connect the repo in **Workers & Pages → Create → Pages** on [dash.cloudflare.com](https://dash.cloudflare.com/).
2. Framework preset: **Vite**, Build command: `npm run build`, Build output directory: `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_ANON_KEY`) under **Settings → Environment variables**.
4. Deploy and add the `*.pages.dev` URL to Supabase **Redirect URLs** and Google **Authorized JavaScript origins**.

---

## 6. Android APK (Capacitor + Automatic Updates)

The `android/` project is configured with Capacitor (`com.udhaarkhata.app`), native microphone permissions + Android Speech Recognition (`@capacitor-community/speech-recognition`), Text-to-Speech `<queries>`, and Chrome Custom Tabs Google Sign-In (`@capacitor/browser` + `@capacitor/app`).

### How Automatic Updates Work (Option A: Hosted URL)
1. Deploy your web app to Vercel, Netlify, or Cloudflare Pages (Section 5 above).
2. Add your live URL to `.env.local`:
   ```env
   CAPACITOR_SERVER_URL=https://your-deployed-app.vercel.app
   ```
3. In Supabase Dashboard → **Authentication → URL Configuration → Redirect URLs**, add:
   ```text
   com.udhaarkhata.app://auth-callback
   ```
   *(This is also declared in `supabase/config.jsonc`; run `npx supabase config push --yes` if managing config via CLI.)*
4. Build the APK once with that URL set:
   ```bash
   npm run apk:build
   ```
   The APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.
5. From then on, whenever you update the React app and deploy to your hosted URL, every installed APK loads the latest version automatically on next open (and still works offline via IndexedDB + service worker).
   *(Note: If `CAPACITOR_SERVER_URL` is left empty, the APK bundles `dist/` directly inside the app so you can test the APK offline right away before deploying.)*

---

## 7. How to Add a New Language

1. Copy `src/i18n/locales/en.json` to `src/i18n/locales/<langCode>.json` and translate all keys. Keep words simple and avoid accounting jargon.
2. Open `src/i18n/index.ts`, import the JSON file, add it to `resources`, and add an entry to `SUPPORTED_LANGUAGES` (`code`, `short`, `label`, `speechLang`).
3. Update the `language` check constraint in `supabase/schema.sql` to allow the new language code.
4. If the language uses a new script, add the matching Noto font to `index.html` and `src/index.css`.
5. (Optional) Add language-specific keywords and digits to `src/utils/voiceParser.ts`.
