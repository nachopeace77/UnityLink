// UnityLink — motor de reproducción continuo (AudioWorklet).
//
// Corre en el hilo de audio del navegador, no en el de la página, así que un tirón de la
// página (scroll, pestaña en segundo plano, teléfono ocupado) no corta el sonido.
// Recibe bloques de audio ya decodificados y los toca como una sola cinta continua:
//  - Si la red se atrasa y el colchón se vacía: baja el volumen en 2 ms (sin clic), espera
//    a que vuelva el audio y retoma desde donde quedó, con un fundido de 5 ms. Además
//    agranda el colchón según lo que duró el corte, para que no se repita.
//  - Si el colchón se dispara (por ejemplo, la pestaña estuvo dormida): salta al vivo con un
//    fundido cruzado. Nunca suenan dos partes de la canción a la vez.
//  - La diferencia de reloj entre el estudio y el teléfono se corrige estirando o
//    encogiendo el audio como máximo un 0.1 % (1.7 centésimas de semitono, inaudible).
//    Mientras no hace falta corregir, la muestra que sale es exactamente la que llegó.

const CAP = 48000 * 8; // 8 s de audio

function hermite(xm1, x0, x1, x2, t) {
  const c = (x1 - xm1) * 0.5;
  const v = x0 - x1;
  const w = c + v;
  const a = w + v + (x2 - x0) * 0.5;
  const b = w + a;
  return ((a * t - b) * t + c) * t + x0;
}

class ULPlayer extends AudioWorkletProcessor {
  constructor() {
    super();
    this.L = new Float32Array(CAP);
    this.R = new Float32Array(CAP);
    this.write = 0;          // índice absoluto de la próxima muestra a escribir
    this.read = 0;           // posición absoluta (fraccional) de lectura
    this.srIn = 48000;
    this.target = 0.18;      // colchón elegido por el oyente (s)
    this.extra = 0;          // colchón extra que se agrega solo si la red corta (s)
    this.primed = false;
    this.paused = false;
    this.gain = 0;           // envolvente para fundidos
    this.ema = -1;           // colchón promedio (s)
    this.correcting = false;
    this.cuts = 0;           // cortes por falta de audio
    this.skips = 0;          // saltos al vivo
    this.drops = 0;          // paquetes que la página no pudo decodificar a tiempo
    this.starvedAt = -1;     // currentTime en que se vació el colchón
    this.lastCutAt = -1e9;
    this.meta = [];          // [{idx, pos, playing}]
    this.lastL = 0; this.lastR = 0;
    this.reportEvery = Math.round(sampleRate * 0.06);
    this.sinceReport = 0;
    this.low = 1e9;          // colchón mínimo visto en la ventana actual (s)
    this.lowAt = 0;

    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.t === 'push') this.pushChunk(m);
      else if (m.t === 'target') { this.target = m.target; if (m.reset) this.resetState(); }
      else if (m.t === 'pause') { this.paused = !!m.paused; }
      else if (m.t === 'reset') this.resetState();
      else if (m.t === 'drop') this.drops += m.n || 1;
    };
  }

  resetState() {
    this.read = this.write;
    this.primed = false;
    this.extra = 0;
    this.ema = -1;
    this.correcting = false;
    this.cuts = 0; this.skips = 0; this.drops = 0;
    this.starvedAt = -1;
    this.meta = [];
  }

  pushChunk(m) {
    const L = m.L, R = m.R, n = L.length;
    if (m.sr && m.sr !== this.srIn) { this.srIn = m.sr; this.read = this.write; this.primed = false; this.meta = []; }
    // Si llegara más de lo que entra, se queda con lo más nuevo.
    if (this.write + n - this.read > CAP - 1024) {
      this.read = this.write + n - Math.floor(this.tgt() * this.srIn);
    }
    let w = this.write % CAP;
    for (let i = 0; i < n; i++) {
      this.L[w] = L[i]; this.R[w] = R[i];
      if (++w === CAP) w = 0;
    }
    this.meta.push({ idx: this.write, pos: m.pos, playing: m.playing });
    if (this.meta.length > 600) this.meta.splice(0, 200);
    this.write += n;
  }

  tgt() { return this.target + this.extra; }
  avail() { return this.write - this.read; } // muestras disponibles

  at(buf, i) { return buf[((i % CAP) + CAP) % CAP]; }

  report() {
    let e = null;
    const r = Math.floor(this.read);
    for (let i = this.meta.length - 1; i >= 0; i--) if (this.meta[i].idx <= r) { e = this.meta[i]; break; }
    const pos = e && e.pos >= 0 ? e.pos + (e.playing ? (r - e.idx) / this.srIn : 0) : -1;
    this.port.postMessage({
      t: 'stats', time: currentTime, pos, playing: !!(e && e.playing), primed: this.primed,
      buffered: this.avail() / this.srIn, target: this.tgt(), extra: this.extra,
      cuts: this.cuts, skips: this.skips, drops: this.drops, lastCutAt: this.lastCutAt,
    });
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const oL = out[0], oR = out[1] || out[0];
    const frames = oL.length;
    const base = this.srIn / sampleRate;
    const tgt = this.tgt();
    const buffered = this.avail() / this.srIn;

    if ((this.sinceReport += frames) >= this.reportEvery) { this.sinceReport = 0; this.report(); }

    // Esperando colchón (al empezar o después de un corte)
    if (!this.primed) {
      this.fadeTail(oL, oR, 0);
      if (buffered >= tgt) {
        if (this.starvedAt >= 0) {
          // El corte duró lo que la red tardó en volver: el colchón crece en esa medida.
          const gap = currentTime - this.starvedAt;
          this.extra = Math.min(1.5, Math.max(this.extra + 0.08, gap * 1.4 + 0.05 - this.target));
          this.starvedAt = -1;
        }
        // Si llegó mucho de golpe, arranca con lo justo y no acumula atraso de más.
        const keep = Math.floor(Math.max(this.tgt(), buffered > this.tgt() + 1.5 ? this.tgt() : buffered) * this.srIn);
        if (this.avail() > keep) this.read = this.write - keep;
        this.read = Math.floor(this.read);
        this.primed = true;
        this.low = 1e9; this.lowAt = currentTime;
        this.ema = this.avail() / this.srIn;
        this.gain = 0;
      }
      return true;
    }

    // Colchón disparado: saltar al vivo con fundido cruzado.
    if (buffered > tgt + Math.max(1.5, tgt)) {
      const jumpTo = this.write - Math.floor(tgt * this.srIn);
      this.renderCrossfade(oL, oR, frames, base, jumpTo);
      this.skips++; this.lastCutAt = currentTime;
      this.ema = tgt;
      return true;
    }

    // Corrección suave de la deriva de reloj, con zona muerta para no tocar el audio
    // mientras el colchón esté cerca de lo buscado.
    const a = frames / (sampleRate * 3);
    this.ema = this.ema < 0 ? buffered : this.ema + (buffered - this.ema) * a;
    const err = this.ema - tgt;
    if (!this.correcting && Math.abs(err) > 0.04) this.correcting = true;
    else if (this.correcting && Math.abs(err) < 0.008) this.correcting = false;
    const adj = this.correcting ? Math.max(-0.001, Math.min(0.001, err * 0.01)) : 0;
    const step = base * (1 + adj);

    // Prevención: si en los últimos 2 s el colchón estuvo a punto de vaciarse, agrandarlo
    // un poco ANTES de que se oiga un corte.
    if (buffered < this.low) this.low = buffered;
    if (currentTime - this.lowAt >= 2) {
      if (this.low < 0.03 && this.extra < 1.5) { this.extra = Math.min(1.5, this.extra + 0.04); this.lastCutAt = Math.max(this.lastCutAt, currentTime - 25); }
      this.low = 1e9; this.lowAt = currentTime;
    }

    // Red estable por 30 s: devolver de a poco el colchón extra (1 ms por segundo).
    if (this.extra > 0 && currentTime - this.lastCutAt > 30) this.extra = Math.max(0, this.extra - 0.001 * frames / sampleRate);

    const exact = step === 1 && this.read === Math.floor(this.read);
    for (let i = 0; i < frames; i++) {
      const p = this.read;
      const ip = Math.floor(p);
      if (ip + 2 >= this.write) {
        // Se vació el colchón: fundido corto a silencio y esperar.
        this.fadeTail(oL, oR, i);
        this.primed = false;
        this.cuts++; this.lastCutAt = currentTime; this.starvedAt = currentTime;
        return true;
      }
      let l, r;
      if (exact) { l = this.at(this.L, ip); r = this.at(this.R, ip); }
      else {
        const f = p - ip;
        l = hermite(this.at(this.L, ip - 1), this.at(this.L, ip), this.at(this.L, ip + 1), this.at(this.L, ip + 2), f);
        r = hermite(this.at(this.R, ip - 1), this.at(this.R, ip), this.at(this.R, ip + 1), this.at(this.R, ip + 2), f);
      }
      // envolvente: subida de 5 ms tras arrancar, 0 en pausa
      const goal = this.paused ? 0 : 1;
      if (this.gain !== goal) {
        const s = 1 / (0.005 * sampleRate);
        this.gain = goal > this.gain ? Math.min(goal, this.gain + s) : Math.max(goal, this.gain - s);
      }
      l *= this.gain; r *= this.gain;
      oL[i] = l; if (oR !== oL) oR[i] = r;
      this.lastL = l; this.lastR = r;
      this.read = p + step;
    }
    return true;
  }

  // Baja a cero en ~2 ms desde la última muestra que salió (evita el clic del corte).
  fadeTail(oL, oR, from) {
    const k = Math.exp(-1 / (0.0007 * sampleRate));
    for (let i = from; i < oL.length; i++) {
      this.lastL *= k; this.lastR *= k;
      oL[i] = this.lastL; if (oR !== oL) oR[i] = this.lastR;
    }
    this.gain = 0;
  }

  renderCrossfade(oL, oR, frames, step, jumpTo) {
    let pOld = this.read, pNew = jumpTo;
    for (let i = 0; i < frames; i++) {
      const g = i / frames;
      const io = Math.floor(pOld), inw = Math.floor(pNew);
      const amp = this.paused ? 0 : this.gain;
      const l = (this.at(this.L, io) * (1 - g) + this.at(this.L, inw) * g) * amp;
      const r = (this.at(this.R, io) * (1 - g) + this.at(this.R, inw) * g) * amp;
      oL[i] = l; if (oR !== oL) oR[i] = r;
      this.lastL = l; this.lastR = r;
      pOld += step; pNew += step;
    }
    this.read = Math.floor(pNew);
  }
}

registerProcessor('ul-player', ULPlayer);
