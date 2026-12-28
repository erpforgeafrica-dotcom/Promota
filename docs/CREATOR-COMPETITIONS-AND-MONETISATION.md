# Creator Competitions and Monetisation Policy

**Status:** Proposed product specification; not an implementation claim or signed legal agreement.
**Decision snapshot:** 2026-12-24
**Product:** Promota — Naija promotes the world.

## 1. Separate roles and payment obligations

Promota recognises four distinct operational roles. One person may hold more than one role, but each activity and payment must be classified separately.

| Role | Function | Payment basis |
|---|---|---|
| Campaigner | Purchases managed promotion and supplies a brief, assets and destinations, or requests Promota-created content. | Pays Promota for contracted campaign services. |
| Promoter | Distributes approved campaign content through permitted channels and supplies publication evidence. | Receives a fixed, disclosed task reward after verification. |
| Creator | Produces original content for competitions or possible publication, licensing or monetisation. | May receive a funded competition prize and/or an agreed share of attributable monetisation proceeds. |
| Promota | Manages campaigns, content approvals, creator programmes, competitions, publication, verification, reporting and payment fulfilment. | Retains its agreed share of attributable monetisation proceeds and campaign service revenue. |

A promoter task reward, competition prize and creator revenue share are three separate obligations. Earning one does not automatically qualify a person for another. Do not double-count or silently substitute one payment type for another.

## 2. Campaigner-supplied or Promota-created content

Offer two managed campaign pathways.

### A. Campaigner-supplied content

The campaigner may provide finished text, images, video, logos and other approved assets, together with:
- campaign brief, offer and call to action;
- destination website, landing page or conversion URL;
- public account names, channel URLs and public post links;
- brand guidelines, target audience, location and schedule;
- budget, duration, required disclaimers and restrictions.

Promota reviews the materials, confirms rights and policy compliance, coordinates the agreed distribution, verifies placements where possible and reports post links, public handles, status and performance evidence.

### B. Promota-created content

The campaigner provides a brief, brand assets and source material. Promota creates or adapts content and submits the final version for any approval required by the campaign agreement before publication.

For either pathway, campaigners may supply public account names, channel URLs and links. Promota must never request social-media passwords. Direct posting to a campaigner-owned account is allowed only through verified, limited-permission, platform-approved integration such as official OAuth. Otherwise, the account owner publishes or approves content through a supported workflow.

Keep these destinations distinct:
- campaigner-owned channel/account;
- creator-owned account;
- Promota-owned channel/account.

They are not interchangeable. The channel owner, publishing authority, content licence and revenue rights must be explicit in the agreement.

## 3. Creator competitions

Campaigners may sponsor competitions through Promota. Promota administers the competition: publish rules, receive entries, moderate submissions, apply the published judging criteria, document decisions and pay winners from confirmed prize funding. Promota may also fund its own competitions.

Before advertising a guaranteed prize, Promota must confirm the prize funding and record the prize obligation. Competition rules must state eligibility, dates, submission requirements, judging criteria, tie-breaks, disqualification/appeal process, prize amounts, payment timing, content rights and any relevant tax or legal conditions. Do not use raw likes or views as the sole winner criterion and do not encourage artificial engagement.

Competition prize money is separate from promoter task rewards and creator revenue share. Submission does not guarantee selection, publication, monetisation or earnings.

## 4. Creator ownership, licences and publication

Creators retain ownership of their original work by default, subject to applicable law and the signed terms. Entry submission should grant only the limited permission needed to receive, store, review and judge the entry. A selected creator must grant Promota a clearly described licence before Promota publishes, edits, distributes or monetises the work.

The licence must state:
- the content covered and permitted uses;
- whether the licence is exclusive or non-exclusive;
- territory and duration;
- permitted edits, excerpts, thumbnails and compilations;
- channels/platforms where Promota may publish;
- whether monetisation is permitted;
- attribution requirements;
- termination and takedown handling.

Campaigner reuse, sublicensing, paid advertising, whitelisting or use on a campaigner's own channel requires a separate, explicit permission and any agreed compensation. Do not assume a competition entry gives the sponsor broad advertising rights.

Submission to a competition does not guarantee selection or publication on Promota's YouTube or social channels. Editorial review and channel suitability apply.

## 5. Creator monetisation share

The proposed default split is:

| Work arrangement | Creator share | Promota share |
|---|---:|---:|
| Original creator-made content selected and monetised on a Promota-owned channel/platform | **30%** | **70%** |
| Clearly identified commissioned or co-produced work where Promota materially funds or provides production, editing or packaging | **20%** | **80%** |
| Promoter only distributes campaigner-supplied finished content | No automatic revenue share | Promoter instead receives the separately agreed fixed task reward |

The applicable rate must be disclosed and accepted in writing before the creator starts work or grants the monetisation licence. The 20% rate must not be applied merely because Promota hosts or distributes the content; the qualifying co-production/commissioning contribution must be described. If the parties cannot establish which category applies, do not silently default to 20%; obtain an explicit agreement.

If a person both creates original content and promotes a campaign, record the creator and promoter obligations separately. A fixed promotion reward does not replace the creator's agreed share, and a creator share does not replace an earned task reward.

## 6. Revenue-share calculation

Define **Attributable Monetisation Proceeds** as actual monetisation or content-specific licensing revenue received by Promota that can reasonably be attributed to the specific licensed content, after:
- platform or distribution deductions directly applied to that revenue;
- refunds, reversals and chargebacks directly attributable to that revenue;
- any mandatory withholding or statutory deduction that the contract and applicable law require to be deducted at source.

Do not deduct general company overhead, unrelated marketing, office expenses, unrelated staff costs or unrelated production costs from the creator's share base unless a separately negotiated written agreement explicitly identifies an additional direct cost category and its calculation.

Campaign budgets, fixed promoter rewards and competition prize money are not part of the monetisation revenue pool unless the parties separately and explicitly agree otherwise.

The statement must show:
1. creator and content identifier/title;
2. channel/platform and reporting period;
3. revenue source and gross amount received;
4. each permitted deduction and supporting basis;
5. attributable net proceeds;
6. applicable creator/Promota percentage;
7. creator amount due, currency and conversion basis if applicable;
8. payment status, date and reference, or reason payment is pending.

Where a video appears in a compilation, contains multiple creators, or has multiple rights holders, agree and record the allocation before publication. Do not invent an allocation after revenue is earned.

## 7. YouTube and platform monetisation

YouTube and other platform monetisation are conditional on the relevant channel's eligibility, platform policies, rights clearance and actual revenue reporting. Promota must check current official platform guidance before launch and periodically thereafter. Do not promise that a submission, view count or selected upload will generate revenue or qualify for monetisation.

Promota must not encourage fake engagement, bought views, artificial watch time, deceptive traffic or policy evasion. Platform analytics may be used as evidence only within the access and reliability limits of the official platform tools. A platform estimate is not necessarily cash received by Promota; revenue share should be reconciled to the agreed revenue basis.

## 8. Accounting and payment controls

Create separate, auditable obligations for:
- promoter task reward;
- competition prize;
- creator revenue share.

Each obligation requires a unique identifier, beneficiary, currency, amount, source event, applicable terms/version, status, timestamps and settlement references. Use integer minor units for money. Prevent duplicate payment through database constraints and idempotency keys. Do not mark a creator share or prize as paid until authoritative settlement confirmation is obtained.

Creator statements and payout data must not be visible to campaigners unless a specific lawful and contractually authorised disclosure is required. Protect personal and bank information with least-privilege access.

## 9. Open decisions before implementation

The following require owner/legal/commercial decisions and must not be silently assumed:
- exact definition of qualifying Promota co-production for the 20% rate;
- whether the 30%/70% split applies to all platform monetisation, content-specific licensing, or both;
- reporting cadence, payment threshold and payment timing;
- currency, FX source and FX date for non-NGN platform proceeds;
- treatment of taxes, withholding and platform adjustments;
- treatment of content takedowns, demonetisation, late adjustments and negative balances;
- compilation and multi-creator allocation method;
- licence duration, territory, exclusivity and post-termination rights;
- competition eligibility, judging, appeals, age safeguards and prize terms;
- current YouTube/platform monetisation eligibility and policy requirements.

This specification is not legal advice and is not a substitute for creator, campaigner, competition or platform agreements reviewed for the applicable jurisdictions.

## 10. Acceptance criteria

Before this model is treated as implemented, tests and evidence must prove:
1. campaigners can choose between supplying finished content and requesting Promota-created content;
2. campaigner destinations, creator-owned channels and Promota-owned channels are separately represented and permissioned;
3. social passwords are never requested or stored;
4. competition prize funds are confirmed and reserved before guaranteed prizes are advertised;
5. creator ownership and licence scope are recorded before publication/monetisation;
6. 30/70 and 20/80 splits are stored against an accepted terms version and cannot be silently changed retroactively;
7. 20% requires an explicitly recorded qualifying co-production/commissioning basis;
8. promoter rewards, competition prizes and creator shares are separate ledger obligations;
9. revenue statements expose the calculation and permitted deductions;
10. duplicate, concurrent and replayed payout requests cannot double-pay;
11. platform eligibility and monetisation are not promised without current evidence;
12. campaigners cannot access creators' private payout information.

**Implementation status:** This document records proposed product requirements only. No repository code, payment provider, YouTube integration, competition workflow or creator payout implementation is asserted by this document.
