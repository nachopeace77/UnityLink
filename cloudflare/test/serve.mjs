// Simulador local de Cloudflare para probar sin cuenta:
//   node --import ./register.mjs serve.mjs   (luego: node apitest.mjs · node --import ./register.mjs roomtest.mjs)
import http from 'node:http';
import { R2, namespace, assets } from './sim.mjs';
const NativeRequest = globalThis.Request;
globalThis.Request = class extends NativeRequest { constructor(i, init) { if (init && (init.body || init instanceof NativeRequest)) init = { method: init.method, headers: init.headers, body: init.body, duplex: 'half', signal: init.signal }; super(i, init); } };
const W = await import('../src/worker.js');
const env = { MEDIA: new R2(), ASSETS: assets(new URL('../../server/public', import.meta.url).pathname), ADMIN_PASSWORD: process.env.PW || 'prueba123' };
env.STUDIO = namespace(W.Studio, env);
env.ROOM = namespace(W.Room, env);
globalThis.__env = env;
const port = Number(process.env.PORT || 8787);
http.createServer(async (req, res) => {
  try {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await W.default.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env);
    const h = {}; r.headers.forEach((v, k) => { h[k] = v; });
    res.writeHead(r.status, h);
    if (r.body) { const ab = Buffer.from(await r.arrayBuffer()); res.end(ab); } else res.end();
  } catch (e) { console.error(e); res.writeHead(500); res.end(String(e)); }
}).listen(port, () => console.log('sim on', port));
