# Electron on macOS and Windows — a small runnable guide

This repository is a tiny, complete **cross-platform** Electron app **and** the
written explanation of how it works. It is meant for someone who wants to
understand what an Electron app actually is, write the same code once, and run
it on both macOS and Windows.

```bash
npm install
npm start
```

Requires Node.js 20+ on macOS or Windows. The same source runs on both; a few
buttons adapt to the platform (the Dock badge is macOS-only, the hidden title
bar is macOS-only, notifications need an AppUserModelID on Windows).

## What Electron is

Electron ships a **Chromium browser** and a **Node.js runtime** in one binary.
Your app is:

1. a **main process** — Node.js that controls the app lifecycle, windows,
   menus, files and OS APIs, and
2. one or more **renderer processes** — ordinary Chromium pages for the UI,
3. with a **preload script** in between that exposes a small, explicit API to
   the page.

```
┌────────────────────────── App process ──────────────────────────┐
│  main process (Node.js + Electron APIs)                         │
│  windows · menus · Dock/taskbar · dialogs · keychain · files    │
│                        │  ipcMain.handle / webContents.send      │
│                  ┌─────┴─────┐                                  │
│                  │  preload  │  contextBridge.exposeInMainWorld │
│                  └─────┬─────┘                                  │
│            ┌───────────┴───────────┐                            │
│            │ renderer (Chromium)   │  no Node, no require       │
│            │ HTML + CSS + JS       │                            │
│            └───────────────────────┘                            │
└──────────────────────────────────────────────────────────────────┘
```

Under the hood there are more processes (GPU, utility/network, crash
reporter), but as an app author you deal with these three. The process model
is identical on macOS and Windows — only the OS integration details differ.

## What the demo shows

| Area | Where | What to notice |
|---|---|---|
| Process model & security | `src/main/main.js`, `src/preload/preload.js` | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; the page only sees `window.electronGuide`. |
| Lifecycle | `app.whenReady`, `activate`, `window-all-closed` | macOS: closing the last window keeps the app in the Dock; `activate` recreates a window. Windows: closing the last window quits. |
| Menu bar | `src/main/menu.js` | macOS gets an app menu first; `role` items give standard shortcuts and localisation on both platforms. |
| Title bar | `titleBarStyle: 'hiddenInset'` + CSS `-webkit-app-region: drag` | macOS-only; Windows keeps the native frame and the code skips the option. |
| Dock / taskbar | `app.dock.*`, `app.setAppUserModelId` | macOS: custom Dock menu and badge. Windows: AppUserModelID for notifications and taskbar grouping. |
| Native dialogs | `dialog.showOpenDialog` | Runs in the main process and is invoked over IPC. |
| Notifications | `Notification` | macOS asks for permission the first time; Windows uses the AppUserModelID. |
| Keychain | `safeStorage.encryptStringAsync` / `decryptStringAsync` | macOS Keychain or Windows DPAPI, same API. |
| Native theme | `nativeTheme.themeSource` | Flips the whole app between light and dark. |
| Packaging | `package.json` → `build` | `electron-builder` produces `.app`/`.dmg`/`.zip` on macOS and an NSIS `.exe` on Windows. |

## Read next

- [`docs/architecture.md`](docs/architecture.md) — processes, IPC, security,
  what the packaged app contains.
- [`docs/platform-integration.md`](docs/platform-integration.md) — macOS and
  Windows lifecycle, Dock/taskbar, menus, title bar, permissions and the
  gotchas that surprise newcomers.
- [`docs/packaging-and-signing.md`](docs/packaging-and-signing.md) — building
  for other machines: macOS signing/notarisation, Windows NSIS and Authenticode
  signing, Gatekeeper and SmartScreen, auto-update.
- [`docs/mobile.md`](docs/mobile.md) — **iPhone/iPad (iOS) and Android**:
  Electron does not run on mobile; how to reuse the renderer via the included
  Capacitor scaffold (`mobile/`), what carries over, what must move to a
  backend/plugins, and iOS/Android packaging rules.

## Building installers

```bash
# macOS (run on a Mac)
npm run dist:mac            # dmg + zip for arm64 and x64
npm run dist:mac:arm64      # Apple Silicon only
npm run dist:mac:universal  # one binary for both architectures

# Windows (run on Windows; cross-building from macOS needs Wine and is not recommended)
npm run dist:win            # NSIS installer (.exe) for x64
```

Output lands in `release/`. Local builds are **unsigned**. They run on the
machine that built them, but another machine will warn until signed:

- **macOS:** Gatekeeper blocks an unsigned app downloaded from the internet
  until it is signed with an Apple Developer ID and notarised.
- **Windows:** SmartScreen shows "Windows protected your PC" for an unsigned
  installer until it builds reputation or is signed with an Authenticode
  certificate.

See [`docs/packaging-and-signing.md`](docs/packaging-and-signing.md) for both.

## Repository layout

```
src/
  main/        main process: window, lifecycle, IPC handlers, menu
  preload/     contextBridge API exposed to the page
  renderer/    HTML, CSS and JS for the Chromium page (+ web-bridge.js fallback)
docs/          written explanations
build/         entitlements plist used when signing on macOS
mobile/        Capacitor wrapper for iOS and Android (reuses src/renderer)
```

## License

MIT
