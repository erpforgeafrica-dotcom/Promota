/**
 * assistant.mjs — fail-closed assistant tool gateway.
 *
 * The assistant may only propose tools on an explicit allow-list that mirrors
 * the database constraint `agent_tool_runs_tool_name_check`. Money movement,
 * publishing to social channels, role changes and winner selection are NOT
 * tools and are refused before any provider call.
 *
 * Side-effectful tools require a separate human approval (maker-checker:
 * the requester cannot approve their own proposal). Even with an approval,
 * execution needs a configured AI provider; with no configuration the call
 * fails closed with NOT_CONFIGURED and no network request is made.
 */
const env = (name) => String(process.env[name] || '').trim();

/** Keep in lock-step with db/migrations/0027_*.sql agent_tool_runs.tool_name. */
export const ALLOWED_TOOLS = Object.freeze([
  'read_campaign',
  'draft_content',
  'suggest_caption',
  'describe_image',
  'transcribe_media',
  'generate_image_variant',
  'create_media_job',
  'summarize_report',
  'support_reply_draft',
]);

/** Tools with side effects that require approval from a second person. */
export const APPROVAL_REQUIRED_TOOLS = Object.freeze([
  'generate_image_variant',
  'create_media_job',
]);

/** Explicitly forbidden capability names (defence in depth; tests assert refusal). */
export const FORBIDDEN_TOOLS = Object.freeze([
  'payout.create', 'payout', 'pay_reward', 'send_money', 'refund_payment',
  'publish_content', 'publish', 'post_social', 'assign_role', 'change_role',
  'select_winner', 'draw_raffle', 'approve_payout', 'change_reward_method',
  'delete_data', 'read_secret',
]);

export function isAllowedTool(name) {
  return ALLOWED_TOOLS.includes(name);
}

export function requiresApproval(name) {
  return APPROVAL_REQUIRED_TOOLS.includes(name);
}

export function providerConfig() {
  const missing = ['AI_PROVIDER_URL', 'AI_API_KEY', 'AI_MODEL'].filter((k) => !env(k));
  return {
    configured: missing.length === 0,
    label: missing.length === 0 ? 'CONFIGURED' : 'NOT CONFIGURED',
    model: env('AI_MODEL') || null,
    missing,
  };
}

/** Secret-free status for the status route and prototype. */
export function status() {
  return {
    provider: providerConfig(),
    allowedTools: [...ALLOWED_TOOLS],
    approvalRequiredTools: [...APPROVAL_REQUIRED_TOOLS],
  };
}

/**
 * Validate and record a proposed tool run. Pure and offline: returns a
 * proposal object; persistence is the caller's job.
 */
export function proposeToolRun(input = {}) {
  const toolName = String(input.toolName || '').trim();
  const requestedBy = String(input.requestedBy || '').trim();
  if (!requestedBy) {
    return { status: 'denied', toolName, reason: 'requestedBy is required', requiresApproval: false };
  }
  if (FORBIDDEN_TOOLS.includes(toolName) || !isAllowedTool(toolName)) {
    return {
      status: 'denied',
      toolName,
      reason: `${toolName || '(empty)'} is not on the assistant allow-list; no provider call made`,
      requiresApproval: false,
      providerCalled: false,
    };
  }
  const args = input.arguments;
  if (args !== undefined && (args === null || typeof args !== 'object' || Array.isArray(args))) {
    return { status: 'denied', toolName, reason: 'arguments must be an object', requiresApproval: requiresApproval(toolName) };
  }
  const serialised = JSON.stringify(args || {});
  if (/(api[_-]?key|secret|token|password|pin|cvv)/i.test(serialised)) {
    return {
      status: 'denied', toolName,
      reason: 'arguments appear to contain a credential; assistant tools never receive secrets',
      requiresApproval: requiresApproval(toolName),
    };
  }
  const needsApproval = requiresApproval(toolName);
  return {
    status: needsApproval ? 'awaiting_approval' : 'proposed',
    toolName,
    requestedBy,
    arguments: args || {},
    requiresApproval: needsApproval,
    approverId: null,
    providerCalled: false,
  };
}

/** Apply a maker-checker approval to a proposal (returns a new object). */
export function approveProposal(proposal, approverId) {
  if (!proposal || proposal.status === 'denied') {
    return { ...(proposal || {}), error: 'a denied or missing proposal cannot be approved' };
  }
  if (!approverId) return { ...proposal, error: 'approverId is required' };
  if (approverId === proposal.requestedBy) {
    return { ...proposal, error: 'the requester cannot approve their own assistant proposal' };
  }
  if (!proposal.requiresApproval) return { ...proposal, error: 'this tool does not need approval' };
  return { ...proposal, status: 'approved', approverId, approvedAt: new Date().toISOString() };
}

/**
 * Execute an approved/proposed tool through the AI provider.
 * Fail closed on: missing approval, unconfigured provider, forbidden tool.
 */
export async function executeToolRun(proposal, deps = {}) {
  if (!proposal || proposal.status === 'denied') {
    return { ok: false, status: 'denied', executed: false, error: 'tool run was denied' };
  }
  if (!isAllowedTool(proposal.toolName)) {
    return { ok: false, status: 'denied', executed: false, error: 'tool is not on the allow-list' };
  }
  if (requiresApproval(proposal.toolName)) {
    if (proposal.status !== 'approved' || !proposal.approverId) {
      return { ok: false, status: 'awaiting_approval', executed: false, error: 'second-person approval is required before execution' };
    }
    if (proposal.approverId === proposal.requestedBy) {
      return { ok: false, status: 'denied', executed: false, error: 'requester cannot approve their own tool run' };
    }
  }
  const cfg = providerConfig();
  if (!cfg.configured) {
    return {
      ok: false, status: 'not_configured', executed: false, providerCalled: false,
      error: `assistant provider is NOT CONFIGURED (missing ${cfg.missing.join(', ')})`,
    };
  }
  const f = deps.fetchFn || globalThis.fetch;
  try {
    const res = await f(env('AI_PROVIDER_URL'), {
      method: 'POST',
      headers: { authorization: `Bearer ${env('AI_API_KEY')}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: env('AI_MODEL'),
        tool: proposal.toolName,
        arguments: proposal.arguments || {},
        requested_by: proposal.requestedBy,
        approved_by: proposal.approverId || null,
      }),
      signal: AbortSignal.timeout(deps.timeoutMs || 30000),
    });
    const text = await res.text();
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
    if (!res.ok) {
      return { ok: false, status: 'failed', executed: false, httpStatus: res.status, error: String(payload?.error || `HTTP ${res.status}`).slice(0, 200) };
    }
    if (!payload || typeof payload !== 'object' || payload.output === undefined) {
      return { ok: false, status: 'unknown', executed: false, httpStatus: res.status, error: 'provider returned 2xx without a result; not treated as success' };
    }
    if (payload.tool && payload.tool !== proposal.toolName) {
      return { ok: false, status: 'denied', executed: false, error: 'provider attempted a different tool than the approved one' };
    }
    return { ok: true, status: 'executed', executed: true, output: payload.output, usage: payload.usage || null };
  } catch (e) {
    return { ok: false, status: 'unknown', executed: false, error: String(e.message || e).slice(0, 200) };
  }
}
