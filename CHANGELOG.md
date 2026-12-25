# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### 2026-12-25 — release pass (commit `160fb87`, auto-built to promota.click)

**Added**
- Per-path rate budgets on top of edge rate limiting (`server.mjs`):
  `/api/auth/otp/request` 5/min, `/api/auth/otp/verify` 10/min, status/poll
  endpoints 20/min per IP; plus a per-number OTP resend cooldown set only
  after a successful send (a provider 502 does not burn the victim's minute).
  TDD red→green; api suite **131/0**.
- Public-page SEO gate in `checkSite.mjs`: every sitemap-listed page must carry
  its exact canonical URL and a non-empty `og:title`; sitemap locs with
  query/fragment are rejected. Negative run proves the gate fires
  (227 PASS / 1 FAIL with a canonical removed, 228/0 restored).
- OG/Twitter cards on `about.html`/`contact.html`, `rel=canonical` on the four
  public pages, sitemap `lastmod` 2026-12-25. Site suite **228/0**.
- `docs/REFUND-RUNBOOK.md` — the P1-3 manual campaign refund/cancel procedure
  (mirror-reversal ledger entries, provider-confirmed money out, one
  transaction, idempotent keys). **Owner acceptance pending.**

**Changed**
- `db/live.proof.mjs`: the duplicate-lead expectation now asserts the actual
  `0007` contract — identical success shape, no membership leak (red→green on
  PGlite). Tests were strengthened, never weakened (specialist-verified).

**Recorded — CRITICAL, fix owner-gated (NOT shipped)**
- `fund_campaign_escrow()` posts D cash / C escrow while the go-live guard
  reads escrow as D−C: a webhook-funded campaign can never go live, and the
  replay branch returns a negative balance. TESTED on PGlite
  (`PROOF/RELEASE-20261225/11-escrow-direction-probe.txt`, 2 PASS / 2 FAIL).
  No test had ever executed the RPC; the ledger suite funds manually in the
  correct convention, which is why every gate stayed green. Proposed migration
  `0021` + regression test are written in
  `audit/FINDING-ESCROW-DIRECTION-20261225.md`; applying them needs the owner's
  zaew Supabase credential, and shipping unapplied DDL would 503 `/readyz`.
  **Do not run live funding smokes (P1-4) until this is fixed.**

**Verification**
- `npm test` EXIT 0: phone 17/0, lead 24/0, auth 12/0, api 131/0, image 7/0,
  ledger 56/0 (+2 UNVERIFIED), leads 41/0 (+1), points 59/0 (+2), policy 39/0,
  redemption 13/0, views 17/0, mutual-promotion 56/0 (+2), termii 56/0,
  bulksms 101/0, sms 25/0, dataManager 34/0, payoutCrypto 21/0, ui-wiring 5/0,
  dom 2/0. `npm run site` 228/0; `checkImage` 7/0; `audit:ui` 5/0;
  `audit:dom` 2/0. Independent specialist review: **GO** (3 non-blocking
  findings, all applied). Secret scan of tree + full git history: CLEAN.
- `predeploy-check.js` NO-GO locally — credential names absent on this machine
  (owner-approved plan decision); parity verified live instead.
- Live, from EXTERNAL vantages (this machine's egress to Hostinger IPs is
  blocked today — TCP timeouts on 443/80 to every resolved IP): `/healthz`
  `ok:true`; `/readyz` `ready:true, migrations {repo:20, applied:20}`; HSTS +
  strict CSP + nosniff/DENY/no-referrer intact; sitemap `lastmod 2026-12-25`
  proves the auto-build serves `160fb87`. `verifyLive.mjs`, the POST OTP-budget
  probe and browser click-through are **BLOCKED** from this machine with their
  venue named — not reported as passed. Evidence:
  `PROOF/RELEASE-20261225/21-live-external-verification.txt`.

### Added
- BulkSMS Nigeria is now the SMS/OTP provider (`providers/bulksms.mjs`), selected through `providers/sms.mjs`. `POST /sms`, `GET /balance`, the sandbox base (`/api/sandbox/v2`, no real SMS, zero cost), `Authorization: Bearer`, digits-only recipients, an 11-character sender id, and `status:"error"` on a 200 all treated as the documented contract — success is the BSNG code, not the HTTP status.
- BulkSMS has no verify endpoint, so OTP verification is now server-side: `sendOtp` returns `pinId`, an HMAC-SHA256 challenge over the encoded payload (nonce + expiry), the recipient and the pin, keyed by `OTP_SECRET` (falling back to `SESSION_SECRET`). `verifyOtp` checks it locally — wrong pin, tampered payload, tampered signature, expired token, a token replayed against another number and a rotated secret are all refusals. No schema change, so sign-in works on the current database.
- `providers/sms.mjs` picks the provider in one place: `SMS_PROVIDER=bulksms|termii` → whichever has a credential → none (a loud refusal). Termii stays as the carrier-lookup adapter (BulkSMS documents no number-intelligence endpoint) and as an env-selectable SMS fallback.
- `providers/bulksms.test.mjs` (101 checks) and `providers/sms.test.mjs` (25 checks) are in `npm test`; `api/api.test.mjs` now drives a full request→verify round trip on BulkSMS by reading the code out of the SMS body the stub received.
- `scripts/audit-ui-wiring.mjs` runs as part of `npm test` (`npm run audit:ui`): it fails when a page calls a path the router does not serve, and when one of 14 launch-critical routes (KYC basic/identity, the whole mutual-promotion flow, admin promotion review and expiry) has no page caller.
- `scripts/checkDomContract.mjs` (`npm run audit:dom`): fails when a page script looks up an element id the page never ships. Ids the script creates itself (`el.id = 'x'`, injected markup) and ids a shared script only needs on some host pages are classified explicitly rather than silently ignored.
- Promote-you dashboard tab and admin Promotions pane (cards in review, deliveries in review, approve/reject with a note, expiry sweep) — the mutual-promotion API previously had no page calling it.

### Changed
- **Production data plane flipped (2026-11-09): promota.click now runs on Supabase `zaewhjzdoyaxsfjjxwqd`, migrations `0001`–`0020` all applied.** The previous project (`ykyvmgdruterzrmltquz`) sat at 17/20, so seven routes returned HTTP 500 and `/readyz` answered 503. After the flip (env push + restart, no code change): `/readyz` → HTTP 200 `{ready:true, migrations:{repo:20, applied:20}}`; `node scripts/audit-live.mjs https://promota.click` → 52 PASS / 1 FAIL (every formerly-500 route now returns the correct 401; the one FAIL is the Termii OTP blocker — country inactive, owner action); `node scripts/verifyLive.mjs https://promota.click` → 19 PASS / 0 FAIL with "deployed config matches this project". Sessions are unaffected: `api/session.mjs` verifies its own HMAC tokens keyed by `SESSION_SECRET`, not Supabase JWKS. Evidence: `PROOF/D1-zaew-dataplane-flip/`.
- Hostinger (`promota.click`) builds every push to `main` automatically — verified, not assumed: three completed builds for `ceeb6dc`, `cfc9cce` and `f500c32`, the newest carrying the full commit hash. `/healthz` therefore reports the deployed artifact's own provider row (`"sms":true,"smsProvider":"termii"`): the switch code is live, the provider is still Termii because no BulkSMS credential exists yet.
- The provider switch is now universal, not just the sign-in path: `api/worker.mjs` sent its four notification SMS through `providers/termii.mjs` directly, so switching to BulkSMS would have moved OTP while leaving the outbox billing Termii. All four call sites now go through `providers/sms.mjs`. `providers/sms.test.mjs` gained a static gate that fails when any module in `api/`, `providers/`, `scripts/` or the repo root imports a vendor SMS adapter directly (the facade, the two adapters, the per-vendor smoke/proof scripts and the `*.test.mjs` files are exempt by design). This gap was found by that same scan, not by review.
- `GET /healthz` reports `providers.sms` and `providers.smsProvider` next to `termii`, and `GET /api/admin/plugins` labels the balance row with the live provider (`smsProvider`) while keeping the historical `termiiBalance` response key the admin page already reads. The route table reads Termii's credential presence through `sms.vendors()` instead of importing the adapter, so the switch stays one env change.
- **Hostinger-only release path (2026-12-15):** removed the retired third-party
  hosting configuration from the active tree (the old deploy config at the repo
  root and its config directory, the dependency, permissions, skills, agents,
  CI and docs) and rewrote `promota-release`, the DevOps agent, `AGENTS.md`,
  `DEPLOYED_STATE.md`, `STATUS.md` and `docs/ADMIN-GUIDE.md` around
  `scripts/deploy-hostinger.mjs` (`promota.click`, account `u515553672`,
  Node 22, entry `server.mjs`, git source `erpforgeafrica-dotcom/Promota@main`).
- **CI (2026-12-15):** `verify-live` now defaults to `https://promota.click`
  (not a retired host URL), `verifyLive.mjs` reads process env before an optional
  local `.env`, and the workflow runs the fail-closed `predeploy-check.js` gate.
  GitHub is currently not starting jobs because the account is billing-locked.
- **Security/crawler hygiene (2026-12-15):** `server.mjs` now sends HSTS and
  serves `.xml` with the right MIME type; added `apps/web/robots.txt` and
  `apps/web/sitemap.xml` for the public pages, with `checkSite` regression guards.
- **Docs (2026-12-15):** README now distinguishes configured providers from
  proven live paths; the outdated "Termii key missing" and pre-launch `noindex`
  claims are replaced with the observed 2026-12-15 state.

### Fixed
- A Hostinger deploy would have silently dropped the new provider: `scripts/deploy-hostinger.mjs` pushed a fixed `CORE` env list that named only `TERMII_*`. It now pushes `BULKSMS_API_TOKEN`, `BULKSMS_API_KEY`, `BULKSMS_BASE_URL`, `BULKSMS_SENDER_ID`, `BULKSMS_SANDBOX`, `BULKSMS_OTP_GATEWAY`, `OTP_SECRET` and `SMS_PROVIDER` alongside the Termii keys.
- The OTP challenge signature did not cover the expiry: the MAC was taken over the nonce, recipient and pin, so an edited payload kept a valid signature and a client could have extended its own token (caught by `providers/bulksms.test.mjs`). The MAC now covers the encoded payload.
- `apps/web/landing.js` returned early whenever the auth modal was absent, silently disabling the mobile menu, the mobile theme toggle, the FAQ accordion and `FB.ready()` on `about.html` and `contact.html`. The modal wiring is now gated by a flag; the rest of the page always wires.
- **2026-12-15 go-live remediation:** the landing sign-in form no longer fails
  native validation before its submit handler runs (`novalidate`, OTP starts
  `disabled`, per-step toggling). The modal has dialog semantics, a Tab focus
  trap, Escape close and focus restore; the mobile menu closes on Escape. A
  global `[hidden]` rule, legal-page layout CSS, hidden signed-out sign-out
  controls and a malformed `.btn`/`.theme-btn`/`.q`/`.tab` font shorthand were
  fixed, and all marketing/legal/test/docs mojibake was re-encoded to UTF-8.
  Verified locally: real Edge run issued `POST /api/auth/otp/request`; `npm test`
  EXIT 0; `npm run site` 227 PASS / 0 FAIL; `checkImage` 7/0. Live-verified
  after Hostinger auto-built push `2b49ed0`: `verifyLive` 19 PASS / 0 FAIL,
  HSTS + `/robots.txt` + `/sitemap.xml` live, and a live Edge run issued
  `POST /api/auth/otp/request` for `09067992418` (HTTP 502 from Termii
  `Country Inactive`; delivery remains blocked on P0-2). Evidence:
  `PROOF/GOLIVE-REMEDIATION-20261215/`.
- **2026-12-15:** `verifyLive.mjs` no longer requires a local `.env` (CI and
  hosted runners use process env), skips its write probe when no admin key is
  present, and checks HSTS/robots/sitemap. `predeploy-check.js` now fails closed
  when the database cannot be reached or the migration ledger is unreadable.

## [0.2.0] - 2026-10-07

### Added
- GitHub Actions CI/CD workflow (`.github/workflows/test.yml`) with test suite and live verification
- Edge rate limiting on `/config.js` and `/healthz` endpoints (30 req/min/IP) in `server.mjs`
- Legal pages: Terms of Service (`terms.html`), Privacy Policy (`privacy.html`), Refund Policy (`refund.html`)
- Footer legal links in `index.html` pointing to legal pages
- Oracle fix migration `0007_fix_submit_lead_oracle.sql` — duplicate phone returns identical success shape
- Expanded `db/leads.test.mjs` to 41 tests with indistinguishability checks
- `CHANGELOG.md` with semantic versioning

### Changed
- Updated `README.md` Pre-launch truths: lead capture IS implemented, RLS PROVEN, oracle FIXED
- Updated `docs/LEAD-CAPTURE.md` status: migrations 0001-0007 applied, oracle fix done, RLS verified
- Updated `STATUS.md` with current verified state: 7 migrations, 41 lead tests, RLS 14/0/0, legal pages, CI/CD, rate limiting
- Fixed documentation contradictions between README, LEAD-CAPTURE, and STATUS

### Fixed
- Membership oracle vulnerability in `submit_lead` RPC (0007 forward-only migration)
- Repository identity documentation (remote is OwoWorks, brand is Promota)
- RLS policies now verified over HTTPS on staging (14/0/0)

### Security
- Rate limiting on public endpoints to prevent DoS
- Strict CSP, security headers maintained
- `.env` verified gitignored, never committed

## [0.1.0] - 2026-10-03

### Added
- Initial Promota rebrand from OwoWorks
- Lead capture with `submit_lead` RPC and referral engine
- Double-entry ledger, escrow, campaigns, tasks, payouts, disputes, RBAC (7 migrations)
- WCAG 2.2 AA brand palette, zero-dependency typography, theme toggle
- Container deployment with Docker (node:22-alpine)
- Supabase integration with RLS policies
- Test suites: phone (17), lead client (17), ledger (56), leads DB (37)
- Live proof: `db/live.proof.mjs` 14/0/0, `verifyLive.mjs` 19/0

### Security
- Row Level Security on all tables
- Publishable key only in client, service role never exposed
- Strict CSP: `script-src 'self'`, `connect-src 'self' https://*.supabase.co`
- Security headers: `nosniff`, `frame-deny`, `referrer-policy: no-referrer`

---

## Versioning Policy

- **MAJOR**: Breaking changes to public API, database schema, or user-facing contracts
- **MINOR**: New features, migrations, test coverage, backward-compatible improvements
- **PATCH**: Bug fixes, documentation, CI/CD, security patches

## Release Tags

Releases are tagged as `version/v<MAJOR>.<MINOR>.<PATCH>` (e.g., `version/v0.2.0`).

## Migration Convention

Database migrations are numbered sequentially: `0001_`, `0002_`, etc.
Forward-only: never edit applied migrations; create new ones for fixes.

## Audit Trail

Key audit deliverables (Sprint 22):
- `audit/gap-analysis-summary.md` — Executive gap analysis
- `audit/full-gap-matrix.csv` — 34 features analyzed
- `audit/release-gate-recommendation.md` — Team C conditional GO
- `audit/business-model-audit.md` — Team A business findings
- `audit/product-completeness-matrix.csv` — 74 persona/journey items
- `audit/product-claims-register.csv` — 51 claims tracked
- `audit/route-content-inventory.csv` — 35 routes/content elements
- `audit/evidence-integrity-review.md` — Team C evidence audit
- `audit/red-team-findings.md` — Team C adversarial findings
- `audit/team-d-verification.md` — Team D independent verification
- `audit/live-proof-g001-evidence.md` — Live RLS + oracle proof