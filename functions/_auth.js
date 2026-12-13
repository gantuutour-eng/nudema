const encoder = new TextEncoder();
const SESSION_COOKIE = 'nudema_session';
const SESSION_DAYS = 30;
// Existing unprefixed records are PBKDF2-SHA256/120k; do not reinterpret them.
const LEGACY_KDF = { hash: 'SHA-256', iterations: 120000 };
const PASSWORD_KDF = { hash: 'SHA-512', iterations: 210000 };
// Some hosted Web Crypto configurations cap an operation at 100k iterations.
const COMPAT_KDF = { hash: 'SHA-512', iterations: 100000 };
const PASSWORD_TAG = 'pbkdf2-sha512';

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value) {
  const text = String(value || '');
  if (!/^[0-9a-f]+$/i.test(text) || text.length % 2) return new Uint8Array();
  return new Uint8Array(text.match(/.{2}/g).map((pair) => parseInt(pair, 16)));
}

export function randomHex(size = 32) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export async function sha256(value) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase().slice(0, 160);
}

export function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '').replace(/^976(?=\d{8}$)/, '').slice(0, 20);
}

async function derivePassword(password, saltHex, kdf) {
  const material = await crypto.subtle.importKey(
    'raw', encoder.encode(String(password)), 'PBKDF2', false, ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    hash: kdf.hash,
    salt: fromHex(saltHex),
    iterations: kdf.iterations,
  }, material, 256);
  return toHex(new Uint8Array(bits));
}

function iterationLimited(error) {
  return (error?.name === 'NotSupportedError' || error?.name === 'OperationError' || error?.name === 'RangeError') &&
    /iteration|100,?000/i.test(String(error?.message || ''));
}

export async function hashPassword(password, saltHex = randomHex(16)) {
  if (!/^[0-9a-f]{32}$/i.test(saltHex)) throw new TypeError('Invalid password salt.');
  let kdf = PASSWORD_KDF;
  let hash;
  try {
    hash = await derivePassword(password, saltHex, kdf);
  } catch (error) {
    if (!iterationLimited(error)) throw error;
    kdf = COMPAT_KDF;
    hash = await derivePassword(password, saltHex, kdf);
  }
  return { salt: saltHex, hash: `${PASSWORD_TAG}$${kdf.iterations}$${hash}` };
}

export async function verifyPassword(password, salt, expectedHash) {
  if (!/^[0-9a-f]{32}$/i.test(String(salt || '')) || typeof expectedHash !== 'string') return false;
  let kdf = LEGACY_KDF;
  let expected = expectedHash;
  if (expectedHash.startsWith(PASSWORD_TAG + '$')) {
    const parsed = /^pbkdf2-sha512\$(210000|100000)\$([0-9a-f]{64})$/i.exec(expectedHash);
    if (!parsed) return false;
    kdf = parsed[1] === String(PASSWORD_KDF.iterations) ? PASSWORD_KDF : COMPAT_KDF;
    expected = parsed[2];
  } else if (!/^[0-9a-f]{64}$/i.test(expectedHash)) return false;
  let actualHash;
  try {
    actualHash = await derivePassword(password, salt, kdf);
  } catch (error) {
    // Some deployments have Node native crypto enabled even when subtle caps PBKDF2.
    // This fallback only verifies the existing parameters; there is no downgrade on login.
    if (!iterationLimited(error)) throw error;
    const nodeCrypto = typeof process === 'object' ? process.getBuiltinModule?.('node:crypto') : null;
    if (!nodeCrypto?.pbkdf2) throw error;
    actualHash = await new Promise((resolve, reject) => {
      nodeCrypto.pbkdf2(String(password), fromHex(salt), kdf.iterations, 32,
        kdf.hash.toLowerCase().replace('-', ''),
        (error, derived) => error ? reject(error) : resolve(toHex(derived)));
    });
  }
  const left = fromHex(actualHash);
  const right = fromHex(expected);
  if (left.length !== right.length || !left.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) mismatch |= left[i] ^ right[i];
  return mismatch === 0;
}

function cookieValue(request) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) return rest.join('=');
  }
  return '';
}

function sessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function createSession(db, request, userId, remember = true, before = []) {
  const token = randomHex(32);
  const tokenHash = await sha256(token);
  const days = remember ? SESSION_DAYS : 1;
  const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
  await db.batch([
    ...before,
    db.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').bind(new Date().toISOString()),
    db.prepare('INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(tokenHash, userId, expiresAt),
  ]);
  return sessionCookie(request, token, days * 86400);
}

export async function deleteSession(db, request) {
  const token = cookieValue(request);
  if (token) await db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return sessionCookie(request, '', 0);
}

export async function sessionUser(db, request) {
  const token = cookieValue(request);
  if (!token) return null;
  const row = await db.prepare(
    `SELECT u.id, u.email, u.phone, u.name, u.marketing, u.created_at
     FROM user_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(await sha256(token), new Date().toISOString()).first();
  return row || null;
}

export function publicUser(row) {
  const phone = String(row && row.phone || '');
  return row ? {
    id: row.id,
    email: row.email,
    phone: phone.startsWith('google_') ? '' : phone,
    name: row.name,
    marketing: Number(row.marketing) === 1,
    createdAt: row.created_at,
  } : null;
}

