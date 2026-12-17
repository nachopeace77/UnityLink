import { setupVolume } from './volume.js?v=20261214s';
// UnityLink Proyectos · página privada del cliente (un álbum por link)
const $ = (s) => document.querySelector(s);
const fmt = (s) => (!isFinite(s) || s < 0) ? '--:--' : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
                set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const I18N = {
  es: {
    nf_a: 'Este link', nf_b: 'no está disponible.', nf_lead: 'Puede que el estudio haya cambiado o borrado el proyecto. Pídele un link nuevo a tu ingeniero.',
    designed_by_label: 'DISEÑADO POR',
    private: 'PROYECTO PRIVADO', play_all: 'Reproducir', songs: 'canciones', song: 'canción',
    notes_title: 'COMENTARIOS PARA EL ESTUDIO', notes_on: 'Sobre', notes_sub: 'cada comentario queda marcado en el minuto exacto.',
    chat_ph: 'Ej. sube un poco la voz en el coro', name_ph: 'Tu nombre', send: 'Enviar', studio: 'Estudio',
    empty: 'Aún no hay comentarios en esta canción. Escribe lo que quieras cambiar: queda marcado en el minuto exacto.',
    lock_title: 'Descarga deshabilitada', lock_text: 'La descarga se activará de forma automática al completarse el pago correspondiente.',
    ok: 'Entendido', back: 'Volver', download: 'Descargar', locked: 'Descarga bloqueada', unlocked: 'Descarga disponible', comment_btn: 'Comentario', volume: 'Volumen', mute: 'Silenciar / activar sonido', auto_on: 'Reproducción continua: activada (pasa sola a la siguiente canción)', auto_off: 'Reproducción continua: desactivada (se detiene al terminar cada canción)', auto_toast_on: 'Reproducción continua activada', auto_toast_off: 'Reproducción continua desactivada',
    comments: 'Comentarios', reorder_hint: 'Mantené apretado el clic derecho y arrastrá para reordenar',
    need_name: 'Escribe tu nombre para comentar', sent: 'Comentario enviado al estudio',
    err: 'No se pudo enviar. Revisa tu conexión.', play_err: 'Este navegador no puede reproducir este formato.',
    versions: 'versiones', approve: 'APROBAR', approved: '✓ APROBADA', approve_sent: 'Preferencia guardada', single_version: 'MASTER',
    install_title: 'Instala UnityLink', install_body_android: 'Añádela a tu pantalla de inicio para abrir tus proyectos como una app, sin buscar el link.',
    install_body_ios: 'Toca el ícono de compartir y luego "Añadir a pantalla de inicio" para instalarla como una app.',
    install_body_generic: 'Busca "Añadir a pantalla de inicio" o "Instalar aplicación" en el menú de tu navegador.',
    install_btn: 'Instalar', install_dismiss: 'Ahora no',
  },
  en: {
    nf_a: 'This link', nf_b: 'is not available.', nf_lead: 'The studio may have changed or removed the project. Ask your engineer for a new link.',
    designed_by_label: 'DESIGNED BY',
    private: 'PRIVATE PROJECT', play_all: 'Play', songs: 'songs', song: 'song',
    notes_title: 'NOTES FOR THE STUDIO', notes_on: 'On', notes_sub: 'every comment is stamped with the exact time.',
    chat_ph: 'e.g. bring the vocal up a little in the chorus', name_ph: 'Your name', send: 'Send', studio: 'Studio',
    empty: 'No comments on this song yet. Write what you would like changed: it is stamped with the exact time.',
    lock_title: 'Download disabled', lock_text: 'The download will activate automatically once payment is completed.',
    ok: 'Got it', back: 'Back', download: 'Download', locked: 'Download locked', unlocked: 'Download available', comment_btn: 'Comment', volume: 'Volume', mute: 'Mute / unmute', auto_on: 'Continuous play: on (moves to the next song automatically)', auto_off: 'Continuous play: off (stops at the end of each song)', auto_toast_on: 'Continuous play on', auto_toast_off: 'Continuous play off',
    comments: 'Comments', reorder_hint: 'Hold the right-click and drag to reorder',
    need_name: 'Enter your name to comment', sent: 'Comment sent to the studio',
    err: 'Could not send. Check your connection.', play_err: 'This browser cannot play this format.',
    versions: 'versions', approve: 'APPROVE', approved: '✓ APPROVED', approve_sent: 'Preference saved', single_version: 'MASTER',
    install_title: 'Install UnityLink', install_body_android: 'Add it to your home screen to open your projects like an app, without searching for the link.',
    install_body_ios: 'Tap the share icon, then "Add to Home Screen" to install it as an app.',
    install_body_generic: 'Look for "Add to Home Screen" or "Install app" in your browser’s menu.',
    install_btn: 'Install', install_dismiss: 'Not now',
  },
};
let LANG = (() => { const s = store.get('ul_lang'); if (s === 'es' || s === 'en') return s; return (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en'; })();
let AUTO = store.get('ul_autoplay') === '1'; // reproducción continua (apagada por defecto)
const t = (k) => (I18N[LANG] && I18N[LANG][k]) || I18N.es[k] || k;

const token = (location.pathname.match(/\/p\/([A-Za-z0-9]{16,40})/) || [])[1];
const audio = $('#audio');
// Guardamos la referencia real al panel de comentarios UNA sola vez al
// cargar la página. Si en cambio lo buscáramos con $('#cmts') cada vez,
// dejaría de encontrarlo después de la primera vez que se reconstruye la
// lista de canciones con el panel movido adentro (renderTracks() reemplaza
// el innerHTML del <ol>, y eso destruye cualquier nodo que haya quedado
// anidado ahí) — por eso el cuadro para escribir desaparecía al cerrar y
// volver a abrir "Comentario" la segunda vez.
const cmtsEl = $('#cmts');
const S = { album: null, idx: -1, comments: [], durations: {}, cmtOpen: false };

const ICON = {
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  pause: '<path d="M7 5h4v14H7zm6 0h4v14h-4z" fill="currentColor"/>',
  dl: '<path fill="currentColor" d="M11 4h2v9.17l3.59-3.58L18 11l-6 6-6-6 1.41-1.41L11 13.17zM5 18h14v2H5z"/>',
  lock: '<path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9z"/>',
  unlock: '<path fill="currentColor" d="M12 17a2 2 0 0 0 2-2 2 2 0 0 0-2-2 2 2 0 0 0-2 2 2 2 0 0 0 2 2zm6-9h-1V6a5 5 0 0 0-9.95-.75l1.97.37A3 3 0 0 1 15 6v2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2z"/>',
  comment: '<path fill="currentColor" d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8l-4 4V5a1 1 0 0 1 1-1z"/>',
  disc: '<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M5 27 C9 41 11 60 15 60 C22 60 27 6 37 6 C46 6 51 38 59 38 C67 38 71 24 81 24 C92 24 96 28 105 27 L115 27" fill="none" stroke="#2ef2c9" stroke-width="8" stroke-linecap="round"/></svg>',
};

function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden'); $(id).classList.remove('hidden'); }
function toast(text) { const el = $('#toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); }

function applyLanguage() {
  document.documentElement.lang = LANG;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
  for (const s of document.querySelectorAll('#langBtn span')) s.classList.toggle('on', s.dataset.l === LANG);
  $('#cmtList').dataset.empty = t('empty');
  renderAuto();
  if (S.album) { renderMeta(); renderTracks(); renderComments(); }
}
$('#langBtn').addEventListener('click', () => { LANG = LANG === 'es' ? 'en' : 'es'; store.set('ul_lang', LANG); applyLanguage(); });

function dur(tr) { return S.durations[tr.id] || tr.duration || 0; }

function renderMeta() {
  const a = S.album;
  const total = a.tracks.reduce((s, x) => s + dur(x), 0);
  $('#meta').textContent = `${a.tracks.length} ${a.tracks.length === 1 ? t('song') : t('songs')}${total ? ' · ' + fmt(total) : ''}`;
}

function fmtHz(sr) { return sr ? `${(sr / 1000).toFixed(sr % 1000 ? 1 : 0)} kHz` : ''; }

// Forma de onda real de cada canción (calculada por el estudio al subir el
// archivo). Si una canción no la tiene todavía (se subió antes de esta
// función), mostramos un patrón decorativo estable en su lugar.
const wavePseudo = new Map();
function peaksFor(tr) {
  if (Array.isArray(tr.peaks) && tr.peaks.length > 4) return tr.peaks;
  if (!wavePseudo.has(tr.id)) {
    let seed = 0; for (const ch of tr.id) seed = (seed * 31 + ch.charCodeAt(0)) % 997;
    const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    wavePseudo.set(tr.id, Array.from({ length: 120 }, (_, i) => 0.15 + 0.55 * Math.abs(Math.sin(i * 0.4 + seed)) * (0.5 + rnd() * 0.5)));
  }
  return wavePseudo.get(tr.id);
}
// Remuestrea los picos a más puntos por interpolación lineal, para que la
// onda se vea densa y continua (como Samply) sin importar cuántos picos
// haya calculado el estudio al subir el archivo.
function resamplePeaks(peaks, count) {
  if (peaks.length === count) return peaks;
  const out = new Array(count);
  const last = peaks.length - 1;
  for (let i = 0; i < count; i++) {
    const t = (i / (count - 1)) * last;
    const i0 = Math.floor(t), i1 = Math.min(last, i0 + 1), f = t - i0;
    out[i] = peaks[i0] * (1 - f) + peaks[i1] * f;
  }
  return out;
}

function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
  g.fill();
}

function drawWave(canvas, peaks, ratio) {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const count = Math.max(peaks.length, Math.min(360, Math.round(w / 2)));
  const bars = resamplePeaks(peaks, count);
  const n = bars.length;
  const gap = Math.max(.5, w / n * 0.12);
  const bw = Math.max(1, w / n - gap);
  const mid = h / 2;
  const playedX = ratio * w;
  for (let i = 0; i < n; i++) {
    const x = (i / n) * w;
    const bh = Math.max(2, bars[i] * (h - 4));
    g.fillStyle = x <= playedX ? '#e8ecf5' : 'rgba(232,236,245,.26)';
    roundRect(g, x, mid - bh / 2, bw, bh, 1.5);
  }
  g.fillStyle = '#2ef2c9';
  g.fillRect(Math.max(0, Math.min(w - 2, playedX - 1)), 0, 2, h);
}

let waveRAF = null;
function scheduleWaveRedraw() {
  if (waveRAF) return;
  waveRAF = requestAnimationFrame(() => {
    waveRAF = null;
    const tr = S.album && S.album.tracks[S.idx];
    if (!tr) return;
    const d = audio.duration || dur(tr) || 0;
    drawWave($('#wave'), peaksFor(tr), d ? audio.currentTime / d : 0);
  });
}
window.addEventListener('resize', scheduleWaveRedraw);

function renderTracks() {
  const ol = $('#tracks');
  ol.innerHTML = S.album.tracks.map((tr, i) => `
    <li class="trk${i === S.idx ? ' on' : ''}${S.cmtOpen && i !== S.idx ? ' hiddenRow' : ''}" data-i="${i}" title="${t('reorder_hint')}">
      <span class="trkNum">${i === S.idx && !audio.paused ? '<svg viewBox="0 0 24 24" width="15" height="15">' + ICON.pause + '</svg>' : tr.n}</span>
      <div class="grow"><div class="tt ell">${esc(tr.title)}</div>
        <div class="sub">${[esc(tr.format || ''), fmtHz(tr.sampleRate)]
          .filter(Boolean).map((x) => `<span class="pill">${x}</span>`).join('')}</div></div>
      <div class="trkActions">
        <span class="dur">${dur(tr) ? fmt(dur(tr)) : '--:--'}</span>
        <span class="cmtWrap">
          <button class="cmtBtn${S.cmtOpen && i === S.idx ? ' on' : ''}" type="button" data-cmt="${i}" aria-label="${t('comment_btn')}">
            <svg viewBox="0 0 24 24">${ICON.comment}</svg><span class="lbl">${t('comment_btn')}</span>
          </button>
          ${tr.comments && !(S.cmtOpen && i === S.idx) ? `<span class="cmtNum" title="${t('comments')}">${tr.comments}</span>` : ''}
        </span>
        <button class="approveBtn${tr.approved ? ' approved' : ' primaryApprove'}" type="button" data-approve="${tr.id}">${tr.approved ? t('approved') : t('approve')}</button>
        <button class="iconBtn" data-dl="${i}" type="button" title="${t('download')}" aria-label="${t('download')}">
          <svg viewBox="0 0 24 24">${ICON.dl}</svg></button>
        <span class="lockBadge ${tr.locked ? 'locked' : 'unlocked'}" title="${tr.locked ? t('locked') : t('unlocked')}" aria-hidden="true">
          <svg viewBox="0 0 24 24">${tr.locked ? ICON.lock : ICON.unlock}</svg>
        </span>
      </div>
    </li>`).join('');
  placeCommentsPanel();
}

// El panel de notas no vive fijo en la página: se ancla justo debajo de la
// canción que se está escuchando, y solo cuando el cliente lo abrió con el
// botón "Comentario" de esa fila.
function placeCommentsPanel() {
  if (!S.cmtOpen || S.idx < 0) { cmtsEl.classList.add('hidden'); return; }
  const li = document.querySelector(`.trk[data-i="${S.idx}"]`);
  if (li) li.insertAdjacentElement('afterend', cmtsEl);
  cmtsEl.classList.remove('hidden');
  stickCommentsBottom();
  requestAnimationFrame(stickCommentsBottom);
}

function toggleComments(i) {
  if (i === S.idx) {
    S.cmtOpen = !S.cmtOpen;
    if (S.cmtOpen) { markCommentsRead(i); loadComments(); }
    renderTracks();
  } else {
    S.cmtOpen = true;
    markCommentsRead(i);
    select(i, false);
  }
}

// Al abrir el panel de comentarios de una canción queda "leída" para el
// cliente: apagamos el contador al toque y avisamos al backend para que no
// vuelva a aparecer hasta que llegue un mensaje nuevo.
function markCommentsRead(i) {
  const tr = S.album && S.album.tracks[i];
  if (!tr) return;
  tr.comments = 0;
  fetch(`/api/p/${token}/comments/${tr.id}/read`, { method: 'POST' }).catch(() => {});
}

// Actualiza solo el ícono de play/pausa de cada fila (sin reconstruir toda la
// lista): antes esto llamaba a renderTracks() en cada play/pausa, lo que
// volvía a armar el <ol> entero y de paso desconectaba el panel de
// comentarios (quedaba "huérfano" fuera de la página) si estaba abierto.
function setPlayIcon() {
  $('#playIco').innerHTML = audio.paused ? ICON.play : ICON.pause;
  if (!S.album) return;
  document.querySelectorAll('#tracks .trk').forEach((li) => {
    const i = Number(li.dataset.i);
    const num = li.querySelector('.trkNum');
    const tr = S.album.tracks[i];
    if (!num || !tr) return;
    num.innerHTML = i === S.idx && !audio.paused
      ? `<svg viewBox="0 0 24 24" width="15" height="15">${ICON.pause}</svg>`
      : tr.n;
  });
}

function select(i, autoplay) {
  const a = S.album;
  if (!a || !a.tracks[i]) return;
  if (i !== S.idx) {
    S.idx = i;
    audio.src = `/media/p/${token}/${a.tracks[i].id}`;
    $('#nowTitle').textContent = `${a.tracks[i].n}. ${a.tracks[i].title}`;
    $('#cmtTrack').textContent = a.tracks[i].title;
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: a.tracks[i].title, artist: a.artist || '', album: a.title,
          artwork: a.cover ? [{ src: `/media/p/${token}/cover?v=${a.coverV}`, sizes: '512x512' }] : [] });
      } catch (_) {}
    }
    loadComments();
    scheduleWaveRedraw();
  }
  if (autoplay) audio.play().catch(() => {});
  renderTracks();
}

$('#tracks').addEventListener('click', async (e) => {
  const cmtBtn = e.target.closest('[data-cmt]');
  if (cmtBtn) { e.stopPropagation(); toggleComments(Number(cmtBtn.dataset.cmt)); return; }
  const dl = e.target.closest('[data-dl]');
  if (dl) {
    const tr = S.album.tracks[Number(dl.dataset.dl)];
    if (tr.locked) { $('#lockModal').classList.remove('hidden'); return; }
    location.href = `/media/p/${token}/${tr.id}?download=1`;
    return;
  }
  const appr = e.target.closest('[data-approve]');
  if (appr) {
    e.stopPropagation();
    appr.disabled = true;
    const id = appr.dataset.approve;
    const tr = S.album.tracks.find((x) => x.id === id);
    try {
      const r = await fetch(`/api/p/${token}/approve/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ approved: !(tr && tr.approved) }) });
      if (r.ok) { S.album = await r.json(); renderTracks(); toast(t('approve_sent')); }
    } finally { appr.disabled = false; }
    return;
  }
  const li = e.target.closest('.trk');
  if (!li) return;
  const i = Number(li.dataset.i);
  if (i === S.idx) { audio.paused ? audio.play().catch(() => {}) : audio.pause(); } else select(i, true);
});
// ------------------------------------------------------------ reordenar con clic derecho
// El clic izquierdo ya se usa para reproducir una canción, así que el
// cliente reordena manteniendo apretado el clic DERECHO sobre una fila y
// arrastrando hacia arriba o abajo; al soltar, esa canción pasa al lugar
// donde quedó el cursor.
let rDrag = null; // { fromI, row }
function clearRDrag() {
  if (rDrag?.row) rDrag.row.classList.remove('dragging');
  document.querySelectorAll('#tracks .trk.dragOver').forEach((r) => r.classList.remove('dragOver'));
  document.body.style.userSelect = '';
  rDrag = null;
}
$('#tracks').addEventListener('mousedown', (e) => {
  if (e.button !== 2 || !S.album) return;
  const row = e.target.closest('.trk');
  if (!row) return;
  e.preventDefault();
  rDrag = { fromI: Number(row.dataset.i), row };
  row.classList.add('dragging');
  document.body.style.userSelect = 'none';
});
document.addEventListener('mousemove', (e) => {
  if (!rDrag) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const row = el && el.closest && el.closest('.trk');
  document.querySelectorAll('#tracks .trk.dragOver').forEach((r) => r.classList.remove('dragOver'));
  if (row && row !== rDrag.row) row.classList.add('dragOver');
});
document.addEventListener('contextmenu', (e) => { if (rDrag) e.preventDefault(); });
document.addEventListener('mouseup', async (e) => {
  if (!rDrag || e.button !== 2) return;
  const fromI = rDrag.fromI;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const overRow = el && el.closest && el.closest('.trk');
  clearRDrag();
  if (!overRow || !S.album) return;
  const toI = Number(overRow.dataset.i);
  if (toI === fromI || Number.isNaN(toI) || Number.isNaN(fromI)) return;
  const playingId = S.idx >= 0 && S.album.tracks[S.idx] ? S.album.tracks[S.idx].id : null;
  const ids = S.album.tracks.map((x) => x.id);
  ids.splice(toI, 0, ids.splice(fromI, 1)[0]);
  S.album.tracks.splice(toI, 0, S.album.tracks.splice(fromI, 1)[0]);
  if (playingId) S.idx = S.album.tracks.findIndex((x) => x.id === playingId);
  renderTracks();
  try {
    const r = await fetch(`/api/p/${token}/order`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order: ids }) });
    if (r.ok) {
      const playingId2 = S.idx >= 0 && S.album.tracks[S.idx] ? S.album.tracks[S.idx].id : null;
      S.album = await r.json();
      if (playingId2) S.idx = S.album.tracks.findIndex((x) => x.id === playingId2);
      renderTracks();
    }
  } catch (_) {}
});

$('#lockOk').addEventListener('click', () => $('#lockModal').classList.add('hidden'));
$('#lockBack')?.addEventListener('click', () => $('#lockModal').classList.add('hidden'));
$('#lockModal').addEventListener('click', (e) => { if (e.target.id === 'lockModal') $('#lockModal').classList.add('hidden'); });

$('#playAll').addEventListener('click', () => select(S.idx < 0 ? 0 : S.idx, true));
$('#playBtn').addEventListener('click', () => { if (S.idx < 0) return select(0, true); audio.paused ? audio.play().catch(() => {}) : audio.pause(); });
$('#prev').addEventListener('click', () => { if (audio.currentTime > 3) audio.currentTime = 0; else select(Math.max(0, S.idx - 1), true); });
$('#next').addEventListener('click', () => select(Math.min(S.album.tracks.length - 1, S.idx + 1), true));

setupVolume(audio, { label: t('volume'), muteLabel: t('mute') });

audio.addEventListener('play', setPlayIcon);
audio.addEventListener('pause', setPlayIcon);
// El reproductor de abajo arranca oculto: recién aparece cuando el cliente le
// da play a una cancion, y a partir de ahi queda fijo (no se vuelve a ocultar
// solo porque se puso en pausa).
audio.addEventListener('play', () => $('.bar')?.classList.remove('hidden'), { once: true });
audio.addEventListener('ended', () => { if (AUTO && S.idx < S.album.tracks.length - 1) select(S.idx + 1, true); else setPlayIcon(); });
// ------------------------------------------------------------ reproducción continua
// Apagada por defecto: al terminar una canción se detiene. Con el botón 🔁
// prendido, pasa sola a la siguiente. Se recuerda en este navegador.
function renderAuto() {
  const b = $('#autoBtn');
  if (!b) return;
  b.classList.toggle('on', AUTO);
  b.setAttribute('aria-pressed', AUTO ? 'true' : 'false');
  b.title = t(AUTO ? 'auto_on' : 'auto_off');
  b.setAttribute('aria-label', b.title);
}
$('#autoBtn').addEventListener('click', () => {
  AUTO = !AUTO;
  store.set('ul_autoplay', AUTO ? '1' : '0');
  renderAuto();
  toast(t(AUTO ? 'auto_toast_on' : 'auto_toast_off'));
});
renderAuto();

audio.addEventListener('error', () => { if (audio.src) toast(t('play_err')); });
audio.addEventListener('loadedmetadata', () => {
  const tr = S.album.tracks[S.idx];
  if (tr && isFinite(audio.duration)) { S.durations[tr.id] = audio.duration; renderMeta(); renderTracks(); renderPins(); }
  scheduleWaveRedraw();
});
audio.addEventListener('timeupdate', () => {
  const d = audio.duration || dur(S.album.tracks[S.idx] || {});
  $('#cur').textContent = fmt(audio.currentTime);
  $('#dur').textContent = fmt(d);
  $('#stamp').textContent = fmt(audio.currentTime);
  scheduleWaveRedraw();
});

// Barra de posición (ratón y dedo), sobre la forma de onda real
{
  const seek = $('#seek');
  const go = (e) => {
    const r = seek.getBoundingClientRect();
    const d = audio.duration;
    if (!d) return;
    audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * d;
    scheduleWaveRedraw();
  };
  seek.addEventListener('pointerdown', (e) => { if (S.idx < 0) return; seek.setPointerCapture(e.pointerId); go(e); seek.onpointermove = go; });
  seek.addEventListener('pointerup', () => { seek.onpointermove = null; });
}
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); $('#playBtn').click(); }
});

// Comentarios
let cmtsForTrack = null;
let cmtStick = true;
async function loadComments() {
  const tr = S.album.tracks[S.idx];
  if (!tr) return;
  const trackId = tr.id;
  // Si cambiamos de canción, sí arrancamos de cero (los comentarios viejos
  // no son de esta canción). Si es solo el refresco automático sobre la
  // misma canción, no borramos nada: eso es lo que causaba el parpadeo.
  if (cmtsForTrack !== trackId) { S.comments = []; cmtsForTrack = trackId; cmtStick = true; renderComments(); }
  try {
    const r = await fetch(`/api/p/${token}/comments/${trackId}`);
    // Ojo: entre que pedimos esto y que responde el servidor, el refresco
    // automático de cada 8s puede haber reemplazado S.album por un objeto
    // nuevo (mismos datos, otra instancia). Antes comparábamos la canción
    // por identidad de objeto y eso descartaba la respuesta aunque siguiera
    // siendo la misma canción, dejando el panel vacío para siempre. Ahora
    // comparamos por id: solo descartamos si el cliente de verdad cambió de
    // canción mientras esperábamos.
    const current = S.album && S.album.tracks[S.idx];
    if (r.ok && current && current.id === trackId) {
      const fresh = await r.json();
      if (JSON.stringify(fresh) === JSON.stringify(S.comments)) return;
      S.comments = fresh;
      renderComments();
    }
  } catch (_) {}
}

function renderPins() {
  const d = audio.duration;
  $('#pins').innerHTML = d ? S.comments.filter((c) => c.pos != null).map((c) => `<span class="pin" style="left:${Math.min(100, (c.pos / d) * 100)}%"></span>`).join('') : '';
}

function renderComments() {
  const list = $('#cmtList');
  // Si estabas leyendo mensajes viejos (scrolleado hacia arriba), no te
  // movemos de ahí; solo saltamos al final si ya estabas al final.
  // Ojo: no lo calculamos mirando la lista en este momento, porque si el panel
  // está cerrado/oculto o se acaba de mover de lugar, scrollTop vale 0 y creíamos
  // que estabas arriba (por eso al llegar un mensaje saltaba al primero).
  // Usamos una bandera que solo cambia cuando la persona scrollea de verdad.
  const atBottom = cmtStick;
  const prevScroll = list.scrollTop;
  list.innerHTML = S.comments.map((c) => `
    <div class="cm${c.role === 'studio' ? ' studio' : ''}">
      ${c.role === 'studio' ? '' /* el estudio solo responde: sin minuto ni "--:--" */
        : `<button class="t" type="button" data-pos="${c.pos ?? ''}">${c.pos != null ? fmt(c.pos) : '--:--'}</button>`}
      <div><div class="who">${esc(c.role === 'studio' ? t('studio') : c.from)}</div><div class="txt">${esc(c.text)}</div></div>
    </div>`).join('');
  list.scrollTop = atBottom ? list.scrollHeight : prevScroll;
  if (atBottom) requestAnimationFrame(stickCommentsBottom);
  renderPins();
}
// Mientras la persona no suba a leer mensajes viejos, la conversación se queda
// pegada al último mensaje (como cualquier chat).
function stickCommentsBottom() {
  const l = $('#cmtList');
  if (cmtStick && l.clientHeight > 0) l.scrollTop = l.scrollHeight;
}
$('#cmtList').addEventListener('scroll', () => {
  const l = $('#cmtList');
  if (l.clientHeight === 0) return; // oculto: el scroll no significa nada
  cmtStick = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
});
$('#cmtList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pos]');
  if (b && b.dataset.pos !== '') { audio.currentTime = Number(b.dataset.pos); audio.play().catch(() => {}); }
});

$('#cmtForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const text = f.elements.text.value.trim();
  const name = f.elements.who.value.trim();
  if (!text) return;
  if (!name) { toast(t('need_name')); f.elements.who.focus(); return; }
  if (S.idx < 0) select(0, false);
  store.set('ul_name', name);
  const tr = S.album.tracks[S.idx];
  try {
    const r = await fetch(`/api/p/${token}/comments/${tr.id}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, name, pos: audio.currentTime || 0 }) });
    if (!r.ok) throw new Error();
    S.comments.push(await r.json());
    cmtStick = true;
    renderComments();
    f.elements.text.value = '';
    toast(t('sent'));
  } catch (_) { toast(t('err')); }
});

// ------------------------------------------------------------------ Instalar como app (PWA)
// Chrome/Edge/Brave/Samsung Internet (Android) tienen su propio aviso de instalación
// (evento "beforeinstallprompt"); lo reforzamos con un banner propio. iOS Safari no
// tiene instalación automática (restricción de Apple): mostramos instrucciones guiadas.
// Cualquier otro navegador (p.ej. Firefox en Android) recibe instrucciones genéricas.
(function setupInstallBanner() {
  const KEY = 'ul_install_dismissed_at';
  const DISMISS_DAYS = 14;
  const isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  if (isStandalone) return;
  const dismissedAt = parseInt(store.get(KEY) || '0', 10);
  if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 86400000) return;
  if (!/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return; // solo tiene sentido en celular

  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) && !window.MSStream;
  let deferredPrompt = null;

  function dismiss() {
    store.set(KEY, String(Date.now()));
    const el = $('#installBanner');
    if (el) { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }
  }

  function buildBanner(bodyText, showInstallBtn) {
    if ($('#installBanner')) return;
    const el = document.createElement('div');
    el.id = 'installBanner';
    el.className = 'installBanner';
    el.innerHTML =
      '<div class="installIcon"><svg viewBox="0 0 120 64" aria-hidden="true"><path d="M5 27 C9 41 11 60 15 60 C22 60 27 6 37 6 C46 6 51 38 59 38 C67 38 71 24 81 24 C92 24 96 28 105 27 L115 27" fill="none" stroke="#2ef2c9" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
      `<div class="installBody"><div class="installTitle">${t('install_title')}</div><div class="installText">${bodyText}</div></div>` +
      `<div class="installActions">${showInstallBtn ? `<button class="btn primary small" id="installBtn" type="button">${t('install_btn')}</button>` : ''}<button class="btn ghost small" id="installDismiss" type="button">${t('install_dismiss')}</button></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    $('#installDismiss').addEventListener('click', dismiss);
    if (showInstallBtn) {
      $('#installBtn').addEventListener('click', async () => {
        if (!deferredPrompt) return dismiss();
        deferredPrompt.prompt();
        try { await deferredPrompt.userChoice; } catch (_) {}
        deferredPrompt = null;
        dismiss();
      });
    }
  }

  if (isIOS) {
    window.addEventListener('ul:albumReady', () => buildBanner(t('install_body_ios'), false), { once: true });
    return;
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });
  window.addEventListener('ul:albumReady', () => {
    // Le damos un instante a "beforeinstallprompt" (Chromium) antes de decidir
    // si mostramos el botón de instalar o, si el navegador no lo soporta
    // (Firefox, etc.), las instrucciones genéricas del menú del navegador.
    setTimeout(() => {
      if (deferredPrompt) buildBanner(t('install_body_android'), true);
      else buildBanner(t('install_body_generic'), false);
    }, 1200);
  }, { once: true });
})();

// ------------------------------------------------------------ auto-refresh
// Igual que en el panel de administrador: el proyecto se refresca solo cada
// 8s, para que una respuesta del estudio o un cambio del proyecto aparezcan
// sin recargar la página. Nunca corta la reproducción en curso ni pisa lo
// que el cliente esté escribiendo en el formulario de comentarios.
setInterval(async () => {
  try {
    if (!token || !S.album || rDrag) return;
    const active = document.activeElement;
    const editing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
    if (editing) return;
    const r = await fetch(`/api/p/${token}`);
    if (!r.ok) return;
    const fresh = await r.json();
    // Puede que justo te hayas puesto a escribir un comentario mientras
    // esperábamos la respuesta del servidor: lo chequeamos de nuevo antes de
    // redibujar, para no sacarte el cursor del cuadro de texto.
    const active2 = document.activeElement;
    if (active2 && (active2.tagName === 'INPUT' || active2.tagName === 'TEXTAREA')) return;
    // Si no cambió nada, no volvemos a dibujar: evita el parpadeo de
    // reconstruir la lista de canciones cada 8s sin necesidad. Igual
    // reintentamos los comentarios por separado (loadComments tiene su
    // propio chequeo de "no cambió nada" y no parpadea): si una vuelta
    // anterior perdió la respuesta por una carrera con este mismo refresco,
    // esto la recupera sola dentro de los próximos 8s.
    if (JSON.stringify(fresh) === JSON.stringify(S.album)) {
      if (S.cmtOpen && S.idx >= 0) loadComments();
      return;
    }
    // si cambió el orden de las canciones (acá o desde el estudio), seguimos
    // apuntando a la misma canción que estaba sonando, no a su índice viejo
    const playingId = S.idx >= 0 && S.album.tracks[S.idx] ? S.album.tracks[S.idx].id : null;
    S.album = fresh;
    if (playingId) { const ni = S.album.tracks.findIndex((x) => x.id === playingId); if (ni >= 0) S.idx = ni; }
    $('#title').textContent = fresh.title;
    $('#artist').textContent = fresh.artist || '';
    $('#cover').innerHTML = fresh.cover ? `<img class="cover" alt="" src="/media/p/${token}/cover?v=${fresh.coverV}">` : ICON.disc;
    $('#barCover').style.backgroundImage = fresh.cover ? `url(/media/p/${token}/cover?v=${fresh.coverV})` : '';
    renderMeta();
    renderTracks();
    if (S.cmtOpen && S.idx >= 0) loadComments();
  } catch (_) {}
}, 8000);

async function boot() {
  applyLanguage();
  $('#cmtForm').elements.who.value = store.get('ul_name') || '';
  if (!token) return show('#missing');
  try {
    const r = await fetch(`/api/p/${token}`);
    if (!r.ok) return show('#missing');
    S.album = await r.json();
  } catch (_) { return show('#missing'); }
  const a = S.album;
  document.title = `${a.title}${a.artist ? ' · ' + a.artist : ''} · UnityLink`;
  $('#title').textContent = a.title;
  $('#artist').textContent = a.artist || '';
  $('#cover').innerHTML = a.cover ? `<img class="cover" alt="" src="/media/p/${token}/cover?v=${a.coverV}">` : ICON.disc;
  $('#barCover').style.backgroundImage = a.cover ? `url(/media/p/${token}/cover?v=${a.coverV})` : '';
  renderMeta();
  renderTracks();
  show('#album');
  if (a.tracks.length) select(0, false);
  window.dispatchEvent(new Event('ul:albumReady'));
}
boot();
