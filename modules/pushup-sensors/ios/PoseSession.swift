import AVFoundation
import CoreMedia
import Foundation
import Vision

extension Notification.Name {
  static let poseSessionDidStart = Notification.Name("expo.modules.pushupsensors.sessionDidStart")
}

/// Lock a capture connection to portrait and a mirrored front camera.
/// iOS 17+ uses `videoRotationAngle` (90 = portrait). Older orientation APIs are the fallback.
func lockPortraitCaptureConnection(_ connection: AVCaptureConnection?) {
  guard let connection else { return }
  if connection.isVideoRotationAngleSupported(90) {
    connection.videoRotationAngle = 90
  } else if connection.isVideoOrientationSupported {
    connection.videoOrientation = .portrait
  }
  if connection.isVideoMirroringSupported {
    connection.automaticallyAdjustsVideoMirroring = false
    connection.isVideoMirrored = true
  }
}

struct PoseJoint {
  let x: Double
  let y: Double
  let confidence: Double
}

struct PoseSampleNative {
  var nose: PoseJoint?
  var leftShoulder: PoseJoint?
  var rightShoulder: PoseJoint?
  var leftElbow: PoseJoint?
  var rightElbow: PoseJoint?
  var leftWrist: PoseJoint?
  var rightWrist: PoseJoint?
  var tracked: Bool
}

/// Shared front-camera capture session. Counting and the preview view use this one session.
final class PoseSessionHub: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  static let shared = PoseSessionHub()

  let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "expo.modules.pushupsensors.capture")
  private let visionQueue = DispatchQueue(label: "expo.modules.pushupsensors.vision")
  private let output = AVCaptureVideoDataOutput()
  private var configured = false
  private var running = false
  private var lastEmit: CFTimeInterval = 0
  private var minInterval: TimeInterval = 1.0 / 30.0
  private var lastTracked = false
  private var latestSample: PoseSampleNative?
  private var deliveryScheduled = false
  /// Pixel size of the latest portrait buffer Vision saw. Overlay mapping uses this.
  private(set) var videoSize: CGSize = .zero
  var onSample: ((PoseSampleNative, Double) -> Void)?
  var onError: ((String) -> Void)?
  var onJoints: ((PoseSampleNative) -> Void)?

  private override init() {
    super.init()
  }

  func start(maxHz: Double) -> Bool {
    sessionQueue.sync {
      if !configured {
        guard configure() else { return false }
      }
      minInterval = 1.0 / max(1.0, min(maxHz, 60.0))
      if !session.isRunning {
        session.startRunning()
      }
      running = session.isRunning
      if running {
        lockPortraitCaptureConnection(output.connection(with: .video))
        DispatchQueue.main.async {
          NotificationCenter.default.post(name: .poseSessionDidStart, object: nil)
        }
      }
      return running
    }
  }

  func stop() {
    sessionQueue.sync {
      running = false
      if session.isRunning {
        session.stopRunning()
      }
    }
  }

  private func configure() -> Bool {
    session.beginConfiguration()
    // 4:3 high keeps the front camera's vertical field of view. VGA is too coarse for
    // shoulders at the bottom of a floor push-up; 16:9 presets crop that vertical view.
    session.sessionPreset = session.canSetSessionPreset(.high) ? .high : .vga640x480
    defer { session.commitConfiguration() }

    guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) else {
      onError?("No front camera")
      return false
    }
    do {
      let input = try AVCaptureDeviceInput(device: device)
      guard session.canAddInput(input) else { return false }
      session.addInput(input)
    } catch {
      onError?(error.localizedDescription)
      return false
    }

    output.alwaysDiscardsLateVideoFrames = true
    output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange]
    output.setSampleBufferDelegate(self, queue: visionQueue)
    guard session.canAddOutput(output) else { return false }
    session.addOutput(output)
    lockPortraitCaptureConnection(output.connection(with: .video))
    configured = true
    return true
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard running else { return }
    let now = CACurrentMediaTime()
    if now - lastEmit < minInterval { return }
    lastEmit = now

    let request = VNDetectHumanBodyPoseRequest()
    let handler = VNImageRequestHandler(cmSampleBuffer: sampleBuffer, orientation: .up, options: [:])
    do {
      try handler.perform([request])
    } catch {
      DispatchQueue.main.async { self.onError?(error.localizedDescription) }
      return
    }

    let observation = request.results?.first
    let sample = Self.read(observation)
    let timestamp = Date().timeIntervalSince1970 * 1000.0
    let bufferSize: CGSize
    if let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) {
      bufferSize = CGSize(
        width: CVPixelBufferGetWidth(pixelBuffer),
        height: CVPixelBufferGetHeight(pixelBuffer)
      )
    } else {
      bufferSize = .zero
    }
    // Overlay stays on the main queue. JS pose events leave the vision queue so a
    // preview layout stall cannot freeze calibration with the hold bar stuck near full.
    self.onSample?(sample, timestamp)
    DispatchQueue.main.async {
      if bufferSize.width > 1, bufferSize.height > 1 {
        self.videoSize = bufferSize
      }
      self.latestSample = sample
      self.lastTracked = sample.tracked
      if self.deliveryScheduled { return }
      self.deliveryScheduled = true
      DispatchQueue.main.async {
        self.deliveryScheduled = false
        if let latest = self.latestSample {
          self.onJoints?(latest)
        }
      }
    }
  }

  private static func read(_ observation: VNHumanBodyPoseObservation?) -> PoseSampleNative {
    func joint(_ name: VNHumanBodyPoseObservation.JointName) -> PoseJoint? {
      guard let observation else { return nil }
      guard let point = try? observation.recognizedPoint(name) else { return nil }
      return PoseJoint(x: Double(point.location.x), y: Double(point.location.y), confidence: Double(point.confidence))
    }
    let sample = PoseSampleNative(
      nose: joint(.nose),
      leftShoulder: joint(.leftShoulder),
      rightShoulder: joint(.rightShoulder),
      leftElbow: joint(.leftElbow),
      rightElbow: joint(.rightElbow),
      leftWrist: joint(.leftWrist),
      rightWrist: joint(.rightWrist),
      tracked: false
    )
    var tracked = sample
    let floor = 0.3
    tracked.tracked =
      (sample.nose?.confidence ?? 0) >= floor &&
      (sample.leftShoulder?.confidence ?? 0) >= floor &&
      (sample.rightShoulder?.confidence ?? 0) >= floor &&
      (sample.leftWrist?.confidence ?? 0) >= floor &&
      (sample.rightWrist?.confidence ?? 0) >= floor
    return tracked
  }
}

func posePayload(_ sample: PoseSampleNative, timestamp: Double) -> [String: Any] {
  func put(_ joint: PoseJoint?) -> [String: Double]? {
    guard let joint else { return nil }
    return ["x": joint.x, "y": joint.y, "confidence": joint.confidence]
  }
  var payload: [String: Any] = [
    "tracked": sample.tracked,
    "timestamp": timestamp,
  ]
  if let v = put(sample.nose) { payload["nose"] = v }
  if let v = put(sample.leftShoulder) { payload["leftShoulder"] = v }
  if let v = put(sample.rightShoulder) { payload["rightShoulder"] = v }
  if let v = put(sample.leftElbow) { payload["leftElbow"] = v }
  if let v = put(sample.rightElbow) { payload["rightElbow"] = v }
  if let v = put(sample.leftWrist) { payload["leftWrist"] = v }
  if let v = put(sample.rightWrist) { payload["rightWrist"] = v }
  return payload
}
