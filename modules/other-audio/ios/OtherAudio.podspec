Pod::Spec.new do |s|
  s.name           = 'OtherAudio'
  s.version        = '1.0.0'
  s.summary        = 'Tells Blitz Deck whether another app is playing audio (spec 0012, AC-10).'
  s.description    = 'Reads AVAudioSession secondaryAudioShouldBeSilencedHint.'
  s.author         = 'Blitz Deck'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
