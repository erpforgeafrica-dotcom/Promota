# ADR 0003 — Fail-closed providers, webhooks and the assistant tool boundary

- **Date:** 2026-12-24
- **Status:** Accepted (offline contract only; no live provider credentials are configured)

## Decision

1. **Every provider adapter is explicitly configuration-gated.**
   - `providers/messaging.mjs` covers WhatsApp Cloud API, Telegram Bot API, email, push and the existing SMS facade. Without its env variables a channel reports `NOT CONFIGURED` and `sendMessage` returns `not_configured` **without calling fetch**.
   - `providers/rewardAdapters.mjs` covers cash providers (Flutterwave, Opay, Moniepoint, Monnify) and airtime/data providers (MTN, Glo, Airtel). Without key + endpoint, `fulfil` returns `not_configured` with `attemptCreated: false` and sends nothing. Selection never falls back to another provider.
   - `providers/assistant.mjs` covers an explicit allow-list that mirrors `agent_tool_runs_tool_name_check` in `0027`.
2. **Never equate HTTP 2xx with success.**
   - Reward outcomes: `settled` requires an explicit provider success status **and** a provider reference; 5xx/408/429/timeouts/network errors/ambiguous 2xx are `unknown`; 4xx refusals are definitive `failed`; in-flight is `processing`. Only a definitive `FAILED` (or reconciliation) releases a new attempt. `UNKNOWN`, `PROCESSING`, `REQUIRES_REVIEW` and `SETTLED` never do; this matches the `reward_attempts` trigger.
   - Messaging: a 2xx with a provider id is `submitted`; `delivered` requires explicit provider delivery confirmation.
   - Assistant: 2xx without an `output` is `unknown`, not executed; a provider that changes the tool is denied.
3. **Webhook verification fails closed.** WhatsApp HMAC (`X-Hub-Signature-256`), Telegram secret token and email HMAC return 503 when the secret is not configured and 401 on missing/wrong signatures. `provider_events` and `channel_events` constraints forbid marking an unsigned event `processed`.
4. **Assistant capability boundary.**
   - Allowed tools are limited to read/draft/media-support operations; `payout.create`, `publish_content`, `assign_role`, `select_winner`, `refund_payment` and non-allow-listed names are denied before any provider call.
   - Side-effect tools (`generate_image_variant`, `create_media_job`) require maker-checker approval: the requester can never approve their own proposal. Only the Reviewer role can approve in the prototype.
   - Tool arguments that look like credentials are denied.
   - Even an approved proposal returns `not_configured` until `AI_PROVIDER_URL`, `AI_API_KEY` and `AI_MODEL` are all present.
5. **No raw secrets in the database.** `provider_connections` stores only `credential_ref`/config; `service_api_credentials_metadata` stores only service/key name/environment/status; `0021` and `0027` are checked by tests for raw secret/token/password columns. `.env` remains gitignored; `.env.example` holds blank placeholders only.
6. **Status endpoint is secret-free and role-gated.** `GET /api/managed/providers/status` requires an owner/admin/finance session and returns only configured booleans, labels, tool lists and missing env **names**.

## Consequences

- Live sandbox verification of every provider remains **UNVERIFIED** until credentials exist in a non-production venue and a smoke is run; no live provider was contacted by this branch.
- The TypeScript-free modules are covered offline by `providers/managed-providers.test.mjs` (59 PASS), including injected-fetch classification and DB allow-list parity.
