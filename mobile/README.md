# Mobile wrapper (iOS + Android) — Capacitor

Electron does **not** run on iOS or Android. This folder is the practical
bridge: it wraps the same `src/renderer` UI in **Capacitor**, which packages a
web app into native iOS (WKWebView) and Android (WebView) shells. The renderer
already has a web fallback (`src/renderer/web-bridge.js`) so the page runs when
`window.electronGuide` is absent.

See [`../docs/mobile.md`](../docs/mobile.md) for the full explanation, what
carries over, what does not, and platform differences.

## Requirements

- Node.js 20+
- **iOS:** macOS + Xcode + CocoaPods (`sudo gem install cocoapods`)
- **Android:** Android Studio + JDK 17+ + Android SDK

## Try it

```bash
cd mobile
npm install

# iOS (on a Mac)
npm run add:ios
npm run open:ios        # builds and runs in the Xcode simulator

# Android
npm run add:android
npm run open:android    # builds and runs in Android Studio
```

`npm run copy:web` copies `src/renderer` into `mobile/www`, which is the
`webDir` in `capacitor.config.json`. `npm run sync` copies and syncs native
projects after renderer changes.

The generated `ios/` and `android/` folders are gitignored: they contain
machine-specific Xcode/Gradle state and are recreated with `cap add`.

## Important limitations

- The fallback bridge stores the demo "secret" in `localStorage` — that is
  **not** secure storage. On mobile use a Capacitor secure-storage plugin
  (Keychain on iOS, Keystore on Android) in a real app.
- There is no Node.js in the mobile WebView. Any logic that lived in the
  Electron main process (database access, filesystem, menus) must move to a
  backend API or a Capacitor/native plugin.
- Dock/taskbar APIs, application menus and hidden title bars are desktop-only
  and are disabled or no-ops in the mobile shell.
- Packaging and store rules differ (Xcode signing + App Store; Android
  keystore + AAB + Play Store). See `docs/mobile.md`.
