import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Image, StyleSheet, View } from 'react-native';
import { LiveDistanceChart } from '../components/charts';
import { FaceCenteringCopy, FaceCenteringOverlay } from '../session/FaceCentering';
import { countdownProgress, countingTitle, missingJointStatus, setElapsedMs, toBeatLine } from '../session/sessionView';
import { DEFAULT_APP_SETTINGS } from '../backend/appSettings';
import { BattleSessionOptions, COUNTDOWN_SECONDS, LIVE_WINDOW_MS, setSoundOn, useSession } from '../session/useSession';
import { type IdleRule } from '../session/idleEnd';
import { rememberedBattle } from '../battles/battleCache';
import { SessionRecord } from '../storage/history';
import { Settings } from '../storage/settings';
import { PosePreviewView } from '../../modules/pushup-sensors';
import { poseDebugOverlayEnabled, poseDebugReadoutLines } from '../session/poseDebugOverlay';
import { Button, Card, Countdown, IconButton, PendingNamesRow, QualityPill, RollingNumber, Text, color, gutter, hero, heroLineHeight, heroTrim, type, hit, space, radius } from '../ui';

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
          <PendingNamesRow
            names={opponentLine ?? ''}
            pending={!!pendingAcceptance}
            textVariant="caption"
            style={styles.barDetail}
          />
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
  const { state, finish, live, recalibrate } = useSession(settings, battle, idle);
  const [sound, setSound] = useState(true);
  const [nowMs, setNowMs] = useState(0);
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
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, [active, state.goAt]);
  const elapsedMs = active ? setElapsedMs(state.goAt, nowMs) : 0;

  const infoButton = onHowItWorks ? <IconButton icon="info" onPress={onHowItWorks} accessibilityLabel="How it works" /> : undefined;

  const toggleSound = () => {
    setSoundOn(!sound);
    setSound(!sound);
  };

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
          <View style={styles.setupWrap}>
            <Image source={require('../../assets/setup-illustration.jpg')} style={styles.setupArt} resizeMode="cover" accessibilityIgnoresInvertColors />
            <Text variant="title2" align="center" style={styles.setupTitle}>
              Prop your phone up
            </Text>
            <Text variant="subhead" align="center" style={styles.sub}>
              About 3 to 4 feet away. Face the screen, or stand at an angle.
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  const debugOverlay = poseDebugOverlayEnabled();
  const showCamera =
    state.phase === 'calibrating' || state.phase === 'locked' || (debugOverlay && state.phase === 'active');

  if (showCamera) {
    const locked = state.phase === 'locked';
    const counting = state.phase === 'active';
    const n = state.countdown ?? COUNTDOWN_SECONDS;
    const toBeat = battle ? toBeatLine(rememberedBattle(battle.battleId), state.count) : null;
    const title = counting
      ? countingTitle({
          setNumber,
          elapsedMs,
          battleClock: state.battleClock,
          isBattle: !!battle,
        })
      : 'Get set';
    const missing = missingJointStatus(state.missing);
    const debugLines = poseDebugReadoutLines(state.poseDebug);
    return (
      <View style={styles.container}>
        {counting ? (
          <SetBar
            title={title}
            onClose={close}
            opponentLine={battle?.opponentLine}
            pendingAcceptance={battle?.pendingAcceptance}
            right={<IconButton icon="speaker" onPress={toggleSound} accessibilityLabel={sound ? 'Mute rep sound' : 'Unmute rep sound'} style={!sound && styles.muted} />}
          />
        ) : (
          <SetBar title="Get set" onClose={onCancel} right={locked ? undefined : infoButton} />
        )}
        <View style={counting ? styles.debugCameraWrap : styles.faceWrap}>
          <View style={[styles.faceCard, locked ? styles.readyCard : null, counting ? styles.debugCard : null]}>
            <PosePreviewView style={StyleSheet.absoluteFill} />
            {locked ? (
              <>
                <View style={styles.readyShade} />
                <View style={styles.readyRing}>
                  <Countdown value={n} progress={countdownProgress(n, COUNTDOWN_SECONDS)} total={COUNTDOWN_SECONDS} />
                </View>
              </>
            ) : counting ? null : (
              <FaceCenteringOverlay guide={state.guide} />
            )}
          </View>
          {counting ? (
            <View style={styles.debugReadout} pointerEvents="none">
              {debugLines.map((line) => (
                <Text key={line} variant="caption" weight="600" style={styles.debugLine}>
                  {line}
                </Text>
              ))}
            </View>
          ) : locked ? (
            <View style={styles.readyWrap}>
              <Text variant="title2" align="center" style={styles.readyTitle}>
                Ready
              </Text>
              <Text variant="subhead" align="center" style={styles.sub}>
                Hold the top position.
              </Text>
            </View>
          ) : (
            <FaceCenteringCopy guide={state.guide} />
          )}
        </View>
        {counting ? (
          <View style={styles.debugCountWrap}>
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
              </>
            ) : (
              <View accessible accessibilityLabel={`${state.count} reps`} accessibilityLiveRegion="polite">
                <RollingNumber
                  value={state.count}
                  distance={Math.round(space[90] * 0.13)}
                  render={(n) => (
                    <Text style={styles.debugCount} allowFontScaling={false}>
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
                  <Text variant="caption" tone={state.poseVisible ? 'signal' : 'secondary'}>
                    {state.poseVisible ? 'In frame' : missing ?? "Can't see your upper body"}
                  </Text>
                </View>
                <View style={styles.chart}>
                  <LiveDistanceChart source={live} windowMs={LIVE_WINDOW_MS} fps={12} />
                </View>
              </Card>
            ) : null}
          </View>
        ) : null}
        {locked || (counting && state.detected === 0) ? <Button title="Start over" kind="plain" onPress={recalibrate} /> : null}
        {counting ? <Button title={battle ? 'Finish attempt' : 'End set'} kind="gray" onPress={end} /> : null}
      </View>
    );
  }

  const toBeat = battle ? toBeatLine(rememberedBattle(battle.battleId), state.count) : null;
  const title = countingTitle({
    setNumber,
    elapsedMs,
    battleClock: state.battleClock,
    isBattle: !!battle,
  });
  const missing = missingJointStatus(state.missing);
  return (
    <View style={styles.container}>
      <SetBar
        title={title}
        onClose={close}
        opponentLine={battle?.opponentLine}
        pendingAcceptance={battle?.pendingAcceptance}
        right={<IconButton icon="speaker" onPress={toggleSound} accessibilityLabel={sound ? 'Mute rep sound' : 'Unmute rep sound'} style={!sound && styles.muted} />}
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
              <Text variant="caption" tone={state.poseVisible ? 'signal' : 'secondary'}>
                {state.poseVisible ? 'In frame' : missing ?? "Can't see your upper body"}
              </Text>
            </View>
            {!state.poseVisible && missing ? (
              <Text variant="caption" tone="secondary" style={styles.chartHint}>
                Step back so your arms are in view.
              </Text>
            ) : null}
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
  barSpacer: { width: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sub: { marginTop: space.xs, fontSize: type.body.fontSize, lineHeight: type.bodyTall.lineHeight, maxWidth: 300 },
  setupWrap: { flex: 1, paddingTop: space.block + space.xl, alignItems: 'center' },
  setupArt: { width: '100%', height: 220, borderRadius: radius.card, backgroundColor: color.surface },
  setupTitle: { marginTop: space.xl + space.sm },
  faceWrap: { flex: 1, paddingTop: space.loose },
  faceCard: {
    height: 380,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.separator,
    backgroundColor: color.faceBg,
    overflow: 'hidden',
  },
  readyCard: { height: 280, borderWidth: 0 },
  readyShade: { ...StyleSheet.absoluteFill, backgroundColor: color.fill.scrim },
  readyRing: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  readyWrap: { flex: 1, alignItems: 'center', paddingTop: space.lg },
  readyTitle: { marginTop: hit },
  count: {
    ...type.counter,
    color: color.label,
    lineHeight: heroLineHeight(type.counter.fontSize),
    marginVertical: -heroTrim(type.counter.fontSize),
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.compact, marginTop: space.compact },
  chartCard: { alignSelf: 'stretch', marginTop: space.mid, paddingTop: space.inset, paddingBottom: space.inset },
  chartHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chartHint: { marginTop: space.xs },
  chart: { marginTop: space.xs },
  muted: { opacity: 0.4 },
  idleTitle: { marginBottom: space.md },
  idleHint: { marginTop: space.sm, maxWidth: 300 },
  debugCameraWrap: { paddingTop: space.sm, alignItems: 'center' },
  debugCard: { height: space.block * 5, aspectRatio: 3 / 4, alignSelf: 'center' },
  debugReadout: {
    marginTop: space.xs,
    alignSelf: 'stretch',
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderRadius: radius.card,
    backgroundColor: color.surface,
    gap: space.xxs,
  },
  debugLine: { color: color.label },
  debugCount: {
    ...hero(space[90]),
    color: color.label,
    marginVertical: -heroTrim(space[90]),
  },
  debugCountWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
