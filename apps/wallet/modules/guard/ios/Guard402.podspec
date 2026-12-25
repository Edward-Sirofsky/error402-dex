Pod::Spec.new do |s|
  s.name = 'Guard402'
  s.version = '1.0.0'
  s.summary = 'PIN stretching and uptime for the 402 wallet'
  s.author = 'error402'
  s.homepage = 'https://error402.io'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,swift}'
end
