const api = window.electronGuide;
const $ = (id) => document.getElementById(id);

function show(el, text) {
  el.textContent = text;
}

async function loadInfo() {
  const info = await api.getInfo();
  const rows = [
    ['App', `${info.name} ${info.version}${info.isPackaged ? ' (packaged)' : ' (dev)'}`],
    ['Platform', `${info.platform} · ${info.arch}`],
    ['Electron', info.electron],
    ['Chromium', info.chrome],
    ['Node.js', info.node],
    ['V8', info.v8],
    ['App path', info.appPath],
    ['userData', info.userData],
    ['Keychain', info.keychainAvailable ? 'available (safeStorage)' : 'unavailable']
  ];
  const dl = $('info');
  dl.textContent = '';
  for (const [key, value] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = key;
    const dd = document.createElement('dd');
    dd.textContent = value;
    dl.append(dt, dd);
  }
  document.documentElement.classList.add(`platform-${info.platform}`);
  document.documentElement.dataset.theme = info.dark ? 'dark' : 'light';
  $('btn-theme').textContent = info.dark ? 'Switch to light theme' : 'Switch to dark theme';
  if (!info.isMac) {
    $('btn-badge').disabled = true;
    $('btn-badge').title = 'Dock badges are macOS only';
  }
}

api.onThemeChanged((dark) => {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('btn-theme').textContent = dark ? 'Switch to light theme' : 'Switch to dark theme';
});

$('btn-file').addEventListener('click', async () => {
  const result = await api.openFile();
  show($('action-result'), result.canceled ? 'Dialog cancelled.' : `Picked: ${result.path}`);
});

$('btn-theme').addEventListener('click', async () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  await api.setTheme(!dark);
});

$('btn-notify').addEventListener('click', async () => {
  const result = await api.notify('The main process sent this notification.');
  show($('action-result'), result.ok ? 'Notification sent.' : result.error);
});

$('btn-badge').addEventListener('click', async () => {
  const result = await api.setBadge('3');
  show($('action-result'), result.ok ? `Dock badge set to “${result.badge}”.` : result.error);
});

$('btn-userdata').addEventListener('click', async () => {
  const error = await api.openUserData();
  show($('action-result'), error ? `Could not open folder: ${error}` : 'Opened userData in Finder.');
});

$('btn-quit').addEventListener('click', () => api.quit());

$('btn-save').addEventListener('click', async () => {
  const value = $('secret-input').value;
  const result = await api.saveSecret(value);
  show(
    $('secret-result'),
    result.ok ? `Encrypted ${result.bytes} bytes → ${result.file}` : result.error
  );
});

$('btn-read').addEventListener('click', async () => {
  const result = await api.readSecret();
  show($('secret-result'), result.ok ? `Decrypted: ${result.value}` : result.error);
});

loadInfo();
