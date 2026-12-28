# Promota — Project Context and Agent Operating Brief

**Project name:** Promota — Managed Promotion, Creator Rewards & Campaign Intelligence Platform  
**Company:** ErpForgeAfrica  
**Tagline:** Naija promotes the world.  
**Repository:** https://github.com/erpforgeafrica-dotcom/Promota  
**Default branch:** main  
**Live domain recorded in repository:** https://promota.click  
**Document status:** Context and target product direction; not a claim that all target features are implemented.

## Project purpose

Promota is intended to be a managed-promotion platform. Campaigners pay Promota for campaign execution, supply a brief/assets/destination and receive transparent, evidence-backed delivery reports. Promota manages content creation or intake, moderation, campaigner approval where required, scheduling, promoter coordination, publication verification, reward accounting and promoter fulfilment. Promoters choose from the reward methods Promota supports: cash, airtime or mobile data, all tied to a disclosed cash-equivalent task value.

The campaigner pays Promota, not the promoter. Promota pays the promoter. Campaigners do not choose reward methods or fulfilment providers and do not receive private promoter payout information.

## Canonical sources

Read these in order:
1. AGENTS.md — repository-wide engineering, security and evidence rules.
2. docs/MANAGED-PROMOTION-REWARD-MODEL.md — canonical target product and reward specification.
3. STATUS.md — dated, evidence-backed current state; rerun checks before treating historical claims as current.
4. DEPLOYED_STATE.md — deployment identity and operational triage; verify before operational action.
5. docs/CREATOR-DELIVERY-PROTOCOL.md — current creator delivery and platform-policy constraints; reconcile any conflict with the target spec before implementation.
6. docs/REWARDS.md — existing points/rewards implementation record; not proof that the new reward model exists.
7. audit/ and PROOF/ — dated audits and evidence bundles; historical evidence must not be presented as current without rerunning the check.

## Product roles and non-negotiable boundaries

- Campaigner: submits objective, CTA, text/images/video/logo, destination URL, platforms, audience/location/schedule, budget, duration, brand rules and approval requirements; funds Promota; receives reporting.
- Promota: manages the campaign, content workflow, moderation, scheduling/distribution, evidence, ledger, fraud/risk checks, provider integrations and reward fulfilment.
- Promoter: accepts eligible tasks, complies with approved brief and disclosure rules, publishes through permitted methods, submits evidence and selects an available reward method.
- Provider: executes a payment/transfer/airtime/data request. Provider is a technical fulfilment rail, not a campaigner-facing campaign choice.

Canonical lifecycle:
brief/assets → content creation/intake → moderation/required approval → payment verification → funds ledgered → task budget reserved → distribution → publication evidence → verification → reward entitlement → promoter-selected fulfilment → reconciliation → campaigner report.

Every task reward must have one disclosed cash-equivalent monetary value. NGN values are stored as integer kobo. Promoter method selection is independent of campaigner preferences. Reward method is changeable only before fulfilment starts. Exactly-once fulfilment must be enforced through idempotency, ledger constraints and provider reconciliation.

## Truth, security and engineering rules

- Never invent facts, test results, IDs, amounts, provider states, metrics or completion claims.
- Separate current implementation from desired product behaviour. Label unimplemented work as planned, proposed, blocked or unverified.
- Never report a reward as paid/delivered without authoritative provider confirmation.
- All money actions must be idempotent, auditable and reconcilable. Use integer minor units; no floating-point money.
- Preserve append-only financial/audit records; corrections use linked reversals/adjustments.
- RLS is a security boundary. Keep service-role secrets server-side.
- Never commit or print secrets, tokens, credentials, private keys, .env files, generated config containing secrets or sensitive personal data.
- Never ask for social-media passwords. Use approved OAuth/platform APIs where authorised.
- Do not sell paid likes, comments, follows, subscriptions, views, channel joins or other prohibited engagement. Require advertising disclosures and truthful claims.
- Never edit an applied migration. Add a forward-only migration and tests.
- No destructive Git operation or live money transaction without explicit owner approval.
- Keep changes surgical. Add tests for behaviour. Report commands actually run and their actual output.
- A provider 2xx, webhook receipt or queued job is not proof of final settlement.
- Screenshots alone are weaker publication evidence; record verification method and status.
- Campaigner reports must not expose promoter bank details, phone numbers, provider credentials or internal fulfilment metadata.

## Current repository facts to verify before work

Repository source currently describes a Node 22 ESM application with vanilla JS frontend, custom API, Supabase/Postgres migrations, provider adapters, Node test scripts, Hostinger deployment and a documented OpenCode agent/skill system. The current source also documents a points-based reward and redemption economy. The new managed reward model is a target design and requires a deliberate implementation/migration plan; do not claim it is already implemented.

Use the current STATUS.md, DEPLOYED_STATE.md, actual code, tests and fresh live probes to determine current truth. Dates and test counts in repository documents can become stale.

## Work programme

1. Establish baseline: inspect git status/branch/HEAD, repository structure, secrets exposure, dependencies, tests, deployment state and existing audit findings.
2. Resolve product-model conflicts: map current points/redeem/campaign/payment flows against the canonical managed reward specification.
3. Design domain model and state machines: campaign funding, budget reservation, content versions, placements/evidence, reward entitlements, method selection, provider transactions, reconciliation, disputes and refunds.
4. Produce migration plan and threat model before code changes.
5. Implement one vertical slice at a time, database-first where business rules can be constrained in Postgres.
6. Add adversarial tests for concurrency, duplicate submissions, replay, provider timeouts, late webhooks, failure recovery, role isolation and privacy.
7. Verify with actual commands and recorded output; do not infer production readiness from local tests.
8. Update README, user/admin guides, API/schema docs, STATUS and audit records only when evidence supports the claims.
9. Do not deploy or execute real payments/data transactions without explicit owner approval.

## Creator programme and monetisation requirements

Read docs/CREATOR-COMPETITIONS-AND-MONETISATION.md alongside the managed-promotion specification. Keep campaigner, promoter and creator roles distinct even when one person has multiple roles. Campaigners may supply finished content or request Promota-created content. Public account/channel links are acceptable inputs; never request social passwords. Distinguish campaigner-owned, creator-owned and Promota-owned publishing destinations.

Keep promoter task rewards, competition prizes and creator revenue shares as separate obligations. Proposed creator split: 30% creator / 70% Promota for original creator-made content monetised on Promota-owned channels; 20% creator / 80% Promota only for disclosed, qualifying commissioned/co-produced work where Promota materially contributes production/editing/packaging. A promoter distributing finished campaigner content receives the fixed task reward, not an automatic revenue share. Creators retain ownership by default and grant specific licences; campaigner reuse/paid advertising requires separate permission. Define attributable proceeds, deductions and statements; do not deduct general overhead silently. These are target requirements only, not implementation evidence.

## Large/free model exploration

The owner also wants to investigate free or low-cost large language models for engineering assistance. Treat this as a separate research track. Compare providers using current verifiable model identifiers, context limits, rate limits, usage quotas, tool/function calling, coding quality, latency, privacy/data retention, availability, licence/acceptable-use terms and fallback behaviour. A model labelled free may be quota-limited, rate-limited, temporary, or unsuitable for production. Do not treat leaderboard rank or advertised parameter count as proof of coding performance. Never send repository secrets or production data to a model provider. Use a redacted repository snapshot for experiments.

## Safe repository archive requirement

Any repository archive prepared for external model evaluation must be a redacted source snapshot, not a raw clone. Exclude at minimum:
- .git/, .env*, private keys/certificates, credential files, local config files containing secrets;
- node_modules/, build outputs, caches, logs, temporary files and local databases;
- Supabase service-role keys, payment/SMS/data-provider tokens, hosting tokens, webhook secrets and any credentials embedded in files or history;
- personal data, production exports, real payout details, phone numbers, user records and private evidence attachments.

Do not rely on filename filters alone. Scan tracked and untracked content for credential patterns and high-risk personal data, inspect findings, and document the scan scope. Do not include Git history, because removed secrets can remain in history. A clean scan is not a guarantee that every secret has been found. The owner must review the archive manifest before sharing it with any external model.

## Scope and authority

This brief is a working context source. AGENTS.md remains the repository's engineering contract; current implementation truth remains in code, tests and dated status evidence; the managed-promotion spec governs intended product direction. If they conflict, do not silently choose: document the conflict, identify affected surfaces and request an owner decision before risky changes.
