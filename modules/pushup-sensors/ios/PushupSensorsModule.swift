import ExpoModulesCore
import AVFoundation
import CoreMotion
import UIKit

private let poseEvent = "onPose"
private let poseErrorEvent = "onPoseTrackingError"
private let gravityEvent = "onGravity"

/// Wall-clock milliseconds, the same time base as JavaScript's `Date.now()`.
private func nowMs() -> Double {
  return Date().timeIntervalSince1970 * 1000.0
}

public class PushupSensorsModule: Module {
  private var gravityTracker: GravityTracker?
  private var repPlayer: AVAudioPlayer?

  public func definition() -> ModuleDefinition {
    Name("PushupSensors")

    Events(poseEvent, poseErrorEvent, gravityEvent)

    // True when this iPhone has a camera. Face ID / TrueDepth is not required.
    Function("isPoseTrackingSupported") { () -> Bool in
      return AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) != nil
    }

    // Starts the front camera and Vision upper-body pose. Emits normalized joints at up to `maxHz`.
    // Resolves false when there is no camera or permission is denied.
    AsyncFunction("startPoseTracking") { (maxHz: Double, promise: Promise) in
      AVCaptureDevice.requestAccess(for: .video) { granted in
        DispatchQueue.main.async {
          guard granted else {
            promise.resolve(false)
            return
          }
          let hub = PoseSessionHub.shared
          hub.onSample = { [weak self] sample, timestamp in
            self?.sendEvent(poseEvent, posePayload(sample, timestamp: timestamp))
          }
          hub.onError = { [weak self] message in
            self?.sendEvent(poseErrorEvent, ["message": message])
          }
          let hz = maxHz > 0 ? maxHz : 30
          promise.resolve(hub.start(maxHz: hz))
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("stopPoseTracking") {
      PoseSessionHub.shared.stop()
    }.runOnQueue(.main)

    Function("isMotionSupported") { () -> Bool in
      return GravityTracker.isAvailable
    }

    AsyncFunction("startGravity") { (hz: Double) -> Bool in
      guard GravityTracker.isAvailable else { return false }
      if self.gravityTracker == nil {
        self.gravityTracker = GravityTracker { [weak self] x, y, z in
          self?.sendEvent(gravityEvent, ["x": x, "y": y, "z": z, "timestamp": nowMs()])
        }
      }
      self.gravityTracker?.start(hz: hz > 0 ? hz : 50)
      return true
    }.runOnQueue(.main)

    AsyncFunction("stopGravity") {
      self.stopGravityUpdates()
    }.runOnQueue(.main)

    // .playback so the rep sound is audible with the silent switch on. Duck other audio.
    AsyncFunction("enablePlaybackAudioSession") {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playback, mode: .default, options: [.duckOthers, .mixWithOthers])
      try session.setActive(true)
    }.runOnQueue(.main)

    AsyncFunction("playRepSound") {
      guard let url = Bundle(for: PushupSensorsModule.self).url(forResource: "rep", withExtension: "wav")
              ?? Bundle.main.url(forResource: "rep", withExtension: "wav") else { return }
      do {
        let player = try AVAudioPlayer(contentsOf: url)
        player.prepareToPlay()
        player.play()
        self.repPlayer = player
      } catch {
        // A missing speaker should not stop the set.
      }
    }.runOnQueue(.main)

    View(PosePreviewView.self) {}

    OnDestroy {
      DispatchQueue.main.async {
        PoseSessionHub.shared.stop()
        self.stopGravityUpdates()
      }
    }
  }

  private func stopGravityUpdates() {
    gravityTracker?.stop()
    gravityTracker = nil
  }
}

/// Core Motion device motion, reporting only the fused gravity vector. Tilt is worked out in
/// JS so the thresholds can change in an OTA update.
final class GravityTracker {
  static let isAvailable: Bool = CMMotionManager().isDeviceMotionAvailable

  private let manager = CMMotionManager()
  private let queue: OperationQueue = {
    let q = OperationQueue()
    q.name = "expo.modules.pushupsensors.motion"
    q.maxConcurrentOperationCount = 1
    return q
  }()
  private let onSample: (Double, Double, Double) -> Void

  init(onSample: @escaping (Double, Double, Double) -> Void) {
    self.onSample = onSample
  }

  func start(hz: Double) {
    guard manager.isDeviceMotionAvailable else { return }
    manager.deviceMotionUpdateInterval = 1.0 / max(1.0, min(hz, 100.0))
    if manager.isDeviceMotionActive { return }
    manager.startDeviceMotionUpdates(to: queue) { [weak self] motion, _ in
      guard let g = motion?.gravity else { return }
      self?.onSample(g.x, g.y, g.z)
    }
  }

  func stop() {
    manager.stopDeviceMotionUpdates()
  }
}
