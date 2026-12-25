// The app shares the website's swap engine. This lets Metro read it from the packages folder, and makes sure that every
// library comes from the app's own list, so there is never a second React or a second copy of the cryptography.
const { getDefaultConfig } = require('expo/metro-config'); const path = require('node:path');
const config = getDefaultConfig(__dirname), packages = path.resolve(__dirname, '../../packages'), here = path.join(__dirname, 'index.ts');
config.watchFolders = ['markets/src', 'wallet-check/src', 'dex', 'spending/src', 'pair/src', 'gifts/src'].map(p => path.join(packages, p));
const base = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  const next = base ?? context.resolveRequest, shared = context.originModulePath.startsWith(packages);
  // The website asks its own server which chains are open. The app needs the full address, so it brings its own version.
  if (shared && name === './switch') return next(context, path.join(__dirname, 'src/net/switch.ts'), platform);
  if (shared && name.startsWith('.')) return next(context, name.replace(/\.js$/, ''), platform);
  return next(shared ? { ...context, originModulePath: here } : context, name, platform);
};
config.resolver.assetExts.push('wasm');
module.exports = config;
