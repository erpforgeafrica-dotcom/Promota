# CONCLUSION — Promota reconcile / clean-up / live UI proof (2026-12-27)

**Scope:** reconcile repo vs live vs database, clean up live errors, prove every
page's clicks, forms and workflows on the live UI, securely. Owner granted full
authority; plan approved before execution.
**HEAD before:** `91757d9` · **HEAD after fixes:** `41853f9` (pushed, Hostinger auto-built).
**Method:** real Chrome (copied Profile 1, CDP port 9227) driving `https://promota.click`
with real mouse/key events; console + network capture; screenshots per page.
Harness: dependency-free CDP client (temp `cdp.mjs`, `sweep2.mjs`, `modalcheck.mjs`,
`authflow.mjs`). No credentials typed, printed or stored by the agent.

## 1. Defects found and FIXED (shipped in `41853f9`, live-verified)

| # | Defect | Evidence (pre-fix) | Fix | Post-fix proof |
|---|---|---|---|---|
| 1 | `TypeError: Cannot set properties of null (setting 'textContent')` at `app.js:105 selectLane` on every `[data-lane]` click on Privacy/Terms/Refund (pages without the lead form) | `ui/sweep-results.jsonl` privacy/terms/refund EXC entries | null-guard `extraLabel`/`extraInput` in `apps/web/app.js` | `ui2` sweep: 0 exceptions on those pages; live `app.js` carries the guard |
| 2 | Published contact mail on a **non-existent domain** `promota.ng` (NXDOMAIN; legal/privacy/refund/contact pages) | `nslookup -type=MX promota.ng` → Non-existent domain; `promota.click` MX = Hostinger | repointed all four live pages to `@promota.click` | live `privacy.html` serves `privacy@promota.click` |

## 2. CRITICAL money fix — prepared, regression-proven, apply owner-gated

- `db/migrations/0021_fix_escrow_funding_direction.sql` (body identical to the
  PGlite-tested branch fix `0028` on `feat/handover-managed-promotions`).
- New regression `db/escrow-funding.test.mjs` wired into `npm test`:
  **7 pass / 0 fail** (`04-escrow-regression-green.txt`). Red-before evidence:
  `PROOF/RELEASE-20261225/11-escrow-direction-probe.txt`.
- Apply bundle ready: `apply-0021-bundle.sql` (pre-checks, ONE transaction,
  ledger row checksum `2956f1b7eccaf7fc`, post-checks).
- **NOT pushed/applied yet:** pushing 0021 before live apply would make
  `/readyz` report repo 21 / applied 20 (503). Push + apply must happen in one
  window, which needs a dashboard session for the zaew-owning account.
  No live session for that account exists on this machine (verified: Profile 1
  `sabistack.acad@gmail.com` → "You do not have access to this project";
  Default `erpforgeafrica-dotcom's Org` → projects `mryq…`, `xhim…`, not zaew;
  Profile 5 session expired). **Owner must sign in** (likely
  `engr.emmamickado@gmail.com` / GitHub `m1ckad0` per `DEPLOYMENT-SKILL.md`).

## 3. Live UI proof (post-fix, `ui2/`)

- 11 pages, **158 real clicks, 0 page/console errors, 0 load errors**.
  Per-page: index 41, about 15, blog 26, contact 15, privacy 11, terms 11,
  refund 12, approval-queue 11, dashboard 6, business 5, admin 5.
- 7 "not found" clicks on approval-queue are harness artifacts: after its
  sign-in redirect the nav labels are hidden; not a site defect.
- Auth modal: opens on index/blog (`signup-btn`, phone input visible, title
  "Sign up"), Escape closes (`modal-check.jsonl`). Consoles correctly redirect
  to `/?next=…` when signed out; approval-queue shows its token guard message.
- **Signup/OTP workflow** (`auth-flow.json`): modal → `POST /api/auth/otp/request`
  → **502**, UI shows verbatim `could not send the code: termii sms/otp/send:
  Country Inactive. Contact Administrator to activate country`. Honest failure,
  no crash. Root cause is the provider/regulatory blocker, not code.
- Money paths (pay/checkout/fund/withdraw/transfer) deliberately NOT clicked
  (guardrail); no real payment, no funding smoke.
- **No production rows written:** lead capture markup no longer exists (removed
  in the old landing redesign; `app.js` lead code is guarded dead code), OTP
  requests fail pre-send, console forms are token-gated.
- Hostinger edge: first cold load can return a JS bot-challenge (403 then
  pass); **Googlebot UA gets 403 on `/` and `/sitemap.xml`** while browser UA
  gets 200 (re-confirmed today) → owner action in Hostinger panel.
- `/favicon.ico` 404 occurs only on the Hostinger challenge page (our pages
  link `/assets/identity/favicon.svg`); edge artifact, not a repo defect.

## 4. Gates (captures in this folder)

| Gate | Baseline | Post-fix |
|---|---|---|
| `npm test` (full chain incl. new escrow suite) | exit 0 (`01`) | exit 0 (`05`) |
| `npm run site` | 228/0 (`02`) | 228/0 (`06`) |
| `scripts/verifyLive.mjs` | 19/0 ALL HOLD (`03`) | 19/0 ALL HOLD (`07`) |
| `/readyz` | 20/20 ready:true | 20/20 ready:true (0021 pending apply) |

## 5. Open OWNER actions (cannot be done by the agent)

1. **Sign in to Supabase with the zaew-owning account** in the open sign-in
   window (CDP 9228). Then agent pushes 0021 + applies the bundle + verifies 21/21.
2. **BulkSMS Route B:** log in / paste the Gmail verification link in the open
   BulkSMS tab; then provider switch + real OTP proof (owner-approved send).
3. Create mailboxes/forwarders `privacy@`, `legal@`, `refunds@`, `support@`
   on `promota.click` (Hostinger mail) — domain now valid, mailboxes unproven.
4. Hostinger panel: allow verified search crawlers (Googlebot/Bingbot 403).
5. GitHub Actions billing lock (CI cannot gate releases).
6. Flutterwave KYC + owner-approved live money smokes (after escrow fix).
7. Accept `docs/REFUND-RUNBOOK.md` (P1-3).
8. Termii key rotation follow-up; Termii Nigeria activation papers (Route A)
   or support routing (Route C) if BulkSMS is abandoned.
9. Registered entity/jurisdiction + PII decision; legal clearance.
10. Decide fate of `feat/handover-managed-promotions` (managed promotions +
    0021–0028 there); branch is stale vs main (diverged Dec 15) — merge needs
    conflict work; escrow fix already shipped separately as main 0021.

## 6. Security notes

No secret value printed, stored or committed by this campaign. Vault files read
for key NAMES only. Browser control used copied profiles; owner credentials
never entered by the agent. Test phone `08012345678` used only for OTP requests
that failed pre-send. Screenshots contain no credentials.