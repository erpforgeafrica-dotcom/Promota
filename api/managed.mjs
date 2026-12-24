/**
 * managed.mjs — status-only endpoints for the managed-promotions layer.
 *
 * Reports secret-free provider readiness (configured / NOT CONFIGURED plus
 * missing env variable NAMES only). It never returns env values, never calls
 * a provider, and refuses anyone without an owner/admin/finance session.
 */
import * as session from './session.mjs';
import * as messaging from '../providers/messaging.mjs';
import * as rewardAdapters from '../providers/rewardAdapters.mjs';
import * as assistant from '../providers/assistant.mjs';

const ok = (body, status = 200) => ({ status, body });
const fail = (message, status = 400) => ({ status, body: { error: message } });
const STATUS_ROLES = new Set(['owner', 'admin', 'finance']);

/** GET /api/managed/providers/status */
export async function providerStatus(req) {
  const token = session.bearer(req);
  const claims = token ? session.verify(token) : null;
  if (!claims) return fail('sign in required', 401);
  if (!STATUS_ROLES.has(claims.role)) return fail('finance/admin role required', 403);
  return ok({
    providers: {
      messaging: messaging.channelStatus(),
      rewards: rewardAdapters.providerStatus(),
      assistant: assistant.status(),
    },
  });
}
