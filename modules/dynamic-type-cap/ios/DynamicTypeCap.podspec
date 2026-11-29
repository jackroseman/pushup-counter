Pod::Spec.new do |s|
  s.name           = 'DynamicTypeCap'
  s.version        = '1.0.0'
  s.summary        = 'Caps iOS Dynamic Type at Large for UIKit and SwiftUI controls'
  s.description    = 'Sets maximumContentSizeCategory to Large on each window and its root view controller, so native controls never grow past the designed size. Smaller sizes still shrink.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
