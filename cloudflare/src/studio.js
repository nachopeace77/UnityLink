// UnityLink Proyectos · datos de álbumes, canciones, links privados y comentarios.
// Un único Durable Object ("studio") guarda los metadatos; los archivos van a R2.
import { DurableObject } from 'cloudflare:workers';

export const PART_SIZE = 10 * 1024 * 1024;           // 10 MiB por bloque de subida
const MAX_FILE = 2 * 1024 * 1024 * 1024;             // 2 GB por archivo
const MAX_COVER = 8 * 1024 * 1024;
const WAVE_PEAKS = 200;                               // cantidad de barras de la forma de onda
const AUDIO_TYPES = {
  wav: 'audio/wav', wave: 'audio/wav', aif: 'audio/aiff', aiff: 'audio/aiff', flac: 'audio/flac',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg',
};

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const rnd = (n) => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => abc[x % abc.length]).join('');
};
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

// Valida la forma de onda que manda el navegador al subir (array de WAVE_PEAKS números 0–1).
function cleanPeaks(input) {
  if (!Array.isArray(input) || input.length < 2) return null;
  const out = input.slice(0, WAVE_PEAKS).map((v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0));
  while (out.length < WAVE_PEAKS) out.push(0);
  return out;
}

export function extOf(name) {
  const m = /\.([A-Za-z0-9]{2,5})$/.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

export class Studio extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.s = ctx.storage;
  }

  // ------------------------------------------------------------ proyectos
  async listProjects() {
    const map = await this.s.list({ prefix: 'proj:' });
    const projects = [...map.values()];
    const byId = new Map(projects.map((p) => [p.id, p]));
    // un solo listado de todos los comentarios (de todos los proyectos) para no
    // hacer una consulta aparte por cada proyecto de la grilla. Contamos solo
    // los que el estudio todavía no "leyó" (mensajes posteriores a adminReadAt).
    const cmtMap = await this.s.list({ prefix: 'cmt:' });
    const commentTotals = {};
    for (const [k, v] of cmtMap) {
      if (!Array.isArray(v) || !v.length) continue;
      const [, pid, trackId] = k.split(':');
      const p = byId.get(pid);
      const track = p && p.tracks.find((t) => t.id === trackId);
      const readAt = (track && track.adminReadAt) || 0;
      const unread = v.filter((c) => c.ts > readAt).length;
      commentTotals[pid] = (commentTotals[pid] || 0) + unread;
    }
    return projects.sort((a, b) => b.createdAt - a.createdAt).map((p) => this.summary(p, commentTotals[p.id] || 0));
  }

  summary(p, comments = 0) {
    return {
      id: p.id, token: p.token, title: p.title, artist: p.artist, locked: p.locked, cover: !!p.cover, coverV: p.coverV || 0,
      tracks: p.tracks.length, lockedTracks: p.tracks.filter((t) => t.locked).length,
      size: p.tracks.reduce((s, t) => s + (t.size || 0), 0), createdAt: p.createdAt, updatedAt: p.updatedAt, comments,
    };
  }

  async getProject(id) { return (await this.s.get('proj:' + id)) || null; }

  async createProject(input) {
    const p = {
      id: rnd(10), token: rnd(24), title: clean(input.title, 120) || 'Proyecto sin título', artist: clean(input.artist, 120),
      locked: input.locked === true, cover: false, coverV: 0, tracks: [], createdAt: Date.now(), updatedAt: Date.now(),
    };
    await this.s.put({ ['proj:' + p.id]: p, ['tok:' + p.token]: p.id });
    return p;
  }

  async updateProject(id, patch) {
    const p = await this.getProject(id);
    if (!p) return null;
    if (patch.title !== undefined) p.title = clean(patch.title, 120) || p.title;
    if (patch.artist !== undefined) p.artist = clean(patch.artist, 120);
    if (patch.locked !== undefined) p.locked = !!patch.locked;
    if (Array.isArray(patch.order)) {
      const byId = new Map(p.tracks.map((t) => [t.id, t]));
      const ordered = patch.order.map((tid) => byId.get(tid)).filter(Boolean);
      for (const t of p.tracks) if (!ordered.includes(t)) ordered.push(t);
      p.tracks = ordered;
    }
    if (patch.tracks && typeof patch.tracks === 'object') {
      for (const t of p.tracks) {
        const u = patch.tracks[t.id];
        if (!u) continue;
        if (u.title !== undefined) t.title = clean(u.title, 160) || t.title;
        if (u.locked !== undefined) t.locked = !!u.locked;
        // Recalculo de LUFS/RMS para canciones que ya estaban subidas antes de
        // que el admin calculara estos valores (o cuyo análisis falló al subir).
        if (u.sampleRate !== undefined) t.sampleRate = Number(u.sampleRate) || t.sampleRate;
        if (u.lufs !== undefined) t.lufs = Number.isFinite(u.lufs) ? Math.round(u.lufs * 10) / 10 : t.lufs;
        if (u.rms !== undefined) t.rms = Number.isFinite(u.rms) ? Math.round(u.rms * 10) / 10 : t.rms;
        // versión del método de medición de LUFS (2 = filtro K exacto BS.1770)
        if (u.lufsV !== undefined) t.lufsV = Number(u.lufsV) || 0;
        if (u.peaks !== undefined) t.peaks = cleanPeaks(u.peaks) || t.peaks;
      }
    }
    p.updatedAt = Date.now();
    await this.s.put('proj:' + id, p);
    return p;
  }

  async regenerateToken(id) {
    const p = await this.getProject(id);
    if (!p) return null;
    await this.s.delete('tok:' + p.token);
    p.token = rnd(24);
    p.updatedAt = Date.now();
    await this.s.put({ ['proj:' + id]: p, ['tok:' + p.token]: id });
    return p;
  }

  async deleteObjects(prefix) {
    let cursor;
    do {
      const res = await this.env.MEDIA.list({ prefix, cursor });
      const keys = res.objects.map((o) => o.key);
      if (keys.length) await this.env.MEDIA.delete(keys);
      cursor = res.truncated ? res.cursor : undefined;
    } while (cursor);
  }

  async deleteProject(id) {
    const p = await this.getProject(id);
    if (!p) return false;
    await this.deleteObjects(`projects/${id}/`);
    const cm = await this.s.list({ prefix: `cmt:${id}:` });
    await this.s.delete([...cm.keys(), 'proj:' + id, 'tok:' + p.token]);
    return true;
  }

  async deleteTrack(id, trackId) {
    const p = await this.getProject(id);
    if (!p) return null;
    const t = p.tracks.find((x) => x.id === trackId);
    if (!t) return p;
    await this.env.MEDIA.delete(t.key);
    p.tracks = p.tracks.filter((x) => x.id !== trackId);
    p.updatedAt = Date.now();
    await this.s.put('proj:' + id, p);
    await this.s.delete(`cmt:${id}:${trackId}`);
    return p;
  }

  // ------------------------------------------------------------ vista del cliente
  async projectByToken(token) {
    if (!/^[A-Za-z0-9]{16,40}$/.test(token || '')) return null;
    const id = await this.s.get('tok:' + token);
    return id ? this.getProject(id) : null;
  }

  publicView(p, counts = {}) {
    return {
      title: p.title, artist: p.artist, cover: !!p.cover, coverV: p.coverV || 0, locked: p.locked,
      tracks: p.tracks.map((t, i) => ({
        id: t.id, n: i + 1, title: t.title, duration: t.duration || 0, size: t.size, format: t.format,
        sampleRate: t.sampleRate || 0, lufs: typeof t.lufs === 'number' ? t.lufs : null, rms: typeof t.rms === 'number' ? t.rms : null,
        peaks: Array.isArray(t.peaks) ? t.peaks : null,
        locked: p.locked || t.locked, approved: !!t.approved, comments: counts[t.id] || 0,
      })),
    };
  }

  // Versiones: cualquier canción subida con el mismo título queda agrupada como
  // otra versión de la misma canción (v1, v2…), en el orden en que se subió.
  // El cliente puede marcar como "aprobada" la versión que prefiera.
  async approveByToken(token, trackId, approved) {
    const p = await this.projectByToken(token);
    if (!p) return null;
    const t = p.tracks.find((x) => x.id === trackId);
    if (!t) return null;
    t.approved = !!approved;
    t.approvedAt = Date.now();
    p.updatedAt = Date.now();
    await this.s.put('proj:' + p.id, p);
    return this.publicView(p, await this.unreadCounts(p.id, 'client'));
  }

  // El cliente puede reordenar sus propias canciones arrastrándolas en su
  // sección (mismo orden que ve el estudio, es la misma lista compartida).
  async reorderByToken(token, order) {
    const p = await this.projectByToken(token);
    if (!p || !Array.isArray(order)) return null;
    const byId = new Map(p.tracks.map((t) => [t.id, t]));
    const ordered = order.map((tid) => byId.get(tid)).filter(Boolean);
    for (const t of p.tracks) if (!ordered.includes(t)) ordered.push(t);
    p.tracks = ordered;
    p.updatedAt = Date.now();
    await this.s.put('proj:' + p.id, p);
    return this.publicView(p, await this.unreadCounts(p.id, 'client'));
  }

  async viewByToken(token) {
    const p = await this.projectByToken(token);
    return p ? this.publicView(p, await this.unreadCounts(p.id, 'client')) : null;
  }

  // Devuelve lo necesario para servir un archivo (el Worker lo envía desde R2)
  async mediaByToken(token, trackId) {
    const p = await this.projectByToken(token);
    if (!p) return null;
    if (trackId === 'cover') return p.cover ? { key: `projects/${p.id}/cover`, locked: false } : null;
    const t = p.tracks.find((x) => x.id === trackId);
    return t ? { key: t.key, locked: p.locked || t.locked, filename: t.filename, n: p.tracks.indexOf(t) + 1 } : null;
  }

  async mediaForAdmin(id, trackId) {
    const p = await this.getProject(id);
    if (!p) return null;
    if (trackId === 'cover') return p.cover ? { key: `projects/${p.id}/cover` } : null;
    const t = p.tracks.find((x) => x.id === trackId);
    return t ? { key: t.key, filename: t.filename } : null;
  }

  // ------------------------------------------------------------ comentarios con minuto
  async comments(projectId, trackId) {
    return (await this.s.get(`cmt:${projectId}:${trackId}`)) || [];
  }

  async commentsByToken(token, trackId) {
    const p = await this.projectByToken(token);
    if (!p || !p.tracks.some((t) => t.id === trackId)) return null;
    return this.comments(p.id, trackId);
  }

  async addComment(projectId, trackId, input, role) {
    const p = await this.getProject(projectId);
    if (!p || !p.tracks.some((t) => t.id === trackId)) return null;
    const text = clean(input.text, 1000);
    if (!text) return null;
    const pos = typeof input.pos === 'number' && isFinite(input.pos) && input.pos >= 0 ? Math.round(input.pos * 10) / 10 : null;
    const c = { id: rnd(8), from: role === 'studio' ? 'Estudio' : (clean(input.name, 40) || 'Cliente'), role, text, pos, ts: Date.now() };
    const key = `cmt:${projectId}:${trackId}`;
    const list = (await this.s.get(key)) || [];
    list.push(c);
    while (list.length > 300) list.shift();
    await this.s.put(key, list);
    // quien escribe ya "leyó" la conversación hasta este mensaje (no debe
    // contarse su propio comentario como no-leído para sí mismo)
    const t = p.tracks.find((x) => x.id === trackId);
    if (t) {
      t[role === 'studio' ? 'adminReadAt' : 'clientReadAt'] = c.ts;
      await this.s.put('proj:' + projectId, p);
    }
    return c;
  }

  async addCommentByToken(token, trackId, input) {
    const p = await this.projectByToken(token);
    return p ? this.addComment(p.id, trackId, input, 'listener') : null;
  }

  async deleteComment(projectId, trackId, commentId) {
    const key = `cmt:${projectId}:${trackId}`;
    const list = ((await this.s.get(key)) || []).filter((c) => c.id !== commentId);
    await this.s.put(key, list);
    return list;
  }

  async commentCounts(projectId) {
    const map = await this.s.list({ prefix: `cmt:${projectId}:` });
    const out = {};
    for (const [k, v] of map) out[k.split(':')[2]] = v.length;
    return out;
  }

  // Conteo de mensajes "no leídos" por canción, según quién mira (estudio o
  // cliente). Cada canción guarda su propia marca de "leído hasta" para cada
  // lado (adminReadAt / clientReadAt); un mensaje cuenta como no-leído si es
  // más nuevo que esa marca. Al abrir la sección de comentarios se llama a
  // markRead() y la marca avanza, así que al cerrar y volver a abrir sin
  // mensajes nuevos el contador sigue en 0 (no vuelve a mostrar el total).
  async unreadCounts(projectId, viewer) {
    const p = await this.getProject(projectId);
    if (!p) return {};
    const map = await this.s.list({ prefix: `cmt:${projectId}:` });
    const field = viewer === 'admin' ? 'adminReadAt' : 'clientReadAt';
    const out = {};
    for (const [k, v] of map) {
      const trackId = k.split(':')[2];
      const t = p.tracks.find((x) => x.id === trackId);
      const readAt = (t && t[field]) || 0;
      out[trackId] = Array.isArray(v) ? v.filter((c) => c.ts > readAt).length : 0;
    }
    return out;
  }

  // Marca una canción como "leída" por el estudio o por el cliente (se llama
  // al abrir el panel de comentarios de esa canción en cada sección).
  async markRead(projectId, trackId, viewer) {
    const p = await this.getProject(projectId);
    if (!p) return null;
    const t = p.tracks.find((x) => x.id === trackId);
    if (!t) return null;
    t[viewer === 'admin' ? 'adminReadAt' : 'clientReadAt'] = Date.now();
    await this.s.put('proj:' + projectId, p);
    return true;
  }

  async markReadByToken(token, trackId) {
    const p = await this.projectByToken(token);
    if (!p || !p.tracks.some((t) => t.id === trackId)) return null;
    return this.markRead(p.id, trackId, 'client');
  }

  // ------------------------------------------------------------ actividad reciente (para la app de escritorio)
  // Junta, de todos los proyectos: comentarios del cliente y versiones que el
  // cliente marcó como aprobadas, desde una marca de tiempo dada. Pensado para
  // que la app de escritorio avise con una notificación cuando hay algo nuevo.
  async recentActivity(sinceTs) {
    const since = Number(sinceTs) || 0;
    const projMap = await this.s.list({ prefix: 'proj:' });
    const projects = [...projMap.values()].filter((p) => p.id); // descarta entradas 'tok:' si las hubiera
    const byId = new Map(projects.map((p) => [p.id, p]));
    const events = [];

    for (const p of projects) {
      for (const t of p.tracks) {
        if (t.approved && t.approvedAt && t.approvedAt > since) {
          events.push({ type: 'approved', ts: t.approvedAt, projectId: p.id, projectTitle: p.title, trackId: t.id, trackTitle: t.title });
        }
      }
    }

    const cmtMap = await this.s.list({ prefix: 'cmt:' });
    for (const [key, list] of cmtMap) {
      const parts = key.split(':');
      const projectId = parts[1];
      const trackId = parts[2];
      const p = byId.get(projectId);
      if (!p) continue;
      const track = p.tracks.find((x) => x.id === trackId);
      for (const c of list) {
        if (c.role !== 'studio' && c.ts > since) {
          events.push({
            type: 'comment', ts: c.ts, projectId, projectTitle: p.title, trackId,
            trackTitle: track ? track.title : '', from: c.from, text: c.text,
          });
        }
      }
    }

    events.sort((a, b) => b.ts - a.ts);
    return events.slice(0, 30);
  }

  // ------------------------------------------------------------ subida verificada de masters
  // 1) start: el navegador manda tamaño + SHA-256 de cada bloque de 10 MiB
  // 2) part:  cada bloque llega, se calcula su SHA-256 aquí y debe coincidir antes de guardarlo
  // 3) complete: se comprueba que estén todos los bloques y el tamaño final en R2
  async startUpload(projectId, input) {
    const p = await this.getProject(projectId);
    if (!p) return { error: 'not_found' };
    const filename = clean(input.filename, 200) || 'master.wav';
    const ext = extOf(filename);
    if (!AUDIO_TYPES[ext]) return { error: 'bad_type' };
    const size = Number(input.size);
    if (!Number.isFinite(size) || size <= 0 || size > MAX_FILE) return { error: 'bad_size' };
    const parts = Math.ceil(size / PART_SIZE);
    if (!Array.isArray(input.partHashes) || input.partHashes.length !== parts || !input.partHashes.every((h) => /^[0-9a-f]{64}$/.test(h))) {
      return { error: 'bad_hashes' };
    }
    const trackId = rnd(10);
    const key = `projects/${projectId}/${trackId}.${ext}`;
    const mpu = await this.env.MEDIA.createMultipartUpload(key, {
      httpMetadata: { contentType: AUDIO_TYPES[ext] },
      customMetadata: { filename, project: projectId },
    });
    const sampleRate = Number(input.sampleRate) || 0;
    const lufs = Number.isFinite(input.lufs) ? Math.round(input.lufs * 10) / 10 : null;
    const rms = Number.isFinite(input.rms) ? Math.round(input.rms * 10) / 10 : null;
    const peaks = cleanPeaks(input.peaks);
    const lufsV = Number(input.lufsV) || 0;
    const up = {
      projectId, trackId, key, uploadId: mpu.uploadId, filename, ext, size, parts, partHashes: input.partHashes,
      done: {}, title: clean(input.title, 160) || filename.replace(/\.[^.]+$/, ''), duration: Number(input.duration) || 0,
      sampleRate, lufs, lufsV, rms, peaks, startedAt: Date.now(),
    };
    await this.s.put('up:' + trackId, up);
    return { trackId, partSize: PART_SIZE, parts };
  }

  async fetch(request) {
    // PUT /part/<trackId>/<n>   o   PUT /cover/<projectId>
    const url = new URL(request.url);
    const seg = url.pathname.split('/').filter(Boolean);

    if (request.method === 'PUT' && seg[0] === 'part' && seg.length === 3) {
      const up = await this.s.get('up:' + seg[1]);
      const n = Number(seg[2]);
      if (!up) return json({ error: 'no_upload' }, 404);
      if (!Number.isInteger(n) || n < 1 || n > up.parts) return json({ error: 'bad_part' }, 400);
      const buf = await request.arrayBuffer();
      const expectedLen = n < up.parts ? PART_SIZE : up.size - PART_SIZE * (up.parts - 1);
      if (buf.byteLength !== expectedLen) return json({ error: 'bad_length', expected: expectedLen, got: buf.byteLength }, 400);
      const h = hex(await crypto.subtle.digest('SHA-256', buf));
      if (h !== up.partHashes[n - 1]) return json({ error: 'hash_mismatch', part: n }, 422);
      const part = await this.env.MEDIA.resumeMultipartUpload(up.key, up.uploadId).uploadPart(n, buf);
      const cur = await this.s.get('up:' + seg[1]);
      if (!cur) return json({ error: 'no_upload' }, 404);
      cur.done[n] = { partNumber: part.partNumber, etag: part.etag, sha256: h };
      await this.s.put('up:' + seg[1], cur);
      return json({ ok: true, part: n, sha256: h });
    }

    if (request.method === 'PUT' && seg[0] === 'cover' && seg.length === 2) {
      const p = await this.getProject(seg[1]);
      if (!p) return json({ error: 'not_found' }, 404);
      const type = request.headers.get('content-type') || '';
      if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: 'bad_type' }, 400);
      const buf = await request.arrayBuffer();
      if (buf.byteLength > MAX_COVER) return json({ error: 'too_big' }, 413);
      await this.env.MEDIA.put(`projects/${p.id}/cover`, buf, { httpMetadata: { contentType: type } });
      p.cover = true;
      p.coverV = (p.coverV || 0) + 1;
      p.updatedAt = Date.now();
      await this.s.put('proj:' + p.id, p);
      return json({ ok: true, coverV: p.coverV });
    }

    return json({ error: 'not_found' }, 404);
  }

  async completeUpload(trackId) {
    const up = await this.s.get('up:' + trackId);
    if (!up) return { error: 'no_upload' };
    const parts = [];
    for (let n = 1; n <= up.parts; n++) {
      if (!up.done[n]) return { error: 'missing_part', part: n };
      parts.push({ partNumber: up.done[n].partNumber, etag: up.done[n].etag });
    }
    await this.env.MEDIA.resumeMultipartUpload(up.key, up.uploadId).complete(parts);
    const head = await this.env.MEDIA.head(up.key);
    if (!head || head.size !== up.size) {
      await this.env.MEDIA.delete(up.key);
      await this.s.delete('up:' + trackId);
      return { error: 'size_mismatch', expected: up.size, got: head ? head.size : 0 };
    }
    // Huella del archivo = SHA-256 de la lista de SHA-256 de los bloques (verificados uno a uno)
    const fingerprint = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(up.partHashes.join(''))));
    const p = await this.getProject(up.projectId);
    if (!p) { await this.env.MEDIA.delete(up.key); await this.s.delete('up:' + trackId); return { error: 'not_found' }; }
    const track = {
      id: up.trackId, title: up.title, filename: up.filename, format: up.ext.toUpperCase(), key: up.key, size: up.size,
      duration: up.duration, sampleRate: up.sampleRate || 0, lufs: up.lufs, lufsV: up.lufsV || 0, rms: up.rms, peaks: up.peaks || null,
      fingerprint, verified: true, locked: false, approved: false, uploadedAt: Date.now(),
    };
    p.tracks.push(track);
    p.updatedAt = Date.now();
    await this.s.put('proj:' + p.id, p);
    await this.s.delete('up:' + trackId);
    return { ok: true, track };
  }

  async abortUpload(trackId) {
    const up = await this.s.get('up:' + trackId);
    if (!up) return { ok: true };
    try { await this.env.MEDIA.resumeMultipartUpload(up.key, up.uploadId).abort(); } catch (_) {}
    await this.s.delete('up:' + trackId);
    return { ok: true };
  }
}
