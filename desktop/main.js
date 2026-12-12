// UnityLink Studio — app de escritorio. Abre tu panel real (el mismo de la web)
// en una ventana propia, y avisa con notificaciones nativas cuando un cliente
// comenta o aprueba una versión. La web sigue funcionando exactamente igual:
// esta app no reemplaza nada, solo la abre en una ventana aparte.
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json');

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch (_) { return {}; }
}
function saveConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
  } catch (_) {}
}

let config = loadConfig();
let mainWin = null;
let setupWin = null;
const NOTIFIER_SRC = fs.readFileSync(path.join(__dirname, 'notifier.js'), 'utf8');

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    {
      label: 'Ver',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Panel',
      submenu: [
        { label: 'Cambiar dirección del panel…', click: () => openSetup(true) },
        { type: 'separator' },
        { role: isMac ? 'close' : 'quit' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function openSetup(fromMenu) {
  if (setupWin) { setupWin.focus(); return; }
  setupWin = new BrowserWindow({
    width: 460, height: 360, resizable: false, title: 'UnityLink Studio — Configuración',
    backgroundColor: '#07090f', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'setup-preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  setupWin.on('closed', () => { setupWin = null; });
  setupWin.loadFile(path.join(__dirname, 'setup.html'));
  if (fromMenu && mainWin) {
    // deja la ventana principal abierta mientras se decide la nueva dirección
  }
}

function createMainWindow(url) {
  if (mainWin) { mainWin.loadURL(url); mainWin.focus(); return; }
  mainWin = new BrowserWindow({
    width: 1320, height: 880, minWidth: 860, minHeight: 600,
    backgroundColor: '#07090f', title: 'UnityLink Studio', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWin.on('closed', () => { mainWin = null; });
  mainWin.webContents.setWindowOpenHandler(({ url: u }) => { shell.openExternal(u); return { action: 'deny' }; });
  mainWin.webContents.on('did-finish-load', () => {
    mainWin.webContents.executeJavaScript(NOTIFIER_SRC).catch(() => {});
  });
  mainWin.webContents.on('did-fail-load', (_e, code, desc) => {
    if (code !== -3) mainWin.webContents.loadURL(
      `data:text/html,<body style="font-family:sans-serif;background:#07090f;color:#e8ecf5;padding:40px">` +
      `<h2>No se pudo abrir el panel</h2><p>${desc} — revisa tu conexión o la dirección configurada.</p></body>`
    );
  });
  mainWin.loadURL(url);
}

ipcMain.handle('ul:saveUrl', (_e, url) => {
  try {
    const u = new URL(url);
    config.studioUrl = u.toString();
    saveConfig(config);
    if (setupWin) { setupWin.close(); }
    createMainWindow(config.studioUrl);
    return { ok: true };
  } catch (_) {
    return { error: 'Dirección inválida' };
  }
});

app.whenReady().then(() => {
  buildMenu();
  if (config.studioUrl) createMainWindow(config.studioUrl);
  else openSetup(false);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      if (config.studioUrl) createMainWindow(config.studioUrl);
      else openSetup(false);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
