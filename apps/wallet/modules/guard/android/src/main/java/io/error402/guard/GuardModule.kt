package io.error402.guard

import android.os.Build
import android.os.SystemClock
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

class StretchFailed(why: String) : CodedException(why)

class GuardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Guard402")

    // Runs away from the screen's own thread, so nothing freezes while a PIN is checked.
    AsyncFunction("stretch") { password: ByteArray, salt: ByteArray, rounds: Int, length: Int ->
      if (rounds < 1 || length !in 16..64 || salt.isEmpty() || password.isEmpty()) throw StretchFailed("Wrong input.")
      // PINs and recovery words are plain ASCII. Anything else would be turned into other bytes than on an iPhone.
      if (password.any { it < 0 }) throw StretchFailed("Only plain characters.")
      val letters = CharArray(password.size) { password[it].toInt().toChar() }
      val spec = PBEKeySpec(letters, salt, rounds, length * 8)
      try {
        val out = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA512").generateSecret(spec).encoded
        if (out.size != length) throw StretchFailed("Wrong length.")
        out
      } finally {
        spec.clearPassword(); letters.fill('0'); password.fill(0)
      }
    }

    Function("uptime") { SystemClock.elapsedRealtime().toDouble() }

    AsyncFunction("shield") {
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) activity.window.setHideOverlayWindows(true)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) activity.setRecentsScreenshotEnabled(false)
      true
    }.runOnQueue(Queues.MAIN)
  }
}
