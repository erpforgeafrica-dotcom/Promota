# Promota Go-Live Audit - Auditor Nova: HCI & Usability (READ-ONLY)

**Target:** https://promota.click/ | **Viewport:** 390x844 @2x, isMobile, hasTouch, light, en-NG | **Date:** 2026-12-15
**Routes:** `/`, `/blog.html`, `/terms.html`, `/about.html`, `/privacy.html`, `/refund.html`, `/dashboard.html` (unauthenticated only).

## Method
READ-ONLY: no accounts, SMS, payments or writes; zero `/api/**` requests observed (aborted in-browser during non-empty-phone probes). Evidence came from isolated Node `playwright-core` scripts driving system Chrome on fresh temp profiles; shared MCP `playwright` was avoided for lane isolation and `playwright-nova` was not exposed. Playwright `fullPage` captures corrupted emulated colors in this environment, so captures were discarded and replaced with clean viewport screenshots (`diagnostic-fullpage-color-artifact.json`). A legacy PII-tainted screenshot from the shared profile was deleted; evidence keeps only placeholder numbers `0803 000 0000` / `08030000000`.

## Verdicts
| Case | Verdict |
|---|---|
| C1 390x844 overflow, public pages | **PASS** |
| C2 Sign-in/sign-up submit and feedback | **FAIL** |
| C3 Hidden "Change number" visible/tabbable | **FAIL** |
| C4 Mojibake (titles, metadata, body) | **FAIL** |
| C5 Legal-page content layout | **FAIL** |
| C6 Mobile-menu Escape behaviour | **FAIL** |
| C7 Modal focus containment / background inert | **FAIL** |
| C8 Basic accessibility (names, labels, contrast) | **PASS** |
| C9 Tap targets / button typography | Advisory |
| C10 Legal robots meta / CSP console errors | Advisory |
| C11 Authenticated app screens | **BLOCKED / NOT TESTED** |

### Functional FAILs
- **C2 (Critical).** "Send code"/"Create free account" cannot submit. Hidden `#auth-otp` is `required`, so Chrome blocks the form for any phone value: with "080" or "08030000000", `form.checkValidity()=false`, console logs `An invalid form control with name='otp' is not focusable.`, focus stays on `#auth-submit`, `#auth-status` is empty, no toast, no API call. The message `Use a Nigerian number, for example 0803 000 0000 or +234 803 000 0000.` never renders; empty phone yields only `Please fill out this field.` with `aria-invalid` null (`signin-send-invalid.json`, `retake-invalid-blocked.json`, `signin-modal-invalid-send.png`, `signin-modal-blocked-validformat.png`).
- **C3 (High).** `#auth-back` ("Change number") has `hidden=true` but renders 234x39 at y=595 and is tabbable on Sign in and Sign up phone steps; `.btn{display:inline-block}` overrides `[hidden]` (`signin-modal-state.json`, `signup-cta-flow.json`, `signin-modal-390x844.png`, `signup-modal-390x844.png`).
- **C4 (High).** Mojibake in title/og/body: landing 23 body matches (`brands they rate â€” and earn`, `CASH â‚¦`, `â‚¦25,000/campaign`, `Â© 2026 Promota.`), blog 52 (`15 October 2026 Â· 3 min read`), terms 7 (`minimum â‚¦1,000 balance`), about 7, privacy 5, refund 5 (`*-metrics.json`, `static-encoding-report.json`, `landing-390x844-pricing.png`, `terms-390x844-cash.png`).
- **C5 (High).** Terms/privacy/refund lack content layout: `.legal-page`, `.container` and `.legal-*` match zero CSS rules; `main` and `.container` padding `0px`, max-width `none`; h1 at x=0, y=69, w=390; text is flush to viewport edges. About page has `main` padding `76px 22px` (`legal-style-probe.json`, `terms-390x844-top.png`, `privacy-390x844-top.png`, `refund-390x844-top.png`, `about-390x844-top.png`).
- **C6 (Medium).** Escape leaves the mobile menu open on `/` and `/about.html` (`aria-expanded="true"`, `display:flex`) but closes it on `/terms.html` (`clean-interactions.json`, `about-menu.json`, `terms-menu.json`).
- **C7 (Medium).** The `role=dialog aria-modal=true` modal traps no focus: Tab reaches BODY, skip link, brand, Menu, background menu links; Shift+Tab from phone reaches Close then background "Refund". `mainInert=false`, no `aria-hidden` outside; Close/Escape move focus to BODY and leave the menu open behind the overlay (`signin-modal-focus.json`, `clean-interactions.json`, `signin-modal-390x844.png`).

### PASS
- **C1:** all six public routes: `scrollWidth 390 = clientWidth 390`, zero overflowing elements, HTTP 200 (heights landing 10206, blog 14216, terms 4666, privacy 4200, refund 2800, about 1625).
- **C8:** 0 contrast failures across 587 sampled text elements (lowest 5.67:1); 0 unnamed AX controls; 0 unlabelled inputs; one h1 per page; main/nav/footer/skip-link landmarks; menu opens on every page; no failed requests or page errors.

### Advisories (not FAILs)
- **C9:** 60 interactive elements under 44px (43 under 24px): landing 19, blog 13, about 9, privacy 7, refund 7, terms 5; e.g. footer `the Promota blog` 101.9x17, `Menu` 63.4x35, buttons 39px high with 13.3333px text (invalid `.btn` font shorthand). Close precedes the "Sign in" title.
- **C10:** terms/privacy/refund use `meta robots noindex,nofollow` and each logs one CSP error for the skip-link inline style (no visual effect); their menu lists only Home/Privacy/Refund.

### Blocked / not tested
- **C11:** authenticated dashboard, campaign list, forms and report screens were unreachable (no credentials, sign-in blocked by C2, OTP must not be triggered); only the unauthenticated `/dashboard.html` gate was captured (`dashboard-unauth-390x844.png`, `unauth-dashboard-probe.json`).

**Lane verdict: FAIL** - 6 functional/accessibility defects, 2 passes, 1 blocked area. Full measurements are in `report.json`; all evidence and hashes are listed in `manifest.sha256`.