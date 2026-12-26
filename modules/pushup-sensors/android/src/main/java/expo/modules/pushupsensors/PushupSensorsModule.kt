package expo.modules.pushupsensors

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android stub. The shipped app is iPhone-only; pose tracking is not implemented here.
 */
class PushupSensorsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PushupSensors")

    Events("onPose", "onPoseTrackingError", "onGravity")

    Function("isPoseTrackingSupported") {
      false
    }

    AsyncFunction("startPoseTracking") { _: Double ->
      false
    }

    AsyncFunction("stopPoseTracking") {}

    AsyncFunction("enablePlaybackAudioSession") {}

    AsyncFunction("playRepSound") {}

    Function("isMotionSupported") {
      false
    }

    AsyncFunction("startGravity") { _: Double ->
      false
    }

    AsyncFunction("stopGravity") {}
  }
}
