# Architecture: three layers, one app

## 1. Main process

The main process is a Node.js process with Electron's APIs added. It is
started from the `"main"` field in `package.json` (`src/main/main.js`) and is
the only process that can touch the operating system directly.

Typical jobs:

- create and manage `BrowserWindow`s,
- build the application menu and Dock menu,
- register global shortcuts, tray icons and Dock badges,
- show native dialogs and notifications,
- read/write files, talk to databases, spawn helpers,
- decide what happens when the app is activated, backgrounded or quit.

There is exactly one main process per app instance. Creating another window
does **not** create another main process.

## 2. Renderer process

Each `BrowserWindow` loads a web page in its own Chromium renderer process.
It has the full web platform (DOM, CSS, Canvas, WebGL, Web Audio, `fetch`,
Web Workers) but **no Node.js access** when the security defaults are kept.

This is the important mental shift from a plain Node script: your React/Vue/
vanilla UI cannot call `fs` or `child_process`. It asks the main process over
IPC instead.

## 3. Preload script

The preload script runs in a separate JavaScript world inside the renderer
*before* the page loads. It has access to a limited set of Node/Electron
primitives (`ipcRenderer`, `contextBridge`, some Node APIs depending on
sandbox settings) while sharing the DOM with the page.

In this repo (`src/preload/preload.js`):

```js
contextBridge.exposeInMainWorld('electronGuide', {
  getInfo: () => ipcRenderer.invoke('app:info'),
  saveSecret: (value) => ipcRenderer.invoke('keychain:save', value)
  // ...
});
```

The page then calls `window.electronGuide.getInfo()`. It cannot reach
`ipcRenderer` itself, cannot call arbitrary channels, and cannot pass a
function to the main process. Every capability is an explicit, named function.

## IPC patterns

| Pattern | Main side | Renderer side | Use for |
|---|---|---|---|
| Request/response | `ipcMain.handle('x', fn)` | `ipcRenderer.invoke('x', arg)` | Most calls: dialogs, queries, saving. Returns a promise. |
| One-way to main | `ipcMain.on('x', fn)` | `ipcRenderer.send('x', arg)` | Fire-and-forget signals. |
| Main → renderer | `win.webContents.send('x', data)` | `ipcRenderer.on('x', fn)` | Theme changes, progress, live updates. |

Rules of thumb:

- Use `invoke`/`handle` unless you specifically need fire-and-forget.
- Validate arguments in the main process; treat everything from the renderer
  as untrusted input even if you wrote the page.
- Never expose `ipcRenderer.invoke` directly as `window.invoke(channel, ...)`
  — that turns the bridge into a hole. Expose named operations.
- Keep large data out of IPC when you can stream or paginate it; every message
  is copied across processes.

## Security checklist used here

In `webPreferences`:

```js
contextIsolation: true,   // preload and page get separate JS worlds
nodeIntegration: false,   // page gets no require/process/Buffer
sandbox: true             // renderer runs in the Chromium sandbox
```

Also in the main process:

- `webContents.setWindowOpenHandler` denies popups and sends `https:` links
  to the system browser.
- The page ships a Content-Security-Policy (`default-src 'self'`) and loads
  no remote code.
- Navigation away from the local page is blocked by default in modern
  Electron; add `will-navigate` guards if you ever load remote content.

A useful way to think about it: the renderer is a browser tab. Assume it can
be compromised by a bug in a dependency or a pasted string, and make sure the
bridge does not let that tab do anything the user could not approve.

## What ends up in a packaged app

A packaged macOS app is a directory ending in `.app` that Finder displays as a
single icon. Its contents are an ordinary bundle:

```
Electron Desktop Guide.app/
  Contents/
    Info.plist                 # bundle id, version, permissions usage strings
    MacOS/
      Electron Desktop Guide     # native launcher binary
    Frameworks/
      Electron Framework.framework/   # Chromium + Node + V8
      ...
    Resources/
      app.asar                 # your source, packed into one archive
      app.asar.unpacked/       # native modules that cannot run from asar
      icon.icns
```

`app.asar` is an archive; Chromium and Node read it transparently. Packing
your code as asar speeds up startup slightly and prevents casual browsing,
but it is **not** copy protection — anyone can unpack it.

The bundle's `Info.plist` is where macOS reads things like
`CFBundleIdentifier`, the Dock name, and usage descriptions (for example
`NSCameraUsageDescription`) that appear in permission prompts.
