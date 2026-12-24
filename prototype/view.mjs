/**
 * view.mjs — pure HTML renderer for the reference prototype.
 *
 * No DOM access: renderApp(state) returns an HTML string. Every <button> is
 * produced by button(), which throws if the action is not handled by the
 * engine or if a disabled button lacks a visible reason. That makes the
 * "every button works or is disabled with a reason" rule a build-time check
 * in prototype/ui-contract.test.mjs.
 */
import {
  TABS, TAB_LABELS, ROLES, ROLE_LABELS, EVIDENCE_STATES, CREATOR_POLICY, GROWTH_POLICY,
  ALLOWED_TOOLS, APPROVAL_REQUIRED_TOOLS, FORBIDDEN_TOOLS, SUPPORTED_ACTIONS,
  formatNaira, computeCreatorSplit, creatorTotals,
} from './engine.mjs';

let reasonSeq = 0;

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function button(label, action, { disabled = false, reason = '', value = '', variant = '' } = {}) {
  if (!SUPPORTED_ACTIONS.includes(action)) {
    throw new Error(`button "${label}" uses unsupported action "${action}"`);
  }
  if (disabled && !String(reason).trim()) {
    throw new Error(`disabled button "${label}" (${action}) has no reason`);
  }
  const id = `reason-${++reasonSeq}`;
  const classes = ['btn', variant].filter(Boolean).join(' ');
  const valueAttr = value !== '' && value !== undefined && value !== null ? ` data-value="${escapeHtml(value)}"` : '';
  const disabledAttr = disabled ? ` disabled aria-describedby="${id}"` : '';
  const reasonHtml = disabled ? `<span class="reason" id="${id}">Disabled: ${escapeHtml(reason)}</span>` : '';
  return `<span class="btn-wrap"><button type="button" class="${classes}" data-action="${action}"${valueAttr}${disabledAttr}>${escapeHtml(label)}</button>${reasonHtml}</span>`;
}

const badge = (text, tone = 'neutral') => `<span class="badge badge-${tone}">${escapeHtml(text)}</span>`;
const fieldId = (name) => `f-${name}`;

function textInput(name, label, { type = 'text', placeholder = '', hint = '' } = {}) {
  const id = fieldId(name);
  return `<div class="field"><label for="${id}">${escapeHtml(label)}</label>
    <input id="${id}" data-input="${name}" type="${type}" placeholder="${escapeHtml(placeholder)}" autocomplete="off">
    ${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</div>`;
}

function textArea(name, label, { placeholder = '', hint = '' } = {}) {
  const id = fieldId(name);
  return `<div class="field"><label for="${id}">${escapeHtml(label)}</label>
    <textarea id="${id}" data-input="${name}" rows="2" placeholder="${escapeHtml(placeholder)}"></textarea>
    ${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</div>`;
}

function selectField(name, label, options, selected, attrs = '') {
  const id = fieldId(name);
  return `<div class="field"><label for="${id}">${escapeHtml(label)}</label>
    <select id="${id}" data-input="${name}" ${attrs}>
      ${options.map((o) => `<option value="${escapeHtml(o.value)}"${o.value === selected ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
    </select></div>`;
}

const card = (title, body, tone = '') => `<section class="card ${tone}">${title ? `<h3>${escapeHtml(title)}</h3>` : ''}${body}</section>`;
const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
const stateBadge = (state) => badge(state, /^(live|approved|verified|settled|success|reserved|configured)$/i.test(state) ? 'ok'
  : /^(blocked|denied|failed|rejected|unresolved|unknown|requires_review)$/i.test(state) ? 'bad'
  : /^(unverified|pending|processing|awaiting|draft|disabled|not_configured|superseded)/i.test(state) ? 'warn' : 'neutral');

/* ---------------------------------------------------------------- sections */

function header(state) {
  const roleOptions = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
  return `<header class="topbar">
    <div>
      <h1>Promota Managed Promotions</h1>
      <p class="sub">Reference prototype — repository patterns, local demo state only</p>
    </div>
    <div class="top-badges" aria-label="Prototype status">
      ${badge('DEMO', 'demo')}
      ${badge('ALL PROVIDERS NOT CONFIGURED', 'warn')}
    </div>
  </header>
  <div class="toolbar">
    ${selectField('role', 'Active role (demo)', roleOptions, state.role, 'data-change-action="set-role"')}
    <div class="toolbar-actions">${button('Reset demo data', 'reset-demo')}</div>
  </div>
  <nav class="tabs" aria-label="Prototype sections">
    ${TABS.map((tab) => `<button type="button" class="tab${state.tab === tab ? ' active' : ''}" data-action="set-tab" data-value="${tab}"${state.tab === tab ? ' aria-current="page"' : ''}>${escapeHtml(TAB_LABELS[tab])}</button>`).join('')}
  </nav>`;
}

function noticeBar(state) {
  if (!state.notice) return '';
  return `<div class="notice notice-${escapeHtml(state.notice.kind)}" role="status" aria-live="polite">
    <span>${escapeHtml(state.notice.text)}</span>
    ${button('Dismiss', 'dismiss-notice', { variant: 'small' })}
  </div>`;
}

function overview(state) {
  const c = state.campaign;
  const approved = state.contentVersions.find((v) => v.status === 'approved');
  const reward = state.reward;
  return `${card('What this is', `
      <p>This isolated, zero-dependency prototype shows the Promota managed-promotions flow the
      migrations enforce. It never calls a provider, never moves money and never publishes a real post.
      Controls labelled <strong>DEMO</strong> simulate local events; provider failures are shown as
      <strong>NOT CONFIGURED</strong>.</p>
      <p class="muted">Evidence states used: ${EVIDENCE_STATES.map((s) => stateBadge(s)).join(' ')}</p>`)}
    ${card('Demo flow at a glance', kv([
      ['Campaign', `${escapeHtml(c.title)} ${stateBadge(c.state)}`],
      ['Escrow (demo)', `${escapeHtml(formatNaira(c.escrowMinor))} of ${escapeHtml(formatNaira(c.budgetMinor))}`],
      ['Content', approved ? `Approved v${approved.versionNo}` : 'No approved version'],
      ['Task', `${escapeHtml(state.tasks[0].title)} ${stateBadge(state.tasks[0].state)}`],
      ['Reward', reward ? `${escapeHtml(formatNaira(reward.amountMinor))} ${stateBadge(reward.state)}` : 'No reward intent yet'],
      ['Creator share policy', '30% original / 20% disclosed commissioned (Promota 70% / 80%)'],
      ['Live integrations', `${badge('UNVERIFIED', 'warn')} ${badge('BLOCKED', 'bad')}`],
    ]))}
    ${card('Provider readiness (fail closed)', `<div class="provider-grid">${state.providers.map((p) => `
      <div class="provider ${p.label === 'NOT CONFIGURED' ? 'off' : 'on'}">
        <div><strong>${escapeHtml(p.name)}</strong><br><small>${escapeHtml(p.group)} — missing ${escapeHtml(p.missing)}</small></div>
        ${badge(p.label, 'warn')}
      </div>`).join('')}</div>
      <p class="muted">No provider request is attempted while a provider is NOT CONFIGURED.</p>`)}
    ${card('Suggested demo path', `<ol class="steps">
      <li><strong>Campaigns:</strong> fund demo escrow.</li>
      <li><strong>Content:</strong> switch role to Reviewer, approve a version, then publish as Owner.</li>
      <li><strong>Tasks:</strong> as Owner launch and assign; as Promoter submit a public URL; as Reviewer verify.</li>
      <li><strong>Rewards:</strong> reserve one reward intent, choose a method, try dispatch (fails closed), then use DEMO callbacks and reconciliation.</li>
      <li><strong>Creator:</strong> book receipts at 30/70 and 20/80 and check kobo rounding.</li>
      <li><strong>Growth &amp; Draws:</strong> check in, advance the demo day, hit the 20-referral cap, confirm paid tickets and draws are disabled.</li>
      <li><strong>Assistant:</strong> propose an allow-listed tool and a forbidden one; approve with a different person; execution fails closed.</li>
    </ol>`)}`;
}

function campaigns(state) {
  const c = state.campaign;
  const approved = state.contentVersions.find((v) => v.status === 'approved');
  const launchReasons = [];
  if (!['owner', 'admin'].includes(state.role)) launchReasons.push('Switch to the Owner or Admin/Finance role to launch.');
  if (c.state === 'live') launchReasons.push('The campaign is already live.');
  if (c.escrowMinor <= 0) launchReasons.push('Fund campaign escrow first (escrow-before-live gate).');
  if (!approved) launchReasons.push('Approve a content version first.');
  return `${card('Campaign state', kv([
      ['Title', escapeHtml(c.title)],
      ['State', stateBadge(c.state)],
      ['Budget', escapeHtml(formatNaira(c.budgetMinor))],
      ['Escrow funded (demo)', escapeHtml(formatNaira(c.escrowMinor))],
      ['Content approval', approved ? `v${approved.versionNo} approved` : stateBadge('pending')],
    ]) + `<p class="muted">Migrations 0022/0028: campaign launch requires funded escrow and an approved content version; no overdraft.</p>`)}
    ${card('Fund demo escrow', `<div data-form="campaign">
      ${textInput('amount', 'Amount in kobo (demo only, no transfer)', { placeholder: '1000000', hint: 'Positive whole kobo; cannot exceed remaining demo budget.' })}
      <div class="actions">${button('Fund escrow (DEMO)', 'fund-escrow', { variant: 'primary' })}</div>
    </div>`, 'form-card')}
    ${card('Launch campaign', `<div class="actions">
      ${button('Launch campaign', 'launch-campaign', { disabled: launchReasons.length > 0, reason: launchReasons[0] || '', variant: 'primary' })}
    </div>
    <p class="muted">State path: draft → live. Launch is local demo state; it does not touch a live database.</p>`)}`;
}

function content(state) {
  const c = state.campaign;
  const canReview = state.role === 'reviewer';
  const approved = state.contentVersions.find((v) => v.status === 'approved');
  const publishReasons = [];
  if (!['owner', 'admin'].includes(state.role)) publishReasons.push('Switch to the Owner or Admin/Finance role to publish.');
  if (!approved) publishReasons.push('No approved content version yet — approve one as Reviewer.');
  if (c.escrowMinor <= 0) publishReasons.push('Fund the campaign escrow before publication.');
  const versions = state.contentVersions.map((v) => {
    const approveReason = v.status === 'approved' ? 'This version is already approved.'
      : !canReview ? 'Only the Reviewer role can approve content.' : '';
    const rejectReason = v.status === 'rejected' ? 'This version is already rejected.'
      : !canReview ? 'Only the Reviewer role can reject content.' : '';
    return `<article class="item">
      <div class="item-head">
        <div><strong>v${v.versionNo} — ${escapeHtml(v.title)}</strong> ${stateBadge(v.status)}</div>
        <div class="actions">
          ${button('Approve', 'approve-content', { value: v.id, disabled: Boolean(approveReason), reason: approveReason, variant: 'primary' })}
          ${button('Reject', 'reject-content', { value: v.id, disabled: Boolean(rejectReason), reason: rejectReason })}
        </div>
      </div>
      <p class="body-text">${escapeHtml(v.body)}</p>
      ${v.rejectionReason ? `<p class="error-text">Rejection reason: ${escapeHtml(v.rejectionReason)}</p>` : ''}
    </article>`;
  }).join('');
  return `${card('Content versions', `<div data-form="content">
      ${versions || '<p class="muted">No content versions yet.</p>'}
      <hr>
      ${textArea('body', 'New draft content version', { placeholder: 'Write the caption or script…', hint: 'New versions start as draft; only a Reviewer can approve.' })}
      ${textInput('reason', 'Rejection reason (required when rejecting)', { placeholder: 'Why is this version rejected?' })}
      <div class="actions">${button('Add draft version', 'add-content-version', { variant: 'primary' })}</div>
    </div>`, 'form-card')}
    ${card('Publication gate', `<div class="actions">
      ${button('Publish approved version (DEMO)', 'publish-content', { disabled: publishReasons.length > 0, reason: publishReasons[0] || '', variant: 'primary' })}
    </div>
    <p class="muted">Database trigger 0022 refuses a publication whose content version is not approved. Demo publications are local and UNVERIFIED.</p>
    ${state.publications.length ? `<ul class="plain">${state.publications.map((p) => `<li>${escapeHtml(p.id)} · ${escapeHtml(p.platform)} · ${escapeHtml(p.publishedAt)} · ${stateBadge(p.evidenceState)} <em>DEMO — no external post</em></li>`).join('')}</ul>` : '<p class="muted">Nothing published yet.</p>'}`)}`;
}

function tasks(state) {
  const t = state.tasks[0];
  const c = state.campaign;
  const assignReason = !['owner', 'admin'].includes(state.role) ? 'Switch to Owner or Admin/Finance to assign.'
    : c.state !== 'live' ? 'Launch the campaign before assigning promoters.'
    : t.state !== 'draft' ? `Task is already ${t.state}.` : '';
  const submitReason = state.role !== 'promoter' ? 'Switch to the Promoter role to submit proof.'
    : t.state !== 'assigned' ? `Submission requires an assigned task (task is ${t.state}).` : '';
  const reviewBlocked = state.role !== 'reviewer' ? 'Only the Reviewer role can review submissions — a promoter cannot verify their own work.'
    : t.state !== 'submitted' ? `Only submitted tasks can be reviewed (task is ${t.state}).` : '';
  return `${card('Promotion task', `<div data-form="tasks">
      ${kv([
        ['Task', escapeHtml(t.title)],
        ['State', stateBadge(t.state)],
        ['Reward', escapeHtml(formatNaira(t.rewardMinor))],
        ['Assigned to', t.assignedTo ? escapeHtml(t.assignedTo) : '—'],
        ['Proof URL', t.submission ? escapeHtml(t.submission.url) : '—'],
        ['Verification', t.verifications.length ? 'Verified by an independent reviewer' : 'Not verified'],
      ])}
      ${t.rejectionReason ? `<p class="error-text">Rejection reason: ${escapeHtml(t.rejectionReason)}</p>` : ''}
      <hr>
      ${textInput('url', 'Public proof URL (required for submission)', { type: 'url', placeholder: 'https://instagram.com/p/demo' })}
      ${textInput('reason', 'Task rejection reason (required when rejecting)', { placeholder: 'Why is the proof insufficient?' })}
      <div class="actions">
        ${button('Assign to demo promoter', 'assign-task', { disabled: Boolean(assignReason), reason: assignReason })}
        ${button('Submit proof', 'submit-proof', { disabled: Boolean(submitReason), reason: submitReason })}
        ${button('Verify (Reviewer)', 'verify-task', { disabled: Boolean(reviewBlocked), reason: reviewBlocked, variant: 'primary' })}
        ${button('Reject (Reviewer)', 'reject-task', { disabled: Boolean(reviewBlocked), reason: reviewBlocked })}
      </div>
    </div>`, 'form-card')}
    <p class="muted">Rules: public URL evidence, idempotent submissions, and the verifier must be a different person from the promoter.</p>`;
}

function rewards(state) {
  const r = state.reward;
  const t = state.tasks[0];
  const c = state.campaign;
  const createReasons = [];
  if (r) createReasons.push('This eligible source already has a reward intent (one per source).');
  if (!['owner', 'admin'].includes(state.role)) createReasons.push('Switch to Owner or Admin/Finance to reserve a reward.');
  if (t.state !== 'approved') createReasons.push('Verify a task submission first.');
  if (c.escrowMinor < t.rewardMinor) createReasons.push('Campaign escrow cannot cover this reward (reserve overdraft refused).');

  const methodLocked = Boolean(r) && (r.attempts.length > 0 || ['PROCESSING', 'UNKNOWN', 'REQUIRES_REVIEW', 'SETTLED'].includes(r.state));
  const methodReason = !r ? 'Create a reward intent first.'
    : methodLocked ? 'Reward method is locked once fulfilment has started.' : '';
  const dispatchReasons = [];
  if (!r) dispatchReasons.push('Create a reward intent first.');
  else {
    if (!r.method) dispatchReasons.push('Choose a reward method first.');
    if (['PROCESSING', 'UNKNOWN', 'REQUIRES_REVIEW', 'SETTLED'].includes(r.state)) {
      dispatchReasons.push('Outcome unresolved or settled — no retry and no fallback provider allowed.');
    }
  }
  const unresolved = Boolean(r) && ['PROCESSING', 'UNKNOWN', 'REQUIRES_REVIEW'].includes(r.state);
  const simReason = !r ? 'Create a reward intent first.'
    : !r.method ? 'Choose a reward method first.'
    : r.state === 'SETTLED' ? 'A settled reward is immutable.'
    : unresolved ? 'Previous outcome is unresolved — reconcile before any new attempt.'
    : '';
  const reconcileReason = !r ? 'Create a reward intent first.'
    : !unresolved ? 'Reconciliation only applies while the outcome is PROCESSING, UNKNOWN or REQUIRES_REVIEW.' : '';

  return `${card('Reward lifecycle', kv([
      ['Policy', 'One reward intent per eligible source; no retry or fallback while outcome is unresolved.'],
      ['Task status', stateBadge(t.state)],
      ['Reward intent', r ? `${escapeHtml(formatNaira(r.amountMinor))} ${stateBadge(r.state)}` : '—'],
      ['Selected method', r?.method ? escapeHtml(r.method) : '—'],
    ]) + `<div class="actions">
      ${button('Create reward intent', 'create-reward-intent', { disabled: createReasons.length > 0, reason: createReasons[0] || '', variant: 'primary' })}
    </div>`)}
    ${card('Route a reward', `<div class="actions">
        ${button('Cash (DEMO)', 'select-reward-method', { value: 'cash', disabled: Boolean(methodReason), reason: methodReason })}
        ${button('Mobile data (DEMO)', 'select-reward-method', { value: 'data', disabled: Boolean(methodReason), reason: methodReason })}
      </div>
      <div class="actions">
        ${button('Dispatch to provider', 'dispatch-reward', { disabled: dispatchReasons.length > 0, reason: dispatchReasons[0] || '', variant: 'primary' })}
      </div>
      <p class="muted">Providers are NOT CONFIGURED in this prototype, so dispatch fails closed and creates no attempt.</p>
      <hr>
      <h4>DEMO provider callbacks (simulation only)</h4>
      <div class="actions">
        ${['settled', 'failed', 'processing', 'unknown', 'requires_review'].map((s) => button(`Simulate ${s}`, 'simulate-outcome', { value: s, disabled: Boolean(simReason), reason: simReason })).join('')}
      </div>
      <h4>Reconciliation</h4>
      <div class="actions">
        ${button('Reconcile → settled', 'reconcile-reward', { value: 'settled', disabled: Boolean(reconcileReason), reason: reconcileReason })}
        ${button('Reconcile → failed', 'reconcile-reward', { value: 'failed', disabled: Boolean(reconcileReason), reason: reconcileReason })}
      </div>`)}
    ${card('Attempts (append-only)', r && r.attempts.length
      ? `<table><thead><tr><th>#</th><th>Provider</th><th>Amount</th><th>State</th><th>Source</th></tr></thead><tbody>
          ${r.attempts.map((a) => `<tr><td>${a.attemptNo}</td><td>${escapeHtml(a.provider)}</td><td>${escapeHtml(formatNaira(a.amountMinor))}</td><td>${stateBadge(a.state)}</td><td>${a.simulated ? 'DEMO simulation' : 'live'}</td></tr>`).join('')}
        </tbody></table>`
      : '<p class="muted">No attempts recorded. A real dispatch would create an immutable attempt with an idempotency key.</p>')}`;
}

function competitions(state) {
  const c = state.competitions;
  const funded = c.fundedMinor >= c.poolMinor;
  const fundReason = funded ? 'The demo prize pool is already funded and reserved.' : '';
  const publishReason = !funded ? 'Fund and reserve the prize pool first.'
    : c.resultsPublished ? 'Results are already published.'
    : c.entries.some((e) => !e.scored) ? 'Every entry needs a published-rubric score first.' : '';
  const awardReason = !funded ? 'Prize cannot be awarded before the pool is funded.'
    : !c.resultsPublished ? 'Publish deterministic results before awarding.'
    : c.prizeAwarded ? 'Prize already awarded.' : '';
  return `${card('Sponsored competition (DEMO)', kv([
      ['Competition', escapeHtml(c.title)],
      ['Prize pool', escapeHtml(formatNaira(c.poolMinor))],
      ['Funded & reserved', `${escapeHtml(formatNaira(c.fundedMinor))} ${funded ? stateBadge('verified') : stateBadge('unverified')}`],
      ['Results', c.resultsPublished ? stateBadge('verified') + ' version 1' : stateBadge('unverified')],
      ['Prize awarded', c.prizeAwarded ? stateBadge('verified') + ' (demo only)' : stateBadge('unverified')],
    ]) + `<p class="muted">Judging rubric is published before scoring; scores are one per entry per judge; declared conflicts block scoring. Prizes require a funded reserve.</p>`)}
    ${card('Entries and scores', `<table><thead><tr><th>Entry</th><th>Score</th><th>State</th></tr></thead><tbody>
      ${c.entries.map((e) => `<tr><td>${escapeHtml(e.title)}</td><td>${escapeHtml(e.score)}</td><td>${e.scored ? stateBadge('verified') : stateBadge('unverified')}</td></tr>`).join('')}
    </tbody></table>`)}
    ${card('Competition controls', `<div class="actions">
      ${button('Fund & reserve prize pool (DEMO)', 'fund-competition-pool', { disabled: Boolean(fundReason), reason: fundReason })}
      ${button('Publish results', 'publish-competition-results', { disabled: Boolean(publishReason), reason: publishReason })}
      ${button('Award prize (DEMO)', 'award-competition-prize', { disabled: Boolean(awardReason), reason: awardReason, variant: 'primary' })}
    </div>
    <p class="muted">Awarding here only updates demo state — payout providers are NOT CONFIGURED.</p>`)}`;
}

function creator(state) {
  const agreements = state.creator.agreements.map((a) => ({ value: a.id, label: `${a.label} — ${a.creatorBp / 100}% creator / ${a.platformBp / 100}% Promota` }));
  const totals = creatorTotals(state.creator.lines);
  return `${card('Corrected creator revenue share', `<p>${escapeHtml(CREATOR_POLICY.note)}</p>
      <div class="provider-grid">
        ${state.creator.agreements.map((a) => `<div class="provider"><div><strong>${escapeHtml(a.label)}</strong><br><small>${escapeHtml(a.type)}</small></div>${badge(`${a.creatorBp / 100}% / ${a.platformBp / 100}%`, 'ok')}</div>`).join('')}
      </div>`)}
    ${card('Book a provider receipt', `<div data-form="creator">
      ${selectField('agreementId', 'Agreement type', agreements, state.creator.agreements[0].id)}
      ${textInput('gross', 'Gross provider receipt in kobo (DEMO)', { placeholder: '100000', hint: 'Whole kobo. Creator share is rounded to the nearest kobo; platform share is the remainder.' })}
      <div class="actions">${button('Book receipt line (DEMO)', 'book-content-receipt', { variant: 'primary' })}</div>
      <p class="muted">Example: 99,999 kobo at 30% → creator ${escapeHtml(formatNaira(computeCreatorSplit(99999, 3000).creatorShareMinor))}, Promota ${escapeHtml(formatNaira(computeCreatorSplit(99999, 3000).platformShareMinor))}.</p>
    </div>`, 'form-card')}
    ${card('Statement (append-only lines)', `<p>Demo creator statement totals: <strong>${escapeHtml(formatNaira(totals.grossMinor))}</strong> gross = creator <strong>${escapeHtml(formatNaira(totals.creatorShareMinor))}</strong> + Promota <strong>${escapeHtml(formatNaira(totals.platformShareMinor))}</strong> (${totals.count} line${totals.count === 1 ? '' : 's'}).</p>
      ${state.creator.lines.length ? `<table><thead><tr><th>#</th><th>Agreement</th><th>Gross</th><th>Creator share</th><th>Promota share</th></tr></thead><tbody>
        ${state.creator.lines.map((l) => `<tr><td>${l.receiptNo}</td><td>${escapeHtml(l.label)}</td><td>${escapeHtml(formatNaira(l.grossMinor))}</td><td>${escapeHtml(formatNaira(l.creatorShareMinor))} (${l.creatorBp / 100}%)</td><td>${escapeHtml(formatNaira(l.platformShareMinor))}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">No receipts booked yet.</p>'}
      <p class="muted">Lines are append-only. Each provider receipt id is unique; the same receipt cannot be booked twice.</p>`)}`;
}

function growth(state) {
  const g = state.growth;
  const r = state.raffle;
  const checkinReason = state.role !== 'promoter' ? 'Switch to the Promoter role to check in.'
    : g.lastCheckinDay === state.day ? `Already checked in for ${state.day} (Africa/Lagos).` : '';
  const referralReason = state.role !== 'promoter' ? 'Switch to the Promoter role to record a direct referral.'
    : g.referrals.qualifiedThisMonth >= g.referrals.cap ? `Monthly cap of ${g.referrals.cap} qualified referrals reached.` : '';
  return `${card('Daily check-in, XP and direct referrals (DEMO)', kv([
      ['Demo day (Africa/Lagos)', escapeHtml(state.day)],
      ['XP / level', `${g.xp} XP · level ${g.level}`],
      ['Check-in streak', `${g.streak} day(s) · ${g.checkins} total check-in(s)`],
      ['Direct referrals this month', `${g.referrals.qualifiedThisMonth} / ${g.referrals.cap}`],
      ['Demo referral bonus total', escapeHtml(formatNaira(g.referrals.bonusTotalMinor))],
    ]) + `<div class="actions">
      ${button('Daily check-in', 'checkin', { disabled: Boolean(checkinReason), reason: checkinReason, variant: 'primary' })}
      ${button('Advance demo day', 'advance-demo-day')}
      ${button('Record qualified direct referral', 'record-referral', { disabled: Boolean(referralReason), reason: referralReason })}
    </div>
    <p class="muted">${escapeHtml(GROWTH_POLICY.note)}</p>`)}
    ${card('Free-entry promotional draw', `<p>${badge('DISABLED', 'bad')} ${escapeHtml(r.flagNote)}</p>
      ${kv([
        ['Draw', escapeHtml(r.draw.title)],
        ['Prize pool (demo)', escapeHtml(formatNaira(r.draw.poolMinor))],
        ['Tickets', String(r.draw.tickets)],
        ['Commitment', escapeHtml(r.draw.commitmentNote)],
      ])}
      <div class="actions">
        ${button('Grant free ticket (DEMO)', 'grant-raffle-ticket', { disabled: true, reason: 'promotional_draws flag is off pending legal review.' })}
        ${button('Buy raffle ticket (DEMO)', 'buy-raffle-ticket', { disabled: true, reason: 'Paid raffle tickets are not supported — draw entries are free only.' })}
      </div>
      <p class="muted">Loyalty and referral qualification use own activity only. Downline earnings and multi-level commissions are not implemented.</p>`)}`;
}

function assistant(state) {
  const toolOptions = [
    ...ALLOWED_TOOLS.map((t) => ({ value: t, label: `${t}${APPROVAL_REQUIRED_TOOLS.includes(t) ? ' (needs approval)' : ''}` })),
    ...FORBIDDEN_TOOLS.map((t) => ({ value: t, label: `${t} (forbidden — must be denied)` })),
  ];
  const proposals = state.assistant.proposals.map((p) => {
    const approveReasons = [];
    if (p.status === 'denied') approveReasons.push('Denied proposals cannot be approved.');
    if (p.status === 'approved') approveReasons.push('This proposal is already approved.');
    if (p.status === 'proposed') approveReasons.push('This tool does not require approval.');
    if (state.role !== 'reviewer') approveReasons.push('Switch to the Reviewer role to approve.');
    if (p.requestedBy === 'reviewer' && p.status === 'awaiting_approval') approveReasons.push('The requester cannot approve their own proposal (maker-checker).');
    const executeReasons = [];
    if (p.status === 'denied') executeReasons.push('Denied tools cannot be executed.');
    if (p.executed) executeReasons.push('This proposal was already executed.');
    if (p.requiresApproval && p.status !== 'approved') executeReasons.push('Second-person approval is required before execution.');
    return `<article class="item">
      <div class="item-head">
        <div><strong>${escapeHtml(p.tool)}</strong> ${stateBadge(p.status)} ${p.requiresApproval ? badge('APPROVAL REQUIRED', 'warn') : ''}</div>
        <div class="actions">
          ${button('Approve (Reviewer)', 'approve-proposal', { value: p.id, disabled: approveReasons.length > 0, reason: approveReasons[0] || '', variant: 'primary' })}
          ${button('Execute (fails closed)', 'execute-proposal', { value: p.id, disabled: executeReasons.length > 0, reason: executeReasons[0] || '' })}
        </div>
      </div>
      <p class="muted">Requested by: ${escapeHtml(ROLE_LABELS[p.requestedBy] || p.requestedBy)}${p.approverId ? ` · Approved by: ${escapeHtml(ROLE_LABELS[p.approverId] || p.approverId)}` : ''}</p>
      <p>Prompt: “${escapeHtml(p.prompt)}”</p>
      ${p.reason ? `<p class="error-text">${escapeHtml(p.reason)}</p>` : ''}
    </article>`;
  }).join('');
  return `${card('Assistant tool policy', `<p>Allow-listed tools only: ${ALLOWED_TOOLS.map((t) => `<code>${escapeHtml(t)}</code>`).join(' ')}.</p>
      <p>Always forbidden: ${FORBIDDEN_TOOLS.map((t) => `<code>${escapeHtml(t)}</code>`).join(' ')}. Side-effect tools (${APPROVAL_REQUIRED_TOOLS.map((t) => `<code>${escapeHtml(t)}</code>`).join(' ')}) need a second person's approval before execution.</p>
      <p>${badge('ASSISTANT PROVIDER NOT CONFIGURED', 'warn')} — execution always fails closed in this prototype.</p>`)}
    ${card('Propose a tool run', `<div data-form="assistant">
      ${selectField('tool', 'Tool', toolOptions, state.assistant.selectedTool)}
      ${textArea('prompt', 'Prompt / task description', { placeholder: 'Draft a caption for the approved launch content…' })}
      <div class="actions">${button('Propose tool run', 'propose-tool', { variant: 'primary' })}</div>
    </div>`, 'form-card')}
    ${card('Proposals', proposals || '<p class="muted">No proposals yet.</p>')}`;
}

function ops(state) {
  return `${card('Provider readiness', `<table><thead><tr><th>Provider</th><th>Group</th><th>State</th><th>Missing env names (no values)</th></tr></thead><tbody>
      ${state.providers.map((p) => `<tr><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.group)}</td><td>${badge(p.label, 'warn')}</td><td><code>${escapeHtml(p.missing)}</code></td></tr>`).join('')}
    </tbody></table>
    <p class="muted">Live sandbox verification is UNVERIFIED. No production keys are present in this repo.</p>`)}
    ${card('Evidence legend', `<p>${EVIDENCE_STATES.map((s) => stateBadge(s)).join(' ')}</p>
      <p class="muted">Local tests are VERIFIED; live provider/Supabase checks remain UNVERIFIED until run against a real venue; owner decisions are BLOCKED.</p>`)}
    ${card('Demo event log', state.ops.events.length
      ? `<table><thead><tr><th>#</th><th>Day</th><th>Role</th><th>Event</th><th>State</th></tr></thead><tbody>
          ${state.ops.events.map((e) => `<tr><td>${e.id}</td><td>${escapeHtml(e.at)}</td><td>${escapeHtml(e.role)}</td><td>${escapeHtml(e.text)}</td><td>${stateBadge(e.state)}</td></tr>`).join('')}
        </tbody></table>`
      : '<p class="muted">No demo events yet. Actions you take here are logged locally.</p>')}
    ${card('Open owner decisions (BLOCKED, proposals only)', `<ul class="plain">
      <li>Final XP/level values and loyalty pool budget.</li>
      <li>Referral bonus amount and qualification threshold.</li>
      <li>Commissioned/co-produced creator terms template.</li>
      <li>Promotional draw legal review before enabling <code>promotional_draws_enabled</code>.</li>
      <li>Provider selection and credential provisioning (all fail closed until then).</li>
    </ul>`)}`;
}

const PANELS = {
  overview, campaigns, content, tasks, rewards, competitions, creator, growth, assistant, ops,
};

export function renderApp(state) {
  reasonSeq = 0;
  const panel = PANELS[state.tab] || overview;
  return `<div class="shell">
    ${header(state)}
    ${noticeBar(state)}
    <main id="main-content" tabindex="-1">
      ${panel(state)}
    </main>
    <footer class="footer">
      <p>Promota reference prototype · ${badge('DEMO', 'demo')} local-only data · no production deployment</p>
    </footer>
  </div>`;
}
