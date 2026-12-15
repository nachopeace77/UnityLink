// UnityLink web player — recibe Opus / PCM 24-bit por WebSocket y lo reproduce con Web Audio.
const $ = (s) => document.querySelector(s);
const show = (id) => { for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden'); $(id).classList.remove('hidden'); };
const fmtTime = (s) => (s == null || s < 0) ? '--:--' : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
                set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };

const UL = {
  room: '', name: '', pass: '', ws: null, fatal: false,
  ctx: null, bus: null, gain: null, analyser: null, nextTime: 0, target: 0.18, volumeDb: 0, muted: false, paused: false, sources: new Set(),
  extra: 0, resyncs: 0, lastResyncAt: 0,
  // Motor continuo (AudioWorklet): engine = 'loading' | 'worklet' | 'legacy'
  engine: 'loading', node: null, pending: [], wl: null, wlAt: 0, drops: 0,
  peakHold: -100, peakHoldUntil: 0,
  format: null, decoder: null, decoderKind: null, decoderLoading: null, metaQ: [],
  batch: { L: [], R: [], n: 0, sr: 48000, pos: -1, playing: false },
  timeline: [], lastPacketAt: 0, live: false, rtt: 0, studio: '', listeners: 0, wakeLock: null,
};

window.__UL = UL; // depuración

// ------------------------------------------------------------------ Idiomas / Languages
const I18N = {
  es: {
    home_h1a: 'Escucha la sesión', home_h1b: 'en tiempo real.',
    home_lead: 'Tu ingeniero te envió un código o un link. Ingrésalo para escuchar la mezcla en vivo, con calidad de estudio, desde cualquier lugar del mundo.',
    room_code: 'Código de sala', enter: 'Entrar', room: 'SALA',
    join_h1a: 'Estás invitado a escuchar', join_h1b: 'la sesión en vivo.',
    your_name: 'Tu nombre', name_ph: 'Ej. Ana', password: 'Contraseña', pass_ph: 'La que te dio el estudio',
    listen_live: 'Escuchar en vivo', tap_listen: 'Toca para escuchar', tap_hint: 'Tu navegador pide un toque para activar el sonido',
    name_needed: 'Escribe tu nombre para que el estudio sepa quién comenta',
    nm_title: '¿Cómo te llamas?',
    nm_body: 'Tu nombre aparece en cada comentario para que el estudio sepa quién escribe.',
    nm_ok: 'Aceptar',
    join_hint: 'Usa audífonos o monitores para escuchar los detalles. Funciona en iPhone, Android, tablet y computadora.',
    live_from: 'EN VIVO DESDE', listening: 'ESCUCHANDO', studio: 'Estudio',
    volume: 'Volumen', level: 'Nivel recibido', latency: 'Latencia', lat_low: 'Baja', lat_normal: 'Normal', lat_stable: 'Estable',
    mute: 'Silenciar', unmute: 'Activar audio', vol_unity: '0.0 dB · igual al estudio', peak: 'PICO',
    playing: 'REPRODUCIENDO', stopped: 'DETENIDO', paused: 'EN PAUSA', pause: 'Pausar', resume: 'Escuchar',
    tb_title: 'TALKBACK · HÁBLALE AL ESTUDIO', tb_lock: 'Dejar abierto', tb_unlock: 'Cerrar micrófono', tb_duck: 'Bajar la música mientras hablo',
    tb_hold: 'Mantén para hablar', tb_talking: 'Hablando…', tb_heard: 'El estudio te está escuchando.',
    tb_idle: 'Mantén pulsado el botón y habla. El estudio te escucha en sus monitores.',
    tb_disabled: 'El estudio desactivó el talkback.', tb_offline: 'El estudio no está en vivo',
    tb_other: 'está hablando con el estudio…', tb_busy: 'está hablando, espera un momento',
    mic_unsupported: 'Tu navegador no permite usar el micrófono aquí (se necesita https)', mic_denied: 'Permite el micrófono para hablar con el estudio', mic_error: 'No se pudo abrir el micrófono. Cierra otras apps que lo estén usando y vuelve a intentarlo.',
    mic_denied_safari: 'Este sitio sigue bloqueando el micrófono para iPhone/iPad (afecta a Safari y también a Chrome, ya que en iOS usan el mismo motor). Toca el ícono "aA" o "⚙" junto a la dirección → Ajustes de este sitio web → Micrófono → Permitir, y recarga la página (en iPhone: Ajustes → Safari → Micrófono → Permitir para este sitio).',
    mic_private: 'El micrófono no funciona en modo de Navegación Privada en iPhone/iPad. Cierra esta pestaña privada y abre el mismo link en una pestaña normal para poder hablar con el estudio.',
    mic_denied_chrome: 'Haz clic en el ícono de información o candado junto a la dirección → Permisos del sitio → Micrófono → Permitir. Si sigue sin funcionar, revisa también en Ajustes del Sistema → Privacidad y seguridad → Micrófono, que tu navegador tenga acceso, y recarga la página.',
    notes_title: 'COMENTARIOS PARA EL ESTUDIO', notes_sub: 'Cada comentario se marca con el minuto exacto de la canción.',
    chat_ph: 'Ej. sube un poco la voz en el coro', send: 'Enviar',
    q_vocal: 'Sube la voz aquí', q_bass: 'Más bajo aquí', q_verb: 'Menos reverb aquí', q_bright: 'Más brillo aquí', q_love: 'Me encanta esta parte',
    q_vocal_l: '+ Voz', q_bass_l: '+ Bajo', q_verb_l: '− Reverb', q_bright_l: '+ Brillo', q_love_l: 'Me encanta',
    p_connecting: 'CONECTANDO', p_reconnecting: 'RECONECTANDO', p_waiting: 'EN ESPERA', p_live: 'EN VIVO', p_paused: 'EN PAUSA', p_nosignal: 'SIN SEÑAL', p_closed: 'TERMINADA',
    o_waiting: 'Esperando a que el estudio salga en vivo…', o_reconnecting: 'Reconectando…', o_sync: 'Sincronizando audio…',
    o_paused: 'El estudio pausó la transmisión. Vuelve en un momento.', o_nosignal: 'Señal interrumpida. Esperando audio del estudio…',
    e_badpass: 'Contraseña incorrecta.', e_needpass: 'Esta sala tiene contraseña.', e_full: 'La sala está llena.',
    media_title: 'Sesión en vivo',
    ended_h1: 'La sesión ha terminado',
    closed_h1: 'Esta sesión terminó',
    closed_body: 'Este link ya no está activo. Pídele al estudio un link nuevo.',
    ended_body: 'Gracias por tu confianza en {studio} para hacer historia en la música.',
    ended_fallback: 'este estudio',
    ended_foot: 'Diseñado por Nacho Peace',
    install_title: 'Instala UnityLink', install_body_android: 'Añádela a tu pantalla de inicio para escuchar tus sesiones como una app, sin abrir el navegador.',
    install_body_ios: 'Toca el ícono de compartir y luego "Añadir a pantalla de inicio" para instalarla como una app.',
    install_body_generic: 'Busca "Añadir a pantalla de inicio" o "Instalar aplicación" en el menú de tu navegador. Así siempre puedes volver a entrar con un código o link nuevo.',
    install_btn: 'Instalar', install_dismiss: 'Ahora no',
  },
  en: {
    home_h1a: 'Hear the session', home_h1b: 'in real time.',
    home_lead: 'Your engineer sent you a code or a link. Enter it to hear the mix live, in studio quality, from anywhere in the world.',
    room_code: 'Room code', enter: 'Enter', room: 'ROOM',
    join_h1a: 'You are invited to hear', join_h1b: 'the session live.',
    your_name: 'Your name', name_ph: 'e.g. Anna', password: 'Password', pass_ph: 'The one the studio gave you',
    listen_live: 'Listen live', tap_listen: 'Tap to listen', tap_hint: 'Your browser needs one tap to turn on the sound',
    name_needed: 'Type your name so the studio knows who is commenting',
    nm_title: "What's your name?",
    nm_body: 'Your name appears on every comment so the studio knows who is writing.',
    nm_ok: 'OK',
    join_hint: 'Use headphones or monitors to hear the details. Works on iPhone, Android, tablet and computer.',
    live_from: 'LIVE FROM', listening: 'LISTENING', studio: 'Studio',
    volume: 'Volume', level: 'Incoming level', latency: 'Latency', lat_low: 'Low', lat_normal: 'Normal', lat_stable: 'Stable',
    mute: 'Mute', unmute: 'Unmute', vol_unity: '0.0 dB · same as the studio', peak: 'PEAK',
    playing: 'PLAYING', stopped: 'STOPPED', paused: 'PAUSED', pause: 'Pause', resume: 'Listen',
    tb_title: 'TALKBACK · TALK TO THE STUDIO', tb_lock: 'Keep open', tb_unlock: 'Close mic', tb_duck: 'Lower the music while I talk',
    tb_hold: 'Hold to talk', tb_talking: 'Talking…', tb_heard: 'The studio can hear you.',
    tb_idle: 'Hold the button and speak. The studio hears you on its monitors.',
    tb_disabled: 'The studio turned talkback off.', tb_offline: 'The studio is not live',
    tb_other: 'is talking to the studio…', tb_busy: 'is talking, please wait a moment',
    mic_unsupported: 'Your browser does not allow the microphone here (https is required)', mic_denied: 'Allow the microphone to talk to the studio', mic_error: 'Could not open the microphone. Close other apps using it and try again.',
    mic_denied_safari: 'This site is still blocking the microphone on iPhone/iPad (this affects Safari and also Chrome, since iOS forces them to share the same engine). Tap the "aA" or "⚙" icon next to the address bar → Website Settings → Microphone → Allow, then reload the page (on iPhone: Settings → Safari → Microphone → Allow for this site).',
    mic_private: 'The microphone does not work in Private Browsing on iPhone/iPad. Close this private tab and open the same link in a regular tab to talk to the studio.',
    mic_denied_chrome: 'Click the info/lock icon next to the address bar → Site settings → Microphone → Allow. If it still does not work, also check System Settings → Privacy & Security → Microphone to make sure your browser has access, then reload the page.',
    notes_title: 'NOTES FOR THE STUDIO', notes_sub: 'Every comment is stamped with the exact time in the song.',
    chat_ph: 'e.g. bring the vocal up a little in the chorus', send: 'Send',
    q_vocal: 'Vocal up here', q_bass: 'More bass here', q_verb: 'Less reverb here', q_bright: 'More brightness here', q_love: 'Love this part',
    q_vocal_l: '+ Vocal', q_bass_l: '+ Bass', q_verb_l: '− Reverb', q_bright_l: '+ Bright', q_love_l: 'Love it',
    p_connecting: 'CONNECTING', p_reconnecting: 'RECONNECTING', p_waiting: 'WAITING', p_live: 'LIVE', p_paused: 'PAUSED', p_nosignal: 'NO SIGNAL', p_closed: 'ENDED',
    o_waiting: 'Waiting for the studio to go live…', o_reconnecting: 'Reconnecting…', o_sync: 'Syncing audio…',
    o_paused: 'The studio paused the stream. Back in a moment.', o_nosignal: 'Signal interrupted. Waiting for studio audio…',
    e_badpass: 'Wrong password.', e_needpass: 'This room has a password.', e_full: 'The room is full.',
    media_title: 'Live session',
    ended_h1: 'The session has ended',
    closed_h1: 'This session has ended',
    closed_body: 'This link is no longer active. Ask the studio for a new link.',
    ended_body: 'Thank you for trusting {studio} to make music history.',
    ended_fallback: 'this studio',
    ended_foot: 'Designed by Nacho Peace',
    install_title: 'Install UnityLink', install_body_android: 'Add it to your home screen to listen to your sessions like an app, without opening the browser.',
    install_body_ios: 'Tap the share icon, then "Add to Home Screen" to install it as an app.',
    install_body_generic: 'Look for "Add to Home Screen" or "Install app" in your browser’s menu. That way you can always come back in with a new code or link.',
    install_btn: 'Install', install_dismiss: 'Not now',
  },
};

let LANG = (() => {
  const saved = store.get('ul_lang');
  if (saved === 'es' || saved === 'en') return saved;
  return (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
})();

function t(key) { return (I18N[LANG] && I18N[LANG][key]) || I18N.es[key] || key; }

function updateVolLabel() {
  $('#volLabel').textContent = UL.volumeDb === 0 ? t('vol_unity') : `${UL.volumeDb.toFixed(1)} dB`;
}

function applyLanguage() {
  document.documentElement.lang = LANG;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
  for (const s of document.querySelectorAll('#langBtn span')) s.classList.toggle('on', s.dataset.l === LANG);
  updateVolLabel();
  $('#muteBtn').textContent = UL.muted ? t('unmute') : t('mute');
  { const pb = document.getElementById('pauseBtn'); if (pb) { const l = UL.paused ? t('resume') : t('pause'); pb.setAttribute('aria-label', l); pb.title = l; } }
  if (!$('#overlayText').textContent) $('#overlayText').textContent = t('o_waiting');
  if (typeof TB !== 'undefined') {
    $('#talkLabel').textContent = TB.on ? t('tb_talking') : t('tb_hold');
    $('#lockBtn').textContent = TB.locked ? t('tb_unlock') : t('tb_lock');
    setTalkStatus(TB.on ? t('tb_heard') : TB.allowed ? t('tb_idle') : t('tb_disabled'));
  }
}

$('#langBtn').addEventListener('click', () => {
  LANG = LANG === 'es' ? 'en' : 'es';
  store.set('ul_lang', LANG);
  applyLanguage();
});
$('#year').textContent = new Date().getFullYear();

// ------------------------------------------------------------------ Navegación
function roomFromUrl() {
  const m = location.pathname.match(/\/r\/([A-Za-z0-9]{4,12})/);
  return (m ? m[1] : new URLSearchParams(location.search).get('r') || '').toUpperCase();
}

// Último nombre que escribió el cliente en este navegador ("Cliente" era el genérico de antes).
function lastName() {
  const n = (store.get('ul_name') || '').trim();
  return n === 'Cliente' ? '' : n;
}
// El nombre se pide una vez por link (cada sesión tiene su link): así nadie comenta
// con un nombre viejo de otra sesión. Cuando la sesión termina, se borra.
function savedName() {
  return store.get('ul_name_room') === UL.room ? lastName() : '';
}
function forgetName() {
  try { localStorage.removeItem('ul_name'); localStorage.removeItem('ul_name_room'); } catch (_) {}
  UL.name = '';
}
function rememberName(nm) {
  store.set('ul_name', nm);
  store.set('ul_name_room', UL.room);
}

function boot() {
  UL.room = roomFromUrl();
  if (!UL.room) { show('#home'); return; }
  $('#joinRoom').textContent = UL.room.replace(/^(.{3})(.+)$/, '$1 $2');
  $('#nameInput').value = savedName();
  // Entra directo al reproductor y empieza a sonar apenas se abre el link.
  // El nombre se pide recién cuando el cliente quiere comentar (o si la sala tiene contraseña).
  UL.name = savedName();
  UL.pass = '';
  enterPlayer();
}

function enterPlayer() {
  startAudio();
  show('#player');
  setPill('wait', t('p_connecting'));
  ensureOpus();
  UL.fatal = false;
  connect();
}

$('#codeForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('#codeInput').value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (code.length >= 4) location.href = `/r/${code}`;
});

$('#joinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  UL.name = $('#nameInput').value.trim();
  UL.pass = $('#passInput').value;
  if (UL.name) rememberName(UL.name);
  $('#joinError').classList.add('hidden');
  enterPlayer();          // aquí sí hay gesto del usuario: el audio se desbloquea seguro
});

// ------------------------------------------------------------------ Audio
// Safari (iPhone/iPad/Mac) tiene navigator.audioSession. En modo 'playback' la música
// suena con la mejor calidad, pero Safari NO deja abrir el micrófono en ese modo
// (aunque el permiso esté concedido). Por eso el talkback cambia a 'play-and-record'
// solo mientras usa el micrófono, y luego vuelve a 'playback'.
function setAudioSession(type) {
  try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch (_) {}
}

function startAudio() {
  if (UL.ctx) { UL.ctx.resume(); return; }
  setAudioSession('playback');
  const AC = window.AudioContext || window.webkitAudioContext;
  try { UL.ctx = new AC({ latencyHint: 'interactive', sampleRate: 48000 }); }
  catch (_) { UL.ctx = new AC({ latencyHint: 'interactive' }); }
  // Ruta de audio SIN procesamiento: bus (ganancia 1.0) -> volumen (0 dB por defecto) -> salida.
  // El medidor lee el bus antes del volumen, así muestra exactamente el nivel que sale del estudio.
  UL.bus = UL.ctx.createGain();
  UL.gain = UL.ctx.createGain();
  UL.analyser = UL.ctx.createAnalyser();
  UL.analyser.fftSize = 2048;
  UL.analyser.smoothingTimeConstant = 0.82;
  UL.bus.connect(UL.gain);
  UL.bus.connect(UL.analyser);
  UL.gain.connect(UL.ctx.destination);
  applyGain();
  startEngine();
  // desbloqueo silencioso (Safari)
  const b = UL.ctx.createBuffer(1, 1, UL.ctx.sampleRate);
  const s = UL.ctx.createBufferSource(); s.buffer = b; s.connect(UL.ctx.destination); s.start(0);
  UL.ctx.resume();
  requestWakeLock();
  // Reproducción automática: si el navegador bloquea el sonido sin un toque (iPhone/iPad
  // siempre, a veces Chrome/Edge/Firefox la primera vez), se muestra "Toca para escuchar"
  // y CUALQUIER toque o tecla en la página lo activa.
  // Se espera un momento: algunos navegadores arrancan 'suspended' y pasan a 'running' solos.
  UL.ctx.onstatechange = updateTapToPlay;
  setTimeout(updateTapToPlay, 1500);
}

// Motor de reproducción continuo en el hilo de audio (ver player-worklet.js). Si el
// navegador no lo soporta, se usa el método anterior (programar bloques desde la página).
function startEngine() {
  const ctx = UL.ctx;
  if (!ctx.audioWorklet || !window.AudioWorkletNode) { UL.engine = 'legacy'; flushPending(); return; }
  const fail = () => { if (UL.engine === 'loading') { UL.engine = 'legacy'; flushPending(); } };
  const timer = setTimeout(fail, 4000);
  ctx.audioWorklet.addModule('/player-worklet.js').then(() => {
    clearTimeout(timer);
    if (UL.engine !== 'loading') return;
    const node = new AudioWorkletNode(ctx, 'ul-player', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    node.port.onmessage = (e) => { if (e.data && e.data.t === 'stats') { UL.wl = e.data; UL.wlAt = performance.now(); } };
    node.connect(UL.bus);
    node.port.postMessage({ t: 'target', target: UL.target });
    node.port.postMessage({ t: 'pause', paused: UL.paused });
    UL.node = node;
    UL.engine = 'worklet';
    flushPending();
  }, () => { clearTimeout(timer); fail(); });
}

function flushPending() {
  const q = UL.pending; UL.pending = [];
  for (const c of q) schedule(c.L, c.R, c.sr, c.pos, c.playing);
}

function engineMsg(m) { if (UL.node) UL.node.port.postMessage(m); }

function updateTapToPlay() {
  const blocked = !!UL.ctx && UL.ctx.state !== 'running' && document.visibilityState === 'visible';
  $('#tapToPlay').classList.toggle('hidden', !blocked);
}
function unlockAudio() {
  if (!UL.ctx || UL.ctx.state === 'running') return;
  try {
    const b = UL.ctx.createBuffer(1, 1, UL.ctx.sampleRate);
    const s = UL.ctx.createBufferSource(); s.buffer = b; s.connect(UL.ctx.destination); s.start(0);
  } catch (_) {}
  UL.ctx.resume().then(updateTapToPlay, updateTapToPlay);
  requestWakeLock();
}
for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) document.addEventListener(ev, unlockAudio, { capture: true, passive: true });

async function requestWakeLock() {
  try { if ('wakeLock' in navigator) UL.wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && UL.ctx) { UL.ctx.resume().then(updateTapToPlay, updateTapToPlay); requestWakeLock(); }
});

function ensureOpus() {
  if (UL.decoder || UL.decoderLoading) return UL.decoderLoading;
  UL.decoderLoading = (async () => {
    if ('AudioDecoder' in window) {
      try {
        const cfg = { codec: 'opus', sampleRate: 48000, numberOfChannels: 2 };
        const sup = await AudioDecoder.isConfigSupported(cfg);
        if (sup.supported) {
          const d = new AudioDecoder({
            output: (ad) => {
              const n = ad.numberOfFrames;
              const L = new Float32Array(n), R = new Float32Array(n);
              try {
                ad.copyTo(L, { planeIndex: 0, format: 'f32-planar' });
                if (ad.numberOfChannels > 1) ad.copyTo(R, { planeIndex: 1, format: 'f32-planar' }); else R.set(L);
              } catch (_) {}
              const m = UL.metaQ.shift() || { pos: -1, playing: false };
              push(L, R, ad.sampleRate || 48000, m.pos, m.playing);
              ad.close();
            },
            error: () => { UL.decoder = null; UL.decoderKind = null; UL.decoderLoading = null; UL.metaQ = []; ensureOpus(); },
          });
          d.configure(cfg);
          UL.decoder = d; UL.decoderKind = 'webcodecs';
          return;
        }
      } catch (_) {}
    }
    // Respaldo: decodificador Opus en WebAssembly
    const mod = await import('https://cdn.jsdelivr.net/npm/opus-decoder/+esm');
    const d = new mod.OpusDecoder({ channels: 2, sampleRate: 48000 });
    await d.ready;
    UL.decoder = d; UL.decoderKind = 'wasm';
  })().catch((err) => { console.error('Opus no disponible', err); UL.decoderLoading = null; });
  return UL.decoderLoading;
}

// 'UM' = varios paquetes agrupados (cada uno precedido por su largo u16); 'UL' = uno solo
function onBinary(ab) {
  const u = new Uint8Array(ab);
  if (u.length >= 4 && u[0] === 0x55 && u[1] === 0x4d) {
    const dv = new DataView(ab);
    let off = 4;
    for (let i = 0; i < u[2] && off + 2 <= u.length; i++) {
      const len = dv.getUint16(off, true);
      off += 2;
      if (off + len > u.length) break;
      onPacket(ab.slice(off, off + len));
      off += len;
    }
    return;
  }
  onPacket(ab);
}

function onPacket(ab) {
  const u = new Uint8Array(ab);
  if (u.length < 20 || u[0] !== 0x55 || u[1] !== 0x4c || !UL.ctx) return;
  const dv = new DataView(ab);
  const codec = u[3];
  const playing = (u[5] & 1) === 1;
  const frames = dv.getUint16(6, true);
  const sr = dv.getUint32(8, true);
  const posMs = dv.getInt32(12, true);
  const seq = dv.getUint32(16, true);
  const pos = posMs >= 0 ? posMs / 1000 : -1;
  const payload = u.subarray(20);
  UL.lastPacketAt = performance.now();

  if (codec === 3) {
    const L = new Float32Array(frames), R = new Float32Array(frames);
    for (let i = 0, o = 0; i < frames; i++) {
      let l = payload[o] | (payload[o + 1] << 8) | (payload[o + 2] << 16); o += 3;
      let r = payload[o] | (payload[o + 1] << 8) | (payload[o + 2] << 16); o += 3;
      if (l & 0x800000) l |= ~0xffffff;
      if (r & 0x800000) r |= ~0xffffff;
      L[i] = l / 8388608; R[i] = r / 8388608;
    }
    push(L, R, sr, pos, playing);
  } else if (codec === 2) {
    const L = new Float32Array(frames), R = new Float32Array(frames);
    const pv = new DataView(ab, 20);
    for (let i = 0; i < frames; i++) { L[i] = pv.getInt16(i * 4, true) / 32768; R[i] = pv.getInt16(i * 4 + 2, true) / 32768; }
    push(L, R, sr, pos, playing);
  } else if (codec === 1) {
    if (!UL.decoder) { ensureOpus(); return; }
    if (UL.decoderKind === 'webcodecs') {
      if (UL.decoder.decodeQueueSize > 100) { UL.drops++; engineMsg({ t: 'drop' }); return; }
      UL.metaQ.push({ pos, playing });
      try { UL.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: seq * 10000, data: payload })); }
      catch (_) { UL.metaQ.pop(); }
    } else {
      const r = UL.decoder.decodeFrame(payload);
      if (r && r.samplesDecoded) push(r.channelData[0], r.channelData[1] || r.channelData[0], r.sampleRate || 48000, pos, playing);
    }
  }
}

function push(L, R, sr, pos, playing) {
  const b = UL.batch;
  if (b.n && b.sr !== sr) flush();
  b.sr = sr;
  if (b.n === 0) { b.pos = pos; b.playing = playing; }
  b.L.push(L); b.R.push(R); b.n += L.length;
  if (b.n >= sr * 0.03) flush();
}

function flush() {
  const b = UL.batch;
  if (!b.n) return;
  const L = new Float32Array(b.n), R = new Float32Array(b.n);
  let o = 0;
  for (let i = 0; i < b.L.length; i++) { L.set(b.L[i], o); R.set(b.R[i], o); o += b.L[i].length; }
  schedule(L, R, b.sr, b.pos, b.playing);
  b.L = []; b.R = []; b.n = 0;
}

// Programa cada bloque. Con el motor continuo (player-worklet.js) solo se le entrega el
// audio; la deriva de reloj, los cortes de red y el colchón los maneja ese motor.
// Si el navegador no tiene AudioWorklet se usa la ruta de respaldo de abajo.
function schedule(L, R, sr, pos, playing) {
  if (UL.engine === 'loading') {
    UL.pending.push({ L, R, sr, pos, playing });
    if (UL.pending.length > 100) UL.pending.shift();
    return;
  }
  if (UL.engine === 'worklet') {
    UL.node.port.postMessage({ t: 'push', L, R, sr, pos, playing }, [L.buffer, R.buffer]);
    if (!UL.live) setLive(true);
    return;
  }
  const ctx = UL.ctx;
  const n = L.length;
  const buf = ctx.createBuffer(2, n, sr);
  buf.copyToChannel(L, 0);
  buf.copyToChannel(R, 1);

  const now = ctx.currentTime;
  // Colchon buscado = el que eligio el oyente + el extra que se agrega solo si la red
  // de ese telefono viene cortando (se devuelve solo cuando vuelve a ir fina).
  const tgt = UL.target + UL.extra;
  let buffered = UL.nextTime - now;

  // Resincronizar de golpe solo cuando no queda otra: el colchon se vacio de verdad
  // o se disparo (por ejemplo, la pestana estuvo dormida).
  if (!(buffered > 0.015) || buffered > tgt + 1.0) {
    // Lo ya programado se corta antes de reprogramar: nunca suenan dos partes a la vez.
    if (buffered > 0.015) { for (const s of UL.sources) { try { s.stop(); } catch (_) {} } UL.sources.clear(); }
    if (UL.live) {
      UL.resyncs++;
      UL.lastResyncAt = performance.now();
      // Si se vacio, este telefono necesita mas colchon del que tiene.
      if (buffered <= 0.015) UL.extra = Math.min(0.4, UL.extra + 0.06);
    }
    UL.nextTime = now + UL.target + UL.extra;
    buffered = UL.target + UL.extra;
  } else if (UL.extra > 0 && performance.now() - UL.lastResyncAt > 20000) {
    UL.extra = Math.max(0, UL.extra - 0.0005); // red estable: devolver el extra de a poco
  }

  // En esta ruta de respaldo no se cambia la velocidad por bloque: en varios navegadores
  // eso deja micro-huecos entre bloques (clics). La deriva la corrige el motor continuo.
  const dur = n / sr;

  // En pausa (solo para este oyente): no se reproduce nada, pero se sigue la posición
  // del estudio para que el minuto y los comentarios sigan correctos. El estudio no se entera.
  if (UL.paused) {
    UL.timeline.push({ t: UL.nextTime, pos, playing });
    if (UL.timeline.length > 300) UL.timeline.splice(0, 100);
    UL.nextTime += dur;
    if (!UL.live) setLive(true);
    return;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(UL.bus);
  src.start(UL.nextTime);
  UL.sources.add(src);
  src.onended = () => UL.sources.delete(src);

  UL.timeline.push({ t: UL.nextTime, pos, playing });
  if (UL.timeline.length > 300) UL.timeline.splice(0, 100);
  UL.nextTime += dur;

  if (!UL.live) setLive(true);
}

function currentPosition() {
  if (UL.engine === 'worklet') {
    const w = UL.wl;
    if (!w || !UL.ctx || w.pos < 0) return { pos: -1, playing: false };
    return { pos: w.pos + (w.playing && w.primed ? Math.max(0, UL.ctx.currentTime - w.time) : 0), playing: w.playing };
  }
  if (!UL.ctx || !UL.timeline.length) return { pos: -1, playing: false };
  const now = UL.ctx.currentTime;
  let e = null;
  for (let i = UL.timeline.length - 1; i >= 0; i--) if (UL.timeline[i].t <= now) { e = UL.timeline[i]; break; }
  if (!e) return { pos: -1, playing: false };
  return { pos: e.pos >= 0 ? e.pos + (e.playing ? now - e.t : 0) : -1, playing: e.playing };
}

// ------------------------------------------------------------------ Red
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws?room=${encodeURIComponent(UL.room)}`);
  ws.binaryType = 'arraybuffer';
  UL.ws = ws;
  let pingTimer = null;

  ws.onopen = () => {
    ws.send(JSON.stringify({ t: 'join', room: UL.room, name: UL.name, pass: UL.pass }));
    pingTimer = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'ping', ts: performance.now() })), 3000);
  };

  ws.onmessage = (e) => {
    if (typeof e.data !== 'string') return onBinary(e.data);
    let m; try { m = JSON.parse(e.data); } catch (_) { return; }
    handle(m);
  };

  ws.onclose = () => {
    clearInterval(pingTimer);
    stopTalk(true);
    if (UL.fatal) return;
    if (UL.rejoin) { UL.rejoin = false; connect(); return; }   // cambio de nombre: volver a entrar ya
    setLive(false, t('o_reconnecting'));
    setPill('wait', t('p_reconnecting'));
    setTimeout(connect, 1500);
  };
}

// La sesión terminó de forma voluntaria (el estudio cerró el plugin/el DAW o apagó GO LIVE):
// mostramos una pantalla de agradecimiento y dejamos de intentar reconectar.
function showEnded(studioName) {
  UL.fatal = true;
  try { UL.ws && UL.ws.close(); } catch (_) {}
  stopTalk(true);
  const name = studioName || UL.studio || t('ended_fallback');
  $('#endedBody').textContent = t('ended_body').replace('{studio}', name);
  show('#ended');
}

// El link ya no sirve: el estudio terminó hace más de 10 minutos. Sin reconexión.
function showClosed() {
  UL.fatal = true;
  try { UL.ws && UL.ws.close(); } catch (_) {}
  stopTalk(true);
  const h = $('#ended h1');
  h.dataset.i18n = 'closed_h1'; h.textContent = t('closed_h1');
  $('#endedBody').textContent = t('closed_body');
  forgetName();
  setPill('off', t('p_closed'));
  show('#ended');
}

function handle(m) {
  switch (m.t) {
    case 'closed':
      showClosed();
      break;
    case 'joined':
      $('#feed').innerHTML = '';
      (m.history || []).forEach(addMessage);
      setStudio(m.name);
      if (UL.pendingChat && UL.ws && UL.ws.readyState === 1) { UL.ws.send(JSON.stringify(UL.pendingChat)); UL.pendingChat = null; }
      if (!m.live) { setLive(false, t('o_waiting')); setPill('wait', t('p_waiting')); }
      setTimeout(() => window.dispatchEvent(new Event('ul:joined')), 3000);
      break;
    case 'live':
      setTalkbackAllowed(m.talkback !== false);
      setStudio(m.name);
      setFormat(m.format);
      setPill('live', t('p_live'));
      setOverlay(true, t('o_sync'));
      break;
    case 'format':
      setFormat(m.format);
      break;
    case 'offline':
      setLive(false, t('o_paused'));
      setPill('off', t('p_paused'));
      break;
    case 'ended':
      showEnded(m.name || UL.studio);
      break;
    case 'listeners':
      UL.listeners = m.n;
      $('#studioEyebrow').textContent = m.n > 1 ? `${t('live_from')} · ${m.n} ${t('listening')}` : t('live_from');
      break;
    case 'chat':
      addMessage(m);
      break;
    case 'talkback':
      setTalkbackAllowed(m.enabled);
      break;
    case 'talk':
      if (m.on && !TB.on) setTalkStatus(`${m.from} ${t('tb_other')}`);
      if (!m.on && !TB.on) setTalkStatus(TB.allowed ? t('tb_idle') : t('tb_disabled'));
      break;
    case 'talk_denied':
      stopTalk(true);
      toast(m.reason === 'busy' ? `${m.from} ${t('tb_busy')}` :
            m.reason === 'disabled' ? t('tb_disabled') : t('tb_offline'));
      break;
    case 'pong':
      UL.rtt = (performance.now() - m.ts) / 1000;
      break;
    case 'error':
      if (m.code === 'need_password' || m.code === 'bad_password') {
        UL.fatal = true; UL.ws && UL.ws.close();
        $('#passWrap').classList.remove('hidden');
        const err = $('#joinError');
        err.textContent = m.code === 'bad_password' && UL.pass ? t('e_badpass') : t('e_needpass');
        err.classList.remove('hidden');
        show('#join'); $('#passInput').focus();
      } else if (m.code === 'full') {
        UL.fatal = true; setLive(false, t('e_full'));
      }
      break;
  }
}

// ------------------------------------------------------------------ UI
function setPill(kind, text) {
  const p = $('#pill');
  p.classList.remove('hidden', 'live', 'off', 'wait');
  p.classList.add(kind);
  $('#pillText').textContent = text;
}

function setOverlay(visible, text) {
  $('#overlay').classList.toggle('gone', !visible);
  if (text) $('#overlayText').textContent = text;
}

function setLive(live, text) {
  UL.live = live;
  setOverlay(!live, text);
  if (live) setPill('live', t('p_live'));
}

function setStudio(name) {
  if (!name) return;
  UL.studio = name;
  $('#studioName').textContent = name;
  document.title = `${name} · UnityLink`;
  if ('mediaSession' in navigator) {
    try { navigator.mediaSession.metadata = new MediaMetadata({ title: t('media_title'), artist: name, album: 'UnityLink' }); } catch (_) {}
  }
}

function setFormat(f) {
  if (!f) return;
  UL.format = f;
  $('#codecLabel').textContent = f.codec === 'pcm24'
    ? `LOSSLESS 24-BIT · ${(f.sr / 1000).toFixed(1).replace('.0', '')} KHZ`
    : `OPUS · ${f.kbps || ''} KBPS`;
}

function addMessage(m) {
  const el = document.createElement('div');
  el.className = 'msg' + (m.role === 'studio' ? ' studio' : '');
  // Las respuestas del estudio no llevan minuto: el estudio solo responde mensajes.
  const tEl = m.role === 'studio' ? null : document.createElement('span');
  if (tEl) { tEl.className = 't'; tEl.textContent = fmtTime(m.pos); }
  const body = document.createElement('div');
  const who = document.createElement('div'); who.className = 'who'; who.textContent = m.role === 'studio' ? (UL.studio || t('studio')) : m.from;
  const txt = document.createElement('div'); txt.className = 'txt'; txt.textContent = m.text;
  body.append(who, txt);
  if (tEl) el.append(tEl, body); else el.append(body);
  const feed = $('#feed');
  feed.append(el);
  feed.scrollTop = feed.scrollHeight;
}

$('#chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#chatInput').value.trim();
  if (!text || !UL.ws || UL.ws.readyState !== 1) return;
  const { pos } = currentPosition();
  if (!UL.name) { askName(); return; }
  const msg = { t: 'chat', text, name: UL.name, pos: pos >= 0 ? pos : undefined };
  UL.ws.send(JSON.stringify(msg));
  $('#chatInput').value = '';
});

// Antes de escribir el primer comentario se pide el nombre (una sola vez) en una ventanita.
function askName() {
  $('#chatInput').blur();
  $('#modalName').value = '';
  $('#nameModal').classList.remove('hidden');
  setTimeout(() => $('#modalName').focus(), 60);
}
$('#chatInput').addEventListener('focus', () => { if (!UL.name) askName(); });
$('#nameForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const nm = $('#modalName').value.trim();
  if (!nm) { $('#modalName').focus(); return; }
  UL.name = nm; rememberName(nm); $('#nameInput').value = nm;
  $('#nameModal').classList.add('hidden');
  setTimeout(() => $('#chatInput').focus(), 60);   // ya puede escribir con su nombre
});

for (const b of document.querySelectorAll('.quick button')) {
  b.addEventListener('click', () => { $('#chatInput').value = t(b.dataset.q); $('#chatInput').focus(); });
}

for (const b of document.querySelectorAll('#latencySeg button')) {
  b.addEventListener('click', () => {
    for (const o of document.querySelectorAll('#latencySeg button')) o.classList.remove('on');
    b.classList.add('on');
    UL.target = parseFloat(b.dataset.l);
    UL.extra = 0; UL.resyncs = 0;
    UL.nextTime = 0; // re-sincroniza con el nuevo buffer
    engineMsg({ t: 'target', target: UL.target, reset: true });
    store.set('ul_latency', b.dataset.l);
  });
}
{
  const saved = store.get('ul_latency');
  const btn = saved && document.querySelector(`#latencySeg button[data-l="${saved}"]`);
  if (btn) btn.click();
}

$('#volume').addEventListener('input', (e) => {
  UL.volumeDb = parseFloat(e.target.value);
  updateVolLabel();
  applyGain();
});
$('#volume').addEventListener('dblclick', () => { $('#volume').value = 0; $('#volume').dispatchEvent(new Event('input')); });
// Pausa / Escuchar: solo afecta a este oyente. El estudio sigue transmitiendo y los demás
// oyentes no se ven afectados. Al volver a escuchar se retoma en vivo (no se acumula retraso).
function setPaused(p) {
  UL.paused = p;
  if (p) { for (const s of UL.sources) { try { s.stop(); } catch (_) {} } UL.sources.clear(); }
  else if (UL.ctx) UL.ctx.resume();
  UL.nextTime = 0;
  engineMsg({ t: 'pause', paused: p });
  const b = $('#pauseBtn');
  b.classList.toggle('paused', p);
  b.setAttribute('aria-label', p ? t('resume') : t('pause'));
  b.title = p ? t('resume') : t('pause');
  if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = p ? 'paused' : 'playing'; } catch (_) {} }
}
$('#pauseBtn').addEventListener('click', () => setPaused(!UL.paused));
if ('mediaSession' in navigator) {
  try {
    navigator.mediaSession.setActionHandler('pause', () => setPaused(true));
    navigator.mediaSession.setActionHandler('play', () => setPaused(false));
  } catch (_) {}
}

$('#muteBtn').addEventListener('click', () => {
  UL.muted = !UL.muted;
  $('#muteBtn').textContent = UL.muted ? t('unmute') : t('mute');
  applyGain();
});
function applyGain() {
  if (!UL.gain) return;
  const duck = TB.on && $('#duckChk').checked ? -18 : 0;
  const g = UL.muted ? 0 : Math.pow(10, (UL.volumeDb + duck) / 20);
  UL.gain.gain.setTargetAtTime(g, UL.ctx.currentTime, 0.03);
}

// ------------------------------------------------------------------ Visualizador
const canvas = $('#viz');
const g = canvas.getContext('2d');
let wave = new Float32Array(2048), spec = new Uint8Array(1024), t0 = performance.now();

// Onda suavizada: en vez de dibujar la muestra cruda de cada frame (se ve dispersa/caótica),
// cada punto se acerca con suavizado exponencial hacia el valor real → movimiento fluido y profesional.
const PTS = 160;
const smoothWave = new Float32Array(PTS + 1);
// Partículas que flotan sobre la onda, su altura seguida de la amplitud en ese punto.
const PARTICLES = 26;
const particles = Array.from({ length: PARTICLES }, (_, i) => ({ x: Math.random(), spd: 0.05 + Math.random() * 0.09, off: Math.random() * Math.PI * 2, r: 1.2 + Math.random() * 1.8 }));

// Los números (ms, dBFS) solo se refrescan cada ~180 ms: a 60 fps cambian tan rápido que no se alcanzan a leer.
let lastUiText = 0;
const UI_TEXT_MS = 180;

function frame() {
  requestAnimationFrame(frame);
  if ($('#player').classList.contains('hidden')) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth * dpr, h = canvas.clientHeight * dpr;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  g.clearRect(0, 0, w, h);

  const now = (performance.now() - t0) / 1000;
  const live = UL.live && UL.analyser;
  if (live) { UL.analyser.getFloatTimeDomainData(wave); UL.analyser.getByteFrequencyData(spec); }

  const grad = g.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#3fa9ff'); grad.addColorStop(1, '#2ef2c9');

  // espectro
  const bars = 72;
  for (let i = 0; i < bars; i++) {
    const idx = Math.floor(Math.pow(i / bars, 1.8) * 600) + 2;
    const v = live ? spec[idx] / 255 : 0.04 + 0.03 * Math.sin(now * 1.5 + i * 0.35);
    const bw = w / bars;
    const bh = v * h * 0.55;
    g.globalAlpha = 0.16;
    g.fillStyle = grad;
    g.fillRect(i * bw + bw * 0.2, h - bh, bw * 0.6, bh);
  }
  g.globalAlpha = 1;

  // onda — se suaviza punto a punto para que el movimiento sea fluido, no disperso
  const midY = h * 0.45;
  for (let i = 0; i <= PTS; i++) {
    let target;
    if (live) {
      const k = Math.floor((i / PTS) * (wave.length - 1));
      target = wave[k] * h * 0.38;
    } else {
      target = Math.sin(i / PTS * Math.PI * 4 + now * 2) * h * 0.05 * Math.sin(i / PTS * Math.PI);
    }
    // Suavizado más fuerte cuando hay señal real (evita el salto errático), más ligero en reposo.
    const k2 = live ? 0.22 : 0.12;
    smoothWave[i] += (target - smoothWave[i]) * k2;
  }

  // área rellena bajo la onda, para una sensación más sólida y profesional
  g.beginPath();
  g.moveTo(0, h);
  for (let i = 0; i <= PTS; i++) g.lineTo((i / PTS) * w, midY + smoothWave[i]);
  g.lineTo(w, h);
  g.closePath();
  const fill = g.createLinearGradient(0, 0, 0, h);
  fill.addColorStop(0, 'rgba(46,242,201,.16)');
  fill.addColorStop(1, 'rgba(46,242,201,0)');
  g.fillStyle = fill;
  g.fill();

  // línea principal
  g.lineWidth = 2.5 * dpr;
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.strokeStyle = grad;
  g.shadowColor = 'rgba(46,242,201,.5)';
  g.shadowBlur = 14 * dpr;
  g.beginPath();
  for (let i = 0; i <= PTS; i++) {
    const x = (i / PTS) * w, y = midY + smoothWave[i];
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  g.shadowBlur = 0;

  // partículas: puntos de luz que flotan sobre la onda, su altura sigue la amplitud real
  for (const p of particles) {
    p.x += p.spd * 0.0035;
    if (p.x > 1) p.x -= 1;
    const idx = Math.min(PTS, Math.max(0, Math.round(p.x * PTS)));
    const y = midY + smoothWave[idx] + Math.sin(now * 1.3 + p.off) * 4 * dpr;
    const alpha = 0.25 + Math.min(1, Math.abs(smoothWave[idx]) / (h * 0.1)) * 0.5;
    g.beginPath();
    g.fillStyle = `rgba(63,169,255,${alpha.toFixed(2)})`;
    g.arc(p.x * w, y, p.r * dpr, 0, Math.PI * 2);
    g.fill();
  }

  const nowMs = performance.now();
  const doText = nowMs - lastUiText >= UI_TEXT_MS;
  if (doText) lastUiText = nowMs;

  // medidor de nivel (pre-volumen = lo que sale del estudio) — en RMS, no en pico
  if (live) {
    let sumSq = 0;
    for (let i = 0; i < wave.length; i++) sumSq += wave[i] * wave[i];
    const rms = Math.sqrt(sumSq / wave.length);
    const db = rms > 0 ? 20 * Math.log10(rms) : -100;
    if (db >= UL.peakHold) { UL.peakHold = db; UL.peakHoldUntil = nowMs + 1500; }
    else if (nowMs > UL.peakHoldUntil) UL.peakHold = Math.max(db, UL.peakHold - 0.6);
    const norm = (d) => Math.max(0, Math.min(1, (d + 50) / 50));
    const m = $('.meter');
    m.style.setProperty('--mw', m.clientWidth + 'px');
    $('#meterFill').style.width = (norm(db) * 100) + '%';
    $('#meterHold').style.left = `calc(${norm(UL.peakHold) * 100}% - 2px)`;
    if (doText) {
      const pl = $('#peakLabel');
      pl.textContent = UL.peakHold <= -99 ? '-INF dBFS RMS' : `${t('peak')} ${UL.peakHold.toFixed(1)} dBFS RMS`;
    }
  }

  // posición / estado
  const cp = currentPosition();
  const pos = cp.pos, playing = cp.playing && UL.live;
  if (doText) {
    $('#position').textContent = fmtTime(pos);
    $('#stamp').textContent = fmtTime(pos);
  }
  const st = $('#playState');
  st.textContent = UL.paused ? '❚❚ ' + t('paused') : playing ? '▶ ' + t('playing') : '❚❚ ' + t('stopped');
  st.classList.toggle('playing', playing && !UL.paused);

  if (UL.ctx && doText) {
    const w = UL.engine === 'worklet' ? UL.wl : null;
    if (w) { UL.resyncs = w.cuts + w.skips + w.drops; if (w.lastCutAt > 0) UL.lastResyncAt = UL.wlAt - (w.time - w.lastCutAt) * 1000; }
    const buffer = w ? Math.max(0, w.buffered) : Math.max(0, UL.nextTime - UL.ctx.currentTime);
    const out = (UL.ctx.outputLatency || 0) + (UL.ctx.baseLatency || 0);
    const ms = Math.round((buffer + out + UL.rtt / 2) * 1000);
    // Si hubo cortes hace poco se muestra cuántos: sirve para saber si la red del
    // oyente viene mal sin tener que adivinar. Desaparece solo cuando deja de pasar.
    const cuts = UL.resyncs && performance.now() - UL.lastResyncAt < 60000 ? ` · ⟳${UL.resyncs}` : '';
    $('#latencyLabel').textContent = UL.live ? `≈ ${ms} MS${cuts}` : '— MS';
  }

  if (UL.live && performance.now() - UL.lastPacketAt > 2500) {
    setLive(false, t('o_nosignal'));
    setPill('wait', t('p_nosignal'));
  }
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------ Talkback (cliente -> estudio)
const TB = { stream: null, node: null, enc: null, kind: null, on: false, locked: false, allowed: true,
             seq: 0, ts: 0, acc: new Float32Array(0), rpos: 0, rlast: 0, level: 0, starting: false,
             src: null, sink: null, worklet: null, relT: 0 };

function toast(text, ms) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms || 2800);
}

function setTalkStatus(text) { $('#talkStatus').textContent = text; }

function setTalkbackAllowed(ok) {
  TB.allowed = ok;
  $('#talkCard').classList.toggle('disabled', !ok);
  $('#talkBtn').disabled = !ok;
  if (!ok) { stopTalk(true); setTalkStatus(t('tb_disabled')); }
  else if (!TB.on) setTalkStatus(t('tb_idle'));
}

async function ensureMic() {
  if (TB.stream) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast(t('mic_unsupported')); return false; }
  setAudioSession('play-and-record');   // Safari: sin esto el micrófono se rechaza
  try {
    TB.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (err) {
    setAudioSession('playback');
    try { console.warn('UnityLink talkback: getUserMedia falló', err && err.name, err && err.message); } catch (_) {}
    const ua = navigator.userAgent;
    // iOS obliga a TODOS los navegadores (Safari, Chrome/CriOS, Firefox/FxiOS, etc.) a usar el
    // motor WebKit de Apple, así que comparten la misma restricción de permisos de micrófono
    // por sitio — no es exclusivo de "Safari" como marca. (iPadOS con teclado reporta un user
    // agent de "Macintosh", por eso se distingue con maxTouchPoints).
    const isIOS = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const isMacSafari = /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua);
    const isMacChrome = /Macintosh/.test(ua) && /Chrome/.test(ua) && navigator.maxTouchPoints <= 1;
    const isWebKitApple = isIOS || isMacSafari;

    // La Navegación Privada en iOS bloquea el micrófono por completo (no hay almacenamiento
    // persistente de permisos en una pestaña privada), aunque el sistema diga que el permiso
    // está concedido. Lo detectamos con una estimación de cuota de almacenamiento, que es muy
    // baja en modo privado.
    let privateMode = false;
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const { quota } = await navigator.storage.estimate();
        if (quota && quota < 120 * 1024 * 1024) privateMode = true;
      }
    } catch (_) {}

    if (err && err.name === 'NotAllowedError' && privateMode && isIOS) toast(t('mic_private'), 8000);
    else if (err && err.name === 'NotAllowedError' && isWebKitApple) toast(t('mic_denied_safari'), 7000);
    else if (err && err.name === 'NotAllowedError' && isMacChrome) toast(t('mic_denied_chrome'), 7000);
    else if (err && err.name === 'NotAllowedError') toast(t('mic_denied'));
    else toast(t('mic_error') + (err && err.name ? ` (${err.name})` : ''), 6000);
    return false;
  }
  const ctx = UL.ctx;
  const src = ctx.createMediaStreamSource(TB.stream);
  const sink = ctx.createGain(); sink.gain.value = 0; // nunca te escuchas a ti mismo
  TB.src = src; TB.sink = sink;
  try {
    const code = `class C extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('ul-mic',C);`;
    if (!TB.worklet) TB.worklet = ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
    await TB.worklet;
    TB.node = new AudioWorkletNode(ctx, 'ul-mic', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
    TB.node.port.onmessage = (e) => onMic(e.data);
  } catch (_) {
    TB.node = ctx.createScriptProcessor(1024, 1, 1);
    TB.node.onaudioprocess = (e) => onMic(new Float32Array(e.inputBuffer.getChannelData(0)));
  }
  src.connect(TB.node); TB.node.connect(sink); sink.connect(ctx.destination);

  if ('AudioEncoder' in window) {
    try {
      const cfg = { codec: 'opus', sampleRate: 48000, numberOfChannels: 1, bitrate: 64000 };
      if ((await AudioEncoder.isConfigSupported(cfg)).supported) {
        TB.enc = new AudioEncoder({
          output: (chunk) => {
            const b = new Uint8Array(chunk.byteLength);
            chunk.copyTo(b);
            sendTalk(1, Math.round((chunk.duration || 20000) * 0.048), 48000, b);
          },
          error: () => { TB.enc = null; TB.kind = 'pcm'; },
        });
        TB.enc.configure(cfg);
        TB.kind = 'opus';
      }
    } catch (_) {}
  }
  if (!TB.kind) TB.kind = 'pcm';
  return true;
}

// En Safari se suelta el micrófono unos segundos después de dejar de hablar, para volver
// al modo 'playback' (mejor calidad de la música). En otros navegadores se mantiene abierto.
function releaseMic() {
  if (TB.on || TB.locked || TB.starting || !TB.stream || !navigator.audioSession) return;
  try { TB.stream.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
  for (const n of [TB.src, TB.node, TB.sink]) { try { n && n.disconnect(); } catch (_) {} }
  try { TB.enc && TB.enc.close(); } catch (_) {}
  TB.stream = TB.src = TB.node = TB.sink = TB.enc = null;
  TB.kind = null;
  setAudioSession('playback');
}

function resampleTo48k(input) {
  const ratio = UL.ctx.sampleRate / 48000;
  if (ratio === 1) return input;
  const out = [];
  let pos = TB.rpos;
  while (pos < input.length - 1) {
    const i = Math.floor(pos), f = pos - i;
    const a = i < 0 ? TB.rlast : input[i], b = input[i + 1];
    out.push(a + (b - a) * f);
    pos += ratio;
  }
  TB.rpos = pos - input.length;
  TB.rlast = input[input.length - 1];
  return Float32Array.from(out);
}

function onMic(f32) {
  let pk = 0;
  for (let i = 0; i < f32.length; i++) pk = Math.max(pk, Math.abs(f32[i]));
  TB.level = Math.max(pk, TB.level * 0.85);
  if (!TB.on) return;

  const x = resampleTo48k(f32);
  const acc = new Float32Array(TB.acc.length + x.length);
  acc.set(TB.acc); acc.set(x, TB.acc.length);
  const frame = TB.kind === 'opus' ? 960 : 480;
  let o = 0;
  for (; o + frame <= acc.length; o += frame) {
    const chunk = acc.slice(o, o + frame);
    if (TB.kind === 'opus' && TB.enc) {
      TB.enc.encode(new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: frame, numberOfChannels: 1, timestamp: TB.ts, data: chunk }));
      TB.ts += 20000;
    } else {
      const pcm = new Uint8Array(frame * 2);
      const dv = new DataView(pcm.buffer);
      for (let i = 0; i < frame; i++) dv.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(chunk[i] * 32767))), true);
      sendTalk(2, frame, 48000, pcm);
    }
  }
  TB.acc = acc.slice(o);
}

function sendTalk(codec, frames, sr, payload) {
  const ws = UL.ws;
  if (!ws || ws.readyState !== 1 || ws.bufferedAmount > 256 * 1024) return;
  const p = new Uint8Array(20 + payload.length);
  const dv = new DataView(p.buffer);
  p[0] = 0x55; p[1] = 0x4c; p[2] = 1; p[3] = codec; p[4] = 1; p[5] = 0;
  dv.setUint16(6, frames, true); dv.setUint32(8, sr, true); dv.setInt32(12, -1, true); dv.setUint32(16, TB.seq++, true);
  p.set(payload, 20);
  ws.send(p);
}

async function startTalk() {
  if (TB.on || TB.starting || !TB.allowed || !UL.ctx) return;
  clearTimeout(TB.relT);
  TB.starting = true;
  const ok = await ensureMic();
  TB.starting = false;
  if (!ok) return;
  TB.acc = new Float32Array(0);
  TB.on = true;
  UL.ws && UL.ws.readyState === 1 && UL.ws.send(JSON.stringify({ t: 'talk', on: true }));
  $('#talkBtn').classList.add('on');
  $('#talkLabel').textContent = t('tb_talking');
  setTalkStatus(t('tb_heard'));
  applyGain();
}

function stopTalk(force) {
  if (TB.locked && !force) return;
  if (force) { TB.locked = false; $('#lockBtn').classList.remove('on'); $('#lockBtn').textContent = t('tb_lock'); }
  if (!TB.on) return;
  TB.on = false;
  UL.ws && UL.ws.readyState === 1 && UL.ws.send(JSON.stringify({ t: 'talk', on: false }));
  $('#talkBtn').classList.remove('on');
  $('#talkLabel').textContent = t('tb_hold');
  if (TB.allowed) setTalkStatus(t('tb_idle'));
  applyGain();
  clearTimeout(TB.relT);
  TB.relT = setTimeout(releaseMic, 4000);
}

{
  const btn = $('#talkBtn');
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); btn.setPointerCapture(e.pointerId); startTalk(); });
  const up = () => stopTalk(false);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  $('#lockBtn').addEventListener('click', async () => {
    if (TB.locked) { stopTalk(true); return; }
    TB.locked = true;
    $('#lockBtn').classList.add('on');
    $('#lockBtn').textContent = t('tb_unlock');
    await startTalk();
    if (!TB.on) stopTalk(true);
  });
  $('#duckChk').addEventListener('change', applyGain);
  document.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); startTalk(); } });
  document.addEventListener('keyup', (e) => { if (e.code === 'Space' && document.activeElement.tagName !== 'INPUT') stopTalk(false); });
  setInterval(() => { btn.style.setProperty('--lvl', TB.on ? Math.min(1, TB.level * 3).toFixed(2) : 0); TB.level *= 0.9; }, 60);
}

// ------------------------------------------------------------------ Instalar como app (PWA)
// Android/Chrome tiene su propio aviso nativo para instalar; aquí lo reforzamos con un banner
// propio (mismo botón = "Aceptar" dispara el diálogo del sistema). iOS no tiene instalación
// automática (restricción de Apple): mostramos instrucciones guiadas para Compartir → Añadir a inicio.
// Cualquier otro navegador (Firefox en Android, etc., que no soporta "beforeinstallprompt")
// recibe instrucciones genéricas de su propio menú. El ícono instalado siempre abre "/"
// (la pantalla para ingresar un código o link), nunca una sesión específica — así sirve
// para cualquier sesión futura, no solo la que estaba viendo cuando se instaló.
(function setupInstallBanner() {
  const KEY = 'ul_install_dismissed_at';
  const DISMISS_DAYS = 14;
  const isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  if (isStandalone) return;

  const dismissedAt = parseInt(store.get(KEY) || '0', 10);
  if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 86400000) return;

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
    window.addEventListener('ul:joined', () => buildBanner(t('install_body_ios'), false), { once: true });
    return;
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });
  window.addEventListener('ul:joined', () => {
    // Le damos un instante a "beforeinstallprompt" (Chromium) antes de decidir si mostramos
    // el botón de instalar o, si el navegador no lo soporta (Firefox, etc.), instrucciones
    // genéricas del menú del navegador.
    setTimeout(() => {
      if (deferredPrompt) buildBanner(t('install_body_android'), true);
      else buildBanner(t('install_body_generic'), false);
    }, 1200);
  }, { once: true });
})();

applyLanguage();
boot();
