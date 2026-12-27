# Vault access audit — 2026-12-27 (owner-requested: "check my doc secret files for access")

Method: label/type scan of both vault files (values never printed), then
in-process credential tests against production. Only statuses recorded here.
Vault files: `Documents/my secrets vault.txt`, `Documents/services accs and secrets.txt`.

## Candidates found and tested

| Candidate (label / line) | Type | Test | Result |
|---|---|---|---|
| services L357-358 "api key" | opaque 46-char | `GET api.supabase.com/v1/projects/zaewhjzdoyaxsfjjxwqd` + `/v1/projects` | **401** both — not a valid Management PAT |
| services L312-331 connect-dialog paste | URL + `sb_publishable_` + `sb_secret_` | same keys against zaew REST/auth admin | URL host is **ykyvmgdruterzrmltquz** (pre-flip archived project); secret → **401** on zaew; one secret value non-ASCII (placeholder/mojibake) |
| services L364-365 "secret" | opaque 41-char | zaew auth admin / REST ledger | network errors then no valid auth (same old-project paste block) |
| services L4-5 "promota and sabistack supabase database password" | password | Postgres direct `db.zaew….supabase.co:5432` and session pooler `aws-0-eu-west-1.pooler.supabase.com:5432` as `postgres[.zaew…]` | direct unreachable (ENOENT); pooler **28P01 password authentication failed** — stale, matches 2026-12-25 evidence |
| vault L21 AGENTMAIL_API_KEY | opaque | (not retested) | revoked 2026-12-26, see memory agentmail-vault-key-revoked |
| GitHub / Render / Vercel / Namecheap / Tailscale / Groq / OpenRouter / Twilio keys | various | not relevant to zaew or Hostinger | no Supabase/Hostinger/BulkSMS/Flutterwave credential for production present |

`pg` client installed ONLY in Temp scratch (`Temp/opencode/pgtest`), repo
dependencies untouched. No secret value printed, stored or committed.

## Browser session state (CDP 9227, copied Profile 1)

- Google session **expired**: tab at `accounts.google.com/info/sessionexpired`;
  Gmail tab shows marketing page, not inbox → BulkSMS Gmail verification link
  cannot be read by the agent until owner re-signs-in to Google.
- BulkSMS tab still at `bulksmsnigeria.com/login` (owner login required).
- Supabase tab: organizations page of sabistackacad-ai's Org (no zaew access).

## Conclusion

No credential or session on this machine reaches production project
`zaewhjzdoyaxsfjjxwqd`. Escrow 0021 push+apply and authenticated-dashboard proof
remain OWNER-gated. Owner options (any one unblocks):
1. Sign in to Supabase with the zaew-owning account in the open window (CDP 9228).
2. Issue a fresh Supabase Management PAT or `sb_secret_` key for zaew and place
   it in the vault (agent will use it in-process, never print it).
3. Reset the zaew database password in the dashboard and update vault L5.
For BulkSMS: re-sign-in to Google (session expired) or paste the verification
link; then log in to BulkSMS in the open tab.