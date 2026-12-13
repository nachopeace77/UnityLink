const { ipcRenderer } = require('electron');

window.addEventListener('error', (e) => {
  try { console.error('[UL setup] window error:', e && e.message, e && e.error && e.error.stack); } catch (_) {}
});

// NOTA IMPORTANTE (diagnosticado en v1.1.6): antes este script exponia
// `window.ul.saveUrl` via contextBridge y el boton llamaba a esa funcion
// expuesta en la pagina. El registro de depuracion mostro que, aunque el
// contextBridge se exponia correctamente al cargar la ventana, para cuando
// el usuario hacia clic en "Continuar" `window.ul` ya no estaba disponible
// (sin que la pagina se hubiera recargado). En vez de depender de que ese
// puente siga vivo en el mundo aislado de la pagina, ahora el propio script
// de precarga guarda su propia referencia a `ipcRenderer` y la usa
// directamente dentro del manejador del boton. Asi no dependemos de nada
// que pueda desaparecer del lado de la pagina.

window.addEventListener('DOMContentLoaded', () => {
  console.log('[UL setup] DOMContentLoaded');
  const input = document.getElementById('url');
  const btn = document.getElementById('go');
  const err = document.getElementById('err');
  console.log('[UL setup] elementos', { input: !!input, btn: !!btn, err: !!err });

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
    console.log('[UL setup] submit() llamado');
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
      console.log('[UL setup] invocando ipcRenderer.invoke ul:saveUrl', v);
      const res = await withTimeout(ipcRenderer.invoke('ul:saveUrl', v), 6000);
      console.log('[UL setup] respuesta de saveUrl', JSON.stringify(res));
      if (res && res.error) {
        btn.disabled = false;
        err.textContent = res.error;
      }
      // Si res.ok, el proceso principal cierra esta ventana y abre el panel.
    } catch (_e) {
      console.error('[UL setup] submit() fallo:', _e && _e.message, _e && _e.stack);
      btn.disabled = false;
      err.textContent = 'No se pudo guardar la dirección. Cierra y vuelve a abrir UnityLink Studio e inténtalo de nuevo.';
    }
  };

  btn.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  console.log('[UL setup] listeners adjuntados');
});
