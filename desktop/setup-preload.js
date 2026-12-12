const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ul', {
  saveUrl: (url) => ipcRenderer.invoke('ul:saveUrl', url),
});

window.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('url');
  const btn = document.getElementById('go');
  const err = document.getElementById('err');

  // Si por lo que sea la llamada al proceso principal nunca responde (por ejemplo,
  // un fallo puntual del puente de IPC la primera vez que se abre la app recien
  // instalada), antes el boton se quedaba "pegado" para siempre sin ningun aviso.
  // Con este timeout, si no hay respuesta en 6s mostramos un error claro en vez
  // de dejar la pantalla congelada sin explicacion.
  const withTimeout = (promise, ms) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);

  const submit = async () => {
    let v = (input.value || '').trim();
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    try {
      // eslint-disable-next-line no-new
      new URL(v);
    } catch (_) {
      err.textContent = 'Esa dirección no parece válida.';
      return;
    }
    btn.disabled = true;
    err.textContent = '';
    try {
      if (!window.ul || typeof window.ul.saveUrl !== 'function') {
        throw new Error('bridge-not-ready');
      }
      const res = await withTimeout(window.ul.saveUrl(v), 6000);
      if (res && res.error) {
        btn.disabled = false;
        err.textContent = res.error;
      }
      // Si res.ok, el proceso principal cierra esta ventana y abre el panel.
    } catch (_e) {
      btn.disabled = false;
      err.textContent = 'No se pudo guardar la dirección. Cierra y vuelve a abrir UnityLink Studio e inténtalo de nuevo.';
    }
  };

  btn.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
});
