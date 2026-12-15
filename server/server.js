#!/usr/bin/env node
// UnityLink relay server — sin dependencias (Node 18+).
// Recibe el audio del plugin por WebSocket y lo reparte en tiempo real a los oyentes.
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_LISTENERS = Number(process.env.MAX_LISTENERS || 50);
const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // una sala sin estudio vive 6 h
const MAX_BUFFERED = 256 * 1024;        // por oyente: si se atrasa, se descartan paquetes (latencia > calidad)

// ------------------------------------------------------------------ WebSocket mínimo (RFC 6455)
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

class Socket {
  constructor(sock) {
    this.s = sock;
    this.buf = Buffer.alloc(0);
    this.frag = null;
    this.closed = false;
    this.alive = true;
    this.onmessage = null;
    this.onclose = null;
    sock.setNoDelay(true);
    sock.on('data', (d) => this._data(d));
    sock.on('close', () => this._finish());
    sock.on('error', () => this._finish());
  }

  _data(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (len > 16 * 1024 * 1024) return this.close();
      const maskOff = off;
      if (masked) off += 4;
      if (this.buf.length < off + len) return;
      let payload = this.buf.subarray(off, off + len);
      if (masked) {
        const m = this.buf.subarray(maskOff, maskOff + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3];
      }
      this.buf = this.buf.subarray(off + len);
      this._frame(fin, op, payload);
      if (this.closed) return;
    }
  }

  _frame(fin, op, p) {
    this.alive = true;
    if (op === 0x8) { this._send(0x8, Buffer.alloc(0)); return this.close(); }
    if (op === 0x9) return this._send(0xA, p);
    if (op === 0xA) return;
    if (op === 0x0) {
      if (!this.frag) return;
      this.frag.parts.push(p);
      if (fin) { const f = this.frag; this.frag = null; this._emit(f.op, Buffer.concat(f.parts)); }
      return;
    }
    if (!fin) { this.frag = { op, parts: [p] }; return; }
    this._emit(op, p);
  }

  _emit(op, p) {
    if (this.onmessage) this.onmessage(op === 0x1 ? p.toString('utf8') : p, op === 0x2);
  }

  _send(op, payload) {
    if (this.closed || this.s.destroyed) return;
    const len = payload.length;
    let h;
    if (len < 126) h = Buffer.from([0x80 | op, len]);
    else if (len < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(len, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
    this.s.cork(); this.s.write(h); if (len) this.s.write(payload); this.s.uncork();
  }

  send(obj) { this._send(0x1, Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))); }
  sendBinary(buf) { this._send(0x2, buf); }
  ping() { this._send(0x9, Buffer.alloc(0)); }
  get buffered() { return this.s.writableLength; }

  close() {
    if (this.closed) return;
    this.closed = true;
    try { this.s.end(); } catch (_) {}
    setTimeout(() => this.s.destroy(), 1000).unref();
    this._finish();
  }

  _finish() {
    if (this._done) return;
    this._done = true;
    this.closed = true;
    if (this.onclose) this.onclose();
  }
}

// ------------------------------------------------------------------ Salas
/** room: { code, host, key, pass, name, format, listeners:Set, history:[], lastPos, playing, idleSince } */
const rooms = new Map();

const ROOM_RE = /^[A-Z0-9]{4,12}$/;
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

function getRoom(code) {
  let r = rooms.get(code);
  if (!r) {
    r = { code, host: null, key: null, pass: '', name: '', format: null, listeners: new Set(), history: [],
          lastPos: -1, playing: false, idleSince: Date.now(), packets: 0, dropped: 0,
          talkback: true, talker: null };
    rooms.set(code, r);
  }
  return r;
}

function listenerUpdate(room) {
  const names = [...room.listeners].map((l) => l.name);
  const msg = { t: 'listeners', n: names.length, names };
  if (room.host) room.host.send(msg);
  for (const l of room.listeners) l.send(msg);
}

function liveMessage(room) {
  return { t: 'live', name: room.name, format: room.format, talkback: room.talkback };
}

function releaseTalk(room, ws) {
  if (room.talker !== ws) return;
  room.talker = null;
  broadcast(room, { t: 'talk', from: ws.name, on: false });
}

function broadcast(room, msg, except) {
  const s = JSON.stringify(msg);
  if (room.host && room.host !== except) room.host.send(s);
  for (const l of room.listeners) if (l !== except) l.send(s);
}

function attach(ws, req) {
  ws.role = null;
  ws.room = null;
  ws.name = '';
  ws.chatTimes = [];
  ws.ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

  ws.onmessage = (data, isBinary) => {
    if (isBinary) return ws.role === 'listener' ? onTalkAudio(ws, data) : onAudio(ws, data);
    let msg;
    try { msg = JSON.parse(data); } catch (_) { return; }
    if (!msg || typeof msg.t !== 'string') return;

    switch (msg.t) {
      case 'host': return onHost(ws, msg);
      case 'format': return onFormat(ws, msg);
      case 'join': return onJoin(ws, msg);
      case 'chat': return onChat(ws, msg);
      case 'talk': return onTalk(ws, msg);
      case 'talkback': return onTalkbackSetting(ws, msg);
      case 'bye': return onBye(ws);
      case 'ping': return ws.send({ t: 'pong', ts: msg.ts });
      default: return;
    }
  };

  ws.onclose = () => {
    const room = ws.room;
    if (!room) return;
    if (ws.role === 'host' && room.host === ws) {
      room.host = null;
      if (room.talker) releaseTalk(room, room.talker);
      room.idleSince = Date.now();
      for (const l of room.listeners) l.send({ t: 'offline' });
      log(`estudio desconectado  sala=${room.code}`);
    } else if (ws.role === 'listener') {
      releaseTalk(room, ws);
      room.listeners.delete(ws);
      listenerUpdate(room);
      if (room.host) room.host.send({ t: 'system', text: `${ws.name} salió` });
    }
  };
}

function onHost(ws, msg) {
  const code = clean(msg.room, 12).toUpperCase();
  if (!ROOM_RE.test(code)) return ws.send({ t: 'error', code: 'bad_room', msg: 'Código de sala inválido' });

  const room = getRoom(code);
  const key = clean(msg.key, 64);

  if (room.host && room.key && room.key !== key) {
    return ws.send({ t: 'error', code: 'room_taken', msg: 'La sala ya está en uso' });
  }
  if (room.host && room.host !== ws) { room.host.onclose = null; room.host.close(); }

  room.host = ws;
  room.key = key;
  room.talkback = msg.talkback !== false;
  room.pass = clean(msg.pass, 64);
  room.name = clean(msg.name, 60) || 'UnityLink Studio';
  room.format = { codec: msg.codec === 'pcm24' ? 'pcm24' : 'opus', sr: Number(msg.sr) || 48000, ch: Number(msg.ch) || 2, kbps: Number(msg.kbps) || 0 };
  ws.role = 'host';
  ws.room = room;
  ws.name = room.name;

  ws.send({ t: 'hosted', room: code, publicUrl: PUBLIC_URL ? `${PUBLIC_URL}/r/${code}` : '', history: room.history });

  // Revalida a quienes esperaban (la contraseña puede haber cambiado)
  for (const l of [...room.listeners]) {
    if (room.pass && l.pass !== room.pass) {
      l.send({ t: 'error', code: 'bad_password', msg: 'Contraseña incorrecta' });
      room.listeners.delete(l);
      l.room = null;
    } else {
      l.send(liveMessage(room));
    }
  }
  listenerUpdate(room);
  log(`estudio en vivo  sala=${code}  "${room.name}"  ${room.format.codec}@${room.format.sr}`);
}

function onFormat(ws, msg) {
  const room = ws.room;
  if (!room || room.host !== ws) return;
  room.format = { codec: msg.codec === 'pcm24' ? 'pcm24' : 'opus', sr: Number(msg.sr) || 48000, ch: Number(msg.ch) || 2, kbps: Number(msg.kbps) || 0 };
  for (const l of room.listeners) l.send({ t: 'format', format: room.format });
}

function onJoin(ws, msg) {
  if (ws.role) return;
  const code = clean(msg.room, 12).toUpperCase();
  if (!ROOM_RE.test(code)) return ws.send({ t: 'error', code: 'bad_room', msg: 'Código de sala inválido' });

  const room = getRoom(code);
  ws.name = clean(msg.name, 40) || 'Cliente';
  ws.pass = clean(msg.pass, 64);

  if (room.host && room.pass && ws.pass !== room.pass) {
    return ws.send({ t: 'error', code: room.pass && !ws.pass ? 'need_password' : 'bad_password', msg: 'Contraseña requerida' });
  }
  if (room.listeners.size >= MAX_LISTENERS) return ws.send({ t: 'error', code: 'full', msg: 'Sala llena' });

  ws.role = 'listener';
  ws.room = room;
  room.listeners.add(ws);

  ws.send({ t: 'joined', room: code, history: room.history, live: !!room.host, name: room.name, format: room.format });
  if (room.host) {
    ws.send(liveMessage(room));
    room.host.send({ t: 'system', text: `${ws.name} se unió` });
  }
  listenerUpdate(room);
  log(`oyente "${ws.name}" entra  sala=${code}  (${room.listeners.size})`);
}

function onChat(ws, msg) {
  const room = ws.room;
  if (!room || !ws.role) return;
  const now = Date.now();
  ws.chatTimes = ws.chatTimes.filter((t) => now - t < 10000);
  if (ws.chatTimes.length >= 10) return;
  ws.chatTimes.push(now);
  // El cliente pone su nombre una sola vez (al empezar a escribir) y viaja con el comentario.
  if (ws.role === 'listener') {
    const nm = clean(msg.name, 40);
    if (nm && nm !== ws.name) { ws.name = nm; listenerUpdate(room); }
  }

  const text = clean(msg.text, 500);
  if (!text) return;
  const pos = typeof msg.pos === 'number' && isFinite(msg.pos) && msg.pos >= 0 ? msg.pos : room.lastPos;

  const entry = { t: 'chat', from: ws.name, role: ws.role === 'host' ? 'studio' : 'listener', text, pos, ts: now };
  room.history.push(entry);
  if (room.history.length > 300) room.history.shift();
  broadcast(room, entry);
}

// Talkback: un cliente a la vez tiene la palabra
function onTalk(ws, msg) {
  const room = ws.room;
  if (!room || ws.role !== 'listener') return;
  if (msg.on) {
    if (!room.talkback || !room.host) return ws.send({ t: 'talk_denied', reason: room.talkback ? 'offline' : 'disabled' });
    if (room.talker && room.talker !== ws) return ws.send({ t: 'talk_denied', reason: 'busy', from: room.talker.name });
    room.talker = ws;
    broadcast(room, { t: 'talk', from: ws.name, on: true });
  } else {
    releaseTalk(room, ws);
  }
}

// El plugin avisa explícitamente (cierre de sesión/DAW, o STOP) antes de desconectar:
// es un cierre deliberado, así que mandamos 'ended' (pantalla de agradecimiento),
// no 'offline' (que implica una caída de red / reconexión).
function onBye(ws) {
  const room = ws.room;
  if (!room || room.host !== ws) return;
  room.host = null;
  if (room.talker) releaseTalk(room, room.talker);
  room.idleSince = Date.now();
  for (const l of room.listeners) l.send({ t: 'ended', name: room.name });
  log(`estudio cerró la sesión  sala=${room.code}`);
}

function onTalkbackSetting(ws, msg) {
  const room = ws.room;
  if (!room || room.host !== ws) return;
  room.talkback = msg.enabled !== false;
  if (!room.talkback && room.talker) releaseTalk(room, room.talker);
  for (const l of room.listeners) l.send({ t: 'talkback', enabled: room.talkback });
}

function onTalkAudio(ws, buf) {
  const room = ws.room;
  if (!room || room.talker !== ws || !room.host || !room.talkback) return;
  if (buf.length < 21 || buf.length > 64 * 1024 || buf[0] !== 0x55 || buf[1] !== 0x4c) return;
  if (room.host.buffered > MAX_BUFFERED) return;
  room.host.sendBinary(buf);
}

function onAudio(ws, buf) {
  const room = ws.room;
  if (!room || room.host !== ws || buf.length < 20 || buf[0] !== 0x55) return;
  // 'UL' = un paquete · 'UM' = varios paquetes agrupados (u16 largo + paquete)
  const p = buf[1] === 0x4c ? 0 : (buf[1] === 0x4d && buf.length >= 26 ? 6 : -1);
  if (p < 0) return;
  room.playing = (buf[p + 5] & 1) === 1;
  const posMs = buf.readInt32LE(p + 12);
  room.lastPos = posMs >= 0 ? posMs / 1000 : -1;
  room.packets++;
  for (const l of room.listeners) {
    if (l.buffered > MAX_BUFFERED) { room.dropped++; continue; }
    l.sendBinary(buf);
  }
}

// ------------------------------------------------------------------ HTTP
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

function serveFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = decodeURIComponent(url.pathname);

  if (p === '/health') {
    let listeners = 0, live = 0;
    for (const r of rooms.values()) { listeners += r.listeners.size; if (r.host) live++; }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, service: 'unitylink', live, rooms: rooms.size, listeners }));
  }

  if (p === '/' || /^\/r\/[A-Za-z0-9]{4,12}\/?$/.test(p)) return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));

  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  serveFile(res, file);
});

server.on('upgrade', (req, socket, head) => {
  const p = new URL(req.url, 'http://x').pathname;
  const key = req.headers['sec-websocket-key'];
  if (p !== '/ws' || !key || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return;
  }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
               `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const ws = new Socket(socket);
  attach(ws, req);
  if (head && head.length) ws._data(head);
});

// Latido + limpieza
const sockets = () => {
  const all = [];
  for (const r of rooms.values()) { if (r.host) all.push(r.host); all.push(...r.listeners); }
  return all;
};

setInterval(() => {
  for (const ws of sockets()) {
    if (!ws.alive) { ws.close(); continue; }
    ws.alive = false;
    ws.ping();
  }
  const now = Date.now();
  for (const [code, r] of rooms) {
    if (!r.host && r.listeners.size === 0 && now - r.idleSince > ROOM_TTL_MS) rooms.delete(code);
    if (!r.host && r.listeners.size === 0 && r.history.length === 0 && now - r.idleSince > 60000) rooms.delete(code);
  }
}, 15000).unref();

function log(s) { console.log(`[${new Date().toISOString()}] ${s}`); }

if (require.main === module) {
  server.listen(PORT, HOST, () => log(`UnityLink server escuchando en http://${HOST}:${PORT}${PUBLIC_URL ? '  público: ' + PUBLIC_URL : ''}`));
}

module.exports = { server, rooms };
