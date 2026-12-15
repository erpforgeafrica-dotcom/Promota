# Phone-OTP Entry - Independent Verification (auditor-solo)
Target: https://promota.click/ | 2026-12-15 | Read-only

## Verdicts
- Visitor can request an OTP: **FAIL**
- Visitor can complete sign-in: **FAIL** (OTP verification unreachable)

## Observed vs expected
- **Browser:** Playwright MCP, isolated context `auditor-solo-otp-20261215`, viewport 1440x773. Landed at `/`; clicked `#login-btn`; `#modal` opened (`hidden=false`, display `flex`). Entered `+2348000000000` in `#auth-phone` (`checkValidity()=true`); clicked `#auth-submit` ("Send code").
- **Observed:** modal stayed on the phone step; `#auth-otp-step` remained `hidden`/`display:none`; no status message (`evidence/13-after-submit-dom.json`, `13-after-send-code.png`).
- **Expected:** `POST /api/auth/otp/request` issued and OTP step displayed.
- **Console (only error):** `An invalid form control with name='otp' is not focusable. @ https://promota.click/:1` (`evidence/13-console-errors-after-submit.txt`).
- **Network:** zero `/api/*` requests (`evidence/13-network-api-after-submit.txt` empty). Non-static requests are only initial load/challenge: `GET / => 403`, `POST /hcdn-cgi/jschallenge-validate => 200`. No `POST /api/auth/otp/request` was issued.
- **DOM:** `#auth-phone` and `#auth-otp` share `<form id="auth-form">` (`sameForm=true`). `#auth-otp` is `input type=text name=otp required` (requiredAttr/Prop true, placeholder "4-digit code", autocomplete "one-time-code", maxlength 8), inside `<div id="auth-otp-step" hidden>` (display none, 0x0). After phone entry `form.checkValidity()=false`; the only invalid control is hidden `#auth-otp` ("Please fill out this field."). Native validation blocks submit, so `landing.js`'s submit listener never calls `requestOtp()`. Secondary: `#auth-back` has `hidden=true` but CSS still renders it (318x39).

## API contract probe
`POST https://promota.click/api/auth/otp/request` with `{"phone":"+2348000000000"}` (same-origin fetch, cleared solo landing context, not the UI form): **HTTP 502**, `application/json`, body: `{"error":"could not send the code: termii sms/otp/send: Country Inactive. Contact Administrator to activate country"}` (`evidence/api-probe-inbrowser-solo.json`).

## Failure layer
- Request OTP: **client-side blocker** (hidden required OTP input in the same form). For the probe number, the direct API probe is also **provider-side rejected** (HTTP 502, Termii "Country Inactive").
- Complete sign-in: client-side block prevents reaching the OTP step; OTP verify path was not exercised.

## Other login paths
None found. Modal offers only phone/OTP (Close, Send code, Change number), saying "No password. We send a one-time code by SMS." Landing DOM has no password/magic-link/OAuth controls; `auth.js` exposes only `requestOtp`/`verifyOtp` for passwordless phone auth.

## Probe artifacts / uncertainty
- Shared Playwright MCP had concurrent lanes; UI proof is from the isolated solo context. First in-browser API fetch ran after MCP switched the current tab to `auditor-nova-hci-20261215`; repeated once in solo context with identical 502 (2 actual API requests total). Shell curl failed DNS (HTTP 000; no request reached target).
- Initial Cloudflare 403/challenge preceded the working page (not a defect). No production data created/modified; no SMS/payment/account change.
