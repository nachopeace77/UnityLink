// UnityLink web player — recibe Opus / PCM 24-bit por WebSocket y lo reproduce con Web Audio.
const $ = (s) => document.querySelector(s);
const show = (id) => { for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden'); $(id).classList.remove('hidden'); };
const fmtTime = (s) => (s == null || s < 0) ? '--:--' : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
                set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };

const UL = {
  room: '', name: '', pass: '', ws: null, fatal: false,
  ctx: null, bus: null, gain: null, analyser: null, nextTime: 0, target: 0.18, volumeDb: 0, muted: false,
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
    listen_live: 'Escuchar en vivo',
    join_hint: 'Usa audífonos o monitores para escuchar los detalles. Funciona en iPhone, Android, tablet y computadora.',
    live_from: 'EN VIVO DESDE', listening: 'ESCUCHANDO', studio: 'Estudio',
    volume: 'Volumen', level: 'Nivel recibido', latency: 'Latencia', lat_low: 'Baja', lat_normal: 'Normal', lat_stable: 'Estable',
    mute: 'Silenciar', unmute: 'Activar audio', vol_unity: '0.0 dB · igual al estudio', peak: 'PICO',
    playing: 'REPRODUCIENDO', stopped: 'DETENIDO',
    tb_title: 'TALKBACK · HÁBLALE AL ESTUDIO', tb_lock: 'Dejar abierto', tb_unlock: 'Cerrar micrófono', tb_duck: 'Bajar la música mientras hablo',
    tb_hold: 'Mantén para hablar', tb_talking: 'Hablando…', tb_heard: 'El estudio te está escuchando.',
    tb_idle: 'Mantén pulsado el botón y habla. El estudio te escucha en sus monitores.',
    tb_disabled: 'El estudio desactivó el talkback.', tb_offline: 'El estudio no está en vivo',
    tb_other: 'está hablando con el estudio…', tb_busy: 'está hablando, espera un momento',
    mic_unsupported: 'Tu navegador no permite usar el micrófono aquí (se necesita https)', mic_denied: 'Permite el micrófono para hablar con el estudio',
    notes_title: 'COMENTARIOS PARA EL ESTUDIO', notes_sub: 'Cada comentario se marca con el minuto exacto de la canción.',
    chat_ph: 'Ej. sube un poco la voz en el coro', send: 'Enviar',
    q_vocal: 'Sube la voz aquí', q_bass: 'Más bajo aquí', q_verb: 'Menos reverb aquí', q_bright: 'Más brillo aquí', q_love: 'Me encanta esta parte',
    q_vocal_l: '+ Voz', q_bass_l: '+ Bajo', q_verb_l: '− Reverb', q_bright_l: '+ Brillo', q_love_l: 'Me encanta',
    p_connecting: 'CONECTANDO', p_reconnecting: 'RECONECTANDO', p_waiting: 'EN ESPERA', p_live: 'EN VIVO', p_paused: 'EN PAUSA', p_nosignal: 'SIN SEÑAL',
    o_waiting: 'Esperando a que el estudio salga en vivo…', o_reconnecting: 'Reconectando…', o_sync: 'Sincronizando audio…',
    o_paused: 'El estudio pausó la transmisión. Vuelve en un momento.', o_nosignal: 'Señal interrumpida. Esperando audio del estudio…',
    e_badpass: 'Contraseña incorrecta.', e_needpass: 'Esta sala tiene contraseña.', e_full: 'La sala está llena.',
    media_title: 'Sesión en vivo',
  },
  en: {
    home_h1a: 'Hear the session', home_h1b: 'in real time.',
    home_lead: 'Your engineer sent you a code or a link. Enter it to hear the mix live, in studio quality, from anywhere in the world.',
    room_code: 'Room code', enter: 'Enter', room: 'ROOM',
    join_h1a: 'You are invited to hear', join_h1b: 'the session live.',
    your_name: 'Your name', name_ph: 'e.g. Anna', password: 'Password', pass_ph: 'The one the studio gave you',
    listen_live: 'Listen live',
    join_hint: 'Use headphones or monitors to hear the details. Works on iPhone, Android, tablet and computer.',
    live_from: 'LIVE FROM', listening: 'LISTENING', studio: 'Studio',
    volume: 'Volume', level: 'Incoming level', latency: 'Latency', lat_low: 'Low', lat_normal: 'Normal', lat_stable: 'Stable',
    mute: 'Mute', unmute: 'Unmute', vol_unity: '0.0 dB · same as the studio', peak: 'PEAK',
    playing: 'PLAYING', stopped: 'STOPPED',
    tb_title: 'TALKBACK · TALK TO THE STUDIO', tb_lock: 'Keep open', tb_unlock: 'Close mic', tb_duck: 'Lower the music while I talk',
    tb_hold: 'Hold to talk', tb_talking: 'Talking…', tb_heard: 'The studio can hear you.',
    tb_idle: 'Hold the button and speak. The studio hears you on its monitors.',
    tb_disabled: 'The studio turned talkback off.', tb_offline: 'The studio is not live',
    tb_other: 'is talking to the studio…', tb_busy: 'is talking, please wait a moment',
    mic_unsupported: 'Your browser does not allow the microphone here (https is required)', mic_denied: 'Allow the microphone to talk to the studio',
    notes_title: 'NOTES FOR THE STUDIO', notes_sub: 'Every comment is stamped with the exact time in the song.',
    chat_ph: 'e.g. bring the vocal up a little in the chorus', send: 'Send',
    q_vocal: 'Vocal up here', q_bass: 'More bass here', q_verb: 'Less reverb here', q_bright: 'More brightness here', q_love: 'Love this part',
    q_vocal_l: '+ Vocal', q_bass_l: '+ Bass', q_verb_l: '− Reverb', q_bright_l: '+ Bright', q_love_l: 'Love it',
    p_connecting: 'CONNECTING', p_reconnecting: 'RECONNECTING', p_waiting: 'WAITING', p_live: 'LIVE', p_paused: 'PAUSED', p_nosignal: 'NO SIGNAL',
    o_waiting: 'Waiting for the studio to go live…', o_reconnecting: 'Reconnecting…', o_sync: 'Syncing audio…',
    o_paused: 'The studio paused the stream. Back in a moment.', o_nosignal: 'Signal interrupted. Waiting for studio audio…',
    e_badpass: 'Wrong password.', e_needpass: 'This room has a password.', e_full: 'The room is full.',
    media_title: 'Live session',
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

function boot() {
  UL.room = roomFromUrl();
  if (!UL.room) { show('#home'); return; }
  $('#joinRoom').textContent = UL.room.replace(/^(.{3})(.+)$/, '$1 $2');
  $('#nameInput').value = store.get('ul_name') || '';
  show('#join');
}

$('#codeForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('#codeInput').value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (code.length >= 4) location.href = `/r/${code}`;
});

$('#joinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  UL.name = $('#nameInput').value.trim() || 'Cliente';
  UL.pass = $('#passInput').value;
  store.set('ul_name', UL.name);
  $('#joinError').classList.add('hidden');
  startAudio();           // debe ocurrir dentro del gesto del usuario (iOS / Chrome)
  show('#player');
  setPill('wait', t('p_connecting'));
  ensureOpus();
  UL.fatal = false;
  connect();
});

// ------------------------------------------------------------------ Audio
function startAudio() {
  if (UL.ctx) { UL.ctx.resume(); return; }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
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
  // desbloqueo silencioso (Safari)
  const b = UL.ctx.createBuffer(1, 1, UL.ctx.sampleRate);
  const s = UL.ctx.createBufferSource(); s.buffer = b; s.connect(UL.ctx.destination); s.start(0);
  UL.ctx.resume();
  requestWakeLock();
}

async function requestWakeLock() {
  try { if ('wakeLock' in navigator) UL.wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && UL.ctx) { UL.ctx.resume(); requestWakeLock(); }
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
      if (UL.decoder.decodeQueueSize > 40) return;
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

function schedule(L, R, sr, pos, playing) {
  const ctx = UL.ctx;
  const n = L.length;
  const buf = ctx.createBuffer(2, n, sr);
  buf.copyToChannel(L, 0);
  buf.copyToChannel(R, 1);

  const now = ctx.currentTime;
  if (UL.nextTime < now + 0.012 || UL.nextTime > now + UL.target + 0.4) UL.nextTime = now + UL.target;

  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(UL.bus);
  src.start(UL.nextTime);

  UL.timeline.push({ t: UL.nextTime, pos, playing });
  if (UL.timeline.length > 300) UL.timeline.splice(0, 100);
  UL.nextTime += n / sr;

  if (!UL.live) setLive(true);
}

function currentPosition() {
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
    setLive(false, t('o_reconnecting'));
    setPill('wait', t('p_reconnecting'));
    setTimeout(connect, 1500);
  };
}

function handle(m) {
  switch (m.t) {
    case 'joined':
      $('#feed').innerHTML = '';
      (m.history || []).forEach(addMessage);
      setStudio(m.name);
      if (!m.live) { setLive(false, t('o_waiting')); setPill('wait', t('p_waiting')); }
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
  const tEl = document.createElement('span'); tEl.className = 't'; tEl.textContent = fmtTime(m.pos);
  const body = document.createElement('div');
  const who = document.createElement('div'); who.className = 'who'; who.textContent = m.role === 'studio' ? (UL.studio || t('studio')) : m.from;
  const txt = document.createElement('div'); txt.className = 'txt'; txt.textContent = m.text;
  body.append(who, txt);
  el.append(tEl, body);
  const feed = $('#feed');
  feed.append(el);
  feed.scrollTop = feed.scrollHeight;
}

$('#chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#chatInput').value.trim();
  if (!text || !UL.ws || UL.ws.readyState !== 1) return;
  const { pos } = currentPosition();
  UL.ws.send(JSON.stringify({ t: 'chat', text, pos: pos >= 0 ? pos : undefined }));
  $('#chatInput').value = '';
});

for (const b of document.querySelectorAll('.quick button')) {
  b.addEventListener('click', () => { $('#chatInput').value = t(b.dataset.q); $('#chatInput').focus(); });
}

for (const b of document.querySelectorAll('#latencySeg button')) {
  b.addEventListener('click', () => {
    for (const o of document.querySelectorAll('#latencySeg button')) o.classList.remove('on');
    b.classList.add('on');
    UL.target = parseFloat(b.dataset.l);
    UL.nextTime = 0; // re-sincroniza con el nuevo buffer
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

  // espectro
  const bars = 72;
  const grad = g.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#3fa9ff'); grad.addColorStop(1, '#2ef2c9');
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

  // onda
  g.lineWidth = 3 * dpr;
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.strokeStyle = grad;
  g.shadowColor = 'rgba(46,242,201,.55)';
  g.shadowBlur = 18 * dpr;
  g.beginPath();
  const pts = 160;
  for (let i = 0; i <= pts; i++) {
    const x = (i / pts) * w;
    let y;
    if (live) {
      const k = Math.floor((i / pts) * (wave.length - 1));
      y = h * 0.45 + wave[k] * h * 0.38;
    } else {
      y = h * 0.45 + Math.sin(i / pts * Math.PI * 4 + now * 2) * h * 0.05 * Math.sin(i / pts * Math.PI);
    }
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  g.shadowBlur = 0;

  // medidor de nivel (pre-volumen = lo que sale del estudio)
  if (live) {
    let pk = 0;
    for (let i = 0; i < wave.length; i++) { const a = Math.abs(wave[i]); if (a > pk) pk = a; }
    const db = pk > 0 ? 20 * Math.log10(pk) : -100;
    const nowMs = performance.now();
    if (db >= UL.peakHold) { UL.peakHold = db; UL.peakHoldUntil = nowMs + 1500; }
    else if (nowMs > UL.peakHoldUntil) UL.peakHold = Math.max(db, UL.peakHold - 0.6);
    const norm = (d) => Math.max(0, Math.min(1, (d + 60) / 60));
    const m = $('.meter');
    m.style.setProperty('--mw', m.clientWidth + 'px');
    $('#meterFill').style.width = (norm(db) * 100) + '%';
    $('#meterHold').style.left = `calc(${norm(UL.peakHold) * 100}% - 2px)`;
    const pl = $('#peakLabel');
    pl.textContent = UL.peakHold <= -99 ? '-INF dBFS' : `${t('peak')} ${UL.peakHold.toFixed(1)} dBFS`;
    pl.classList.toggle('clip', UL.peakHold > -0.05);
  }

  // posición / estado
  const cp = currentPosition();
  const pos = cp.pos, playing = cp.playing && UL.live;
  $('#position').textContent = fmtTime(pos);
  $('#stamp').textContent = fmtTime(pos);
  const st = $('#playState');
  st.textContent = playing ? '▶ ' + t('playing') : '❚❚ ' + t('stopped');
  st.classList.toggle('playing', playing);

  if (UL.ctx) {
    const buffer = Math.max(0, UL.nextTime - UL.ctx.currentTime);
    const out = (UL.ctx.outputLatency || 0) + (UL.ctx.baseLatency || 0);
    const ms = Math.round((buffer + out + UL.rtt / 2) * 1000);
    $('#latencyLabel').textContent = UL.live ? `≈ ${ms} MS` : '— MS';
  }

  if (UL.live && performance.now() - UL.lastPacketAt > 2500) {
    setLive(false, t('o_nosignal'));
    setPill('wait', t('p_nosignal'));
  }
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------ Talkback (cliente -> estudio)
const TB = { stream: null, node: null, enc: null, kind: null, on: false, locked: false, allowed: true,
             seq: 0, ts: 0, acc: new Float32Array(0), rpos: 0, rlast: 0, level: 0, starting: false };

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2800);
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
  try {
    TB.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (_) {
    toast(t('mic_denied'));
    return false;
  }
  const ctx = UL.ctx;
  const src = ctx.createMediaStreamSource(TB.stream);
  const sink = ctx.createGain(); sink.gain.value = 0; // nunca te escuchas a ti mismo
  try {
    const code = `class C extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('ul-mic',C);`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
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

applyLanguage();
boot();
