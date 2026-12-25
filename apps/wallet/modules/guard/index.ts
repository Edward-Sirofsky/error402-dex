// The few things only the phone itself can do. The native side is a page of code in android/ and ios/.
import { requireNativeModule } from 'expo';
type Guard = {
  /** PBKDF2-HMAC-SHA512 from the phone's own library. */
  stretch: (password: Uint8Array, salt: Uint8Array, rounds: number, length: number) => Promise<Uint8Array>;
  /** Milliseconds since the phone started, also counted while it sleeps. */
  uptime: () => number;
  /** Android: no other app may draw over this one, and its picture is left out of the list of recent apps. */
  shield: () => Promise<boolean>;
};
export default requireNativeModule<Guard>('Guard402');
