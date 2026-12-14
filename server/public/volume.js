// UnityLink · control de volumen del reproductor (compartido por el panel del
// estudio y la página del cliente).
//
// - Computadora (mouse/trackpad): al pasar el mouse por la corneta aparece una
//   barra vertical para subir/bajar el volumen arrastrando; la ruedita del
//   mouse (o dos dedos en el trackpad de Mac) también sube/baja; un clic en la
//   corneta silencia o devuelve el sonido.
// - Pantallas táctiles (tablet, Android): un toque en la corneta abre/cierra
//   la barra, y se ajusta arrastrando con el dedo.
// - iPhone/iPad: Apple no deja que una página web cambie el volumen (solo los
//   botones físicos), así que ahí la corneta solo silencia/activa el sonido.
// El nivel elegido se recuerda en este navegador.

const ICONS = {
  off: '<path fill="currentColor" d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.42.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.6 8.6 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z"/>',
  low: '<path fill="currentColor" d="M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/>',
  high: '<path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>',
};

// ¿Este navegador deja cambiar el volumen desde la página? (iOS: no, siempre 1)
function volumeIsSettable() {
  try { const a = new Audio(); a.volume = 0.5; return Math.abs(a.volume - 0.5) < 0.01; } catch (_) { return false; }
}

export function setupVolume(audio, { label = 'Volumen', muteLabel = 'Silenciar' } = {}) {
  const wrap = document.getElementById('volWrap');
  const btn = document.getElementById('volBtn');
  const ico = document.getElementById('volIco');
  const pop = document.getElementById('volPop');
  const slider = document.getElementById('volSlider');
  const fill = document.getElementById('volFill');
  const pct = document.getElementById('volPct');
  if (!wrap || !btn) return;
  const get = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };

  const settable = volumeIsSettable();
  const hoverable = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  wrap.classList.toggle('noSlider', !settable);
  wrap.classList.toggle('touch', !hoverable);

  let vol = parseFloat(get('ul_vol'));
  if (!Number.isFinite(vol) || vol < 0 || vol > 1) vol = 1;
  let lastAudible = vol > 0 ? vol : 1;

  function paint() {
    const level = audio.muted ? 0 : vol;
    ico.innerHTML = level === 0 ? ICONS.off : level < 0.5 ? ICONS.low : ICONS.high;
    const p = Math.round(level * 100);
    if (fill) fill.style.height = `${p}%`;
    if (pct) pct.textContent = p;
    if (slider) slider.setAttribute('aria-valuenow', String(p));
    btn.setAttribute('aria-label', audio.muted || vol === 0 ? `${label}: 0` : `${muteLabel} (${label} ${p}%)`);
    btn.title = settable ? `${label} ${p}%` : muteLabel;
  }
  function setVol(v) {
    vol = Math.max(0, Math.min(1, Math.round(v * 100) / 100));
    if (settable) audio.volume = vol;
    if (vol > 0) { lastAudible = vol; audio.muted = false; }
    set('ul_vol', String(vol));
    paint();
  }
  if (settable) audio.volume = vol;
  paint();

  // Clic en la corneta: silencia / devuelve el sonido (en táctil con barra,
  // el toque abre la barra; silenciar se hace bajándola a 0).
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (settable && !hoverable) { wrap.classList.toggle('open'); return; }
    if (audio.muted || vol === 0) { audio.muted = false; if (vol === 0) setVol(lastAudible); else paint(); }
    else { audio.muted = true; paint(); }
  });
  document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target)) wrap.classList.remove('open'); });

  if (!settable || !slider) return;

  // Ruedita del mouse / dos dedos en el trackpad sobre la corneta o la barra
  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    const d = e.deltaY || -e.wheelDelta || 0;
    if (!d) return;
    setVol((audio.muted ? 0 : vol) + (d < 0 ? 0.05 : -0.05));
  }, { passive: false });

  // Arrastrar la barra (mouse, dedo o lápiz)
  const fromEvent = (e) => {
    const r = slider.getBoundingClientRect();
    return 1 - (e.clientY - r.top) / r.height;
  };
  slider.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    slider.setPointerCapture(e.pointerId);
    wrap.classList.add('dragging');
    setVol(fromEvent(e));
    const move = (ev) => setVol(fromEvent(ev));
    const up = () => { slider.removeEventListener('pointermove', move); slider.removeEventListener('pointerup', up); slider.removeEventListener('pointercancel', up); wrap.classList.remove('dragging'); };
    slider.addEventListener('pointermove', move);
    slider.addEventListener('pointerup', up);
    slider.addEventListener('pointercancel', up);
  });
  // Teclado (accesibilidad): flechas, Inicio/Fin
  slider.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key];
    if (step) { e.preventDefault(); setVol((audio.muted ? 0 : vol) + step); }
    else if (e.key === 'Home') { e.preventDefault(); setVol(0); }
    else if (e.key === 'End') { e.preventDefault(); setVol(1); }
  });
}
