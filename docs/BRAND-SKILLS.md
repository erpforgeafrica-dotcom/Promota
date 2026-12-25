# Brand-skill provenance — what was adopted, from where, on what terms

**Date:** 2026-10-02. **Rule applied:** no third-party skill *code* is executed without review.
What follows is method adoption with sources, not installation.

## Read and applied (local files, opened in full or in defining part)

| Skill | Path | Adopted |
|---|---|---|
| canvas-design | `C:\Users\pc\.agents\skills\canvas-design\SKILL.md` | Philosophy-first visual method (§1–80 read): story → visual brief → artifacts. Used for the logo concept. |
| copywriting | `C:\Users\pc\.agents\skills\copywriting\SKILL.md` | Clarity/benefits/specificity/customer-language + style rules incl. honesty rule (§1–80 read). Used for voice §5 and all page copy. |
| marketing-psychology | `C:\Users\pc\.agents\skills\marketing-psychology\SKILL.md` | JTBD, inversion, theory of constraints (§1–80 read). Used for voice §5 and the failure-inversion list. |

## Read via catalog, method adopted, code NOT installed

| Source | URL | Accessed | Adopted | Not adopted |
|---|---|---|---|---|
| cofoundy/brand-skills (10★) | https://github.com/cofoundy/brand-skills | 2026-10-02 | Naming pipeline (metaphor → 30–50 candidates → prior-art + availability → vetted finalists); brand package shape (`brand.yaml` + folder as SSOT); story-before-identity order | No code installed; prior-art done via web search, not their scripts |
| aiagentskills/skills → applying-brand-guidelines (repo 31k★, Anthropic) | https://github.com/aiagentskills/skills/tree/main/skills/applying-brand-guidelines | 2026-10-02 | Token discipline + contrast-gated application | SKILL.md fetch timed out; `apply_brand.py`/`validate_brand.py` NOT fetched, NOT run. Our contrast discipline (measured pairs, gate-enforced) already meets the same bar. Recorded as catalog-level, not adopted. |
| magnus919/agent-skills → brand-designer (MIT) | https://github.com/magnus919/agent-skills/blob/main/brand-designer/SKILL.md | 2026-10-02 | 7-template structure (strategy, visual-id, voice, application, governance, asset-inventory, brand-card) mirrored in BRAND.md §§1–7 | Image-generation backend required — unavailable on host. No install. |
| 45ck/repo-branding-skill (MIT) | https://github.com/45ck/repo-branding-skill | 2026-10-02 | `assets/DESIGN_BRIEF.json` + theme-aware README `<picture>` banner pattern | Gemini image generation required — no verified backend. No install. |
| bergside/awesome-design-skills (2.5k★, MIT) | https://github.com/bergside/awesome-design-skills | 2026-10-02 | Registry noted as future UI-direction reference | Nothing pulled. Local design skills already cover this. |
| DTM-repo/skills ron-draper | https://github.com/DTM-repo/skills | 2026-10-02 | Kernel-finding interview spirit (already practiced in our audit) | Plugin infra not present. No install. |
| yuvrajangadsingh/brand-skills | https://github.com/yuvrajangadsingh/brand-skills | 2026-10-02 | Nothing — snapshots of other companies' brands; we create original | — |

## Prior-art searches (naming), all 2026-10-02

HustleBridge (taken), NaijaBridge (taken), NaijaVoice (taken), NaijaStage (crowded),
Aiki (taken ×3 in Lagos), WakaWorks (taken), PromoteNaija (taken), GigNaija (taken ×3),
OwoWorks (clear — see BRAND.md §1 for the bench).

Trademark, CAC and domain availability remain UNVERIFIED and are recorded as blockers,
not assumed. A web search is not a clearance search.

## 2026-12-25 — release-pass skill adoption (owner-requested)

**Rule applied:** same as 2026-10-02 — repositories fetched and read, methods
adopted, no third-party skill code executed. Fetch venue: shallow clones in a
scratch directory outside the repo (not shipped).

| Source | URL | Read | Adopted | Not adopted |
|---|---|---|---|---|
| obra/superpowers | https://github.com/obra/superpowers | `verification-before-completion`, `systematic-debugging` SKILL.md in full | Evidence-before-claims gate (fresh command output before any "done"); root-cause-first debugging with red-green regression proof | Plugin install, hooks, worktree automation (repo already has its own release procedure) |
| mattpocock/skills | https://github.com/mattpocock/skills | `engineering/code-review` SKILL.md in full; catalogue of 39 skills | Two-axis release review (Standards vs Spec) run as independent passes, mirroring `promota-release-gate`'s two-pass rule | TS-specific skills (repo is vanilla JS, zero deps), tracker integration |
| multica-ai/andrej-karpathy-skills | https://github.com/multica-ai/andrej-karpathy-skills | `CLAUDE.md` in full | Think-before-coding, simplicity-first, surgical changes, goal-driven verification — already the house rules in `AGENTS.md`; reinforces them | Nothing to install (single guidelines file) |
| DietrichGebert/ponytail | https://github.com/dietrichgebert/ponytail | `skills/ponytail/SKILL.md` in full | Smallest-complete-change ladder (reuse → stdlib → installed dep → minimum code); fix root cause once in shared code; non-trivial logic ships a check; never cut validation/security/a11y | Band/telemetry UI, persistent mode commands |
| affaan-m/ECC (formerly everything-claude-code) | https://github.com/affaan-m/ECC | `skills/security-review` and `skills/codebase-onboarding` SKILL.md | Security checklist adapted to this stack: secrets incl. git-history scan, input validation, PostgREST filter injection, RLS column grants, CSP, CSRF/SameSite/Fetch-Metadata, rate limiting, error/log redaction, pre-deploy checklist | Framework-specific code (zod/DOMpurify/express/Solana — repo is zero-dependency vanilla Node), the other 300+ skills not relevant to this pass |
| AgriciDaniel/claude-seo (the free "Claude SEO" skill promoted by Julian Goldie SEO; no Goldie attribution found inside the repo — matched via his 2026-10-03 article and video coverage, attribution UNVERIFIED) | https://github.com/AgriciDaniel/claude-seo | `skills/seo-audit` SKILL.md (defining part); sub-skill catalogue | Fetch-once corpus, technical/content/schema/sitemap/visual audit categories, verified-facts honesty gate (no invented ratings/counts), evidence-cited findings with effort/impact prioritisation | Their Python scripts and paid-API extensions (DataForSEO, GSC, Matomo) — not run; the repo's own `scripts/checkSite.mjs` + live probes are the venue |

"Julian Goldie SEO" and "ECC" were resolved by web search on 2026-12-25:
Goldie's own Agent OS is not public (paid community only); the free SEO skill
his article/videos point to is `claude-seo`. "ponytail" resolved to
DietrichGebert/ponytail. Ambiguity is recorded, not hidden.
