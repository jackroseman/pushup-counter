import { registerWebModule, NativeModule } from 'expo';

import { PushupSensorsModuleEvents } from './PushupSensors.types';

class PushupSensorsModule extends NativeModule<PushupSensorsModuleEvents> {
  isPoseTrackingSupported(): boolean {
    return false;
  }
  async startPoseTracking(_maxHz: number): Promise<boolean> {
    return false;
  }
  async stopPoseTracking(): Promise<void> {}
  async enablePlaybackAudioSession(): Promise<void> {}
  async playRepSound(): Promise<void> {}
  isMotionSupported(): boolean {
    return false;
  }
  async startGravity(_hz: number): Promise<boolean> {
    return false;
  }
  async stopGravity(): Promise<void> {}
}

export default registerWebModule(PushupSensorsModule, 'PushupSensorsModule');
