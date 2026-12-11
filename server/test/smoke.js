// Prueba de humo: estudio -> servidor -> oyente (Node 22+, WebSocket nativo)
'use strict';
const assert = require('assert');
process.env.PORT = '0';
const { server } = require('../server.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (url) => new Promise((res, rej) => { const ws = new WebSocket(url); ws.binaryType = 'arraybuffer'; ws.onopen = () => res(ws); ws.onerror = rej; });

function packet(seq) {
  const b = Buffer.alloc(20 + 8);
  b.write('UL', 0); b[2] = 1; b[3] = 1; b[4] = 2; b[5] = 1;
  b.writeUInt16LE(480, 6); b.writeUInt32LE(48000, 8); b.writeInt32LE(12345, 12); b.writeUInt32LE(seq, 16);
  return b;
}

server.listen(0, '127.0.0.1', async () => {
  const url = `ws://127.0.0.1:${server.address().port}/ws`;
  try {
    const host = await open(url);
    const hostMsgs = [];
    host.onmessage = (e) => hostMsgs.push(JSON.parse(e.data));
    host.send(JSON.stringify({ t: 'host', room: 'ABC123', key: 'k', pass: 'secreto', name: 'Estudio Test', codec: 'opus', sr: 48000, ch: 2, kbps: 320 }));
    await wait(100);
    assert.strictEqual(hostMsgs[0].t, 'hosted');

    const bad = await open(url);
    const badMsgs = [];
    bad.onmessage = (e) => badMsgs.push(JSON.parse(e.data));
    bad.send(JSON.stringify({ t: 'join', room: 'ABC123', name: 'Intruso', pass: 'x' }));
    await wait(100);
    assert.strictEqual(badMsgs[0].code, 'bad_password');

    const l = await open(url);
    const text = [], bin = [];
    l.onmessage = (e) => (typeof e.data === 'string' ? text.push(JSON.parse(e.data)) : bin.push(e.data));
    l.send(JSON.stringify({ t: 'join', room: 'abc123', name: 'Ana', pass: 'secreto' }));
    await wait(100);
    assert.ok(text.find((m) => m.t === 'joined'));
    assert.ok(text.find((m) => m.t === 'live' && m.name === 'Estudio Test'));

    for (let i = 0; i < 50; i++) host.send(packet(i));
    await wait(200);
    assert.strictEqual(bin.length, 50, 'el oyente recibe todos los paquetes');

    l.send(JSON.stringify({ t: 'chat', text: 'Sube la voz', pos: 61.5 }));
    await wait(100);
    const c = hostMsgs.find((m) => m.t === 'chat');
    assert.ok(c && c.text === 'Sube la voz' && c.pos === 61.5 && c.from === 'Ana');
    assert.ok(hostMsgs.find((m) => m.t === 'listeners' && m.n === 1));

    // Talkback: el cliente habla, el estudio recibe su audio
    l.send(JSON.stringify({ t: 'talk', on: true }));
    await wait(80);
    assert.ok(hostMsgs.find((m) => m.t === 'talk' && m.on === true && m.from === 'Ana'));
    const voice = Buffer.alloc(20 + 40); voice.write('UL', 0); voice[2] = 1; voice[3] = 1; voice[4] = 1;
    const hostBin = [];
    host.onmessage = (e) => (typeof e.data === 'string' ? hostMsgs.push(JSON.parse(e.data)) : hostBin.push(e.data));
    for (let i = 0; i < 10; i++) l.send(voice);
    await wait(150);
    assert.strictEqual(hostBin.length, 10, 'el estudio recibe la voz del cliente');
    host.send(JSON.stringify({ t: 'talkback', enabled: false }));
    await wait(80);
    assert.ok(text.find((m) => m.t === 'talkback' && m.enabled === false));
    assert.ok(hostMsgs.find((m) => m.t === 'talk' && m.on === false));
    for (let i = 0; i < 5; i++) l.send(voice);
    await wait(100);
    assert.strictEqual(hostBin.length, 10, 'con talkback apagado no pasa audio');

    const other = await open(url);
    const otherMsgs = [];
    other.onmessage = (e) => otherMsgs.push(JSON.parse(e.data));
    other.send(JSON.stringify({ t: 'host', room: 'ABC123', key: 'otra', name: 'Pirata' }));
    await wait(100);
    assert.strictEqual(otherMsgs[0].code, 'room_taken');

    const page = await fetch(`http://127.0.0.1:${server.address().port}/r/ABC123`);
    assert.strictEqual(page.status, 200);
    console.log('OK: servidor UnityLink funcionando');
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
});
