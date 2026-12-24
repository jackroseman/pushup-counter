Pod::Spec.new do |s|
  s.name           = 'PushupSensors'
  s.version        = '0.1.0'
  s.summary        = 'Front-camera Vision upper-body pose + preview overlay + Core Motion gravity for Rep Royale'
  s.description    = 'Local Expo module exposing AVCaptureSession pose tracking, a live pose overlay, and gravity.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '26.0'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'CoreMotion', 'UIKit', 'Vision'
  s.resources = ['rep.wav']

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
