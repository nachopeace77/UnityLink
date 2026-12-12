// Preload de la ventana principal: expone una API minima y segura (sin dar
// acceso a Node) para que la pagina real (notifier.js / updater-ui.js, que se
// inyectan en el mundo normal de la pagina) puedan hablar con el proceso
// principal y así manejar la actualizacion automatica.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ulDesktop', {
  onUpdateAvailable: (cb) => ipcRenderer.on('ul:update-available', (_e, info) => cb(info)),
  onUpdateReady: (cb) => ipcRenderer.on('ul:update-ready', () => cb()),
  onUpdateError: (cb) => ipcRenderer.on('ul:update-error', (_e, message) => cb(message)),
  startUpdate: () => ipcRenderer.invoke('ul:startUpdate'),
  installUpdate: () => ipcRenderer.invoke('ul:installUpdate'),
});
