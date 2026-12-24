# Promota Managed-Promotion and Reward Model

**Status:** Product specification / target operating model. Not an implementation claim.
**Decision date:** 2026-12-24
**Owner:** ErpForgeAfrica
**Product:** Promota — Naija promotes the world.

## 1. Canonical product rule

Campaigners purchase managed promotion services from Promota. They fund Promota, supply a campaign brief and assets, and receive verified deliverables and reports. Promota creates or approves content, schedules and distributes promotions, verifies publication and pays promoters. Campaigners do not select promoter reward methods or fulfilment providers. Every eligible promotion reward has a disclosed cash-equivalent value. Each eligible promoter chooses cash, airtime or mobile data from the options Promota currently supports. Promota reserves campaign funds before rewarding work and fulfils each approved reward exactly once.

This document defines the intended product model. It does not establish that payment, airtime, data, publishing, verification or settlement integrations are implemented or production-ready.

## 2. Parties and boundaries

| Party | Responsibility | Must not control |
|---|---|---|
| Campaigner | Pays Promota; supplies brief, assets, destination and campaign requirements; reviews agreed content; receives reports. | Promoter payout method, promoter bank/phone details, provider credentials or provider transactions. |
| Promota | Owns managed campaign operations, moderation, scheduling, promoter coordination, evidence review, ledger, risk controls, fulfilment and reporting. | Must not claim delivery or settlement without evidence. |
| Promoter | Accepts eligible tasks, follows the approved brief and disclosure rules, publishes through permitted means, submits evidence and selects an available reward method. | Campaigner payment details or internal provider credentials. |
| Providers | Execute payment, transfer, airtime and data transactions under Promota's provider integrations. | Campaign definition, campaigner deliverables or promoter eligibility decisions. |

There is no direct campaigner-to-promoter payment flow. Campaigners must not need to know promoter payout credentials or personal fulfilment details. Promota must still provide campaigners with transparent prices, deliverables, campaign status, spending reports and publication evidence.

## 3. Campaigner brief

A campaigner may provide:
- campaign objective and call to action;
- text, images, logo, video and other brand assets;
- destination website or landing-page URL;
- social account or content to promote, where applicable;
- target platforms, audience, location and schedule;
- campaign budget and duration;
- brand rules, prohibited claims and approval requirements.

Campaigners may submit finished content or request Promota-assisted content creation from the supplied brief and assets. Promota must moderate content and obtain any contractually required campaigner approval before distribution.

## 4. Managed campaign lifecycle

    Brief and assets
      -> Promota content creation or intake
      -> moderation and required campaigner approval
      -> campaign payment independently verified
      -> funds made available in Promota's ledger
      -> tasks budget-reserved and released
      -> scheduling and promoter distribution
      -> publication evidence collected
      -> evidence and eligibility verified
      -> promoter reward entitlement credited
      -> selected reward fulfilled by Promota
      -> campaigner receives report and closure/reconciliation

Payment verification, content approval and publication verification are separate gates. A paid campaign is not automatically approved for publication. A submitted screenshot or a promoter clicking “completed” is not proof that a post is live.

## 5. One reward value; promoter-selected method

Each eligible task has one fixed monetary value, denominated in NGN and stored as integer kobo. Example only: a task with a verified value of NGN 200 offers the promoter the equivalent of NGN 200 as cash, airtime or data, subject to the actual product, fee, availability and threshold disclosures shown before acceptance or reward selection.

The amount is illustrative, not a configured rate or promise. Product conversion must show the precise value, fees, network/product and any minimum fulfilment threshold before the promoter commits.

Promota determines supported fulfilment routes. OPay, Monnify/Moniepoint, Flutterwave, MTN, Glo, Airtel and aggregators are provider candidates, not campaigner-selectable campaign settings. No provider is deemed integrated merely by being named here.

### Reward selection rules
- The promoter chooses from methods currently supported by Promota.
- The selected method must preserve the displayed cash-equivalent entitlement, with any fees or product differences disclosed before selection.
- A promoter may change the method only before fulfilment starts.
- Once a provider transaction is submitted or processing, the same entitlement is locked against a second method.
- A failed transaction may be retried only through a controlled, idempotent recovery path; it must not create a second reward.
- Campaigners cannot choose or change the promoter's reward method.

## 6. Funding, reservation and settlement

1. Independently verify campaign payment before making funds spendable.
2. Record the verified funds in Promota's ledger.
3. Reserve sufficient funds when eligible work is accepted/released so tasks cannot oversubscribe the funded campaign.
4. On verified eligible work, convert the reservation into a payable promoter reward entitlement.
5. Record the promoter's cash-equivalent value and selected fulfilment method.
6. Submit the fulfilment request with a stable idempotency key.
7. Reconcile provider references, provider-side status and Promota ledger postings.
8. Release unused reservations according to documented campaign closure and cancellation rules.

Use integer kobo for NGN values; never use floating-point arithmetic for money. Maintain an append-only, auditable ledger. A provider HTTP 2xx response, queued request or webhook receipt alone is not proof of completed settlement. Confirm using the provider's authoritative verification mechanism and reconcile the result.

## 7. Reward state machine

    VERIFIED_WORK
      -> REWARD_ENTITLEMENT_CREDITED
      -> RISK_AND_ELIGIBILITY_CHECK
      -> METHOD_SELECTED
      -> READY_FOR_FULFILMENT
      -> PROCESSING
      -> PAID (cash) / DELIVERED (airtime or data)

    PROCESSING -> FAILED / UNKNOWN -> controlled reconciliation or retry

The system must distinguish pending, available, processing, paid, delivered, failed, unknown, held and reversed states as appropriate. Do not mark a reward PAID or DELIVERED until provider-side confirmation exists. Preserve the entitlement when a provider fails; do not silently consume it.

The entitlement is credited after publication/eligibility verification. Actual fulfilment may depend on a clearly disclosed threshold, risk check or provider availability. If a threshold applies, disclose it before task acceptance. A minimum live period, if used, must also be disclosed before acceptance; reward eligibility is reached only after that period is verified.

## 8. Publication evidence

Each placement should retain a structured evidence record containing:

    campaign_id
    content_item_id
    promotion_task_id
    platform
    publishing_account_or_public_handle
    post_url
    published_at
    content_version_or_hash
    evidence_files
    verification_method
    verification_status
    verified_at
    minimum_live_until
    reward_eligibility_status

Preferred evidence sources, where authorised and technically available:
1. platform APIs or approved account integrations;
2. public-page inspection;
3. supporting screenshots or files, with human review where needed.

Screenshots alone are weaker evidence and may require additional review. If access is unavailable or evidence cannot be checked, use BLOCKED, PARTIALLY_VERIFIED or UNVERIFIED with a reason and owner. Never silently convert missing evidence into success.

Campaigner reporting should include:
- approved content and content version;
- scheduled and actual publication times;
- published post URL where available;
- public publishing account name/handle;
- a snapshot of the published content where lawful and available;
- verification status and method;
- verified reach/engagement metrics only where a trustworthy source exists;
- budget consumed and remaining balance;
- failed, rejected, removed and unverified placements;
- unused-fund refund or campaign-closure status.

Do not expose promoters' private payout details in campaigner reports.

## 9. Content, account and platform safeguards

- Use official OAuth or platform-approved publishing permissions where Promota publishes on a user's behalf.
- Never request or store campaigner or promoter social-media passwords.
- Confirm campaigner rights to uploaded assets and destination content.
- Moderate generated and supplied content before publication; obtain required campaigner approval.
- Require legally and platform-appropriate paid-promotion disclosures.
- Prohibit unsupported, deceptive or unsubstantiated claims.
- Do not sell prohibited engagement actions or evade platform rules.
- Keep personal and payout data access-controlled and minimised.
- Campaigners may pause campaigns under agreed rules but cannot alter promoter rewards or provider transactions.

## 10. Cancellation, disputes and exceptions

Define before launch: cancellation windows, work already reserved, work already published, removed posts, platform outages, evidence disputes, provider outages, partial campaign delivery, unused-fund refunds, chargebacks and promoter appeals. Every adjustment must be auditable. Never erase a completed ledger event; use a linked reversal or adjustment entry with a reason and actor.

A campaign pause must stop new task release. It must not silently cancel work already accepted or erase an earned entitlement. The rules for already accepted work must be visible in the campaign terms.

## 11. Product and engineering acceptance criteria

A future implementation is not accepted until tests prove:

1. Campaigner and promoter roles cannot initiate direct payments to each other through Promota.
2. Campaigners cannot view or change promoter payout details or reward methods.
3. Campaign funds are verified before spendable balance is credited.
4. Accepted/released work cannot reserve more than the available campaign budget.
5. A reward entitlement is created only after eligible publication evidence passes verification.
6. Each reward has one NGN/kobo value and the selected method's exact product/fees are disclosed.
7. Reward-method changes are blocked after fulfilment begins.
8. Idempotency and database constraints prevent double fulfilment on retries, duplicate requests and webhook replay.
9. Provider success is independently verified before PAID/DELIVERED.
10. Failed or unknown provider outcomes remain reconcilable without losing the promoter entitlement.
11. Evidence records capture the fields in Section 8 and preserve verification provenance.
12. Campaigner reports exclude private promoter payout details.
13. Tests cover concurrency, duplicate requests, provider timeouts, late webhooks, reversals, cancellations and disputes.
14. UI, API, database policies and reports enforce the same rules.

## 12. Migration from the current repository model

The repository currently documents a points-based redemption model and includes existing task, points, cash-redemption and data-redemption structures. This target specification does not silently replace those live or deployed behaviours. Before implementation:
- inventory current schema, APIs, UI and provider state;
- map current points/redeem flows to the new monetary entitlement model;
- decide whether points remain as a separate loyalty feature or are retired;
- define migration, grandfathering, reconciliation and rollback/forward-fix rules;
- obtain owner approval for any monetary, schema or live-provider change;
- implement forward-only database migrations and tests;
- update user-facing terms, refund policy, campaigner and promoter guides;
- prove each provider path in sandbox and then with explicitly approved live tests.

No migration, provider integration, live transaction or production rollout is claimed by this document.

## 13. Open decisions requiring owner approval

- Whether task values are always NGN or support multiple currencies later.
- Whether fulfilment fees are absorbed by Promota or deducted from the disclosed value.
- Thresholds and payout schedules for small cash rewards.
- How promoters store and verify payout destinations while keeping details private from campaigners.
- Minimum live period and evidence requirements by platform.
- Treatment of VAT, withholding, chargebacks, refunds and regulatory obligations.
- Whether the current points economy remains as loyalty-only or is replaced.
- Exact provider shortlist after due diligence and successful sandbox/live proof.

**Canonical authority:** This document governs the intended managed-promotion and promoter reward product model. Where older product prose conflicts, this model is the target design; existing code and operational status remain governed by current source, migrations, tests and dated proof until changed and verified.


## 13. Creator competitions and monetisation

The separate [Creator Competitions and Monetisation Policy](CREATOR-COMPETITIONS-AND-MONETISATION.md) governs the proposed creator programme. It distinguishes campaigners, promoters, creators and Promota, and keeps three payment obligations separate: fixed promoter task rewards, competition prizes and creator revenue shares.

The proposed monetisation split is **30% creator / 70% Promota** for original creator-made content selected and monetised on a Promota-owned channel/platform. A **20% creator / 80% Promota** split applies only to clearly identified commissioned or co-produced work where Promota materially funds or provides production, editing or packaging, and must be disclosed and accepted before work begins. A promoter who only distributes campaigner-supplied finished content receives the fixed task reward and has no automatic creator revenue share.

Creators retain ownership by default. Promota needs a specific licence before publishing, editing or monetising selected work; campaigner reuse or paid advertising requires separate permission. Campaigners may either provide complete content/assets and campaign details or ask Promota to create content from their brief and assets. Public account names and channel URLs may be supplied, but social-media passwords must never be requested. Campaigner-owned, creator-owned and Promota-owned channels must remain distinct.

These are proposed requirements, not implemented features. Competition prize funding, YouTube/platform eligibility, creator licences, revenue accounting and payouts require implementation and evidence before being described as live.
