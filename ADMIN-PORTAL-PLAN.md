# Admin portal plan

## Platform owner scope

The main portal manages every shop. The case console below is a separate support tool. The standalone platform.html prototype uses fictional shops and resets on reload.

1. Give the platform owner a searchable, paginated directory of all shops. Include access state, plan, renewal date and activity. Separate platform owner, billing manager and case agent permissions. Keep private customer ledgers behind separately recorded access. Never infer platform privileges from shop ownership.
2. Store shop access separately from synced profile fields. Require a reason and confirmation for suspension and restoration. Apply restrictions to cloud reads and writes, including sync, and retain pending offline work for recovery. Show the distinction between a cloud restriction and data already saved on an offline phone.
3. Start all existing shops free. Keep billing disabled until pricing and rollout dates are approved. Version plan prices and entitlements. Track trials, renewals, grace periods, cancellation and paid-through dates separately from administrative suspension.
4. Scope coupons by plan, validity window and optional shop. Enforce normalized unique codes, limits and one discount per invoice in a database transaction. Store original price, discount, net amount and redemption history. Never count ledger payments as platform revenue.
5. Add payment processing later. Verify provider events on the server, deduplicate deliveries, reconcile refunds and report collected revenue separately from projected recurring fees. Audit every change with actor, time, reason and previous values.

The following implementation notes apply only to the support service.

## Review and first implementation

The separate Node service in `admin/` implements case lookup, shop metadata, masked customer phone endings, paginated entries and internal notes. The sections below describe the larger roadmap. These decisions supersede the initial rollout proposal.

- Start with zero staff. A trusted database administrator assigns an existing shop to one active identity for a limited time. A case ID alone grants no access. Broad searches by owner email or name are deferred.
- The profile timestamp describes one database record. Only a shop device can report queued local writes. Leave remote sync retry and financial changes disabled until device acknowledgments and revision checks exist.
- Cloudflare Access handles login. The server validates the signed assertion on each request following [Cloudflare's validation guidance](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/). The database checks active membership, subject, email, case expiration and optional ledger permission. The database trusts the service to supply the verified identity. Protect its credential accordingly.
- Case operations for active staff are logged, including permission denials. Requests rejected before database access and over-limit requests need separate gateway monitoring. The database limits each actor to 30 recorded operations per minute. No alerting or retention automation is installed.

### Staging setup

1. Use a separate Railway service running `node admin/server.mjs` on a dedicated hostname. Keep the existing shop deployment separate. Protect all paths with Cloudflare Access, require a named staff account through a managed identity provider enforcing hardware keys or passkeys, and disable email OTP and bypass policies. Configure one-hour or shorter sessions, no caching and gateway rate limits. Review Access logs for rejected logins.
2. Apply `admin/optional-support.sql` once in staging as the database administrator. Provision a dedicated login with inherited membership in khata_support and no other privileged roles. Verify effective permissions including PUBLIC grants. Never use a database owner connection for the service.
3. Configure server secrets ADMIN_DATABASE_URL, ADMIN_HOST (hostname only), ACCESS_TEAM (team slug) and ACCESS_AUD (application audience). Set ADMIN_MFA_VERIFIED=yes only after verifying the identity provider policy. This startup flag records operator confirmation. The service cannot establish which MFA factor was used from the assertion alone.
4. Verify the staff subject and email through the managed identity system. Provision assignments through a trusted operator using bound parameters.

```sql
insert into khata_admin.staff(subject,email,active) values ($1,$2,true);
insert into khata_admin.cases(subject,shop,expires,ledger)
values ($1,$2,now()+interval '30 minutes',false) returning ticket;
```

5. Give the assigned staff member the returned case ID through a private channel. Check metadata access and case expiration with synthetic data first. Enable ledger access per case only after review. Revoke by setting active to false and terminating the Access session. For emergency shutdown stop the separate service.
6. Run `npm run test:schema` and `node admin/check.mjs` locally. A real login, gateway configuration, database TLS, role grants, session revocation and monitoring still need staging verification before rollout.

## Goal

Build a separate, private web portal for Autocept support and operations to inspect and, when justified, manage Udhaar Khata shops. Routine work should be read-only. Any change to a shop's ledger should require a narrow permission, a reason, a preview, and an audit record. Keep shop-owner data isolated and preserve the existing offline-first app.

No login can be guaranteed impossible to break. The design should make account takeover difficult, limit what any compromised account can access, and leave enough evidence to detect and recover from misuse.

## Current application facts

- The app uses Supabase Auth for Google OAuth and email magic links.
- The browser client is initialized with the public Supabase key. No service-role key belongs in browser code, Vite variables, source control, or downloadable app builds.
- Supabase tables include shops, customers, transactions, and shop payees. Shop data is related through `shop_id`.
- Current RLS policies scope shops to `owner_id = auth.uid()` and child records through their shop. Sync RPCs are security invoker functions.
- The app also stores ledger data locally in IndexedDB and supports offline work. A cloud admin edit will not immediately reach an offline device. A later sync may otherwise overwrite or resurrect an operator change unless conflict behavior is explicitly designed.
- Shop-owner sign-in and admin sign-in should remain separate user journeys. A shop-owner account must never become an admin just by changing a client-side flag or JWT value.

## Recommended scope

### Phase 1: safe support console

- Search shops by exact shop ID, owner account email, or shop name with rate limits and minimal result fields.
- Show shop status and safe metadata first. Require opening an explicit shop support view before displaying customer or ledger data.
- Read-only customer and transaction search, with pagination and server-side filtering.
- Display sync health, last cloud update, pending/error state when available, shop settings, and payee setup status. Never show authentication tokens, secret keys, or full payment QR payloads in general search results.
- Add support notes that are separate from ledger records.
- Add a user-facing support contact / case ID so sensitive shop access is tied to a legitimate request.
- Record every privileged view, search, export, and mutation in an append-only audit log.

### Phase 2: narrowly scoped recovery tools

- Allow an operator with a specific permission to correct shop metadata, disable a compromised shop account, or retry a failed sync.
- Provide a preview of the exact before and after values. Require a reason and case ID. Require a second authorized reviewer for financial changes, bulk actions, destructive actions, and account ownership transfer.
- Ledger corrections should create a compensating transaction or an explicit, attributed correction event. Do not silently rewrite financial history.
- Prefer soft deletion and tested restore flows. Require confirmation and show affected counts before bulk operations.
- Export only the minimum data needed for a case. Log who exported, what scope, reason, and time. Set short-lived links and prevent public caching.

### Phase 3: controlled full management, only if needed

- Add separate administrative workflows for account recovery, ownership transfer, data export, and deletion requests.
- Support full-shop data export and erasure with identity verification, approvals, retention checks, and a documented recovery window where legally and operationally appropriate.
- Do not give support staff an unrestricted SQL console. If engineering needs break-glass database access, keep it outside the portal, time-limited, approved, and separately audited.

## Access roles

| Role | Default access | Extra controls |
| --- | --- | --- |
| Support viewer | Shop metadata, sync state, case notes | Justified access to ledger detail, read audit trail |
| Support editor | Viewer access plus approved non-financial settings and sync recovery | Reason required, before/after audit |
| Data operator | Approved export, restore, and account recovery workflows | Case ID, step-up authentication, scoped time window |
| Security administrator | Manage admin membership, permissions, and emergency containment | Hardware-backed MFA, two-person approval for role grants |
| Break-glass operator | Temporary emergency action only | Named approver, short expiration, alert, mandatory review |

Start with a small named allowlist and viewer-only access. Separate people who grant admin rights from people who approve high-impact actions. Never use a shared admin account.

## Authentication and session protection

1. Host the portal on a separate admin origin, such as `admin.autocept.dev`, with no public registration and no shop-owner route that can elevate privileges.
2. Require a managed identity provider account from an approved company domain. Require phishing-resistant passkeys or hardware security keys. Avoid password-only admin login and email magic-link-only admin access.
3. Require MFA at sign-in and step-up authentication for exports, permission changes, ownership transfer, deletion, and ledger corrections.
4. Grant admin membership only from a server-controlled allowlist or a protected database role table that regular authenticated users cannot modify. Check role and permission on every server request. A hidden button or client-side route guard is not authorization.
5. Use short-lived sessions, secure `HttpOnly`, `Secure`, `SameSite` cookies on the admin origin, CSRF protection for state-changing requests, and explicit revocation when staff leave or a device is lost.
6. Apply login and search throttles, generic failed-login responses, anomaly alerts, and a short lockout or challenge policy that does not enable trivial denial of service against an administrator.
7. Restrict OAuth redirect URLs to exact production and approved development origins. Do not allow arbitrary callback URLs.

If Supabase Auth cannot enforce the desired staff identity and phishing-resistant MFA policy for this portal, use a separate identity provider at the server boundary. Do not weaken staff access to match consumer shop login.

## Authorization and data boundary

- The browser must call a same-origin server API for admin operations. The server verifies the staff session, active status, role, permission, step-up state, request origin, and input schema on every request.
- Never ship `SUPABASE_SERVICE_ROLE_KEY` or another database bypass secret to the browser. Keep server secrets in the deployment provider's secret store and rotate them if exposed.
- Use a dedicated server-side database role and narrowly scoped functions for admin reads and writes. Prefer explicit operations such as `admin_shop_summary`, `admin_search_ledger`, and `admin_retry_sync` over generic table access.
- Keep owner RLS policies intact for the consumer app. Add separate admin policies or audited server functions with explicit role checks. Test both boundaries so ordinary owners cannot see other shops and admin access cannot be forged through user-editable profile metadata.
- Enforce tenant scope on every query and mutation, including nested customer and transaction queries. Validate UUIDs, dates, amounts, pagination, and maximum result sizes server-side.
- Avoid logging customer notes, phone numbers, payment identifiers, tokens, or full request bodies. Redact sensitive data from application and proxy logs.
- Use no-store cache headers for admin pages and responses, a restrictive Content Security Policy, same-origin API calls, and protection against clickjacking and cross-site scripting.

## Audit and incident response

Create an append-only `admin_audit_log` with actor ID, role, action, shop ID, case ID, reason, timestamp, request ID, source IP/device context where appropriate, and redacted before/after values. Deny UPDATE and DELETE to portal roles. Alert on unusual cross-shop searches, repeated failures, bulk reads, exports, role changes, and break-glass use. Keep retention and access to logs documented. Provide a one-step staff/session revocation process and a runbook for key rotation, account compromise, and restoring shop data.

Audit data should not duplicate more customer data than needed. Keep an immutable action description and references, while encrypting or omitting sensitive fields.

## Offline sync and ledger integrity

Before enabling admin edits, define how an operator action interacts with queued IndexedDB writes on a disconnected shop device. A server timestamp alone does not prevent an offline client from sending a stale row later. Use a revision or conflict marker, surface conflicts to the shop owner, and preserve the original and corrected values in an audit trail. Do not make silent last-write-wins the recovery policy for financial records.

For phase 1, read-only access avoids this conflict. Recovery actions should initially be limited to sync retry and metadata fields that do not alter ledger history.

## Delivery sequence

1. **Security inventory** — confirm production Supabase Auth settings, current table grants and RLS, RPC grants, Railway/Cloudflare routes, backup retention, and OAuth callback allowlist. Document actual owners of production secrets. Never print secret values into logs or chat.
2. **Threat model and schema** — define staff roles, permissions, admin membership provisioning, audit schema, tenant boundary, retention, and approval rules. Review the migration before applying it to production.
3. **Private shell** — deploy an admin-only origin, identity checks, MFA requirement, secure sessions, access-denied page, headers, and server API scaffolding. Verify the portal is not indexed or linked from the shop app.
4. **Read-only support** — implement minimal shop lookup, shop overview, paginated customer/transaction views, notes, and audit entries. No broad export or write tools.
5. **Recovery operations** — add one operation at a time behind permission checks, preview, case ID, reason, step-up auth, and audit recording. Add two-person approval for high-impact work.
6. **Security verification** — exercise cross-shop authorization denial, forged role claims, missing/expired MFA, CSRF, XSS, throttling, enumeration, secret leakage, log redaction, audit integrity, and offline sync conflict cases in staging. Obtain an independent security review before production access to customer ledgers.
7. **Controlled rollout** — begin with two named staff in read-only mode. Review audit events and support workflow, then grant narrow edit permissions only where operationally necessary.

## Release gates

- No service-role or database bypass secret appears in built browser assets, source maps, mobile packages, Git history, or client environment variables.
- Every admin API operation has a server-side authorization check and a tenant-scoped query.
- Shop-owner RLS isolation passes negative tests across shops. Admin role assignment cannot be performed by a shop owner.
- High-impact actions require reauthentication, a reason, a case reference, and a recorded audit event. The audit event is written even when the operation fails after authorization.
- Logs, exports, and responses do not leak credentials or unnecessary customer data.
- Staff removal revokes sessions and access promptly. Backup restore and incident-response steps are documented and rehearsed.
- Admin data stays out of public caches and search indexing.

## Decisions to confirm before implementation

- Which staff identities and company email domain should be allowed?
- Should support begin with read-only customer/transaction access, or should it initially show only shop and sync metadata?
- Which operational tasks need editing first? Recommended initial writes are sync retry and non-financial shop metadata only.
- What retention period and approval process apply to support notes, admin audit logs, exports, and customer deletion requests?
- Is an independent security review available before staff can view full customer ledgers?

## Explicit security limit

The goal is strong, layered protection, not a promise that no attack can ever succeed. Phishing-resistant MFA, least privilege, server-side authorization, tenant isolation, audit alerts, short-lived sessions, and tested recovery reduce both attack likelihood and impact. A compromised staff device, identity provider, deployment secret, or authorized administrator remains a risk and needs monitoring and response procedures.
