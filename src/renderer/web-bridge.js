// Web/mobile fallback for the Electron preload bridge.
// On Electron, window.electronGuide already exists (from preload.js) and this
// file does nothing. In a plain browser or a Capacitor WebView, it provides a
// small stand-in so the same renderer UI can run on iOS and Android.

(function () {
  if (window.electronGuide) return;

  const ua = navigator.userAgent || '';
  const isIPad = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIOS = /iPhone|iPod/.test(ua) || isIPad;
  const isAndroid = /Android/.test(ua);
  const isMac = /Macintosh/.test(ua) && !isIPad;
  const platform = isIOS ? 'ios' : isAndroid ? 'android' : isMac ? 'darwin' : 'web';
  const listeners = new Set();

  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    for (const cb of listeners) cb(dark);
    return { ok: true, dark };
  }

  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  if (media && media.addEventListener) {
    media.addEventListener('change', (e) => setTheme(e.matches));
  }

  window.electronGuide = {
    getInfo: async () => ({
      name: 'Electron Desktop Guide (mobile web shell)',
      version: '1.0.0',
      isPackaged: false,
      platform,
      arch: 'web',
      electron: '— (not Electron)',
      chrome: navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] || '—',
      node: '— (no Node on mobile)',
      v8: '—',
      appPath: location.href,
      userData: 'localStorage (web shell)',
      dark: media ? media.matches : true,
      keychainAvailable: false,
      isMac: false
    }),
    openFile: () =>
      new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.onchange = () => resolve({ canceled: !input.files?.length, path: input.files?.[0]?.name || null });
        input.oncancel = () => resolve({ canceled: true, path: null });
        input.click();
      }),
    saveSecret: async (value) => {
      if (typeof value !== 'string' || !value) return { ok: false, error: 'Type something to save first.' };
      // Demo only: localStorage is NOT secure storage. On a real mobile app
      // use a Capacitor secure-storage plugin backed by Keychain/Keystore.
      localStorage.setItem('electron-guide-secret', value);
      return { ok: true, file: 'localStorage', bytes: value.length };
    },
    readSecret: async () => {
      const value = localStorage.getItem('electron-guide-secret');
      return value ? { ok: true, value } : { ok: false, error: 'Nothing saved yet.' };
    },
    notify: async (body) => {
      if (!('Notification' in window)) return { ok: false, error: 'Notifications are not supported here.' };
      if (Notification.permission === 'default') await Notification.requestPermission();
      if (Notification.permission !== 'granted') return { ok: false, error: 'Notification permission denied.' };
      new Notification('Electron Desktop Guide', { body: body || 'Hello from the mobile shell' });
      return { ok: true };
    },
    setBadge: async () => ({ ok: false, error: 'Dock badges are desktop (macOS) only.' }),
    setTheme: async (dark) => setTheme(dark),
    openUserData: async () => 'Not available in the mobile shell.',
    quit: async () => ({ ok: true }),
    onThemeChanged: (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    }
  };
})();
