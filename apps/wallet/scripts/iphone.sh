#!/bin/zsh
# Builds 402 on this Mac and puts it on the iPhone that is plugged in.   ./scripts/iphone.sh
# Needs Xcode, opened once, with an Apple ID added under Settings > Accounts. Everything stays in the app's folder.
set -e
export PATH=/opt/homebrew/bin:$PATH DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer NODE_ENV=production CI=1 EXPO_NO_TELEMETRY=1 LANG=en_US.UTF-8
# A free Apple ID would claim the real app ID for good, so tests use their own.
export ERROR402_IOS_ID=${ERROR402_IOS_ID:-io.error402.wallet.tryout}
cd "$(dirname "$0")/.."
[ -d "$DEVELOPER_DIR" ] || { echo "Xcode is not installed yet."; exit 1; }
[ -d node_modules ] || npm ci --no-fund --no-audit
rm -rf ios && npx expo prebuild --platform ios --no-install
(cd ios && pod install)
TEAM=${TEAM:-$(security find-certificate -c "Apple Development" -p 2>/dev/null | openssl x509 -noout -subject 2>/dev/null | sed -nE 's/.*OU ?= ?([A-Z0-9]{10}).*/\1/p')}
[ -n "$TEAM" ] || { echo "Add your Apple ID in Xcode first: Settings > Accounts, then Manage Certificates > + > Apple Development."; exit 1; }
PHONE=$(xcrun devicectl list devices 2>/dev/null | grep -iE "iphone" | grep -oE "[0-9A-F]{8}-[0-9A-F-]{27}" | head -1)
[ -n "$PHONE" ] || { echo "Plug in the iPhone, unlock it and tap Trust."; exit 1; }
xcodebuild -workspace ios/Wallet402.xcworkspace -scheme Wallet402 -configuration Release -destination generic/platform=iOS -derivedDataPath ios/build -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic build | tail -5
xcrun devicectl device install app --device "$PHONE" ios/build/Build/Products/Release-iphoneos/Wallet402.app
