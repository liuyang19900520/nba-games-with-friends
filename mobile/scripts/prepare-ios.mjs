#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const iosDir = path.join(root, 'ios');
const appDir = path.join(iosDir, 'App', 'App');
const pbxprojPath = path.join(iosDir, 'App', 'App.xcodeproj', 'project.pbxproj');
const infoPlistPath = path.join(appDir, 'Info.plist');
const entitlementsPath = path.join(appDir, 'App.entitlements');

const teamId = process.env.APPLE_TEAM_ID || '3T7MJA53W9';
const marketingVersion = process.env.IOS_MARKETING_VERSION || '2.0.0';
const buildNumber = process.env.IOS_BUILD_NUMBER || '1';

function run(cmd) {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit' });
}

if (!fs.existsSync(iosDir)) {
  run('npx cap add ios');
}

// Generate all iOS AppIcon and Splash sizes from mobile/assets/icon.png & splash.png
run('npx capacitor-assets generate --ios --assetPath assets --iconBackgroundColor "#1D314A" --splashBackgroundColor "#1D314A"');

// Sync web assets & Capacitor plugins (including SignInWithApple)
run('npx cap sync ios');

// 1. Write App.entitlements for Sign in with Apple
const entitlementsXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>com.apple.developer.applesignin</key>
\t<array>
\t\t<string>Default</string>
\t</array>
</dict>
</plist>
`;
fs.writeFileSync(entitlementsPath, entitlementsXml, 'utf8');
console.log('Wrote App.entitlements with Sign in with Apple capability.');

// 2. Patch Info.plist: ITSAppUsesNonExemptEncryption = false, CFBundleDisplayName = MVB&Kings
let infoPlist = fs.readFileSync(infoPlistPath, 'utf8');
if (!infoPlist.includes('ITSAppUsesNonExemptEncryption')) {
  infoPlist = infoPlist.replace(
    '</dict>\n</plist>',
    '\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n</dict>\n</plist>',
  );
}
infoPlist = infoPlist.replace(
  /<key>CFBundleDisplayName<\/key>\s*<string>[^<]*<\/string>/,
  '<key>CFBundleDisplayName</key>\n\t<string>MVB&amp;Kings</string>',
);
fs.writeFileSync(infoPlistPath, infoPlist, 'utf8');
console.log('Patched Info.plist (ITSAppUsesNonExemptEncryption=false, CFBundleDisplayName=MVB&Kings).');

// 3. Patch project.pbxproj: DEVELOPMENT_TEAM, CODE_SIGN_STYLE, CODE_SIGN_ENTITLEMENTS, versions
let pbx = fs.readFileSync(pbxprojPath, 'utf8');

function setBuildSetting(content, key, value) {
  const regex = new RegExp(`(${key}\\s*=\\s*)([^;]+)(;)`, 'g');
  if (regex.test(content)) {
    return content.replace(regex, `$1${value}$3`);
  }
  // Insert inside buildSettings blocks of App target (where PRODUCT_BUNDLE_IDENTIFIER appears)
  return content.replace(
    /(PRODUCT_BUNDLE_IDENTIFIER\s*=\s*[^;]+;)/g,
    `$1\n\t\t\t\t${key} = ${value};`,
  );
}

pbx = setBuildSetting(pbx, 'DEVELOPMENT_TEAM', teamId);
pbx = setBuildSetting(pbx, 'CODE_SIGN_STYLE', 'Automatic');
pbx = setBuildSetting(pbx, 'CODE_SIGN_ENTITLEMENTS', 'App/App.entitlements');
pbx = setBuildSetting(pbx, 'MARKETING_VERSION', marketingVersion);
pbx = setBuildSetting(pbx, 'CURRENT_PROJECT_VERSION', buildNumber);

fs.writeFileSync(pbxprojPath, pbx, 'utf8');
console.log(`Patched project.pbxproj (team=${teamId}, version=${marketingVersion}, build=${buildNumber}).`);
