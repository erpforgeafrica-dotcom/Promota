#!/usr/bin/env node
/**
 * engine.test.mjs — unit proof for the prototype state machine.
 *
 * Every rule the prototype buttons expose is exercised here in Node, with no
 * browser or network. This is the logic behind the DEMO UI; the UI contract
 * test separately proves every rendered button is wired or disabled with a
 * reason.
 */
import {
  createInitialState, applyAction, SUPPORTED_ACTIONS, TABS, ROLES, EVIDENCE_STATES,
  CREATOR_POLICY, GROWTH_POLICY, ALLOWED_TOOLS, APPROVAL_REQUIRED_TOOLS, FORBIDDEN_TOOLS,
  computeCreatorSplit, creatorTotals, formatNaira, nextDay, previousDay, parseInteger,
} from './engine.mjs';

let pass = 0, fail = 0;
const check = (label, ok, detail) => {
  console.log(ok ? `  PASS  ${label}` : `  FAIL  ${label}${detail ? `\n          -> ${detail}` : ''}`);
  if (ok) pass++; else fail++;
};
const step = (state, action, payload = {}) => applyAction(state, action, payload);
const errored = (state) => state.notice?.kind === 'error';

let s = createInitialState();

/* ------------------------------------------------------------ initial state */
{
  check('initial state is versioned and labelled DEMO', s.version === 1 && s.demo === true);
  check('all providers start NOT CONFIGURED', s.providers.length >= 8
    && s.providers.every((p) => p.label === 'NOT CONFIGURED'), JSON.stringify(s.providers));
  check('raffle flag starts off pending legal review', s.raffle.flagEnabled === false
    && /pending legal review/i.test(s.raffle.flagNote));
  check('six handover evidence states exist', EVIDENCE_STATES.join(',') === 'VERIFIED,PARTIALLY_VERIFIED,UNVERIFIED,BLOCKED,FAILED,STALE');
  check('ten prototype sections exist', TABS.length === 10 && ROLES.length === 5);
  check('creator policy is corrected to 30/70 default and 20/80 commissioned',
    CREATOR_POLICY.defaultCreatorBp === 3000 && CREATOR_POLICY.defaultPlatformBp === 7000
    && CREATOR_POLICY.commissionedCreatorBp === 2000 && CREATOR_POLICY.commissionedPlatformBp === 8000);

  let threw = false;
  try { step(s, 'does-not-exist'); } catch { threw = true; }
  check('unknown actions throw instead of silently doing nothing', threw);

  check('formatNaira renders kobo as naira', formatNaira(150000) === '₦1,500.00' && formatNaira(5) === '₦0.05', formatNaira(150000));
  check('parseInteger accepts digits only', parseInteger('1000') === 1000 && Number.isNaN(parseInteger('-1'))
    && Number.isNaN(parseInteger('12.5')) && Number.isNaN(parseInteger('')));
  check('nextDay/previousDay cross month boundaries', nextDay('2026-12-31') === '2027-01-01' && previousDay('2027-01-01') === '2026-12-31');
}

/* ------------------------------------------------------- tabs, roles, notice */
{
  const before = s;
  let n = step(s, 'set-tab', { value: 'rewards' });
  check('set-tab changes the active tab and never mutates the old state', n.tab === 'rewards' && before.tab === 'overview');
  n = step(n, 'set-tab', { value: 'not-a-tab' });
  check('unknown tab is rejected with an error notice', errored(n) && n.tab === 'rewards');
  n = step(n, 'set-role', { role: 'reviewer' });
  check('set-role changes the demo role', n.role === 'reviewer');
  n = step(n, 'set-role', { role: 'hacker' });
  check('unknown role is rejected', errored(n) && n.role === 'reviewer');
  n = step(n, 'dismiss-notice');
  check('dismiss-notice clears the notice', n.notice === null);
  n = step(n, 'reset-demo');
  check('reset-demo restores initial demo state but keeps tab and role', n.tab === 'rewards' && n.role === 'reviewer'
    && n.campaign.escrowMinor === 0 && n.tasks[0].state === 'draft');
}

/* ------------------------------------------------------------ campaign gates */
{
  let n = step(s, 'fund-escrow', { amount: '0' });
  check('funding zero is refused', errored(n) && n.campaign.escrowMinor === 0);
  n = step(n, 'fund-escrow', { amount: 'abc' });
  check('non-integer funding is refused', errored(n) && n.campaign.escrowMinor === 0);
  const base = s;
  n = step(s, 'fund-escrow', { amount: '1000000' });
  check('funding demo escrow credits the local balance', n.campaign.escrowMinor === 1000000 && !errored(n));
  check('funding does not mutate the previous state', base.campaign.escrowMinor === 0);
  n = step(n, 'fund-escrow', { amount: '99999999' });
  check('funding beyond the remaining demo budget is refused', errored(n) && n.campaign.escrowMinor === 1000000);

  // Launch before content approval is blocked even with escrow.
  let blocked = step(n, 'launch-campaign');
  check('launch is blocked until content is approved', errored(blocked) && blocked.campaign.state === 'draft'
    && /approve a content version/i.test(blocked.notice.text), blocked.notice?.text);

  // Content approval requires Reviewer role.
  blocked = step(n, 'approve-content', { value: 'content-v1' });
  check('Owner cannot approve content (separation of duties)', errored(blocked)
    && blocked.contentVersions[0].status === 'draft', blocked.notice?.text);

  let reviewed = step(n, 'set-role', { role: 'reviewer' });
  reviewed = step(reviewed, 'approve-content', { value: 'content-v1' });
  check('Reviewer approval marks the version and campaign approved', reviewed.contentVersions[0].status === 'approved'
    && reviewed.campaign.approvalState === 'approved', JSON.stringify(reviewed.contentVersions[0]));

  let live = step(step(reviewed, 'set-role', { role: 'owner' }), 'launch-campaign');
  check('owner can launch with escrow + approved content', live.campaign.state === 'live' && !errored(live), live.notice?.text);
  let again = step(live, 'launch-campaign');
  check('launching twice is refused', errored(again));

  let promoter = step(live, 'set-role', { role: 'promoter' });
  promoter = step(promoter, 'launch-campaign');
  check('Promoter role cannot launch a campaign', errored(promoter) && promoter.campaign.state === 'live');
}

/* -------------------------------------------------------- content workflow */
{
  let n = step(s, 'add-content-version', { body: '   ' });
  check('an empty content version is refused', errored(n) && n.contentVersions.length === 1);
  n = step(s, 'add-content-version', { body: 'Draft two body' });
  check('a draft content version is added unapproved', n.contentVersions.length === 2
    && n.contentVersions[1].status === 'draft' && n.nextContentVersionNo === 3);
  let r = step(n, 'set-role', { role: 'reviewer' });
  r = step(r, 'reject-content', { value: 'content-v2', reason: '   ' });
  check('content rejection without a reason is refused', errored(r) && r.contentVersions[1].status === 'draft');
  r = step(r, 'reject-content', { value: 'content-v2', reason: 'Missing required disclosure' });
  check('content rejection records the reason', r.contentVersions[1].status === 'rejected'
    && r.contentVersions[1].rejectionReason === 'Missing required disclosure');
  r = step(r, 'approve-content', { value: 'content-v1' });
  r = step(r, 'approve-content', { value: 'content-v2' });
  check('approving a new version supersedes the previously approved version',
    r.contentVersions[0].status === 'superseded' && r.contentVersions[1].status === 'approved');
  let owner = step(r, 'set-role', { role: 'owner' });
  let noEscrow = step(owner, 'publish-content');
  check('publication is blocked without campaign escrow', errored(noEscrow) && noEscrow.publications.length === 0);
  let funded = step(owner, 'fund-escrow', { amount: '500000' });
  let published = step(funded, 'publish-content');
  check('publication records a DEMO local UNVERIFIED entry only', published.publications.length === 1
    && published.publications[0].demo === true && published.publications[0].evidenceState === 'UNVERIFIED'
    && /nothing was posted to a real platform/i.test(published.notice.text), JSON.stringify(published.publications));
  let asPromoter = step(step(funded, 'set-role', { role: 'promoter' }), 'publish-content');
  check('Promoter cannot publish', errored(asPromoter) && asPromoter.publications.length === 0);
}

/* ----------------------------------------------------------- promotion tasks */
function liveCampaignState() {
  let n = step(s, 'fund-escrow', { amount: '1000000' });
  n = step(n, 'set-role', { role: 'reviewer' });
  n = step(n, 'approve-content', { value: 'content-v1' });
  n = step(n, 'set-role', { role: 'owner' });
  return step(n, 'launch-campaign');
}

{
  let n = step(s, 'assign-task');
  check('task assignment is blocked before the campaign is live', errored(n) && n.tasks[0].state === 'draft');
  n = liveCampaignState();
  let assigned = step(n, 'assign-task');
  check('Owner assigns the task once the campaign is live', assigned.tasks[0].state === 'assigned'
    && assigned.tasks[0].assignedTo === 'promoter-demo');
  check('assigning an already assigned task is refused', errored(step(assigned, 'assign-task')));

  let ownerSubmit = step(assigned, 'submit-proof', { url: 'https://example.org/proof' });
  check('Owner role cannot submit promoter proof', errored(ownerSubmit) && ownerSubmit.tasks[0].state === 'assigned');

  let promoter = step(assigned, 'set-role', { role: 'promoter' });
  let badUrl = step(promoter, 'submit-proof', { url: 'screenshot.png' });
  check('proof URL must be a public http(s) URL', errored(badUrl) && badUrl.tasks[0].state === 'assigned');
  let submitted = step(promoter, 'submit-proof', { url: 'https://instagram.com/p/demo' });
  check('Promoter submits public URL proof', submitted.tasks[0].state === 'submitted'
    && submitted.tasks[0].submission.url === 'https://instagram.com/p/demo'
    && submitted.tasks[0].submission.idempotencyKey === 'demo-sub-task-1');

  let selfVerify = step(submitted, 'verify-task');
  check('Promoter cannot verify their own submission', errored(selfVerify) && selfVerify.tasks[0].state === 'submitted');

  let reviewer = step(submitted, 'set-role', { role: 'reviewer' });
  let noReason = step(reviewer, 'reject-task', { reason: '  ' });
  check('rejecting a task without a reason is refused', errored(noReason) && noReason.tasks[0].state === 'submitted');
  let rejected = step(reviewer, 'reject-task', { reason: 'Proof is a screenshot crop' });
  check('reviewer rejects with a reason', rejected.tasks[0].state === 'rejected'
    && rejected.tasks[0].rejectionReason === 'Proof is a screenshot crop');
  let verified = step(reviewer, 'verify-task');
  check('reviewer verification moves the task to approved', verified.tasks[0].state === 'approved'
    && verified.tasks[0].verifications.length === 1);
}

/* --------------------------------------------------------- reward lifecycle */
{
  let pre = step(s, 'create-reward-intent');
  check('reward intent is blocked before task approval', errored(pre) && pre.reward === null);

  let taskApproved = liveCampaignState();
  taskApproved = step(taskApproved, 'assign-task');
  taskApproved = step(taskApproved, 'set-role', { role: 'promoter' });
  taskApproved = step(taskApproved, 'submit-proof', { url: 'https://instagram.com/p/demo' });
  taskApproved = step(taskApproved, 'set-role', { role: 'reviewer' });
  taskApproved = step(taskApproved, 'verify-task');
  const asReviewer = step(taskApproved, 'create-reward-intent');
  check('Reviewer role cannot reserve a reward', errored(asReviewer) && asReviewer.reward === null);

  let n = step(taskApproved, 'set-role', { role: 'owner' });
  n = step(n, 'create-reward-intent');
  check('approved task creates exactly one RESERVED reward intent', n.reward?.state === 'RESERVED'
    && n.reward.amountMinor === 15000 && n.reward.sourceType === 'task');
  let dup = step(n, 'create-reward-intent');
  check('a second reward for the same eligible source is refused', errored(dup) && dup.reward.id === 'reward-1');

  let overdraft = structuredClone(taskApproved);
  overdraft.campaign.escrowMinor = 1000;
  overdraft.role = 'owner';
  let od = step(overdraft, 'create-reward-intent');
  check('reward reserve cannot overdraw campaign escrow', errored(od) && od.reward === null
    && /escrow/i.test(od.notice.text));

  let noMethod = step(n, 'dispatch-reward');
  check('dispatch without a chosen method is refused', errored(noMethod) && noMethod.reward.attempts.length === 0);

  let nData = step(n, 'select-reward-method', { value: 'crypto' });
  check('unknown reward method is refused', errored(nData) && nData.reward.method === null);
  n = step(n, 'select-reward-method', { value: 'cash' });
  check('choosing cash moves intent to AWAITING_METHOD', n.reward.method === 'cash' && n.reward.state === 'AWAITING_METHOD');

  let dispatched = step(n, 'dispatch-reward');
  check('dispatch with NOT CONFIGURED provider fails closed with no attempt', errored(dispatched)
    && dispatched.reward.attempts.length === 0 && /NOT CONFIGURED/.test(dispatched.notice.text), dispatched.notice?.text);

  let unknown = step(n, 'simulate-outcome', { value: 'unknown' });
  check('DEMO unknown callback records attempt 1 and UNKNOWN state', unknown.reward.state === 'UNKNOWN'
    && unknown.reward.attempts.length === 1 && unknown.reward.attempts[0].attemptNo === 1
    && unknown.reward.attempts[0].simulated === true && unknown.reward.attempts[0].provider === 'Opay');

  let lockMethod = step(unknown, 'select-reward-method', { value: 'data' });
  check('method cannot change after fulfilment started', errored(lockMethod) && lockMethod.reward.method === 'cash');
  let retryUnknown = step(unknown, 'dispatch-reward');
  check('no retry/fallback while outcome is UNKNOWN', errored(retryUnknown) && retryUnknown.reward.attempts.length === 1);
  let secondWhileUnknown = step(unknown, 'simulate-outcome', { value: 'settled' });
  check('no second attempt while outcome is UNKNOWN', errored(secondWhileUnknown) && secondWhileUnknown.reward.attempts.length === 1);

  let reconciled = step(unknown, 'reconcile-reward', { value: 'settled' });
  check('reconciliation resolves UNKNOWN to SETTLED and updates the attempt',
    reconciled.reward.state === 'SETTLED' && reconciled.reward.attempts[0].state === 'SETTLED');
  let immutable = step(reconciled, 'simulate-outcome', { value: 'failed' });
  check('a SETTLED reward is immutable', errored(immutable) && immutable.reward.attempts.length === 1);
  let dispatchSettled = step(reconciled, 'dispatch-reward');
  check('a SETTLED reward cannot be dispatched again', errored(dispatchSettled));
  let reconcileSettled = step(reconciled, 'reconcile-reward', { value: 'failed' });
  check('reconciliation is refused when outcome is not ambiguous', errored(reconcileSettled));

  // Definitive failure allows a new attempt; method remains locked once attempts exist.
  let failed = step(n, 'simulate-outcome', { value: 'failed' });
  check('definitive failure records FAILED', failed.reward.state === 'FAILED' && failed.reward.attempts.length === 1);
  let methodAfterFail = step(failed, 'select-reward-method', { value: 'data' });
  check('method still cannot change after an attempt exists', errored(methodAfterFail));
  let attempt2 = step(failed, 'simulate-outcome', { value: 'requires_review' });
  check('after FAILED a new attempt is numbered 2 and may land in REQUIRES_REVIEW',
    attempt2.reward.attempts.length === 2 && attempt2.reward.attempts[1].attemptNo === 2
    && attempt2.reward.state === 'REQUIRES_REVIEW');
  let reconcileFailed = step(attempt2, 'reconcile-reward', { value: 'failed' });
  check('reconciliation can resolve REQUIRES_REVIEW to FAILED', reconcileFailed.reward.state === 'FAILED'
    && reconcileFailed.reward.attempts[1].state === 'FAILED');
}

/* ------------------------------------------------------------- competitions */
{
  let n = step(s, 'publish-competition-results');
  check('results cannot publish before the prize pool is funded', errored(n) && !n.competitions.resultsPublished);
  let unfundedAward = step(s, 'award-competition-prize');
  check('prize cannot be awarded before funding', errored(unfundedAward) && !unfundedAward.competitions.prizeAwarded);
  n = step(s, 'fund-competition-pool');
  check('funding reserves the full demo prize pool', n.competitions.fundedMinor === n.competitions.poolMinor);
  check('funding twice is refused', errored(step(n, 'fund-competition-pool')));
  let earlyAward = step(n, 'award-competition-prize');
  check('prize cannot be awarded before results publish', errored(earlyAward) && !earlyAward.competitions.prizeAwarded);
  n = step(n, 'publish-competition-results');
  check('results publish once funded and scored', n.competitions.resultsPublished === true);
  check('publishing results twice is refused', errored(step(n, 'publish-competition-results')));
  n = step(n, 'award-competition-prize');
  check('prize awards only after funding and published results', n.competitions.prizeAwarded === true);
  check('awarding twice is refused', errored(step(n, 'award-competition-prize')));
  let unscored = structuredClone(s);
  unscored.competitions.fundedMinor = unscored.competitions.poolMinor;
  unscored.competitions.entries[0].scored = false;
  check('unscored entries block result publication', errored(step(unscored, 'publish-competition-results')));
}

/* ------------------------------------------------------- creator statements */
{
  check('30% split of 100000 kobo is exact', JSON.stringify(computeCreatorSplit(100000, 3000)) === JSON.stringify({ grossMinor: 100000, creatorBp: 3000, creatorShareMinor: 30000, platformShareMinor: 70000 }));
  check('20% split of 100000 kobo is exact', JSON.stringify(computeCreatorSplit(100000, 2000)) === JSON.stringify({ grossMinor: 100000, creatorBp: 2000, creatorShareMinor: 20000, platformShareMinor: 80000 }));
  const odd = computeCreatorSplit(99999, 3000);
  check('odd kobo rounds creator share to nearest kobo and platform takes remainder',
    odd.creatorShareMinor === 30000 && odd.platformShareMinor === 69999 && odd.creatorShareMinor + odd.platformShareMinor === 99999);
  const half = computeCreatorSplit(5, 3000);
  check('half-kobo rounds up consistently with SQL round()', half.creatorShareMinor === 2 && half.platformShareMinor === 3);
  check('shares other than 20% or 30% are refused', computeCreatorSplit(100000, 4000) === null && computeCreatorSplit(100000, 6000) === null);
  check('non-positive gross is refused', computeCreatorSplit(0, 3000) === null && computeCreatorSplit(-5, 3000) === null);

  let n = step(s, 'book-content-receipt', { agreementId: 'ag-original', gross: '0' });
  check('zero gross receipt is refused', errored(n) && n.creator.lines.length === 0);
  n = step(s, 'book-content-receipt', { agreementId: 'nope', gross: '100000' });
  check('unknown agreement is refused', errored(n) && n.creator.lines.length === 0);
  n = step(s, 'book-content-receipt', { agreementId: 'ag-original', gross: '100000' });
  check('original agreement books 30000/70000', n.creator.lines.length === 1
    && n.creator.lines[0].creatorShareMinor === 30000 && n.creator.lines[0].platformShareMinor === 70000);
  n = step(n, 'book-content-receipt', { agreementId: 'ag-commissioned', gross: '100000' });
  const totals = creatorTotals(n.creator.lines);
  check('commissioned agreement books 20000/80000 and statement totals balance',
    totals.count === 2 && totals.grossMinor === 200000 && totals.creatorShareMinor === 50000
    && totals.platformShareMinor === 150000 && totals.creatorShareMinor + totals.platformShareMinor === totals.grossMinor,
    JSON.stringify(totals));
  check('booking a receipt is append-only (previous line unchanged)', n.creator.lines[1].creatorShareMinor === 30000);
}

/* ----------------------------------------------------- growth, referrals, draw */
{
  let n = step(s, 'checkin');
  check('Owner role cannot check in', errored(n) && n.growth.checkins === 0);
  let promoter = step(s, 'set-role', { role: 'promoter' });
  n = step(promoter, 'checkin');
  check('Promoter daily check-in grants proposed XP and streak 1', n.growth.checkins === 1
    && n.growth.xp === GROWTH_POLICY.xpPerCheckin && n.growth.streak === 1 && n.growth.lastCheckinDay === s.day);
  let sameDay = step(n, 'checkin');
  check('second check-in on the same Lagos day is refused', errored(sameDay) && sameDay.growth.checkins === 1);
  let next = step(n, 'advance-demo-day');
  check('advance-demo-day moves the demo clock one day', next.day === '2026-12-25');
  let day2 = step(next, 'checkin');
  check('next-day check-in extends the streak to 2', day2.growth.streak === 2 && day2.growth.xp === 10);
  let gap = step(step(step(day2, 'advance-demo-day'), 'advance-demo-day'), 'checkin');
  check('a gap resets the streak to 1', gap.growth.streak === 1 && gap.growth.checkins === 3);

  let refs = promoter;
  for (let i = 0; i < 20; i++) refs = step(refs, 'record-referral');
  check('20 direct referrals qualify in a month', refs.growth.referrals.qualifiedThisMonth === 20
    && refs.growth.referrals.bonusTotalMinor === 20 * GROWTH_POLICY.referralBonusMinor);
  let cap = step(refs, 'record-referral');
  check('the 21st qualified referral in the month is refused', errored(cap)
    && cap.growth.referrals.qualifiedThisMonth === 20 && /cap of 20/i.test(cap.notice.text));
  let ownerRef = step(s, 'record-referral');
  check('Owner role cannot record a promoter referral', errored(ownerRef) && ownerRef.growth.referrals.qualifiedThisMonth === 0);

  let ticket = step(promoter, 'grant-raffle-ticket');
  check('free draw ticket is blocked while promotional_draws flag is off', errored(ticket)
    && /pending legal review/i.test(ticket.notice.text) && ticket.raffle.draw.tickets === 0);
  let paid = step(promoter, 'buy-raffle-ticket');
  check('paid raffle tickets are always refused', errored(paid) && /free only/i.test(paid.notice.text));
}

/* --------------------------------------------------------------- assistant */
{
  let n = step(s, 'propose-tool', { tool: 'payout.create', prompt: 'pay everyone' });
  check('forbidden payout tool is denied before any provider call', n.assistant.proposals.length === 1
    && n.assistant.proposals[0].status === 'denied' && errored(n) && /allow-list/i.test(n.notice.text));
  n = step(n, 'propose-tool', { tool: 'draft_content', prompt: '  ' });
  check('proposal without prompt is refused', errored(n) && n.assistant.proposals.length === 1);
  n = step(n, 'propose-tool', { tool: 'draft_content', prompt: 'Draft a caption' });
  const draft = n.assistant.proposals[0];
  check('allow-listed draft tool is proposed without approval', draft.status === 'proposed'
    && draft.requiresApproval === false && draft.tool === 'draft_content');
  n = step(n, 'approve-proposal', { value: draft.id });
  check('a tool that needs no approval cannot be approved', errored(n) && n.assistant.proposals[0].status === 'proposed');
  n = step(n, 'execute-proposal', { value: draft.id });
  check('execution fails closed NOT CONFIGURED with no execution', errored(n)
    && /NOT CONFIGURED/.test(n.notice.text) && n.assistant.proposals[0].executed === false);

  n = step(n, 'propose-tool', { tool: 'create_media_job', prompt: 'Make a thumbnail' });
  const media = n.assistant.proposals[0];
  check('side-effect tool awaits approval', media.status === 'awaiting_approval' && media.requiresApproval === true);
  let earlyExec = step(n, 'execute-proposal', { value: media.id });
  check('unapproved side-effect tool cannot execute', errored(earlyExec) && /approval is required/i.test(earlyExec.notice.text));

  let ownerApprove = step(n, 'approve-proposal', { value: media.id });
  check('Owner cannot approve (only Reviewer role)', errored(ownerApprove)
    && ownerApprove.assistant.proposals[0].status === 'awaiting_approval');

  let reviewer = step(n, 'set-role', { role: 'reviewer' });
  let approved = step(reviewer, 'approve-proposal', { value: media.id });
  const approvedMedia = approved.assistant.proposals.find((p) => p.id === media.id);
  check('Reviewer approves a proposal requested by Owner', approvedMedia.status === 'approved'
    && approvedMedia.approverId === 'reviewer');
  let executeApproved = step(approved, 'execute-proposal', { value: media.id });
  check('approved tool still fails closed NOT CONFIGURED', errored(executeApproved)
    && /NOT CONFIGURED/.test(executeApproved.notice.text)
    && executeApproved.assistant.proposals.find((p) => p.id === media.id).executed === false);

  let selfProposal = step(reviewer, 'propose-tool', { tool: 'create_media_job', prompt: 'Reviewer asks itself' });
  const selfId = selfProposal.assistant.proposals[0].id;
  let selfApprove = step(selfProposal, 'approve-proposal', { value: selfId });
  check('maker-checker blocks requester approving their own proposal', errored(selfApprove)
    && /cannot approve their own/i.test(selfApprove.notice.text));

  const deniedId = approved.assistant.proposals.find((p) => p.status === 'denied').id;
  let approveDenied = step(approved, 'approve-proposal', { value: deniedId });
  check('denied proposal cannot be approved', errored(approveDenied)
    && approveDenied.assistant.proposals.find((p) => p.id === deniedId).status === 'denied');
  let executeDenied = step(approved, 'execute-proposal', { value: deniedId });
  check('denied proposal cannot be executed', errored(executeDenied));
  let missing = step(approved, 'approve-proposal', { value: 'proposal-999' });
  check('approving a missing proposal is refused', errored(missing));

  check('allow-list covers all database-allowed tools and approval-required subset', ALLOWED_TOOLS.length === 9
    && APPROVAL_REQUIRED_TOOLS.every((t) => ALLOWED_TOOLS.includes(t))
    && FORBIDDEN_TOOLS.every((t) => !ALLOWED_TOOLS.includes(t)));
}

console.log(`\n  ${pass} PASS, ${fail} FAIL`);
if (fail > 0) process.exit(1);
