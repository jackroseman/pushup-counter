import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { shouldPlayRepSound } from './repCallout';
import { RECORD_VERSION, liveCount } from './liveCount';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

import {
  CalibrationGuide,
  GuideSnapshot,
  PoseCalibration,
  PoseSample,
  Rep,
  RepDetector,
  RepNumber,
  RepQuality,
  GRAVITY_HZ,
  SETUP_TILT_OPTIONS,
  SetupTiltMonitor,
  SetupTiltSnapshot,
  TraceRecorder,
  advancePoseCarry,
  missingJoints,
  poseDropRatio,
  poseUsable,
  shoulderWristSpan,
  summarize,
} from '../core';
import { SessionEndReason, SessionRecord } from '../storage/history';
import { historyStore } from '../storage/historyStore';
import { Settings } from '../storage/settings';
import { PushupSensors, playRepSound, poseTrackingSupported, startGravity, stopGravity } from '../sensors';
import { enqueueSet } from '../outbox/runner';
import { deviceTimeZone } from '../backend/profile';
import { BattleRules, EndReason, sessionClockTick } from '../battles/battleClock';
import { lastCountedAtAfterRep, singleFlight, type IdleRule } from './idleEnd';
import { DEFAULT_APP_SETTINGS } from '../backend/appSettings';
import { countdownLeft, missingJointStatus } from './sessionView';
import { poseDebugOverlayEnabled, poseJointReadout, type PoseDebugSnapshot } from './poseDebugOverlay';

const KEEP_AWAKE_TAG = 'pushup-session';
export const COUNTDOWN_SECONDS = 3;
const GUIDE_UI_MS = 100;
const POSE_HZ = 30;
export const LIVE_WINDOW_MS = 12_000;
const POSE_LOST_WARNING_MS = 2500;
export const PROP_PHONE_MESSAGE = 'Prop your phone up';

export type SessionPhase = 'starting' | 'placing' | 'calibrating' | 'locked' | 'active' | 'finished' | 'unavailable';

export interface SessionState {
  phase: SessionPhase;
  count: number;
  detected: number;
  lastQuality: RepQuality | null;
  status: string;
  calibratedTop: number | null;
  poseVisible: boolean;
  missing: 'wrists' | 'shoulders' | 'pose' | null;
  guide: GuideSnapshot | null;
  countdown: number | null;
  battleClock: string;
  autoEnd: EndReason | null;
  idleCountdown: number | null;
  tiltCheck: boolean;
  setup: SetupTiltSnapshot | null;
  endedByTilt: boolean;
  goAt: number | null;
  poseDebug: PoseDebugSnapshot | null;
}

export interface BattleSessionOptions extends BattleRules {
  battleId: string;
  pendingAcceptance?: boolean;
  opponentLine?: string;
}

export interface LiveData {
  samples: { t: number; d: number | null }[];
  reps: { t: number; quality: RepQuality; index: RepNumber }[];
  top: number | null;
}

let soundOn = true;

export function setSoundOn(on: boolean) {
  soundOn = on;
}

export { historyStore };

function saveFailed(what: 'send' | 'list') {
  Alert.alert(
    "Couldn't save this set",
    what === 'send'
      ? "Your phone couldn't store this set to send it, so it won't count. Free up some space and try again."
      : "Your phone couldn't add this set to its list. It will still count once it uploads.",
  );
}

const DEFAULT_IDLE: IdleRule = {
  warnAfterS: DEFAULT_APP_SETTINGS.setIdleWarnAfterS,
  countdownS: DEFAULT_APP_SETTINGS.setIdleCountdownS,
};

function asPose(e: {
  timestamp: number;
  tracked: boolean;
  nose?: PoseSample['nose'];
  leftShoulder?: PoseSample['leftShoulder'];
  rightShoulder?: PoseSample['rightShoulder'];
  leftElbow?: PoseSample['leftElbow'];
  rightElbow?: PoseSample['rightElbow'];
  leftWrist?: PoseSample['leftWrist'];
  rightWrist?: PoseSample['rightWrist'];
}): PoseSample {
  return {
    t: e.timestamp,
    nose: e.nose ?? null,
    leftShoulder: e.leftShoulder ?? null,
    rightShoulder: e.rightShoulder ?? null,
    leftElbow: e.leftElbow ?? null,
    rightElbow: e.rightElbow ?? null,
    leftWrist: e.leftWrist ?? null,
    rightWrist: e.rightWrist ?? null,
  };
}

export function useSession(settings: Settings, battle?: BattleSessionOptions, idle: IdleRule = DEFAULT_IDLE) {
  const battleRef = useRef(battle);
  const idleRef = useRef(idle);
  idleRef.current = idle;
  const lastCountedAt = useRef<number | null>(null);
  const lastCount = useRef(0);
  const finishing = useRef<Promise<SessionRecord> | null>(null);
  const detector = useRef(new RepDetector());
  const guide = useRef<CalibrationGuide | null>(null);
  const lastGuidePush = useRef(0);
  const lastDebugPush = useRef(0);
  const debugOverlay = useRef(poseDebugOverlayEnabled());
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const trace = useRef<TraceRecorder | null>(null);
  const startedAt = useRef(Date.now());
  const calibratedTop = useRef<number | null>(null);
  const calibratedElbow = useRef<number | null>(null);
  const lastTrackedAt = useRef(0);
  const lastMissing = useRef<SessionState['missing']>(null);
  const lastGoodPose = useRef<PoseSample | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const cancelled = useRef(false);
  const active = useRef(false);
  const live = useRef<LiveData>({ samples: [], reps: [], top: null });
  const tilt = useRef(new SetupTiltMonitor(SETUP_TILT_OPTIONS));
  const motionOn = useRef(false);
  const lastLevelPush = useRef(0);
  const phaseRef = useRef<SessionPhase>('starting');
  const endReason = useRef<SessionEndReason>('user');

  const [state, setState] = useState<SessionState>({
    phase: 'starting',
    count: 0,
    detected: 0,
    lastQuality: null,
    status: 'Getting ready…',
    calibratedTop: null,
    poseVisible: false,
    missing: null,
    guide: null,
    countdown: null,
    battleClock: '',
    autoEnd: null,
    idleCountdown: null,
    tiltCheck: false,
    setup: null,
    endedByTilt: false,
    goAt: null,
    poseDebug: null,
  });
  const patch = useCallback((p: Partial<SessionState>) => setState((s) => ({ ...s, ...p })), []);

  const onRep = useCallback((rep: Rep) => {
    const judged = liveCount({
      startedAt: startedAt.current,
      reps: detector.current.reps,
      calibratedTop: calibratedTop.current,
      calibratedElbowAngle: calibratedElbow.current,
      trace: trace.current?.snapshot() ?? [],
      challenge: battleRef.current != null,
    });
    if (shouldPlayRepSound(judged.latest, settingsRef.current.repSound && soundOn)) {
      void playRepSound();
    }
    live.current.reps.push({ t: rep.timestamp, quality: rep.quality, index: rep.index });
    const counted = judged.count > lastCount.current;
    lastCountedAt.current = lastCountedAtAfterRep({
      prevCount: lastCount.current,
      nextCount: judged.count,
      now: Date.now(),
      lastCountedAt: lastCountedAt.current,
    });
    lastCount.current = judged.count;
    const detected = detector.current.reps.length;
    setState((s) => ({
      ...s,
      count: judged.count,
      detected,
      lastQuality: judged.shown ?? s.lastQuality,
      ...(counted ? { idleCountdown: null } : {}),
    }));
  }, []);

  const clearCountdown = () => {
    if (countdownTimer.current) clearInterval(countdownTimer.current);
    countdownTimer.current = null;
  };

  const goActive = useCallback(() => {
    clearCountdown();
    if (cancelled.current) return;
    startedAt.current = Date.now();
    trace.current = new TraceRecorder(startedAt.current);
    lastCountedAt.current = null;
    lastCount.current = 0;
    active.current = true;
    phaseRef.current = 'active';
    patch({ phase: 'active', countdown: null, idleCountdown: null, guide: null, status: 'Go!', goAt: startedAt.current });
  }, [patch]);

  const onLocked = useCallback(
    (calibration: PoseCalibration, snap: GuideSnapshot) => {
      guide.current = null;
      calibratedTop.current = calibration.topSpan;
      calibratedElbow.current = null;
      detector.current.setCalibration(calibration);
      live.current.top = 0;
      phaseRef.current = 'locked';
      patch({
        phase: 'locked',
        calibratedTop: calibration.topSpan,
        guide: snap,
        countdown: COUNTDOWN_SECONDS,
        status: 'Hold the top position.',
      });
      const lockedAt = Date.now();
      clearCountdown();
      countdownTimer.current = setInterval(() => {
        const left = countdownLeft(lockedAt, Date.now(), COUNTDOWN_SECONDS);
        if (left <= 0) goActive();
        else patch({ countdown: left });
      }, 200);
    },
    [goActive, patch],
  );

  const resetDetector = () => {
    clearCountdown();
    active.current = false;
    detector.current = new RepDetector();
    trace.current = null;
    calibratedTop.current = null;
    calibratedElbow.current = null;
    live.current.top = null;
    live.current.reps = [];
  };

  const resetSetup = () => {
    resetDetector();
    tilt.current.reset();
    lastGoodPose.current = null;
  };

  const startPlacing = useCallback(() => {
    resetSetup();
    guide.current = null;
    phaseRef.current = 'placing';
    patch({
      phase: 'placing',
      count: 0,
      detected: 0,
      lastQuality: null,
      calibratedTop: null,
      countdown: null,
      guide: null,
      setup: tilt.current.snapshot,
      status: PROP_PHONE_MESSAGE,
      goAt: null,
    });
  }, [patch]);

  const startCalibration = useCallback(() => {
    resetDetector();
    guide.current = new CalibrationGuide();
    phaseRef.current = 'calibrating';
    patch({
      phase: 'calibrating',
      count: 0,
      detected: 0,
      lastQuality: null,
      calibratedTop: null,
      countdown: null,
      setup: null,
      guide: guide.current.add({ t: Date.now() }),
      status: 'Get into the top position',
      goAt: null,
    });
  }, [patch]);

  const recalibrate = useCallback(() => {
    if (cancelled.current) return;
    if (detector.current.reps.length > 0) return;
    startCalibration();
  }, [startCalibration]);

  useEffect(() => {
    cancelled.current = false;
    soundOn = true;
    const subs = [
      PushupSensors.addListener('onPose', (e) => {
        const raw = asPose(e);
        const carried = advancePoseCarry(lastGoodPose.current, raw);
        lastGoodPose.current = carried.lastGood;
        const sample = carried.sample;
        const usable = poseUsable(sample);
        if (usable) lastTrackedAt.current = e.timestamp;
        lastMissing.current = missingJoints(sample);
        const g = guide.current;
        if (g && !cancelled.current) {
          const snap = g.add(sample);
          if (snap.result) {
            onLocked(snap.result.calibration, snap);
          } else if (e.timestamp - lastGuidePush.current >= GUIDE_UI_MS || snap.progress >= 1) {
            lastGuidePush.current = e.timestamp;
            setState((s) => (s.phase === 'calibrating' ? { ...s, guide: snap } : s));
          }
        }

        let drop: number | null = null;
        const span = usable ? shoulderWristSpan(sample) : null;
        if (span !== null && calibratedTop.current) drop = poseDropRatio(calibratedTop.current, span);

        let rep: Rep | null = null;
        if (active.current) {
          trace.current?.add(drop, e.timestamp);
          rep = detector.current.onPose(sample);
        }
        const shown = drop === null ? null : active.current ? detector.current.smoothedDrop ?? drop : drop;
        const buf = live.current;
        buf.samples.push({ t: e.timestamp, d: shown });
        const cutoff = e.timestamp - LIVE_WINDOW_MS - 1000;
        let dropCount = 0;
        while (dropCount < buf.samples.length && buf.samples[dropCount].t < cutoff) dropCount++;
        if (dropCount) buf.samples.splice(0, dropCount);
        while (buf.reps.length && buf.reps[0].t < cutoff) buf.reps.shift();

        if (rep) onRep(rep);
        const debugDue = debugOverlay.current && e.timestamp - lastDebugPush.current >= GUIDE_UI_MS;
        if (debugDue) lastDebugPush.current = e.timestamp;
        const poseDebug: PoseDebugSnapshot | null = debugDue
          ? {
              drop: active.current ? detector.current.smoothedDrop ?? drop : drop,
              currentSpan: active.current ? detector.current.smoothedSpan ?? span : span,
              topSpan: calibratedTop.current,
              state: !usable ? 'lost' : active.current ? detector.current.trackingPhase : 'top',
              joints: poseJointReadout(sample),
            }
          : null;
        setState((s) =>
          s.poseVisible === usable && s.missing === lastMissing.current && !debugDue
            ? s
            : { ...s, poseVisible: usable, missing: lastMissing.current, ...(poseDebug ? { poseDebug } : {}) },
        );
      }),
      PushupSensors.addListener('onPoseTrackingError', (e) => {
        patch({ status: `Camera tracking problem: ${e.message}` });
      }),
      PushupSensors.addListener('onGravity', (e) => {
        if (cancelled.current || !motionOn.current) return;
        const snap = tilt.current.add({ t: e.timestamp, x: e.x, y: e.y, z: e.z });
        const phase = phaseRef.current;
        if (phase === 'placing') {
          if (snap.ready) {
            startCalibration();
            return;
          }
          if (e.timestamp - lastLevelPush.current >= GUIDE_UI_MS) {
            lastLevelPush.current = e.timestamp;
            setState((s) => (s.phase === 'placing' ? { ...s, setup: snap } : s));
          }
          return;
        }
        if (!snap.tripped) return;
        if (phase === 'calibrating' || phase === 'locked') {
          startPlacing();
        } else if (phase === 'active' && active.current) {
          active.current = false;
          endReason.current = 'tilt';
          patch({ endedByTilt: true });
        }
      }),
    ];

    (async () => {
      if (!poseTrackingSupported()) {
        patch({
          phase: 'unavailable',
          status: "This iPhone can't use the camera, so it can't count push-ups.",
        });
        return;
      }
      await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
      await PushupSensors.enablePlaybackAudioSession().catch(() => {});
      const poseOk = await PushupSensors.startPoseTracking(POSE_HZ).catch(() => false);
      if (cancelled.current) return;
      if (!poseOk) {
        patch({
          phase: 'unavailable',
          status:
            'The camera could not start. Allow camera access for this app in Settings › Privacy & Security › Camera, then try again.',
        });
        return;
      }
      const motionOk = await startGravity(GRAVITY_HZ);
      if (cancelled.current) return;
      motionOn.current = motionOk;
      patch({ tiltCheck: motionOk });

      if (motionOk) startPlacing();
      else startCalibration();
    })();

    const warn = setInterval(() => {
      if (!active.current) return;
      const lost = Date.now() - lastTrackedAt.current > POSE_LOST_WARNING_MS;
      const named = missingJointStatus(lastMissing.current);
      setState((s) => {
        const msg = named ? `${named}. Step back so your arms are in view.` : "Can't see your upper body. Step back so your arms are in view.";
        if (lost && s.status !== msg) return { ...s, status: msg };
        if (!lost && (s.status.startsWith("Can't see") || s.status.includes('Step back'))) return { ...s, status: 'In frame' };
        return s;
      });
    }, 500);

    const clock = setInterval(() => {
      if (!active.current) return;
      const tick = sessionClockTick({
        now: Date.now(),
        goAt: startedAt.current,
        lastCountedAt: lastCountedAt.current,
        idle: idleRef.current,
        battle: battleRef.current,
      });
      if (tick.autoEnd) active.current = false;
      setState((s) =>
        s.battleClock === tick.battleClock && s.autoEnd === (tick.autoEnd ?? s.autoEnd) && s.idleCountdown === tick.idleCountdown
          ? s
          : { ...s, battleClock: tick.battleClock, autoEnd: tick.autoEnd ?? s.autoEnd, idleCountdown: tick.idleCountdown },
      );
    }, 250);

    return () => {
      clearInterval(clock);
      cancelled.current = true;
      active.current = false;
      guide.current = null;
      clearCountdown();
      clearInterval(warn);
      subs.forEach((s) => s.remove());
      PushupSensors.stopPoseTracking().catch(() => {});
      motionOn.current = false;
      stopGravity();
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [onRep, onLocked, startCalibration, startPlacing, patch]);

  const finish = useCallback((): Promise<SessionRecord> => {
    return singleFlight(finishing, () => (async (): Promise<SessionRecord> => {
      cancelled.current = true;
      active.current = false;
      guide.current = null;
      clearCountdown();
      await PushupSensors.stopPoseTracking().catch(() => {});
      motionOn.current = false;
        await stopGravity();
        phaseRef.current = 'finished';
        const endedAt = Date.now();
        const reps = [...detector.current.reps];
        const poseSampleHz = trace.current?.sampleHz(endedAt) ?? null;
        const record: SessionRecord = {
          id: `${startedAt.current}`,
          startedAt: startedAt.current,
          endedAt,
          reps,
          summary: summarize(reps, startedAt.current, endedAt),
          calibratedTopDistance: null,
          calibratedTopSpan: calibratedTop.current,
          calibratedElbowAngle: calibratedElbow.current,
          tracker: 'upper_body_pose',
          depthTracking: true,
          version: RECORD_VERSION,
          trace: trace.current?.finish() ?? [],
          timeZone: deviceTimeZone(),
          endReason: endReason.current,
          ...(poseSampleHz !== null ? { poseSampleHz } : {}),
          ...(battleRef.current ? { challengeId: battleRef.current.battleId } : {}),
          ...(battleRef.current?.format === 'timed' && battleRef.current.durationS
            ? { timerDurationS: battleRef.current.durationS }
            : {}),
        };
        patch({ phase: 'finished' });
        const inChallenge = Boolean(record.challengeId);
        if (inChallenge || record.summary.totalReps > 0) {
          await enqueueSet(record).catch(() => saveFailed('send'));
        }
        await historyStore.add(record).catch(() => saveFailed('list'));
        return record;
      })());
  }, [patch]);

  return { state, finish, live, recalibrate };
}
