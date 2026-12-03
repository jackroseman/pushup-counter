import { DEFAULT_CONFIG, DETECTOR_ALGORITHM_VERSION } from '../core/types';
import { traceResolution, uploadReps, uploadTop, uploadTrace } from '../core/counting';
import { deviceTimeZone } from './profile';
import type { SessionRecord } from '../storage/history';

/**
 * Turns a finished set into the payload the server takes (submit_sets / submit-set). The phone
 * sends everything and the server decides what it is worth, so there is no validation here beyond
 * dropping sensor values the database would refuse, which are sent as null instead of failing the set.
 */

export interface PayloadContext {
  deviceId: string | null;
  appVersion: string | null;
  updateId: string | null;
}

/**
 * SessionRecord -> submit_set() payload. Out-of-range sensor values are dropped (sent as
 * null) instead of failing the whole set on a database check constraint. The reps and trace are
 * the ones judgeSet scores on the phone (core/counting.ts).
 */
export function toSetPayload(r: SessionRecord, ctx: PayloadContext): Record<string, unknown> {
  const version = r.version ?? 1;
  const reps = uploadReps(r);
  const trace = uploadTrace(r.trace);
  const payload: Record<string, unknown> = {
    id: r.id,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    timeZone: r.timeZone?.trim() || deviceTimeZone(),
    version,
    depthTracking: r.depthTracking,
    calibratedTopDistance: uploadTop(r.calibratedTopDistance),
    reps,
    deviceId: ctx.deviceId,
    appVersion: ctx.appVersion,
    updateId: ctx.updateId,
  };
  if (typeof r.timerDurationS === 'number') payload.timerDurationS = r.timerDurationS;
  if (r.endReason === 'user' || r.endReason === 'tilt') payload.endReason = r.endReason;
  const hz = r.faceSampleHz;
  if (typeof hz === 'number' && hz >= 1 && hz <= 120) payload.faceSampleHz = hz;
  if (version >= 2) {
    payload.detectorConfig = { ...DEFAULT_CONFIG, algorithmVersion: DETECTOR_ALGORITHM_VERSION };
    if (trace.length) {
      payload.trace = trace;
      payload.traceResolutionMs = traceResolution(trace);
    }
  }
  return payload;
}
