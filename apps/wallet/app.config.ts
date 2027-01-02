import type { ExpoConfig } from 'expo/config';
// Everything that decides what the app is called, what it may do on a phone, and how it is locked down.
const config: ExpoConfig = {
  // Xcode cannot take a name of digits only, so this is the name inside the projects. Phones show 402: `infoPlist` and plugins/harden.js set it.
  name: 'Wallet402', slug: 'error402-wallet', version: '1.0.4', orientation: 'portrait', scheme: 'error402wallet', userInterfaceStyle: 'automatic', icon: './assets/icon.png', backgroundColor: '#070709', platforms: ['ios', 'android', 'web'],
  // Apple ties an ID to the first account that uses it. Tests with a free Apple ID bring their own, so the real one stays free.
  ios: { bundleIdentifier: process.env.ERROR402_IOS_ID ?? 'io.error402.wallet', buildNumber: '1', supportsTablet: false, config: { usesNonExemptEncryption: false },
    infoPlist: { CFBundleDisplayName: '402', NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: false }, NSFaceIDUsageDescription: 'Face ID opens your wallet and confirms payments.', NSCameraUsageDescription: 'The camera reads QR codes to pay, open a gift or connect to our website.' },
    privacyManifests: { NSPrivacyTracking: false, NSPrivacyTrackingDomains: [], NSPrivacyCollectedDataTypes: [], NSPrivacyAccessedAPITypes: [{ NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] }, { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] }, { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] }] } },
  android: { package: 'io.error402.wallet', versionCode: 5, allowBackup: false,
    // A gift link opens the app. The website confirms that with /.well-known/assetlinks.json (packages/pair/src/app-link.ts).
    intentFilters: [{ action: 'VIEW', autoVerify: true, data: [{ scheme: 'https', host: 'beta.error402.io', pathPrefix: '/gift/' }], category: ['BROWSABLE', 'DEFAULT'] }],
    adaptiveIcon: { foregroundImage: './assets/icon-front.png', monochromeImage: './assets/icon-mono.png', backgroundColor: '#071222' },
    permissions: ['android.permission.INTERNET', 'android.permission.CAMERA', 'android.permission.VIBRATE', 'android.permission.USE_BIOMETRIC', 'android.permission.HIDE_OVERLAY_WINDOWS'],
    // Libraries ask for more than this app needs. A wallet should not be able to record sound or read files.
    blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED', 'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.ACCESS_WIFI_STATE', 'android.permission.WAKE_LOCK', 'android.permission.RECEIVE_BOOT_COMPLETED', 'com.google.android.gms.permission.AD_ID'] },
  plugins: [
    // `useLegacyPackaging` packs the native code tightly, which nearly halves the download from our website.
    ['expo-build-properties', { android: { minSdkVersion: 26, enableMinifyInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: true, useLegacyPackaging: true, usesCleartextTraffic: false }, ios: { deploymentTarget: '16.4' } }],
    ['expo-font', { fonts: ['./assets/fonts/Anybody-Wide.ttf', './assets/fonts/Anybody-ExtraWide.ttf', 'node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf', 'node_modules/@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf', 'node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf', 'node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'] }],
    ['expo-splash-screen', { image: './assets/splash.png', imageWidth: 132, backgroundColor: '#070709' }],
    ['expo-secure-store', { configureAndroidBackup: false, faceIDPermission: 'Face ID opens your wallet and confirms payments.' }], ['expo-local-authentication', { faceIDPermission: 'Face ID opens your wallet and confirms payments.' }],
    ['expo-camera', { cameraPermission: 'The camera reads QR codes to pay, open a gift or connect to our website.', microphonePermission: false, recordAudioAndroid: false, barcodeScannerEnabled: true }], 'expo-sqlite', './plugins/harden.js',
  ],
};
export default config;
