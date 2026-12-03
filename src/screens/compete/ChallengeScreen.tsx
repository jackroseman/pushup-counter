import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';

import { supabase } from '../../backend/supabase';
import { useBackend } from '../../backend/BackendProvider';
import { useIdentity, isReadyProfile, readyProfile } from '../../backend/IdentityProvider';
import { didntCount } from '../../progress/counted';
import { api } from '../../battles/api';
import type { OpenChallenge } from '../../battles/openChallenges';
import { rememberBattles, rememberedBattle } from '../../battles/battleCache';
import {
  challengeName,
  headScore,
  kindLabel,
  lengthLabel,
  resultSubtitle,
  standings,
  teamProgress,
  type StandingRow,
} from '../../battles/challengeView';
import { formatStatusLine } from '../../battles/openChallenges';
import { NOT_ACCEPTED_LABEL } from '../../ui/Pill';
import {
  Battle,
  creatorAttemptCue,
  friendlyError,
  inviteShareMessage,
  inviteUrl,
  isOpen,
  me,
  personName,
} from '../../battles/model';
import { outbox, retryOutboxNow } from '../../outbox/runner';
import { ChallengeNotifications, NotificationOptInBanner } from '../../components/NotificationPrompt';
import { formatCount, formatDeadline } from '../../progress';
import { usePersonMenu } from './usePersonMenu';
import { Avatar, Button, Card, EmptyState, Icon, ListGroup, ListRow, NotAcceptedPill, ProgressBar, SectionHeader, Text, color, gutter, hero, space } from '../../ui';

export type ChallengeMenuItem = { label: string; destructive?: boolean; onPress: () => void };

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

function seededBattle(battleId: string, initialBattle?: Battle): Battle | undefined {
  if (initialBattle?.id === battleId) return initialBattle;
  return rememberedBattle(battleId);
}

export function ChallengeScreen({
  battleId,
  initialBattle,
  share,
  justPlayed,
  promptAttempt,
  promptNotifications,
  hasGoal,
  onNeedGoal,
  onPlay,
  onStartSet,
  onRematch,
  onClosed,
  onHeader,
}: {
  battleId: string;
  initialBattle?: Battle;
  share?: boolean;
  justPlayed?: { reps: number; counted: number; phoneMoved?: boolean };
  promptAttempt?: boolean;
  promptNotifications?: boolean;
  hasGoal: boolean;
  onNeedGoal: () => void;
  onPlay: (b: Battle) => void;
  onStartSet: () => void;
  onRematch: (challengeId: string) => void;
  onClosed: () => void;
  onHeader: (header: { title: string; menu: ChallengeMenuItem[] }) => void;
}) {
  const { appSettings, sessionReady, authEpoch } = useBackend();
  const { profile, sync } = useIdentity();
  const [b, setB] = useState<Battle | null | undefined>(() => seededBattle(battleId, initialBattle));
  const [trackedId, setTrackedId] = useState(battleId);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  // The server's own words for why a set did not count (stored when it refused the set).
  const refusedMessage = sync.rejections.find((r) => r.challengeId === battleId)?.message ?? null;
  const queued = { pending, failed: refusedMessage };
  const [justActed, setJustActed] = useState(!!promptNotifications);
  const [now, setNow] = useState(() => Date.now());
  const [openRow, setOpenRow] = useState<OpenChallenge | null>(null);
  const shared = useRef(false);
  const loadSeq = useRef(0);
  const inFlight = useRef(0);
  if (trackedId !== battleId) {
    setTrackedId(battleId);
    setB(seededBattle(battleId, initialBattle));
    setError(null);
    setJustActed(!!promptNotifications);
  }

  const again = useRef(false);
  const load = useCallback(async () => {
    if (!supabase || !sessionReady) return;
    void authEpoch; // rebuilds this callback after a restored or refreshed session
    if (inFlight.current > 0) {
      again.current = true;
      return;
    }
    inFlight.current += 1;
    try {
      do {
        again.current = false;
        const ticket = ++loadSeq.current;
        const waiting = await outbox.snapshot();
        if (ticket !== loadSeq.current) continue;
        setPending(waiting.entries.some((x) => x.kind === 'set' && x.challengeId === battleId));
        const [r, o] = await Promise.all([api.battle(supabase, battleId), api.myOpenChallenges(supabase)]);
        if (ticket !== loadSeq.current) continue;
        setNow(Date.now());
        if (o.ok) setOpenRow((o.data ?? []).find((row) => row.challengeId === battleId) ?? null);
        if (r.ok) {
          setB(r.data);
          setError(null);
          if (r.data) rememberBattles([r.data]);
        } else setError(friendlyError(r.message));
      } while (again.current);
    } finally {
      inFlight.current = Math.max(0, inFlight.current - 1);
    }
  }, [battleId, sessionReady, authEpoch]);

  useFocusEffect(
    useCallback(() => {
      retryOutboxNow().catch(() => {});
      load();
    }, [load]),
  );
  useEffect(() => outbox.onChange(() => load()), [load]);
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((n) => {
      const data = n.request.content.data as { challengeId?: string; battleId?: string };
      if (data?.challengeId === battleId || data?.battleId === battleId) load();
    });
    return () => sub.remove();
  }, [battleId, load]);
  // Standings move while others play; refresh every 20 s while open. Skip a tick while a load runs.
  const open = !!b && isOpen(b);
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => {
      if (inFlight.current > 0) return;
      load();
    }, 20_000);
    return () => clearInterval(t);
  }, [open, load]);

  const run = useCallback(
    async (fn: () => Promise<{ ok: boolean; message?: string }>) => {
      setBusy(true);
      const r = await fn();
      setBusy(false);
      if (!r.ok) setError(friendlyError(r.message));
      else if (supabase) api.kickNotify(supabase);
      await load();
      return r.ok;
    },
    [load],
  );

  const shareLink = useCallback(
    async (battle: Battle) => {
      if (!supabase) return;
      let token = battle.inviteLinks[0]?.token;
      if (!token) {
        const r = await api.createInviteLink(supabase, battle.id);
        if (!r.ok) return setError(friendlyError(r.message));
        token = r.data;
        load();
      }
      const url = inviteUrl(token, appSettings.inviteLinks);
      const me = readyProfile(profile);
      const from = me?.displayName?.trim() || (me ? `@${me.username}` : 'A friend');
      await Share.share({ message: inviteShareMessage(battle, from, url) }).catch(() => {});
    },
    [appSettings.inviteLinks, profile, load],
  );

  useEffect(() => {
    if (share && b && !shared.current && b.createdBy === readyProfile(profile)?.id && isOpen(b)) {
      shared.current = true;
      shareLink(b);
    }
  }, [share, b, profile, shareLink]);

  const personMenu = usePersonMenu();
  const invited = !!b && (openRow?.needsResponse ?? b.needsResponse) === true;
  const over = !!b && !isOpen(b);
  const isCreator = !!b && b.createdBy === readyProfile(profile)?.id;
  useLayoutEffect(() => {
    if (!b) return onHeader({ title: '', menu: [] });
    const menu: ChallengeMenuItem[] = [];
    if (isCreator && isOpen(b)) {
      menu.push({ label: 'Share invite link', onPress: () => shareLink(b) });
      for (const link of b.inviteLinks) {
        menu.push({ label: 'Turn off invite link', onPress: () => run(() => api.revokeInviteLink(supabase!, link.token)) });
      }
    }
    if (b.participants.some((p) => !p.isMe && p.userId)) {
      menu.push({ label: 'Report or block a player', onPress: () => personMenu.openForChallenge(b.id, b.participants, () => load()) });
    }
    if (isCreator && b.status === 'pending') {
      menu.push({
        label: 'Cancel challenge',
        destructive: true,
        onPress: () =>
          Alert.alert('Cancel this challenge?', 'Everyone in it will see it was cancelled.', [
            { text: 'Keep it', style: 'cancel' },
            {
              text: 'Cancel challenge',
              style: 'destructive',
              onPress: async () => (await run(() => api.cancelBattle(supabase!, b.id))) && onClosed(),
            },
          ]),
      });
    } else if (me(b)?.status === 'accepted' && isOpen(b)) {
      menu.push({
        label: 'Leave challenge',
        destructive: true,
        onPress: () =>
          Alert.alert('Leave this challenge?', 'Your score will count as a forfeit.', [
            { text: 'Stay', style: 'cancel' },
            {
              text: 'Leave',
              style: 'destructive',
              onPress: async () => (await run(() => api.leaveBattle(supabase!, b.id))) && onClosed(),
            },
          ]),
      });
    }
    onHeader({ title: invited ? 'Invite' : over ? 'Result' : kindLabel(b), menu });
  }, [b, invited, over, isCreator, onHeader, shareLink, run, onClosed, openRow, personMenu, load]);

  const notifications = <ChallengeNotifications justActed={justActed} onConsumed={() => setJustActed(false)} />;
  const optInBanner = <NotificationOptInBanner style={styles.top} />;

  if (b === undefined) {
    return (
      <View style={styles.root}>
        {error ? (
          <EmptyState
            icon="info"
            title="Couldn't load this challenge"
            message={error}
            actionTitle="Try again"
            onAction={() => {
              void load();
            }}
          />
        ) : (
          <ActivityIndicator style={styles.loading} color={color.secondary} />
        )}
      </View>
    );
  }
  if (b === null) {
    return (
      <View style={styles.root}>
        <EmptyState icon="info" title="Challenge not found" message="It may have been removed." />
      </View>
    );
  }

  const tz = timeZone();
  const mine = me(b);
  const errorLine = error ? (
    <Text variant="footnote" tone="destructive" style={styles.error}>
      {error}
    </Text>
  ) : null;

  if (invited) {
    const creator = b.participants.find((p) => p.userId === b.createdBy) ?? b.participants.find((p) => !p.isMe) ?? null;
    const who = creator ? personName(creator) : 'A friend';
    const people = [
      ...(creator ? [creator] : []),
      ...b.participants.filter((p) => p.isMe),
      ...b.participants.filter((p) => !p.isMe && p !== creator && (p.status === 'accepted' || p.status === 'invited')),
    ];
    const needsGoal = b.kind === 'streak' && !hasGoal;
    const respond = (accept: boolean) => {
      if (busy || !isReadyProfile(profile)) return;
      if (accept && needsGoal) return onNeedGoal();
      void run(() => api.respond(supabase!, b.id, profile.profile.id, accept)).then((ok) => {
        if (ok && accept) setJustActed(true);
      });
    };
    return (
      <View style={styles.root}>
        {notifications}
        <ScrollView contentContainerStyle={styles.content}>
          {optInBanner}
          <View style={styles.inviteHead}>
            <Avatar name={who} size={72} />
            <Text variant="title2" align="center" style={styles.inviteTitle}>
              {`${who} challenged you`}
            </Text>
            <Text variant="body" tone="secondary" align="center" style={styles.inviteSub}>
              {challengeName(b)}
            </Text>
          </View>
          <ListGroup style={styles.inviteGroup}>
            <ListRow title="Kind" value={kindLabel(b)} />
            <ListRow title="Players" value={people.map((p) => (p.isMe ? 'You' : personName(p))).join(', ')} />
            {b.kind === 'best_set' && b.durationS ? <ListRow title="Time limit" value={`${b.durationS} s`} /> : null}
            {lengthLabel(b) ? <ListRow title="Length" value={lengthLabel(b)!} /> : null}
            {b.kind === 'team' && teamProgress(b).target > 0 ? (
              <ListRow title="Goal" value={`${formatCount(teamProgress(b).target)} reps`} />
            ) : null}
            <ListRow title="Starts" value={b.startsAt ? formatDeadline(b.startsAt, now, tz) : 'When you accept'} />
          </ListGroup>
          {b.kind === 'total' || b.kind === 'team' ? (
            <Text variant="footnote" style={styles.note}>
              Every set you do counts.
            </Text>
          ) : null}
          {needsGoal ? (
            <Text variant="footnote" style={styles.note}>
              A streak needs a daily goal first.
            </Text>
          ) : null}
          {errorLine}
        </ScrollView>
        <View style={styles.footerRow}>
          <Button title="Decline" kind="gray" style={styles.flex} disabled={busy} onPress={() => respond(false)} />
          <Button title={needsGoal ? 'Set a goal' : 'Accept'} style={styles.flex} loading={busy} onPress={() => respond(true)} />
        </View>
      </View>
    );
  }

  if (over) {
    const completed = b.status === 'completed';
    const showcase =
      (b.resultShowcaseUserId ? b.participants.find((p) => p.userId === b.resultShowcaseUserId) : null) ?? mine;
    const crowned = !!b.resultCrowned;
    const title = b.resultTitle || b.myOutcomeLabel || (b.status === 'cancelled' ? 'Cancelled' : b.status === 'expired' ? 'Expired' : 'Finished');
    const rows = standings(b);
    const team = b.kind === 'team' ? teamProgress(b) : null;
    return (
      <View style={styles.root}>
        {notifications}
        <ScrollView contentContainerStyle={styles.content}>
          {optInBanner}
          <View style={styles.resultHead}>
            {crowned ? <Icon name="crown" size={22} color={color.label} /> : <View style={styles.crownSpace} />}
            <View style={styles.resultAvatar}>
              <Avatar name={showcase ? personName(showcase) : 'You'} me={!showcase || showcase.isMe} size={76} />
            </View>
            <Text variant="title1" align="center" style={styles.resultTitle}>
              {title}
            </Text>
            <Text variant="body" tone="secondary" align="center" style={styles.resultSub}>
              {resultSubtitle(b, now, tz)}
            </Text>
          </View>
          {team ? (
            <>
              <ListGroup style={styles.resultGroup}>
                <ListRow
                  title="Team total"
                  value={team.target > 0 ? `${formatCount(team.total)} of ${formatCount(team.target)}` : formatCount(team.total)}
                />
              </ListGroup>
              <SectionHeader title="Your part" />
              <ListGroup>
                {rows.map((r) => (
                  <ListRow key={r.userId} title={r.name} value={r.score} />
                ))}
              </ListGroup>
            </>
          ) : (
            <ListGroup style={styles.resultGroup}>
              {rows.map((r) => (
                <StandingLine key={r.userId} row={r} size={20} />
              ))}
            </ListGroup>
          )}
          {errorLine}
        </ScrollView>
        {completed && b.participants.some((p) => !p.isMe) ? (
          <View style={styles.footer}>
            <Button title="Rematch" onPress={() => onRematch(b.id)} />
          </View>
        ) : null}
      </View>
    );
  }

  const cue = creatorAttemptCue({
    promptAttempt,
    justPlayed: !!justPlayed,
    attemptsUsed: mine?.attemptsUsed ?? 0,
    uploadPending: queued.pending,
    canPlay: openRow?.ctaType === 'play',
  });
  const them = b.participants.find((p) => !p.isMe && (p.status === 'accepted' || p.status === 'invited' || p.status === 'forfeited'));
  const duel = b.detailLayout === 'head_to_head' && mine && them ? { you: mine, them } : null;
  const line = openRow ? formatStatusLine(openRow) : '';
  const team = b.kind === 'team' || b.detailLayout === 'team' ? teamProgress(b) : null;
  const playable = openRow?.ctaType === 'play' && !queued.pending;
  const counting = !!(openRow?.canDoPushUps && openRow?.ctaType === 'start_set');
  return (
    <View style={styles.root}>
      {notifications}
      <ScrollView contentContainerStyle={styles.content}>
        {optInBanner}
        {justPlayed?.phoneMoved ? <Note title="Set ended" text="Your phone moved." /> : null}
        {cue.showClaimed && justPlayed ? (
          <Note
            title={`${justPlayed.counted} ${justPlayed.counted === 1 ? 'rep' : 'reps'} counted`}
            text={justPlayed.reps > justPlayed.counted ? `${didntCount(justPlayed.reps - justPlayed.counted)}.` : undefined}
          />
        ) : null}
        {cue.showPrompt ? (
          <Note title="Your turn" text="Only a set you start here counts. Your friend sees your score before they go." />
        ) : null}
        {queued.pending ? <Note title="Saving your set…" text="It uploads as soon as you're online." /> : null}
        {queued.failed && mine && mine.attemptsUsed === 0 ? (
          <Note title="Your set didn't count" text={queued.failed} />
        ) : null}

        {duel ? (
          <Card padding={0} style={styles.top}>
            <View style={styles.duel}>
              <View style={styles.duelRow}>
                <Player name="You" avatar={personName(duel.you)} me score={headScore(b, duel.you)} pending={duel.you.status === 'invited'} />
                <Text variant="footnote" weight="500">
                  vs
                </Text>
                <Player
                  name={personName(duel.them)}
                  avatar={personName(duel.them)}
                  score={headScore(b, duel.them)}
                  pending={duel.them.status === 'invited'}
                />
              </View>
              {line ? (
                <Text variant="footnote" align="center" style={styles.duelLine}>
                  {line}
                </Text>
              ) : null}
            </View>
          </Card>
        ) : team ? (
          <Card padding={0} style={styles.top}>
            <View style={styles.teamCard}>
              <Text variant="hero" size={52}>
                {formatCount(team.total)}
              </Text>
              {team.target > 0 ? <Text variant="footnote">{`of ${formatCount(team.target)} together`}</Text> : null}
              {team.target > 0 ? <ProgressBar progress={team.total / team.target} style={styles.teamBar} /> : null}
              {line ? (
                <Text variant="footnote" align="center" style={styles.duelLine}>
                  {line}
                </Text>
              ) : null}
            </View>
          </Card>
        ) : (
          <>
            <ListGroup style={styles.top}>
              {standings(b).map((r) => (
                <StandingLine key={r.userId} row={r} size={18} />
              ))}
            </ListGroup>
            {line ? (
              <Text variant="footnote" style={styles.note}>
                {line}
              </Text>
            ) : null}
          </>
        )}

        {team ? (
          <>
            <SectionHeader title="Your part" />
            <ListGroup>
              {standings(b).map((r) => (
                <ListRow key={r.userId} title={r.name} value={r.note ?? r.score} />
              ))}
            </ListGroup>
          </>
        ) : null}

        <ListGroup style={styles.info}>
          <ListRow title="Kind" value={kindLabel(b)} />
          {b.kind === 'best_set' && b.durationS ? <ListRow title="Time limit" value={`${b.durationS} s`} /> : null}
          {b.kind === 'best_set' && (b.attemptsAllowed ?? 1) > 1 ? <ListRow title="Tries" value={String(b.attemptsAllowed)} /> : null}
          {lengthLabel(b) ? <ListRow title="Length" value={lengthLabel(b)!} /> : null}
          {b.endsAt ? <ListRow title="Ends" value={formatDeadline(b.endsAt, now, tz)} /> : null}
        </ListGroup>
        {errorLine}
      </ScrollView>
      {playable ? (
        <View style={styles.footer}>
          <Button title="Play" icon="play" onPress={() => onPlay(b)} />
        </View>
      ) : counting ? (
        <View style={styles.footer}>
          <Button title="Start a set" onPress={onStartSet} />
        </View>
      ) : error ? (
        <View style={styles.footer}>
          <Button title="Try again" kind="gray" onPress={() => void load()} />
        </View>
      ) : null}
    </View>
  );
}

function Player({
  name,
  avatar,
  me: mine,
  score,
  pending = false,
}: {
  name: string;
  avatar: string;
  me?: boolean;
  score: string;
  pending?: boolean;
}) {
  const none = score === '–';
  return (
    <View
      style={styles.player}
      accessible
      accessibilityLabel={`${name}, ${none ? 'not played yet' : score}${pending ? `, ${NOT_ACCEPTED_LABEL}` : ''}`}
    >
      <Avatar name={avatar} me={mine} size={56} />
      <Text variant="headline" style={styles.playerName} numberOfLines={1}>
        {name}
      </Text>
      <Text variant="hero" size={52} tone={none ? 'tertiary' : 'label'} style={styles.playerScore}>
        {score}
      </Text>
      {pending ? <NotAcceptedPill style={styles.playerPill} /> : null}
    </View>
  );
}

function StandingLine({ row, size }: { row: StandingRow; size: number }) {
  return (
    <View
      style={styles.standing}
      accessible
      accessibilityLabel={`${row.rank ? `${row.rank}. ` : ''}${row.name}, ${row.score}${row.pending ? `, ${NOT_ACCEPTED_LABEL}` : row.note ? `, ${row.note}` : ''}`}
    >
      <Text variant="footnote" style={styles.rank} tabular>
        {row.rank ? String(row.rank) : '–'}
      </Text>
      <View style={styles.grow}>
        <View style={styles.standingName}>
          {row.pending ? <NotAcceptedPill /> : null}
          <Text variant="body" weight={row.me ? '600' : undefined} numberOfLines={1} style={styles.grow}>
            {row.name}
          </Text>
        </View>
        {row.note ? <Text variant="footnote">{row.note}</Text> : null}
      </View>
      <Text variant="headline" weight="700" tabular style={{ fontSize: size, lineHeight: size + 4 }}>
        {row.score}
      </Text>
    </View>
  );
}

function Note({ title, text }: { title: string; text?: string }) {
  return (
    <Card style={styles.noteCard}>
      <Text variant="headline">{title}</Text>
      {text ? <Text variant="footnote">{text}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: gutter, paddingBottom: space.xxl },
  loading: { marginTop: space.block },
  error: { marginTop: space.sm },
  note: { marginTop: space.compact, marginHorizontal: space.xxs },
  noteCard: { marginTop: space.md },
  flex: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  footer: { paddingHorizontal: gutter, paddingTop: space.xs, paddingBottom: space.md },
  footerRow: { flexDirection: 'row', gap: space.compact, paddingHorizontal: gutter, paddingTop: space.xs, paddingBottom: space.md },
  inviteHead: { alignItems: 'center', marginTop: space.display },
  inviteTitle: { marginTop: space.md },
  inviteSub: { marginTop: space.tight },
  inviteGroup: { marginTop: space.section },
  resultHead: { alignItems: 'center', marginTop: space.sheet },
  crownSpace: { height: 22 },
  resultAvatar: { marginTop: space.xs },
  resultTitle: { marginTop: space.md },
  resultSub: { marginTop: space.xxs },
  resultGroup: { marginTop: space.section },
  top: { marginTop: space.md },
  duel: { paddingVertical: space.cozy, paddingHorizontal: space.md },
  duelRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  duelLine: { marginTop: space.md },
  player: { alignItems: 'center', minWidth: 96 },
  playerName: { marginTop: space.xs },
  playerScore: { marginTop: space.xs, ...hero(52) },
  playerPill: { marginTop: space.xs, alignSelf: 'center' },
  standingName: { flexDirection: 'row', alignItems: 'center', gap: space.tight, minWidth: 0 },
  teamCard: { alignItems: 'center', paddingVertical: space.cozy, paddingHorizontal: space.md },
  teamBar: { alignSelf: 'stretch', marginTop: space.sm },
  info: { marginTop: space.sm },
  standing: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, minHeight: 52 },
  rank: { width: 14 },
});
