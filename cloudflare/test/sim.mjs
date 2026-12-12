// Simulador mínimo de Cloudflare (storage de DO, R2 con multipart y rangos, ASSETS, namespaces)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';

export class Storage {
  constructor() { this.m = new Map(); }
  async get(k) { if (Array.isArray(k)) { const r = new Map(); for (const x of k) if (this.m.has(x)) r.set(x, structuredClone(this.m.get(x))); return r; } return this.m.has(k) ? structuredClone(this.m.get(k)) : undefined; }
  async put(k, v) { if (typeof k === 'object') { for (const [a, b] of Object.entries(k)) this.m.set(a, structuredClone(b)); } else this.m.set(k, structuredClone(v)); }
  async delete(k) { if (Array.isArray(k)) { let n = 0; for (const x of k) n += this.m.delete(x) ? 1 : 0; return n; } return this.m.delete(k); }
  async list({ prefix = '' } = {}) { return new Map([...this.m.entries()].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => [k, structuredClone(v)])); }
}

export class R2 {
  constructor() { this.o = new Map(); this.mpu = new Map(); }
  meta(key) { const o = this.o.get(key); return o && { key, size: o.data.length, httpEtag: `"${o.etag}"`, writeHttpMetadata: (h) => { if (o.ct) h.set('content-type', o.ct); } }; }
  async put(key, data, opts = {}) { const b = Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data); this.o.set(key, { data: b, ct: opts.httpMetadata?.contentType, etag: crypto.createHash('md5').update(b).digest('hex') }); return this.meta(key); }
  async head(key) { return this.o.has(key) ? this.meta(key) : null; }
  async get(key, opts = {}) {
    const o = this.o.get(key); if (!o) return null;
    const m = this.meta(key); let start = 0, end = o.data.length; let range;
    const rh = opts.range && (opts.range.get ? opts.range.get('range') : null);
    if (rh) { const r = /bytes=(\d*)-(\d*)/.exec(rh); if (r) { if (r[1] === '') { const suf = +r[2]; start = o.data.length - suf; range = { suffix: suf }; } else { start = +r[1]; end = r[2] ? +r[2] + 1 : o.data.length; range = { offset: start, length: end - start }; } } }
    const slice = o.data.subarray(start, end);
    return { ...m, range, body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(slice)); c.close(); } }) };
  }
  async delete(keys) { for (const k of [].concat(keys)) this.o.delete(k); }
  async list({ prefix = '' } = {}) { return { objects: [...this.o.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; }
  async createMultipartUpload(key, opts = {}) { const id = crypto.randomUUID(); this.mpu.set(id, { key, parts: new Map(), ct: opts.httpMetadata?.contentType }); return { uploadId: id, key }; }
  resumeMultipartUpload(key, id) {
    const self = this; const u = this.mpu.get(id);
    return {
      async uploadPart(n, data) { if (!u) throw new Error('no mpu'); const b = Buffer.from(new Uint8Array(data)); const etag = crypto.createHash('md5').update(b).digest('hex'); u.parts.set(n, { b, etag }); return { partNumber: n, etag }; },
      async complete(parts) { const bufs = parts.map((p) => { const x = u.parts.get(p.partNumber); if (!x || x.etag !== p.etag) throw new Error('bad part'); return x.b; }); await self.put(key, Buffer.concat(bufs), { httpMetadata: { contentType: u.ct } }); self.mpu.delete(id); return self.meta(key); },
      async abort() { self.mpu.delete(id); },
    };
  }
}

export function namespace(Cls, env) {
  const inst = new Map();
  return {
    idFromName: (n) => n,
    get(id) {
      if (!inst.has(id)) inst.set(id, new Cls({ storage: new Storage(), blockConcurrencyWhile: (f) => f(), getWebSockets: () => [], acceptWebSocket() {} }, env));
      const o = inst.get(id);
      return new Proxy(o, { get: (t, p) => (typeof t[p] === 'function' ? async (...a) => { const r = await t[p](...a); return r instanceof Response ? r : (r === undefined ? r : structuredClone(r)); } : t[p]) });
    },
  };
}

export function assets(dir) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  return { async fetch(req) { const p = path.join(dir, decodeURIComponent(new URL(req.url).pathname)); if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return new Response('Not found', { status: 404 }); return new Response(fs.readFileSync(p), { headers: { 'content-type': types[path.extname(p)] || 'application/octet-stream' } }); } };
}
