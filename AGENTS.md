# AGENTS.md

Instructions for AI coding agents (and humans who want the quick map) working
in this repository.

## What this repo is

A small, runnable **cross-platform Electron app** (macOS + Windows) that also
serves as a written guide to how Electron apps work. Plain JavaScript, no
framework, no build step: Electron loads `src/main/main.js` directly and the
renderer is static HTML/CSS/JS.

If you are an agent asked "what's in this repo?" or "explain how this works",
read the files in this order:

1. `README.md` — overview, how to run, what the demo shows.
2. `docs/architecture.md` — main/preload/renderer process model, IPC patterns,
   security defaults, what a packaged app bundle contains.
3. `docs/platform-integration.md` — macOS vs Windows differences: lifecycle,
   Dock/taskbar, menus, title bar, permissions, keychain, deep links.
4. `docs/packaging-and-signing.md` — electron-builder, macOS signing +
   notarisation + Gatekeeper, Windows NSIS + Authenticode + SmartScreen,
   auto-update.
5. `docs/mobile.md` — iOS and Android. Electron is desktop-only; this explains
   the Capacitor scaffold in `mobile/` that reuses `src/renderer`, and what
   has to move to plugins/a backend.
6. The source:
   - `src/main/main.js` — window creation, lifecycle, IPC handlers.
   - `src/main/menu.js` — application menu built from `role` entries.
   - `src/preload/preload.js` — the only bridge exposed to the page.
   - `src/renderer/index.html`, `styles.css`, `renderer.js` — the UI.
   - `src/renderer/web-bridge.js` — browser/mobile fallback when
     `window.electronGuide` does not exist (loaded by `index.html`; no-op in
     Electron).
   - `mobile/` — Capacitor wrapper (`capacitor.config.json`,
     `scripts/copy-web.mjs`, README) for iOS and Android.
   - `package.json` — scripts and the `build` config for electron-builder.

## Run and check

```bash
npm install
npm start                 # launches the Electron app
npm run dist:mac          # macOS dmg + zip (run on macOS)
npm run dist:win          # Windows NSIS installer (run on Windows)

cd mobile && npm install  # optional: iOS/Android Capacitor shell
npm run copy:web          # copies src/renderer into mobile/www
```

There is no test suite or linter. To verify a change, start the app and
exercise the affected button/screen; also run `node --check` on edited JS
files. The app has a smoke path: the "This build" card shows the live
Electron/Chromium/Node versions and platform, and the keychain card does an
encrypt/decrypt round-trip.

## Invariants to preserve

- **Security defaults:** `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: true`. The renderer must never get Node/`require`/`ipcRenderer`
  directly. Add capabilities as named functions in `src/preload/preload.js`
  and matching `ipcMain.handle` handlers in `src/main/main.js` — never expose
  a generic `invoke(channel, ...)`.
- **No secrets in the repo.** `.env` and `.env.*` are gitignored.
- **Platform guards:** macOS-only APIs (`app.dock`, `titleBarStyle:
  'hiddenInset'`, `trafficLightPosition`) must be guarded with
  `process.platform === 'darwin'`. Windows-only APIs
  (`app.setAppUserModelId`, taskbar overlays) with `'win32'`. The app must
  still run on both platforms from the same source.
- **macOS lifecycle:** `window-all-closed` quits only when not darwin;
  `activate` recreates a window when none exist.
- **Menu roles:** keep using `role` entries in `menu.js` so standard
  shortcuts and localisation keep working.
- **Keychain:** use the async `safeStorage` API (`isAsyncEncryptionAvailable`,
  `encryptStringAsync`, `decryptStringAsync`) and handle `shouldReEncrypt`.
- **Docs stay in sync with code.** If you change behaviour, options, scripts
  or the build config, update `README.md` and the relevant file in `docs/`.

## Style

- CommonJS in main/preload (`require`/`module.exports`), plain browser JS in
  the renderer, no bundler.
- 2-space indentation, single quotes, semicolons in JS.
- Comments explain *why* (platform behaviour, Electron quirks), not *what*.
- Keep the app dependency-free apart from Electron and electron-builder.
- Do not add a framework or TypeScript build unless explicitly asked; the
  point of the repo is that the whole Electron structure is visible in a few
  small files.

## Common tasks

- **Add a native capability:** add `ipcMain.handle('<domain>:<action>', ...)`
  in `main.js`, expose a named function via `contextBridge` in
  `preload.js`, call it from `renderer.js`, and document it in `README.md` /
  `docs/platform-integration.md` (including Windows vs macOS differences).
- **Change packaging:** edit the `build` block in `package.json`; explain any
  new option in `docs/packaging-and-signing.md`.
- **Answer "how do I ship this on Windows?"** → `npm run dist:win` on a
  Windows machine, NSIS installer in `release/`, sign with an Authenticode
  certificate (`CSC_LINK` / `CSC_KEY_PASSWORD`) to avoid SmartScreen; details
  in `docs/packaging-and-signing.md`.
- **Answer "how do I ship this on macOS?"** → `npm run dist:mac`, then sign
  with a Developer ID and notarise/staple; details in the same doc.
- **Answer "does this run on iPhone/Android?"** → No, Electron is desktop
  only. Point to `docs/mobile.md` and the `mobile/` Capacitor scaffold, which
  wraps the same renderer; explain that main-process logic must move to a
  backend/plugins and the fallback bridge uses `localStorage`, not secure
  storage.
