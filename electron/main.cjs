// Elemental Brawl - Electron main process.
// Opens the game in a 1280x720 window, persists settings to the user data folder,
// and wires up fullscreen (F11 / Cmd+Ctrl+F) and quit (Cmd+Q) handling.
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

app.setName('Elemental Brawl');
// Keep the game loop running at full speed and allow WebGL on older GPUs.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
if (process.env.EB_SWIFTSHADER) {
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}

/** @type {BrowserWindow | null} */
let win = null;

function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
}

function saveSettings(data) {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Failed to save settings', err);
    return false;
  }
}

function setFullscreen(value) {
  if (!win) return;
  win.setFullScreen(!!value);
}

function toggleFullscreen() {
  if (!win) return;
  setFullscreen(!win.isFullScreen());
}

function persistFullscreen(value) {
  const s = loadSettings();
  if (s.fullscreen !== value) {
    s.fullscreen = value;
    saveSettings(s);
  }
  if (win) win.webContents.send('fullscreen:changed', value);
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [];
  if (isMac) {
    template.push({
      label: 'Elemental Brawl',
      submenu: [
        { role: 'about', label: 'About Elemental Brawl' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit', label: 'Quit Elemental Brawl', accelerator: 'Command+Q' },
      ],
    });
  } else {
    template.push({
      label: 'Game',
      submenu: [{ role: 'quit', label: 'Quit', accelerator: 'Ctrl+Q' }],
    });
  }
  template.push({
    label: 'View',
    submenu: [
      {
        label: 'Toggle Fullscreen',
        accelerator: isMac ? 'Ctrl+Command+F' : 'F11',
        click: () => toggleFullscreen(),
      },
      { type: 'separator' },
      { role: 'reload', visible: !app.isPackaged },
      { role: 'toggleDevTools', visible: !app.isPackaged },
    ],
  });
  template.push({ role: 'windowMenu' });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const settings = loadSettings();
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    useContentSize: true,
    minWidth: 960,
    minHeight: 540,
    title: 'Elemental Brawl',
    backgroundColor: '#140b1c',
    show: false,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  // EB_AUTOTEST lets automated tests start a bot-driven match, e.g. "autotest=duel&char=vesta".
  const search = process.env.EB_AUTOTEST ? `?${process.env.EB_AUTOTEST}` : '';
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { search });

  win.once('ready-to-show', () => {
    if (settings.fullscreen) win.setFullScreen(true);
    win.show();
    win.focus();
  });

  // F11 works everywhere; Cmd+Ctrl+F is also handled by the menu accelerator on macOS.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const cmdCtrlF = input.meta && input.control && input.key.toLowerCase() === 'f';
    if (input.key === 'F11' || (process.platform !== 'darwin' && cmdCtrlF)) {
      toggleFullscreen();
      event.preventDefault();
    }
  });

  // Automated smoke tests: mirror renderer logs to stdout and optionally quit after a match.
  if (process.env.EB_AUTOTEST) {
    win.webContents.on('console-message', (event, level, legacyMessage) => {
      const message = typeof event.message === 'string' ? event.message : legacyMessage;
      console.log(`[renderer] ${message}`);
      if (process.env.EB_AUTOQUIT && String(message).startsWith('MATCH_RESULT')) setTimeout(() => app.quit(), 500);
    });
    win.webContents.on('render-process-gone', (_e, details) => {
      console.log(`[renderer] GONE ${details.reason}`);
      if (process.env.EB_AUTOQUIT) app.exit(1);
    });
  }

  win.on('enter-full-screen', () => persistFullscreen(true));
  win.on('leave-full-screen', () => persistFullscreen(false));

  // Never navigate away from the game; open external links in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // Photo mode saves straight into Pictures/Elemental Brawl, then shows the file.
  win.webContents.session.on('will-download', (_e, item) => {
    const dir = path.join(app.getPath('pictures'), 'Elemental Brawl');
    try {
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, item.getFilename());
      item.setSavePath(file);
      item.once('done', (_ev, state) => {
        if (state === 'completed' && win) win.webContents.send('photo:saved', file);
      });
    } catch {
      /* fall back to the default save dialog */
    }
  });

  win.on('closed', () => {
    win = null;
  });
}

ipcMain.handle('settings:load', () => loadSettings());
ipcMain.handle('settings:save', (_e, data) => saveSettings(data));
ipcMain.handle('fullscreen:set', (_e, value) => {
  setFullscreen(value);
  return !!value;
});
ipcMain.handle('fullscreen:get', () => (win ? win.isFullScreen() : false));
ipcMain.on('app:quit', () => app.quit());

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// A game should fully quit when its window closes, on every platform.
app.on('window-all-closed', () => app.quit());
