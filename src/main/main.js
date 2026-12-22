const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  Notification,
  safeStorage,
  shell
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { buildMenu } = require('./menu');

const isMac = process.platform === 'darwin';
const APP_ID = 'dev.wwdfx.electrondesktopguide';

// Keep the in-app name (menu bar, dialogs, notifications) the same in dev and
// packaged builds. In a packaged build productName usually does this already.
app.setName('Electron Desktop Guide');

// Windows needs an explicit AppUserModelID for notifications and taskbar
// grouping to work reliably, especially for unpackaged/dev runs.
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

function createWindow() {
  const win = new BrowserWindow({
    width: 1040,
    height: 760,
    minWidth: 820,
    minHeight: 600,
    show: false,
    // `hiddenInset` keeps the macOS traffic lights but lets the page draw its
    // own title bar. The CSS uses -webkit-app-region: drag so the top strip
    // still moves the window. On Windows/Linux the normal frame stays.
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } } : {}),
    backgroundColor: '#0f1115',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.once('ready-to-show', () => win.show());

  // External links open in the user's browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  return win;
}

function sendTheme(win) {
  if (!win.isDestroyed()) {
    win.webContents.send('theme:changed', nativeTheme.shouldUseDarkColors);
  }
}

// ---------------------------------------------------------------------------
// macOS application lifecycle
// ---------------------------------------------------------------------------

app.whenReady().then(() => {
  if (isMac) {
    // About panel contents shown from the app menu's "About ..." item.
    app.setAboutPanelOptions({
      applicationName: 'Electron Desktop Guide',
      applicationVersion: app.getVersion(),
      version: `Electron ${process.versions.electron}`,
      credits: 'A tiny tour of Electron on macOS and Windows',
      copyright: 'MIT licensed'
    });

    // Right-clicking the Dock icon shows this menu.
    app.dock.setMenu(
      Menu.buildFromTemplate([
        { label: 'New Window', click: () => createWindow() },
        {
          label: 'Show Data Folder',
          click: () => shell.openPath(app.getPath('userData'))
        }
      ])
    );
  }

  buildMenu({ createWindow });
  createWindow();

  // macOS keeps the app running with no windows. Clicking the Dock icon fires
  // `activate`; recreate a window if there is none. This is the single most
  // common difference from a Windows/Linux Electron app.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// On macOS, closing the last window does NOT quit the app. On other platforms
// it is the expected default.
app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});

// ---------------------------------------------------------------------------
// IPC handlers — the renderer can only reach these through the preload bridge
// ---------------------------------------------------------------------------

ipcMain.handle('app:info', async () => {
  return {
    name: app.name,
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    platform: process.platform,
    arch: process.arch,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    appPath: app.getAppPath(),
    userData: app.getPath('userData'),
    dark: nativeTheme.shouldUseDarkColors,
    keychainAvailable: await safeStorage.isAsyncEncryptionAvailable(),
    isMac
  };
});

ipcMain.handle('dialog:openFile', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showOpenDialog(win, {
    title: 'Pick a file',
    properties: ['openFile']
  });
  return {
    canceled: result.canceled,
    path: result.filePaths[0] || null
  };
});

ipcMain.handle('keychain:save', async (_event, value) => {
  if (typeof value !== 'string' || value.length === 0) {
    return { ok: false, error: 'Type something to save first.' };
  }
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    return { ok: false, error: 'safeStorage is not available on this machine.' };
  }
  const file = path.join(app.getPath('userData'), 'secret.bin');
  const encrypted = await safeStorage.encryptStringAsync(value);
  fs.writeFileSync(file, encrypted, { mode: 0o600 });
  return { ok: true, file, bytes: encrypted.length };
});

ipcMain.handle('keychain:read', async () => {
  const file = path.join(app.getPath('userData'), 'secret.bin');
  if (!fs.existsSync(file)) return { ok: false, error: 'Nothing saved yet.' };
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    return { ok: false, error: 'safeStorage is not available on this machine.' };
  }
  let value = await safeStorage.decryptStringAsync(fs.readFileSync(file));
  // The OS key may have been rotated; decrypt again if asked to re-encrypt.
  if (value.shouldReEncrypt) {
    const reEncrypted = await safeStorage.encryptStringAsync(value.result);
    fs.writeFileSync(file, reEncrypted, { mode: 0o600 });
    value = await safeStorage.decryptStringAsync(fs.readFileSync(file));
  }
  return { ok: true, value: value.result };
});

ipcMain.handle('notify:show', (_event, body) => {
  if (!Notification.isSupported()) return { ok: false, error: 'Notifications are not supported.' };
  const note = new Notification({
    title: 'Electron Desktop Guide',
    body: typeof body === 'string' && body ? body : 'Hello from the main process'
  });
  note.show();
  return { ok: true };
});

ipcMain.handle('dock:badge', (_event, text) => {
  if (!isMac) return { ok: false, error: 'Dock badges are macOS only.' };
  const value = typeof text === 'string' ? text.slice(0, 4) : '';
  app.dock.setBadge(value);
  return { ok: true, badge: app.dock.getBadge() };
});

ipcMain.handle('theme:set', (event, dark) => {
  nativeTheme.themeSource = dark ? 'dark' : 'light';
  for (const win of BrowserWindow.getAllWindows()) sendTheme(win);
  return { ok: true, dark: nativeTheme.shouldUseDarkColors };
});

ipcMain.handle('shell:openUserData', () => shell.openPath(app.getPath('userData')));

ipcMain.handle('app:quit', () => {
  app.quit();
  return { ok: true };
});
