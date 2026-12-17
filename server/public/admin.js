import { setupVolume } from './volume.js?v=20261214s';
// UnityLink Studio · panel privado del estudio (proyectos, masters, links, candados, comentarios)
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => (!isFinite(s) || s <= 0) ? '--:--' : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const mb = (b) => b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(1)} MB`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
                set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
const PART = 10 * 1024 * 1024;
const FREE_BYTES = 10 * 1e9;

const I18N = {
  es: {
    logout: 'Salir', login_a: 'Panel del', login_b: 'estudio.', password: 'Contraseña', enter: 'Entrar', designed_by_label: 'DISEÑADO POR',
    login_lead: 'Solo tú entras aquí. Tus clientes nunca ven esta página: cada uno recibe el link privado de su proyecto.',
    bad_pw: 'Contraseña incorrecta.', no_pw: 'Falta configurar la contraseña del panel en Cloudflare (ADMIN_PASSWORD).',
    studio_eyebrow: 'UNITYLINK STUDIO', projects: 'Proyectos', new_project: 'Nuevo proyecto', back: '← PROYECTOS',
    album_name: 'Nombre del álbum o canción', artist: 'Artista', lock_new: 'Bloquear descargas (pago pendiente)', create: 'Crear proyecto',
    change_cover: 'CAMBIAR PORTADA', private_link: 'Link privado del cliente', copy: 'Copiar', open: 'Abrir', new_link: 'Cambiar link',
    tracklist: 'TRACKLIST', drop_a: 'Sube tus masters exportados',
    drop_b: 'Arrastra aquí o toca para elegir · WAV, AIFF, FLAC, MP3, M4A · cada archivo se verifica bloque a bloque',
    delete_project: 'Borrar proyecto', songs: 'canciones', song: 'canción', open_dl: 'descargas libres', locked_dl: 'descargas bloqueadas',
    lock_all_on: '<b>Descargas bloqueadas</b> en todo el proyecto', lock_all_off: 'Descargas libres (puedes bloquear canción por canción)',
    free: 'LIBRE', lockd: 'BLOQUEADA', by_project: 'BLOQUEADA (PROYECTO)', verified: 'VERIFICADO', comments: 'Comentarios', reply: 'Responder al cliente…',
    send: 'Enviar', no_comments: 'Sin comentarios todavía.', copied: 'Link copiado. Envíalo a tu cliente.',
    confirm_link: '¿Cambiar el link? El link anterior dejará de funcionar y tendrás que enviar el nuevo a tu cliente.',
    confirm_del: '¿Borrar el proyecto completo con todas sus canciones y comentarios? No se puede deshacer.',
    confirm_track: '¿Borrar esta canción y sus comentarios? No se puede deshacer.', saved: 'Guardado',
    hashing: 'Preparando verificación…', uploading: 'Subiendo', checking: 'Verificando…', done: 'Subido y verificado', failed: 'Error',
    retry: 'reintentando', bad_type: 'Formato no admitido', mismatch: 'Un bloque llegó dañado y se reenvió', usage: 'de 10 GB gratis usados',
    up: 'Subir', down: 'Bajar', del: 'Borrar', dl: 'Descargar', listen: 'Escuchar', volume: 'Volumen', mute: 'Silenciar / activar sonido', lufs_tip: 'Loudness integrada (LUFS-I, ITU-R BS.1770 / EBU R128)', lufs_measuring: 'midiendo LUFS…', auto_on: 'Reproducción continua: activada (pasa sola a la siguiente canción)', auto_off: 'Reproducción continua: desactivada (se detiene al terminar cada canción)', auto_toast_on: 'Reproducción continua activada', auto_toast_off: 'Reproducción continua desactivada', leave: 'Hay subidas en curso. ¿Salir igual?',
    reorder: 'Arrastra para reordenar',
    cover_err: 'La portada debe ser JPG, PNG o WEBP de menos de 8 MB.', approved_by_client: 'Aprobada por el cliente',
    dl_nav: 'Descargas', dl_eyebrow: 'SOLO PARA TI', dl_title: 'Descargas',
    dl_lead: 'Estos links son permanentes: siempre apuntan a la última versión compilada, aunque la actualices más adelante.',
    dl_plugin: 'Plugin (VST3 · AU · Standalone)', dl_desktop: 'Panel de escritorio',
    dl_hint: 'Si el repositorio de GitHub es privado, te pedirá iniciar sesión con tu cuenta antes de dejarte descargar.',
  },
  en: {
    logout: 'Log out', login_a: 'Studio', login_b: 'panel.', password: 'Password', enter: 'Enter', designed_by_label: 'DESIGNED BY',
    login_lead: 'Only you come in here. Your clients never see this page: each one gets the private link to their project.',
    bad_pw: 'Wrong password.', no_pw: 'The panel password is not set in Cloudflare yet (ADMIN_PASSWORD).',
    studio_eyebrow: 'UNITYLINK STUDIO', projects: 'Projects', new_project: 'New project', back: '← PROJECTS',
    album_name: 'Album or song name', artist: 'Artist', lock_new: 'Lock downloads (payment pending)', create: 'Create project',
    change_cover: 'CHANGE COVER', private_link: 'Client private link', copy: 'Copy', open: 'Open', new_link: 'Change link',
    tracklist: 'TRACKLIST', drop_a: 'Upload your exported masters',
    drop_b: 'Drop here or tap to choose · WAV, AIFF, FLAC, MP3, M4A · every file is verified block by block',
    delete_project: 'Delete project', songs: 'songs', song: 'song', open_dl: 'downloads open', locked_dl: 'downloads locked',
    lock_all_on: '<b>Downloads locked</b> for the whole project', lock_all_off: 'Downloads open (you can lock song by song)',
    free: 'OPEN', lockd: 'LOCKED', by_project: 'LOCKED (PROJECT)', verified: 'VERIFIED', comments: 'Comments', reply: 'Reply to your client…',
    send: 'Send', no_comments: 'No comments yet.', copied: 'Link copied. Send it to your client.',
    confirm_link: 'Change the link? The old link will stop working and you will need to send the new one to your client.',
    confirm_del: 'Delete the whole project with all its songs and comments? This cannot be undone.',
    confirm_track: 'Delete this song and its comments? This cannot be undone.', saved: 'Saved',
    hashing: 'Preparing verification…', uploading: 'Uploading', checking: 'Verifying…', done: 'Uploaded and verified', failed: 'Error',
    retry: 'retrying', bad_type: 'Unsupported format', mismatch: 'A block arrived damaged and was re-sent', usage: 'of 10 GB free used',
    up: 'Move up', down: 'Move down', del: 'Delete', dl: 'Download', listen: 'Listen', volume: 'Volume', mute: 'Mute / unmute', lufs_tip: 'Integrated loudness (LUFS-I, ITU-R BS.1770 / EBU R128)', lufs_measuring: 'measuring LUFS…', auto_on: 'Continuous play: on (moves to the next song automatically)', auto_off: 'Continuous play: off (stops at the end of each song)', auto_toast_on: 'Continuous play on', auto_toast_off: 'Continuous play off', leave: 'Uploads are in progress. Leave anyway?',
    reorder: 'Drag to reorder',
    cover_err: 'The cover must be a JPG, PNG or WEBP under 8 MB.', approved_by_client: 'Approved by client',
    dl_nav: 'Downloads', dl_eyebrow: 'JUST FOR YOU', dl_title: 'Downloads',
    dl_lead: 'These links are permanent: they always point to the latest build, even after you update it later on.',
    dl_plugin: 'Plugin (VST3 · AU · Standalone)', dl_desktop: 'Desktop panel',
    dl_hint: 'If the GitHub repository is private, it will ask you to sign in before letting you download.',
  },
};
let LANG = (() => { const s = store.get('ul_lang'); if (s === 'es' || s === 'en') return s; return (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en'; })();
let AUTO = store.get('ul_autoplay') === '1'; // reproducción continua (apagada por defecto)
const t = (k) => (I18N[LANG] && I18N[LANG][k]) || I18N.es[k] || k;

const S = { projects: [], p: null, open: {}, uploading: 0, playing: null, comments: {} };
let dragId = null; // id de la canción que se está arrastrando para reordenar
const audio = new Audio();
audio.preload = 'metadata';
const ICON = {
  disc: '<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M5 27 C9 41 11 60 15 60 C22 60 27 6 37 6 C46 6 51 38 59 38 C67 38 71 24 81 24 C92 24 96 28 105 27 L115 27" fill="none" stroke="#2ef2c9" stroke-width="8" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="m12 8-6 6 1.4 1.4 4.6-4.6 4.6 4.6L18 14z"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="m12 16 6-6-1.4-1.4-4.6 4.6-4.6-4.6L6 10z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4zm-3 6h12l-1 12H7z"/></svg>',
  dl: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M11 4h2v9.17l3.59-3.58L18 11l-6 6-6-6 1.41-1.41L11 13.17zM5 18h14v2H5z"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 4h16v12H7l-3 3zm2 2v8.2l.2-.2H18V6z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9z"/></svg>',
  unlock: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5h2a3 3 0 0 1 6 0v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm6 0h4v14h-4z" fill="currentColor"/></svg>',
  gauge: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3a9 9 0 0 0-9 9c0 2.4.98 4.58 2.56 6.15l1.41-1.41A6.98 6.98 0 0 1 5 12a7 7 0 0 1 14 0 6.98 6.98 0 0 1-1.97 4.74l1.41 1.41A9 9 0 0 0 12 3zm-.5 4v5.5l4 2.4-.75 1.23-4.75-2.86V7z"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.6" fill="currentColor"/><circle cx="9" cy="12" r="1.6" fill="currentColor"/><circle cx="9" cy="18" r="1.6" fill="currentColor"/><circle cx="15" cy="6" r="1.6" fill="currentColor"/><circle cx="15" cy="12" r="1.6" fill="currentColor"/><circle cx="15" cy="18" r="1.6" fill="currentColor"/></svg>',
};

function show(id) {
  // Solo volvemos arriba si de verdad cambiamos de pantalla. Si ya estamos en
  // ella (p.ej. al terminar de subir una canción se recarga el proyecto), no
  // movemos el scroll: antes la página saltaba sola al inicio.
  const yaVisible = !$(id).classList.contains('hidden');
  for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden');
  $(id).classList.remove('hidden');
  if (!yaVisible) window.scrollTo(0, 0);
}
function toast(text) { const el = $('#toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); }

async function api(path, opts = {}) {
  const headers = { 'x-ul': '1', ...(opts.headers || {}) };
  let body = opts.body;
  if (body && !(body instanceof Blob) && !(body instanceof ArrayBuffer) && typeof body !== 'string') { body = JSON.stringify(body); headers['content-type'] = 'application/json'; }
  const r = await fetch(path, { ...opts, headers, body });
  if (r.status === 401 && path.startsWith('/api/admin')) { show('#login'); throw new Error('unauthorized'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || r.status); e.data = data; e.status = r.status; throw e; }
  return data;
}

function applyLanguage() {
  document.documentElement.lang = LANG;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const s of document.querySelectorAll('#langBtn span')) s.classList.toggle('on', s.dataset.l === LANG);
  renderAuto();
  if (!$('#list').classList.contains('hidden')) renderList();
  if (S.p && !$('#project').classList.contains('hidden')) renderProject();
}
$('#langBtn').addEventListener('click', () => { LANG = LANG === 'es' ? 'en' : 'es'; store.set('ul_lang', LANG); applyLanguage(); });

// ------------------------------------------------------------ acceso
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#loginErr').classList.add('hidden');
  try {
    await api('/api/login', { method: 'POST', body: { password: $('#pw').value } });
    $('#pw').value = '';
    $('#logout').classList.remove('hidden');
    $('#downloadsBtn').classList.remove('hidden');
    route();
  } catch (err) {
    $('#loginErr').textContent = err.status === 503 ? t('no_pw') : t('bad_pw');
    $('#loginErr').classList.remove('hidden');
  }
});
$('#logout').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); location.hash = ''; show('#login'); $('#logout').classList.add('hidden'); $('#downloadsBtn').classList.add('hidden'); });

// ------------------------------------------------------------ navegación
function stopPlayer() { audio.pause(); S.playing = null; $('#playerBar')?.classList.add('hidden'); }

function route() {
  const h = location.hash;
  const m = /^#\/p\/([A-Za-z0-9]+)/.exec(h);
  if (m) return openProject(m[1]);
  stopPlayer();
  if (h === '#/new') { $('#createForm').reset(); show('#create'); $('#createForm').elements.title.focus(); return; }
  if (h === '#/downloads') { show('#downloads'); return; }
  loadList();
}
window.addEventListener('hashchange', route);
$('#downloadsBtn').addEventListener('click', () => { location.hash = '#/downloads'; });
for (const b of document.querySelectorAll('.back')) b.addEventListener('click', (e) => { e.preventDefault(); location.hash = '#/'; });
window.addEventListener('beforeunload', (e) => { if (S.uploading > 0) { e.preventDefault(); e.returnValue = t('leave'); } });

// ------------------------------------------------------------ lista
async function loadList() {
  S.projects = await api('/api/admin/projects');
  renderList();
  show('#list');
}

function coverHtml(p, cls = 'cover') {
  return p.cover ? `<img class="${cls}" alt="" src="/media/admin/${p.id}/cover?v=${p.coverV}">` : `<div class="${cls}">${ICON.disc}</div>`;
}

function renderList() {
  const used = S.projects.reduce((s, p) => s + p.size, 0);
  $('#usage').textContent = `${mb(used)} ${t('usage')}`;
  $('#grid').innerHTML = `<button class="newCard" id="newBtn" type="button">${ICON.plus}<span>${t('new_project')}</span></button>` +
    S.projects.map((p) => `
      <div class="pcard card" data-id="${p.id}">
        ${p.comments ? `<span class="cmtBadge" title="${t('comments')}">${ICON.chat}${p.comments}</span>` : ''}
        ${coverHtml(p)}
        <div class="tt ell">${esc(p.title)}</div>
        <div class="sub ell">${esc(p.artist || '—')} · ${p.tracks} ${p.tracks === 1 ? t('song') : t('songs')}</div>
        <span class="chip${p.locked || p.lockedTracks ? ' lock' : ''}">${p.locked ? t('locked_dl') : p.lockedTracks ? `${p.lockedTracks} ${t('lockd').toLowerCase()}` : t('open_dl')}</span>
      </div>`).join('');
  $('#newBtn').addEventListener('click', () => { location.hash = '#/new'; });
  for (const c of document.querySelectorAll('.pcard')) c.addEventListener('click', () => { location.hash = `#/p/${c.dataset.id}`; });
}

$('#createForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const p = await api('/api/admin/projects', { method: 'POST', body: { title: f.elements.title.value, artist: f.elements.artist.value, locked: f.elements.locked.checked } });
  location.hash = `#/p/${p.id}`;
});

// ------------------------------------------------------------ proyecto
async function openProject(id) {
  if (!S.p || S.p.id !== id) { S.open = {}; S.comments = {}; stopPlayer(); }
  S.p = await api(`/api/admin/projects/${id}`);
  renderProject();
  show('#project');
  remeasureLufs();
}

function link() { return `${location.origin}/p/${S.p.token}`; }

function renderProject() {
  const p = S.p;
  $('#pTitle').textContent = p.title;
  $('#pCover').outerHTML = p.cover ? `<img class="cover" id="pCover" alt="" src="/media/admin/${p.id}/cover?v=${p.coverV}">` : `<div class="cover" id="pCover">${ICON.disc}</div>`;
  if (document.activeElement !== $('#fTitle')) $('#fTitle').value = p.title;
  if (document.activeElement !== $('#fArtist')) $('#fArtist').value = p.artist || '';
  $('#fLink').value = link();
  $('#openLink').href = link();
  $('#fLocked').checked = p.locked;
  $('#lockLbl').innerHTML = p.locked ? t('lock_all_on') : t('lock_all_off');
  const total = p.tracks.reduce((s, x) => s + (x.duration || 0), 0);
  $('#pStats').textContent = `${p.tracks.length} ${p.tracks.length === 1 ? t('song') : t('songs')} · ${fmt(total)} · ${mb(p.tracks.reduce((s, x) => s + x.size, 0))}`;
  renderTracks();
  paintBarCover();
}

function fmtHz(sr) { return sr ? `${(sr / 1000).toFixed(sr % 1000 ? 1 : 0)} kHz` : ''; }

// LUFS integrados (como la columna "LUFS - I" de Samply), al lado del peso.
// Solo mostramos valores medidos con el método actual; si la canción se
// subió con la medición vieja, se recalcula sola en segundo plano.
function lufsPill(tr) {
  if (tr.lufsV === LUFS_V && Number.isFinite(tr.lufs) && tr.lufs > -70)
    return `<span class="pill lufsPill" data-lufs="${tr.id}" title="${t('lufs_tip')}">${tr.lufs.toFixed(1)} LUFS</span>`;
  if (lufsBusy === tr.id) return `<span class="pill lufsPill busy" data-lufs="${tr.id}" title="${t('lufs_tip')}">${t('lufs_measuring')}</span>`;
  return `<span class="lufsSlot" data-lufs="${tr.id}" hidden></span>`;
}
// Cambia solo la pastilla de LUFS de una canción, sin reconstruir la lista
// (reconstruirla era lo que causaba parpadeos).
function refreshLufsPill(id) {
  const el = document.querySelector(`[data-lufs="${id}"]`);
  const tr = S.p && S.p.tracks.find((x) => x.id === id);
  if (el && tr) el.outerHTML = lufsPill(tr);
}

let lufsBusy = null;            // canción que se está midiendo ahora
const lufsTried = new Set();    // no reintentar en esta sesión si falló
async function remeasureLufs() {
  if (lufsBusy || !S.p) return;
  const pid = S.p.id;
  const tr = S.p.tracks.find((x) => x.lufsV !== LUFS_V && !lufsTried.has(x.id));
  if (!tr || S.uploading > 0) return;
  lufsBusy = tr.id;
  lufsTried.add(tr.id);
  refreshLufsPill(tr.id);
  try {
    const r = await fetch(`/media/admin/${pid}/${tr.id}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('media');
    const a = await analyzeAudio(await r.blob());
    if (Number.isFinite(a.lufs) && a.lufs > -100) {
      const lufs = Math.round(a.lufs * 10) / 10;
      await api(`/api/admin/projects/${pid}`, { method: 'PATCH', body: { tracks: { [tr.id]: { lufs, lufsV: LUFS_V } } } });
      const local = S.p && S.p.id === pid && S.p.tracks.find((x) => x.id === tr.id);
      if (local) { local.lufs = lufs; local.lufsV = LUFS_V; }
    }
  } catch (_) {}
  lufsBusy = null;
  if (S.p && S.p.id === pid && !$('#project').classList.contains('hidden')) { refreshLufsPill(tr.id); remeasureLufs(); }
}

function renderTracks() {
  const p = S.p;
  const counts = p.commentCounts || {};
  // Antes de reconstruir, guardamos el scroll y lo escrito (y el foco) de
  // cada cuadro de comentarios abierto, para dejarlos exactamente igual.
  const keep = {};
  for (const id of Object.keys(S.open)) {
    const box = document.querySelector(`[data-com="${id}"]`);
    if (!box) continue;
    const list = box.querySelector('.cmtList');
    const input = box.querySelector('input[name="text"]');
    keep[id] = {
      scroll: list ? list.scrollTop : 0,
      atBottom: list ? list.scrollHeight - list.scrollTop - list.clientHeight < 24 : true,
      text: input ? input.value : '',
      focused: input && document.activeElement === input,
    };
  }
  $('#tList').innerHTML = p.tracks.map((tr, i) => {
    const eff = p.locked || tr.locked;
    const pills = [
      `<span class="pill">${fmt(tr.duration)}</span>`,
      `<span class="pill">${esc(tr.format)}</span>`,
      fmtHz(tr.sampleRate) ? `<span class="pill">${fmtHz(tr.sampleRate)}</span>` : '',
      `<span class="pill">${mb(tr.size)}</span>`,
      lufsPill(tr),
      `<span class="pill ok" title="${t('verified')}">✓</span>`,
      tr.approved ? `<span class="pill approvedPill">✓ ${t('approved_by_client')}</span>` : '',
    ].filter(Boolean).join('');
    const playingHere = S.playing === tr.id && !audio.paused;
    return `
    <div class="atrk${dragId === tr.id ? ' dragging' : ''}" data-id="${tr.id}">
      <div class="numWrap">
        <span class="dragHandle" draggable="true" data-drag="${tr.id}" title="${t('reorder')}" aria-label="${t('reorder')}">${ICON.grip}</span>
        <button class="n playNum" data-act="play" type="button" title="${t('listen')}">${playingHere ? ICON.pause.replace('<svg', '<svg width="15" height="15"') : i + 1}</button>
      </div>
      <div class="grow">
        <input class="title" value="${esc(tr.title)}" data-act="title" maxlength="160">
        <div class="aMeta">${pills}</div>
      </div>
      <div class="tools">
        <button class="lockBadge ${eff ? 'locked' : 'unlocked'}" data-act="lock" type="button" ${p.locked ? 'disabled' : ''}
          title="${p.locked ? t('by_project').replace(/<[^>]+>/g, '') : tr.locked ? t('lockd') : t('free')}">${eff ? ICON.lock : ICON.unlock}</button>
        <span class="cmtWrap">
          <button class="iconBtn" data-act="chat" type="button" title="${t('comments')}">${ICON.chat}</button>
          ${counts[tr.id] && !S.open[tr.id] ? `<span class="cmtNum" title="${t('comments')}">${counts[tr.id]}</span>` : ''}
        </span>
        <a class="iconBtn" href="/media/admin/${p.id}/${tr.id}?download=1" title="${t('dl')}">${ICON.dl}</a>
        <button class="iconBtn danger" data-act="del" type="button" title="${t('del')}">${ICON.trash}</button>
      </div>
      ${S.open[tr.id] ? `<div class="comBox" data-com="${tr.id}"><div class="cmtList" data-empty="${t('no_comments')}"></div>
        <form class="cmtForm"><input name="text" maxlength="1000" placeholder="${t('reply')}" autocomplete="off"><button class="btn primary small" type="submit">${t('send')}</button></form></div>` : ''}
    </div>`;
  }).join('');
  // Los cuadros de comentarios abiertos se llenan AL TOQUE con lo que ya
  // teníamos (antes quedaban vacíos hasta que respondía el servidor: ese era
  // el parpadeo al cambiar de canción). Después se refresca en segundo plano.
  for (const id of Object.keys(S.open)) {
    const box = document.querySelector(`[data-com="${id}"]`);
    if (!box) continue;
    const list = box.querySelector('.cmtList');
    const k = keep[id];
    if (S.comments[id] && list) {
      list.innerHTML = commentsHtml(S.comments[id]);
      list.scrollTop = !k || k.atBottom ? list.scrollHeight : k.scroll;
    }
    const input = box.querySelector('input[name="text"]');
    if (input && k) {
      input.value = k.text;
      if (k.focused) { input.focus(); input.setSelectionRange(k.text.length, k.text.length); }
    }
    loadComments(id);
  }
}

// Actualiza solo el ícono de play/pausa de cada fila, sin reconstruir la
// lista entera (reconstruirla en cada play/pausa era otra fuente de parpadeo).
function updatePlayNums() {
  if (!S.p) return;
  document.querySelectorAll('#tList .atrk').forEach((row) => {
    const btn = row.querySelector('.playNum');
    if (!btn) return;
    const i = S.p.tracks.findIndex((x) => x.id === row.dataset.id);
    const playingHere = S.playing === row.dataset.id && !audio.paused;
    const html = playingHere ? ICON.pause.replace('<svg', '<svg width="15" height="15"') : String(i + 1);
    if (btn.innerHTML !== html) btn.innerHTML = html;
  });
}

function commentsHtml(list) {
  return list.map((c) => `
    <div class="cm${c.role === 'studio' ? ' studio' : ''}">
      ${c.role === 'studio' ? '' /* el estudio solo responde: sin minuto ni "--:--" */
        : `<button class="t" type="button" data-pos="${c.pos ?? ''}">${c.pos != null ? fmt(c.pos) : '--:--'}</button>`}
      <div><div class="who">${esc(c.from)}</div><div class="txt">${esc(c.text)}</div></div>
      <button class="x" type="button" data-cdel="${c.id}" aria-label="${t('del')}">×</button></div>`).join('');
}

async function patch(body, quiet) {
  const p = await api(`/api/admin/projects/${S.p.id}`, { method: 'PATCH', body });
  S.p = { ...p, commentCounts: S.p.commentCounts };
  renderProject();
  if (!quiet) toast(t('saved'));
}

$('#fTitle').addEventListener('change', (e) => patch({ title: e.target.value }));
$('#fArtist').addEventListener('change', (e) => patch({ artist: e.target.value }));
$('#fLocked').addEventListener('change', (e) => patch({ locked: e.target.checked }));
$('#copyLink').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link()); } catch (_) { $('#fLink').select(); document.execCommand('copy'); } toast(t('copied')); });
$('#newLink').addEventListener('click', async () => {
  if (!confirm(t('confirm_link'))) return;
  S.p = { ...(await api(`/api/admin/projects/${S.p.id}/token`, { method: 'POST' })), commentCounts: S.p.commentCounts };
  renderProject();
  toast(t('saved'));
});
$('#delProject').addEventListener('click', async () => {
  if (!confirm(t('confirm_del'))) return;
  await api(`/api/admin/projects/${S.p.id}`, { method: 'DELETE' });
  S.p = null;
  location.hash = '#/';
});
$('#coverFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 8 * 1024 * 1024) return toast(t('cover_err'));
  const r = await api(`/api/admin/projects/${S.p.id}/cover`, { method: 'PUT', body: f, headers: { 'content-type': f.type } });
  S.p.cover = true; S.p.coverV = r.coverV;
  renderProject();
  toast(t('saved'));
});

// ------------------------------------------------------------ reproductor (estilo Samply: forma de onda real + marcas de comentarios)
function renderPins() {
  const pins = $('#pins');
  if (!pins) return;
  const d = audio.duration;
  const list = S.comments[S.playing] || [];
  pins.innerHTML = d ? list.filter((c) => c.pos != null).map((c) => `<span class="pin" style="left:${Math.min(100, (c.pos / d) * 100)}%"></span>`).join('') : '';
}
audio.addEventListener('loadedmetadata', renderPins);

// Si una canción todavía no tiene forma de onda real guardada (se subió antes de
// esta función), mostramos un patrón decorativo estable en su lugar, igual que
// antes, para que la barra nunca se vea vacía.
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

// Forma de onda densa y continua, con línea de posición, igual a la que ya
// usa el panel del cliente (estilo Samply): resamplea los picos a barras
// finas y pegadas en vez de las barras separadas de antes.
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
    const tr = S.p && S.p.tracks.find((x) => x.id === S.playing);
    if (!tr) return;
    const d = audio.duration || tr.duration || 0;
    drawWave($('#wave'), peaksFor(tr), d ? audio.currentTime / d : 0);
  });
}
window.addEventListener('resize', scheduleWaveRedraw);

function playTrack(id) {
  const tr = S.p.tracks.find((x) => x.id === id);
  if (!tr) return;
  if (S.playing === id) { audio.paused ? audio.play().catch(() => {}) : audio.pause(); return; }
  S.playing = id;
  audio.src = `/media/admin/${S.p.id}/${id}`;
  $('#nowTitle').textContent = `${S.p.tracks.indexOf(tr) + 1}. ${tr.title}`;
  paintBarCover();
  $('#playerBar').classList.remove('hidden');
  paintTimes();
  $('#pins').innerHTML = '';
  audio.play().catch(() => {});
  updatePlayNums();
  scheduleWaveRedraw();
  if (!S.comments[id]) loadComments(id); else renderPins();
}
function setPlayIcon() { $('#playIco').innerHTML = audio.paused ? '<path d="M8 5v14l11-7z" fill="currentColor"/>' : '<path d="M7 5h4v14H7zm6 0h4v14h-4z" fill="currentColor"/>'; updatePlayNums(); }
audio.addEventListener('play', setPlayIcon);
audio.addEventListener('pause', setPlayIcon);
setupVolume(audio, { label: t('volume'), muteLabel: t('mute') });
// Portada del proyecto en la barra del reproductor (igual que en el cliente)
function paintBarCover() {
  const c = $('#barCover');
  if (c && S.p) c.style.backgroundImage = S.p.cover ? `url(/media/admin/${S.p.id}/cover?v=${S.p.coverV})` : '';
}
audio.addEventListener('ended', () => {
  const ids = S.p.tracks.map((x) => x.id);
  const i = ids.indexOf(S.playing);
  if (AUTO && i > -1 && i < ids.length - 1) playTrack(ids[i + 1]); else setPlayIcon();
});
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

// Tiempos de la barra (igual que en el cliente): si el audio todavía no
// cargó su duración, usamos la que quedó guardada al subir la canción.
function paintTimes() {
  const tr = S.p && S.p.tracks.find((x) => x.id === S.playing);
  const d = (isFinite(audio.duration) && audio.duration) || (tr && tr.duration) || 0;
  $('#cur').textContent = fmt(audio.currentTime) === '--:--' ? '00:00' : fmt(audio.currentTime);
  $('#dur').textContent = fmt(d);
}
audio.addEventListener('timeupdate', () => { paintTimes(); scheduleWaveRedraw(); });
audio.addEventListener('loadedmetadata', paintTimes);
$('#playBtn').addEventListener('click', () => { if (S.playing) audio.paused ? audio.play().catch(() => {}) : audio.pause(); });
$('#prev').addEventListener('click', () => {
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  const ids = S.p.tracks.map((x) => x.id);
  const i = ids.indexOf(S.playing);
  if (i > 0) playTrack(ids[i - 1]);
});
$('#next').addEventListener('click', () => {
  const ids = S.p.tracks.map((x) => x.id);
  const i = ids.indexOf(S.playing);
  if (i > -1 && i < ids.length - 1) playTrack(ids[i + 1]);
});
{
  const seek = $('#seek');
  const go = (e) => {
    const r = seek.getBoundingClientRect();
    const d = audio.duration;
    if (!d) return;
    audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * d;
    scheduleWaveRedraw();
  };
  seek.addEventListener('pointerdown', (e) => { if (!S.playing) return; seek.setPointerCapture(e.pointerId); go(e); seek.onpointermove = go; });
  seek.addEventListener('pointerup', () => { seek.onpointermove = null; });
}

$('#tList').addEventListener('click', async (e) => {
  const posBtn = e.target.closest('[data-pos]');
  if (posBtn) {
    if (posBtn.dataset.pos === '') return;
    const trackId = posBtn.closest('[data-com]').dataset.com;
    if (S.playing !== trackId) playTrack(trackId);
    audio.currentTime = Number(posBtn.dataset.pos);
    audio.play().catch(() => {});
    return;
  }
  const row = e.target.closest('.atrk');
  const b = e.target.closest('[data-act]');
  if (!b || b.tagName === 'INPUT') {
    // Clic en cualquier parte de la fila que no sea el título (se edita
    // normalmente, como cualquier campo de texto) ni el panel de comentarios
    // abierto: reproduce esa canción, y si ya se está reproduciendo, la pausa.
    const isTitleClick = b && b.tagName === 'INPUT';
    if (!isTitleClick && row && !e.target.closest('[data-com]') && !e.target.closest('[data-drag]')) playTrack(row.dataset.id);
    return;
  }
  const id = row.dataset.id;
  const ids = S.p.tracks.map((x) => x.id);
  const i = ids.indexOf(id);
  const act = b.dataset.act;
  if (act === 'play') return playTrack(id);
  if (act === 'lock') return patch({ tracks: { [id]: { locked: !S.p.tracks[i].locked } } });
  if (act === 'chat') {
    const opening = !S.open[id];
    if (S.open[id]) delete S.open[id]; else S.open[id] = true;
    // Al abrir, esa canción queda "leída" para el estudio: apagamos el
    // contador al toque (sin esperar la respuesta del servidor) y avisamos
    // al backend para que no vuelva a aparecer hasta que llegue un mensaje nuevo.
    if (opening) {
      if (S.p.commentCounts) S.p.commentCounts[id] = 0;
      api(`/api/admin/projects/${S.p.id}/comments/${id}/read`, { method: 'POST' }).catch(() => {});
    }
    renderTracks();
    // Si se acaba de abrir, llevamos el cuadro de comentarios a la vista para
    // que el reproductor fijo de abajo no lo tape (igual que Samply).
    if (opening) {
      requestAnimationFrame(() => {
        document.querySelector(`[data-com="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
    return;
  }
  if (act === 'del') {
    if (!confirm(t('confirm_track'))) return;
    S.p = { ...(await api(`/api/admin/projects/${S.p.id}/tracks/${id}`, { method: 'DELETE' })), commentCounts: S.p.commentCounts };
    renderProject();
  }
});

// Reordenar canciones arrastrando el asa (⠿) de cada fila, en vez de flechas.
$('#tList').addEventListener('dragstart', (e) => {
  const h = e.target.closest('[data-drag]');
  if (!h) return;
  dragId = h.dataset.drag;
  e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setData('text/plain', dragId); } catch (_) {}
  h.closest('.atrk')?.classList.add('dragging');
});
$('#tList').addEventListener('dragover', (e) => {
  if (!dragId) return;
  const row = e.target.closest('.atrk');
  if (!row || row.dataset.id === dragId) return;
  e.preventDefault();
  for (const r of document.querySelectorAll('.atrk.dragOver')) r.classList.remove('dragOver');
  row.classList.add('dragOver');
});
$('#tList').addEventListener('dragleave', (e) => {
  const row = e.target.closest('.atrk');
  if (row && !row.contains(e.relatedTarget)) row.classList.remove('dragOver');
});
$('#tList').addEventListener('drop', async (e) => {
  if (!dragId) return;
  const row = e.target.closest('.atrk');
  for (const r of document.querySelectorAll('.atrk.dragOver')) r.classList.remove('dragOver');
  const from = dragId;
  dragId = null;
  if (!row || row.dataset.id === from) return;
  e.preventDefault();
  const ids = S.p.tracks.map((x) => x.id);
  const i = ids.indexOf(from), j = ids.indexOf(row.dataset.id);
  if (i === -1 || j === -1) return;
  ids.splice(j, 0, ids.splice(i, 1)[0]);
  S.p.tracks.splice(j, 0, S.p.tracks.splice(i, 1)[0]);
  renderTracks();
  await patch({ order: ids }, true);
});
$('#tList').addEventListener('dragend', () => {
  dragId = null;
  for (const r of document.querySelectorAll('.atrk.dragging, .atrk.dragOver')) r.classList.remove('dragging', 'dragOver');
});

$('#tList').addEventListener('change', (e) => {
  if (e.target.dataset.act !== 'title') return;
  const id = e.target.closest('.atrk').dataset.id;
  patch({ tracks: { [id]: { title: e.target.value } } });
});
$('#tList').addEventListener('keydown', (e) => { if (e.target.dataset.act === 'title' && e.key === 'Enter') e.target.blur(); });

async function loadComments(trackId) {
  const list = await api(`/api/admin/projects/${S.p.id}/comments/${trackId}`);
  const same = JSON.stringify(list) === JSON.stringify(S.comments[trackId]);
  S.comments[trackId] = list;
  if (trackId === S.playing) renderPins();
  const box = document.querySelector(`[data-com="${trackId}"] .cmtList`);
  if (!box) return;
  // Si no cambió nada y el cuadro ya está dibujado, no lo tocamos.
  if (same && (box.childElementCount || !list.length)) return;
  // Si estabas viendo el final de la conversación (lo normal al leer), nos
  // quedamos pegados abajo con el mensaje nuevo. Si habías subido a leer
  // mensajes viejos, no te movemos de ahí.
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 24;
  const prevScroll = box.scrollTop;
  box.innerHTML = commentsHtml(list);
  box.scrollTop = atBottom ? box.scrollHeight : prevScroll;
}
$('#tList').addEventListener('submit', async (e) => {
  e.preventDefault();
  const box = e.target.closest('[data-com]');
  const text = e.target.elements.text.value.trim();
  if (!text) return;
  const trackId = box.dataset.com;
  const body = trackId === S.playing ? { text, pos: audio.currentTime || 0 } : { text };
  await api(`/api/admin/projects/${S.p.id}/comments/${trackId}`, { method: 'POST', body });
  e.target.elements.text.value = '';
  loadComments(trackId);
});
$('#tList').addEventListener('click', async (e) => {
  const x = e.target.closest('[data-cdel]');
  if (!x) return;
  const tid = x.closest('[data-com]').dataset.com;
  await api(`/api/admin/projects/${S.p.id}/comments/${tid}/${x.dataset.cdel}`, { method: 'DELETE' });
  loadComments(tid);
});

// ------------------------------------------------------------ subida verificada
const drop = $('#drop');
$('#files').addEventListener('change', (e) => { queue([...e.target.files]); e.target.value = ''; });
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); queue([...e.dataTransfer.files]); });

let chain = Promise.resolve();
// A veces el sistema operativo (o el navegador) entrega el mismo archivo
// repetido dentro de un mismo arrastre/selección, o el evento se dispara
// dos veces para una sola acción: sin este freno, esa repetición subía la
// misma canción dos veces. Antes de encolar, descartamos un archivo si ya
// se está subiendo o se subió hace menos de 20s otro con el mismo nombre,
// tamaño y fecha de modificación (identifica al archivo, no solo el nombre).
const recentlyQueued = new Map(); // clave -> momento en que se encoló
function fileKey(f) { return `${f.name}|${f.size}|${f.lastModified}`; }
function queue(files) {
  const now = Date.now();
  for (const [k, ts] of recentlyQueued) if (now - ts > 20000) recentlyQueued.delete(k);
  for (const f of files) {
    const k = fileKey(f);
    if (recentlyQueued.has(k)) continue;
    recentlyQueued.set(k, now);
    chain = chain.then(() => upload(f, S.p.id)).catch(() => {});
  }
}

function probeDuration(file) {
  return new Promise((res) => {
    const a = new Audio();
    const url = URL.createObjectURL(file);
    const done = (d) => { URL.revokeObjectURL(url); res(isFinite(d) ? d : 0); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    a.src = url;
  });
}

const WAVE_PEAKS = 200; // cantidad de barras de la forma de onda (igual en subida, estudio y cliente)

// Forma de onda real: un valor (0–1) por cada uno de WAVE_PEAKS tramos iguales de la
// canción, tomando el pico (máximo valor absoluto) de todos los canales en ese tramo.
function computePeaks(audioBuf, n = WAVE_PEAKS) {
  const len = audioBuf.length;
  const peaks = new Array(n).fill(0);
  const step = len / n;
  for (let c = 0; c < audioBuf.numberOfChannels; c++) {
    const d = audioBuf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const start = Math.floor(i * step);
      const end = Math.min(len, Math.floor((i + 1) * step)) || start + 1;
      let m = 0;
      for (let j = start; j < end; j++) { const v = Math.abs(d[j]); if (v > m) m = v; }
      if (m > peaks[i]) peaks[i] = m;
    }
  }
  const max = Math.max(...peaks, 0.0001);
  return peaks.map((v) => Math.round((v / max) * 1000) / 1000);
}

// Loudness integrada con gateo (ITU-R BS.1770 / EBU R128), igual al "LUFS
// integrado" fijo que muestra Samply: promedia la energía de la canción en
// bloques de 400ms, descarta silencios (gate absoluto -70 LUFS) y descarta
// también los pasajes mucho más bajos que el resto (gate relativo, -10 LU
// por debajo del promedio) para que esos tramos no tiren el número hacia
// abajo. El resultado es un único valor fijo para todo el tema.
// Versión del método de medición. 2 = filtro K exacto de BS.1770 (abajo).
// La versión 1 usaba filtros del navegador (BiquadFilter) que interpretan
// la Q de otra forma y daban ~0.7 LU de más (ej: -6.9 en vez de -7.6).
const LUFS_V = 2;

// Filtro K (ITU-R BS.1770-4) con los coeficientes exactos del estándar,
// recalculados para la frecuencia de muestreo del archivo: un estante de
// agudos (+4 dB) seguido de un pasa-altos (~38 Hz). Se aplica en precisión
// doble, muestra por muestra, igual que los medidores de referencia.
function kWeightCoeffs(fs) {
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan(Math.PI * f0 / fs);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = { b0: (Vh + Vb * K / Q + K * K) / a0, b1: 2 * (K * K - Vh) / a0, b2: (Vh - Vb * K / Q + K * K) / a0,
                  a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0 };
  f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / fs);
  a0 = 1 + K / Q + K * K;
  const hp = { b0: 1, b1: -2, b2: 1, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [shelf, hp];
}
// Aplica el filtro K a un canal y devuelve la energía (suma de cuadrados)
// de cada tramo de 100 ms, sin guardar una copia del audio filtrado: así un
// WAV largo no ocupa el triple de memoria mientras se mide.
function kWeightedSegmentEnergy(data, fs, hop) {
  const [f1, f2] = kWeightCoeffs(fs);
  const segs = new Float64Array(Math.ceil(data.length / hop));
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = f1.b0 * x + f1.b1 * x1 + f1.b2 * x2 - f1.a1 * y1 - f1.a2 * y2; // estante de agudos
    x2 = x1; x1 = x;
    const z = y - 2 * y1 + y2 - f2.a1 * z1 - f2.a2 * z2; // pasa-altos (b = 1, -2, 1)
    y2 = y1; y1 = y; z2 = z1; z1 = z;
    segs[(i / hop) | 0] += z * z;
  }
  return segs;
}

// Loudness integrada con gateo (ITU-R BS.1770 / EBU R128), igual al "LUFS
// integrado" fijo que muestra Samply: promedia la energía de la canción en
// bloques de 400 ms (75% de solape = 4 tramos de 100 ms), descarta silencios
// (gate absoluto -70 LUFS) y los pasajes mucho más bajos que el resto (gate
// relativo, -10 LU por debajo del promedio). Resultado: un único valor fijo.
function integratedLufs(audioBuf) {
  const sr = audioBuf.sampleRate;
  const hop = Math.round(0.1 * sr);
  const blockSize = 4 * hop;
  const total = audioBuf.length;
  if (!audioBuf.numberOfChannels || total < blockSize) return -100;
  const nBlocks = Math.floor((total - blockSize) / hop) + 1;
  const blockPowers = new Float64Array(nBlocks);
  for (let c = 0; c < audioBuf.numberOfChannels; c++) {
    const segs = kWeightedSegmentEnergy(audioBuf.getChannelData(c), sr, hop);
    // suma de la energía media de cada canal (peso 1.0 en L/R/mono)
    for (let k = 0; k < nBlocks; k++) blockPowers[k] += (segs[k] + segs[k + 1] + segs[k + 2] + segs[k + 3]) / blockSize;
  }
  const loudnessOf = (p) => (p > 0 ? -0.691 + 10 * Math.log10(p) : -100);
  const absGated = Array.from(blockPowers).filter((p) => loudnessOf(p) > -70);
  if (!absGated.length) return -100;
  const meanAbs = absGated.reduce((a, b) => a + b, 0) / absGated.length;
  const relThreshold = loudnessOf(meanAbs) - 10;
  const relGated = absGated.filter((p) => loudnessOf(p) > relThreshold);
  const finalSet = relGated.length ? relGated : absGated;
  return loudnessOf(finalSet.reduce((a, b) => a + b, 0) / finalSet.length);
}

// Lee el sample rate real del chunk "fmt " de un WAV directamente de los bytes,
// sin pasar por decodeAudioData (algunos navegadores re-muestrean el audio
// decodificado a la frecuencia nativa del AudioContext, p. ej. 48 kHz, y
// reportan esa frecuencia en vez de la real del archivo — esto evita ese bug).
function readWavSampleRate(arrayBuffer) {
  try {
    const dv = new DataView(arrayBuffer);
    if (dv.getUint32(0, false) !== 0x52494646 || dv.getUint32(8, false) !== 0x57415645) return null; // "RIFF"..."WAVE"
    let off = 12;
    while (off + 8 <= dv.byteLength) {
      const id = dv.getUint32(off, false);
      const size = dv.getUint32(off + 4, true);
      if (id === 0x666d7420) return dv.getUint32(off + 12, true); // "fmt " -> sampleRate @ +4 dentro del chunk
      off += 8 + size + (size % 2);
    }
  } catch (_) {}
  return null;
}

async function analyzeAudio(file) {
  try {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const arrayBuffer = await file.arrayBuffer();
    const realSampleRate = readWavSampleRate(arrayBuffer.slice(0));
    // Decodificamos con un OfflineAudioContext puesto a la frecuencia real del
    // archivo (leída del propio WAV) en vez de un AudioContext normal: ese usa
    // la frecuencia nativa del dispositivo (p. ej. 48 kHz) y decodeAudioData
    // re-muestrea el audio para que coincida, lo que distorsiona levemente la
    // señal (y daba pequeñas diferencias de LUFS/RMS vs. Samply). Con la
    // frecuencia real ya puesta, no hay re-muestreo: se decodifica tal cual.
    const decodeCtx = new OAC(1, 1, realSampleRate || 48000);
    const audioBuf = await decodeCtx.decodeAudioData(arrayBuffer);
    const sampleRate = realSampleRate || audioBuf.sampleRate;
    const duration = audioBuf.duration;
    const peaks = computePeaks(audioBuf);
    let sumSq = 0, n = 0;
    for (let c = 0; c < audioBuf.numberOfChannels; c++) {
      const d = audioBuf.getChannelData(c);
      for (let i = 0; i < d.length; i++) sumSq += d[i] * d[i];
      n += d.length;
    }
    const rms = sumSq > 0 ? 20 * Math.log10(Math.sqrt(sumSq / n)) : -100;
    const lufs = integratedLufs(audioBuf);
    return { sampleRate, duration, rms, lufs, lufsV: LUFS_V, peaks };
  } catch (_) {
    return { sampleRate: 0, duration: 0, rms: null, lufs: null, peaks: null };
  }
}

const hexOf = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

async function upload(file, projectId) {
  const el = document.createElement('div');
  el.className = 'upi';
  el.innerHTML = `<div class="row"><span class="grow ell">${esc(file.name)}</span><span class="st muted">${t('hashing')}</span></div><div class="pb"><div></div></div>`;
  $('#uploads').prepend(el);
  const st = el.querySelector('.st');
  const bar = el.querySelector('.pb div');
  S.uploading++;
  try {
    if (!/\.(wav|wave|aif|aiff|flac|mp3|m4a|aac|ogg|opus)$/i.test(file.name)) throw new Error(t('bad_type'));
    const parts = Math.max(1, Math.ceil(file.size / PART));
    const hashes = [];
    for (let n = 0; n < parts; n++) {
      hashes.push(hexOf(await crypto.subtle.digest('SHA-256', await file.slice(n * PART, Math.min(file.size, (n + 1) * PART)).arrayBuffer())));
      bar.style.width = `${((n + 1) / parts) * 10}%`;
    }
    const analysis = await analyzeAudio(file);
    // la duración sale del audio ya decodificado (confiable); probeDuration (vía
    // <audio>.loadedmetadata) queda solo como respaldo si el decode falló
    const duration = analysis.duration || (await probeDuration(file));
    const start = await api(`/api/admin/projects/${projectId}/uploads`, { method: 'POST',
      body: { filename: file.name, size: file.size, partHashes: hashes, duration, title: file.name.replace(/\.[^.]+$/, ''),
        sampleRate: analysis.sampleRate, lufs: analysis.lufs, lufsV: analysis.lufsV, rms: analysis.rms, peaks: analysis.peaks } });
    for (let n = 1; n <= parts; n++) {
      const blob = file.slice((n - 1) * PART, Math.min(file.size, n * PART));
      let ok = false;
      for (let attempt = 1; attempt <= 4 && !ok; attempt++) {
        st.textContent = `${t('uploading')} ${Math.round(((n - 1) / parts) * 100)}%${attempt > 1 ? ' · ' + t('retry') : ''}`;
        try {
          await api(`/api/admin/uploads/${start.trackId}/${n}`, { method: 'PUT', body: blob, headers: { 'content-type': 'application/octet-stream' } });
          ok = true;
        } catch (err) {
          if (err.data && err.data.error === 'hash_mismatch') st.textContent = t('mismatch');
          if (attempt === 4) { await api(`/api/admin/uploads/${start.trackId}`, { method: 'DELETE' }).catch(() => {}); throw err; }
          await new Promise((r) => setTimeout(r, 1200 * attempt));
        }
      }
      bar.style.width = `${10 + (n / parts) * 85}%`;
    }
    st.textContent = t('checking');
    await api(`/api/admin/uploads/${start.trackId}/complete`, { method: 'POST' });
    bar.style.width = '100%';
    st.textContent = `✓ ${t('done')}`;
    st.className = 'st ok';
    if (S.p && S.p.id === projectId) await openProject(projectId);
    // una vez subida y verificada, la fila desaparece sola de la lista (ya no hace falta mostrarla)
    setTimeout(() => el.remove(), 2200);
  } catch (err) {
    el.classList.add('err');
    st.textContent = `${t('failed')}: ${err.message}`;
  } finally {
    S.uploading--;
  }
}

// ------------------------------------------------------------ auto-refresh
// Refresca en segundo plano para que una aprobación del cliente (u otro
// cambio) aparezca sola en el panel, sin tener que apretar ningún botón.
// Nunca pisa lo que estés escribiendo: si hay un input/textarea enfocado
// adentro de la pantalla, esa pasada se salta y lo intenta de nuevo luego.
setInterval(async () => {
  try {
    const active = document.activeElement;
    const editing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
    if (editing) return;
    if (!$('#list').classList.contains('hidden')) {
      const freshList = await api('/api/admin/projects');
      const stillNotEditingList = !(document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'));
      if (!stillNotEditingList) return;
      // Si no cambió nada, no reconstruimos las tarjetas: evita el parpadeo
      // al refrescar la lista de proyectos cada 8s.
      if (JSON.stringify(freshList) === JSON.stringify(S.projects)) return;
      S.projects = freshList;
      renderList();
    } else if (S.p && !$('#project').classList.contains('hidden') && S.uploading === 0) {
      const fresh = await api(`/api/admin/projects/${S.p.id}`);
      // Puede que justo te hayas puesto a escribir mientras esperábamos la
      // respuesta del servidor: volvemos a chequear antes de redibujar, para
      // no sacarte el cursor del cuadro de texto a mitad de un clic.
      const stillNotEditing = !(document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'));
      if (!stillNotEditing) return;
      // Si no cambió nada, no volvemos a dibujar: evita el "parpadeo" de
      // reconstruir la lista entera cada 8s sin necesidad.
      if (JSON.stringify(fresh) === JSON.stringify(S.p)) return;
      // Si hay una respuesta a medio escribir en algún panel abierto, la
      // guardamos antes de redibujar (el redibujo arma el formulario de nuevo).
      const drafts = {};
      for (const id of Object.keys(S.open)) {
        const input = document.querySelector(`[data-com="${id}"] .cmtForm input[name="text"]`);
        if (input && input.value) drafts[id] = input.value;
      }
      S.p = fresh;
      renderProject();
      for (const [id, val] of Object.entries(drafts)) {
        const input = document.querySelector(`[data-com="${id}"] .cmtForm input[name="text"]`);
        if (input) input.value = val;
      }
    }
  } catch (_) {}
}, 8000);

(async function boot() {
  applyLanguage();
  try {
    const me = await (await fetch('/api/me')).json();
    if (!me.admin) { show('#login'); if (!me.configured) { $('#loginErr').textContent = t('no_pw'); $('#loginErr').classList.remove('hidden'); } return; }
    $('#logout').classList.remove('hidden');
    $('#downloadsBtn').classList.remove('hidden');
    route();
  } catch (_) { show('#login'); }
})();
