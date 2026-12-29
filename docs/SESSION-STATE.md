# SESSION-STATE — live resume point (owner-requested, update as work progresses)

**Updated:** 2026-12-29 · **Repo HEAD:** `3dfab02` (main == origin/main; 0021 set
still uncommitted/unpushed on purpose — see `PROOF/RECHECK-20261229/REPORT.md`)
**Purpose:** any session can resume the Promota OTP-unblock work from here
without re-discovery. Read this + STATUS.md top section first.

## Latest resume pointer (2026-12-29)
- Live still healthy at 20/20 migrations (`/readyz` 200 ready:true); live UI
  re-swept (11 pages, 158 real clicks, 0 console/page errors).
- `0021` escrow fix + regression test + apply bundle remain prepared locally and
  HELD: no zaew-owning account session, PAT, or DB password exists on this
  machine (2026-12-29 re-audit confirmed; see STATUS.md top section).
- OTP / BulkSMS / four-dashboard proof remain owner-gated (see below + REPORT).

## Approved by owner (2026-12-26, in chat)
- Route D: probe Termii **v4 API** — key IN-MEMORY only (never print/commit),
  balance + ONE real OTP send from the existing N30 balance. **DONE — see verdict.**
- Route B: **BulkSMS Nigeria signup as owner** (AgentMail inbox for verification).
  Password: reuse the owner's existing account password — owner: "its there in
  the document, sabistack.acad termii acc profile. find it!" Found: saved Chrome
  login for `https://app.termii.ai` in the chrome-fresh profile (also matches the
  vault "sabi" entry). No new password generated.
- **Use phone `09133591733` for everything** (owner: "its active for anything").
- No purchases / wallet funding without asking. No secrets printed or committed.
- Key handling: "probe now, rotate after" — rotation is an owner follow-up.

## Done (evidence in PROOF/RELEASE-20261225/)
- Release `160fb87` live; docs `3336b00`, investigation `34c969f`, blocker `8a2ae59`.
- Resume gates: `npm test` EXIT 0 (capture 24), `npm run site` 228/0 (25),
  live egress CLEARED: healthz/readyz 200 + verifyLive 19/0 from this machine (26).
- **Route D verdict (capture 27):** v4 + new tlv_ key authenticate (balance 200,
  N30). OTP send refused PRE-SEND on dnd AND generic: 400 "Country Inactive.
  Contact Administrator to activate country". v4 is NOT a bypass. No SMS sent,
  no money moved. Routes A / B / C remain; D disproven.
- Screenshot 12 (partially masked key) redacted in place; never committed.
- Termii sign-in automation: saved Chrome credential from chrome-fresh profile
  (SQLite extract → DPAPI unwrap of Local State os_crypt key → AES-256-GCM),
  all in-memory; form submit button is **"Log in"** (not the nav "Sign in" tab).
- Full v4 key obtainable ONLY via dashboard **Copy → clipboard** (the "Show"
  state renders a masked value with a U+2026 ellipsis — reading the DOM yields
  an invalid key). Clipboard read needs ctx.grantPermissions clipboard-read.

## In progress / next steps
1. **Route B — BulkSMS Nigeria signup** (approved, IN PROGRESS):
   - Flow is EMAIL-FIRST: register page takes email → CONTINUE → verification
     link by mail → click link → profile form. N50 free credit on creation.
   - Cloudflare passes in the REAL open Chrome (CDP 9222); curl/jina get 403.
     The email input has NO name attribute — select `input[type="email"]`;
     submit button is `CONTINUE`.
   - AgentMail vault key (my secrets vault.txt line ~21) is REVOKED: AWS API
     gateway 403 {"message":"Forbidden"} + WWW-Authenticate Bearer for ANY
     token (dummy included). First verification mail (emmanuel-6092@agentmail.to)
     is unreadable here; do not retry that key.
   - **Owner chose Gmail relay (2026-12-26):** registration restarted with
     sabistack.acad@gmail.com; verification mail SENT (screenshot 16; site
     shows dot-less sabistackacad@gmail.com — Gmail dot-equivalent).
     NEXT: owner pastes the one verification link → open in Chrome → profile
     form: name Emmanuel EzeUdu, phone 09133591733, password = owner's existing
     account password (chrome-fresh Login Data via tmp scripts, in-memory).
   - Then: login → API token → gitignored `Promota/.env` (`BULKSMS_API_TOKEN`;
     .env does not exist on this machine yet — create with only what is needed).
   - `node scripts/proof-bulksms.mjs` (sandbox, zero cost). Sender-ID rules:
     record; wallet funding = owner decision (always ask).
2. **Route A / C decision (owner):** CAC + carrier LOAs (originals) vs Termii
   support ticket for default-ID OTP routing. Draft sender "Sabi" still DRAFT.
3. **Still owner-gated:** zaew DB password/PAT for `0021`; refund-runbook
   acceptance; Hostinger token (or hpanel browser session) for env push;
   Termii key rotation follow-up.

## Resume mechanics (this machine)
- Chrome: relaunch saved profile with
  `"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" --user-data-dir="C:\Users\user\.qwen\tmp\014aa9d237a0e18e1b69e27ca4096b17d3c486e3742d112c138e8e6426972e60\chrome-fresh" --profile-directory=Default --remote-debugging-port=9222`
  (Termii session may expire; saved credential re-signs-in automatically).
- Scripts in `C:\Users\user\.qwen\tmp\`: `extract-termii-login.py` (SQLite
  immutable read → temp json), `unwrap-dpapi.ps1` (DPAPI → temp aes key),
  `termii-signin-probe.mjs [channels]` (sign-in + clipboard key + balance +
  send; deletes temp secret files; exits explicitly). playwright-core via
  createRequire('C:/Users/user/AppData/Roaming/npm/node_modules/@playwright/mcp/node_modules/').
- **DNS on this machine is intermittently ENOTFOUND** (termii hosts, jina,
  developers.termii.com). Retry helpers in the probe scripts; shell curl
  usually succeeds where the web_fetch tool fails.
- web_fetch tool DNS is broken here; use shell curl (direct or r.jina.ai).

## Hard rules (unchanged)
Never print/commit secrets; no purchases without asking; evidence before
claims; append-only ledger; no unapplied DDL in the repo; release procedure
`.opencode/skills/promota-release/SKILL.md`.
