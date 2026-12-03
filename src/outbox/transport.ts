import type { SupabaseClient } from '@supabase/supabase-js';
import type { DeleteEntry, Outcome, SetAnswer, SetEntry, Transport } from './outbox';

/** The phone only labels what went wrong with the call. The server decides what it means for a set. */
export function classifyFailure(input: { status?: number | null; code?: string | null; message?: string | null }): 'auth' | 'network' | 'server' {
  if (input.status === 401 || input.code === 'PGRST301' || input.code === 'PGRST303' || /jwt|not signed in|sign in required/i.test(input.message ?? '')) return 'auth';
  // No HTTP status means the request never got an answer: offline, a dropped connection or a DNS failure.
  if (!input.status) return 'network';
  return 'server';
}

const isAnswer = (x: unknown): x is SetAnswer =>
  typeof x === 'object' && x !== null && typeof (x as SetAnswer).id === 'string' && typeof (x as SetAnswer).status === 'string';

function answers(data: unknown): SetAnswer[] | null {
  const list = Array.isArray(data) ? data : (data as { results?: unknown } | null)?.results;
  return Array.isArray(list) && list.every(isAnswer) ? list : null;
}

export function supabaseTransport(client: () => SupabaseClient | null, deviceId: () => string | null): Transport {
  const body = (e: SetEntry) => ({
    ...e.payload,
    deviceId: e.payload.deviceId ?? deviceId(),
    ...(e.challengeId ? { challengeId: e.challengeId } : {}),
  });

  return {
    async sendSets(entries: SetEntry[], challenge: boolean): Promise<Outcome> {
      const c = client();
      if (!c) return { kind: 'auth', error: 'not signed in' };
      const payloads = entries.map(body);
      if (!challenge) {
        const { data, error, status } = await c.rpc('submit_sets', { p: payloads });
        if (error) return { kind: classifyFailure({ status, code: error.code, message: error.message }), error: error.message };
        const results = answers(data);
        return results ? { kind: 'answered', results } : { kind: 'server', error: 'unexpected answer' };
      }
      const { data, error } = await c.functions.invoke('submit-set', { body: { entries: payloads } });
      if (error) {
        const context = (error as { context?: unknown }).context;
        const status = context && typeof (context as Response).status === 'number' ? (context as Response).status : 0;
        return { kind: classifyFailure({ status, message: error.message }), error: error.message };
      }
      const results = answers(data);
      return results ? { kind: 'answered', results } : { kind: 'server', error: 'unexpected answer' };
    },

    async sendDelete(entry: DeleteEntry): Promise<Outcome> {
      const c = client();
      if (!c) return { kind: 'auth', error: 'not signed in' };
      const { error, status } = await c.rpc('delete_set', { p_client_set_id: entry.clientSetId });
      // A data or constraint error means the server will never take this delete; there is nothing left to send.
      if (!error || /^(22|23)/.test(error.code ?? '')) return { kind: 'answered', results: [{ id: entry.clientSetId, status: 'accepted' }] };
      return { kind: classifyFailure({ status, code: error.code, message: error.message }), error: error.message };
    },
  };
}
