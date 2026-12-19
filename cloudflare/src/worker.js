// UnityLink en Cloudflare: escucha en vivo (Durable Object por sala) + Proyectos (R2 + Durable Object).
import { Room } from './room.js';
import { Studio } from './studio.js';

export { Room, Studio };

const ROOM_RE = /^[A-Z0-9]{4,12}$/;
const COOKIE = 'ul_admin';
const SESSION_DAYS = 30;

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });

const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function getCookie(request, name) {
  const c = request.headers.get('cookie') || '';
  const m = c.split(/;\s*/).find((p) => p.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}

async function isAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const v = getCookie(request, COOKIE);
  const [exp, sig] = v.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(env.ADMIN_PASSWORD, 'admin.' + exp));
}

async function readJson(request) {
  try { return await request.json(); } catch (_) { return {}; }
}

function studio(env) { return env.STUDIO.get(env.STUDIO.idFromName('studio')); }

async function serveObject(request, env, key, { filename, download } = {}) {
  const obj = await env.MEDIA.get(key, { range: request.headers, onlyIf: request.headers });
  if (obj === null) return new Response('Not found', { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('etag', obj.httpEtag);
  h.set('accept-ranges', 'bytes');
  h.set('cache-control', 'private, max-age=0, must-revalidate');
  h.set('x-content-type-options', 'nosniff');
  if (download && filename) h.set('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
  if (!('body' in obj)) return new Response(null, { status: 304, headers: h });
  let status = 200;
  if (request.headers.has('range') && obj.range) {
    const r = obj.range;
    const offset = 'suffix' in r ? obj.size - r.suffix : r.offset;
    const length = 'suffix' in r ? r.suffix : (r.length ?? obj.size - offset);
    h.set('content-range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    h.set('content-length', String(length));
    status = 206;
  } else {
    h.set('content-length', String(obj.size));
  }
  return new Response(obj.body, { status, headers: h });
}

function asset(env, request, path) {
  const url = new URL(request.url);
  url.pathname = path;
  url.search = '';
  return env.ASSETS.fetch(new Request(url, { method: 'GET', headers: request.headers }));
}

// ------------------------------------------------------------------ API de administración (solo el estudio)
async function adminApi(request, env, seg) {
  const s = studio(env);
  const m = request.method;

  if (seg[0] === 'notifications' && seg.length === 1 && m === 'GET') {
    const since = Number(new URL(request.url).searchParams.get('since')) || 0;
    return json(await s.recentActivity(since));
  }

  if (seg[0] === 'projects' && seg.length === 1) {
    if (m === 'GET') return json(await s.listProjects());
    if (m === 'POST') return json(await s.createProject(await readJson(request)), 201);
  }

  if (seg[0] === 'projects' && seg.length >= 2) {
    const id = seg[1];
    if (seg.length === 2) {
      if (m === 'GET') {
        const p = await s.getProject(id);
        return p ? json({ ...p, commentCounts: await s.unreadCounts(id, 'admin') }) : json({ error: 'not_found' }, 404);
      }
      if (m === 'PATCH') { const p = await s.updateProject(id, await readJson(request)); return p ? json(p) : json({ error: 'not_found' }, 404); }
      if (m === 'DELETE') return json({ ok: await s.deleteProject(id) });
    }
    if (seg[2] === 'token' && m === 'POST') { const p = await s.regenerateToken(id); return p ? json(p) : json({ error: 'not_found' }, 404); }
    if (seg[2] === 'cover' && m === 'PUT') return s.fetch(new Request(`https://studio/cover/${id}`, request));
    if (seg[2] === 'uploads' && m === 'POST') {
      const r = await s.startUpload(id, await readJson(request));
      return json(r, r.error ? 400 : 201);
    }
    if (seg[2] === 'tracks' && seg[3] && m === 'DELETE') { const p = await s.deleteTrack(id, seg[3]); return p ? json(p) : json({ error: 'not_found' }, 404); }
    // El estudio marca como "leída" la conversación de una canción (al abrir su panel)
    if (seg[2] === 'comments' && seg[3] && seg[4] === 'read' && m === 'POST') {
      const ok = await s.markRead(id, seg[3], 'admin');
      return ok ? json({ ok: true }) : json({ error: 'not_found' }, 404);
    }
    if (seg[2] === 'comments' && seg[3]) {
      if (m === 'GET') return json(await s.comments(id, seg[3]));
      if (m === 'POST') { const c = await s.addComment(id, seg[3], await readJson(request), 'studio'); return c ? json(c, 201) : json({ error: 'bad_request' }, 400); }
      if (m === 'DELETE' && seg[4]) return json(await s.deleteComment(id, seg[3], seg[4]));
    }
  }

  if (seg[0] === 'uploads' && seg[1]) {
    if (seg[2] && m === 'PUT') return s.fetch(new Request(`https://studio/part/${seg[1]}/${seg[2]}`, request));
    if (seg[2] === 'complete' && m === 'POST') { const r = await s.completeUpload(seg[1]); return json(r, r.error ? 400 : 200); }
    if (!seg[2] && m === 'DELETE') return json(await s.abortUpload(seg[1]));
  }

  return json({ error: 'not_found' }, 404);
}

// ------------------------------------------------------------------ Worker
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    // Escucha en vivo: WebSocket hacia la sala
    if (p === '/ws') {
      const room = (url.searchParams.get('room') || '').toUpperCase();
      if (!ROOM_RE.test(room)) return new Response('Falta ?room=CODIGO', { status: 400 });
      const stub = env.ROOM.get(env.ROOM.idFromName(room));
      const headers = new Headers(request.headers);
      headers.set('x-ul-origin', url.origin);
      return stub.fetch(new Request(`https://room/ws?room=${room}`, { headers }));
    }

    if (p === '/health') return json({ ok: true, service: 'unitylink', runtime: 'cloudflare', admin: !!env.ADMIN_PASSWORD });

    // Sesión del estudio
    if (p === '/api/login' && request.method === 'POST') {
      if (!env.ADMIN_PASSWORD) return json({ error: 'no_password_configured' }, 503);
      const body = await readJson(request);
      if (!safeEqual(String(body.password || ''), env.ADMIN_PASSWORD)) {
        await new Promise((r) => setTimeout(r, 800));
        return json({ error: 'bad_password' }, 401);
      }
      const exp = Date.now() + SESSION_DAYS * 86400000;
      const v = `${exp}.${await hmac(env.ADMIN_PASSWORD, 'admin.' + exp)}`;
      return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}` });
    }
    if (p === '/api/logout' && request.method === 'POST') {
      return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
    }
    if (p === '/api/me') return json({ admin: await isAdmin(request, env), configured: !!env.ADMIN_PASSWORD });

    if (p.startsWith('/api/admin/')) {
      if (!(await isAdmin(request, env))) return json({ error: 'unauthorized' }, 401);
      if (request.method !== 'GET' && request.headers.get('x-ul') !== '1') return json({ error: 'csrf' }, 403);
      return adminApi(request, env, p.slice('/api/admin/'.length).split('/').filter(Boolean));
    }

    // API pública de un proyecto (solo con su link privado)
    let m = /^\/api\/p\/([A-Za-z0-9]{16,40})(\/comments\/([A-Za-z0-9]{6,20}))?$/.exec(p);
    if (m) {
      const s = studio(env);
      if (!m[2]) {
        const v = await s.viewByToken(m[1]);
        return v ? json(v) : json({ error: 'not_found' }, 404);
      }
      if (request.method === 'GET') {
        const list = await s.commentsByToken(m[1], m[3]);
        return list ? json(list) : json({ error: 'not_found' }, 404);
      }
      if (request.method === 'POST') {
        const c = await s.addCommentByToken(m[1], m[3], await readJson(request));
        return c ? json(c, 201) : json({ error: 'bad_request' }, 400);
      }
    }

    // El cliente marca (o desmarca) como aprobada una versión de su canción
    m = /^\/api\/p\/([A-Za-z0-9]{16,40})\/approve\/([A-Za-z0-9]{6,20})$/.exec(p);
    if (m && request.method === 'POST') {
      const body = await readJson(request);
      const v = await studio(env).approveByToken(m[1], m[2], body.approved !== false);
      return v ? json(v) : json({ error: 'not_found' }, 404);
    }

    // El cliente marca como "leída" la conversación de una canción (al abrir su panel)
    m = /^\/api\/p\/([A-Za-z0-9]{16,40})\/comments\/([A-Za-z0-9]{6,20})\/read$/.exec(p);
    if (m && request.method === 'POST') {
      const ok = await studio(env).markReadByToken(m[1], m[2]);
      return ok ? json({ ok: true }) : json({ error: 'not_found' }, 404);
    }

    // El cliente reordena las canciones de su proyecto (mismo orden que ve el estudio)
    m = /^\/api\/p\/([A-Za-z0-9]{16,40})\/order$/.exec(p);
    if (m && request.method === 'POST') {
      const body = await readJson(request);
      const v = await studio(env).reorderByToken(m[1], body.order);
      return v ? json(v) : json({ error: 'bad_request' }, 400);
    }

    // Manifest de instalación (PWA) propio de cada proyecto: el ícono que el
    // cliente agrega a su pantalla de inicio abre siempre este mismo proyecto.
    m = /^\/p\/([A-Za-z0-9]{16,40})\/manifest\.webmanifest$/.exec(p);
    if (m) {
      const v = await studio(env).viewByToken(m[1]);
      if (!v) return json({ error: 'not_found' }, 404);
      const manifest = {
        name: v.artist ? `${v.title} · ${v.artist}` : v.title,
        short_name: v.title.slice(0, 30),
        description: 'UnityLink · Peace Audio Labs',
        start_url: `/p/${m[1]}`,
        scope: `/p/${m[1]}`,
        display: 'standalone',
        background_color: '#07090f',
        theme_color: '#07090f',
        icons: v.cover
          ? [{ src: `/media/p/${m[1]}/cover?v=${v.coverV}`, sizes: '512x512', purpose: 'any' },
             { src: '/studio-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' }]
          : [{ src: '/studio-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      };
      return json(manifest, 200, { 'cache-control': 'private, max-age=300' });
    }

    // Archivos de un proyecto
    m = /^\/media\/p\/([A-Za-z0-9]{16,40})\/(cover|[A-Za-z0-9]{6,20})$/.exec(p);
    if (m) {
      const info = await studio(env).mediaByToken(m[1], m[2]);
      if (!info) return new Response('Not found', { status: 404 });
      const download = url.searchParams.get('download') === '1';
      if (download && info.locked) return json({ error: 'locked' }, 403);
      return serveObject(request, env, info.key, { filename: info.filename, download });
    }
    m = /^\/media\/admin\/([A-Za-z0-9]{6,20})\/(cover|[A-Za-z0-9]{6,20})$/.exec(p);
    if (m) {
      if (!(await isAdmin(request, env))) return new Response('Unauthorized', { status: 401 });
      const info = await studio(env).mediaForAdmin(m[1], m[2]);
      if (!info) return new Response('Not found', { status: 404 });
      return serveObject(request, env, info.key, { filename: info.filename, download: url.searchParams.get('download') === '1' });
    }

    // Páginas
    if (p === '/' || /^\/r\/[A-Za-z0-9]{4,12}\/?$/.test(p)) return asset(env, request, '/index.html');
    if (/^\/p\/[A-Za-z0-9]{16,40}\/?$/.test(p)) return asset(env, request, '/project.html');
    if (p === '/admin' || p === '/admin/') return asset(env, request, '/admin.html');

    return env.ASSETS.fetch(request);
  },
};
