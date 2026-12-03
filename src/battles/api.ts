import type { SupabaseClient } from '@supabase/supabase-js';
import type { ChallengeRecordPeriod, MyChallengeRecord, OpenChallenge } from './openChallenges';
import type { RematchDefaults } from './newChallenge';
import type { Battle, Friend, FriendRecord, FriendRelation, InvitePreview } from './model';
import type { SubmitResult } from './uploadQueue';
import { ensureAuthSession } from '../backend/session';

type Res<T> = { ok: true; data: T } | { ok: false; message: string };

async function rpc<T>(client: SupabaseClient, fn: string, args?: Record<string, unknown>): Promise<Res<T>> {
  try {
    await ensureAuthSession(client);
    const { data, error } = await client.rpc(fn, args);
    if (error) return { ok: false, message: error.message };
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

type FriendRow = { user_id: string; username: string; display_name: string | null; relation: FriendRelation; since?: string | null };
const friendFromRow = (r: FriendRow): Friend => ({
  userId: r.user_id,
  username: r.username,
  displayName: r.display_name,
  relation: r.relation,
  since: r.since ?? null,
});

export const api = {
  myBattles: (c: SupabaseClient) => rpc<Battle[]>(c, 'my_challenges'),
  async battle(c: SupabaseClient, id: string): Promise<Res<Battle | null>> {
    // The renamed function kept its argument name, so PostgREST still expects p_battle.
    const r = await rpc<Battle[]>(c, 'my_challenges', { p_battle: id });
    return r.ok ? { ok: true, data: r.data?.[0] ?? null } : r;
  },
  createBattle: (
    c: SupabaseClient,
    p: {
      kind: 'best_set' | 'total' | 'streak' | 'team';
      metric?: string;
      durationS?: number;
      deadlineHours?: number;
      window?: 'day' | 'week' | 'month' | 'custom';
      durationDays?: number;
      customStartsAt?: string;
      customEndsAt?: string;
      streakDays?: number;
      targetReps?: number;
      friendIds: string[];
      inviteLink: boolean;
    },
  ) => rpc<{ challengeId: string; inviteToken: string | null }>(c, 'create_challenge', { p }),
  rematchDefaults: (c: SupabaseClient, challengeId: string) =>
    rpc<RematchDefaults>(c, 'rematch_defaults', { p_challenge_id: challengeId }),
  async respond(c: SupabaseClient, challengeId: string, userId: string, accept: boolean): Promise<Res<null>> {
    await ensureAuthSession(c);
    const { error } = await c
      .from('challenge_participants')
      .update({ status: accept ? 'accepted' : 'declined' })
      .eq('challenge_id', challengeId)
      .eq('user_id', userId)
      .eq('status', 'invited');
    return error ? { ok: false, message: error.message } : { ok: true, data: null };
  },
  cancelBattle: (c: SupabaseClient, challengeId: string) => rpc<null>(c, 'cancel_challenge', { p_battle: challengeId }),
  leaveBattle: (c: SupabaseClient, challengeId: string) => rpc<null>(c, 'leave_challenge', { p_battle: challengeId }),
  myOpenChallenges: (c: SupabaseClient) => rpc<OpenChallenge[]>(c, 'my_open_challenges'),
  myChallengeRecord: (c: SupabaseClient, from?: string, to?: string) =>
    rpc<MyChallengeRecord>(c, 'my_challenge_record', { p_from: from ?? null, p_to: to ?? null }),
  createInviteLink: (c: SupabaseClient, challengeId: string) => rpc<string>(c, 'create_invite_link', { p_battle: challengeId }),
  revokeInviteLink: (c: SupabaseClient, token: string) => rpc<null>(c, 'revoke_invite_link', { p_token: token }),
  invitePreview: (c: SupabaseClient, token: string) => rpc<InvitePreview>(c, 'invite_preview', { p_token: token }),
  redeemInvite: (c: SupabaseClient, token: string, addFriend: boolean) =>
    rpc<string>(c, 'redeem_invite', { p_token: token, p_add_friend: addFriend }),

  async friends(c: SupabaseClient): Promise<Res<Friend[]>> {
    const r = await rpc<FriendRow[]>(c, 'my_friends');
    return r.ok ? { ok: true, data: (r.data ?? []).map(friendFromRow) } : r;
  },
  async searchUsers(c: SupabaseClient, q: string): Promise<Res<Friend[]>> {
    const r = await rpc<FriendRow[]>(c, 'search_users', { p_query: q });
    return r.ok ? { ok: true, data: (r.data ?? []).map(friendFromRow) } : r;
  },
  sendFriendRequest: (c: SupabaseClient, username: string) => rpc<unknown>(c, 'send_friend_request', { p_username: username }),
  respondFriendRequest: (c: SupabaseClient, userId: string, accept: boolean) =>
    rpc<unknown>(c, 'respond_friend_request', { p_user: userId, p_accept: accept }),
  removeFriend: (c: SupabaseClient, userId: string) => rpc<unknown>(c, 'remove_friend', { p_user: userId }),
  blockUser: (c: SupabaseClient, userId: string) => rpc<unknown>(c, 'block_user', { p_user: userId }),
  unblockUser: (c: SupabaseClient, userId: string) => rpc<unknown>(c, 'unblock_user', { p_user: userId }),
  reportUser: (c: SupabaseClient, userId: string, reason: string, context: string, challengeId?: string | null) =>
    rpc<null>(c, 'report_user', { p_user: userId, p_reason: reason, p_context: context, p_challenge: challengeId ?? null }),
  inviteCreator: (c: SupabaseClient, token: string) => rpc<string>(c, 'invite_creator', { p_token: token }),
  challengeRecordPeriods: (c: SupabaseClient) => rpc<ChallengeRecordPeriod[]>(c, 'challenge_record_periods'),
  friendRecord: (c: SupabaseClient, userId: string, from?: string, to?: string) =>
    rpc<FriendRecord>(c, 'friend_challenge_record', { p_user: userId, p_from: from ?? null, p_to: to ?? null }),

  kickNotify(c: SupabaseClient): void {
    c.functions.invoke('notify', { body: { drain: true } }).catch(() => {});
  },

  /** Asks the report-alert function to email any new report now. The cron safety net covers a miss. */
  kickReportAlert(c: SupabaseClient): void {
    c.functions.invoke('report-alert', { body: { drain: true } }).catch(() => {});
  },

  async submitSet(c: SupabaseClient, payload: Record<string, unknown>): Promise<SubmitResult> {
    const { data, error } = await c.functions.invoke('submit-set', { body: payload });
    if (!error) return { ok: true, setId: (data as { setId?: string })?.setId ?? '' };
    const ctx = (error as { context?: unknown }).context;
    let status = 0;
    let message = error.message;
    if (ctx && typeof (ctx as Response).status === 'number') {
      status = (ctx as Response).status;
      try {
        const body = await (ctx as Response).json();
        if (body?.error) message = String(body.error);
      } catch {
      }
    }
    return { ok: false, status, error: message };
  },
};
