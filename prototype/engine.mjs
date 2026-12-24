/**
 * engine.mjs — pure state machine for the Promota managed-promotions
 * reference prototype.
 *
 * Everything here runs in Node and the browser with zero dependencies. The UI
 * (view.mjs) renders from this state; app.mjs only wires DOM events and
 * localStorage. Keeping the rules in a pure module makes every prototype
 * button testable without a browser.
 *
 * The prototype is labelled DEMO everywhere: no provider is contacted, no
 * real money moves, and simulated provider callbacks are explicitly marked
 * `simulated: true`.
 */

export const STATE_VERSION = 1;
export const DEMO_DAY = '2026-12-24';

export const TABS = Object.freeze([
  'overview', 'campaigns', 'content', 'tasks', 'rewards', 'competitions',
  'creator', 'growth', 'assistant', 'ops',
]);

export const TAB_LABELS = Object.freeze({
  overview: 'Overview',
  campaigns: 'Campaigns',
  content: 'Content',
  tasks: 'Tasks',
  rewards: 'Rewards',
  competitions: 'Competitions',
  creator: 'Creator',
  growth: 'Growth & Draws',
  assistant: 'Assistant',
  ops: 'Ops & Evidence',
});

export const ROLES = Object.freeze(['owner', 'promoter', 'reviewer', 'creator', 'admin']);
export const ROLE_LABELS = Object.freeze({
  owner: 'Business Owner',
  promoter: 'Promoter',
  reviewer: 'Reviewer',
  creator: 'Creator',
  admin: 'Admin / Finance',
});

export const EVIDENCE_STATES = Object.freeze([
  'VERIFIED', 'PARTIALLY_VERIFIED', 'UNVERIFIED', 'BLOCKED', 'FAILED', 'STALE',
]);

export const CREATOR_POLICY = Object.freeze({
  defaultCreatorBp: 3000,
  defaultPlatformBp: 7000,
  commissionedCreatorBp: 2000,
  commissionedPlatformBp: 8000,
  note: 'Original creator content is 30% creator / 70% Promota. Only a disclosed commissioned or co-produced agreement uses 20% creator / 80% Promota. The older 60/40 proposal and ambassador downline commissions are superseded and disabled.',
});

export const GROWTH_POLICY = Object.freeze({
  xpPerCheckin: 5,
  xpPerVerifiedTask: 20,
  xpPerCompetitionEntry: 15,
  xpPerActivatedReferral: 25,
  referralBonusMinor: 20000,
  referralMonthlyCap: 20,
  note: 'Proposed values pending owner approval. Single-level referrals only: no downline earnings and no commission on a referee\'s earnings.',
});

export const ALLOWED_TOOLS = Object.freeze([
  'read_campaign', 'draft_content', 'suggest_caption', 'describe_image',
  'transcribe_media', 'generate_image_variant', 'create_media_job',
  'summarize_report', 'support_reply_draft',
]);
export const APPROVAL_REQUIRED_TOOLS = Object.freeze(['generate_image_variant', 'create_media_job']);
export const FORBIDDEN_TOOLS = Object.freeze([
  'payout.create', 'publish_content', 'assign_role', 'select_winner', 'refund_payment',
]);

export const SUPPORTED_ACTIONS = Object.freeze([
  'set-tab', 'set-role', 'reset-demo', 'dismiss-notice',
  'fund-escrow', 'launch-campaign',
  'add-content-version', 'approve-content', 'reject-content', 'publish-content',
  'assign-task', 'submit-proof', 'verify-task', 'reject-task',
  'create-reward-intent', 'select-reward-method', 'dispatch-reward', 'simulate-outcome', 'reconcile-reward',
  'fund-competition-pool', 'publish-competition-results', 'award-competition-prize',
  'book-content-receipt',
  'checkin', 'advance-demo-day', 'record-referral', 'grant-raffle-ticket', 'buy-raffle-ticket',
  'propose-tool', 'approve-proposal', 'execute-proposal',
]);

/* ------------------------------------------------------------------ helpers */

export function formatNaira(minor) {
  const n = Number(minor) || 0;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(n));
  const naira = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}₦${naira}.${String(abs % 100).padStart(2, '0')}`;
}

export function parseInteger(value) {
  const raw = String(value ?? '').trim();
  if (!/^\d+$/.test(raw)) return NaN;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : NaN;
}

export function nextDay(isoDay) {
  const d = new Date(`${isoDay}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDay;
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function previousDay(isoDay) {
  const d = new Date(`${isoDay}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDay;
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function computeCreatorSplit(grossMinor, creatorBp) {
  const gross = Number(grossMinor);
  if (!Number.isSafeInteger(gross) || gross <= 0) return null;
  if (![2000, 3000].includes(Number(creatorBp))) return null;
  const creatorShareMinor = Math.round((gross * creatorBp) / 10000);
  return { grossMinor: gross, creatorBp: Number(creatorBp), creatorShareMinor, platformShareMinor: gross - creatorShareMinor };
}

export function creatorTotals(lines) {
  return (lines || []).reduce((acc, line) => ({
    count: acc.count + 1,
    grossMinor: acc.grossMinor + line.grossMinor,
    creatorShareMinor: acc.creatorShareMinor + line.creatorShareMinor,
    platformShareMinor: acc.platformShareMinor + line.platformShareMinor,
  }), { count: 0, grossMinor: 0, creatorShareMinor: 0, platformShareMinor: 0 });
}

const NOT_CONFIGURED_PROVIDERS = [
  { group: 'Messaging', name: 'WhatsApp Cloud API', label: 'NOT CONFIGURED', missing: 'WHATSAPP_ACCESS_TOKEN, WHATSAPP_APP_SECRET' },
  { group: 'Messaging', name: 'Telegram Bot API', label: 'NOT CONFIGURED', missing: 'TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET' },
  { group: 'Messaging', name: 'Email gateway', label: 'NOT CONFIGURED', missing: 'EMAIL_API_URL, EMAIL_API_KEY' },
  { group: 'Rewards', name: 'Opay (cash)', label: 'NOT CONFIGURED', missing: 'OPAY_API_KEY, OPAY_BASE_URL' },
  { group: 'Rewards', name: 'Moniepoint (cash)', label: 'NOT CONFIGURED', missing: 'MONIEPOINT_API_KEY, MONIEPOINT_BASE_URL' },
  { group: 'Rewards', name: 'Flutterwave (cash)', label: 'NOT CONFIGURED', missing: 'FLUTTERWAVE_SECRET_KEY, FLUTTERWAVE_PAYOUT_URL' },
  { group: 'Rewards', name: 'MTN (airtime/data)', label: 'NOT CONFIGURED', missing: 'MTN_API_KEY, MTN_BASE_URL' },
  { group: 'Assistant', name: 'AI provider', label: 'NOT CONFIGURED', missing: 'AI_PROVIDER_URL, AI_API_KEY, AI_MODEL' },
];

export function createInitialState() {
  return {
    version: STATE_VERSION,
    demo: true,
    tab: 'overview',
    role: 'owner',
    day: DEMO_DAY,
    notice: { kind: 'info', text: 'Reference prototype with local demo data. No live provider, payment or social account is connected.' },
    providers: NOT_CONFIGURED_PROVIDERS.map((p) => ({ ...p })),
    campaign: {
      id: 'demo-campaign',
      title: 'Demo Launch — Naija Finds',
      budgetMinor: 5000000,
      escrowMinor: 0,
      state: 'draft',
      approvalState: 'pending',
    },
    contentVersions: [
      {
        id: 'content-v1',
        versionNo: 1,
        title: 'Instagram caption v1',
        body: 'Lagos finds, delivered. #ad #PromotaDemo',
        status: 'draft',
        rejectionReason: null,
      },
    ],
    nextContentVersionNo: 2,
    publications: [],
    tasks: [
      {
        id: 'task-1',
        title: 'Post the approved launch reel',
        rewardMinor: 15000,
        state: 'draft',
        assignedTo: null,
        submission: null,
        rejectionReason: null,
        verifications: [],
      },
    ],
    reward: null,
    competitions: {
      id: 'comp-1',
      title: 'Creator Cup — Demo',
      poolMinor: 100000,
      fundedMinor: 0,
      entries: [{ id: 'entry-1', title: 'Lagos street food story', score: 8.7, scored: true }],
      resultsPublished: false,
      prizeAwarded: false,
    },
    creator: {
      agreements: [
        { id: 'ag-original', type: 'original_creator', label: 'Original creator (default)', creatorBp: 3000, platformBp: 7000 },
        { id: 'ag-commissioned', type: 'commissioned_co_produced', label: 'Disclosed commissioned / co-produced', creatorBp: 2000, platformBp: 8000 },
      ],
      lines: [],
      nextReceiptNo: 1,
    },
    growth: {
      xp: 0,
      level: 1,
      streak: 0,
      lastCheckinDay: null,
      checkins: 0,
      xpPerCheckin: GROWTH_POLICY.xpPerCheckin,
      referrals: { qualifiedThisMonth: 0, cap: GROWTH_POLICY.referralMonthlyCap, bonusTotalMinor: 0 },
    },
    raffle: {
      flagEnabled: false,
      flagNote: 'promotional_draws_enabled = false — pending legal review',
      draw: {
        id: 'draw-demo',
        title: 'Free December Draw',
        status: 'draft',
        poolMinor: 50000,
        fundedMinor: 0,
        seedPreview: 'demo-seed-not-live',
        commitmentNote: 'No seed commitment is published while the promotional_draws flag is off; when enabled the commitment is sha256(seed) stored before entries.',
        tickets: 0,
      },
    },
    assistant: {
      selectedTool: 'draft_content',
      proposals: [],
      nextProposalNo: 1,
    },
    ops: {
      eventSeq: 1,
      events: [],
    },
  };
}

/* ------------------------------------------------------------ action runner */

function log(next, text, stateLabel = 'INFO') {
  next.ops.events.unshift({
    id: next.ops.eventSeq++,
    at: next.day,
    role: ROLE_LABELS[next.role] || next.role,
    text,
    state: stateLabel,
  });
  if (next.ops.events.length > 80) next.ops.events.length = 80;
}

function notice(next, kind, text) {
  next.notice = { kind, text };
}

function fail(next, text, stateLabel = 'FAILED') {
  notice(next, 'error', text);
  log(next, text, stateLabel);
  return next;
}

function ok(next, text, stateLabel = 'SUCCESS') {
  notice(next, 'success', text);
  log(next, text, stateLabel);
  return next;
}

function applyTab(next, payload) {
  const tab = String(payload.value || '');
  if (!TABS.includes(tab)) return fail(next, `Unknown tab: ${tab}`);
  next.tab = tab;
  next.notice = null;
  return next;
}

function applyRole(next, payload) {
  const role = String(payload.role || '');
  if (!ROLES.includes(role)) return fail(next, `Unknown role: ${role}`);
  next.role = role;
  return next;
}

function applyContent(next, action, payload) {
  const campaign = next.campaign;
  if (action === 'add-content-version') {
    const body = String(payload.body || '').trim();
    if (!body) return fail(next, 'Write content before adding a version.');
    if (body.length > 2000) return fail(next, 'Content is limited to 2000 characters in the prototype.');
    const version = {
      id: `content-v${next.nextContentVersionNo}`,
      versionNo: next.nextContentVersionNo,
      title: `Content v${next.nextContentVersionNo}`,
      body,
      status: 'draft',
      rejectionReason: null,
    };
    next.nextContentVersionNo += 1;
    next.contentVersions.push(version);
    return ok(next, `Draft content version v${version.versionNo} added. It is not approved yet.`);
  }

  if (action === 'approve-content') {
    if (next.role !== 'reviewer') return fail(next, 'Only the Reviewer role can approve content.', 'BLOCKED');
    const version = next.contentVersions.find((v) => v.id === payload.value);
    if (!version) return fail(next, 'Content version not found.');
    if (version.status === 'approved') return fail(next, 'This content version is already approved.');
    for (const v of next.contentVersions) {
      if (v.status === 'approved') v.status = 'superseded';
    }
    version.status = 'approved';
    version.rejectionReason = null;
    campaign.approvalState = 'approved';
    return ok(next, `Content version v${version.versionNo} approved by Reviewer.`);
  }

  if (action === 'reject-content') {
    if (next.role !== 'reviewer') return fail(next, 'Only the Reviewer role can reject content.', 'BLOCKED');
    const version = next.contentVersions.find((v) => v.id === payload.value);
    if (!version) return fail(next, 'Content version not found.');
    const reason = String(payload.reason || '').trim();
    if (!reason) return fail(next, 'A rejection reason is required.');
    version.status = 'rejected';
    version.rejectionReason = reason;
    if (!next.contentVersions.some((v) => v.status === 'approved')) campaign.approvalState = 'pending';
    return ok(next, `Content version v${version.versionNo} rejected with a reason.`);
  }

  if (action === 'publish-content') {
    if (!['owner', 'admin'].includes(next.role)) return fail(next, 'Only the Owner or Admin/Finance role can schedule publication.', 'BLOCKED');
    const approved = next.contentVersions.find((v) => v.status === 'approved');
    if (!approved) return fail(next, 'Publication blocked: no approved content version exists.', 'BLOCKED');
    if (campaign.escrowMinor <= 0) return fail(next, 'Publication blocked: fund the campaign escrow first.', 'BLOCKED');
    const pub = {
      id: `pub-${next.publications.length + 1}`,
      versionId: approved.id,
      platform: 'instagram',
      publishedAt: next.day,
      evidenceState: 'UNVERIFIED',
      demo: true,
    };
    next.publications.push(pub);
    log(next, `DEMO publication recorded locally for content v${approved.versionNo}; no external post was made.`, 'UNVERIFIED');
    return ok(next, 'Demo publication recorded locally (UNVERIFIED evidence). Nothing was posted to a real platform.');
  }

  return fail(next, `Unknown content action: ${action}`);
}

function applyTasks(next, action, payload, task) {
  if (action === 'assign-task') {
    if (!['owner', 'admin'].includes(next.role)) return fail(next, 'Only the Owner or Admin/Finance role can assign tasks.', 'BLOCKED');
    if (next.campaign.state !== 'live') return fail(next, 'Assign blocked: launch the campaign first.', 'BLOCKED');
    if (task.state !== 'draft') return fail(next, `Task cannot be assigned from state ${task.state}.`);
    task.state = 'assigned';
    task.assignedTo = 'promoter-demo';
    return ok(next, 'Task assigned to demo promoter.');
  }
  if (action === 'submit-proof') {
    if (next.role !== 'promoter') return fail(next, 'Switch to the Promoter role to submit proof.', 'BLOCKED');
    if (task.state !== 'assigned') return fail(next, `Proof can only be submitted from assigned (task is ${task.state}).`);
    const url = String(payload.url || '').trim();
    if (!/^https?:\/\/[^\s]+$/i.test(url)) return fail(next, 'A public http(s) proof URL is required.');
    task.state = 'submitted';
    task.submission = { url, submittedAt: next.day, idempotencyKey: `demo-sub-${task.id}` };
    task.rejectionReason = null;
    return ok(next, 'Proof submitted. It still needs independent verification.');
  }
  if (action === 'verify-task') {
    if (next.role !== 'reviewer') return fail(next, 'Only the Reviewer role can verify submissions (a promoter cannot verify their own work).', 'BLOCKED');
    if (task.state !== 'submitted') return fail(next, `Only submitted tasks can be verified (task is ${task.state}).`);
    task.state = 'approved';
    task.verifications.push({ reviewer: 'reviewer-demo', decision: 'verified', at: next.day });
    return ok(next, 'Task verified by an independent reviewer. It is now eligible for one reward intent.');
  }
  if (action === 'reject-task') {
    if (next.role !== 'reviewer') return fail(next, 'Only the Reviewer role can reject submissions.', 'BLOCKED');
    if (task.state !== 'submitted') return fail(next, `Only submitted tasks can be rejected (task is ${task.state}).`);
    const reason = String(payload.reason || '').trim();
    if (!reason) return fail(next, 'A rejection reason is required.');
    task.state = 'rejected';
    task.rejectionReason = reason;
    return ok(next, 'Submission rejected with a reason.');
  }
  return fail(next, `Unknown task action: ${action}`);
}

function applyRewards(next, action, payload) {
  const reward = next.reward;
  const task = next.tasks[0];
  if (action === 'create-reward-intent') {
    if (reward) return fail(next, 'This eligible source already has a reward intent (one reward per source).');
    if (task.state !== 'approved') return fail(next, 'Verify a task submission before creating its reward intent.', 'BLOCKED');
    if (!['owner', 'admin'].includes(next.role)) return fail(next, 'Only the Owner or Admin/Finance role can reserve a reward.', 'BLOCKED');
    if (next.campaign.escrowMinor < task.rewardMinor) return fail(next, 'Campaign escrow cannot cover this reward (reserve overdraft refused).', 'BLOCKED');
    next.reward = {
      id: 'reward-1',
      sourceType: 'task',
      sourceId: task.id,
      amountMinor: task.rewardMinor,
      state: 'RESERVED',
      method: null,
      attempts: [],
    };
    return ok(next, `Reward intent reserved for ${formatNaira(task.rewardMinor)} against campaign escrow.`, 'RESERVED');
  }
  if (!reward) return fail(next, 'Create a reward intent first.', 'BLOCKED');

  if (action === 'select-reward-method') {
    const method = String(payload.value || '');
    if (!['cash', 'data'].includes(method)) return fail(next, 'Choose cash or data.');
    if (reward.attempts.length > 0 || ['PROCESSING', 'UNKNOWN', 'REQUIRES_REVIEW', 'SETTLED'].includes(reward.state)) {
      return fail(next, 'Reward method cannot change after fulfilment has started.', 'BLOCKED');
    }
    reward.method = method;
    if (reward.state === 'RESERVED') reward.state = 'AWAITING_METHOD';
    return ok(next, `Reward method set to ${method}.`);
  }

  if (action === 'dispatch-reward') {
    if (!reward.method) return fail(next, 'Choose a reward method first.', 'BLOCKED');
    if (['PROCESSING', 'UNKNOWN', 'REQUIRES_REVIEW', 'SETTLED'].includes(reward.state)) {
      return fail(next, 'Outcome is unresolved or settled: no retry and no fallback provider is allowed.', 'BLOCKED');
    }
    const provider = reward.method === 'cash' ? 'Opay' : 'MTN';
    return fail(next, `${provider} is NOT CONFIGURED. Fail closed: no attempt was created and no fallback provider was tried.`, 'BLOCKED');
  }

  if (action === 'simulate-outcome') {
    if (!reward.method) return fail(next, 'Choose a reward method before simulating a provider callback.', 'BLOCKED');
    if (reward.state === 'SETTLED') return fail(next, 'A settled reward is immutable.', 'BLOCKED');
    if (['PROCESSING', 'UNKNOWN', 'REQUIRES_REVIEW'].includes(reward.state)) {
      return fail(next, 'Previous outcome is unresolved: no retry or fallback provider is allowed until reconciliation.', 'BLOCKED');
    }
    const map = {
      settled: 'SETTLED', failed: 'FAILED', processing: 'PROCESSING',
      unknown: 'UNKNOWN', requires_review: 'REQUIRES_REVIEW',
    };
    const mapped = map[String(payload.value || '')];
    if (!mapped) return fail(next, 'Choose a simulated outcome.');
    const provider = reward.method === 'cash' ? 'Opay' : 'MTN';
    const attempt = {
      attemptNo: reward.attempts.length + 1,
      provider,
      amountMinor: reward.amountMinor,
      state: mapped,
      simulated: true,
    };
    reward.attempts.push(attempt);
    reward.state = mapped;
    return ok(next, `DEMO: simulated ${provider} callback recorded as attempt #${attempt.attemptNo} → ${mapped}.`, mapped);
  }

  if (action === 'reconcile-reward') {
    if (!['PROCESSING', 'UNKNOWN', 'REQUIRES_REVIEW'].includes(reward.state)) {
      return fail(next, 'Reconciliation only applies while the outcome is ambiguous (PROCESSING, UNKNOWN or REQUIRES_REVIEW).', 'BLOCKED');
    }
    const map = { settled: 'SETTLED', failed: 'FAILED' };
    const mapped = map[String(payload.value || '')];
    if (!mapped) return fail(next, 'Choose reconciled or definitive failure.');
    const last = reward.attempts[reward.attempts.length - 1];
    if (last) last.state = mapped;
    reward.state = mapped;
    return ok(next, `Reconciliation resolved the ambiguous attempt → ${mapped}.`, mapped);
  }

  return fail(next, `Unknown reward action: ${action}`);
}

function applyCompetition(next, action) {
  const c = next.competitions;
  if (action === 'fund-competition-pool') {
    if (c.fundedMinor >= c.poolMinor) return fail(next, 'The demo prize pool is already funded.');
    c.fundedMinor = c.poolMinor;
    return ok(next, `Demo prize pool funded and reserved (${formatNaira(c.poolMinor)}).`, 'RESERVED');
  }
  if (action === 'publish-competition-results') {
    if (c.fundedMinor < c.poolMinor) return fail(next, 'Fund the prize pool before publishing results.', 'BLOCKED');
    if (c.resultsPublished) return fail(next, 'Results are already published.');
    if (c.entries.some((e) => !e.scored)) return fail(next, 'Every entry needs a published-rubric score first.', 'BLOCKED');
    c.resultsPublished = true;
    return ok(next, 'Deterministic demo results published (version 1).');
  }
  if (action === 'award-competition-prize') {
    if (c.fundedMinor < c.poolMinor) return fail(next, 'Prize cannot be awarded before the pool is funded.', 'BLOCKED');
    if (!c.resultsPublished) return fail(next, 'Publish results before awarding the prize.', 'BLOCKED');
    if (c.prizeAwarded) return fail(next, 'The demo prize is already awarded.');
    c.prizeAwarded = true;
    log(next, 'DEMO prize awarded locally; reward provider payout is NOT CONFIGURED.', 'BLOCKED');
    return ok(next, 'Demo prize marked awarded locally. Reward provider payout is NOT CONFIGURED, so no money moved.');
  }
  return fail(next, `Unknown competition action: ${action}`);
}

function applyCreator(next, payload) {
  const agreement = next.creator.agreements.find((a) => a.id === payload.agreementId);
  if (!agreement) return fail(next, 'Choose a creator agreement type.');
  const gross = parseInteger(payload.gross);
  if (!Number.isFinite(gross) || gross <= 0) return fail(next, 'Enter a positive whole gross amount in kobo.');
  const split = computeCreatorSplit(gross, agreement.creatorBp);
  if (!split) return fail(next, 'Share percentage must be the agreed 30% or 20%.');
  const line = {
    id: `receipt-${next.creator.nextReceiptNo}`,
    receiptNo: next.creator.nextReceiptNo,
    agreementId: agreement.id,
    label: agreement.label,
    bookedAt: next.day,
    ...split,
  };
  next.creator.nextReceiptNo += 1;
  next.creator.lines.unshift(line);
  return ok(next, `Receipt booked: ${formatNaira(split.grossMinor)} = ${formatNaira(split.creatorShareMinor)} creator + ${formatNaira(split.platformShareMinor)} Promota.`);
}

function applyGrowth(next, action, payload) {
  const g = next.growth;
  if (action === 'advance-demo-day') {
    next.day = nextDay(next.day);
    return ok(next, `Demo clock advanced to ${next.day}.`, 'DEMO');
  }
  if (action === 'checkin') {
    if (next.role !== 'promoter') return fail(next, 'Switch to the Promoter role to check in.', 'BLOCKED');
    if (g.lastCheckinDay === next.day) return fail(next, `Already checked in for ${next.day} (Africa/Lagos).`, 'BLOCKED');
    g.streak = g.lastCheckinDay === previousDay(next.day) ? g.streak + 1 : 1;
    g.lastCheckinDay = next.day;
    g.checkins += 1;
    g.xp += g.xpPerCheckin;
    return ok(next, `Check-in recorded for ${next.day}: +${g.xpPerCheckin} XP, streak ${g.streak} day(s). No draw ticket: promotional_draws flag is off.`);
  }
  if (action === 'record-referral') {
    if (next.role !== 'promoter') return fail(next, 'Switch to the Promoter role to record a direct referral.', 'BLOCKED');
    if (g.referrals.qualifiedThisMonth >= g.referrals.cap) {
      return fail(next, `Monthly cap of ${g.referrals.cap} qualified referrals reached.`, 'BLOCKED');
    }
    g.referrals.qualifiedThisMonth += 1;
    g.referrals.bonusTotalMinor += GROWTH_POLICY.referralBonusMinor;
    return ok(next, `Direct referral ${g.referrals.qualifiedThisMonth}/${g.referrals.cap} qualified. One-time demo bonus ${formatNaira(GROWTH_POLICY.referralBonusMinor)}; no downline earnings.`);
  }
  if (action === 'grant-raffle-ticket') {
    if (!next.raffle.flagEnabled) return fail(next, 'promotional_draws flag is off pending legal review: no ticket can be granted.', 'BLOCKED');
    return fail(next, 'Draws remain disabled in this prototype.', 'BLOCKED');
  }
  if (action === 'buy-raffle-ticket') {
    return fail(next, 'Paid raffle tickets are not supported. Draw entries are free only.', 'BLOCKED');
  }
  return fail(next, `Unknown growth action: ${action}`);
}

function applyAssistant(next, action, payload) {
  const a = next.assistant;
  if (action === 'propose-tool') {
    const tool = String(payload.tool || a.selectedTool || '').trim();
    const prompt = String(payload.prompt || '').trim();
    if (!prompt) return fail(next, 'Describe what you want the assistant to do first.');
    if (!tool) return fail(next, 'Choose a tool.');
    const proposal = {
      id: `proposal-${a.nextProposalNo}`,
      tool,
      prompt,
      requestedBy: next.role,
      requiresApproval: APPROVAL_REQUIRED_TOOLS.includes(tool),
      status: 'denied',
      approverId: null,
      reason: null,
      executed: false,
    };
    if (FORBIDDEN_TOOLS.includes(tool) || !ALLOWED_TOOLS.includes(tool)) {
      proposal.reason = 'not on the assistant allow-list; refused before any provider call';
      a.nextProposalNo += 1;
      a.proposals.unshift(proposal);
      return fail(next, `Tool "${tool}" denied: not on the assistant allow-list. No provider call was made.`, 'DENIED');
    }
    proposal.status = proposal.requiresApproval ? 'awaiting_approval' : 'proposed';
    a.nextProposalNo += 1;
    a.proposals.unshift(proposal);
    if (proposal.requiresApproval) {
      return ok(next, `Tool "${tool}" proposed. It requires second-person approval before execution.`, 'AWAITING_APPROVAL');
    }
    return ok(next, `Tool "${tool}" proposed (read/draft only). Execution needs a configured provider.`, 'PROPOSED');
  }

  const proposal = a.proposals.find((p) => p.id === payload.value);
  if (!proposal) return fail(next, 'Proposal not found.');

  if (action === 'approve-proposal') {
    if (next.role !== 'reviewer') return fail(next, 'Only the Reviewer role can approve assistant proposals.', 'BLOCKED');
    if (proposal.status === 'denied') return fail(next, 'Denied tools cannot be approved.', 'BLOCKED');
    if (proposal.status === 'approved') return fail(next, 'This proposal is already approved.');
    if (proposal.status !== 'awaiting_approval') return fail(next, 'This tool does not require approval.', 'BLOCKED');
    if (proposal.requestedBy === 'reviewer') return fail(next, 'The requester cannot approve their own proposal (maker-checker).', 'BLOCKED');
    proposal.status = 'approved';
    proposal.approverId = 'reviewer';
    return ok(next, `Proposal "${proposal.tool}" approved by a different person (maker-checker).`);
  }

  if (action === 'execute-proposal') {
    if (proposal.status === 'denied') return fail(next, 'Denied tools cannot be executed.', 'BLOCKED');
    if (proposal.executed) return fail(next, 'This proposal was already executed.');
    if (proposal.requiresApproval && proposal.status !== 'approved') {
      return fail(next, 'Second-person approval is required before execution.', 'BLOCKED');
    }
    return fail(next, 'Assistant provider is NOT CONFIGURED. Fail closed: no tool was executed and no provider was called.', 'BLOCKED');
  }

  return fail(next, `Unknown assistant action: ${action}`);
}

/**
 * Apply one named action to a copy of state. Unknown actions throw so tests
 * and the UI contract catch a button wired to nothing.
 */
export function applyAction(state, action, payload = {}) {
  if (!SUPPORTED_ACTIONS.includes(action)) throw new Error(`Unsupported prototype action: ${action}`);
  const next = structuredClone(state);

  switch (action) {
    case 'set-tab': return applyTab(next, payload);
    case 'set-role': return applyRole(next, payload);
    case 'reset-demo': {
      const fresh = createInitialState();
      fresh.tab = next.tab;
      fresh.role = next.role;
      fresh.notice = { kind: 'success', text: 'Demo data reset to its initial reference state.' };
      return fresh;
    }
    case 'dismiss-notice': next.notice = null; return next;
    case 'fund-escrow': {
      const amount = parseInteger(payload.amount);
      if (!Number.isFinite(amount) || amount <= 0) return fail(next, 'Enter a positive whole kobo amount to fund demo escrow.');
      const remaining = next.campaign.budgetMinor - next.campaign.escrowMinor;
      if (remaining <= 0) return fail(next, 'Escrow already covers the full demo budget.');
      if (amount > remaining) return fail(next, `Amount exceeds remaining demo budget (${formatNaira(remaining)}).`);
      next.campaign.escrowMinor += amount;
      return ok(next, `DEMO escrow funded by ${formatNaira(amount)}. Total escrow ${formatNaira(next.campaign.escrowMinor)}. No transfer occurred.`, 'RESERVED');
    }
    case 'launch-campaign': {
      if (!['owner', 'admin'].includes(next.role)) return fail(next, 'Only the Owner or Admin/Finance role can launch the campaign.', 'BLOCKED');
      if (next.campaign.escrowMinor <= 0) return fail(next, 'Launch blocked: fund campaign escrow first.', 'BLOCKED');
      if (!next.contentVersions.some((v) => v.status === 'approved')) return fail(next, 'Launch blocked: approve a content version first.', 'BLOCKED');
      if (next.campaign.state === 'live') return fail(next, 'The campaign is already live.');
      next.campaign.state = 'live';
      return ok(next, 'DEMO campaign is live (local state only).');
    }
    case 'add-content-version':
    case 'approve-content':
    case 'reject-content':
    case 'publish-content':
      return applyContent(next, action, payload);
    case 'assign-task':
    case 'submit-proof':
    case 'verify-task':
    case 'reject-task':
      return applyTasks(next, action, payload, next.tasks[0]);
    case 'create-reward-intent':
    case 'select-reward-method':
    case 'dispatch-reward':
    case 'simulate-outcome':
    case 'reconcile-reward':
      return applyRewards(next, action, payload);
    case 'fund-competition-pool':
    case 'publish-competition-results':
    case 'award-competition-prize':
      return applyCompetition(next, action);
    case 'book-content-receipt':
      return applyCreator(next, payload);
    case 'checkin':
    case 'advance-demo-day':
    case 'record-referral':
    case 'grant-raffle-ticket':
    case 'buy-raffle-ticket':
      return applyGrowth(next, action, payload);
    case 'propose-tool':
    case 'approve-proposal':
    case 'execute-proposal':
      return applyAssistant(next, action, payload);
    default:
      throw new Error(`Unhandled prototype action: ${action}`);
  }
}
