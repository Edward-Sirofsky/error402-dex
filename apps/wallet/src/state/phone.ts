// The real phone behind core/device.ts.
import * as Crypto from 'expo-crypto';
import * as Local from 'expo-local-authentication';
import * as Store from 'expo-secure-store';
import Guard from '../../modules/guard';
import { WalletError, type Device } from '../core/device';

const open: Store.SecureStoreOptions = { keychainService: 'io.error402.wallet', keychainAccessible: Store.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const owner = (why: string): Store.SecureStoreOptions => ({ keychainService: 'io.error402.wallet.owner', keychainAccessible: Store.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY, requireAuthentication: true, authenticationPrompt: why });
export const phone: Device = {
  random: length => Crypto.getRandomValues(new Uint8Array(length)),
  // The native side erases what it gets, so it gets a copy.
  stretch: async (password, salt, rounds, length) => { const out = await Guard.stretch(password.slice(), salt, rounds, length); if (out.length !== length) throw new WalletError('This phone could not process your PIN. Restart the app.'); return out; },
  secret: { get: name => Store.getItemAsync(name, open), set: (name, value) => Store.setItemAsync(name, value, open), drop: name => Store.deleteItemAsync(name, open) },
  guarded: {
    async kind() { if (!Store.canUseBiometricAuthentication()) return null; const kinds = await Local.supportedAuthenticationTypesAsync(); return kinds.includes(Local.AuthenticationType.FACIAL_RECOGNITION) && !kinds.includes(Local.AuthenticationType.FINGERPRINT) ? 'face' : 'finger'; },
    get: (name, why) => Store.getItemAsync(name, owner(why)), set: (name, value, why) => Store.setItemAsync(name, value, owner(why)), drop: name => Store.deleteItemAsync(name, owner('')),
  },
  uptime: () => Guard.uptime(),
};
export const shield = (): void => { void Guard.shield().catch(() => {}); };
