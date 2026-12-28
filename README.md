<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/assets/identity/banner-dark.png" />
  <img src="apps/web/assets/identity/banner-light.png" alt="Promota — Naija promotes the world" width="100%" />
</picture>

# Promota — Naija promotes the world

Promota is ErpForgeAfrica's managed-promotion and creator-rewards platform. Campaigners fund managed campaigns, provide briefs and creative assets, and receive verified publication evidence and transparent delivery reports. Promota manages content approval, distribution, promoter coordination, verification and reward fulfilment. Eligible promoters choose cash, airtime or mobile data against a disclosed cash-equivalent reward value. Campaigners do not pay promoters directly, choose promoter reward methods or control fulfilment providers.

**Product direction:** [Managed Promotion and Reward Model](docs/MANAGED-PROMOTION-REWARD-MODEL.md).  
**Project and agent context:** [Promota Project Context](docs/PROMOTA-PROJECT-CONTEXT.md).  
**Model research:** [Free and Low-Cost LLM Research](docs/FREE-LLM-RESEARCH.md).  
**Creator programme:** [Creator Competitions and Monetisation](docs/CREATOR-COMPETITIONS-AND-MONETISATION.md).  
**Implementation truth:** [STATUS.md](STATUS.md), source code, tests and dated proof bundles. The managed reward model is a target specification; it is not a claim that the new fulfilment model is already implemented.

- **Brand law:** `docs/BRAND.md` (palette pairs measured, voice rules, asset inventory).
- **Skill provenance:** `docs/BRAND-SKILLS.md` (what was adopted, from where, what was NOT installed).
- **Verified state:** `STATUS.md` (claims with evidence; blockers named, nothing assumed).

## Run

```powershell
npm test      # all suites: phone, lead client, auth, API, image, ledger,
              # lead capture, points, policy, redemption, views, mutual
              # promotion, SMS/data providers, payout crypto, UI wiring, DOM
npm run site  # page integrity: anchors, assets, SEO, theme, a11y, crawler files
npm run serve # preview at http://127.0.0.1:8080 (loopback only)
```

## Layout

```
apps/web/          vanilla JS frontend: landing + OTP sign-in, promoter
                   dashboard, business console, admin console, approval queue,
                   legal pages (lead capture still ships in app.js but no page
                   exposes the waitlist form today)
api/               production API: OTP sessions, tasks, redeem, referrals, worker
providers/          BulkSMS + Termii (SMS/OTP), Flutterwave (bank transfers), data.mjs +
                   dataManager.mjs (twenty5 -> vtung failover), payoutCrypto.mjs
db/migrations/     Supabase schema 0001-0020: RBAC, ledger, escrow, tasks,
                   payouts, disputes, points/levels, competitions, RLS,
                   platform-policy gate, mutual promotion ("Promote You")
scripts/           site checker, preview server, identity exporter, image guard
docs/              product specs, brand, guides, operating procedures and audits
```

## What is actually wired today (do not overstate)

- **Proven live at the database level:** visitor → `submit_lead` RPC → referral
  code, queue position, outbox event. The waitlist form itself is not on any
  page today. See `STATUS.md` and `PROOF/`.
- **Wired in the browser:** phone-OTP sign-in from the landing page
  (`apps/web/index.html` + `auth.js` + `landing.js`), the promoter dashboard
  (tasks, proof, redeem, referrals, payout account — `dashboard.html`), the
  business console (`business.html`: owner verification, campaign creation,
  payment link, payments), the admin console (`admin.html`) and the reviewer
  queue (`approval-queue.html`).
- **Platform-policy gate (0018):** Promota sells disclosed content, brand-content
  posts and verified-purchase reviews only. Paid likes, comments, follows,
  subscribes, views, paid shares of a specific post and channel joins are
  refused in Postgres, in the API and in both consoles. See
  `audit/PROMOTA-PLATFORM-POLICY-REVIEW.md` and
  `docs/CREATOR-DELIVERY-PROTOCOL.md`.
- **Not built:** the partner portal.
- **Live provider state (2026-12-15):** `/healthz` reports Supabase, Termii
  (SMS), Flutterwave and the data-bundle failover (`twenty5` + `vtung`) as
  configured. A real OTP request to a Nigerian number still fails with
  `termii sms/otp/send: Country Inactive` (HTTP 502); BulkSMS is wired as the
  preferred provider but no `BULKSMS_API_TOKEN` is configured. Activate Termii
  Nigeria or supply a BulkSMS token and `SMS_PROVIDER=bulksms`, then prove a
  real request → code → verify round trip.
- **Money paths:** campaign funding, cash payouts and data-bundle purchases are
  armed but not end-to-end proven in production. Flutterwave merchant KYC and
  one owner-approved live smoke per path are still required. **Do not run the
  funding smoke yet:** `fund_campaign_escrow()` posts the escrow credit inverted
  against the go-live guard, so a webhook-funded campaign cannot go live
  (TESTED on PGlite 2026-12-25). Fix `0021` is written and owner-gated in
  `audit/FINDING-ESCROW-DIRECTION-20261225.md`; the manual remedy meanwhile is
  `docs/REFUND-RUNBOOK.md` (owner acceptance pending).
- **Abuse controls (2026-12-25):** per-path rate budgets (OTP request 5/min,
  verify 10/min, status/poll 20/min per IP) on top of edge rate limiting, and a
  per-number OTP resend cooldown set only after a successful send.
- **Search crawlers:** the Hostinger edge returns HTTP 403 to Googlebot and
  Bingbot while normal browsers get 200. That is a host bot-protection setting,
  not the app; it must be changed in Hostinger before organic launch traffic.
- **GitHub Actions:** the workflow is configured but GitHub refuses to start
  jobs because the account is billing-locked. Resolve the GitHub billing issue
  before treating CI as a gate.
- **Legal:** trademark, CAC and domain clearance are still UNVERIFIED.

## Pre-launch truths (do not edit these away without proof)

- Lead capture IS implemented: `submit_lead` RPC + referral engine + outbox events proven live (14/0/0).
- Indexing posture: `index.html`, `about.html`, `contact.html` and `blog.html` are
  indexable; legal pages and the signed-in consoles carry `noindex,nofollow`.
  `robots.txt` and `sitemap.xml` cover the public pages, but Hostinger's edge
  currently blocks Googlebot/Bingbot with 403 (owner/host action).
- RLS policies are deployed AND PROVEN — staging with real JWTs verified 14/0/0 (2026-10-05).
- "Promota" cleared a web prior-art check only. Trademark + CAC + domain: UNVERIFIED.
- Oracle fix (0007) applied: duplicate phone returns identical success shape — no membership leak.
