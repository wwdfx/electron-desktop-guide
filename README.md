# Electron on macOS — a small runnable guide

This repository is a tiny, complete Electron app for macOS **and** the written
explanation of how it works. It is meant for someone who wants to understand
what an Electron app actually is before they build one.

```bash
npm install
npm start
```

Requires Node.js 20+ and macOS. On Windows/Linux the same app runs too; the
macOS-only buttons disable themselves.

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
│  windows · menus · Dock · dialogs · keychain · filesystem       │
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
reporter), but as an app author you deal with these three.

## What the demo shows

| Area | Where | What to notice |
|---|---|---|
| Process model & security | `src/main/main.js`, `src/preload/preload.js` | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; the page only sees `window.electronGuide`. |
| macOS lifecycle | `app.whenReady`, `activate`, `window-all-closed` | Closing the last window keeps the app in the Dock; `activate` recreates a window; `⌘Q` quits. |
| Menu bar | `src/main/menu.js` | The first menu is the app menu; `role` items give standard Cocoa shortcuts and localisation. |
| Title bar | `titleBarStyle: 'hiddenInset'` + CSS `-webkit-app-region: drag` | Traffic lights stay native while the page draws its own header. |
| Dock | `app.dock.setMenu`, `app.dock.setBadge` | Custom right-click menu and badge count. |
| Native dialogs | `dialog.showOpenDialog` | Runs in the main process and is invoked over IPC. |
| Notifications | `Notification` | macOS asks the user for permission the first time. |
| Keychain | `safeStorage.encryptStringAsync` / `decryptStringAsync` | Secrets are encrypted with a key held by the macOS Keychain. |
| Native theme | `nativeTheme.themeSource` | Flips the whole app between light and dark. |
| Packaging | `package.json` → `build` | `electron-builder` produces `.app`, `.dmg` and `.zip`. |

## Read next

- [`docs/architecture.md`](docs/architecture.md) — processes, IPC, security,
  what the `.app` bundle contains.
- [`docs/macos-lifecycle.md`](docs/macos-lifecycle.md) — Dock, menu bar,
  windows, permissions and the macOS behaviours that surprise newcomers.
- [`docs/packaging-and-signing.md`](docs/packaging-and-signing.md) — building
  an app for other Macs: architectures, code signing, hardened runtime,
  notarisation, Gatekeeper and updates.

## Building a `.app`

```bash
npm run dist:mac            # dmg + zip for arm64 and x64
npm run dist:mac:arm64      # Apple Silicon only
npm run dist:mac:universal  # one binary for both architectures
```

Output lands in `release/`. Local builds are **unsigned**; they run on the
machine that built them, but another Mac will show a Gatekeeper warning until
the app is signed with an Apple Developer ID and notarised. See
[`docs/packaging-and-signing.md`](docs/packaging-and-signing.md).

## Repository layout

```
src/
  main/        main process: window, lifecycle, IPC handlers, menu
  preload/     contextBridge API exposed to the page
  renderer/    HTML, CSS and JS for the Chromium page
docs/          written explanations
build/         entitlements plist used when signing
```

## License

MIT
