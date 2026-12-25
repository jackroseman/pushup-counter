/**
 * Live pose debug overlay for Pushup Dev only. Production installs never show it.
 *
 * The repo distinguishes variants by bundle id and EAS channel:
 *   Pushup Dev  -> com.jackroseman.pushupcounter.dev, development channel
 *   production  -> com.jackroseman.pushupcounter, production channel
 */
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

import { DEFAULT_CONFIG, DEFAULT_JOINT_CONFIDENCE, jointOk, type PoseSample } from '../core';

export const PRODUCTION_BUNDLE_ID = 'com.jackroseman.pushupcounter';
export const DEV_BUNDLE_ID = 'com.jackroseman.pushupcounter.dev';

export interface PoseDebugEnv {
  applicationId?: string | null;
  bundleIdentifier?: string | null;
  channel?: string | null;
  appName?: string | null;
}

export interface PoseDebugSnapshot {
  drop: number | null;
  currentSpan: number | null;
  topSpan: number | null;
  state: 'top' | 'down' | 'lost';
  joints: string;
}

function idsOf(env: PoseDebugEnv): string[] {
  return [env.applicationId, env.bundleIdentifier].filter((id): id is string => typeof id === 'string' && id.length > 0);
}

/** True only on Pushup Dev. Any production bundle, channel, or unknown install stays off. */
export function isPoseDebugOverlayEnabled(env: PoseDebugEnv): boolean {
  const ids = idsOf(env);
  if (ids.includes(PRODUCTION_BUNDLE_ID)) return false;
  if (env.channel === 'production') return false;
  if (ids.includes(DEV_BUNDLE_ID)) return true;
  if (env.channel === 'development' || env.channel === 'preview-rfc-0021') return true;
  if (env.appName === 'Pushup Dev') return true;
  return false;
}

export function readPoseDebugEnv(): PoseDebugEnv {
  return {
    applicationId: Application.applicationId,
    bundleIdentifier: Constants.expoConfig?.ios?.bundleIdentifier ?? null,
    channel: Updates.channel,
    appName: Constants.expoConfig?.name ?? null,
  };
}

export function poseDebugOverlayEnabled(): boolean {
  return isPoseDebugOverlayEnabled(readPoseDebugEnv());
}

/** `POSE_DEBUG_OVERLAY_ENABLED` is the runtime flag SessionScreen reads. */
export const POSE_DEBUG_OVERLAY_ENABLED = poseDebugOverlayEnabled;

const REQUIRED_JOINTS = [
  ['left shoulder', 'leftShoulder'],
  ['right shoulder', 'rightShoulder'],
  ['left wrist', 'leftWrist'],
  ['right wrist', 'rightWrist'],
] as const;

export function poseJointReadout(sample: PoseSample | null, floor = DEFAULT_JOINT_CONFIDENCE): string {
  if (!sample) return 'none';
  const missing = REQUIRED_JOINTS.filter(([, key]) => !jointOk(sample[key], floor)).map(([label]) => label);
  return missing.length === 0 ? '4/4' : missing.join(', ');
}

function spanText(value: number | null): string {
  return value == null || !Number.isFinite(value) ? '—' : value.toFixed(2);
}

export function poseDebugReadoutLines(snapshot: PoseDebugSnapshot | null): string[] {
  const drop = snapshot?.drop == null || !Number.isFinite(snapshot.drop) ? 'Drop —' : `Drop ${Math.round(snapshot.drop * 100)}%`;
  const span = `Span ${spanText(snapshot?.currentSpan ?? null)} / ${spanText(snapshot?.topSpan ?? null)}`;
  const state = snapshot ? `${snapshot.state} · ${snapshot.joints}` : 'lost · none';
  const good = Math.round(DEFAULT_CONFIG.goodRatio * 100);
  const full = Math.round(DEFAULT_CONFIG.fullRatio * 100);
  return [drop, span, state, `Good ≥${good}% · Full ≥${full}%`];
}
