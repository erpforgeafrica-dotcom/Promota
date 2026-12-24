/**
 * rewardAdapters.mjs — fail-closed reward/payout provider adapters.
 *
 * One normalised contract across cash (bank transfer) and closed-loop
 * rewards (airtime/data). Every adapter is configuration-gated: without its
 * own env credentials it refuses locally and sends nothing.
 *
 * Outcome classification is deliberately strict:
 *   - `settled` requires an explicit provider success status AND a provider
 *     reference. A bare 2xx is never treated as settled.
 *   - `unknown` covers timeouts, network failures, 5xx, 429/408 and 2xx with
 *     missing/ambiguous status. Callers must NOT retry or switch provider on
 *     `unknown`; reconciliation decides.
 *   - `failed` means a definitive provider refusal. Only a definitive failure
 *     (or an explicit reconciliation result) may release a new attempt.
 *   - `not_configured` means no credential exists; nothing was sent.
 *
 * No provider fallback happens inside this module. Selection only chooses a
 * configured adapter for the method; once an attempt is sent, the outcome
 * belongs to that attempt.
 */
const env = (name) => String(process.env[name] || '').trim();

const PROVIDERS = {
  flutterwave: { methods: ['cash'], env: ['FLUTTERWAVE_SECRET_KEY', 'FLUTTERWAVE_PAYOUT_URL'], refKey: 'reference' },
  opay: { methods: ['cash'], env: ['OPAY_API_KEY', 'OPAY_BASE_URL'], refKey: 'reference' },
  moniepoint: { methods: ['cash'], env: ['MONIEPOINT_API_KEY', 'MONIEPOINT_BASE_URL'], refKey: 'reference' },
  monnify: { methods: ['cash'], env: ['MONNIFY_API_KEY', 'MONNIFY_BASE_URL'], refKey: 'reference' },
  mtn: { methods: ['airtime', 'data'], env: ['MTN_API_KEY', 'MTN_BASE_URL'], refKey: 'reference' },
  glo: { methods: ['airtime', 'data'], env: ['GLO_API_KEY', 'GLO_BASE_URL'], refKey: 'reference' },
  airtel: { methods: ['airtime', 'data'], env: ['AIRTEL_API_KEY', 'AIRTEL_BASE_URL'], refKey: 'reference' },
};

export const METHODS = Object.freeze(['cash', 'airtime', 'data']);
export const REWARD_PROVIDERS = Object.freeze(Object.keys(PROVIDERS));

function missingEnv(name) {
  const def = PROVIDERS[name];
  if (!def) return ['unknown provider'];
  return def.env.filter((key) => !env(key));
}

export function isConfigured(provider) {
  return Boolean(PROVIDERS[provider]) && missingEnv(provider).length === 0;
}

/** Secret-free readiness report for status pages and health checks. */
export function providerStatus() {
  return REWARD_PROVIDERS.map((provider) => {
    const configured = isConfigured(provider);
    return {
      provider,
      methods: [...PROVIDERS[provider].methods],
      configured,
      label: configured ? 'CONFIGURED' : 'NOT CONFIGURED',
      missing: configured ? [] : missingEnv(provider),
    };
  });
}

/** Which providers can serve a method right now, in declared order. */
export function configuredProvidersFor(method) {
  return REWARD_PROVIDERS.filter((p) => PROVIDERS[p].methods.includes(method) && isConfigured(p));
}

export function selectProvider(method) {
  return configuredProvidersFor(method)[0] || null;
}

/**
 * Attempt policy shared with the DB triggers: only a definitive FAILED
 * outcome releases the intent for another attempt. Ambiguous or in-flight
 * outcomes are never retried and never failed over.
 */
export function canCreateAttempt(intentState) {
  // A fresh intent (RESERVED/AWAITING_METHOD) or one whose only attempt ended
  // in a definitive FAILED may be attempted. PROCESSING/UNKNOWN/REQUIRES_REVIEW
  // and SETTLED may not.
  return ['READY', 'RESERVED', 'AWAITING_METHOD', 'FAILED'].includes(intentState);
}

export function isRetryableOutcome(state) {
  return state === 'FAILED';
}

function outcome(provider, state, extra = {}) {
  return {
    provider,
    state,
    settled: state === 'settled',
    definitive: state === 'failed',
    fallbackAllowed: false,
    ...extra,
  };
}

function endpointFor(provider, method) {
  const key = PROVIDERS[provider].env[1];
  const base = env(key).replace(/\/+$/, '');
  if (method === 'cash') return env('FLUTTERWAVE_PAYOUT_URL') || `${base}/payouts`;
  return `${base}/rewards`;
}

/**
 * Submit one reward attempt to one provider. Returns a normalised outcome;
 * never throws for transport errors and never calls fetch for an unconfigured
 * provider or invalid input.
 */
export async function fulfil(input = {}, deps = {}) {
  const provider = String(input.provider || '');
  const method = String(input.method || '');
  const reference = String(input.reference || '').trim();
  const amountMinor = Number(input.amountMinor);
  const currency = String(input.currency || 'NGN').toUpperCase();
  const destination = String(input.destination || '').trim();

  if (!PROVIDERS[provider]) return outcome(provider, 'not_configured', { error: `unknown reward provider: ${provider}` });
  if (!PROVIDERS[provider].methods.includes(method)) {
    return outcome(provider, 'failed', { error: `${provider} does not support method ${method}`, attemptCreated: false });
  }
  if (!reference || !destination || !Number.isInteger(amountMinor) || amountMinor <= 0 || currency.length !== 3) {
    return outcome(provider, 'failed', { error: 'reference, destination, positive integer amountMinor and currency are required', attemptCreated: false });
  }
  if (!isConfigured(provider)) {
    const missing = missingEnv(provider);
    return outcome(provider, 'not_configured', {
      error: `${provider} is NOT CONFIGURED (missing ${missing.join(', ')}); no attempt sent`,
      missing, attemptCreated: false,
    });
  }

  const f = deps.fetchFn || globalThis.fetch;
  const timeout = deps.timeoutMs || 20000;
  const key = env(PROVIDERS[provider].env[0]);
  const url = endpointFor(provider, method);
  const body = {
    reference,
    amount_minor: amountMinor,
    currency,
    destination,
    network: input.network || null,
    idempotency_key: input.idempotencyKey || reference,
  };

  let res;
  let payload = null;
  try {
    res = await f(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        'idempotency-key': String(input.idempotencyKey || reference),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    const raw = await res.text();
    try { payload = raw ? JSON.parse(raw) : null; } catch { payload = null; }
  } catch (e) {
    // Timeout / socket failure: the provider may have processed the payout.
    return outcome(provider, 'unknown', {
      attemptCreated: true, error: String(e.message || e).slice(0, 200),
      note: 'transport failure: outcome UNKNOWN, do not retry or switch provider',
    });
  }

  const httpStatus = res.status;
  if (httpStatus >= 500 || httpStatus === 429 || httpStatus === 408) {
    return outcome(provider, 'unknown', {
      attemptCreated: true, httpStatus,
      error: String(payload?.message || payload?.error || `HTTP ${httpStatus}`).slice(0, 200),
      note: 'ambiguous gateway response: outcome UNKNOWN',
    });
  }
  if (!res.ok) {
    return outcome(provider, 'failed', {
      attemptCreated: true, httpStatus,
      error: String(payload?.message || payload?.error || payload?.detail || `HTTP ${httpStatus}`).slice(0, 200),
      note: 'definitive provider refusal',
    });
  }

  const status = String(payload?.status ?? payload?.state ?? payload?.data?.status ?? '').trim().toLowerCase();
  const providerRef = String(
    payload?.provider_ref ?? payload?.[PROVIDERS[provider].refKey] ?? payload?.id
    ?? payload?.data?.reference ?? payload?.data?.id ?? ''
  ).trim();
  const okFlag = payload?.ok ?? payload?.success;
  const success = ['success', 'successful', 'completed', 'complete', 'paid', 'settled', 'fulfilled'].includes(status)
    || (okFlag === true && Boolean(providerRef));
  const failed = ['failed', 'declined', 'rejected', 'reversed', 'cancelled'].includes(status)
    || payload?.ok === false || payload?.success === false;
  const pending = ['pending', 'processing', 'submitted', 'queued', 'initiated', 'accepted', 'in_progress'].includes(status);

  if (failed && !success) {
    return outcome(provider, 'failed', {
      attemptCreated: true, httpStatus,
      error: String(payload?.message || payload?.error || 'provider declined the reward').slice(0, 200),
      providerRef: providerRef || null,
    });
  }
  if (success) {
    if (!providerRef) {
      // The provider claimed success without an auditable reference.
      return outcome(provider, 'unknown', {
        attemptCreated: true, httpStatus,
        error: 'provider reported success without a provider reference',
        note: 'cannot mark settled without an auditable provider reference',
      });
    }
    return outcome(provider, 'settled', { attemptCreated: true, httpStatus, providerRef });
  }
  if (pending) {
    return outcome(provider, 'processing', {
      attemptCreated: true, httpStatus, providerRef: providerRef || null,
      note: 'provider reports in-flight; await status/reconciliation',
    });
  }
  return outcome(provider, 'unknown', {
    attemptCreated: true, httpStatus, providerRef: providerRef || null,
    error: `ambiguous provider status: ${status || 'missing'}`,
    note: '2xx without explicit settlement is not proof of payment',
  });
}
