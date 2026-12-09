/**
 * Servicios de autenticación del Admin (sin dependencias externas, solo `crypto`):
 *  - claves con scrypt (hash con sal) y política de clave segura
 *  - TOTP (RFC 6238, compatible con Google/Microsoft Authenticator)
 *  - cifrado AES-256-GCM del secreto TOTP en la base de datos
 *  - tokens firmados (HMAC-SHA256) para la sesión y para los pasos intermedios del login
 */
const crypto = require('crypto');
const config = require('../config/env');

// ---------- Claves (scrypt) ----------
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const dk = crypto.scryptSync(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${dk.toString('base64')}`;
}

function verifyPassword(password, stored) {
  try {
    const [alg, N, r, p, saltB64, hashB64] = String(stored || '').split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const dk = crypto.scryptSync(String(password), Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
    return dk.length === expected.length && crypto.timingSafeEqual(dk, expected);
  } catch (_) {
    return false;
  }
}

// Hash falso para igualar el tiempo de respuesta cuando el correo no existe (no revelar qué cuentas existen)
const DUMMY_HASH = hashPassword(crypto.randomBytes(8).toString('hex'));
function dummyVerify(password) { verifyPassword(password, DUMMY_HASH); }

const COMMON_PASSWORDS = ['password', 'contrasena', 'qwerty', '123456', 'marketingvip', 'mvevip', 'ruleta', 'admin', 'letmein', 'welcome', 'vip2026'];

/** Política: mínimo 12 caracteres, mayúscula, minúscula, número y símbolo; sin correo ni palabras obvias. */
function passwordIssues(password, email = '') {
  const pw = String(password || '');
  const issues = [];
  if (pw.length < 12) issues.push('Debe tener al menos 12 caracteres.');
  if (pw.length > 128) issues.push('Es demasiado larga (máximo 128).');
  if (!/[a-z]/.test(pw)) issues.push('Debe incluir una letra minúscula.');
  if (!/[A-Z]/.test(pw)) issues.push('Debe incluir una letra mayúscula.');
  if (!/[0-9]/.test(pw)) issues.push('Debe incluir un número.');
  if (!/[^A-Za-z0-9]/.test(pw)) issues.push('Debe incluir un símbolo (por ejemplo ! ? # $ %).');
  const low = pw.toLowerCase();
  const local = String(email || '').split('@')[0].toLowerCase();
  if (local.length >= 3 && low.includes(local)) issues.push('No debe contener tu correo.');
  if (COMMON_PASSWORDS.some((w) => low.includes(w))) issues.push('Evita palabras obvias (password, ruleta, mvevip…).');
  if (/(.)\1{3,}/.test(pw)) issues.push('Evita repetir el mismo carácter varias veces seguidas.');
  return issues;
}

function randomPassword(len = 16) {
  const lower = 'abcdefghijkmnpqrstuvwxyz', upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits = '23456789', symbols = '!?#$%&*+-=';
  const all = lower + upper + digits + symbols;
  const pick = (set) => set[crypto.randomInt(set.length)];
  const chars = [pick(lower), pick(upper), pick(digits), pick(symbols)];
  while (chars.length < len) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join('');
}

// ---------- TOTP ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  let bits = 0, value = 0; const out = [];
  for (const ch of String(str).replace(/=+$/, '').toUpperCase()) {
    const idx = B32.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

function generateTotpSecret() { return base32Encode(crypto.randomBytes(20)); }

function hotp(secretB32, counter) {
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const h = crypto.createHmac('sha1', base32Decode(secretB32)).update(buf).digest();
  const off = h[h.length - 1] & 0xf;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(code % 1000000).padStart(6, '0');
}

/** Verifica un código de 6 dígitos (ventana ±1 paso de 30 s). Devuelve el paso válido o null. */
function verifyTotp(secretB32, code, lastStep = 0, now = Date.now()) {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const step = Math.floor(now / 30000);
  for (let w = -1; w <= 1; w++) {
    const s = step + w;
    if (s <= lastStep) continue; // un código no se puede reutilizar
    const expected = hotp(secretB32, s);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) return s;
  }
  return null;
}

function otpauthUri(secretB32, email) {
  const issuer = 'Marketing VIP Ruleta';
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// ---------- Cifrado del secreto TOTP ----------
function encKey() {
  const raw = config.SECURITY.mfaEncKey;
  if (!raw) throw new Error('MFA_ENC_KEY no configurada');
  return crypto.createHash('sha256').update(raw).digest();
}

function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${enc.toString('base64')}`;
}

function decryptSecret(blob) {
  const [iv, tag, enc] = String(blob).split('.');
  const d = crypto.createDecipheriv('aes-256-gcm', encKey(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
}

// ---------- Códigos de recuperación ----------
function generateRecoveryCodes(n = 8) {
  const codes = [];
  for (let i = 0; i < n; i++) {
    const raw = crypto.randomBytes(5).toString('hex'); // 10 hex
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return codes;
}
const hashRecovery = (code) => crypto.createHash('sha256').update(String(code).trim().toLowerCase().replace(/[^a-f0-9]/g, '')).digest('hex');

// ---------- Tokens firmados ----------
function sessionSecret() {
  const s = config.SECURITY.sessionSecret;
  if (!s) throw new Error('ADMIN_SESSION_SECRET no configurada');
  return s;
}
const b64u = (buf) => Buffer.from(buf).toString('base64url');

function signToken(payload, ttlSeconds) {
  const body = b64u(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  const sig = crypto.createHmac('sha256', sessionSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token, expectedType) {
  try {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) return null;
    const expected = crypto.createHmac('sha256', sessionSecret()).update(body).digest('base64url');
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    if (expectedType && payload.typ !== expectedType) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

module.exports = {
  hashPassword, verifyPassword, dummyVerify, passwordIssues, randomPassword,
  generateTotpSecret, verifyTotp, otpauthUri, hotp,
  encryptSecret, decryptSecret,
  generateRecoveryCodes, hashRecovery,
  signToken, verifyToken
};
