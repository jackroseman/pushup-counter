import { NativeModule, requireNativeModule } from 'expo';

import { PushupSensorsModuleEvents } from './PushupSensors.types';

declare class PushupSensorsModule extends NativeModule<PushupSensorsModuleEvents> {
  /** True when this iPhone has a camera. Face ID is not required. */
  isPoseTrackingSupported(): boolean;
  startPoseTracking(maxHz: number): Promise<boolean>;
  stopPoseTracking(): Promise<void>;
  /** iOS: AVAudioSession .playback so the rep sound is audible with the silent switch on. */
  enablePlaybackAudioSession(): Promise<void>;
  playRepSound(): Promise<void>;
  isMotionSupported?(): boolean;
  startGravity?(hz: number): Promise<boolean>;
  stopGravity?(): Promise<void>;
}

export default requireNativeModule<PushupSensorsModule>('PushupSensors');
