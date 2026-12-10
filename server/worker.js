import { validateEntry } from '../shared/domain.js';

const cookieName = 'focus_session';
const sessionSeconds = 14 * 24 * 60 * 60;
const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { ...securityHeaders, 'Cache-Control': 'no-store', ...headers } });
}

function failure(message, status) {
  return json({ message }, status);
}

const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
const randomHex = size => hex(crypto.getRandomValues(new Uint8Array(size)));
const hash = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const nowSeconds = () => Math.floor(Date.now() / 1000);

function sessionCookie(url, token, age) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure}`;
}

async function getSessionHash(request) {
  const cookie = (request.headers.get('Cookie') ?? '').split(';')
    .map(value => value.trim()).find(value => value.startsWith(`${cookieName}=`));
  const token = cookie?.slice(cookieName.length + 1);
  return /^[\da-f]{64}$/.test(token ?? '') ? hash(token) : null;
}

async function getProfile(db, sessionHash) {
  if (!sessionHash) return null;
  return db.prepare(`SELECT profiles.id, profiles.name FROM profiles JOIN sessions
    ON profiles.id = sessions.profile_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?`)
    .bind(sessionHash, nowSeconds()).first();
}

async function readJson(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new Response('Ожидался JSON.', { status: 415 });
  }
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let content = '';
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) {
        await reader.cancel();
        throw new Response('Слишком большой запрос.', { status: 413 });
      }
      content += decoder.decode(value, { stream: true });
    }
  }
  try {
    return JSON.parse(content + decoder.decode());
  } catch {
    throw new Response('Некорректный JSON.', { status: 400 });
  }
}

async function issueSession(db, url, profile, { key, previous, insertProfile } = {}) {
  const token = randomHex(32);
  const statements = [db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(nowSeconds())];
  if (previous) statements.push(db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(previous));
  if (insertProfile) statements.push(insertProfile);
  statements.push(db.prepare('INSERT INTO sessions VALUES (?, ?, ?)')
    .bind(await hash(token), profile.id, nowSeconds() + sessionSeconds));
  await db.batch(statements);
  return json({ profile, ...(key ? { key } : {}) }, key ? 201 : 200,
    { 'Set-Cookie': sessionCookie(url, token, sessionSeconds) });
}

async function route(request, url, db) {
  const { pathname } = url;
  const method = request.method;
  const origin = request.headers.get('Origin');
  if (method !== 'GET' && origin && origin !== url.origin) return failure('Источник запроса не разрешён.', 403);
  if (method === 'GET' && pathname === '/api/health') {
    await db.prepare('SELECT id FROM profiles LIMIT 1').first();
    return json({ ready: true });
  }

  const sessionHash = await getSessionHash(request);
  if (method === 'POST' && pathname === '/api/profiles') {
    const input = await readJson(request);
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 40) return failure('Введите имя от 1 до 40 символов.', 422);
    const profile = { id: crypto.randomUUID(), name };
    const raw = randomHex(16);
    const insertProfile = db.prepare('INSERT INTO profiles VALUES (?, ?, ?)').bind(profile.id, name, await hash(raw));
    return issueSession(db, url, profile, { key: raw.match(/.{4}/g).join('-'), previous: sessionHash, insertProfile });
  }
  if (method === 'POST' && pathname === '/api/login') {
    const input = await readJson(request);
    const key = typeof input?.key === 'string' ? input.key.toLowerCase().replace(/[\s-]/g, '') : '';
    if (!/^[\da-f]{32}$/.test(key)) return failure('Проверьте код входа и повторите попытку.', 401);
    const profile = await db.prepare('SELECT id, name FROM profiles WHERE key_hash = ?').bind(await hash(key)).first();
    if (!profile) return failure('Проверьте код входа и повторите попытку.', 401);
    return issueSession(db, url, profile, { previous: sessionHash });
  }
  if (method === 'POST' && pathname === '/api/logout') {
    if (sessionHash) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(sessionHash).run();
    return json({}, 200, { 'Set-Cookie': sessionCookie(url, '', 0) });
  }

  const profile = await getProfile(db, sessionHash);
  if (method === 'GET' && pathname === '/api/profile') return json({ profile });
  if (!profile) return failure('Войдите в профиль.', 401);
  if (method === 'GET' && pathname === '/api/entries') {
    const { results } = await db.prepare(`SELECT id, title, category, minutes, date, note FROM entries
      WHERE profile_id = ? ORDER BY date DESC, created_at DESC, id DESC`).bind(profile.id).all();
    return json({ entries: results });
  }
  if (method === 'POST' && pathname === '/api/entries') {
    const { errors, entry } = validateEntry(await readJson(request));
    if (Object.keys(errors).length) return json({ message: 'Проверьте поля записи.', errors }, 422);
    const id = crypto.randomUUID();
    await db.prepare(`INSERT INTO entries (id, profile_id, title, category, minutes, date, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, profile.id, entry.title, entry.category, entry.minutes, entry.date, entry.note, Date.now()).run();
    return json({ entry: { ...entry, id } }, 201);
  }
  const match = pathname.match(/^\/api\/entries\/([\da-f-]{36})$/);
  if (method === 'DELETE' && match) {
    const result = await db.prepare('DELETE FROM entries WHERE id = ? AND profile_id = ?')
      .bind(match[1], profile.id).run();
    return result.meta.changes ? json({}) : failure('Запись не найдена.', 404);
  }
  return failure('Страница не найдена.', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      const response = await env.ASSETS.fetch(request);
      const headers = new Headers(response.headers);
      for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value);
      return new Response(response.body, { status: response.status, headers });
    }
    try {
      return await route(request, url, env.DB);
    } catch (error) {
      if (error instanceof Response) return failure(await error.text(), error.status);
      console.error('API error:', error.name);
      return failure('Сервис временно недоступен. Попробуйте ещё раз.', 500);
    }
  },
};
