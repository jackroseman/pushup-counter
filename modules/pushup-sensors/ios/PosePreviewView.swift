import AVFoundation
import ExpoModulesCore
import UIKit

/// Live front-camera preview with a pose skeleton overlay. Display only: counting uses the
/// joint samples, and no image leaves the phone.
final class PosePreviewView: ExpoView {
  private let previewHost = PreviewHost()
  private let overlay = PoseOverlayLayer()
  private let confidenceFloor: CGFloat = 0.3
  private var attachRetryScheduled = false
  private var sessionObserver: NSObjectProtocol?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = UIColor(red: 10 / 255, green: 10 / 255, blue: 12 / 255, alpha: 1)
    clipsToBounds = true
    previewHost.isUserInteractionEnabled = false
    previewHost.previewLayer.videoGravity = .resizeAspectFill
    addSubview(previewHost)
    overlay.zPosition = 1
    layer.addSublayer(overlay)
    sessionObserver = NotificationCenter.default.addObserver(
      forName: .poseSessionDidStart,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      self?.attachPreview()
    }
    attachPreview()
    PoseSessionHub.shared.onJoints = { [weak self] sample in
      self?.overlay.sample = sample
      self?.overlay.bufferSize = PoseSessionHub.shared.videoSize
      self?.overlay.setNeedsDisplay()
    }
  }

  deinit {
    if let sessionObserver {
      NotificationCenter.default.removeObserver(sessionObserver)
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    previewHost.frame = bounds
    overlay.frame = bounds
    overlay.preview = previewHost.previewLayer
    overlay.confidenceFloor = confidenceFloor
    overlay.bufferSize = PoseSessionHub.shared.videoSize
    attachPreview()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    attachPreview()
  }

  /// Keep the preview layer tied to the shared session after layout, window, session start, or banner changes.
  private func attachPreview() {
    let preview = previewHost.previewLayer
    let session = PoseSessionHub.shared.session
    if preview.session !== session {
      preview.session = session
    }
    guard let connection = preview.connection else {
      // The connection is nil until the session has an input and the layer is attached.
      // startRunning can also recreate it, so retry on the next main-queue turn.
      if !attachRetryScheduled {
        attachRetryScheduled = true
        DispatchQueue.main.async { [weak self] in
          self?.attachRetryScheduled = false
          self?.attachPreview()
        }
      }
      return
    }
    lockPortraitCaptureConnection(connection)
  }
}

/// Preview must be the view's backing layer. A sublayer can go black after a layout pass
/// while Vision keeps receiving frames from the same capture session.
private final class PreviewHost: UIView {
  override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
  var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
}

/// Map a Vision point from the upright portrait buffer onto the preview.
/// Vision origin is bottom-left. The preview uses `resizeAspectFill`, so the
/// portrait buffer is scaled to cover the card and the overflow is cropped equally.
func previewPointFromVision(
  x: Double,
  y: Double,
  buffer: CGSize,
  bounds: CGRect
) -> CGPoint? {
  guard buffer.width > 1, buffer.height > 1, bounds.width > 1, bounds.height > 1 else { return nil }
  let scale = max(bounds.width / buffer.width, bounds.height / buffer.height)
  let drawnW = buffer.width * scale
  let drawnH = buffer.height * scale
  let offsetX = (bounds.width - drawnW) / 2
  let offsetY = (bounds.height - drawnH) / 2
  // Output and preview are both portrait-rotated and mirrored, so Vision x already
  // matches the selfie preview. Flip only Vision's bottom-left y into UIKit's top-left.
  return CGPoint(
    x: offsetX + CGFloat(x) * drawnW,
    y: offsetY + CGFloat(1 - y) * drawnH
  )
}

private final class PoseOverlayLayer: CALayer {
  var sample: PoseSampleNative?
  weak var preview: AVCaptureVideoPreviewLayer?
  var bufferSize: CGSize = .zero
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
      return previewPointFromVision(x: joint.x, y: joint.y, buffer: bufferSize, bounds: preview.bounds)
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
