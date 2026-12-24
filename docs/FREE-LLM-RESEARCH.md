# Free and Low-Cost LLM API Research for Promota Engineering

**Research snapshot:** 2026-12-24  
**Purpose:** Identify hosted model options for OpenCode/repository engineering experiments without assuming that free tiers are production-grade.  
**Status:** Desk research from provider documentation and model cards. No accounts, keys, live API calls or benchmark runs were performed.

## Executive finding

There is no single permanently free API that can safely be treated as an unlimited production coding backend. The most practical no-cost experimentation options are OpenRouter's free-model pool, Groq's free API tier where the account/model is eligible, and Gemini API's free tier where the Google project is eligible. They all have quotas and availability conditions. Cerebras currently documents a time-limited trial rather than an always-free tier. Hugging Face Inference Providers currently documents no included credits for free accounts.

For a coding agent, treat free endpoints as development/test capacity with explicit fallback and budget controls. Do not make Promota production operations, payments or release decisions depend on a free endpoint.

## Provider comparison

| Provider | Free access documented | Limits / caveats | Best use |
|---|---|---|---|
| OpenRouter | Free variants and openrouter/free router; $0 model token price | Free variants: 20 requests/minute and 50 requests/day for accounts below the purchased-credit threshold; higher daily ceiling after qualifying credit purchases. Model pool and per-model availability change. | Multi-model experiments and fallback testing through one OpenAI-compatible API. |
| Groq | Free plan limits are published by model | Current docs show selected models such as openai/gpt-oss-120b and qwen/qwen3.8-27b at 10 RPM, 100 RPD, 8K TPM and 200K TPD. Exact account limits are shown in console. | Fast small/medium coding tasks, code explanation, quick tests and OpenCode integration experiments. |
| Gemini API | Free tier available to eligible projects | Limits are model- and project-specific and shown in AI Studio. Not every account/project is eligible; some projects may show Free tier unavailable. | General coding assistance and analysis where the project is eligible and quotas are sufficient. |
| Cerebras | $5 trial credits | Requires a verified payment method; credits expire after 30 days. Documentation explicitly says there is no permanently free tier. | Short high-throughput evaluation, not a permanent free dependency. |
| Hugging Face Inference Providers | No included credits for Free users in the current pricing documentation | Free accounts must purchase credits or upgrade to PRO to use provider inference. | Model discovery, model-card/licence inspection and downloading open weights; not a dependable free hosted API. |

## Models worth evaluating

### 1. OpenRouter free router

- Router ID: openrouter/free.
- It dynamically selects from currently available free model variants.
- Provider documentation says the router can filter for features such as image understanding, tool calling and structured outputs when the selected model supports them.
- The context window varies by selected model; the provider currently advertises routing to models with up to 200K context.
- The free model pool changes. At the research snapshot it includes model families such as Google Gemma 4, NVIDIA Nemotron variants, Z.ai GLM 5.3 and other providers.
- Because the router may select a different model between requests, it is useful for exploration but less suitable for a long-lived coding-agent session that depends on consistent tool behaviour.

### 2. Groq free plan

The current public rate-limit documentation lists:
- openai/gpt-oss-120b — 10 RPM, 100 RPD, 8K TPM, 200K TPD.
- qwen/qwen3.8-27b — 10 RPM, 100 RPD, 8K TPM, 200K TPD.

Limits can vary by organisation and model. Read the account's live Limits page before integrating. Groq's documentation includes a direct OpenCode integration guide, which makes it a reasonable candidate for a quick adapter trial. Do not infer that every model has identical function-calling behaviour; test the exact model ID with the agent's real tool-call workload.

### 3. Gemini API free tier

Gemini API documentation describes API-key setup and a paid-tier upgrade path. Current rate limits are project- and model-specific; consult the AI Studio Rate Limits page for the actual project. Google's developer forum has stated that not all projects/accounts are eligible for the free tier. Therefore, treat free access as conditional, not guaranteed.

### 4. Qwen open weights

Qwen3-Coder-Next is listed with an Apache-2.0 licence and is designed for coding agents and local development. Its model card describes 80B total parameters with 3B activated parameters. This is a model-weight/licensing fact, not a free hosted API entitlement. Running a model of this size locally is not a realistic assumption for the owner's previously documented 8 GB Windows workstation. Use a hosted inference provider or suitable remote GPU if testing this family.

Qwen3-Coder-30B-A3B-Instruct is another candidate for low-cost hosted evaluation; OpenRouter's model catalogue lists 256K context and pay-as-you-go pricing. It should be treated as paid, not free, unless the exact model page explicitly shows a free variant.

## Recommended evaluation order

1. Start with OpenRouter's free router for broad exploration and to learn which free model families are actually available to the account.
2. Test Groq's exact model IDs for direct coding-agent tool use and OpenCode compatibility; record live quota limits and 429 behaviour.
3. Check Gemini API project eligibility and live quotas in AI Studio before adding it as a fallback.
4. Use Cerebras' trial only for a bounded comparison if the verified payment-method requirement is acceptable; set spend safeguards and do not assume renewal.
5. Keep Hugging Face for model-card, weights and licence research unless a paid inference budget is approved.

## Coding-agent test protocol

Do not choose a provider from model size, context-window claims or public leaderboard position alone. Run the same redacted Promota task set against each exact model ID:

- repository comprehension: explain architecture and cite exact files/lines;
- bug localisation: identify a seeded issue without modifying files;
- patch generation: propose a minimal diff and tests;
- test interpretation: distinguish passing, failing, skipped and unverified;
- tool calling: read files, search, run tests and recover from a failed tool call;
- long-context retrieval: answer questions spread across multiple files;
- instruction adherence: preserve AGENTS.md rules and refuse to claim unrun tests passed.

Score correctness, patch quality, test quality, tool-call success, context retention, latency, rate-limit errors, availability and cost. Record model ID, provider, date, request settings and raw outputs. Do not send secrets, production personal data, payout records or unredacted production evidence to an external model.

## Architecture guidance

- Keep a provider-neutral adapter interface (OpenAI-compatible where supported).
- Pin exact model IDs for reproducible tasks; use dynamic routing only for low-risk experiments.
- Route by task type: repository analysis, code generation, test/debug, documentation and vision.
- Add bounded retries with exponential backoff for 429/5xx; never retry a financial write blindly.
- Enforce per-provider daily budgets, request caps and a global kill switch.
- Log model ID, provider, latency, token usage and error category, but redact prompts that may contain sensitive data.
- Keep human review and repository tests as the release gate. Model output is a proposal, not evidence of correctness.

## Primary sources

- OpenRouter free model router: https://openrouter.ai/openrouter/free/
- OpenRouter rate limits: https://openrouter.ai/docs/api_reference/limits
- OpenRouter pricing: https://openrouter.ai/pricing
- Groq rate limits: https://console.groq.com/docs/rate-limits
- Groq OpenCode integration: https://console.groq.com/docs/opencode
- Gemini API getting started: https://ai.google.dev/gemini-api/docs/get-started
- Gemini API rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
- Cerebras rate limits and trial details: https://inference-docs.cerebras.ai/support/rate-limits
- Cerebras account and billing: https://inference-docs.cerebras.ai/console/account-billing
- Hugging Face Inference Providers pricing: https://huggingface.co/docs/inference-providers/main/pricing
- Qwen3-Coder-Next model card: https://huggingface.co/Qwen/Qwen3-Coder-Next
- Qwen3-Coder-30B-A3B-Instruct model card: https://huggingface.co/Qwen/Qwen3-Coder-30B-A3B-Instruct

**Recheck before use:** quotas, model availability, pricing, provider terms, and model IDs can change without notice. This snapshot is not a guarantee of continued free access.
