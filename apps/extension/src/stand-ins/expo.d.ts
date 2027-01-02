// Only for the type check, see react-native.d.ts.
export type SecureStoreOptions = { keychainService?: string; keychainAccessible?: number; requireAuthentication?: boolean; authenticationPrompt?: string };
export declare const WHEN_UNLOCKED_THIS_DEVICE_ONLY: number, WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: number;
export declare const getRandomValues: <T>(list: T) => T;
export declare const AuthenticationType: { FINGERPRINT: number; FACIAL_RECOGNITION: number; IRIS: number }, SecurityLevel: Record<string, number>;
export declare const isEnrolledAsync: () => Promise<boolean>, hasHardwareAsync: () => Promise<boolean>, supportedAuthenticationTypesAsync: () => Promise<number[]>, getEnrolledLevelAsync: () => Promise<number>, authenticateAsync: (options?: unknown) => Promise<{ success: boolean }>;
export declare const getItemAsync: (key: string, options?: SecureStoreOptions) => Promise<string | null>, setItemAsync: (key: string, value: string, options?: SecureStoreOptions) => Promise<void>, deleteItemAsync: (key: string, options?: SecureStoreOptions) => Promise<void>, canUseBiometricAuthentication: () => boolean;
