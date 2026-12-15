# Promota — Go-Live Readiness Review

**Date:** 2026-12-15
**Target:** https://promota.click (live production)
**Repo:** `C:\ErpForgeAfrica\Active-Projects\Promota` @ `e322b27` (== `origin/main`, worktree clean)
**Method:** proof-orchestra `ui-proof-audit` — live route audit, real-browser proof (Playwright MCP), fresh-session
re-verification, two independent auditor lanes (`auditor-solo` functional/sign-in, `auditor-nova` HCI/mobile),
source inspection, local gate re-run.
**Labels:** OBSERVED (browser/HTTP), TESTED (command + output), INFERRED (source reasoning), UNKNOWN.

---

## Verdict

# NO-GO

The site is deployed, the database is ready (20/20 migrations), and the static pages load. But the
**only login path does not work**, the **SMS provider cannot deliver to Nigeria**, and **search
engines are blocked by the host**. A public launch today would send every visitor to a dead
"Sign in / Create free account" button, with no way to create or recover an account.

The local gate is green (`714 PASS / 0 FAIL / 7 UNVERIFIED`, exit 0). That is the core lesson of this
review: **the test suite does not exercise the sign-in form in a browser**, so production login is
broken while `npm test` passes.

## Remediation status (2026-12-15)

The defects below were reworked after this review and the fix was auto-built by Hostinger from
push `2b49ed0` on `main`. A real OTP **delivery** round trip is still impossible while P0-2 is
blocked; the client-side sign-in bug is fixed and verified in a live browser. Raw captures are in
`PROOF/GOLIVE-REMEDIATION-20261215/` (`pre-deploy/`, `post-deploy/`, `manifest.sha256`).

| Finding | Status | Evidence / remaining gate |
|---|---|---|
| P0-1 sign-in silent no-op | **FIXED & LIVE-VERIFIED** | Live Edge run: modal opens, OTP starts disabled/hidden, phone step submits `POST /api/auth/otp/request` (HTTP 502 from Termii), 8-Tab focus trap holds, Escape closes and restores focus. `live-ui-test.json`. |
| P0-2 Nigeria SMS | **BLOCKED (owner/provider)** | Live re-confirmed: `POST /api/auth/otp/request` → `termii sms/otp/send: Country Inactive` (502); no BulkSMS token configured. |
| P0-3 search crawlers | **PARTIAL — files live, crawler 403 remains (host)** | `/robots.txt` (text/plain) and `/sitemap.xml` (application/xml) are live 200. Googlebot, Googlebot-smartphone and Bingbot still receive 403 from `hcdn`; Chrome/Facebook/Twitter get 200. Owner/host must allow verified search crawlers. |
| P1-1 CI gate | **PARTIAL (owner billing)** | Workflow now defaults to `https://promota.click`, reads env instead of requiring `.env`, adds the fail-closed deploy gate and `workflow_dispatch`. Run `49577715050` again has zero steps; check-run annotation: "The job was not started because your account is locked due to a billing issue." |
| P1-2 deploy gate fails open | **FIXED (local NO-GO proven; CI step added)** | `predeploy-check.js` treats unreachable DB or unreadable ledger as FAIL, not WARN/GO. Local run with no credentials is NO-GO (`pre-deploy/predeploy-local-nocreds.log`); the CI step runs once billing is restored and repo secrets exist. |
| P1-3 campaign refund/cancel | **OPEN (owner decision)** | No product path; needs either implementation or a written manual runbook accepted by the owner. |
| P1-4 live money paths | **BLOCKED (owner)** | No real funding/payout/bundle transaction was run. |
| P1-5 legal page layout | **FIXED & LIVE-VERIFIED** | Live `/terms.html`: `.legal-page h1` 48px at desktop, container max-width 780px, 0 inline `style` attributes; no mojibake. |
| P2-1 mojibake | **FIXED & LIVE-VERIFIED** | `npm run site` scans 24 web files UTF-8 clean; live browser found no mojibake on `/`, about, blog, contact, terms, privacy and refund. |
| P2-2 signed-out sign-out | **FIXED & LIVE-VERIFIED** | Live signed-out dashboard, admin and business pages: `#signout` has `hidden=true` and `display:none`. |
| P2-3 hidden controls | **FIXED & LIVE-VERIFIED** | Global `[hidden]` rule deployed; hidden OTP step and `#auth-back` measure `display:none`; hidden attrs present. |
| P2-4 docs drift | **FIXED** | README/STATUS/DEPLOYED_STATE/ADMIN-GUIDE reconciled to the Hostinger + provider reality. |
| P2-5 security/crawler hygiene | **PARTIAL** | Live HSTS `max-age=31536000; includeSubDomains`; `.xml` MIME and `robots.txt`/`sitemap.xml` correct. Search-bot 403 remains a Hostinger setting. |
| P2-7 mobile Escape | **FIXED & LIVE-VERIFIED** | Live 390×844 run: menu open (`aria-expanded=true`), Escape closes (`display:none`, `aria-expanded=false`). |
| P2-8 modal accessibility | **FIXED & LIVE-VERIFIED** | Live DOM: `role="dialog"`, `aria-modal="true"`, `aria-labelledby="modal-title"`, initial focus on `#auth-phone`, Tab trapped inside, Escape closes and focus returns to the trigger. |
| P2-9 advisory polish | **PARTIAL** | Invalid `.btn`/`.theme-btn`/`.q`/`.tab` font shorthand fixed; tap-target and legal-nav advisories remain. |

Local gate after remediation: `npm test` EXIT 0; `npm run site` **227 PASS / 0 FAIL**;
`checkImage` 7/0; `audit:ui` 5/0; `audit:dom` 2/0.

### Post-deploy live verification (2026-12-15, commit `2b49ed0`)

- `node scripts/verifyLive.mjs https://promota.click` → **PASS 19 / FAIL 0**, `DEPLOY VERIFY: ALL HOLD`;
  the write-probe E2E prints `SKIP` because no admin key is available locally.
- Live `/healthz` → `ok:true`, providers configured, `smsProvider:"termii"`; live `/readyz` →
  `ready:true`, migrations `{repo:20, applied:20}`.
- Live `/`, `/styles.css`, `/landing.js`, `/robots.txt`, `/sitemap.xml`, legal pages and console
  pages match HEAD after CRLF normalization (10/10 assets). HSTS is present on `/`.
- Real Edge browser run (Playwright, headless; Hostinger first served its JS browser challenge, which
  resolved to the site): sign-in submits the owner number `09067992418` and receives HTTP 502 with the
  Termii `Country Inactive` message; no sign-in is possible until P0-2 is fixed.
- Same crawler results as the review: Googlebot/Googlebot-smartphone/Bingbot 403, Chrome/Facebook/
  Twitter 200. `hostinger` headless-browser challenge also confirms the edge bot-protection layer is
  active.
- Evidence: `PROOF/GOLIVE-REMEDIATION-20261215/post-deploy/probe-report.json`,
  `live-ui-test.json`, `verify-live-post-deploy.log`, `gh-check-run-annotations.json`, screenshots
  `live-01`…`live-05`.

---

## P0 — launch blockers

### P0-1. Sign-in is a silent no-op in every browser (client-side)

**OBSERVED, independently reproduced in a fresh browser session, by `auditor-solo`, and by `auditor-nova`.**

- Open `https://promota.click/`, click **Login** → `#modal` opens (`hidden=false`, `display:flex`).
- Enter a valid phone (`08031112222` / `+2348000000000`) and click **Send code** (`#auth-submit`).
- **Observed:** the modal stays on the phone step; `#auth-status` stays empty; `#auth-otp-step` stays
  `hidden`; **zero `/api/*` requests are issued**.
- **Console (only error):** `An invalid form control with name='otp' is not focusable.`
- **Cause (OBSERVED in DOM + `apps/web/index.html`):** `#auth-phone` and `#auth-otp` share
  `<form id="auth-form">`; `#auth-otp` is `required` but its container `#auth-otp-step` is `hidden`
  at the phone step. Native constraint validation refuses to submit a form whose only invalid
  control is not focusable, so the `submit` listener in `landing.js` (which calls `requestOtp`)
  never runs.
- **Impact:** no visitor — new or returning — can request a code. The **Signup** CTA opens the same
  form and is equally blocked (title "Sign up", same hidden required `#auth-otp`), so account
  creation is dead too. The owner cannot log in through the UI either; the only other handoff is the
  `#token=` fragment, and the last recorded 12-hour owner link (2026-11-06) has expired.
- **Secondary visual bug:** `#auth-back` ("Change number") has `hidden=true` but is rendered
  (318×39) because `.btn { display:inline-block }` overrides the UA `[hidden]` rule. The phone step
  shows a no-op "Change number" button.

**Evidence:** `01-landing-desktop.png`, `02-login-modal.png`, `03-otp-failure.png`,
`07-fresh-session-login.png`; `auditor-solo` report at
`C:\Users\user\audit-evidence\auditor-solo-otp-20261215\report.md`.

**Fix applied (commit `2b49ed0`):** `landing.js` toggles the OTP step and
`disabled` state, the form uses `novalidate`, and a global
`[hidden] { display:none !important; }` rule hides inactive controls. The
modal now has dialog semantics, a Tab focus trap, Escape close and focus
restore. Live-verified in `PROOF/GOLIVE-REMEDIATION-20261215/post-deploy/live-ui-test.json`.

### P0-2. SMS provider cannot deliver to Nigeria (provider-side)

**OBSERVED, TESTED.**

```
POST https://promota.click/api/auth/otp/request
{"phone":"+2348000000000"}
→ HTTP 502
{"error":"could not send the code: termii sms/otp/send: Country Inactive. Contact Administrator to activate country"}
```

- `/healthz` reports `"sms":true,"smsProvider":"termii"`. The BulkSMS Nigeria switch is shipped in
  code, but no `BULKSMS_API_TOKEN` is configured, so the provider is still Termii.
- Even after P0-1 is fixed, no code can be sent. **Both P0-1 and P0-2 must close before sign-in works.**
- Owner actions: activate Termii Nigeria + an approved sender id, **or** supply a BulkSMS Nigeria
  token and set `SMS_PROVIDER=bulksms`; then prove a real request → code → verify round trip on a
  test handset.

**Evidence:** `audit-live.log` (the single FAIL in 52 PASS / 1 FAIL), `healthz.json`.

### P0-3. Googlebot and Bingbot are served HTTP 403 by the host

**OBSERVED.**

| User-Agent | Status |
|---|---|
| Chrome | 200 |
| Headless Chrome | 200 |
| Googlebot/2.1 | **403** |
| bingbot/2.0 | **403** |
| facebookexternalhit | 200 |
| Twitterbot | 200 |

The 403 is Hostinger's `hcdn` edge ("Access to this resource on the server is denied!"), not the app.
`robots.txt` and `sitemap.xml` are both 404. A launch cannot acquire organic traffic while the two
major search crawlers are blocked. Fix in Hostinger bot protection (allow verified search bots) and
publish `robots.txt` + `sitemap.xml`; re-test with the same UA probes.

**Evidence:** `googlebot-403.html`; header probes in this session.

---

## P1 — must close before the launch push

### P1-1. CI is not a functioning gate

**TESTED.** The last **6/6** pushes to `main` failed the `Test & Verify` workflow in ~3–4 seconds.
The `test` job has **zero steps** and `runner_id: 0` — no runner ever picked it up. The cause is now
**VERIFIED**: the check-run annotation reads **"The job was not started because your account is
locked due to a billing issue."** This is a GitHub billing/plan action, not a test failure. The
workflow itself has also been repaired:

- `verify-live` defaulted to a retired third-party hosting URL that returns **404
  "Application not found"** (dead fallback); the default is now `https://promota.click`.
- `scripts/verifyLive.mjs` **unconditionally reads `.env`** (`readFileSync(join(process.cwd(), '.env'))`),
  but CI passes env vars and never creates a `.env`; it also needs `SUPABASE_SECRET_KEY`, which the
  workflow does not provide.
- `scripts/predeploy-check.js` was not in the workflow at all; it is now a fail-closed step in the
  `test` job (repository secrets required).

**Evidence:** `ci-live-url.txt`; `gh api .../actions/runs/46763886671/jobs`.

### P1-2. The deploy gate fails open when the database is unreachable

**TESTED (empirically).** With all required env names present but a deliberately unreachable
`SUPABASE_URL`, `node scripts/predeploy-check.js` prints:

```
PASS 3   WARN 1   FAIL 0
PREDEPLOY CHECK: GO
EXIT=0
```

A transient network error converts the migration-parity gate (the one that caught the live 17/20 gap)
into a WARN and still prints GO. This is the open TC-F10 finding. Make a parity skip a **FAIL**, never
a warning, when `SUPABASE_SECRET_KEY` is present; only skip with a loud NO-GO when it is absent.

**Evidence:** `predeploy-fail-open.log`.

### P1-3. No refund/cancel path for a funded campaign

**TESTED (source).** `refunded` / `cancelled` exist as states (`0008_points_levels.sql:40`,
`0016_money_flows.sql:56`, `admin.mjs:34`), and `business.js:90` can display them, but no SQL
function, API route or console affordance sets them. A business that funds the wrong amount has
money stuck in escrow with only manual SQL as the remedy. This is the open TC-F2 finding: either
ship a refund/cancel flow or have the owner accept a written manual runbook before launch.

### P1-4. Live money paths are armed but not end-to-end proven

**OBSERVED.** `/healthz` reports `flutterwave:true` and `data.ready:true` with **both** `twenty5`
and `vtung` ready. Real campaign funding, cash payouts and data-bundle purchases can therefore be
attempted in production. No controlled live smoke test has been run (owner-gated): no real NGN
charge, no real bundle purchase, no real payout. Before launch, run one small, owner-approved
end-to-end transaction per path and reconcile it in the ledger/outbox.

### P1-5. Legal pages render with no layout CSS

**OBSERVED (`auditor-nova`, independently spot-checked).** `/terms.html`, `/privacy.html` and
`/refund.html` use `<main class="legal-page"><div class="container">`, but **zero CSS rules** match
`.legal-page` or `.container` anywhere in `apps/web/*.css`. On a 390×844 viewport `main` padding is
`0px`, the `<h1>` starts at `x=0`, and the text runs flush to the viewport edge. Each legal page also
carries one inline `style=` on the skip link, which the strict CSP (`style-src 'self'`) refuses
(one console error per page). Legal pages are a trust/compliance surface; fix the classes/padding
and the inline style before launch.

**Evidence:** `08-terms-mobile.png`; `auditor-nova` `legal-style-probe.json`, `terms-metrics.json`.

---

## P2 — launch polish and correctness

1. **Mojibake on 7 marketing pages, 78 occurrences (source scan).** The source files are
   double-encoded, so the live page shows `â€”`, `Â·`, `â‚¦` instead of `—`, `·`, `₦`. Visible in the
   hero, the page title, `og:title` (broken social previews) and the cash coin graphic (the naira
   sign). Files: `blog.html` 42, `index.html` 18, `terms.html` 5, `privacy.html` 4, `about.html` 3,
   `refund.html` 3, `contact.html` 3. `auditor-nova`'s browser text scan additionally found
   `CASH â‚¦`, `â‚¦25,000/campaign`, `Â© 2026 Promota.` and `minimum â‚¦1,000 balance` in body copy.
   Re-encode to UTF-8 and add an encoding assertion to `scripts/checkSite.mjs`.
2. **Signed-out pages show a "Sign out" control** on `/dashboard.html` (and the admin header),
   even when there is no session. Hide it behind the same auth state as the app pane.
3. **`#auth-back` is visible when it should be hidden** (see P0-1). Add the global `[hidden]` rule.
   It is rendered at both widths (318×39 desktop, 234×39 mobile) and tabbable on both the Sign in
   and Sign up phone steps.
4. **Docs drift:** README says the data providers are "blocked on credentials" while `/healthz` says
   both are ready; `DEPLOYED_STATE.md` still presented a dead retired hosting URL and the stale
   dashboard matrix; `STATUS.md` says pre-launch `noindex`, but `index.html` has no robots meta
   (legal pages do). Reconcile before launch.
5. **Missing hygiene:** no `Strict-Transport-Security`, no `robots.txt`, no `sitemap.xml`. Legal
   pages are `noindex,nofollow` while marketing pages are indexable — decide the launch posture.
6. **No load/soak test** and minimal observability (console logs; no alerts). For a money product,
   add at least error-rate and outbox-depth alerts before scale.
7. **Mobile menu ignores Escape on `/` and `/about.html`** — after opening `#mobile-menu` and
   pressing Escape it stays `open` with `aria-expanded=true` (the terms page closes correctly).
   `auditor-nova` C6; independently reproduced.
8. **The sign-in modal is not a dialog for assistive tech** — no `role="dialog"`, `aria-modal` or
   `aria-labelledby`; no focus trap; the background is not inert; Close/Escape drop focus to `<body>`
   and leave the mobile menu open behind the overlay. `auditor-nova` C7.
9. **Advisory:** 60 tap targets under 44px (43 under 24px); `.btn` typography falls back to 13.33px
   through an invalid font shorthand; the legal-page menu lists only Home/Privacy/Refund.
   `auditor-nova` C9/C10.

---

## What passed (evidence)

| Check | Result |
|---|---|
| Live deploy is current | Live `/index.html` SHA-256 **identical** to repo `HEAD` after newline normalisation (`29c5235c…`) |
| Readiness | `GET /readyz` → **200** `{ready:true, migrations:{repo:20, applied:20}}` |
| Health | `GET /healthz` → **200** config/auth/supabase/flutterwave/sessions/data true; `smsProvider:"termii"` |
| Live route audit | `node scripts/audit-live.mjs https://promota.click` → **52 PASS / 1 FAIL** (the OTP 502) |
| Anonymous API surface | every protected route → **401 `sign in required`**; no anonymous data leak observed |
| Console gates | dashboard/admin/business show sign-in gates with `#app` hidden; approval queue demands a reviewer token |
| Security headers | CSP `script-src 'self'`, `frame-ancestors 'none'`, `nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer` |
| Client config | `/config.js` carries the publishable anon key only; no `service_role` marker |
| Local gate | `npm test` **EXIT 0 — 714 PASS / 0 FAIL / 7 UNVERIFIED** (live-JWT venues) |
| Site gate | `npm run site` → **187 PASS / 0 FAIL** |
| UI/DOM wiring | `audit:ui` 5/0; `audit:dom` 2/0 |
| Mobile | 390×844: no horizontal overflow (`scrollWidth 375`), menu opens (`aria-expanded=true`), h1 32px; `auditor-nova` C1 PASS across 6 public routes (390/390, 0 overflowing elements) |
| Accessibility baseline | `auditor-nova` C8 PASS — 0 contrast fails across 587 samples (lowest 5.67:1), 0 unnamed controls, 0 unlabelled inputs, 1 h1/page, landmarks present, no page errors |
| Legal/blog | Terms/Privacy/Refund return 200 with real text (layout defect at P1-5); `/api/blog` 200; 12 posts; og-image + favicon 200 |
| Test-data discipline | no production rows created or modified by this review; dummy `.env` removed; worktree clean |

---

## Ordered close-out

**Before any public launch push**

1. Fix the sign-in form (P0-1) + add the browser test; deploy.
2. Activate an SMS provider that can reach Nigeria (P0-2) and prove a real OTP round trip.
3. Re-run `node scripts/audit-live.mjs https://promota.click` until **53/0**, then re-run the
   browser sign-in proof in a fresh session (phone → code → dashboard).
4. Allow Googlebot/Bingbot at the Hostinger edge, add `robots.txt` + `sitemap.xml`, re-probe with
   the UA table (P0-3).
5. Make CI actually run and go green (P1-1); make the deploy gate fail closed (P1-2).
6. Decide the refund posture (P1-3) and run the controlled live money smokes (P1-4), owner-approved.
7. Fix the mojibake, legal-page layout CSS (P1-5) and hidden-control CSS, then re-run `npm run site`
   and a visual pass (P2-1/2/3).
8. Fix the mobile-menu Escape and modal dialog semantics/focus trap (P2-7/8); reconcile the docs and
   add HSTS/alerts (P2-4/5/6/9).

**Launch read is only valid after the three P0s are independently re-verified with fresh browser
evidence, not with a green local suite.**

---

## Review limitations (stated, not hidden)

- This machine has **no `.env`**, so `predeploy-check`, `db/live.proof.mjs` and
  `scripts/verifyLive.mjs` could not be run in their intended form. `predeploy-check` was run with
  dummy names to prove the fail-open behavior; the dummy file was deleted. The live-JWT RLS proofs
  (7 UNVERIFIED in the local suites) were **not** re-run here; they remain at their last recorded
  venue.
- Signed-in product flows (tasks, proof submission, redemption, payout, campaign funding, admin
  review) are **BLOCKED** by P0-1/P0-2 and were not exercised end-to-end in production.
- The exact reason GitHub Actions assigns no runner is now **VERIFIED**: the account is
  billing-locked. The workflow's own defects were repaired in the remediation.
- The Googlebot/Bingbot 403 is reproduced from this network with UA spoofing; it is consistent with
  a host bot-protection rule but the Hostinger setting itself was not inspected.
- `auditor-nova` ran on an isolated `playwright-core` + system Chrome lane (the dedicated MCP lane
  was not exposed); a full-page colour artifact was discarded and not used, a legacy PII screenshot
  was deleted, and only placeholder test numbers were retained. Its 74-file manifest is copied
  under `auditor-nova/`.

---

## Sign-off

| Role | Verdict | Evidence |
|---|---|---|
| Orchestrator (this review) | **NO-GO** | this file |
| `auditor-solo` (independent, read-only) | **FAIL** — visitor cannot request an OTP; provider 502 | `auditor-solo/report.md` |
| `auditor-nova` (independent, HCI, read-only) | **FAIL** — 6 defects (sign-in feedback, hidden Change number, mojibake, legal layout, menu Escape, modal focus), 2 PASS, 1 BLOCKED | `auditor-nova/report.md` |
| Chief auditor / six-signature certification | **not convened** — certification is not possible while P0 blockers stand | — |

**Bottom line:** Promota is deployed but not launchable. The blockers are small in code terms
(a validation bug, a provider account, a host setting, a CI job) but absolute in user terms:
nobody can sign in, and nobody can find the site.
