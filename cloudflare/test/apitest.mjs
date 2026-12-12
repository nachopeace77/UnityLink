import assert from 'node:assert'; import crypto from 'node:crypto';
const B = 'http://localhost:8787'; let cookie = '';
const api = async (p, o = {}) => { const h = { 'x-ul': '1', cookie, ...(o.headers || {}) }; let body = o.body;
  if (body && !(body instanceof Uint8Array) && typeof body !== 'string') { body = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(B + p, { method: o.method || 'GET', headers: h, body }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || ''; return { status: r.status, data: ct.includes('json') ? await r.json() : await r.arrayBuffer(), headers: r.headers }; };
// sin sesión
assert.equal((await api('/api/admin/projects')).status, 401);
assert.equal((await api('/api/login', { method: 'POST', body: { password: 'mala' } })).status, 401);
assert.equal((await api('/api/login', { method: 'POST', body: { password: 'prueba123' } })).status, 200);
assert.equal((await api('/api/me')).data.admin, true);
// CSRF
assert.equal((await fetch(B + '/api/admin/projects', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' })).status, 403);
const p = (await api('/api/admin/projects', { method: 'POST', body: { title: 'Álbum de Ana', artist: 'Ana', locked: false } })).data;
assert.ok(p.token.length === 24);
// WAV falso de 23 MB (3 bloques)
const size = 23 * 1024 * 1024 + 12345; const file = crypto.randomBytes(size); const PART = 10 * 1024 * 1024;
const parts = Math.ceil(size / PART); const hashes = []; for (let n = 0; n < parts; n++) hashes.push(crypto.createHash('sha256').update(file.subarray(n * PART, (n + 1) * PART)).digest('hex'));
assert.equal((await api(`/api/admin/projects/${p.id}/uploads`, { method: 'POST', body: { filename: 'x.exe', size, partHashes: hashes } })).data.error, 'bad_type');
const st = await api(`/api/admin/projects/${p.id}/uploads`, { method: 'POST', body: { filename: 'Mi Canción.wav', size, partHashes: hashes, duration: 201.5 } });
assert.equal(st.status, 201); assert.equal(st.data.parts, 3);
// bloque dañado -> rechazado
const bad = Buffer.from(file.subarray(0, PART)); bad[100] ^= 0xff;
const r1 = await api(`/api/admin/uploads/${st.data.trackId}/1`, { method: 'PUT', body: bad, headers: { 'content-type': 'application/octet-stream' } });
assert.equal(r1.status, 422); assert.equal(r1.data.error, 'hash_mismatch');
// completar sin todos los bloques -> error
assert.equal((await api(`/api/admin/uploads/${st.data.trackId}/complete`, { method: 'POST' })).data.error, 'missing_part');
for (let n = 1; n <= parts; n++) { const r = await api(`/api/admin/uploads/${st.data.trackId}/${n}`, { method: 'PUT', body: file.subarray((n - 1) * PART, n * PART), headers: { 'content-type': 'application/octet-stream' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); }
const done = await api(`/api/admin/uploads/${st.data.trackId}/complete`, { method: 'POST' });
assert.equal(done.status, 200); assert.equal(done.data.track.size, size); assert.ok(done.data.track.verified);
const tid = done.data.track.id;
// vista del cliente
const v = (await api(`/api/p/${p.token}`)).data;
assert.equal(v.tracks.length, 1); assert.equal(v.tracks[0].title, 'Mi Canción'); assert.equal(v.tracks[0].locked, false); assert.ok(!('key' in v.tracks[0])); assert.ok(!('token' in v) && !('id' in v));
// el cliente no puede listar proyectos ni usar el panel
const anon = await fetch(B + '/api/admin/projects'); assert.equal(anon.status, 401);
// archivo completo e integridad
const full = await fetch(`${B}/media/p/${p.token}/${tid}`); const fb = Buffer.from(await full.arrayBuffer());
assert.equal(full.status, 200); assert.ok(fb.equals(file)); assert.equal(full.headers.get('content-type'), 'audio/wav');
// rango (para poder adelantar la canción)
const rg = await fetch(`${B}/media/p/${p.token}/${tid}`, { headers: { range: 'bytes=1000-1999' } });
assert.equal(rg.status, 206); assert.equal(rg.headers.get('content-range'), `bytes 1000-1999/${size}`); assert.ok(Buffer.from(await rg.arrayBuffer()).equals(file.subarray(1000, 2000)));
// descarga libre
const dl = await fetch(`${B}/media/p/${p.token}/${tid}?download=1`); assert.equal(dl.status, 200); assert.match(dl.headers.get('content-disposition'), /attachment/);
// candado por canción
await api(`/api/admin/projects/${p.id}`, { method: 'PATCH', body: { tracks: { [tid]: { locked: true } } } });
assert.equal((await fetch(`${B}/media/p/${p.token}/${tid}?download=1`)).status, 403);
assert.equal((await fetch(`${B}/media/p/${p.token}/${tid}`)).status, 200); // se sigue escuchando
assert.equal((await api(`/api/p/${p.token}`)).data.tracks[0].locked, true);
// candado de proyecto
await api(`/api/admin/projects/${p.id}`, { method: 'PATCH', body: { tracks: { [tid]: { locked: false } }, locked: true } });
assert.equal((await fetch(`${B}/media/p/${p.token}/${tid}?download=1`)).status, 403);
await api(`/api/admin/projects/${p.id}`, { method: 'PATCH', body: { locked: false } });
assert.equal((await fetch(`${B}/media/p/${p.token}/${tid}?download=1`)).status, 200);
// el estudio siempre descarga
assert.equal((await fetch(`${B}/media/admin/${p.id}/${tid}?download=1`, { headers: { cookie } })).status, 200);
assert.equal((await fetch(`${B}/media/admin/${p.id}/${tid}?download=1`)).status, 401);
// comentarios con minuto
const c = await api(`/api/p/${p.token}/comments/${tid}`, { method: 'POST', body: { name: 'Ana', text: 'Sube la voz <b>aquí</b>', pos: 61.53 } });
assert.equal(c.status, 201); assert.equal(c.data.pos, 61.5);
await api(`/api/admin/projects/${p.id}/comments/${tid}`, { method: 'POST', body: { text: 'Listo, lo subo' } });
const cl = (await api(`/api/p/${p.token}/comments/${tid}`)).data; assert.equal(cl.length, 2); assert.equal(cl[1].role, 'studio');
// portada
const png = Buffer.from('89504e470d0a1a0a', 'hex');
assert.equal((await api(`/api/admin/projects/${p.id}/cover`, { method: 'PUT', body: png, headers: { 'content-type': 'image/png' } })).status, 200);
assert.equal((await fetch(`${B}/media/p/${p.token}/cover`)).status, 200);
// orden y título
const second = await api(`/api/admin/projects/${p.id}`, { method: 'PATCH', body: { tracks: { [tid]: { title: 'Intro (Master)' } } } });
assert.equal(second.data.tracks[0].title, 'Intro (Master)');
// cambiar link: el viejo deja de funcionar
const oldTok = p.token; const np = (await api(`/api/admin/projects/${p.id}/token`, { method: 'POST' })).data;
assert.notEqual(np.token, oldTok); assert.equal((await api(`/api/p/${oldTok}`)).status, 404); assert.equal((await api(`/api/p/${np.token}`)).status, 200);
assert.equal((await fetch(`${B}/media/p/${oldTok}/${tid}`)).status, 404);
// lista del estudio
const list = (await api('/api/admin/projects')).data; assert.equal(list.length, 1); assert.equal(list[0].tracks, 1);
// borrar canción y proyecto
assert.equal((await api(`/api/admin/projects/${p.id}/tracks/${tid}`, { method: 'DELETE' })).data.tracks.length, 0);
assert.equal(globalThis.fetch && (await api(`/api/admin/projects/${p.id}`, { method: 'DELETE' })).data.ok, true);
assert.equal((await api(`/api/p/${np.token}`)).status, 404);
console.log('API OK: todo pasó');
