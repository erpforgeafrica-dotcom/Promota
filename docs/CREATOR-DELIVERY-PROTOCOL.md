# Creator Delivery Protocol

**Status:** Existing delivery-policy implementation record. The managed-promotion target operating model is defined separately in [MANAGED-PROMOTION-REWARD-MODEL.md](MANAGED-PROMOTION-REWARD-MODEL.md).
**Date:** 2026-10-26.

**Important distinction:** This protocol documents existing task and platform-policy behaviour. It must not be read as the complete future campaigner/Promota/promoter commercial and settlement model. The target model requires Promota to manage the campaign and promoter reward fulfilment, with promoters choosing among supported cash, airtime and data options. Campaigners must not directly pay promoters or control promoter reward methods/providers. Existing code, migrations and live provider state remain authoritative for what is implemented today; do not claim target behaviour is live until its acceptance criteria are implemented and verified.

This document records how Promota currently hands work to a creator while avoiding the sale of engagement that platforms prohibit.

---

## 1. What we sell
| Policy class | Action | Deliverable | Payment trigger |
|---|---|---|---|
| content | post | An original, disclosed post/reel/short | Public post URL + business confirmation |
| distribution | repost, share | Brand-supplied content published on the creator's own channel | Public post URL + business confirmation |
| review | review | An honest review of a product the creator received | Public review URL + verified purchase |
| lead / click (campaign objective) | click, signup, code, api_post | The business's own link or code converts | Provider/business-confirmed conversion |

Never sold: likes, comments, follows, subscribes, views, channel joins, or any package that promises a count of those actions.

---

## 2. Private dispatch algorithm

The goal is not to hide a prohibited action. The goal is to stop a burst of identical behaviour that looks like a botnet even when the work is legitimate.

### 2.1 Eligibility

A creator may claim a task only when all of these are true:

1. profiles.state = active and the session is valid.
2. profiles.policy_ack_version = tasks.policy_version — the creator has read and accepted the current delivery policy.
3. The task is draft, belongs to a live campaign, and is not prohibited.
4. release_at <= now() — the task has been released.
5. The creator does not already hold a task from the same campaign in assigned, submitted, checking, held, approved, paid.

Rules 2–5 are enforced in claim_task(); a client cannot skip them.

### 2.2 Capacity and cooldowns

- One active task per campaign per creator. Prevents the same account from posting the same campaign repeatedly in a short window. A creator can take another task from the same campaign only after the previous one is paid.
- Staggered release. tasks.release_at lets an admin or campaign scheduler release work in waves instead of all at once.
- Per-campaign cap. The number of live tasks is bounded by campaign budget and task count.

### 2.3 One-to-one packet

Each task carries its own attribution code, the business's own link, caption and creative, disclosure tag, platform and branded-content instruction. The creator posts from their own account. Promota does not request the password. Proof is the public URL the creator submits; business/reviewer confirmation is required under the existing flow.

### 2.4 Disclosure flow

1. The business chooses a disclosure tag when creating the task.
2. The task card shows the tag and instruction to use the platform's branded-content toggle.
3. The creator acknowledges the policy before their first claim.
4. The reviewer checks the live post for the tag and toggle before approval.
5. Payment is never conditioned on a positive review. An honest negative review is payable; a bought positive review is not.

---

## 3. Platform-policy safeguards

Promota does not sell paid likes, comments, follows, subscribes, views, channel joins or paid shares of a specific post. It sells disclosed content, brand-content posts and verified-purchase reviews, subject to current policy and applicable law. Any proposed new platform workflow requires a fresh policy review.

---

## 4. Data minimisation

Store only data required to operate the task and prove delivery. Do not collect social-media passwords, unnecessary private profile data or provider credentials in campaigner-facing surfaces. Keep service-role keys server-side and enforce RLS.

---

## 5. Migration and grandfathering

The existing policy gate is additive and forward-only. Never edit an applied migration. The future managed reward model requires a separate migration plan and owner approval; this document does not claim that plan has been implemented.

---

## 6. Reporting and evidence

Use the target evidence and campaigner reporting requirements in MANAGED-PROMOTION-REWARD-MODEL.md. Do not report a placement as published merely because a promoter clicked completed or uploaded a screenshot.
