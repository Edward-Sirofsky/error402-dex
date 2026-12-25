import CommonCrypto
import ExpoModulesCore

final class StretchFailed: Exception {
  override var reason: String { "The PIN could not be processed." }
}

public class GuardModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Guard402")

    AsyncFunction("stretch") { (password: Data, salt: Data, rounds: Int, length: Int) -> Data in
      guard rounds > 0, rounds <= Int(UInt32.max), (16...64).contains(length), !password.isEmpty, !salt.isEmpty else { throw StretchFailed() }
      var secret = [UInt8](password)
      defer { secret.withUnsafeMutableBytes { bytes in _ = memset_s(bytes.baseAddress!, bytes.count, 0, bytes.count) } }
      var out = [UInt8](repeating: 0, count: length)
      let state = secret.withUnsafeBytes { p in
        salt.withUnsafeBytes { s in
          CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), p.bindMemory(to: CChar.self).baseAddress, p.count, s.bindMemory(to: UInt8.self).baseAddress, s.count,
                               CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA512), UInt32(rounds), &out, length)
        }
      }
      guard state == Int32(kCCSuccess) else { throw StretchFailed() }
      return Data(out)
    }

    // This clock also runs while the phone sleeps, and nobody can set it.
    Function("uptime") { () -> Double in Double(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1_000_000 }

    // iPhones do not let one app draw over another. The app switcher is covered by the app itself.
    AsyncFunction("shield") { () -> Bool in true }
  }
}
