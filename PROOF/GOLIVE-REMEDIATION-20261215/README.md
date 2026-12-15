# PROOF / Go-live remediation — 2026-12-15

Remediation of the NO-GO review in `audit/GOLIVE-READINESS-20261215.md`.
Remediation commit: `2b49ed090a49df8f8b0d77bddba889488c231760` (`main`, auto-built
by Hostinger). No secrets are stored here; the API write-probe E2E in
`verifyLive.mjs` was not run because no admin key is available locally.

## Pre-deploy (`pre-deploy/`)

Before the remediation was live (live was still serving `e322b27`):

- `verify-live-pre-deploy.log` — `verifyLive.mjs` → PASS 14 / FAIL 5
  (missing HSTS, `/robots.txt` 404, `/sitemap.xml` 404 and the two contract
  checks derived from them); E2E `SKIP`.
- `headers-index.txt` — live `/` response headers before deploy (no HSTS).
- `predeploy-local-nocreds.log` — `scripts/predeploy-check.js` with no local
  credentials → `PREDEPLOY CHECK: NO-GO` (3 FAIL: required env names, SMS
  credential, migration parity; CSP snapshot PASS). Fail-closed behaviour.

## Post-deploy (`post-deploy/`)

Live target `https://promota.click` after Hostinger built `2b49ed0`:

- `verify-live-post-deploy.log` — `verifyLive.mjs` → **PASS 19 / FAIL 0**,
  `DEPLOY VERIFY: ALL HOLD`; E2E `SKIP` (no admin key).
- `probe-report.json` — HTTP probe report:
  - `/` 200 with `strict-transport-security: max-age=31536000; includeSubDomains`;
  - `/robots.txt` 200 `text/plain; charset=utf-8`, `/sitemap.xml` 200
    `application/xml; charset=utf-8`;
  - all 10 probed assets (`/index.html`, `/styles.css`, `/landing.js`,
    `/robots.txt`, `/sitemap.xml`, legal and console pages) match local HEAD
    after CRLF normalization;
  - deployed DOM/CSS/JS markers: `novalidate`, hidden OTP step, disabled OTP
    input, hidden `#auth-back`, `role="dialog"`/`aria-modal`, global `[hidden]`
    rule, legal CSS, no inline `style=`, focus-trap/Escape/OTP-request code.
  - user agents: Chrome 200, Facebook 200, Twitter 200; Googlebot,
    Googlebot-smartphone and Bingbot **403** from `hcdn` (host bot protection).
- `live-ui-test.json` + `live-01`…`live-05` screenshots — real headless Edge
  (Playwright) run. Hostinger served its JS browser challenge on the first
  request (`challengeSeen: true`), which resolved to the real site; the
  403/404 console entries come from that challenge, the 502 is the OTP request.
  - modal opens with `role="dialog"`, `aria-modal="true"`, focus on
    `#auth-phone`; OTP step hidden/disabled, `#auth-back` hidden;
  - 8 Tab presses stay inside the dialog; Escape closes it and restores focus
    to the trigger;
  - entering the owner number `09067992418` and clicking **Send code** issues
    `POST /api/auth/otp/request` → **HTTP 502**
    `termii sms/otp/send: Country Inactive` (P0-2 still blocks delivery);
  - 390×844 mobile menu opens and closes on Escape (`aria-expanded=false`);
  - signed-out `/dashboard.html`, `/admin.html`, `/business.html` have
    `#signout` hidden with `display:none`;
  - `/terms.html`: `.legal-page h1` 48px, container max-width 780px, 0 inline
    style attributes; no mojibake on 7 public pages.
- `healthz.txt` / `readyz.txt` (+ headers) — live health/readiness
  (`ok:true`, `ready:true`, migrations `{repo:20, applied:20}`).
- `gh-run-49577715050.json`, `gh-run-view.json`, `gh-check-run-annotations.json`
  — GitHub Actions run for `2b49ed0`: `test` job 0 steps; annotation says
  "The job was not started because your account is locked due to a billing
  issue." CI remains blocked on GitHub billing.

## Limits

- No admin key was available, so the live admin-confirm E2E sign-up/deletion
  probe was skipped and wrote nothing.
- No Hostinger API token was available locally; the deploy was observed via
  the push-triggered auto-build and live asset/behaviour changes.
- Live money paths, refund/cancel flow and real OTP round trip remain blocked
  as recorded in the audit.
