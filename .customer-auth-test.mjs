import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { hashPassword, verifyPassword, sessionUser } from './functions/_auth.js';
import { ensureSchema } from './functions/_lib.js';
import { onRequestPost as signup } from './functions/api/auth/signup.js';
import { onRequestPost as login } from './functions/api/auth/login.js';
import { onRequestPost as logout } from './functions/api/auth/logout.js';

const password = 'Synthethic Test only._NUDEMA4';
const email = 'order-test@example.com';
const req = (p, body, cookie = '') => new Request('https://test.invalid/api/auth/' + p, {
  method: 'POST', body: JSON.stringify(body), headers: { Cookie: cookie },
});
const data = { email, password, phone: '00001350', name: 'Test customer', terms: true };
function adapter({ breakSession = false } = {}) {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON');
  const db = {
    prepare(query) {
      const make = (args = []) => ({ bind: (...values) => make(values),
        first: () => sql.prepare(query).get(...args) ?? null,
        run: () => {
          if (breakSession && /INSERT INTO user_sessions/.test(query)) throw new Error('test session write failure');
          return sql.prepare(query).run(...args);
        },
      });
      return make();
    },
    async batch(stmts) {
      sql.exec('BEGIN');
      try {
        const out = stmts.map(s => s.run()); sql.exec('COMMIT'); return out;
      } catch (e) { sql.exec('ROLLBACK'); throw e; }
    },
  };
  return { db, sql };
}
test('signup creates account and session together; logout and password login work', async () => {
  const { db } = adapter();
  const env = { DB: db };
  const res = await signup({ request: req('signup', data), env });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).user.email, email);
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly; SameSite=Lax; Max-Age=2592000; Secure/);
  assert.equal((await sessionUser(db, req('account', {}, cookie))).email, email);
  assert.equal((await signup({ request: req('signup', data), env })).status, 409);
  assert.equal((await logout({ request: req('logout', {}, cookie), env })).status, 200);
  assert.equal(await sessionUser(db, req('account', {}, cookie)), null);
  assert.equal((await login({ request: req('login', { identifier: email, password: 'wrong' }), env })).status, 401);
  const again = await login({ request: req('login', { identifier: email, password, remember: false }), env });
  assert.equal(again.status, 200);
  assert.match(again.headers.get('set-cookie'), /Max-Age=86400/);
});
test('failed session creation rolls back the account', async () => {
  const { db, sql } = adapter({ breakSession: true });
  assert.equal((await signup({ request: req('signup', data), env: { DB: db } })).status, 500);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM user_sessions').get().n, 0);
});
test('legacy 120,000-round hashes remain valid', async () => {
  const { db } = adapter(); await ensureSchema(db); const salt = '11'.repeat(16);
  const old = pbkdf2Sync(password, Buffer.from(salt, 'hex'), 120000, 32, 'sha256').toString('hex');
  await db.prepare(`INSERT INTO users (id,email,phone,name,password_hash,password_salt)
    VALUES (?,?,?,?,?,?)`).bind('test-user', email, '00001350', 'Legacy', old, salt).run();
  assert.equal((await login({ request: req('login', { identifier: email, password }), env: { DB: db } })).status, 200);
});
test('known iteration cap uses a versioned compatible hash and can verify both new and old formats', async () => {
  const source = crypto.subtle.deriveBits;
  crypto.subtle.deriveBits = function(options, ...arg) {
    if (options.iterations > 100000) throw new DOMException('PBKDF2 iteration counts above 100000 are not supported.', 'NotSupportedError');
    return source.call(this, options, ...arg);
  };
  try {
    const newHash = await hashPassword(password);
    assert.match(newHash.hash, /^pbkdf2-sha512\$100000\$/);
    assert.equal(await verifyPassword(password, newHash.salt, newHash.hash), true);
    assert.equal(await verifyPassword('wrong', newHash.salt, newHash.hash), false);
    const old = pbkdf2Sync(password, Buffer.from(newHash.salt, 'hex'), 120000, 32, 'sha256').toString('hex');
    assert.equal(await verifyPassword(password, newHash.salt, old), true);
  } finally { crypto.subtle.deriveBits = source; }
});
test('unrelated crypto errors do not silently downgrade', async () => {
  const source = crypto.subtle.deriveBits;
  crypto.subtle.deriveBits = () => { throw new DOMException('Hardware unavailable', 'OperationError'); };
  try { await assert.rejects(hashPassword(password), /Hardware unavailable/); }
  finally { crypto.subtle.deriveBits = source; }
});
test('malformed or missing consent cannot create an account', async () => {
  const { db } = adapter();
  for (const body of [null, [], { ...data, terms: false }]) {
    assert.equal((await signup({ request: req('signup', body), env: { DB: db } })).status, 400);
  }
});
