import { Platform } from 'react-native';
import PushupSensors from '../modules/pushup-sensors';

export type { GravityEvent, PoseEvent, PoseTrackingErrorEvent } from '../modules/pushup-sensors';
export { PushupSensors };

/** Safe wrapper: never throws if the native module is missing (e.g. running in Expo Go by mistake). */
export function poseTrackingSupported(): boolean {
  try {
    return Platform.OS === 'ios' && PushupSensors.isPoseTrackingSupported();
  } catch {
    return false;
  }
}

/** Core Motion is available in this native build and on this device. Never throws. */
export function motionSupported(): boolean {
  try {
    return Platform.OS === 'ios' && typeof PushupSensors.isMotionSupported === 'function' && PushupSensors.isMotionSupported() === true;
  } catch {
    return false;
  }
}

export async function startGravity(hz: number): Promise<boolean> {
  if (!motionSupported() || typeof PushupSensors.startGravity !== 'function') return false;
  try {
    return (await PushupSensors.startGravity(hz)) === true;
  } catch {
    return false;
  }
}

export async function stopGravity(): Promise<void> {
  try {
    if (typeof PushupSensors.stopGravity === 'function') await PushupSensors.stopGravity();
  } catch {
  }
}

export async function playRepSound(): Promise<void> {
  try {
    if (typeof PushupSensors.playRepSound === 'function') await PushupSensors.playRepSound();
  } catch {
  }
}
