// UnityLink Studio — app de escritorio. Abre tu panel real (el mismo de la web)
// en una ventana propia, avisa con notificaciones nativas cuando un cliente
// comenta o aprueba una version, y se revisa y actualiza sola: cuando hay una
// version nueva publicada, aparece un aviso dentro del programa con un boton
// para descargarla e instalarla con un clic, sin que haya que ir a buscar el
// instalador a mano.
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json');
const DEBUG_LOG_PATH = path.join(app.getPath('userData'), 'debug.log');

function debugLog(label, extra) {
  try {
    const line = `[${new Date().toISOString()}] ${label}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}\n`;
    fs.appendFileSync(DEBUG_LOG_PATH, line);
  } catch (_) { /* nunca romper por el log */ }
}

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch (_) { return {}; }
}
function saveConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
  } catch (e) { debugLog('saveConfig:error', String((e && e.stack) || e)); }
}

let config = loadConfig();
let mainWin = null;
let setupWin = null;
const NOTIFIER_SRC = fs.readFileSync(path.join(__dirname, 'notifier.js'), 'utf8');
const UPDATER_UI_SRC = fs.readFileSync(path.join(__dirname, 'updater-ui.js'), 'utf8');

debugLog('app:boot', { version: app.getVersion(), electron: process.versions.electron, node: process.versions.node, platform: process.platform });

// ---------------------------------------------------------------- actualizacion automatica
// autoDownload en false: primero avisamos dentro del programa y el usuario
// decide cuando descargar (un clic). autoInstallOnAppQuit: si ya se descargo
// una actualizacion y el usuario cierra el programa sin instalarla a mano, se
// instala sola al salir.
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

// Si el repositorio de GitHub es privado, revisar actualizaciones requiere un
// token (de solo lectura) para poder leer los Releases. Es opcional: si no se
// configura, la revision simplemente no encuentra nada (sin romper nada). Se
// puede agregar a mano el campo "githubToken" en config.json.
if (config.githubToken) {
  autoUpdater.requestHeaders = { Authorization: `token ${config.githubToken}` };
}

function sendToRenderer(channel, payload) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(channel, payload);
}

autoUpdater.on('update-available', (info) => sendToRenderer('ul:update-available', { version: info.version }));
autoUpdater.on('update-downloaded', () => sendToRenderer('ul:update-ready'));
autoUpdater.on('error', (err) => {
  console.error('[autoUpdater]', err && err.stack ? err.stack : err);
  sendToRenderer('ul:update-error', String((err && err.message) || err));
});

ipcMain.handle('ul:startUpdate', () => {
  autoUpdater.downloadUpdate().catch((err) => sendToRenderer('ul:update-error', String(err)));
  return { ok: true };
});
ipcMain.handle('ul:installUpdate', () => {
  autoUpdater.quitAndInstall();
});

function checkForUpdates() {
  // No falla ni avisa nada si se corre sin empaquetar (modo desarrollo) o sin
  // conexion: autoUpdater.checkForUpdates() ya maneja esos casos con un error
  // silencioso, que aqui simplemente se ignora.
  autoUpdater.checkForUpdates().catch(() => {});
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    // En Mac, sin un menú "Edición" con estos roles, ⌘C / ⌘V / ⌘X / ⌘A no
    // funcionan dentro de la app (no se podía pegar texto en un comentario).
    // En Windows esos atajos funcionan solos, por eso va solo en Mac.
    ...(isMac ? [{ label: 'Edición', submenu: [
      { role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' },
      { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' },
      { role: 'pasteAndMatchStyle', label: 'Pegar con el mismo estilo' }, { role: 'selectAll', label: 'Seleccionar todo' },
    ] }] : []),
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
        { label: 'Buscar actualizaciones ahora', click: () => checkForUpdates() },
        { type: 'separator' },
        { role: isMac ? 'close' : 'quit' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function openSetup(fromMenu) {
  debugLog('openSetup:start', { fromMenu, hadExisting: !!setupWin });
  if (setupWin) { setupWin.focus(); return; }
  setupWin = new BrowserWindow({
    width: 460, height: 360, resizable: false, title: 'UnityLink Studio — Configuración',
    backgroundColor: '#07090f', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'setup-preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  setupWin.on('closed', () => { setupWin = null; });
  setupWin.webContents.on('preload-error', (_e, preloadPath, error) => {
    debugLog('openSetup:preload-error', { preloadPath, error: String((error && error.stack) || error) });
  });
  setupWin.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    debugLog('openSetup:console-message', { level, message, line, sourceId });
  });
  setupWin.webContents.on('did-finish-load', () => {
    debugLog('openSetup:did-finish-load');
  });
  setupWin.webContents.on('did-fail-load', (_e, code, desc) => {
    debugLog('openSetup:did-fail-load', { code, desc });
  });
  setupWin.loadFile(path.join(__dirname, 'setup.html'));
  debugLog('openSetup:loadFile-called');
  if (fromMenu && mainWin) {
    // deja la ventana principal abierta mientras se decide la nueva direccion
  }
}

function createMainWindow(url) {
  debugLog('createMainWindow:start', { url, hadExisting: !!mainWin });
  if (mainWin) { mainWin.loadURL(url); mainWin.focus(); debugLog('createMainWindow:reused'); return; }
  try {
    mainWin = new BrowserWindow({
      width: 1320, height: 880, minWidth: 860, minHeight: 600,
      backgroundColor: '#07090f', title: 'UnityLink Studio', autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'main-preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true,
      },
    });
    debugLog('createMainWindow:browserwindow-created');
  } catch (e) {
    debugLog('createMainWindow:error', String((e && e.stack) || e));
    throw e;
  }
  mainWin.on('closed', () => { mainWin = null; });
  mainWin.webContents.setWindowOpenHandler(({ url: u }) => { shell.openExternal(u); return { action: 'deny' }; });
  mainWin.webContents.on('did-finish-load', () => {
    debugLog('createMainWindow:did-finish-load');
    mainWin.webContents.executeJavaScript(NOTIFIER_SRC).catch(() => {});
    mainWin.webContents.executeJavaScript(UPDATER_UI_SRC).catch(() => {});
  });
  mainWin.webContents.on('did-fail-load', (_e, code, desc) => {
    debugLog('createMainWindow:did-fail-load', { code, desc });
    if (code !== -3) mainWin.webContents.loadURL(
      `data:text/html,<body style="font-family:sans-serif;background:#07090f;color:#e8ecf5;padding:40px">` +
      `<h2>No se pudo abrir el panel</h2><p>${desc} — revisa tu conexión o la dirección configurada.</p></body>`
    );
  });
  try {
    mainWin.loadURL(url);
    debugLog('createMainWindow:loadURL-called');
  } catch (e) {
    debugLog('createMainWindow:loadURL-error', String((e && e.stack) || e));
  }
  debugLog('createMainWindow:done');
}

ipcMain.handle('ul:saveUrl', (_e, url) => {
  debugLog('ul:saveUrl:received', { url });
  try {
    const u = new URL(url);
    config.studioUrl = u.toString();
    debugLog('ul:saveUrl:validated', { studioUrl: config.studioUrl });
    saveConfig(config);
    debugLog('ul:saveUrl:config-saved');
    if (setupWin) { setupWin.close(); debugLog('ul:saveUrl:setup-closed'); }
    createMainWindow(config.studioUrl);
    debugLog('ul:saveUrl:returning-ok');
    return { ok: true };
  } catch (e) {
    debugLog('ul:saveUrl:error', String((e && e.stack) || e));
    return { error: 'Dirección inválida' };
  }
});

app.whenReady().then(() => {
  debugLog('app:whenReady', { studioUrl: config.studioUrl || null });
  buildMenu();
  if (config.studioUrl) createMainWindow(config.studioUrl);
  else openSetup(false);

  // Primera revision poco despues de abrir, y despues cada 4 horas mientras
  // el programa quede abierto.
  setTimeout(checkForUpdates, 8000);
  setInterval(checkForUpdates, 4 * 60 * 60 * 1000);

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
