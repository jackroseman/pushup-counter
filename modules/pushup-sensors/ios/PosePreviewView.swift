import AVFoundation
import ExpoModulesCore
import UIKit

/// Live front-camera preview with a pose skeleton overlay. Display only: counting uses the
/// joint samples, and no image leaves the phone.
final class PosePreviewView: ExpoView {
  private let previewHost = PreviewHost()
  private let overlay = PoseOverlayLayer()
  private let confidenceFloor: CGFloat = 0.3

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = UIColor(red: 10 / 255, green: 10 / 255, blue: 12 / 255, alpha: 1)
    clipsToBounds = true
    previewHost.isUserInteractionEnabled = false
    previewHost.previewLayer.videoGravity = .resizeAspectFill
    addSubview(previewHost)
    layer.addSublayer(overlay)
    attachPreview()
    PoseSessionHub.shared.onJoints = { [weak self] sample in
      self?.overlay.sample = sample
      self?.overlay.setNeedsDisplay()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    previewHost.frame = bounds
    overlay.frame = bounds
    overlay.preview = previewHost.previewLayer
    overlay.confidenceFloor = confidenceFloor
    attachPreview()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    attachPreview()
  }

  /// Keep the preview layer tied to the shared session after layout, window, or banner changes.
  private func attachPreview() {
    let preview = previewHost.previewLayer
    let session = PoseSessionHub.shared.session
    if preview.session !== session {
      preview.session = session
    }
    configure(connection: preview.connection)
  }

  private func configure(connection: AVCaptureConnection?) {
    guard let connection else { return }
    if connection.isVideoRotationAngleSupported(90) {
      connection.videoRotationAngle = 90
    }
    if connection.isVideoMirroringSupported {
      connection.automaticallyAdjustsVideoMirroring = false
      connection.isVideoMirrored = true
    }
  }
}

/// Preview must be the view's backing layer. A sublayer can go black after a layout pass
/// while Vision keeps receiving frames from the same capture session.
private final class PreviewHost: UIView {
  override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
  var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
}

private final class PoseOverlayLayer: CALayer {
  var sample: PoseSampleNative?
  weak var preview: AVCaptureVideoPreviewLayer?
  var confidenceFloor: CGFloat = 0.3

  override init() {
    super.init()
    contentsScale = UIScreen.main.scale
    needsDisplayOnBoundsChange = true
  }

  override init(layer: Any) {
    super.init(layer: layer)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func draw(in ctx: CGContext) {
    guard let sample else { return }
    let accent = UIColor(red: 48 / 255, green: 209 / 255, blue: 88 / 255, alpha: 1).cgColor
    let faint = UIColor(red: 48 / 255, green: 209 / 255, blue: 88 / 255, alpha: 0.28).cgColor

    func point(_ joint: PoseJoint?) -> CGPoint? {
      guard let joint, let preview else { return nil }
      // Vision origin is bottom-left; capture device point origin is top-left.
      // The video-data output is mirrored, so Vision x is already selfie-mirrored.
      // layerPointConverted expects an unmirrored capture-device point and applies
      // the preview connection's mirroring, so undo the Vision mirror here.
      let device = CGPoint(x: 1 - joint.x, y: 1 - joint.y)
      return preview.layerPointConverted(fromCaptureDevicePoint: device)
    }

    func confident(_ joint: PoseJoint?) -> Bool {
      (joint?.confidence ?? 0) >= Double(confidenceFloor)
    }

    let bones: [(PoseJoint?, PoseJoint?)] = [
      (sample.nose, sample.leftShoulder),
      (sample.nose, sample.rightShoulder),
      (sample.leftShoulder, sample.rightShoulder),
      (sample.leftShoulder, sample.leftElbow),
      (sample.leftElbow, sample.leftWrist),
      (sample.rightShoulder, sample.rightElbow),
      (sample.rightElbow, sample.rightWrist),
    ]
    ctx.setLineWidth(3)
    ctx.setLineCap(.round)
    for (a, b) in bones {
      guard confident(a), confident(b), let pa = point(a), let pb = point(b) else { continue }
      ctx.setStrokeColor(accent)
      ctx.move(to: pa)
      ctx.addLine(to: pb)
      ctx.strokePath()
    }

    let joints: [PoseJoint?] = [
      sample.nose, sample.leftShoulder, sample.rightShoulder,
      sample.leftElbow, sample.rightElbow, sample.leftWrist, sample.rightWrist,
    ]
    for joint in joints {
      guard let p = point(joint) else { continue }
      let ok = confident(joint)
      ctx.setFillColor(ok ? accent : faint)
      ctx.fillEllipse(in: CGRect(x: p.x - 5, y: p.y - 5, width: 10, height: 10))
    }
  }
}
