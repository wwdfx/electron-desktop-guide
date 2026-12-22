# Mobile: iOS (iPhone/iPad) and Android

## Short answer: Electron does not run on iOS or Android

Electron bundles a desktop Chromium build, Node.js and V8 as native binaries
that target macOS, Windows and Linux. There is no Electron runtime for iOS or
Android, and Apple's App Store rules forbid shipping your own browser engine
and JIT-compiled runtime the way Electron does on desktop.

If the goal is "the same UI on a phone", the usual choices are:

| Approach | Reuses from this repo | Best when |
|---|---|---|
| **Capacitor** (recommended here) | Renderer HTML/CSS/JS almost unchanged; bridge functions reimplemented with plugins | You have a web UI and want native shells with minimal rewrite. |
| **React Native / Expo** | Design and data flow only; UI is rewritten with native components | You want truly native look/feel and device APIs. |
| **Flutter** | Design only | You want one native-rendered codebase for iOS + Android. |
| **Native (SwiftUI + Kotlin)** | Nothing directly | You need maximum platform integration/performance. |
| **PWA** | Renderer as-is, installed from the browser | You can live without store distribution and deep native APIs. |

This repo includes a **Capacitor scaffold** in [`../mobile/`](../mobile/README.md)
that copies `src/renderer` into native iOS and Android projects.

## What carries over, what does not

### Carries over

- The renderer UI (`src/renderer/index.html`, `styles.css`, `renderer.js`):
  HTML, CSS and browser JS run in WKWebView / Android WebView.
- The **shape** of the bridge (`window.electronGuide.*`): keep the same
  method names and swap the implementation. `src/renderer/web-bridge.js`
  already provides a browser fallback so the page runs without Electron.
- Theme handling, layout, state and most of the page logic.
- The IPC contract: it becomes an interface between the page and either a
  backend API or Capacitor plugins.

### Does not carry over

- **The main process.** Node.js does not exist in the mobile WebView. Anything
  `src/main/main.js` did — filesystem, database pool, menus, dialogs, child
  processes — has to move:
  - network/database access → a backend HTTP API (never connect a mobile app
    directly to a MySQL server),
  - files → Capacitor Filesystem / Share plugins,
  - native dialogs/notifications → Capacitor plugins,
  - secrets → secure storage plugin (Keychain / Keystore).
- **Menus, Dock/taskbar, hidden title bar, `safeStorage`, `app.dock`** — all
  desktop-only Electron APIs.
- **`node_modules` / npm packages** that assume Node built-ins (`fs`, `net`,
  `child_process`, `mysql2`, …). Choose browser-compatible packages or call
  your backend.

## Using the Capacitor scaffold

```bash
cd mobile
npm install

# iOS (needs macOS + Xcode + CocoaPods)
npm run add:ios
npm run open:ios

# Android (needs Android Studio + JDK 17+)
npm run add:android
npm run open:android
```

`mobile/scripts/copy-web.mjs` copies `src/renderer` into `mobile/www`;
`capacitor.config.json` points `webDir` there. After changing renderer files
run `npm run sync` (or the `open:*` scripts, which sync first).

### Replacing the fallback bridge with real plugins

The web fallback in `src/renderer/web-bridge.js` is a demo: it uses
`localStorage` for the "keychain" card and browser `Notification`. In a real
app, either:

1. Install Capacitor plugins (e.g. `@capacitor/preferences`,
   `@capacitor/filesystem`, `@capacitor/local-notifications`,
   `@capacitor/share`, plus a secure-storage plugin) and implement the same
   `window.electronGuide` methods with them, or
2. Build the mobile UI directly against a small platform adapter module and
   keep `web-bridge.js` only as the dev-in-browser fallback.

Keep the method names aligned with the Electron preload so the renderer does
not branch on platform.

## iOS specifics

- **Engine:** WKWebView (system Safari engine). No JIT for third-party
  engines; JavaScript runs under Apple's WebKit rules.
- **Tooling:** macOS + Xcode + CocoaPods; `npx cap add ios` creates an Xcode
  workspace, `npx cap open ios` opens it. Build/run in Simulator or on a
  device with a development team.
- **Signing/distribution:** Apple Developer Program, signing certificate +
  provisioning profile, archive in Xcode, upload to App Store Connect /
  TestFlight, App Store review. Ad-hoc/simulator builds need no review.
- **UI details:** respect safe areas (`env(safe-area-inset-*)`), disable
  double-tap zoom / text selection where it hurts, use 44 pt touch targets,
  handle the home indicator and notch, and support light/dark mode
  (`prefers-color-scheme`, which the demo already follows).
- **Lifecycle:** apps are suspended aggressively in the background; no
  long-running background Node process. Use push notifications (APNs) and
  background tasks sparingly.
- **Permissions:** Info.plist usage strings (`NSCameraUsageDescription`,
  `NSPhotoLibraryUsageDescription`, …) and user prompts; App Privacy details
  in App Store Connect.
- **App name "iPhone OS":** "iPhone OS" was renamed **iOS** in 2010; modern
  targets are iOS and iPadOS. Set the display name in Xcode / Capacitor
  config.

## Android specifics

- **Engine:** Android System WebView (Chromium-based, updated via Play
  Store). Behaviour is close to desktop Chromium but the WebView version
  depends on the device.
- **Tooling:** Android Studio, JDK 17+, Android SDK; `npx cap add android`
  creates a Gradle project, `npx cap open android` opens Android Studio.
  Build a debug APK for testing or a release **AAB** (Android App Bundle) for
  the Play Store.
- **Signing/distribution:** generate a keystore (`keytool`), configure
  signing in Gradle or let Play App Signing manage the upload key. Sideloaded
  APKs need "install unknown apps" permission. Play Store review and data
  safety form required.
- **UI details:** support the hardware/gesture **Back** button (Capacitor
  handles WebView history; add a handler for custom navigation), respect
  system bars/insets, use `dp`/CSS pixels, test on small screens, and follow
  Material touch/ripple conventions.
- **Lifecycle:** Activities can be killed when backgrounded; save state.
  WorkManager / foreground services for background work.
- **Permissions:** declare in `AndroidManifest.xml`, request at runtime for
  dangerous permissions (camera, location, notifications on Android 13+).
- **Emulator vs device:** test notifications, file pickers and WebView
  behaviour on a real device.

## Shared guidance for both

- **Backend, not direct DB:** the Electron app could talk to MySQL from the
  main process; a mobile app should call an HTTPS API. Never ship DB
  credentials in an app bundle — they can be extracted.
- **Responsive layout:** the demo is desktop-first; add breakpoints/touch
  styles (the existing `@media (max-width: 860px)` rule is a start).
- **One bridge contract:** keep `window.electronGuide` method names stable and
  implement them per platform (Electron preload, Capacitor plugin bridge, web
  fallback). That keeps the renderer platform-agnostic.
- **Store accounts and CI:** expect Apple/Google developer accounts and
  signing setup before anything reaches testers. TestFlight and Play internal
  testing are the fastest review-free distribution paths.

## Summary

- Desktop (macOS, Windows, Linux): **Electron** — this repo's main app.
- iOS/Android: **not Electron** — use the Capacitor scaffold in `mobile/` to
  reuse the renderer, or choose React Native/Flutter/native for a
  native-rendered app.
