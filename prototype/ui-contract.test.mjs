#!/usr/bin/env node
/**
 * ui-contract.test.mjs — static/DOM-free contract proof for the prototype UI.
 *
 * Renders every tab with the pure view module and checks:
 *   - every <button> has a data-action handled by the engine;
 *   - every disabled button has a non-empty visible reason and aria link;
 *   - all supported actions are reachable from at least one rendered button;
 *   - DEMO and NOT CONFIGURED labels are always present;
 *   - user input is HTML-escaped;
 *   - index.html/CSS stay CSP-safe, mobile-friendly and network-free.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createInitialState, applyAction, SUPPORTED_ACTIONS, TABS, EVIDENCE_STATES,
} from './engine.mjs';
import { renderApp, button, escapeHtml } from './view.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const check = (label, ok, detail) => {
  console.log(ok ? `  PASS  ${label}` : `  FAIL  ${label}${detail ? `\n          -> ${detail}` : ''}`);
  if (ok) pass++; else fail++;
};
const tagAttr = (tag, name) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
};

function allButtonTags(html) {
  return [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
}

function validateHtml(html, label) {
  const buttons = allButtonTags(html);
  let ok = buttons.length > 0;
  const problems = [];
  for (const tag of buttons) {
    const action = tagAttr(tag, 'data-action');
    if (!action || !SUPPORTED_ACTIONS.includes(action)) {
      ok = false;
      problems.push(`unwired button: ${tag}`);
    }
    if (/\sdisabled(?:\s|>|=)/.test(tag)) {
      const described = tagAttr(tag, 'aria-describedby');
      if (!described) { ok = false; problems.push(`disabled without aria-describedby: ${tag}`); continue; }
      const reasonMatch = new RegExp(`id="${described}"[^>]*>([^<]+)<`).exec(html);
      if (!reasonMatch || !/^Disabled: .+/.test(reasonMatch[1].trim())) {
        ok = false;
        problems.push(`disabled button missing visible reason: ${tag}`);
      }
    }
  }
  if (/<script\b/i.test(html)) { ok = false; problems.push('inline <script> found'); }
  if (/\son[a-z]+\s*=/i.test(html.replace(/<button\b[^>]*>/g, ''))) { ok = false; problems.push('inline event handler found'); }
  if (/\sstyle\s*=/i.test(html)) { ok = false; problems.push('inline style attribute found'); }
  const openButtons = (html.match(/<button\b/g) || []).length;
  const actions = (html.match(/data-action="/g) || []).length;
  if (openButtons !== actions) { ok = false; problems.push(`${openButtons} buttons vs ${actions} data-action attrs`); }
  check(`${label}: ${buttons.length} buttons all wired or disabled with visible reason`, ok, problems.slice(0, 3).join(' | '));
  return buttons;
}

let s = createInitialState();

/* --------------------------------------------------------- every tab render */
{
  const seenActions = new Set();
  for (const tab of TABS) {
    s = applyAction(s, 'set-tab', { value: tab });
    const html = renderApp(s);
    check(`${tab}: renders main landmark and non-trivial content`, html.includes('id="main-content"') && html.length > 1500, `len=${html.length}`);
    check(`${tab}: carries DEMO and NOT CONFIGURED labels`,
      html.includes('badge-demo">DEMO') && /NOT CONFIGURED/.test(html));
    const tags = validateHtml(html, tab);
    for (const tag of tags) seenActions.add(tagAttr(tag, 'data-action'));
    for (const m of html.matchAll(/data-change-action="([^"]+)"/g)) {
      check(`${tab}: change action "${m[1]}" is handled by the engine`, SUPPORTED_ACTIONS.includes(m[1]));
      seenActions.add(m[1]);
    }
  }

  // Proposal-dependent buttons only appear after a proposal exists.
  s = applyAction(s, 'set-tab', { value: 'assistant' });
  let proposed = applyAction(s, 'propose-tool', { tool: 'create_media_job', prompt: 'Make a demo thumbnail' });
  const assistantHtml = renderApp(proposed);
  const proposalButtons = validateHtml(assistantHtml, 'assistant-with-proposal');
  for (const tag of proposalButtons) seenActions.add(tagAttr(tag, 'data-action'));
  // Disabled reasons must be shown for the unapproved approval-required proposal.
  check('assistant proposal shows both approval and execute buttons with disabled reasons',
    assistantHtml.includes('data-action="approve-proposal"') && assistantHtml.includes('data-action="execute-proposal"')
    && /Second-person approval is required/.test(assistantHtml) && /Switch to the Reviewer role to approve/.test(assistantHtml));
  check('proposal actions are wired in the rendered proposal view', proposalButtons.length >= 3);

  const missing = SUPPORTED_ACTIONS.filter((a) => !seenActions.has(a));
  check(`every supported action is exposed by at least one rendered button (${SUPPORTED_ACTIONS.length} actions)`,
    missing.length === 0, `not rendered: ${missing.join(', ')}`);

  // Make sure the negotiated action set has no dead engine entries.
  check('renderer never emits an action the engine cannot handle',
    [...seenActions].every((a) => SUPPORTED_ACTIONS.includes(a)));
}

/* -------------------------------------------------- helper validation rules */
{
  let threwMissingReason = false;
  try { button('Broken', 'set-tab', { disabled: true, reason: '   ' }); } catch { threwMissingReason = true; }
  check('button() refuses a disabled button without a reason', threwMissingReason);
  let threwBadAction = false;
  try { button('Broken', 'no-such-action'); } catch { threwBadAction = true; }
  check('button() refuses an unsupported action', threwBadAction);
  const good = button('Do it', 'set-tab', { disabled: true, reason: 'Because this is a test' });
  check('button() emits disabled + aria-describedby + visible reason text',
    /disabled aria-describedby="reason-\d+"/.test(good) && /id="reason-\d+">Disabled: Because this is a test/.test(good), good);
  const active = button('Do it', 'set-tab', { value: 'ops' });
  check('enabled button is not disabled and carries its data-value', !/\sdisabled/.test(active) && active.includes('data-value="ops"'), active);
}

/* ------------------------------------------- role-dependent disabled reasons */
{
  let base = createInitialState();
  base = applyAction(base, 'set-tab', { value: 'content' });
  const ownerHtml = renderApp(base);
  const approveOwnerTag = allButtonTags(ownerHtml).find((t) => t.includes('data-action="approve-content"'));
  check('Owner sees Approve disabled with a role reason', Boolean(approveOwnerTag) && /\sdisabled/.test(approveOwnerTag)
    && /Only the Reviewer role can approve content/.test(ownerHtml));

  let reviewer = applyAction(base, 'set-role', { role: 'reviewer' });
  const reviewerHtml = renderApp(reviewer);
  const approveReviewerTag = allButtonTags(reviewerHtml).find((t) => t.includes('data-action="approve-content"'));
  check('Reviewer sees Approve enabled', Boolean(approveReviewerTag) && !/\sdisabled/.test(approveReviewerTag), approveReviewerTag);

  // Growth: check-in disabled same day, enabled after advancing the day.
  let growth = createInitialState();
  growth = applyAction(growth, 'set-tab', { value: 'growth' });
  growth = applyAction(growth, 'set-role', { role: 'promoter' });
  growth = applyAction(growth, 'checkin');
  const day1 = renderApp(growth);
  check('check-in is disabled with a Lagos-day reason after checking in',
    /data-action="checkin"[^>]*disabled/.test(day1) && /Already checked in for 2026-12-24/.test(day1));
  const day2 = applyAction(growth, 'advance-demo-day');
  const day2Html = renderApp(day2);
  const checkinTag = allButtonTags(day2Html).find((t) => t.includes('data-action="checkin"'));
  check('advancing the demo day re-enables check-in', Boolean(checkinTag) && !/\sdisabled/.test(checkinTag), checkinTag);

  // Rewards: unresolved state disables retry; settled disables simulation.
  let r = createInitialState();
  r = applyAction(r, 'fund-escrow', { amount: '1000000' });
  r = applyAction(r, 'set-role', { role: 'reviewer' });
  r = applyAction(r, 'approve-content', { value: 'content-v1' });
  r = applyAction(r, 'set-role', { role: 'owner' });
  r = applyAction(r, 'launch-campaign');
  r = applyAction(r, 'assign-task');
  r = applyAction(r, 'set-role', { role: 'promoter' });
  r = applyAction(r, 'submit-proof', { url: 'https://instagram.com/p/demo' });
  r = applyAction(r, 'set-role', { role: 'reviewer' });
  r = applyAction(r, 'verify-task');
  r = applyAction(r, 'set-role', { role: 'owner' });
  r = applyAction(r, 'create-reward-intent');
  r = applyAction(r, 'select-reward-method', { value: 'cash' });
  r = applyAction(r, 'simulate-outcome', { value: 'unknown' });
  r = applyAction(r, 'set-tab', { value: 'rewards' });
  const unknownHtml = renderApp(r);
  const dispatchTag = allButtonTags(unknownHtml).find((t) => t.includes('data-action="dispatch-reward"'));
  const simulateTag = allButtonTags(unknownHtml).find((t) => t.includes('data-action="simulate-outcome"'));
  check('UNKNOWN outcome disables retry and new attempts with reasons',
    /\sdisabled/.test(dispatchTag) && /no retry and no fallback provider/.test(unknownHtml)
    && /\sdisabled/.test(simulateTag) && /unresolved — reconcile before any new attempt/.test(unknownHtml));
  check('UNKNOWN outcome leaves reconciliation enabled',
    !/\sdisabled/.test(allButtonTags(unknownHtml).find((t) => t.includes('data-action="reconcile-reward"'))));

  let settled = applyAction(r, 'reconcile-reward', { value: 'settled' });
  const settledHtml = renderApp(settled);
  check('SETTLED reward disables new attempts and reports immutability',
    /A settled reward is immutable/.test(settledHtml) && /Outcome unresolved or settled/.test(settledHtml));
  validateHtml(settledHtml, 'rewards-settled');

  // Raffle buttons always disabled with reasons.
  const growthHtml = renderApp(applyAction(createInitialState(), 'set-tab', { value: 'growth' }));
  check('draw ticket and paid ticket buttons are disabled with policy reasons',
    /data-action="grant-raffle-ticket"[^>]*disabled/.test(growthHtml)
    && /promotional_draws flag is off pending legal review/.test(growthHtml)
    && /data-action="buy-raffle-ticket"[^>]*disabled/.test(growthHtml)
    && /Paid raffle tickets are not supported/.test(growthHtml));
}

/* ------------------------------------------------------------ HTML escaping */
{
  let n = createInitialState();
  n = applyAction(n, 'set-tab', { value: 'content' });
  n = applyAction(n, 'add-content-version', { body: '<script>alert("x")</script> & <img src=x onerror=alert(1)>' });
  const contentHtml = renderApp(n);
  check('content body is HTML-escaped', !contentHtml.includes('<script>alert("x")') && contentHtml.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
  check('escapeHtml covers quotes and apostrophes', escapeHtml(`<'">`) === '&lt;&#39;&quot;&gt;');

  let a = createInitialState();
  a = applyAction(a, 'set-tab', { value: 'assistant' });
  a = applyAction(a, 'propose-tool', { tool: 'draft_content', prompt: '"><img src=x onerror=alert(1)>' });
  const assistantHtml = renderApp(a);
  check('assistant prompt is HTML-escaped', !assistantHtml.includes('<img src=x onerror=alert(1)>') && assistantHtml.includes('&lt;img src=x'));
}

/* ------------------------------------------- shell files and CSP-safe shape */
{
  const html = readFileSync(join(DIR, 'index.html'), 'utf8');
  const css = readFileSync(join(DIR, 'styles.css'), 'utf8');
  const app = readFileSync(join(DIR, 'app.mjs'), 'utf8');
  const serve = readFileSync(join(DIR, '..', 'scripts', 'serve-prototype.mjs'), 'utf8');

  check('index.html has no inline script or style and loads local module assets',
    !/<script(?![^>]*\bsrc=)/i.test(html) && !/\sstyle\s*=/i.test(html)
    && html.includes('href="./styles.css"') && html.includes('src="./app.mjs"')
    && !/https?:\/\//i.test(html));
  check('index.html has viewport, language, title and skip link',
    html.includes('name="viewport"') && html.includes('lang="en"') && html.includes('<title>') && html.includes('skip-link'));
  for (const file of ['index.html', 'styles.css', 'app.mjs', 'engine.mjs', 'view.mjs', 'favicon.svg']) {
    check(`prototype/${file} exists and is non-empty`, existsSync(join(DIR, file)) && readFileSync(join(DIR, file), 'utf8').length > 100);
  }
  check('app.mjs performs no network calls', !/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/.test(app));
  check('serve script binds loopback only and sends strict CSP',
    serve.includes("HOST = '127.0.0.1'") && serve.includes("connect-src 'none'") && serve.includes("script-src 'self'"));
  const cssWithoutMediaQueries = css.replace(/@media[^{]+\{/g, '{');
  check('CSS supports mobile 390px layout without fixed wide content',
    /@media \(max-width: 430px\)/.test(css) && css.includes('overflow-x: hidden')
    && css.includes('overflow-wrap: anywhere') && !/min-width:\s*[4-9]\d\dpx/.test(cssWithoutMediaQueries));
  check('CSS provides visible focus, 44px targets and disabled reasons',
    css.includes(':focus-visible') && css.includes('min-height: 44px') && css.includes('.reason'));
  check('all six evidence states are surfaced in the prototype UI',
    EVIDENCE_STATES.every((state) => renderApp(applyAction(createInitialState(), 'set-tab', { value: 'ops' })).includes(state)));
}

console.log(`\n  ${pass} PASS, ${fail} FAIL`);
if (fail > 0) process.exit(1);
