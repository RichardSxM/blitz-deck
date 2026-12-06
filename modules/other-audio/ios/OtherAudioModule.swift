import AVFoundation
import ExpoModulesCore

// Spec 0012, AC-10: is another app playing audio right now? iOS sets this hint while another
// app's primary audio plays, which is exactly when our music loop should stay silent.
public class OtherAudioModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OtherAudio")

    Function("isOtherAudioPlaying") { () -> Bool in
      AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint
    }
  }
}
