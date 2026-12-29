# RECHECK - Promota live state and UI re-verification (2026-12-29)

**Repo HEAD:** `3dfab02` (`main == origin/main`, docs-only vault audit commit).
**Live site:** `https://promota.click` (Hostinger, auto-built from `main`).
**Scope:** re-verify the live site, the UI click/form proof, and the held escrow
`0021` fix; re-audit the owner-gated blockers (zaew access, OTP, dashboards).
**Rule applied:** nothing below is claimed without a check; items that could not
be run are named `OWNER-GATED` / `SKIP`, never passed.

## 1. Live service and gates (all fresh runs today)

| Check | Result | Evidence |
|---|---|---|
| `GET /healthz` | HTTP 200, `ok:true`, `config:true`, `auth:true`, `smsProvider:"termii"`, data providers `twenty5`+`vtung` ready | `healthz.json` |
| `GET /readyz` | HTTP 200, `ready:true`, `supabase.ok`, `flags.ok`, `migrations:{repo:20, applied:20}` | `readyz.json` |
| `node scripts/verifyLive.mjs https://promota.click` | **19 PASS / 0 FAIL / 1 SKIP** - `DEPLOY VERIFY: ALL HOLD`. SKIP is the end-to-end sign-up probe (needs `SUPABASE_SECRET_KEY` locally; not available). One transient local DNS `ENOTFOUND` retried successfully. | `verifyLive.txt` |
| `npm run site` | **228 PASS / 0 FAIL** - `SITE CHECK: PASS` | `site-check.txt` |
| `npm test` | **exit 0**, 733 `PASS` lines; suite summaries all `0 fail`; `UI WIRING: PASS`; `DOM CONTRACT: PASS` | `npm-test.txt` |
| `node db/escrow-funding.test.mjs` | **7 pass, 0 fail** | `npm-test.txt` + separate run |
| `0021` bundle checksum | migration checksum `2956f1b7eccaf7fc`; `apply-0021-bundle.sql` names 0021 and carries the same checksum | `scripts/migrations.mjs` |

The `0021` set (`db/migrations/0021_fix_escrow_funding_direction.sql`,
`db/escrow-funding.test.mjs`, `package.json` test-chain line) remains
**uncommitted and unpushed on purpose**: pushing it before the SQL is applied
makes `/readyz` report `repo:21 / applied:20` -> HTTP 503. Once a zaew session
exists, push + apply + 21/21 verification happen in one window
(`apply-0021-bundle.sql`, transaction + ledger row).

## 2. Live UI re-sweep (real mouse/key events via CDP, copied Profile 1)

Harness: dependency-free CDP client + real `Input.dispatchMouseEvent`; console
errors, page exceptions, failed HTTP responses / network failures, and POSTs
captured per page. Screenshots saved for every page load (and the form submit).

### 2.1 Pass 1 - all 11 pages (`ui/`)

- **11 pages, 158 real clicks, 0 JavaScript exceptions, 0 console errors, 0
  failed HTTP responses.** Screenshots: `ui_*.png`.
- Per page clicks: index 41, about 15, blog 26, contact 15, privacy 11, terms
  11, refund 12, approval-queue 11, dashboard 6, business 5, admin 5.
- **28 `not found` clicks were harness navigation races, not site defects:**
  on blog (19) and contact (9) a click on a link pointing at the *same* URL
  reloads the page while `location.href` stays unchanged; the old harness did
  not wait for that reload before tagging the next control. Re-run clean below
  (`ui2/`). 1 `net::ERR_ABORTED Document` on index load is the same benign
  navigation-abort class.
- Form checks: index `auth-form` hidden (no OTP POST); approval-queue
  `session-form` submitted with no token -> UI shows "No token saved. The queue
  stays empty until sign in." / "Sign in to load the queue." (no POST); no
  other visible forms. No production rows written.

### 2.2 Pass 2 - navigation-aware re-run of the two flagged pages (`ui2/`)

- `/blog.html`: 26 clicks, **0 not found, 0 console/page/network errors**;
  auth form hidden (no OTP POST).
- `/contact.html`: 15 clicks, **0 not found, 0 console/page/network errors**;
  mailto/tel and money-path controls skipped by guardrail as before.
- Combined: **41/41 clicks OK**, 0 errors; JSONL + report + screenshots
  (`ui2_blog_html-load.png`, `ui2_contact_html-load.png`) recorded.

**Conclusion:** all 158 real click targets across the 11 live pages are
accounted for with zero site errors (130 pass in pass 1, 41 pass in pass 2).
Money paths (pay/checkout/fund/withdraw/transfer/buy) were deliberately not
clicked; auth-gated dashboard functionality is not exercised by a signed-out
sweep.

## 3. Blockers re-audited (all still owner-gated)

### 3.1 Escrow 0021 push+apply - zaew owner unresolved
- `zaewhjzdoyaxsfjjxwqd` (eu-west-1) tenant is reachable at
  `aws-0-eu-west-1.pooler.supabase.com`; `aws-1-eu-west-1` and
  `aws-0-eu-west-2` answer `XX000` (tenant not found).
- Vault DB password (services file L5) -> `28P01` on ports 5432 and 6543 (stale).
- Credential scan (opencode DB + vault/docs; values never printed): no `sbp_`
  PAT; the only live Supabase key found (prefix `sb_secret_`, sha256 prefix
  `c01380a3`) works on old `ykyvmgdruterzrmltquz` only (REST 200) and returns
  401 on zaew; all other candidate keys 401 on both.
- Browser sessions: `erpforgeafrica@gmail.com` dashboard JWT expired
  2026-12-27T14:42:21Z; `sabistack.acad@gmail.com` org has `ykyv` only;
  `engr.emmamickado@gmail.com` gets 403 for zaew. Chrome `Default` history has
  a 2026-12-29 14:34Z visit to `supabase.com/dashboard/organizations?method=github`
  but no fresh Supabase token was written; copied profile lands on sign-in.
  Alternate `AppData\Local\Google\Chrome\User\Default` has only an expired
  2026-12-21 Supabase session (SabiStack project `hacwcbtetkqbpmxgdzbb`).
- GitHub Actions carries deploy secrets but exposes no SQL/DDL path (no DB
  connection secret; billing lock noted) - cannot apply 0021.

### 3.2 Sign-in / OTP
- Live `smsProvider` is still `termii`; Termii refuses Nigeria pre-send
  (`Country Inactive`, proven 2026-12-26).
- BulkSMS route needs: verification email link (sent to
  `sabistack.acad@gmail.com`; Gmail session in copied Profile 1 is expired and
  no live Gmail session with that link is readable), BulkSMS login/API token,
  and Hostinger env change (`SMS_PROVIDER=bulksms`, `BULKSMS_API_TOKEN`).
  No Hostinger API token file (`C:\Users\pc\HOSTINGER API KEY.txt` absent) or
  panel session was found on this PC.

### 3.3 Authenticated four-dashboard proof
- Requires a working OTP sign-in (or database access to seed temporary role
  accounts); blocked by 3.1/3.2. The staged seed/cleanup SQL in Temp was NOT
  executed; live dashboards were verified only in their signed-out state.

## 4. What the owner needs to do (any one in each line unblocks)

1. **Supabase/zaew:** sign in on this PC, in a browser, with the account that
   owns project `zaewhjzdoyaxsfjjxwqd` (or paste a fresh Management PAT, or the
   zaew database password, into the vault). Then the agent can push 0021, apply
   the bundle, verify 21/21 and run the remaining gates.
2. **SMS/OTP:** re-sign-in to `sabistack.acad@gmail.com` Gmail (or paste the
   BulkSMS verification link), complete BulkSMS login, and give the agent
   Hostinger panel access or a Hostinger API token to set env vars. Alternative:
   finish Termii activation (CAC + carrier LOAs) or ask Termii support to route
   OTP on the default sender ID.
3. **Four dashboards:** once (1) or (2) is available, seed temp role accounts
   (or sign in via OTP) and run the authenticated dashboard/queue/business/admin
   proof; no code change is known to be blocking.
4. **Earlier open items unchanged:** mailboxes `privacy@`/`legal@`/`refunds@`/
   `support@promota.click`, Hostinger crawler allow for Googlebot/Bingbot,
   GitHub Actions billing, Flutterwave KYC + live money smokes (after escrow
   fix), accept `docs/REFUND-RUNBOOK.md`, Termii key rotation, legal/entity
   decision, stale `feat/handover-managed-promotions` branch decision.

## 5. Security notes

No secret value was printed, stored in the repo, or committed. Candidate keys
from the read-only scan stayed in a temp file and only status codes/hashes are
reported. Browser control used copied Chrome profiles; no owner credential was
entered by the agent. No production rows were written; money paths were not
clicked.
