import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import * as Speech from 'expo-speech';
import { repCallout } from './repCallout';
import { RECORD_VERSION, liveCount } from './liveCount';
import { phoneCount } from '../progress/counted';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

import {
  CalibrationGuide,
  Calibration,
  GuideSnapshot,
  GuidanceHint,
  HINT_MESSAGES,
  Rep,
  RepDetector,
  RepNumber,
  RepQuality,
  GRAVITY_HZ,
  TiltMonitor,
  TiltSnapshot,
  TraceRecorder,
  summarize,
} from '../core';
import { SessionEndReason, SessionRecord } from '../storage/history';
import { historyStore } from '../storage/historyStore';
import { Settings } from '../storage/settings';
import { PushupSensors, faceTrackingSupported, restartFaceTracking, startGravity, stopGravity } from '../sensors';
import { enqueueSet } from '../outbox/runner';
import { deviceTimeZone } from '../backend/profile';
import { BattleRules, EndReason, sessionClockTick } from '../battles/battleClock';
import { lastCountedAtAfterRep, singleFlight, type IdleRule } from './idleEnd';
import { DEFAULT_APP_SETTINGS } from '../backend/appSettings';

const KEEP_AWAKE_TAG = 'pushup-session';
export const COUNTDOWN_SECONDS = 3;
const GUIDE_UI_MS = 100;
/** Spoken hints: only once a hint has persisted this long, and not more often than SPEAK_GAP_MS. */
const HINT_SPEAK_AFTER_MS = 1500;
const SPEAK_GAP_MS = 4000;
const FACE_HZ = 30;
/** How much history the live chart keeps. */
export const LIVE_WINDOW_MS = 12_000;
const FACE_LOST_WARNING_MS = 2500;
export const PLACE_FLAT_MESSAGE = 'Place your phone flat, screen up';

export type SessionPhase = 'starting' | 'placing' | 'calibrating' | 'locked' | 'active' | 'finished' | 'unavailable';

export interface SessionState {
  phase: SessionPhase;
  /** Reps that count so far (judgeSet, the database's rule). */
  count: number;
  /** Reps the detector completed, counted or not (a set with any is saved). */
  detected: number;
  /** Grade of the last rep that counted, or Shallow when the last rep was too shallow to count. */
  lastQuality: RepQuality | null;
  status: string;
  calibratedTop: number | null;
  faceVisible: boolean;
  /** Live calibration guidance (checks, hold progress); null outside calibration. */
  guide: GuideSnapshot | null;
  countdown: number | null;
  battleClock: string;
  autoEnd: EndReason | null;
  /** Seconds left on the idle countdown (5–1), or null when it is not showing. */
  idleCountdown: number | null;
  /** The phone is checked for lying flat (false when this build or device can't, then the check is skipped). */
  flatCheck: boolean;
  /** Live level while placing the phone; null otherwise. */
  level: TiltSnapshot | null;
  endedByTilt: boolean;
}

export interface BattleSessionOptions extends BattleRules {
  battleId: string;
  pendingAcceptance?: boolean;
  opponentLine?: string;
}

/** Mutable buffer read by the live chart at its own frame rate (no React re-render per sample). */
export interface LiveData {
  /** Smoothed face distance samples (meters, null = face not tracked) within LIVE_WINDOW_MS. */
  samples: { t: number; d: number | null }[];
  reps: { t: number; quality: RepQuality; index: RepNumber }[];
  top: number | null;
}


/** Spoken feedback for the current set. The speaker button turns it off; each new set starts with it on. */
let voiceOn = true;

function say(text: string) {
  if (!voiceOn) return;
  Speech.speak(text, { rate: 1.05, useApplicationAudioSession: true });
}

export function setVoiceOn(on: boolean) {
  voiceOn = on;
  if (!on) Speech.stop().catch(() => {});
}

export { historyStore };

/** The phone could not write the set. Say so: it will not be counted if it was not queued. */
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
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const hintState = useRef<{ hint: GuidanceHint; since: number; spokenHint: GuidanceHint; lastSpoke: number }>({
    hint: null,
    since: 0,
    spokenHint: null,
    lastSpoke: 0,
  });
  const trace = useRef<TraceRecorder | null>(null);
  const startedAt = useRef(Date.now());
  const calibratedTop = useRef<number | null>(null);
  const lastTrackedAt = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const cancelled = useRef(false);
  /** Reps are only counted once calibration is done and the session is live. */
  const active = useRef(false);
  const live = useRef<LiveData>({ samples: [], reps: [], top: null });
  /** Flat-phone check (src/core/tilt.ts). Only runs when the build has Core Motion. */
  const tilt = useRef(new TiltMonitor());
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
    faceVisible: false,
    guide: null,
    countdown: null,
    battleClock: '',
    autoEnd: null,
    idleCountdown: null,
    flatCheck: false,
    level: null,
    endedByTilt: false,
  });
  const patch = useCallback((p: Partial<SessionState>) => setState((s) => ({ ...s, ...p })), []);

  /** The count only goes up on reps that will count (liveCount mirrors the server's rule). */
  const onRep = useCallback((rep: Rep) => {
    const judged = liveCount({
      startedAt: startedAt.current,
      reps: detector.current.reps,
      calibratedTop: calibratedTop.current,
      trace: trace.current?.snapshot() ?? [],
      challenge: battleRef.current != null,
    });
    const callout = repCallout(judged.latest, judged.count, settingsRef.current.countOutLoud);
    if (callout) say(callout);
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
    patch({ phase: 'active', countdown: null, idleCountdown: null, guide: null, status: 'Go!' });
    say('Go');
  }, [patch]);

  const onLocked = useCallback(
    (calibration: Calibration, snap: GuideSnapshot) => {
      guide.current = null;
      calibratedTop.current = calibration.topDistance;
      detector.current.setCalibration(calibration);
      live.current.top = calibration.topDistance;
      phaseRef.current = 'locked';
      const cm = Math.round(calibration.topDistance * 100);
      patch({
        phase: 'locked',
        calibratedTop: calibration.topDistance,
        guide: snap,
        countdown: COUNTDOWN_SECONDS,
        status: `Top locked at ${cm} cm`,
      });
      say(`Locked at ${cm} centimeters`);
      let left = COUNTDOWN_SECONDS;
      clearCountdown();
      countdownTimer.current = setInterval(() => {
        left -= 1;
        if (left <= 0) goActive();
        else patch({ countdown: left });
      }, 1000);
    },
    [goActive, patch]
  );

  const resetSetup = () => {
    clearCountdown();
    active.current = false;
    detector.current = new RepDetector();
    trace.current = null;
    calibratedTop.current = null;
    live.current.top = null;
    live.current.reps = [];
    hintState.current = { hint: null, since: 0, spokenHint: null, lastSpoke: 0 };
    // Fresh holds: placing needs a new 500 ms flat, and a trip from before doesn't carry over.
    tilt.current.reset();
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
      level: tilt.current.snapshot,
      status: PLACE_FLAT_MESSAGE,
    });
    say(PLACE_FLAT_MESSAGE);
  }, [patch]);

  const startCalibration = useCallback(() => {
    resetSetup();
    guide.current = new CalibrationGuide();
    phaseRef.current = 'calibrating';
    patch({
      phase: 'calibrating',
      count: 0,
      detected: 0,
      lastQuality: null,
      calibratedTop: null,
      countdown: null,
      level: null,
      guide: guide.current.add({ t: Date.now(), tracked: false, distance: 0 }),
      status: 'Get into the top position, face over the phone',
    });
    say('Get into the top position, face over the phone');
  }, [patch]);

  /**
   * The face view on "Center your face" is on screen. Tracking started before it appeared (during
   * Lay flat), so start tracking over once so the view can draw the face mesh.
   */
  const faceViewShown = useCallback(() => {
    if (cancelled.current || phaseRef.current !== 'calibrating') return;
    restartFaceTracking(FACE_HZ);
  }, []);

  const recalibrate = useCallback(() => {
    if (cancelled.current) return;
    if (detector.current.reps.length > 0) return;
    startCalibration();
  }, [startCalibration]);

  useEffect(() => {
    cancelled.current = false;
    voiceOn = true;
    const subs = [
      PushupSensors.addListener('onFaceDistance', (e) => {
        const d = e.tracked && e.distance > 0 ? e.distance : null;
        if (d !== null) lastTrackedAt.current = e.timestamp;
        const g = guide.current;
        if (g && !cancelled.current) {
          const snap = g.add({
            t: e.timestamp,
            tracked: e.tracked,
            distance: e.distance,
            offsetX: e.offsetX,
            offsetY: e.offsetY,
            pitch: e.pitch,
            yaw: e.yaw,
            roll: e.roll,
          });
          if (snap.result) {
            onLocked(snap.result.calibration, snap);
          } else {
            if (e.timestamp - lastGuidePush.current >= GUIDE_UI_MS) {
              lastGuidePush.current = e.timestamp;
              setState((s) => (s.phase === 'calibrating' ? { ...s, guide: snap } : s));
            }
            // Spoken coaching for a hint that persists (the user may not be able to read the screen).
            const h = hintState.current;
            const hint = snap.pose.hint;
            if (hint !== h.hint) {
              h.hint = hint;
              h.since = e.timestamp;
            } else if (
              hint &&
              hint !== h.spokenHint &&
              e.timestamp - h.since > HINT_SPEAK_AFTER_MS &&
              e.timestamp - h.lastSpoke > SPEAK_GAP_MS
            ) {
              h.spokenHint = hint;
              h.lastSpoke = e.timestamp;
              say(HINT_MESSAGES[hint].split(':')[0]);
            }
            if (!hint && h.spokenHint) h.spokenHint = null;
          }
        }

        let rep: Rep | null = null;
        if (active.current) {
          trace.current?.add(d, e.timestamp);
          rep = detector.current.onFaceDistance(d, d !== null, e.timestamp);
        }
        // Live chart buffer (raw while calibrating, smoothed once the detector runs).
        const shown = d === null ? null : active.current ? detector.current.smoothedDistance ?? d : d;
        const buf = live.current;
        buf.samples.push({ t: e.timestamp, d: shown });
        const cutoff = e.timestamp - LIVE_WINDOW_MS - 1000;
        let drop = 0;
        while (drop < buf.samples.length && buf.samples[drop].t < cutoff) drop++;
        if (drop) buf.samples.splice(0, drop);
        while (buf.reps.length && buf.reps[0].t < cutoff) buf.reps.shift();

        if (rep) onRep(rep);
        setState((s) => (s.faceVisible === (d !== null) ? s : { ...s, faceVisible: d !== null }));
      }),
      PushupSensors.addListener('onFaceTrackingError', (e) => {
        patch({ status: `Depth tracking problem: ${e.message}` });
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
            setState((s) => (s.phase === 'placing' ? { ...s, level: snap } : s));
          }
          return;
        }
        if (!snap.tripped) return;
        if (phase === 'calibrating' || phase === 'locked') {
          // Nothing has been counted yet: just place the phone again.
          startPlacing();
        } else if (phase === 'active' && active.current) {
          // Same as End set. The screen sees endedByTilt and calls finish().
          active.current = false;
          endReason.current = 'tilt';
          patch({ endedByTilt: true });
        }
      }),
    ];

    (async () => {
      if (!faceTrackingSupported()) {
        patch({
          phase: 'unavailable',
          status:
            "This iPhone has no TrueDepth (Face ID) camera, so it can't measure pushup depth. Reps are counted from depth, so counting isn't possible on this device.",
        });
        return;
      }
      await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
      await PushupSensors.enablePlaybackAudioSession().catch(() => {});
      const faceOk = await PushupSensors.startFaceDistance(FACE_HZ).catch(() => false);
      if (cancelled.current) return;
      if (!faceOk) {
        patch({
          phase: 'unavailable',
          status:
            'Face tracking could not start. Allow camera access for this app in Settings › Privacy & Security › Camera, then try again.',
        });
        return;
      }
      // Flat-phone check. Builds before 1.2.1 (no Core Motion) and devices without device motion
      // skip it and go straight to calibration, exactly as before.
      const motionOk = await startGravity(GRAVITY_HZ);
      if (cancelled.current) return;
      motionOn.current = motionOk;
      patch({ flatCheck: motionOk });

      if (motionOk) startPlacing();
      else startCalibration();
    })();

    // Warn when the face has been out of view for a while during the set.
    const warn = setInterval(() => {
      if (!active.current) return;
      const lost = Date.now() - lastTrackedAt.current > FACE_LOST_WARNING_MS;
      setState((s) => {
        const msg = "Can't see your face. Keep it over the phone.";
        if (lost && s.status !== msg) return { ...s, status: msg };
        if (!lost && s.status === msg) return { ...s, status: 'Tracking your face ✓' };
        return s;
      });
    }, 500);

    // Ordinary sets and max-reps share the idle rule. Timed attempts still end only at the duration.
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
      PushupSensors.stopFaceDistance().catch(() => {});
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
        await PushupSensors.stopFaceDistance().catch(() => {});
        motionOn.current = false;
        await stopGravity();
        phaseRef.current = 'finished';
        const endedAt = Date.now();
        const reps = [...detector.current.reps];
        const faceSampleHz = trace.current?.sampleHz(endedAt) ?? null;
        const record: SessionRecord = {
          id: `${startedAt.current}`,
          startedAt: startedAt.current,
          endedAt,
          reps,
          summary: summarize(reps, startedAt.current, endedAt),
          calibratedTopDistance: calibratedTop.current,
          depthTracking: true,
          version: RECORD_VERSION,
          trace: trace.current?.finish() ?? [],
          timeZone: deviceTimeZone(),
          endReason: endReason.current,
          ...(faceSampleHz !== null ? { faceSampleHz } : {}),
          ...(battleRef.current ? { challengeId: battleRef.current.battleId } : {}),
          ...(battleRef.current?.format === 'timed' && battleRef.current.durationS
            ? { timerDurationS: battleRef.current.durationS }
            : {}),
        };
        patch({ phase: 'finished' });
        const counted = phoneCount(record);
        say(`Done. ${counted} ${counted === 1 ? 'pushup' : 'pushups'}`);
        // The outbox write is the one that counts: the set stays queued until the server answers.
        // A zero-rep ordinary set is not a set; a challenge attempt is always sent (it uses the attempt).
        const inChallenge = Boolean(record.challengeId);
        if (inChallenge || record.summary.totalReps > 0) {
          await enqueueSet(record).catch(() => saveFailed('send'));
        }
        await historyStore.add(record).catch(() => saveFailed('list'));
        return record;
      })());
  }, [patch]);

  return { state, finish, live, recalibrate, faceViewShown };
}
