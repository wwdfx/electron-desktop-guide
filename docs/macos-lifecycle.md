# macOS lifecycle and OS integration

macOS behaves differently from Windows and Linux in ways that trip up almost
every first Electron app. This page lists what the demo does and why.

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

- **Closing the last window does not quit.** The app stays running in the
  Dock. Clicking the Dock icon fires `activate`; if there is no window, create
  one. Without this handler the Dock icon seems to do nothing.
- **`⌘Q` / app menu → Quit** ends the app. That is the only normal way out on
  macOS. Keep a quit handler if you need to flush data or stop background work.
- **`before-quit`** runs before windows close; **`will-quit`** runs after.
  Use them for cleanup, not for hiding the app.
- On Windows/Linux closing the last window quits the app by convention, which
  is why the handler checks the platform.

## The menu bar

On macOS the menu bar belongs to the app and changes as the app becomes
active. The first menu is always the **application menu**, named after the
app. It is where About, Settings/Preferences, Services, Hide and Quit live.

`src/main/menu.js` builds it with `Menu.buildFromTemplate` and
`Menu.setApplicationMenu`. Using `role` entries gives you standard behaviour
for free:

```js
{ role: 'about' }, { role: 'services' }, { role: 'hide' },
{ role: 'hideOthers' }, { role: 'unhide' }, { role: 'quit' }
```

Electron localises role labels and binds the standard shortcuts (`⌘C`,
`⌘V`, `⌘Z`, `⌘W`, `⌘M`, `⌘Q`, …). If you build menus by hand without roles,
copy/paste and window shortcuts stop working.

A `Settings…` item conventionally sits after About with `⌘,` as its
accelerator. The demo does not have a settings screen, so it omits it.

## Windows and the title bar

Standard windows have the traffic-light buttons in a system title bar. For a
more modern look, macOS lets the page extend under the title bar:

```js
new BrowserWindow({
  titleBarStyle: 'hiddenInset',
  trafficLightPosition: { x: 18, y: 18 }
});
```

- `hiddenInset` keeps the three buttons visible and inset.
- `hidden` hides them until hover (useful for custom-drawn buttons).
- `titleBarOverlay` is mainly a Windows/Linux feature; on macOS the buttons
  are always the system ones.
- The top strip of the page must have `-webkit-app-region: drag` so the user
  can still move the window. Buttons inside that strip need
  `-webkit-app-region: no-drag`.

Other window options worth knowing: `vibrancy` / `visualEffectState` for
translucent materials, `backgroundColor` to avoid a white flash on startup
(pair with `show: false` and `ready-to-show`), and `fullscreenable`,
`simpleFullscreen` for kiosk-like modes.

## Dock

`app.dock` exists only on macOS:

- `app.dock.setMenu(menu)` — right-click menu on the Dock icon. Common items:
  recent documents, "New Window", status shortcuts.
- `app.dock.setBadge('3')` — red badge count. Set `''` to clear it.
- `app.dock.bounce('critical')` / `'informational'` — request attention.
- `app.dock.hide()` — turn the app into a menu-bar agent (pair with a Tray
  icon). Remember to `app.dock.show()` to restore it.

The Dock also shows the app icon from the bundle; during `npm start` it shows
the Electron default icon unless you call `app.dock.setIcon(path)`.

## About panel

`app.setAboutPanelOptions({ applicationName, applicationVersion, version,
credits, copyright })` fills the panel shown by the About menu item. On
macOS it can also show `credits` and an `authors` field.

## Native theme

`nativeTheme.themeSource` is `'system'`, `'light'` or `'dark'`.
`nativeTheme.shouldUseDarkColors` tells you the effective result, and the
`updated` event fires when the OS or your code changes it. Style your UI with
CSS custom properties driven by a `data-theme` attribute (as the demo does)
so native controls, window chrome and the page switch together.

## Dialogs and notifications

- `dialog.showOpenDialog` / `showSaveDialog` / `showMessageBox` are native
  sheets on macOS when given a parent window. Pass the `BrowserWindow` from
  `BrowserWindow.fromWebContents(event.sender)` so the sheet drops from the
  right window.
- `Notification` uses the system Notification Center. On first use macOS asks
  the user to allow notifications for the app; in development the prompt is
  attributed to Electron. If the user denies it, notifications silently do
  not appear — check System Settings → Notifications.

## Keychain and `safeStorage`

`safeStorage.isAsyncEncryptionAvailable()` resolves to true on macOS once the
app is ready. `encryptStringAsync` / `decryptStringAsync` use a key stored in
the user's login Keychain. In development the Keychain item may be named after
Electron; in a packaged, signed app it is tied to the bundle identifier.

`decryptStringAsync` resolves to `{ result, shouldReEncrypt }`; if the OS key
has rotated, re-encrypt and overwrite the stored bytes with the new
`encryptStringAsync(result)` output. The demo's `keychain:read` handler shows
the full round-trip.

Use it for tokens, passwords and connection strings. Do **not** store secrets
in `localStorage`, plain JSON files, or environment variables baked into the
bundle.

## Permissions (TCC)

macOS gates access to the camera, microphone, screen recording, contacts,
location, accessibility, Bluetooth and more. When your app uses one:

1. Add a usage string to `Info.plist` (electron-builder's `extendInfo`, e.g.
   `NSCameraUsageDescription`). Without it the app is terminated when it asks.
2. The first request shows a system prompt; the choice is remembered per
   bundle id. Users can change it in System Settings → Privacy & Security.
3. In development the prompt is attributed to Electron itself, so a granted
   permission does not automatically carry over to the packaged app.

Screen capture uses `desktopCapturer` and requires Screen Recording
permission; `systemPreferences.getMediaAccessStatus('screen')` reports it.

## Opening files and URLs

- `shell.openExternal('https://…')` opens the default browser. Only pass
  URLs you validated; never pass renderer-supplied strings unchecked.
- `shell.openPath(path)` opens a file or folder in its default app / Finder.
- To receive files opened from Finder (double-click, drag onto Dock icon),
  declare `CFBundleDocumentTypes` in `Info.plist` and handle the
  `open-file` event, which can fire before `ready`.
- `app.setAsDefaultProtocolClient('myapp')` registers a custom URL scheme
  (`myapp://…`); macOS delivers it through the `open-url` event. Deep links
  from the web need an `apple-app-site-association` file served by your site.

## Auto-update on macOS

Electron's built-in `autoUpdater` uses Squirrel.Mac and **requires a signed
app**; it does not work for unsigned local builds. `electron-updater`
(from electron-builder) wraps the same mechanism and supports zip/dmg update
feeds. The usual setup: sign and notarise, publish a zip + latest-mac.yml to a
release feed, and check on startup. For a first app it is fine to ship
manually and add updates later.

## Quick gotcha list

- Closing the last window should not quit on macOS — handle `activate`.
- Always include the app menu; without it `⌘Q`, `⌘C` and `⌘V` can stop
  working.
- `-webkit-app-region: drag` is needed with `hiddenInset`; interactive
  controls inside it need `no-drag`.
- Dev and packaged apps have different bundle ids, icons, names and Keychain
  entries — test permissions and secrets in a packaged build.
- `process.platform === 'darwin'` is the check for macOS-only code paths;
  guard `app.dock` and `systemPreferences` calls with it.
- The app name in the menu bar and Dock comes from `productName` in
  electron-builder (or `app.setName` before `ready`), not the folder name.
