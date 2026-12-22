# Platform integration: macOS and Windows

The same main/preload/renderer code runs on both platforms. Most Electron APIs
behave the same; the differences below are the ones that matter when you
ship to both. The demo guards platform-specific calls with
`process.platform === 'darwin'` / `'win32'`.

## Launch, close, quit

```js
app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
```

- **macOS:** closing the last window does not quit; the app stays in the Dock.
  Clicking the Dock icon fires `activate`; recreate a window there. `⌘Q` quits.
- **Windows:** closing the last window quits the app, as users expect. There
  is no `activate` event for a taskbar click, so the handler is harmless.
- **`before-quit` / `will-quit`** exist on both for cleanup.

## Menu bar

- **macOS:** the first menu is the application menu, named after the app
  (`About`, `Settings…`, `Services`, `Hide`, `Quit`). Electron localises
  `role` entries and binds `⌘` shortcuts.
- **Windows:** the window's menu bar starts with `File`; there is no app menu.
  `role` entries still provide standard Edit/View/Window behaviour, and
  `CmdOrCtrl` maps to `Ctrl` automatically. Many Windows apps hide the menu
  bar with `autoHideMenuBar: true` or `win.setMenuBarVisibility(false)` and
  rely on the app UI instead — optional.

`src/main/menu.js` builds one template that does the right thing on both.

## Windows and title bars

Standard windows use the native frame on both platforms. For custom chrome:

- **macOS:** `titleBarStyle: 'hiddenInset'` keeps the traffic lights and lets
  the page extend under the title bar. The page needs a drag strip with
  `-webkit-app-region: drag`; buttons inside it need `no-drag`.
- **Windows:** use `titleBarStyle: 'hidden'` plus `titleBarOverlay: { color,
  symbolColor, height }` to keep native minimise/maximise/close buttons over a
  custom title bar. The demo skips the custom title bar on Windows and keeps
  the normal frame.
- On both, pair `show: false` with `ready-to-show` and set `backgroundColor`
  to avoid a white flash.

## Dock vs taskbar

- **macOS `app.dock`:** `setMenu`, `setBadge`, `bounce`, `hide`/`show`.
- **Windows taskbar:** no Dock menu API. Use:
  - `app.setAppUserModelId('your.app.id')` early (before `ready` is fine) —
    required for notifications to show reliably and for taskbar grouping.
  - `win.setOverlayIcon(nativeImage, 'description')` for a taskbar badge-like
    overlay.
  - `win.setThumbarButtons([...])` for media-style thumbnail toolbar buttons.
  - `win.flashFrame(true)` to flash the taskbar button.
  - `win.setProgressBar(0.5)` for taskbar progress.
  - `Tray` for a notification-area icon with a context menu (works on both
    platforms; macOS menu-bar extra, Windows system tray).
- `app.dock` is `undefined` on Windows — always guard it.

## About panel

`app.setAboutPanelOptions` works on both; on Windows the About panel is opened
from `app.showAboutPanel()` (typically wired to a Help menu item, since there
is no app menu with `role: 'about'`). The demo keeps the macOS app menu item.

## Native theme

`nativeTheme.themeSource` and `nativeTheme.shouldUseDarkColors` are the same
on both. Windows also has high-contrast modes; `nativeTheme` reflects them.
Driving CSS custom properties from a `data-theme` attribute keeps native
controls and the page in sync.

## Dialogs and notifications

- `dialog.showOpenDialog` / `showSaveDialog` / `showMessageBox` are native on
  both. Pass the parent `BrowserWindow` for modal behaviour (sheets on macOS,
  owner windows on Windows).
- `Notification`:
  - **macOS:** asks permission the first time (System Settings →
    Notifications). In dev the prompt is attributed to Electron.
  - **Windows:** notifications require `app.setAppUserModelId(appId)` (and the
    packaged shortcut should carry the same AppUserModelID; NSIS installers
    from electron-builder do this). Focus Assist / notification settings can
    suppress them silently.

## Keychain / credential storage

`safeStorage` has one API and two backends:

- **macOS:** Keychain.
- **Windows:** DPAPI (encrypted with the logged-in user's credentials).

Use `safeStorage.isAsyncEncryptionAvailable()`, `encryptStringAsync` and
`decryptStringAsync`. `decryptStringAsync` resolves to
`{ result, shouldReEncrypt }`; if the OS key rotated, re-encrypt and overwrite
the stored bytes. Never store secrets in `localStorage` or plain JSON files.

## Permissions and prompts

- **macOS (TCC):** camera, microphone, screen recording, contacts, location,
  accessibility, Bluetooth, etc. Add usage strings to `Info.plist` via
  electron-builder's `extendInfo` (e.g. `NSCameraUsageDescription`,
  `NSMicrophoneUsageDescription`). The first request shows a system prompt;
  the choice is remembered per bundle id. Screen capture via
  `desktopCapturer` needs Screen Recording permission.
- **Windows:** no per-capability TCC prompts for normal desktop apps, but
  there are privacy settings for camera/microphone/location, and Windows
  Defender / SmartScreen may prompt on first run of an unsigned binary.
  Requesting microphone/camera access in Chromium can still trigger a
  system-level privacy check.

## Opening files and URLs

- `shell.openExternal('https://…')` opens the default browser on both; only
  pass validated URLs. `shell.openPath(path)` opens a file or folder.
- **macOS:** files opened from Finder / dropped on the Dock icon arrive via
  `open-file` (can fire before `ready`); declare `CFBundleDocumentTypes` in
  `Info.plist`. Custom URLs via `app.setAsDefaultProtocolClient` and
  `open-url`.
- **Windows:** files passed on the command line arrive in `process.argv`
  (handle single-instance with `app.requestSingleInstanceLock()` and the
  `second-instance` event). Custom URLs use the same
  `setAsDefaultProtocolClient` but arrive in `process.argv` too, not
  `open-url`.
- Use `app.getPath('userData')` for app data on both — never hardcode
  `~/Library/...` or `%APPDATA%`.

## Auto-update

- **macOS:** built-in `autoUpdater` (Squirrel.Mac) requires a signed app;
  `electron-updater` works with electron-builder's zip/dmg feed.
- **Windows:** built-in `autoUpdater` uses Squirrel.Windows and requires an
  installer/signing setup; `electron-updater` with NSIS is the common path and
  works with electron-builder's `publish` config. Updates should be signed
  with the same certificate as the installed app.

For a first release, ship manually and add auto-update once signing is stable.

## Quick gotcha list

- Guard every `app.dock` and `titleBarStyle: 'hiddenInset'` with
  `process.platform === 'darwin'`; guard Windows-only calls with `'win32'`.
- Handle `window-all-closed` + `activate` so macOS behaves like a Mac app and
  Windows still quits on last window.
- Include the app menu on macOS; without it `⌘Q`, `⌘C`, `⌘V` can stop working.
- Windows needs `app.setAppUserModelId` for notifications/taskbar identity.
- `-webkit-app-region: drag` strips need `no-drag` on controls inside them.
- Test permissions and secrets in a packaged build: dev and packaged apps
  differ in bundle id / AppUserModelID, icon, name and credential store entry.
- Paths: always `path.join`, `app.getPath(...)`; Windows uses `\` and
  `%APPDATA%`.
- The app name shown to the user comes from `productName` / `app.setName`,
  not the folder name.
