// Locks the Android app down further than the defaults, and signs releases with the owner's own key when it is there.
const { AndroidConfig, withAndroidManifest, withAppBuildGradle, withDangerousMod, withMainActivity, withStringsXml } = require('expo/config-plugins');
const { mkdirSync, writeFileSync } = require('node:fs'); const { join } = require('node:path');
const NOTHING = ['root', 'file', 'database', 'sharedpref', 'external'].map(d => `<exclude domain="${d}" path="." />`).join('');
/** The overview of recent apps keeps a picture of every app. Of this one it gets none, so nobody sees the balance there. Older phones have no switch for that and leave the picture empty instead. */
const NO_PICTURE = `
  private var unseen = false
  override fun onPause() {
    if (Build.VERSION.SDK_INT < 33 && (window.attributes.flags and android.view.WindowManager.LayoutParams.FLAG_SECURE) == 0) { unseen = true; window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE) }
    super.onPause()
  }
  override fun onResume() {
    if (unseen) { unseen = false; window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE) }
    super.onResume()
  }
`;
module.exports = config => {
  config = withDangerousMod(config, ['android', async c => {
    const dir = join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml'); mkdirSync(dir, { recursive: true });
    // Nothing of a wallet goes into a cloud backup, or to another phone when somebody switches phones.
    writeFileSync(join(dir, 'no_backup.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules><cloud-backup>${NOTHING}</cloud-backup><device-transfer>${NOTHING}</device-transfer></data-extraction-rules>\n`);
    // Only encrypted connections, and only certificates the phone itself trusts, never ones somebody installed on it.
    writeFileSync(join(dir, 'network.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="system" /></trust-anchors></base-config><debug-overrides><trust-anchors><certificates src="system" /></trust-anchors></debug-overrides></network-security-config>\n');
    return c;
  }]);
  config = withAndroidManifest(config, c => { const app = c.modResults.manifest.application[0].$; Object.assign(app, { 'android:allowBackup': 'false', 'android:fullBackupContent': 'false', 'android:dataExtractionRules': '@xml/no_backup', 'android:networkSecurityConfig': '@xml/network', 'android:hasFragileUserData': 'false' });
    // The part that reads QR codes comes from Google and would report how it is used. Without this address book it has nobody to send that to.
    const { manifest } = c.modResults, reports = 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery', all = manifest.application[0]; manifest.$['xmlns:tools'] ??= 'http://schemas.android.com/tools';
    all.service = [...(all.service ?? []).filter(s => s.$['android:name'] !== reports), { $: { 'android:name': reports, 'tools:node': 'remove' } }]; return c; });
  config = withMainActivity(config, c => {
    let s = c.modResults.contents; if (s.includes('setRecentsScreenshotEnabled')) return c;
    const start = /super\.onCreate\((null|savedInstanceState)\)\n/, open = /class MainActivity : ReactActivity\(\) \{\n/; if (c.modResults.language !== 'kt' || !start.test(s) || !open.test(s)) throw new Error('The start of the Android app looks different than expected.');
    c.modResults.contents = s.replace(start, m => `${m}    if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)\n`).replace(open, m => m + NO_PICTURE); return c;
  });
  config = withStringsXml(config, c => { c.modResults = AndroidConfig.Strings.setStringItem([{ $: { name: 'app_name', translatable: 'false' }, _: '402' }], c.modResults); return c; });
  return withAppBuildGradle(config, c => {
    let s = c.modResults.contents; if (!s.includes('ERROR402_STORE')) {
      s = s.replace(/signingConfigs \{/, `signingConfigs {\n        release {\n            // The key and its password stay on the owner's computer, never in this project.\n            if (System.getenv('ERROR402_STORE')) { storeFile file(System.getenv('ERROR402_STORE')); storePassword System.getenv('ERROR402_STORE_PASSWORD'); keyAlias 'error402'; keyPassword System.getenv('ERROR402_STORE_PASSWORD') }\n        }`);
      const at = s.indexOf('buildTypes'), release = s.indexOf('release {', at); if (at < 0 || release < 0) throw new Error('The Android build file looks different than expected.');
      const before = s.slice(0, release), after = s.slice(release).replace('signingConfig signingConfigs.debug', "signingConfig System.getenv('ERROR402_STORE') ? signingConfigs.release : signingConfigs.debug"); if (after === s.slice(release)) throw new Error('The release signing could not be set.'); s = before + after;
    }
    c.modResults.contents = s; return c;
  });
};
