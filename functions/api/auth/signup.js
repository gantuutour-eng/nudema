import { createSession, hashPassword, normalizeEmail, normalizePhone, publicUser } from '../../_auth.js';
import { dbFrom, ensureSchema, error, json } from '../../_lib.js';

export async function onRequestPost(context) {
  let body;
  try { body = await context.request.json(); } catch { return error('Мэдээллээ дахин шалгана уу.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return error('Мэдээллээ дахин шалгана уу.');
  let stage = 'schema';
  try {
    const email = normalizeEmail(body.email);
    const phone = normalizePhone(body.phone);
    const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    const password = String(body.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return error('Зөв и-мэйл хаяг оруулна уу.');
    if (name.length < 2) return error('Нэрээ оруулна уу.');
    if (!/^\d{8,15}$/.test(phone)) return error('Зөв утасны дугаар оруулна уу.');
    if (password.length < 8 || password.length > 128) return error('Нууц үг 8–128 тэмдэгт байх ёстой.');
    if (body.terms !== true) return error('Үйлчилгээний нөхцөлийг зөвшөөрнө үү.');

    const db = dbFrom(context);
    await ensureSchema(db);
    const duplicate = await db.prepare('SELECT email, phone FROM users WHERE email = ? OR phone = ?').bind(email, phone).first();
    if (duplicate) return error(duplicate.email === email ? 'Энэ и-мэйл бүртгэлтэй байна.' : 'Энэ утасны дугаар бүртгэлтэй байна.', 409);

    const id = crypto.randomUUID();
    stage = 'credential';
    const passwordData = await hashPassword(password);
    stage = 'account-session';
    const createdAt = new Date().toISOString();
    const insertUser = db.prepare(
      `INSERT INTO users (id, email, phone, name, password_hash, password_salt, marketing, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, email, phone, name, passwordData.hash, passwordData.salt, body.marketing === true ? 1 : 0, createdAt, createdAt);
    const cookie = await createSession(db, context.request, id, true, [insertUser]);
    const user = { id, email, phone, name, marketing: body.marketing === true ? 1 : 0, created_at: createdAt };
    return json({ ok: true, user: publicUser(user) }, 201, { 'Set-Cookie': cookie });
  } catch (cause) {
    if (cause && cause.message && cause.message.includes('UNIQUE')) return error('И-мэйл эсвэл утасны дугаар бүртгэлтэй байна.', 409);
    // Log only a stage and stable error type; never log input, cookies or hashes.
    console.error('customer-signup', stage, cause instanceof Error ? cause.name : 'unknown');
    return error('Бүртгэл үүсгэж чадсангүй. Түр хүлээгээд дахин оролдоно уу.', 500);
  }
}

