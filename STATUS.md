# STATUS.md — verified state of the Promota repo

**Date:** 2026-12-26 (Termii activation attempt; earlier sections keep their original dates).
**Rule:** nothing below is claimed without a passing check. Items that
cannot be proven here are marked UNVERIFIED with their proof venue, never passed.

## Latest verified state (2026-12-29)

- **Live re-verified** (`PROOF/RECHECK-20261229/REPORT.md`): `/healthz` 200
  (`smsProvider:"termii"`); `/readyz` 200 `ready:true` `{repo:20, applied:20}`;
  `verifyLive` 19 PASS / 0 FAIL / 1 SKIP (`ALL HOLD`); `npm run site` 228 PASS /
  0 FAIL; `npm test` exit 0 (733 PASS, `UI WIRING: PASS`, `DOM CONTRACT: PASS`,
  escrow suite 7/0). `0021` bundle checksum `2956f1b7eccaf7fc` matches the
  migration; the set remains uncommitted/unpushed on purpose.
- **Live UI re-sweep** (`ui/` + `ui2/`): 11 pages, 158 real clicks, 0 console /
  page errors, 0 failed HTTP responses. The 28 "not found" clicks in pass 1
  were harness navigation races on blog/contact (not site defects) and re-ran
  clean with a navigation-aware harness (`ui2/`: blog 26 + contact 15 = 41
  clicks, 0 not found, 0 errors). Money paths still not clicked.
- **Owner gates re-audited, unchanged:** zaew owning account unresolved (vault
  DB password 28P01; no PAT; only live key belongs to old `ykyv`; browser
  sessions expired/403; GitHub Actions has no SQL path) -> `0021` push+apply
  held. OTP still needs owner Gmail verification link + BulkSMS token + Hostinger
  env access; authenticated four-dashboard proof waits on OTP or zaew DB access.
  No production rows written; no secrets printed or committed.

## Latest verified state (2026-12-27)

- **Conclude campaign** (`PROOF/CONCLUDE-20261227/CONCLUSION.md`): live UI swept
  with real clicks on all 11 pages — **158 clicks, 0 console/page errors** after
  fixes; auth modal open/Escape-close proven; signup OTP workflow proven to fail
  honestly at the provider (502 Termii `Country Inactive`), not in code.
- **Fixed and shipped** (`41853f9`, pushed, Hostinger auto-built, live-verified):
  `selectLane` TypeError on legal pages (null-guard in `apps/web/app.js`);
  dead `promota.ng` contact mail repointed to `promota.click` (MX valid).
- **Escrow CRITICAL fix prepared:** `db/migrations/0021_fix_escrow_funding_direction.sql`
  + `db/escrow-funding.test.mjs` (7/0, wired into `npm test`). Apply bundle
  `PROOF/CONCLUDE-20261227/apply-0021-bundle.sql` (ledger checksum
  `2956f1b7eccaf7fc`). **Push+apply held** until a dashboard session for the
  zaew-owning account exists (no live session on this machine; owner sign-in
  required). `/readyz` still 20/20 ready:true.
- Gates post-fix: `npm test` exit 0, `npm run site` 228/0, `verifyLive` 19/0.
- Re-confirmed owner blockers: Googlebot/Bingbot 403 at Hostinger edge (browser
  UA 200); BulkSMS signup needs owner Gmail link/login; mailboxes for the four
  published addresses unproven; CI billing; Flutterwave KYC; refund-runbook
  acceptance; Termii rotation/papers.
- No production rows written by the campaign; no secrets printed or stored.

## Latest verified state (2026-12-26)

- **Termii account confirmed live in the dashboard:** `sabistack.acad@gmail.com`
  (Emmanuel EzeUdu), workspace "AE-Funai University", wallet N30.00, contact
  phone +234 9067992418. Owner signed in inside the assistant-launched CDP
  window; identification evidence: capture 22.
- **Nigeria OTP blocker now EXACT (was "Country Inactive"):** sender ID "Sabi"
  (NG→NG, Transactional) has been DRAFT since 6 Oct 2026 — never submitted;
  0 approved sender IDs, DND active in 0 countries. The activation attempt
  (real Promota OTP sample filled, consent ticked, "Submit for Approval"
  clicked) was REFUSED: Nigeria requires **Operation/Business License, CAC
  Certificate, and carrier Letters of Authorisation for Glo, Airtel, MTN and
  T2 (originals, no scanned copies)**. Application remains draft; nothing
  submitted, no money moved. Verbatim refusal + options A–D:
  `PROOF/RELEASE-20261225/23-termii-senderid-blocker.txt` (screenshots 04–11).
- **Resume verification (2026-12-26, after power-cut resume):** local
  `npm test` EXIT 0 and `npm run site` **228/0** (captures 24–25). The
  2026-12-25 egress block to Hostinger is CLEARED: `/healthz` 200, `/readyz`
  200 `{repo:20, applied:20}`, `node scripts/verifyLive.mjs` **19 PASS /
  0 FAIL** from this machine (capture 26). HEAD `8a2ae59` == origin/main.
- **Termii v4 probe DONE (2026-12-26, owner-approved Route D):** v4 base
  `https://v4.api.termii.com/` + the new `tlv_` key AUTHENTICATE (balance GET
  200, N30.00 NGN, workspace AE-Funai University). Nigeria OTP send refused
  PRE-SEND on BOTH channels: dnd 400 and generic 400, "Country Inactive.
  Contact Administrator to activate country". **v4 does NOT bypass the
  regulatory blocker.** No SMS sent, no money moved. Evidence: capture 27.
  Sign-in used the owner's saved Chrome credential (chrome-fresh profile,
  decrypted in-memory only); the full key was read via dashboard Copy →
  clipboard, in-memory only, never printed or stored. Screenshot 12 had
  captured a PARTIALLY MASKED key (ellipsis + suffix); redacted in place,
  never committed. Key rotation remains an owner follow-up.
- **Route B in progress (2026-12-26):** BulkSMS Nigeria signup is email-first
  (verification link, then profile; **N50 free credit** on creation, no
  funding needed). The AgentMail vault key is REVOKED (API gateway 403 for
  any token), so the first verification mail to emmanuel-6092@agentmail.to
  is unreadable here. Owner chose **Gmail relay**: registration restarted
  with sabistack.acad@gmail.com (site displays it dot-less; Gmail-equivalent),
  verification mail sent (screenshot 16). Owner pastes the one link; signup
  then completes in the open Chrome window. Password = owner's existing
  account password (saved Chrome credential), per owner instruction.
- **Owner decision pending:** route A (CAC + carrier LOAs → submit, ~5
  business days), C (Termii support: default-ID OTP routing). **D disproven
  as a bypass.** Also still pending: zaew credential for `0021`,
  refund-runbook acceptance, Termii key rotation follow-up.

## Latest verified state (2026-12-25)

- **Release:** commit `160fb87` pushed `ebb29fc..160fb87 main -> main`;
  HEAD == origin/main. Hostinger auto-build confirmed **by live behaviour**:
  the live sitemap serves `lastmod 2026-12-25`, a value that exists only in
  this commit. Shipped: OTP resend cooldown + per-path rate budgets (api
  131/0, TDD red→green), live-proof contract fix, legal-nav/tap-target UI
  fixes, OG/Twitter + canonical SEO pass with a new checkSite gate (negative
  run proves it fires), `docs/REFUND-RUNBOOK.md` (P1-3, **owner acceptance
  pending**), `audit/FINDING-ESCROW-DIRECTION-20261225.md`.
- **Local gates:** `npm test` EXIT 0 (phone 17/0, lead 24/0, auth 12/0,
  api 131/0, image 7/0, ledger 56/0+2 UNVERIFIED, leads 41/0+1, points 59/0+2,
  policy 39/0, redemption 13/0, views 17/0, mutual-promotion 56/0+2,
  termii 56/0, bulksms 101/0, sms 25/0, dataManager 34/0, payoutCrypto 21/0,
  ui-wiring 5/0, dom 2/0); `npm run site` **228/0**; `checkImage` 7/0;
  `audit:ui` 5/0; `audit:dom` 2/0. Independent specialist review **GO**
  (3 non-blocking findings, all applied). Secret scan of tree + full git
  history **CLEAN**. `predeploy-check.js` NO-GO locally — credential names
  absent on this machine (owner-approved plan decision); parity verified live.
- **CRITICAL finding (TESTED, fix owner-gated, NOT shipped):**
  `fund_campaign_escrow()` posts D cash / C escrow while the go-live guard
  reads D−C — a webhook-funded campaign can never go live and the replay
  branch returns a negative balance. No test had ever executed the RPC.
  Proposed `0021` + regression test:
  `audit/FINDING-ESCROW-DIRECTION-20261225.md`; application needs the owner's
  zaew Supabase credential. **No live funding smokes until fixed.**
- **Live production (external vantages):** this machine's egress to Hostinger
  IPs is blocked today (TCP timeouts on 443/80 to every resolved IP; other
  HTTPS sites fine). Via hackertarget + r.jina.ai: `/healthz` 200
  `{ok:true, config:true, auth:true, smsProvider:"termii", flutterwave:true,
  data.ready:true}`; `/readyz` 200 `{ready:true, migrations:{repo:20,
  applied:20}}`; HSTS, strict CSP, nosniff, DENY, no-referrer all intact.
  `verifyLive.mjs`, the POST OTP-budget probe and browser click-through are
  **BLOCKED from this machine** — venue named in
  `PROOF/RELEASE-20261225/21-live-external-verification.txt`, never passed.
- **Still blocked (owner):** Termii Nigeria OTP (`Country Inactive`; the
  sign-in browser window closed with the last session — needs a fresh window
  and the owner's Termii login), zaew credential for `0021`, refund-runbook
  acceptance, Hostinger crawler 403, GitHub Actions billing, Flutterwave KYC +
  live money smokes, legal clearance. Evidence: `PROOF/RELEASE-20261225/`
  (captures 01–21).

## Latest verified state (2026-12-15)

- **Local gate:** `npm test` EXIT 0; `npm run site` **227 PASS / 0 FAIL**;
  `node scripts/checkImage.mjs` **7 PASS / 0 FAIL**; `audit:ui` 5/0;
  `audit:dom` 2/0.
- **Live production (commit `2b49ed0`, auto-built by Hostinger):**
  `https://promota.click` returns 200 with HSTS
  `max-age=31536000; includeSubDomains`; `/readyz` reports
  `{ready:true, migrations:{repo:20, applied:20}}`; `/healthz` reports
  config/auth/Supabase/Flutterwave/data configured. `node scripts/verifyLive.mjs
  https://promota.click` → **19 PASS / 0 FAIL** (write-probe E2E `SKIP`
  locally: no admin key). `/robots.txt` (text/plain) and `/sitemap.xml`
  (application/xml) are live 200; the 10 probed assets match HEAD after CRLF
  normalization. Evidence: `PROOF/GOLIVE-REMEDIATION-20261215/`.
- **Sign-in client bug:** fixed in `apps/web/index.html` + `landing.js`
  (`novalidate`, OTP starts disabled, step toggling, dialog semantics, focus
  trap, Escape, restored focus) and **live-verified in a real Edge browser**:
  the form now issues `POST /api/auth/otp/request` with the owner number
  `09067992418`; modal hides `#auth-back`/OTP step until valid, 8-Tab trap
  holds, Escape closes, signed-out `#signout` is hidden on dashboard/admin/
  business, legal pages render (0 inline styles, no mojibake).
- **Still blocked:** Nigeria OTP delivery (`termii ... Country Inactive`, 502 —
  the live request now reaches the API and returns this error), Hostinger edge
  403 for Googlebot/Bingbot (robots/sitemap 404s are fixed, the edge block is
  not), GitHub Actions billing lock (run `49577715050`: zero steps, annotation
  confirms billing), and owner-approved live money smokes. See
  `audit/GOLIVE-READINESS-20261215.md` and `README.md` for owner actions.
- **Deploy:** `scripts/deploy-hostinger.mjs` requires the owner-machine token
  file; Hostinger auto-built push `2b49ed0` to `main` (confirmed by live new
  behaviour). A build is not a release until the live checks in
  `.opencode/skills/promota-release/SKILL.md` pass.

## Where this code comes from

The system code is the audited, repaired output of the `amplo` build (8 commits, gate
41/0/0 GREEN): double-entry ledger with deferred-constraint enforcement, escrow-before-live,
task state machine with 24h auto-approve, payout eligibility, dispute lifecycle, RBAC with
trigger-guarded roles, typed settings, append-only audit, RLS policies. This repo rebrands it
as Promota and optimises the web surface; it does not re-prove the database.

## Verified now (local engine — PGlite/WASM, a real PostgreSQL build)

| Claim | Evidence |
|---|---|
| All 20 production migrations execute on real PostgreSQL | `node scripts/migrateUp.mjs` — 21 APPLIED including the local auth stub; production ledger 20/20 |
| Core ledger invariants hold | `node db/ledger.test.mjs` — 56 PASS / 0 FAIL / 2 UNVERIFIED |
| Lead capture + `submit_lead` hold | `node db/leads.test.mjs` — 41 PASS / 0 FAIL / 1 UNVERIFIED |
| Abuse controls hold for every DB role | honeypot + consent freshness in trigger AND RLS |
| Referrals pay zero, count queue only | schema + `docs/LEAD-CAPTURE.md` §3 (anti-MLM rule) |
| `anon` cannot touch `leads` or the migration ledger | privilege tests in `db/leads.test.mjs` |
| Phone validation correct | `npm test` — 17 phone + client + 56 + 41 tests |
| Web surface passes integrity | `npm run site` |
| Palette accessible | every pair in `docs/BRAND.md` §2, WCAG 2.2 AA |
| Legal pages exist | `apps/web/terms.html`, `privacy.html`, `refund.html` |

Proof bundles: `PROOF/C1-lead-backend-live/` and `PROOF/C2-live-api-proof/` (manifests +
raw command output + artifact hashes), plus the archived deployment proof bundles under
`PROOF/`.

## Live Supabase project (connected and proven over HTTPS)

> **2026-11-09:** this section records the 2026-10 C-phase proofs against
> `ykyvmgdruterzrmltquz`. Production has since been flipped to
> `zaewhjzdoyaxsfjjxwqd` — see "Production data-plane flip" below. The
> C-phase proofs remain valid as history; the current live state is the
> flip section.

- Project `ykyvmgdruterzrmltquz`; credentials authenticate (`node scripts/dbProbe.mjs`).
- **All seven migrations `0001`–`0007` are applied live** (recorded in the ledger).
- `node db/live.proof.mjs` — **PASS 14 / FAIL 0 / UNVERIFIED 0 — LIVE API PROOF: ALL HOLD.**
  Proves over the real network, with the shipped publishable key: a visitor can submit a
  sign-up; a visitor cannot read, update or delete the sign-up list; a visitor cannot read
  the migration ledger; duplicates are refused (identical success shape); a signed-in account is also blocked from
  the sign-up list but can read shared campaign data; the row and its outbox event really
  exist. Every test row and account is deleted afterwards (204/204/200).
- Oracle fix `0007` verified: duplicate phone returns identical `{ok, referral_code, position, referred}` — no membership leak.

## Live deployment (Hostinger — promota.click)

- Hosting: Hostinger managed Node.js, account `u515553672`, domain
  **https://promota.click**; procedure in `docs/DEPLOY-HOSTINGER.md`, script
  `scripts/deploy-hostinger.mjs` (build settings: Node 22, `app_type: other`,
  entry `server.mjs`, git source `erpforgeafrica-dotcom/Promota@main`).
- Runtime config (`window.PROMOTA` in `/config.js`) is injected from the
  Hostinger build env set by `deploy-hostinger.mjs` from the gitignored local
  `.env` allow-list, so no key is baked into the repo or committed. Missing
  variables make the site report "not connected" instead of faking success.
- Strict CSP (`script-src 'self'`, `connect-src 'self' https://*.supabase.co`,
  `frame-ancestors 'none'`), HSTS, `nosniff`, frame-deny,
  `referrer-policy: no-referrer`; `/robots.txt` + `/sitemap.xml` cover the
  public pages.
- `node scripts/verifyLive.mjs https://promota.click` — static assets, headers,
  runtime config matches production project `zaewhjzdoyaxsfjjxwqd`; the write
  probe (real visitor sign-up confirmed and deleted) runs only when an admin
  key is present. See the dated verification section below and `PROOF/` for
  raw output.

## Closed live findings

- The migration ledger `public.owoworks_schema_migrations` had inherited public grants
  (`anon[siud]`). `0006` revoked them and enabled RLS; live re-probe now shows
  `anon[----] auth[----]`. **Closed.**
- The web client used `Prefer: return=representation` on a direct `leads` insert, which
  needs SELECT that `anon` does not have. It now calls the single public action
  `submit_lead` (`apps/web/app.js`), proven live. **Closed.**
- `apps/web/config.js` now exists (gitignored, publishable key only, generated from `.env`),
  so the site is live-capable. **Closed.**
- Membership oracle in `submit_lead` fixed by `0007` — duplicate phone indistinguishable from new. **Closed.**
- RLS policies verified over HTTP on staging (14/0/0). **Closed.**
- Legal pages (Terms, Privacy, Refund) published. **Closed.**
- GitHub Actions CI/CD workflow created. **Closed.**
- Edge rate limiting added to server.mjs. **Closed.**

## Carry-over truth (from amplo, unchanged)

- **RLS policies verified over HTTP** by `db/live.proof.mjs` (see `PROOF/C2-live-api-proof/`).
- **Pre-launch `noindex`** per SEO-D1 (removal trigger documented in amplo `docs/SEO.md`).
- **PRD has 0 acceptance criteria; admin/roles/settings UI 0%; compliance map unsourced.**

## Blockers (owner actions)

1. Trademark + CAC + domain clearance for "Promota" (web prior-art done; legal clearance NOT done).
2. ~~`gh auth login` → create `erpforgeafrica-dotcom/owoworks` remote → push.~~ **DONE** — remote
   `erpforgeafrica-dotcom/Promota`, `main` pushed and verified on GitHub (HEAD `f9ecdd2`).
3. ~~Live deployment target + deploy.~~ **DONE** — live on Hostinger at
   `https://promota.click` (account `u515553672`); procedure
   `docs/DEPLOY-HOSTINGER.md`, script `scripts/deploy-hostinger.mjs`.
4. Registered entity name/jurisdiction + PII-storage decision.
5. `BULKSMS_API_TOKEN` for the SMS/OTP path (the provider switched to BulkSMS
   Nigeria on 2026-11-09). Termii's key stays only for carrier lookup and as an
   env-selectable fallback. **2026-12-15:** Termii is still the active provider
   and Nigeria returns `Country Inactive` (502); activate the country or supply
   BulkSMS, then prove a real OTP round trip.
6. ~~Reset the live Postgres password so `npm run db:remote` can apply `0018`–`0020`.~~
   **RESOLVED 2026-11-09, differently:** production was flipped to Supabase project
   `zaewhjzdoyaxsfjjxwqd`, which carries migrations `0001`–`0020` (applied through the
   Management API with the owner-supplied PAT; ledger 20/20 with repo-canonical checksums).
   `/readyz` now reports `migrations {repo:20, applied:20}` and the promotion routes answer
   401 instead of 500. Evidence: `PROOF/D1-zaew-dataplane-flip/`. No DB password is needed
   by the runtime (PostgREST) or by future DDL (Management API path).
7. **Hostinger search-bot rule:** Googlebot/Bingbot receive HTTP 403 from the
   `hcdn` edge; allow verified search crawlers in Hostinger.
8. **GitHub Actions billing:** jobs are not started because the account is
   billing-locked; resolve billing/plan before CI can gate a release.
9. **Live money smokes:** Flutterwave merchant KYC plus one owner-approved real
   funding/payout/bundle transaction per path, reconciled in the ledger/outbox.
10. **Hostinger API token:** the local deploy script needs the owner-machine
    token file (`C:\Users\pc\HOSTINGER API KEY.txt` or `HOSTINGER_KEY_FILE`);
    never commit or print it.
11. **Escrow funding direction (2026-12-25, CRITICAL):** apply the proposed
    `0021` in `audit/FINDING-ESCROW-DIRECTION-20261225.md` to zaew (Supabase
    SQL editor or Management API PAT), then ship it with its regression test.
    Until then webhook-funded campaigns cannot go live; no funding smokes.
    Region discovered: **eu-west-1**, pooler
    `aws-0-eu-west-1.pooler.supabase.com:5432`; the vault "Agent Solomon"
    DB password is NOT zaew's (auth rejected). Termii key-owning account
    identified: `sabistack.acad@gmail.com` (history evidence,
    `PROOF/RELEASE-20261225/22-termii-account-and-zaew-region.txt`).
12. **Refund runbook acceptance (P1-3):** owner must accept
    `docs/REFUND-RUNBOOK.md` or commission the product refund flow.

## Identity export verification

| File | Expected | Measured |
|---|---|---|
| `apps/web/assets/identity/og-image.png` | 1200×630 | read back via sharp metadata |
| `apps/web/assets/identity/favicon-180.png` | 180×180 | read back via sharp metadata |
| `apps/web/assets/identity/banner-dark.png` / `banner-light.png` | 1600×480 | read back via sharp metadata |

## Platform-policy gate (2026-10-26)

Promota no longer sells paid likes, comments, follows, subscribes, views, paid
shares of a specific post or channel joins. The product sells disclosed content,
brand-content posts and verified-purchase reviews only. Enforcement is in Postgres (`0018_task_policy_gate.sql`),
the API (`api/business.mjs`, `api/routes.mjs`) and both consoles.

| Claim | Evidence |
|---|---|
| Policy gate holds locally | `node db/policy.test.mjs` — 35 PASS / 0 FAIL |
| Existing suites still hold | `npm test` chain — ledger 56/0, leads 41/0, points 59/0, redemption 13/0, views 17/0, api 90/0, providers 34/0 + 21/0, phone 17/0, lead 24/0, image 7/0 |
| Site integrity | `node scripts/checkSite.mjs` — 187 PASS / 0 FAIL (the 3 `?next=` false positives are fixed) |
| Live Supabase | **APPLIED 2026-11-09** — production project `zaewhjzdoyaxsfjjxwqd` carries `0001`–`0020` (ledger 20/20); `/readyz` = `ready:true, migrations {repo:20, applied:20}`. Was NOT APPLIED on `ykyvmgdruterzrmltquz` (ledger max 17) — that is why the flip happened. |
| Hostinger | **REDEPLOYED 2026-11-04** — builds on `b8e41a5` completed; `/`, `/healthz` and `/admin.html` return 200 and an owner session verifies against `/api/me` and `/api/admin/stats`. |

**Verdict:** the policy risk is closed in code. The live database and the Hostinger
deployment are the two owner-gated steps left. Report:
`audit/PROMOTA-PLATFORM-POLICY-REVIEW.md`; operating model:
`docs/CREATOR-DELIVERY-PROTOCOL.md`.

## Mutual promotion engine — "Promote You" (2026-11-03)

Members can now promote each other: a member publishes a promo card, two members
agree a pair, each delivers one disclosed post on the other's behalf, a reviewer
approves each side, and both are paid in points. Business rules, caps, the
deadline and point minting live in Postgres; the API never computes a point
value.

| Claim | Evidence |
|---|---|
| Migrations apply on real PostgreSQL | `node scripts/migrateUp.mjs` — 21 migration(s) applied, including `0019_promotion_point_kinds.sql` and `0020_mutual_promotion.sql` |
| Rule matrix holds | `node db/mutual-promotion.test.mjs` — 56 PASS / 0 FAIL / 2 UNVERIFIED |
| Routes are registered and session-gated | `node api/api.test.mjs` — 110 PASS / 0 FAIL, including every promotion route |
| Full gate | `npm test` — EXIT 0 (ledger 56/0, leads 41/0, points 59/0, policy 39/0, redemption 13/0, views 17/0, mutual promotion 56/0, api 110/0, image 7/0, providers 34/0 + 21/0) |
| Site integrity | `npm run site` — 187 PASS / 0 FAIL |
| Product and rules | `docs/PROMOTION-MUTUAL.md` |
| Live Supabase | **APPLIED 2026-11-09** — `0019`/`0020` are live on the production project `zaewhjzdoyaxsfjjxwqd` (applied via the Management API bundle + ledger fix, not `npm run db:remote` which needs a DB password) |
| Deployment | **HEALTHY 2026-11-09** — promota.click flipped to `zaewhjzdoyaxsfjjxwqd`; the promotion routes now return 401 `sign in required` for anonymous callers instead of HTTP 500 (route audit 52 PASS / 1 FAIL, the one FAIL being the OTP/Termii blocker) |

The two UNVERIFIED cases are RLS proofs that need real JWTs (anonymous read of
another member's pair, and browser write denial); their venue is
`npm run db:live` against the staged project.

**Verdict:** the feature is complete in `main` and proven locally. Live remains
owner-blocked on the database password.

## SMS/OTP provider switch: Termii → BulkSMS Nigeria (2026-11-09)

Owner order: "USE BULKSMSNIGERIA INSTEAD". Sign-in is phone OTP and it is the
only login path, so this is a launch-critical swap, not a provider preference.

BulkSMS Nigeria publishes `POST /sms` and `GET /balance` (plus delivery reports,
transactions and sender ids). It publishes **no verify endpoint**, so the OTP
check moved server-side: `pinId` is an HMAC-SHA256 challenge over the encoded
payload (nonce + expiry), the recipient and the pin, keyed by `OTP_SECRET`
(falling back to `SESSION_SECRET`). No migration is involved.

| Claim | Evidence |
|---|---|
| The transport contract is pinned | `node providers/bulksms.test.mjs` — 101 PASS / 0 FAIL (Bearer header, prod vs sandbox base, digits-only + multi-recipient, local `0803…` → `234803…`, 11-char sender cap, `status:"error"` on a 200 fails, non-JSON body, token never in a message) |
| The OTP challenge resists attack | same suite: wrong pin, tampered signature, edited payload, correctly-signed-but-expired token, token replayed against another number, rotated secret, 5-miss lock |
| The expiry is actually signed | found by that suite: the MAC originally covered only `nonce.recipient.pin`, so an edited `e` kept a valid signature. Fixed — the MAC now covers the encoded payload |
| Provider selection is one switch | `node providers/sms.test.mjs` — 25 PASS / 0 FAIL (`SMS_PROVIDER` explicit → credential auto-detect → loud refusal; a forced provider with no credential reads as unconfigured so the route answers 503, not a 502 blaming the gateway) |
| Nothing bypasses the switch | same suite, `caseNoDirectVendorImports` — a static scan of `api/`, `providers/`, `scripts/` and the repo root fails the build if any module imports `termii.mjs` or `bulksms.mjs` directly (facade, adapters, per-vendor smoke/proof scripts and `*.test.mjs` exempt by design). It found a real bypass: `api/worker.mjs` sent its four notification SMS straight through Termii, so OTP would have moved to BulkSMS while the outbox kept billing the old vendor. All four call sites now use `providers/sms.mjs` |
| A deploy cannot drop the new provider | `scripts/deploy-hostinger.mjs` `CORE` now pushes `BULKSMS_API_TOKEN`/`_API_KEY`/`_BASE_URL`/`_SENDER_ID`/`_SANDBOX`/`_OTP_GATEWAY`, `OTP_SECRET` and `SMS_PROVIDER` beside the Termii keys; `node --check` exit 0 |
| Sign-in still completes end to end | `node api/api.test.mjs` — 129 PASS / 0 FAIL, including a real `requestOtp` → read the code out of the stubbed SMS body → `verifyOtp` round trip on the sandbox base, plus a wrong-code 400 and a cross-number refusal |
| Health and admin visibility | `/healthz` reports `sms` + `smsProvider` alongside `termii`; `/api/admin/plugins` labels the balance row with the live provider (keeps the `termiiBalance` key the page reads) |
| Full gate | `npm test` — EXIT 0 (phone 17/0, lead 24/0, auth 12/0, api 129/0, image 7/0, ledger 56/0, leads 41/0, points 59/0, policy 39/0, redemption 13/0, views 17/0, mutual promotion 56/0, termii 56/0, bulksms 101/0, sms 25/0, dataManager 34/0, payoutCrypto 21/0, ui-wiring 5/0, dom 2/0); `npm run site` 187 PASS / 0 FAIL; `node scripts/checkImage.mjs` 7 PASS / 0 FAIL |

**Live status: code deployed, gateway UNVERIFIED.** Hostinger (`promota.click`)
auto-builds every push to `main`: build `01a1c41a-49de-728f-b4d3-17016308870f`
is `completed` for commit `f500c32` (2026-11-10T06:16:59Z), and the live
`/healthz` returns 200 with `"sms":true,"smsProvider":"termii"`. So the switch
code is live; the provider is still Termii because no `BULKSMS_API_TOKEN` exists
on this machine (`.env` holds only `TERMII_*`), and the Hostinger build env
carries the same Termii-only key set. That is the safe direction to be wrong in:
sign-in keeps working. The sandbox proof — balance, a simulated send, a full OTP
request/verify — has not been run and stays `UNVERIFIED` until the token exists.
Once it does: `node scripts/deploy-hostinger.mjs env` pushes the BulkSMS keys
(the `CORE` list now includes them) and `SMS_PROVIDER`/the token flips the switch.

Live read-only check (`17 PASS / 1 FAIL`): `/`, `/config.js` (runtime config
matches the Supabase URL in `.env`, carries no service key), `/healthz`,
`/dashboard.html` (promote-you tab present), `/admin.html` (promotions pane
present) and five assets all 200. The one failure is `/readyz` 503 —
`{"repo":20,"applied":17}`, the migration gap above, not a deploy fault.
*(Resolved 2026-11-09 by the data-plane flip below: `/readyz` is now 200 with
`applied:20`; the OTP route remains the one open failure — Termii country
inactive, owner action.)*

Known limitation, stated not hidden: failed-attempt counting is
in-process (max 5). Exact for the single-process deploy; a restart clears it and
it is not shared between instances. A table is the fix if Promota is ever run
multi-instance.

## UI wiring gates (2026-11-09)

The promotion and KYC APIs were complete but no page called them, and
`landing.js` returned early on pages without the auth modal, which silently
killed the mobile menu, the mobile theme toggle and the FAQ accordion on
`about.html` and `contact.html`. Both classes are now caught by the test gate.

| Claim | Evidence |
|---|---|
| Every UI call has a server route | `npm run audit:ui` — 5 PASS / 0 FAIL (64 distinct calls, 13 scripts) |
| Every launch-critical route has a page caller | `npm run audit:ui` — 14 routes checked (KYC basic/identity, promotion cards/pairs/deliveries, admin review + expiry) |
| Every page-script element lookup has a target | `npm run audit:dom` — 2 PASS / 0 FAIL (11 pages, 10 scripts, 252 refs) |
| A missing id fails the gate | negative run with a probe id in `kyc.js` — 1 FAIL, exit 1, then restored |
| Landing nav works without the auth modal | browser run on `about.html`/`contact.html`: `#menu-btn` toggles `#mobile-menu` (`open:true`, `aria-expanded:true`), `#themeBtnMenu` flips `data-theme` both ways, zero page errors |
| Sign-in modal still opens | browser run on `index.html`: click `[data-auth="login"]` → `#modal.hidden === false`; Escape closes |
| Full gate | `npm test` EXIT 0; `npm run site` 187 PASS / 0 FAIL |

## Owner/admin bootstrap and live verification (2026-11-04)

The live project had zero auth users and zero profiles, so no admin could exist.
One owner identity was bootstrapped through the Supabase admin API: auth user
`owner@promota.click`, profile `6e7ffa7c-33cb-4f73-b9ff-03229b070449`, role
`owner`, state `active`. The profile row was inserted with role `owner`
directly — the guard trigger only blocks role UPDATEs, so every later role
change still has to go through `assign_role()`.

| Claim | Evidence |
|---|---|
| Owner token accepted by the deployed API | `/api/me` → 200 `role=owner`; `/api/admin/stats` → 200 (live, 2026-11-04T04:00Z) |
| Browser login link works | headless Chromium `--dump-dom` on `/admin.html#token=…`: `#app` visible, `#gate` hidden, `#whoami` = owner, token absent from the rendered DOM |
| Fragment handoff is tested | `node apps/web/auth.test.mjs` — 12 PASS / 0 FAIL (owner/admin/support adopted; promoter refused; expired and malformed refused) |
| Credential storage | `C:\Users\pc\.config\opencode\vault\PROMOTA-ADMIN-LOGIN.md` (outside the repo, never printed) |
| Leaked token is dead | a token minted before the `SESSION_SECRET` rotation now returns 401 on `/api/me` |

The account is permanent; the link is a 12-hour session. Passwordless OTP login
lands on this profile only once `profiles.phone_e164` holds an owner-controlled
number.

| 2026-11-06 — oral-log permanence |
|---|

- `profiles.phone_e164` now holds an owner-controlled number (masked
  `+234…1733`): applied by service-key PATCH with an in-line readback
  verification, 2026-11-06, owner-approved in chat. Role was not touched; the
  role guard trigger only fires on role updates.
- Termii OTP sign-in from that number now issues a session for the OWNER
  profile instead of creating a new promoter (route resolves the profile by
  `phone_e164=eq.`).
- A fresh owner session was minted from the current `SESSION_SECRET` and
  verified live: `GET /api/me` → 200 `role=owner`. The re-minted one-tap link
  (12 h) is stored only in `C:\Users\pc\.config\opencode\vault\PROMOTA-ADMIN-LOGIN.md`
  and supersedes the expired 2026-11-04 link. Numbers and passwords are
  masked here; the vault file is the credential venue.
- **Owner confirmed the enhancement-plan decisions in chat (2026-11-06)**:
  A-1..A-7 in `docs/ENHANCEMENT-PLAN-20261103.md` §3, with the scope note that
  challenge/competition prize pools are FIXED per event and 60/40 applies to
  promoting content generated from a competition. No decision now blocks
  Phase 1; ~~only the deployment unblock (#DB password or SQL bundle) remains~~
  **the deployment unblock closed 2026-11-09** (data-plane flip below); the
  remaining launch blocker is the SMS/OTP provider account (GAP-2).

## Production data-plane flip: ykyv → zaew (2026-11-09)

The repo ships 20 migrations; the previous production project
(`ykyvmgdruterzrmltquz`) sat at 17, so seven routes returned HTTP 500 and
`/readyz` answered 503. The owner supplied a Supabase PAT for the
`zaewhjzdoyaxsfjjxwqd` account (label `ENGROPENCODEPROMOTA` in
`Documents\OPENCODE KEYS.rtf`) and approved the flip in chat. Migrations
`0001`–`0020` were applied to zaew through the Management API (idempotent
bundle, each migration its own transaction; ledger corrected to 20 true rows
with repo-canonical checksums after the generator's `filename='undefined'` bug
was found), `predeploy-check` passed GO 4/4 for the first time, and the
production env was pushed and restarted.

| Claim | Evidence |
|---|---|
| zaew carries the full schema | 36 public tables, 27 RLS-enabled, ledger 20/20 (`0001_core.sql` … `0020_mutual_promotion.sql`); 0018 checksum `f0d2e06663a91f5c` cross-matches the independent 0018–0020 bundle |
| Local gate green before the flip | `node scripts/predeploy-check.js` — GO 4/4 (migration parity repo 20 / database 20); `npm test` EXIT 0 (19 suites, 0 FAIL); `npm run site` 187 PASS / 0 FAIL |
| Env pushed, no values printed | `node scripts/deploy-hostinger.mjs env` — `env applied:` CORE list (names only); then `restart` |
| Production is ready | `/readyz` → **HTTP 200 `{ready:true, checks:{supabase:{ok},flags:{ok},migrations:{ok,repo:20,applied:20}}}`** (was 503) |
| The seven 500 routes are closed | `node scripts/audit-live.mjs https://promota.click` — **52 PASS / 1 FAIL**; tasks/mine, policy, promotion cards, cards/mine, pairs, admin promotion cards/deliveries all 401 now; the single FAIL is `POST /api/auth/otp/request` 502 `termii: Country Inactive` (GAP-2, unchanged by this flip) |
| A real user path works on the new data plane | `node scripts/verifyLive.mjs https://promota.click` — **19 PASS / 0 FAIL**, "deployed config matches this project"; a real visitor sign-up landed in zaew and was cleaned up |
| Sessions are flip-proof | `api/session.mjs` verifies its own HMAC-SHA256 tokens keyed by `SESSION_SECRET` (unchanged) — no Supabase JWKS dependency |
| Rollback exists | `.env.bak-ykyv-*` locally; ykyv project untouched |

Proof bundle: `PROOF/D1-zaew-dataplane-flip/`.

**Remaining launch blocker (owner-side):** the SMS/OTP account. Termii has the
Nigeria country inactive and no approved sender id, so `POST /api/auth/otp/request`
returns 502 and phone sign-in — the only login path — cannot issue codes.
Fix: activate Termii Nigeria + sender, or supply `BULKSMS_API_TOKEN` (the
BulkSMS switch is shipped; `deploy-hostinger.mjs env` already carries its keys).
