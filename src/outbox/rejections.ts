import type { SupabaseClient } from '@supabase/supabase-js';

/** A set the server refused, with the reason it stored. The wording comes from the server. */
export interface SetRejection {
  clientSetId: string;
  reasonCode: string;
  message: string;
  startedAt: number | null;
  repCount: number | null;
  challengeId: string | null;
}

interface Row {
  client_set_id: string;
  reason_code: string;
  message: string;
  started_at: string | null;
  rep_count: number | null;
  challenge_id: string | null;
}

/** True when the server does not have this RPC yet (the migration is not applied). */
function isMissingRpc(error: { message?: string; code?: string; status?: number } | null): boolean {
  if (!error) return false;
  const message = (error.message ?? '').toLowerCase();
  return error.code === 'PGRST202' || error.status === 404 || message.includes('could not find the function') || message.includes('does not exist');
}

export async function fetchRejections(client: SupabaseClient): Promise<SetRejection[]> {
  const { data, error } = await client.rpc('my_set_rejections');
  // The preview can ship before the migration. A missing RPC is not a refusal; there is nothing to show.
  if (error) {
    if (isMissingRpc(error)) return [];
    throw new Error(error.message);
  }
  return ((data ?? []) as Row[]).map((r) => ({
    clientSetId: r.client_set_id,
    reasonCode: r.reason_code,
    message: r.message,
    startedAt: r.started_at ? Date.parse(r.started_at) : null,
    repCount: r.rep_count,
    challengeId: r.challenge_id,
  }));
}

export async function dismissRejection(client: SupabaseClient, clientSetId: string): Promise<void> {
  const { error } = await client.rpc('dismiss_set_rejection', { p_client_set_id: clientSetId });
  if (error) throw new Error(error.message);
}
