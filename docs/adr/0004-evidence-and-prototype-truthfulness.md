# ADR 0004 — Evidence states and the labelled reference prototype

- **Date:** 2026-12-24
- **Status:** Accepted

## Decision

1. **Evidence vocabulary is fixed:** `VERIFIED`, `PARTIALLY_VERIFIED`, `UNVERIFIED`, `BLOCKED`, `FAILED`, `STALE`. A claim is only `VERIFIED` when a command was run and its output observed. Unrun live checks are `UNVERIFIED` with a named venue; pending owner decisions are `BLOCKED`; superseded documents are `STALE`.
2. **The prototype is isolated and explicitly labelled.**
   - It lives under `prototype/` with a dedicated loopback server (`scripts/serve-prototype.mjs`, `npm run prototype`, port 8090 by default) and does **not** touch `apps/web`, `server.mjs`, the API, Supabase or any provider.
   - It has no dependencies and no build step: pure state machine (`engine.mjs`), pure HTML renderer (`view.mjs`), thin browser glue (`app.mjs`), vanilla CSS.
   - `DEMO` and `NOT CONFIGURED` labels are always visible; simulated provider callbacks are marked `simulated: true` and the flag-off draw/paid-ticket controls are disabled with reasons.
   - Every visible `<button>` carries a handled `data-action`; every disabled button carries a visible reason and `aria-describedby`. This is enforced by `prototype/ui-contract.test.mjs` (73 PASS) against rendered HTML for every tab and state.
   - User input is HTML-escaped; no inline scripts/styles; CSP on the preview server sets `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `connect-src 'none'`.
   - The prototype does not publish a fake commitment hash: while `promotional_draws_enabled` is off it states that the commitment would be `sha256(seed)` when a draw opens.
3. **Prototype behaviour mirrors the SQL guardrails** without duplicating business rules into production code: escrow-before-live, approval-before-publication, evidence URL, independent verification, one reward per source, no retry/fallback while ambiguous, method lock, reserve overdraft block, funded prize reserve, 30/70 + 20/80 rounding, Lagos-day check-in, 20-referral cap, assistant allow-list and maker-checker. `prototype/engine.test.mjs` (113 PASS) proves these transitions.
4. **No claim of production delivery.** README/STATUS state clearly that migrations `0021`–`0028` are not applied to live Supabase, no provider is configured and no deployment or push to `main` happened on this branch.

## Consequences

- The prototype is a reviewer-facing, runnable artefact and a contract test target; it is not shipped in the production container (Dockerfile does not copy `prototype/`).
- Any future change to the prototype must keep `npm run prototype:test` green; any change to production rules must update both SQL tests and prototype engine/contract tests where relevant.
