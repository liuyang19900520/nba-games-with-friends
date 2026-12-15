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
const launchStoryboardPath = path.join(appDir, 'Base.lproj', 'LaunchScreen.storyboard');
const appDelegatePath = path.join(appDir, 'AppDelegate.swift');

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

// 0. Bump Podfile deployment target to iOS 15.0 (satisfies ITMS-90068 / April 2027 requirement) BEFORE cap sync / pod install
const podfilePath = path.join(iosDir, 'App', 'Podfile');
if (fs.existsSync(podfilePath)) {
  let podfile = fs.readFileSync(podfilePath, 'utf8');
  podfile = podfile.replace(/platform :ios,\s*'[^']+'/, "platform :ios, '15.0'");
  if (!podfile.includes("IPHONEOS_DEPLOYMENT_TARGET'] = '15.0'")) {
    podfile = podfile.replace(
      'assertDeploymentTarget(installer)',
      `assertDeploymentTarget(installer)\n  installer.pods_project.targets.each do |target|\n    target.build_configurations.each do |config|\n      config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.0'\n    end\n  end`,
    );
  }
  fs.writeFileSync(podfilePath, podfile, 'utf8');
  console.log('Patched Podfile to iOS 15.0 deployment target.');
}

// 0b. Harden @capacitor-community/apple-sign-in Plugin.swift (main-thread presentation + presentationContextProvider + safe unwrapping)
const applePluginPath = path.join(root, 'node_modules', '@capacitor-community', 'apple-sign-in', 'ios', 'Plugin', 'Plugin.swift');
if (fs.existsSync(applePluginPath)) {
  const hardenedSwift = `import Foundation
import UIKit
import Capacitor
import AuthenticationServices

@objc(SignInWithApple)
public class SignInWithApple: CAPPlugin {
    private var currentCallId: String?

    @objc func authorize(_ call: CAPPluginCall) {
        let appleIDProvider = ASAuthorizationAppleIDProvider()
        let request = appleIDProvider.createRequest()
        request.requestedScopes = getRequestedScopes(from: call)
        request.state = call.getString("state")
        request.nonce = call.getString("nonce")

        self.currentCallId = call.callbackId
        self.bridge?.saveCall(call)

        DispatchQueue.main.async {
            let authorizationController = ASAuthorizationController(authorizationRequests: [request])
            authorizationController.delegate = self
            authorizationController.presentationContextProvider = self
            authorizationController.performRequests()
        }
    }

    func getRequestedScopes(from call: CAPPluginCall) -> [ASAuthorization.Scope]? {
        var requestedScopes: [ASAuthorization.Scope] = []
        if let scopesStr = call.getString("scopes") {
            if scopesStr.contains("name") {
                requestedScopes.append(.fullName)
            }
            if scopesStr.contains("email") {
                requestedScopes.append(.email)
            }
        }
        return requestedScopes.isEmpty ? nil : requestedScopes
    }
}

extension SignInWithApple: ASAuthorizationControllerPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        if let window = self.bridge?.viewController?.view.window {
            return window
        }
        if let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
           let window = scene.windows.first(where: { $0.isKeyWindow }) ?? scene.windows.first {
            return window
        }
        return ASPresentationAnchor()
    }
}

extension SignInWithApple: ASAuthorizationControllerDelegate {
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let id = self.currentCallId, let call = self.bridge?.savedCall(withID: id) else { return }
        self.currentCallId = nil
        defer { self.bridge?.releaseCall(call) }

        guard let appleIDCredential = authorization.credential as? ASAuthorizationAppleIDCredential else {
            call.reject("Invalid Apple ID credential")
            return
        }
        guard let tokenData = appleIDCredential.identityToken,
              let identityToken = String(data: tokenData, encoding: .utf8) else {
            call.reject("Missing Apple identityToken")
            return
        }

        var resp: [String: Any] = [
            "user": appleIDCredential.user,
            "identityToken": identityToken
        ]
        if let email = appleIDCredential.email { resp["email"] = email }
        if let givenName = appleIDCredential.fullName?.givenName { resp["givenName"] = givenName }
        if let familyName = appleIDCredential.fullName?.familyName { resp["familyName"] = familyName }
        if let codeData = appleIDCredential.authorizationCode,
           let authorizationCode = String(data: codeData, encoding: .utf8) {
            resp["authorizationCode"] = authorizationCode
        }
        call.resolve(["response": resp])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let id = self.currentCallId, let call = self.bridge?.savedCall(withID: id) else { return }
        self.currentCallId = nil
        defer { self.bridge?.releaseCall(call) }

        let nsErr = error as NSError
        call.reject("\\(error.localizedDescription) (code \\(nsErr.code))", "\\(nsErr.code)", error)
    }
}
`;
  fs.writeFileSync(applePluginPath, hardenedSwift, 'utf8');
  console.log('Patched SignInWithApple Plugin.swift (UIKit + main thread + presentationContextProvider).');
}

// Generate all iOS AppIcon and Splash sizes from mobile/assets/icon.png & splash.png
run('npx capacitor-assets generate --ios --assetPath assets --iconBackgroundColor "#152137" --splashBackgroundColor "#152137"');

// Sync web assets & Capacitor plugins (including SignInWithApple, StatusBar, SplashScreen)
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

// 2. Patch Info.plist:
//    - ITSAppUsesNonExemptEncryption = false
//    - CFBundleDisplayName = MVB&Kings
//    - UIUserInterfaceStyle = Dark (eliminates Light Mode white window/safe-area bars on iPhone)
//    - UIStatusBarStyle = UIStatusBarStyleLightContent (crisp white status bar text on dark canvas)
//    - Lock iPhone to Portrait so notch/Dynamic Island never creates side bars on accidental rotation
let infoPlist = fs.readFileSync(infoPlistPath, 'utf8');
const extraPlistEntries = [];
if (!infoPlist.includes('ITSAppUsesNonExemptEncryption')) {
  extraPlistEntries.push('\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>');
}
if (!infoPlist.includes('UIUserInterfaceStyle')) {
  extraPlistEntries.push('\t<key>UIUserInterfaceStyle</key>\n\t<string>Dark</string>');
}
if (!infoPlist.includes('UIStatusBarStyle')) {
  extraPlistEntries.push('\t<key>UIStatusBarStyle</key>\n\t<string>UIStatusBarStyleLightContent</string>');
}
if (extraPlistEntries.length > 0) {
  infoPlist = infoPlist.replace('</dict>\n</plist>', `${extraPlistEntries.join('\n')}\n</dict>\n</plist>`);
}
infoPlist = infoPlist.replace(
  /<key>CFBundleDisplayName<\/key>\s*<string>[^<]*<\/string>/,
  '<key>CFBundleDisplayName</key>\n\t<string>MVB&amp;Kings</string>',
);
infoPlist = infoPlist.replace(
  /<key>UISupportedInterfaceOrientations<\/key>\s*<array>[\s\S]*?<\/array>/,
  '<key>UISupportedInterfaceOrientations</key>\n\t<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t</array>',
);
fs.writeFileSync(infoPlistPath, infoPlist, 'utf8');
console.log('Patched Info.plist (Dark UIUserInterfaceStyle, LightContent status bar, Portrait iPhone, DisplayName).');

// 3. Patch LaunchScreen.storyboard: replace white systemBackgroundColor with #152137 matching splash.png
if (fs.existsSync(launchStoryboardPath)) {
  let sb = fs.readFileSync(launchStoryboardPath, 'utf8');
  sb = sb.replace(
    /<color key="backgroundColor" systemColor="systemBackgroundColor"\/>/g,
    '<color key="backgroundColor" red="0.0823529412" green="0.1294117647" blue="0.2156862745" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>',
  );
  sb = sb.replace(
    /<color white="1" alpha="1" colorSpace="custom" customColorSpace="genericGamma22GrayColorSpace"\/>/g,
    '<color red="0.0823529412" green="0.1294117647" blue="0.2156862745" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>',
  );
  fs.writeFileSync(launchStoryboardPath, sb, 'utf8');
  console.log('Patched LaunchScreen.storyboard background color to #152137.');
}

// 4. Patch AppDelegate.swift: paint UIWindow & rootViewController background #090D16 to guarantee zero white borders
if (fs.existsSync(appDelegatePath)) {
  let ad = fs.readFileSync(appDelegatePath, 'utf8');
  if (!ad.includes('0.0352941176')) {
    ad = ad.replace(
      'return true',
      `let darkBg = UIColor(red: 0.0352941176, green: 0.0509803922, blue: 0.0862745098, alpha: 1.0)
        window?.backgroundColor = darkBg
        window?.rootViewController?.view.backgroundColor = darkBg
        return true`,
    );
    fs.writeFileSync(appDelegatePath, ad, 'utf8');
    console.log('Patched AppDelegate.swift with #090D16 window & root view background.');
  }
}

// 5. Patch project.pbxproj: DEVELOPMENT_TEAM, CODE_SIGN_STYLE, CODE_SIGN_ENTITLEMENTS, versions
let pbx = fs.readFileSync(pbxprojPath, 'utf8');

function setBuildSetting(content, key, value) {
  const regex = new RegExp(`(${key}\\s*=\\s*)([^;]+)(;)`, 'g');
  if (regex.test(content)) {
    return content.replace(regex, `$1${value}$3`);
  }
  return content.replace(
    /(PRODUCT_BUNDLE_IDENTIFIER\s*=\s*[^;]+;)/g,
    `$1\n\t\t\t\t${key} = ${value};`,
  );
}

pbx = setBuildSetting(pbx, 'DEVELOPMENT_TEAM', teamId);
pbx = setBuildSetting(pbx, 'CODE_SIGN_STYLE', 'Automatic');
pbx = setBuildSetting(pbx, 'CODE_SIGN_ENTITLEMENTS', 'App/App.entitlements');
pbx = setBuildSetting(pbx, 'IPHONEOS_DEPLOYMENT_TARGET', '15.0');
pbx = setBuildSetting(pbx, 'MARKETING_VERSION', marketingVersion);
pbx = setBuildSetting(pbx, 'CURRENT_PROJECT_VERSION', buildNumber);

fs.writeFileSync(pbxprojPath, pbx, 'utf8');
console.log(`Patched project.pbxproj (team=${teamId}, ios=15.0, version=${marketingVersion}, build=${buildNumber}).`);
