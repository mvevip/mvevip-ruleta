const crypto = require('crypto');
const { pool } = require('../config/db');
const config = require('../config/env');
const svc = require('../services/authService');
const store = require('../services/adminUsersStore');

const SESSION_TTL = 8 * 3600;        // la sesión dura 8 horas
const CHALLENGE_TTL = 10 * 60;       // pasos intermedios del login: 10 minutos
const MAX_ATTEMPTS = 5;              // intentos fallidos antes de bloquear
const LOCK_MINUTES = 15;

const GENERIC_FAIL = 'Correo o clave incorrectos, o cuenta bloqueada temporalmente.';
const secretsReady = () => Boolean(config.SECURITY.sessionSecret && config.SECURITY.mfaEncKey);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 190;

function fail(res, status, message, extra = {}) { return res.status(status).json({ success: false, message, ...extra }); }
function notReady(res) { return fail(res, 503, 'El inicio de sesión aún no está configurado en el servidor.'); }

function sessionFor(user) {
  const token = svc.signToken({ typ: 'session', uid: user.id, v: user.token_version }, SESSION_TTL);
  return { token, expiresAt: Date.now() + SESSION_TTL * 1000, user: store.publicUser(user) };
}
const challengeFor = (user, step) => svc.signToken({ typ: 'challenge', uid: user.id, v: user.token_version, step }, CHALLENGE_TTL);

/** Resuelve el usuario de un token de paso intermedio (válido, activo y de la misma versión de sesión). */
async function userFromChallenge(token, step) {
  const payload = svc.verifyToken(token, 'challenge');
  if (!payload || payload.step !== step) return null;
  const user = await store.findById(payload.uid);
  if (!user || !user.active || user.token_version !== payload.v) return null;
  return user;
}

const isLocked = (u) => u.locked_until && new Date(u.locked_until).getTime() > Date.now();

async function registerFailure(user) {
  const attempts = (user.failed_attempts || 0) + 1;
  if (attempts >= MAX_ATTEMPTS) {
    await pool.query('UPDATE admin_users SET failed_attempts = 0, locked_until = DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE id = ?', [LOCK_MINUTES, user.id]);
    return true;
  }
  await pool.query('UPDATE admin_users SET failed_attempts = ? WHERE id = ?', [attempts, user.id]);
  return false;
}

// GET /admin/auth/status (público): ¿hay que crear el primer superadmin?
async function status(req, res) {
  try {
    const ready = secretsReady();
    const needsBootstrap = ready && Boolean(config.SECURITY.adminPin) && !(await store.hasSuperadmin());
    res.json({ success: true, ready, needsBootstrap });
  } catch (e) {
    console.error('[Auth] status:', e.message);
    res.json({ success: true, ready: false, needsBootstrap: false });
  }
}

// POST /admin/auth/bootstrap { pin, email, name, password }: crea el primer superadmin (solo si no existe ninguno)
async function bootstrap(req, res) {
  try {
    if (!secretsReady()) return notReady(res);
    if (await store.hasSuperadmin()) return fail(res, 403, 'Ya existe un superadmin.');
    const { pin, email, name, password } = req.body || {};
    const expected = config.SECURITY.adminPin;
    const given = String(pin || '').trim().toUpperCase();
    const a = Buffer.from(given), b = Buffer.from(expected || '');
    if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      await store.audit(req, null, 'bootstrap_fail', 'PIN de arranque incorrecto');
      return fail(res, 401, 'La clave de arranque no es correcta.');
    }
    const mail = store.normEmail(email);
    if (!emailOk(mail)) return fail(res, 400, 'Escribe un correo válido.');
    const cleanName = String(name || '').trim().slice(0, 120);
    if (!cleanName) return fail(res, 400, 'Escribe el nombre del superadmin.');
    const issues = svc.passwordIssues(password, mail);
    if (issues.length) return fail(res, 400, 'La clave no es suficientemente segura.', { issues });
    const [r] = await pool.query(
      "INSERT INTO admin_users (email, name, role, password_hash, must_change_password) VALUES (?, ?, 'superadmin', ?, 0)",
      [mail, cleanName, svc.hashPassword(password)]
    );
    const user = await store.findById(r.insertId);
    await store.audit(req, user, 'bootstrap', 'Superadmin creado');
    res.json({ success: true, step: 'setup', challenge: challengeFor(user, 'setup'), mustChangePassword: false, email: user.email, name: user.name });
  } catch (e) {
    console.error('[Auth] bootstrap:', e.message);
    fail(res, 500, 'No se pudo crear el superadmin.');
  }
}

// POST /admin/auth/login { email, password } -> paso 'mfa' o 'setup'
async function login(req, res) {
  try {
    if (!secretsReady()) return notReady(res);
    const mail = store.normEmail(req.body && req.body.email);
    const password = String((req.body && req.body.password) || '');
    const user = mail ? await store.findByEmail(mail) : null;
    if (!user || !user.active) {
      svc.dummyVerify(password);
      await store.audit(req, { email: mail }, 'login_fail', 'Usuario inexistente o inactivo');
      return fail(res, 401, GENERIC_FAIL);
    }
    if (isLocked(user)) {
      svc.dummyVerify(password);
      await store.audit(req, user, 'login_blocked', 'Cuenta bloqueada temporalmente');
      return fail(res, 401, GENERIC_FAIL);
    }
    if (!svc.verifyPassword(password, user.password_hash)) {
      const locked = await registerFailure(user);
      await store.audit(req, user, locked ? 'locked' : 'login_fail', 'Clave incorrecta');
      return fail(res, 401, GENERIC_FAIL);
    }
    const step = user.mfa_enabled ? 'mfa' : 'setup';
    res.json({ success: true, step, challenge: challengeFor(user, step), mustChangePassword: Boolean(user.must_change_password), email: user.email, name: user.name });
  } catch (e) {
    console.error('[Auth] login:', e.message);
    fail(res, 500, 'No se pudo iniciar sesión.');
  }
}

// POST /admin/auth/mfa { challenge, code | recoveryCode } -> sesión
async function mfa(req, res) {
  try {
    if (!secretsReady()) return notReady(res);
    const { challenge, code, recoveryCode } = req.body || {};
    const user = await userFromChallenge(challenge, 'mfa');
    if (!user) return fail(res, 401, 'El paso de verificación venció. Vuelve a ingresar tu correo y clave.', { restart: true });
    if (isLocked(user)) return fail(res, 401, GENERIC_FAIL, { restart: true });

    let okLogin = false;
    if (recoveryCode) {
      let list = [];
      try { list = JSON.parse(user.recovery_codes || '[]'); } catch (_) {}
      const h = svc.hashRecovery(recoveryCode);
      const idx = list.indexOf(h);
      if (idx >= 0) {
        list.splice(idx, 1);
        await pool.query('UPDATE admin_users SET recovery_codes = ? WHERE id = ?', [JSON.stringify(list), user.id]);
        await store.audit(req, user, 'recovery_used', `Quedan ${list.length} códigos`);
        okLogin = true;
      }
    } else {
      const step = svc.verifyTotp(svc.decryptSecret(user.mfa_secret_enc), code, Number(user.mfa_last_step || 0));
      if (step) {
        await pool.query('UPDATE admin_users SET mfa_last_step = ? WHERE id = ?', [step, user.id]);
        okLogin = true;
      }
    }
    if (!okLogin) {
      const locked = await registerFailure(user);
      await store.audit(req, user, locked ? 'locked' : 'mfa_fail', 'Código incorrecto');
      return fail(res, 401, locked ? GENERIC_FAIL : 'El código no es correcto. Revisa tu aplicación e inténtalo de nuevo.', locked ? { restart: true } : {});
    }
    await pool.query('UPDATE admin_users SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?', [user.id]);
    await store.audit(req, user, 'login', 'Ingreso correcto');
    res.json({ success: true, ...sessionFor(await store.findById(user.id)) });
  } catch (e) {
    console.error('[Auth] mfa:', e.message);
    fail(res, 500, 'No se pudo verificar el código.');
  }
}

// POST /admin/auth/setup/start { challenge } -> secreto y URI para la app autenticadora
async function setupStart(req, res) {
  try {
    if (!secretsReady()) return notReady(res);
    const user = await userFromChallenge(req.body && req.body.challenge, 'setup');
    if (!user) return fail(res, 401, 'El paso venció. Vuelve a ingresar tu correo y clave.', { restart: true });
    const secret = svc.generateTotpSecret();
    await pool.query('UPDATE admin_users SET mfa_pending_enc = ? WHERE id = ?', [svc.encryptSecret(secret), user.id]);
    res.json({ success: true, secret, otpauth: svc.otpauthUri(secret, user.email) });
  } catch (e) {
    console.error('[Auth] setupStart:', e.message);
    fail(res, 500, 'No se pudo preparar la verificación en dos pasos.');
  }
}

// POST /admin/auth/setup/confirm { challenge, code, newPassword? } -> activa MFA, entrega códigos de recuperación y sesión
async function setupConfirm(req, res) {
  try {
    if (!secretsReady()) return notReady(res);
    const { challenge, code, newPassword } = req.body || {};
    const user = await userFromChallenge(challenge, 'setup');
    if (!user) return fail(res, 401, 'El paso venció. Vuelve a ingresar tu correo y clave.', { restart: true });
    if (!user.mfa_pending_enc) return fail(res, 400, 'Primero genera el código QR.');
    if (isLocked(user)) return fail(res, 401, GENERIC_FAIL, { restart: true });

    let newHash = null;
    if (user.must_change_password) {
      const issues = svc.passwordIssues(newPassword, user.email);
      if (issues.length) return fail(res, 400, 'La nueva clave no es suficientemente segura.', { issues });
      if (svc.verifyPassword(newPassword, user.password_hash)) return fail(res, 400, 'La nueva clave debe ser distinta de la temporal.');
      newHash = svc.hashPassword(newPassword);
    }
    const secret = svc.decryptSecret(user.mfa_pending_enc);
    const step = svc.verifyTotp(secret, code, 0);
    if (!step) {
      const locked = await registerFailure(user);
      await store.audit(req, user, locked ? 'locked' : 'mfa_setup_fail', 'Código de activación incorrecto');
      return fail(res, 401, locked ? GENERIC_FAIL : 'El código no es correcto. Escanea el QR y escribe el código actual de 6 dígitos.', locked ? { restart: true } : {});
    }
    const codes = svc.generateRecoveryCodes(8);
    await pool.query(
      `UPDATE admin_users SET mfa_enabled = 1, mfa_secret_enc = mfa_pending_enc, mfa_pending_enc = NULL, mfa_last_step = ?,
         recovery_codes = ?, failed_attempts = 0, locked_until = NULL, last_login_at = NOW(), token_version = token_version + 1
         ${newHash ? ', password_hash = ?, must_change_password = 0' : ''} WHERE id = ?`,
      newHash ? [step, JSON.stringify(codes.map(svc.hashRecovery)), newHash, user.id] : [step, JSON.stringify(codes.map(svc.hashRecovery)), user.id]
    );
    const fresh = await store.findById(user.id);
    await store.audit(req, fresh, 'mfa_enabled', newHash ? 'MFA activado y clave cambiada' : 'MFA activado');
    res.json({ success: true, recoveryCodes: codes, ...sessionFor(fresh) });
  } catch (e) {
    console.error('[Auth] setupConfirm:', e.message);
    fail(res, 500, 'No se pudo activar la verificación en dos pasos.');
  }
}

// GET /admin/auth/me
async function me(req, res) {
  if (req.admin.legacy) return res.json({ success: true, user: { id: 0, email: req.admin.email, name: req.admin.name, role: 'superadmin', permissions: req.admin.permissions, legacy: true, mfaEnabled: false } });
  const user = await store.findById(req.admin.id);
  res.json({ success: true, user: store.publicUser(user) });
}

// POST /admin/auth/password { currentPassword, newPassword } -> cambia la clave y renueva la sesión
async function changePassword(req, res) {
  try {
    if (req.admin.legacy) return fail(res, 400, 'Inicia sesión con tu correo para cambiar la clave.');
    const user = await store.findById(req.admin.id);
    const { currentPassword, newPassword } = req.body || {};
    if (!svc.verifyPassword(String(currentPassword || ''), user.password_hash)) {
      await store.audit(req, user, 'password_fail', 'Clave actual incorrecta');
      return fail(res, 401, 'La clave actual no es correcta.', { keepSession: true });
    }
    const issues = svc.passwordIssues(newPassword, user.email);
    if (issues.length) return fail(res, 400, 'La nueva clave no es suficientemente segura.', { issues });
    if (svc.verifyPassword(newPassword, user.password_hash)) return fail(res, 400, 'La nueva clave debe ser distinta de la actual.');
    await pool.query('UPDATE admin_users SET password_hash = ?, must_change_password = 0, token_version = token_version + 1 WHERE id = ?', [svc.hashPassword(newPassword), user.id]);
    const fresh = await store.findById(user.id);
    await store.audit(req, fresh, 'password_changed', 'El usuario cambió su clave');
    res.json({ success: true, ...sessionFor(fresh) });
  } catch (e) {
    console.error('[Auth] changePassword:', e.message);
    fail(res, 500, 'No se pudo cambiar la clave.');
  }
}

// POST /admin/auth/recovery/regenerate { password, code } -> nuevos códigos de recuperación
async function regenerateRecovery(req, res) {
  try {
    if (req.admin.legacy) return fail(res, 400, 'Inicia sesión con tu correo.');
    const user = await store.findById(req.admin.id);
    const { password, code } = req.body || {};
    if (!svc.verifyPassword(String(password || ''), user.password_hash)) return fail(res, 401, 'La clave no es correcta.', { keepSession: true });
    const step = svc.verifyTotp(svc.decryptSecret(user.mfa_secret_enc), code, Number(user.mfa_last_step || 0));
    if (!step) return fail(res, 401, 'El código no es correcto.', { keepSession: true });
    const codes = svc.generateRecoveryCodes(8);
    await pool.query('UPDATE admin_users SET recovery_codes = ?, mfa_last_step = ? WHERE id = ?', [JSON.stringify(codes.map(svc.hashRecovery)), step, user.id]);
    await store.audit(req, user, 'recovery_regenerated', '8 códigos nuevos');
    res.json({ success: true, recoveryCodes: codes });
  } catch (e) {
    console.error('[Auth] regenerateRecovery:', e.message);
    fail(res, 500, 'No se pudieron generar los códigos.');
  }
}

// POST /admin/auth/logout
async function logout(req, res) {
  await store.audit(req, req.admin, 'logout', '');
  res.json({ success: true });
}

module.exports = { status, bootstrap, login, mfa, setupStart, setupConfirm, me, changePassword, regenerateRecovery, logout };
