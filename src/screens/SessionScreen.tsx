import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { LiveDistanceChart } from '../components/charts';
import { LevelView } from '../components/level';
import { FaceCentering } from '../session/FaceCentering';
import { countdownProgress, countingTitle, toBeatLine } from '../session/sessionView';
import { DEFAULT_APP_SETTINGS } from '../backend/appSettings';
import { BattleSessionOptions, COUNTDOWN_SECONDS, LIVE_WINDOW_MS, setVoiceOn, useSession } from '../session/useSession';
import { type IdleRule } from '../session/idleEnd';
import { rememberedBattle } from '../battles/battleCache';
import { SessionRecord } from '../storage/history';
import { Settings } from '../storage/settings';
import { Button, Card, Countdown, IconButton, Pill, QualityPill, RollingNumber, Text, color, gutter, heroLineHeight, heroTrim, type, hit, space } from '../ui';
import { NOT_ACCEPTED_LABEL } from '../ui/Pill';

function SetBar({
  title,
  onClose,
  right,
  opponentLine,
  pendingAcceptance,
}: {
  title: string;
  onClose: () => void;
  right?: React.ReactNode;
  opponentLine?: string;
  pendingAcceptance?: boolean;
}) {
  const detail = opponentLine || pendingAcceptance;
  return (
    <View style={[styles.bar, detail ? styles.barTall : null]}>
      <IconButton icon="xmark" onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.barCenter} pointerEvents="none">
        <Text variant="footnote" weight="500" numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {detail ? (
          <View style={styles.barDetail}>
            {opponentLine ? (
              <Text variant="caption" numberOfLines={1} style={styles.barNames}>
                {opponentLine}
              </Text>
            ) : null}
            {pendingAcceptance ? <Pill label={NOT_ACCEPTED_LABEL} tone="destructive" size="small" /> : null}
          </View>
        ) : null}
      </View>
      {right ?? <View style={styles.barSpacer} />}
    </View>
  );
}

const DEFAULT_IDLE: IdleRule = {
  warnAfterS: DEFAULT_APP_SETTINGS.setIdleWarnAfterS,
  countdownS: DEFAULT_APP_SETTINGS.setIdleCountdownS,
};

export function SessionScreen({
  settings,
  onFinished,
  onCancel,
  battle,
  setNumber = null,
  onHowItWorks,
  idle = DEFAULT_IDLE,
}: {
  settings: Settings;
  battle?: BattleSessionOptions;
  setNumber?: number | null;
  onFinished: (record: SessionRecord) => void;
  onCancel: () => void;
  onHowItWorks?: () => void;
  idle?: IdleRule;
}) {
  const { state, finish, live, recalibrate, faceViewShown } = useSession(settings, battle, idle);
  const [voice, setVoice] = useState(true);
  const [elapsedMs, setElapsedMs] = useState(0);
  const lastQuality = state.lastQuality;
  const done = useRef(false);
  const end = useCallback(async () => {
    const record = await finish();
    if (done.current) return;
    done.current = true;
    onFinished(record);
  }, [finish, onFinished]);
  useEffect(() => {
    if (state.autoEnd || state.endedByTilt) void end();
  }, [state.autoEnd, state.endedByTilt, end]);

  const active = state.phase === 'active';
  useEffect(() => {
    if (!active) return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsedMs(Date.now() - t0), 250);
    return () => clearInterval(id);
  }, [active]);

  const infoButton = onHowItWorks ? <IconButton icon="info" onPress={onHowItWorks} accessibilityLabel="How it works" /> : undefined;

  const toggleVoice = () => {
    setVoiceOn(!voice);
    setVoice(!voice);
  };

  /** Closing mid-set throws the set away, so ask once there are reps. */
  const close = () => {
    if (state.detected === 0) return onCancel();
    Alert.alert('Discard this set?', "These reps won't be saved.", [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onCancel },
    ]);
  };

  if (state.phase === 'unavailable') {
    return (
      <View style={styles.container}>
        <SetBar title="Get set" onClose={onCancel} />
        <View style={styles.center}>
          <Text variant="title2" align="center">
            Can't count reps
          </Text>
          <Text variant="subhead" align="center" style={styles.sub}>
            {state.status}
          </Text>
        </View>
        <Button title="Close" kind="gray" onPress={onCancel} />
      </View>
    );
  }

  if (state.phase === 'starting' || state.phase === 'placing') {
    return (
      <View style={styles.container}>
        <SetBar title="Get set" onClose={onCancel} right={infoButton} />
        {state.phase === 'placing' ? (
          <View style={styles.levelWrap}>
            <LevelView level={state.level} />
          </View>
        ) : null}
      </View>
    );
  }

  if (state.phase === 'calibrating') {
    return (
      <View style={styles.container}>
        <SetBar title="Get set" onClose={onCancel} right={infoButton} />
        <View style={styles.faceWrap}>
          <FaceCentering guide={state.guide} flatCheck={state.flatCheck} onFaceViewShown={faceViewShown} />
        </View>
      </View>
    );
  }

  if (state.phase === 'locked') {
    const n = state.countdown ?? COUNTDOWN_SECONDS;
    return (
      <View style={styles.container}>
        <SetBar title="Get set" onClose={onCancel} />
        <View style={styles.readyWrap}>
          <Countdown value={n} progress={countdownProgress(n, COUNTDOWN_SECONDS)} total={COUNTDOWN_SECONDS} />
          <Text variant="title2" align="center" style={styles.readyTitle}>
            Ready
          </Text>
          <Text variant="subhead" align="center" style={styles.sub}>
            Keep looking down at your phone.
          </Text>
        </View>
        <Button title="Start over" kind="plain" onPress={recalibrate} />
      </View>
    );
  }

  // Counting (frame 9).
  const toBeat = battle ? toBeatLine(rememberedBattle(battle.battleId), state.count) : null;
  const title = countingTitle({
    setNumber,
    elapsedMs,
    battleClock: state.battleClock,
    isBattle: !!battle,
  });
  return (
    <View style={styles.container}>
      <SetBar
        title={title}
        onClose={close}
        opponentLine={battle?.opponentLine}
        pendingAcceptance={battle?.pendingAcceptance}
        right={<IconButton icon="speaker" onPress={toggleVoice} accessibilityLabel={voice ? 'Mute voice' : 'Unmute voice'} style={!voice && styles.muted} />}
      />
      <View style={styles.center}>
        {state.idleCountdown != null ? (
          <>
            <Text variant="title2" align="center" style={styles.idleTitle}>
              {battle ? 'Ending attempt' : 'Ending set'}
            </Text>
            <Countdown
              value={state.idleCountdown}
              progress={countdownProgress(state.idleCountdown, idle.countdownS)}
              total={idle.countdownS}
            />
            <Text variant="subhead" tone="secondary" align="center" style={styles.idleHint}>
              Do a push-up to keep going
            </Text>
          </>
        ) : (
          <View accessible accessibilityLabel={`${state.count} reps`} accessibilityLiveRegion="polite">
            <RollingNumber
              value={state.count}
              distance={Math.round(type.counter.fontSize * 0.13)}
              render={(n) => (
                <Text style={styles.count} allowFontScaling={false}>
                  {n}
                </Text>
              )}
            />
          </View>
        )}
        <View style={styles.meta}>
          {state.idleCountdown != null ? (
            <Text variant="subhead" weight="700">
              {state.count}
            </Text>
          ) : null}
          <Text variant="subhead" tone="secondary" weight="500">
            {state.idleCountdown != null ? ' reps' : 'reps'}
          </Text>
          {lastQuality ? <QualityPill quality={lastQuality} /> : null}
          {toBeat ? <Text variant="footnote">· {toBeat}</Text> : null}
        </View>
        {state.idleCountdown == null ? (
          <Card style={styles.chartCard}>
            <View style={styles.chartHead}>
              <Text variant="footnote" weight="500">
                Live depth
              </Text>
              <Text variant="caption" tone={state.faceVisible ? 'signal' : 'secondary'}>
                {state.faceVisible ? 'Face centered' : "Can't see your face"}
              </Text>
            </View>
            <View style={styles.chart}>
              <LiveDistanceChart source={live} windowMs={LIVE_WINDOW_MS} fps={12} />
            </View>
          </Card>
        ) : null}
      </View>
      {state.phase === 'active' && state.detected === 0 ? <Button title="Start over" kind="plain" onPress={recalibrate} /> : null}
      <Button title={battle ? 'Finish attempt' : 'End set'} kind="gray" onPress={end} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: gutter, paddingBottom: space.lg, backgroundColor: color.bg },
  bar: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barTall: { height: 66, alignItems: 'flex-start', paddingTop: space.hair },
  barCenter: { position: 'absolute', left: 56, right: 56, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  barDetail: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space[1], maxWidth: '100%' },
  barNames: { flexShrink: 1 },
  barSpacer: { width: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sub: { marginTop: space.xs, fontSize: type.body.fontSize, lineHeight: type.bodyTall.lineHeight, maxWidth: 300 },
  levelWrap: { flex: 1, paddingTop: space[90] },
  faceWrap: { flex: 1, paddingTop: space.loose },
  readyWrap: { flex: 1, alignItems: 'center', paddingTop: space[120] },
  readyTitle: { marginTop: hit },
  // Full line height (a smaller lineHeight clips the top of the digits on iOS), tight box via margins.
  count: {
    ...type.counter,
    color: color.label,
    lineHeight: heroLineHeight(type.counter.fontSize),
    marginVertical: -heroTrim(type.counter.fontSize),
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.compact, marginTop: space.compact },
  chartCard: { alignSelf: 'stretch', marginTop: space.mid, paddingTop: space.inset, paddingBottom: space.inset },
  chartHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chart: { marginTop: space.xs },
  muted: { opacity: 0.4 },
  idleTitle: { marginBottom: space.md },
  idleHint: { marginTop: space.sm, maxWidth: 300 },
});
