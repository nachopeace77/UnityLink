// Se inyecta dentro de la página real de UnityLink Studio (misma sesión/cookies).
// Avisa con una notificación nativa cuando un cliente comenta o aprueba una versión.
(function () {
  if (window.__ulNotifierStarted) return;
  window.__ulNotifierStarted = true;

  const LAST_SEEN_KEY = 'ul_desktop_last_seen';
  const POLL_MS = 30000;

  function getLastSeen() {
    const v = Number(localStorage.getItem(LAST_SEEN_KEY));
    return Number.isFinite(v) && v > 0 ? v : Date.now();
  }
  function setLastSeen(ts) {
    localStorage.setItem(LAST_SEEN_KEY, String(ts));
  }

  function notify(ev) {
    const title = ev.type === 'approved'
      ? `✓ Versión aprobada · ${ev.projectTitle}`
      : `💬 Nuevo comentario · ${ev.projectTitle}`;
    const body = ev.type === 'approved'
      ? `El cliente aprobó "${ev.trackTitle}"`
      : `${ev.from}: ${ev.text}`;
    let n;
    try { n = new Notification(title, { body, silent: false }); } catch (_) { return; }
    n.onclick = () => {
      try { window.focus(); } catch (_) {}
      location.hash = `#/p/${ev.projectId}`;
    };
  }

  async function poll() {
    try {
      const me = await (await fetch('/api/me')).json();
      if (!me || !me.admin) return; // aún no ha iniciado sesión
      const since = getLastSeen();
      const r = await fetch(`/api/admin/notifications?since=${since}`, { headers: { 'x-ul': '1' } });
      if (!r.ok) return;
      const events = await r.json();
      if (Array.isArray(events) && events.length) {
        // del más viejo al más nuevo, para que las notificaciones aparezcan en orden
        [...events].reverse().forEach(notify);
        const newest = events.reduce((m, e) => Math.max(m, e.ts), since);
        setLastSeen(newest);
      } else {
        setLastSeen(Date.now());
      }
    } catch (_) {
      // sin red por un momento: se reintenta en el próximo ciclo
    }
  }

  function start() {
    if (typeof Notification !== 'undefined' && Notification.requestPermission) {
      Notification.requestPermission().catch(() => {});
    }
    // primera lectura: no dispara notificaciones viejas, solo marca el punto de partida
    setLastSeen(Date.now());
    setInterval(poll, POLL_MS);
  }

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
