// Se inyecta junto a notifier.js dentro de la pagina real de UnityLink Studio.
// Muestra un aviso discreto abajo cuando hay una version nueva publicada, con
// un boton para actualizar con un clic (descarga en segundo plano y luego
// reinicia la app para instalar), sin que el usuario tenga que salir del
// programa ni ir a buscar el instalador.
(function () {
  if (window.__ulUpdaterStarted) return;
  window.__ulUpdaterStarted = true;
  if (!window.ulDesktop) return; // esta es la web normal, no la app de escritorio

  let bar = null;
  let state = 'idle';

  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement('div');
    bar.setAttribute('style', [
      'position:fixed', 'left:50%', 'bottom:18px', 'transform:translateX(-50%)',
      'z-index:99999', 'display:flex', 'align-items:center', 'gap:14px',
      'background:linear-gradient(180deg, rgba(20,26,38,.97), rgba(12,16,25,.97))',
      'border:1px solid #1c2433', 'border-radius:14px', 'padding:12px 16px',
      'box-shadow:0 16px 50px -12px rgba(0,0,0,.6)', 'backdrop-filter:blur(14px)',
      'font-family:Barlow, system-ui, -apple-system, sans-serif', 'color:#e8ecf5', 'font-size:13.5px',
    ].join(';'));
    document.body.appendChild(bar);
    return bar;
  }

  function render(text, btnText, onClick) {
    const el = ensureBar();
    el.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = text;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = btnText;
    btn.setAttribute('style', [
      'font:inherit', 'font-weight:600', 'letter-spacing:.04em', 'border:0', 'cursor:pointer',
      'border-radius:10px', 'padding:8px 14px', 'color:#04110e', 'white-space:nowrap',
      'background:linear-gradient(90deg,#3fa9ff,#2ef2c9)',
    ].join(';'));
    btn.onclick = onClick;
    el.appendChild(span);
    el.appendChild(btn);
  }

  window.ulDesktop.onUpdateAvailable((info) => {
    if (state !== 'idle') return;
    state = 'available';
    render('UnityLink Studio ' + info.version + ' esta disponible.', 'Actualizar', async () => {
      state = 'downloading';
      render('Descargando la actualizacion...', 'Descargando...', () => {});
      try { await window.ulDesktop.startUpdate(); } catch (_) {}
    });
  });

  window.ulDesktop.onUpdateReady(() => {
    state = 'ready';
    render('Actualizacion lista para instalar.', 'Reiniciar ahora', () => { window.ulDesktop.installUpdate(); });
  });

  window.ulDesktop.onUpdateError(() => {
    if (state === 'downloading') { state = 'idle'; if (bar) { bar.remove(); bar = null; } }
  });
})();
