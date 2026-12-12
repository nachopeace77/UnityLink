import assert from 'node:assert';
import { Storage } from './sim.mjs';
const { Room } = await import('../src/room.js');
const sockets = [];
class FakeWS { constructor(n) { this.n = n; this.att = null; this.text = []; this.bin = []; this.closed = false; }
  serializeAttachment(a) { this.att = structuredClone(a); } deserializeAttachment() { return structuredClone(this.att); }
  send(d) { if (this.closed) throw new Error('closed'); typeof d === 'string' ? this.text.push(JSON.parse(d)) : this.bin.push(d); } close() { this.closed = true; } }
const ctx = { storage: new Storage(), blockConcurrencyWhile: (f) => f(), getWebSockets: () => sockets.filter((s) => !s.closed), acceptWebSocket: (ws) => sockets.push(ws) };
const room = new Room(ctx, {});
await new Promise((r) => setTimeout(r, 10));
room.meta.code = 'ABC123';
let ids = 0;
const connect = (n) => { const ws = new FakeWS(n); ctx.acceptWebSocket(ws); ws.serializeAttachment({ id: 'id' + (++ids), role: null, name: '', pass: '', origin: 'https://ul.example', chats: [] }); room.invalidate(); return ws; };
const msg = (ws, o) => room.webSocketMessage(ws, JSON.stringify(o));

const host = connect('host');
await msg(host, { t: 'host', room: 'ABC123', key: 'k', pass: 'secreto', name: 'Estudio Test', codec: 'opus', sr: 48000, ch: 2, kbps: 320 });
assert.equal(host.text[0].t, 'hosted'); assert.equal(host.text[0].publicUrl, 'https://ul.example/r/ABC123');
const bad = connect('bad'); await msg(bad, { t: 'join', room: 'ABC123', name: 'Intruso', pass: 'x' });
assert.equal(bad.text[0].code, 'bad_password');
const ana = connect('ana'); await msg(ana, { t: 'join', room: 'abc123', name: 'Ana', pass: 'secreto' });
assert.ok(ana.text.find((m) => m.t === 'joined')); assert.ok(ana.text.find((m) => m.t === 'live' && m.name === 'Estudio Test'));
assert.ok(host.text.find((m) => m.t === 'listeners' && m.n === 1));
// audio agrupado 'UM' con posición
const inner = new Uint8Array(28); inner.set([0x55, 0x4c, 1, 1, 2, 1]); new DataView(inner.buffer).setInt32(12, 61500, true);
const um = new Uint8Array(4 + 2 * (2 + 28)); um.set([0x55, 0x4d, 2, 0]); new DataView(um.buffer).setUint16(4, 28, true); um.set(inner, 6); new DataView(um.buffer).setUint16(34, 28, true); um.set(inner, 36);
for (let i = 0; i < 25; i++) room.webSocketMessage(host, um.buffer);
assert.equal(ana.bin.length, 25); assert.equal(bad.bin.length, 0); assert.equal(room.meta.lastPos, 61.5);
// chat con minuto
await msg(ana, { t: 'chat', text: 'Sube la voz', pos: 61.5 });
const c = host.text.find((m) => m.t === 'chat'); assert.ok(c && c.from === 'Ana' && c.pos === 61.5);
await msg(host, { t: 'chat', text: 'Hola ñ' });
assert.ok(ana.text.find((m) => m.t === 'chat' && m.role === 'studio' && m.pos === 61.5));
// talkback
await msg(ana, { t: 'talk', on: true });
assert.ok(host.text.find((m) => m.t === 'talk' && m.on && m.from === 'Ana'));
const voice = new Uint8Array(60); voice.set([0x55, 0x4c, 1, 1, 1]);
for (let i = 0; i < 10; i++) room.webSocketMessage(ana, voice.buffer);
assert.equal(host.bin.length, 10);
const luis = connect('luis'); await msg(luis, { t: 'join', room: 'ABC123', name: 'Luis', pass: 'secreto' });
await msg(luis, { t: 'talk', on: true }); assert.ok(luis.text.find((m) => m.t === 'talk_denied' && m.reason === 'busy'));
room.webSocketMessage(luis, voice.buffer); assert.equal(host.bin.length, 10);
await msg(host, { t: 'talkback', enabled: false });
assert.ok(ana.text.find((m) => m.t === 'talkback' && m.enabled === false)); assert.ok(host.text.find((m) => m.t === 'talk' && m.on === false));
for (let i = 0; i < 5; i++) room.webSocketMessage(ana, voice.buffer); assert.equal(host.bin.length, 10);
// otro estudio no puede robar la sala
const pirate = connect('pirate'); await msg(pirate, { t: 'host', room: 'ABC123', key: 'otra', name: 'Pirata' });
assert.equal(pirate.text[0].code, 'room_taken');
// el mismo estudio reconecta (misma clave) y reemplaza
const host2 = connect('host2'); await msg(host2, { t: 'host', room: 'ABC123', key: 'k', pass: 'secreto', name: 'Estudio Test' });
assert.equal(host2.text[0].t, 'hosted'); assert.ok(host.closed); assert.equal(host2.text[0].history.length, 2);
// tras "hibernar" (instancia nueva) la sala recuerda historial y estudio
const room2 = new Room(ctx, {}); await new Promise((r) => setTimeout(r, 10));
assert.equal(room2.meta.history.length, 2); assert.equal(room2.host(), host2);
// cliente se va
await room2.webSocketClose(luis); assert.ok(host2.text.find((m) => m.t === 'listeners' && m.n === 1));
// estudio se va -> oyentes avisados
await room2.webSocketClose(host2); assert.ok(ana.text.find((m) => m.t === 'offline'));
console.log('ROOM OK: todo pasó');
