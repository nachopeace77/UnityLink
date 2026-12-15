// UnityLink · sala en vivo (Durable Object con WebSocket Hibernation).
// Mismo protocolo que server/server.js: el plugin es "host", los clientes "listener".
import { DurableObject } from 'cloudflare:workers';

const MAX_LISTENERS = 50;
// Cuando el estudio termina (STOP o cierra el plugin), el link sigue vivo 10 minutos por si
// vuelve. Pasado ese margen la sala se cierra para siempre: quien abra el link ve
// "Esta sesión terminó" y el plugin crea un link nuevo al volver a transmitir.
const CLOSE_AFTER_MS = 10 * 60 * 1000;
const ROOM_RE = /^[A-Z0-9]{4,12}$/;
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const rid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

function defaultMeta() {
  return { code: '', key: '', pass: '', name: '', format: null, history: [], lastPos: -1, talkback: true, talker: null, hostId: null, endedAt: 0, closed: false };
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.meta = defaultMeta();
    this.listenersCache = null;
    this.hostCache = undefined;
    ctx.blockConcurrencyWhile(async () => {
      const m = await ctx.storage.get('meta');
      if (m) this.meta = { ...defaultMeta(), ...m };
    });
  }

  save() { return this.ctx.storage.put('meta', this.meta); }

  att(ws) { try { return ws.deserializeAttachment() || {}; } catch (_) { return {}; } }
  setAtt(ws, a) { ws.serializeAttachment(a); }

  invalidate() { this.listenersCache = null; this.hostCache = undefined; }

  host() {
    if (this.hostCache !== undefined) return this.hostCache;
    this.hostCache = null;
    for (const ws of this.ctx.getWebSockets()) {
      const a = this.att(ws);
      if (a.role === 'host' && a.id === this.meta.hostId) { this.hostCache = ws; break; }
    }
    return this.hostCache;
  }

  listeners() {
    if (this.listenersCache) return this.listenersCache;
    this.listenersCache = this.ctx.getWebSockets().filter((ws) => this.att(ws).role === 'listener');
    return this.listenersCache;
  }

  send(ws, obj) { try { ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); } catch (_) {} }

  broadcast(obj) {
    const s = JSON.stringify(obj);
    const h = this.host();
    if (h) this.send(h, s);
    for (const l of this.listeners()) this.send(l, s);
  }

  listenerUpdate() {
    const names = this.listeners().map((l) => this.att(l).name);
    this.broadcast({ t: 'listeners', n: names.length, names });
  }

  // Cierra la sala si el estudio terminó hace más de 10 minutos y no volvió.
  async checkClosed() {
    if (this.meta.closed) return true;
    if (this.meta.endedAt && !this.host() && Date.now() - this.meta.endedAt >= CLOSE_AFTER_MS) {
      this.meta.closed = true;
      this.meta.history = [];
      this.meta.talker = null;
      await this.save();
      for (const l of this.listeners()) { this.send(l, { t: 'closed' }); try { l.close(1000, 'closed'); } catch (_) {} }
      return true;
    }
    return false;
  }

  async alarm() { await this.checkClosed(); }

  liveMessage() {
    return { t: 'live', name: this.meta.name, format: this.meta.format, talkback: this.meta.talkback };
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    const url = new URL(request.url);
    const code = clean(url.searchParams.get('room'), 12).toUpperCase();
    if (!ROOM_RE.test(code)) return new Response('Bad room', { status: 400 });
    if (!this.meta.code) { this.meta.code = code; await this.save(); }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    this.setAtt(server, { id: rid(), role: null, name: '', pass: '', origin: request.headers.get('x-ul-origin') || url.origin, chats: [] });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string') return this.onBinary(ws, data);
    let msg;
    try { msg = JSON.parse(data); } catch (_) { return; }
    if (!msg || typeof msg.t !== 'string') return;
    switch (msg.t) {
      case 'host': return this.onHost(ws, msg);
      case 'format': return this.onFormat(ws, msg);
      case 'join': return this.onJoin(ws, msg);
      case 'chat': return this.onChat(ws, msg);
      case 'talk': return this.onTalk(ws, msg);
      case 'talkback': return this.onTalkbackSetting(ws, msg);
      case 'bye': return this.onBye(ws);
      case 'ping': return this.send(ws, { t: 'pong', ts: msg.ts });
      default: return;
    }
  }

  async webSocketClose(ws) { await this.onGone(ws); try { ws.close(1000, 'bye'); } catch (_) {} }
  async webSocketError(ws) { await this.onGone(ws); }

  // El plugin avisa explícitamente (cierre de sesión/DAW, o STOP) antes de desconectar:
  // empieza el margen de 10 minutos para cerrar la sala.
  async onBye(ws) {
    if (this.host() !== ws) return;
    const a = this.att(ws);
    a.gone = true; this.setAtt(ws, a);
    this.meta.hostId = null;
    this.meta.endedAt = Date.now();
    this.invalidate();
    if (this.meta.talker) this.releaseTalk(this.meta.talker.id);
    await this.save();
    try { await this.ctx.storage.setAlarm(this.meta.endedAt + CLOSE_AFTER_MS + 1000); } catch (_) {}
    // Durante el margen de 10 minutos el cliente queda en espera (igual que antes) y,
    // si el estudio vuelve, sigue sonando solo. Al cerrarse la sala ve "Esta sesión terminó".
    for (const l of this.listeners()) this.send(l, { t: 'offline' });
  }

  async onGone(ws) {
    const a = this.att(ws);
    if (a.gone) return;
    a.gone = true; this.setAtt(ws, a);
    if (a.role === 'host' && a.id === this.meta.hostId) {
      this.meta.hostId = null;
      this.invalidate();
      if (this.meta.talker) this.releaseTalk(this.meta.talker.id);
      for (const l of this.listeners()) this.send(l, { t: 'offline' });
      await this.save();
    } else if (a.role === 'listener') {
      this.invalidate();
      this.listenersCache = this.listeners().filter((l) => l !== ws);
      this.releaseTalk(a.id);
      this.listenerUpdate();
      const h = this.host();
      if (h) this.send(h, { t: 'system', text: `${a.name} salió` });
    }
  }

  parseFormat(msg) {
    return { codec: msg.codec === 'pcm24' ? 'pcm24' : 'opus', sr: Number(msg.sr) || 48000, ch: Number(msg.ch) || 2, kbps: Number(msg.kbps) || 0 };
  }

  async onHost(ws, msg) {
    const code = clean(msg.room, 12).toUpperCase();
    if (code !== this.meta.code) return this.send(ws, { t: 'error', code: 'bad_room', msg: 'Código de sala inválido' });
    if (await this.checkClosed()) return this.send(ws, { t: 'error', code: 'room_closed', msg: 'Esta sesión terminó. Pulsa NUEVA SALA.' });
    const key = clean(msg.key, 64);
    const current = this.host();
    if (current && current !== ws && this.meta.key && this.meta.key !== key) {
      return this.send(ws, { t: 'error', code: 'room_taken', msg: 'La sala ya está en uso' });
    }
    if (current && current !== ws) {
      const ca = this.att(current); ca.gone = true; this.setAtt(current, ca);
      try { current.close(4000, 'replaced'); } catch (_) {}
    }

    const a = this.att(ws);
    a.role = 'host';
    this.setAtt(ws, a);
    this.meta.endedAt = 0;
    try { await this.ctx.storage.deleteAlarm(); } catch (_) {}
    Object.assign(this.meta, {
      hostId: a.id, key, talkback: msg.talkback !== false, pass: clean(msg.pass, 64),
      name: clean(msg.name, 60) || 'UnityLink Studio', format: this.parseFormat(msg),
    });
    this.invalidate();
    await this.save();

    this.send(ws, { t: 'hosted', room: code, publicUrl: a.origin ? `${a.origin}/r/${code}` : '', history: this.meta.history });

    for (const l of this.listeners()) {
      const la = this.att(l);
      if (this.meta.pass && la.pass !== this.meta.pass) {
        this.send(l, { t: 'error', code: 'bad_password', msg: 'Contraseña incorrecta' });
        la.role = null; this.setAtt(l, la);
      } else {
        this.send(l, this.liveMessage());
      }
    }
    this.invalidate();
    this.listenerUpdate();
  }

  async onFormat(ws, msg) {
    if (this.host() !== ws) return;
    this.meta.format = this.parseFormat(msg);
    await this.save();
    for (const l of this.listeners()) this.send(l, { t: 'format', format: this.meta.format });
  }

  async onJoin(ws, msg) {
    const a = this.att(ws);
    if (a.role) return;
    const code = clean(msg.room, 12).toUpperCase();
    if (code !== this.meta.code) return this.send(ws, { t: 'error', code: 'bad_room', msg: 'Código de sala inválido' });
    if (await this.checkClosed()) return this.send(ws, { t: 'closed' });
    a.name = clean(msg.name, 40) || 'Cliente';
    a.pass = clean(msg.pass, 64);
    const h = this.host();
    if (h && this.meta.pass && a.pass !== this.meta.pass) {
      this.setAtt(ws, a);
      return this.send(ws, { t: 'error', code: !a.pass ? 'need_password' : 'bad_password', msg: 'Contraseña requerida' });
    }
    if (this.listeners().length >= MAX_LISTENERS) return this.send(ws, { t: 'error', code: 'full', msg: 'Sala llena' });

    a.role = 'listener';
    this.setAtt(ws, a);
    this.invalidate();

    this.send(ws, { t: 'joined', room: code, history: this.meta.history, live: !!h, name: this.meta.name, format: this.meta.format });
    if (h) {
      this.send(ws, this.liveMessage());
      this.send(h, { t: 'system', text: `${a.name} se unió` });
    }
    this.listenerUpdate();
  }

  async onChat(ws, msg) {
    const a = this.att(ws);
    const isHost = this.host() === ws;
    if (!isHost && a.role !== 'listener') return;
    const now = Date.now();
    a.chats = (a.chats || []).filter((t) => now - t < 10000);
    if (a.chats.length >= 10) return;
    a.chats.push(now);
    // El cliente pone su nombre una sola vez (al empezar a escribir) y viaja con el comentario.
    const newName = !isHost && clean(msg.name, 40);
    const renamed = newName && newName !== a.name;
    if (renamed) a.name = newName;
    this.setAtt(ws, a);
    if (renamed) { this.invalidate(); this.listenerUpdate(); }

    const text = clean(msg.text, 500);
    if (!text) return;
    const pos = typeof msg.pos === 'number' && isFinite(msg.pos) && msg.pos >= 0 ? msg.pos : this.meta.lastPos;
    const entry = { t: 'chat', from: isHost ? this.meta.name : a.name, role: isHost ? 'studio' : 'listener', text, pos, ts: now };
    this.meta.history.push(entry);
    if (this.meta.history.length > 300) this.meta.history.shift();
    await this.save();
    this.broadcast(entry);
  }

  releaseTalk(id) {
    if (!this.meta.talker || this.meta.talker.id !== id) return;
    const name = this.meta.talker.name;
    this.meta.talker = null;
    this.broadcast({ t: 'talk', from: name, on: false });
  }

  async onTalk(ws, msg) {
    const a = this.att(ws);
    if (a.role !== 'listener') return;
    if (msg.on) {
      if (!this.meta.talkback || !this.host()) return this.send(ws, { t: 'talk_denied', reason: this.meta.talkback ? 'offline' : 'disabled' });
      if (this.meta.talker && this.meta.talker.id !== a.id) return this.send(ws, { t: 'talk_denied', reason: 'busy', from: this.meta.talker.name });
      this.meta.talker = { id: a.id, name: a.name };
      this.broadcast({ t: 'talk', from: a.name, on: true });
    } else {
      this.releaseTalk(a.id);
    }
  }

  async onTalkbackSetting(ws, msg) {
    if (this.host() !== ws) return;
    this.meta.talkback = msg.enabled !== false;
    if (!this.meta.talkback && this.meta.talker) this.releaseTalk(this.meta.talker.id);
    await this.save();
    for (const l of this.listeners()) this.send(l, { t: 'talkback', enabled: this.meta.talkback });
  }

  onBinary(ws, data) {
    const u = new Uint8Array(data);
    if (u.length < 20 || u[0] !== 0x55) return;
    const h = this.host();

    if (ws === h) {
      // 'UL' = un paquete · 'UM' = varios paquetes agrupados (u16 largo + paquete)
      let p = -1;
      if (u[1] === 0x4c) p = 0;
      else if (u[1] === 0x4d && u.length >= 26) p = 6;
      if (p < 0) return;
      const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
      const posMs = dv.getInt32(p + 12, true);
      this.meta.lastPos = posMs >= 0 ? posMs / 1000 : -1;
      for (const l of this.listeners()) { try { l.send(data); } catch (_) {} }
      return;
    }

    const a = this.att(ws);
    if (a.role !== 'listener' || !h || !this.meta.talkback || !this.meta.talker || this.meta.talker.id !== a.id) return;
    if (u[1] !== 0x4c || u.length < 21 || u.length > 64 * 1024) return;
    try { h.send(data); } catch (_) {}
  }
}
