const { pool } = require('../config/db');
const svc = require('../services/authService');
const store = require('../services/adminUsersStore');
const { MODULES, sanitizePermissions } = require('../config/permissions');

const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 190;
const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });

async function list(req, res) {
  try {
    await store.ensureTables();
    const [rows] = await pool.query('SELECT * FROM admin_users ORDER BY role = \'superadmin\' DESC, name ASC');
    res.json({ success: true, data: rows.map(store.publicUser), modules: MODULES });
  } catch (e) {
    console.error('[Users] list:', e.message);
    fail(res, 500, 'No se pudieron consultar los usuarios.');
  }
}

// POST { email, name, permissions, tempPassword? } -> usuario nuevo con clave temporal (se muestra una sola vez)
async function create(req, res) {
  try {
    const { email, name, permissions } = req.body || {};
    const mail = store.normEmail(email);
    if (!emailOk(mail)) return fail(res, 400, 'Escribe un correo válido.');
    const cleanName = String(name || '').trim().slice(0, 120);
    if (!cleanName) return fail(res, 400, 'Escribe el nombre.');
    if (await store.findByEmail(mail)) return fail(res, 409, 'Ya existe un usuario con ese correo.');
    let temp = String((req.body && req.body.tempPassword) || '');
    if (temp) {
      const issues = svc.passwordIssues(temp, mail);
      if (issues.length) return fail(res, 400, 'La clave temporal no es suficientemente segura.', { issues });
    } else {
      temp = svc.randomPassword(16);
    }
    const [r] = await pool.query(
      "INSERT INTO admin_users (email, name, role, password_hash, must_change_password, permissions, created_by) VALUES (?, ?, 'user', ?, 1, ?, ?)",
      [mail, cleanName, svc.hashPassword(temp), JSON.stringify(sanitizePermissions(permissions)), req.admin.id || null]
    );
    const user = await store.findById(r.insertId);
    await store.audit(req, req.admin, 'user_created', `${mail}`);
    res.json({ success: true, user: store.publicUser(user), tempPassword: temp });
  } catch (e) {
    console.error('[Users] create:', e.message);
    fail(res, 500, 'No se pudo crear el usuario.');
  }
}

async function getTarget(req, res) {
  const user = await store.findById(Number(req.params.id));
  if (!user) { fail(res, 404, 'Usuario no encontrado.'); return null; }
  return user;
}

// PUT /:id { name?, permissions?, active? }
async function update(req, res) {
  try {
    const user = await getTarget(req, res); if (!user) return;
    const { name, permissions, active } = req.body || {};
    const sets = [], vals = [];
    if (name !== undefined) { const n = String(name).trim().slice(0, 120); if (!n) return fail(res, 400, 'El nombre no puede quedar vacío.'); sets.push('name = ?'); vals.push(n); }
    if (permissions !== undefined && user.role !== 'superadmin') { sets.push('permissions = ?'); vals.push(JSON.stringify(sanitizePermissions(permissions))); }
    if (active !== undefined) {
      if (user.id === req.admin.id || user.role === 'superadmin') return fail(res, 400, 'No puedes desactivar esta cuenta.');
      sets.push('active = ?'); vals.push(active ? 1 : 0);
      if (!active) sets.push('token_version = token_version + 1');
    }
    if (!sets.length) return fail(res, 400, 'No hay cambios para guardar.');
    // Cualquier cambio de permisos cierra las sesiones abiertas de ese usuario (se aplican al instante)
    if (permissions !== undefined && !sets.includes('token_version = token_version + 1')) sets.push('token_version = token_version + 1');
    await pool.query(`UPDATE admin_users SET ${sets.join(', ')} WHERE id = ?`, [...vals, user.id]);
    await store.audit(req, req.admin, 'user_updated', `${user.email}${permissions !== undefined ? ' (permisos)' : ''}${active !== undefined ? (active ? ' (activado)' : ' (desactivado)') : ''}`);
    res.json({ success: true, user: store.publicUser(await store.findById(user.id)) });
  } catch (e) {
    console.error('[Users] update:', e.message);
    fail(res, 500, 'No se pudo guardar.');
  }
}

// POST /:id/reset-password -> clave temporal nueva; exige volver a configurar el MFA
async function resetPassword(req, res) {
  try {
    const user = await getTarget(req, res); if (!user) return;
    if (user.role === 'superadmin') return fail(res, 400, 'La clave del superadmin se cambia desde "Mi cuenta".');
    const temp = svc.randomPassword(16);
    await pool.query(
      `UPDATE admin_users SET password_hash = ?, must_change_password = 1, mfa_enabled = 0, mfa_secret_enc = NULL, mfa_pending_enc = NULL,
         recovery_codes = NULL, failed_attempts = 0, locked_until = NULL, token_version = token_version + 1 WHERE id = ?`,
      [svc.hashPassword(temp), user.id]
    );
    await store.audit(req, req.admin, 'user_password_reset', user.email);
    res.json({ success: true, tempPassword: temp });
  } catch (e) {
    console.error('[Users] resetPassword:', e.message);
    fail(res, 500, 'No se pudo restablecer la clave.');
  }
}

// POST /:id/reset-mfa -> el usuario conserva su clave y vuelve a enlazar su aplicación autenticadora
async function resetMfa(req, res) {
  try {
    const user = await getTarget(req, res); if (!user) return;
    if (user.id === req.admin.id) return fail(res, 400, 'No puedes restablecer tu propio MFA.');
    await pool.query(
      `UPDATE admin_users SET mfa_enabled = 0, mfa_secret_enc = NULL, mfa_pending_enc = NULL, recovery_codes = NULL, token_version = token_version + 1 WHERE id = ?`,
      [user.id]
    );
    await store.audit(req, req.admin, 'user_mfa_reset', user.email);
    res.json({ success: true });
  } catch (e) {
    console.error('[Users] resetMfa:', e.message);
    fail(res, 500, 'No se pudo restablecer el MFA.');
  }
}

async function unlock(req, res) {
  try {
    const user = await getTarget(req, res); if (!user) return;
    await pool.query('UPDATE admin_users SET failed_attempts = 0, locked_until = NULL WHERE id = ?', [user.id]);
    await store.audit(req, req.admin, 'user_unlocked', user.email);
    res.json({ success: true });
  } catch (e) {
    fail(res, 500, 'No se pudo desbloquear.');
  }
}

async function remove(req, res) {
  try {
    const user = await getTarget(req, res); if (!user) return;
    if (user.id === req.admin.id || user.role === 'superadmin') return fail(res, 400, 'No puedes eliminar esta cuenta.');
    await pool.query('DELETE FROM admin_users WHERE id = ?', [user.id]);
    await store.audit(req, req.admin, 'user_deleted', user.email);
    res.json({ success: true });
  } catch (e) {
    console.error('[Users] remove:', e.message);
    fail(res, 500, 'No se pudo eliminar.');
  }
}

async function auditLog(req, res) {
  try {
    await store.ensureTables();
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
    const [rows] = await pool.query('SELECT id, user_id, email, action, detail, ip, created_at FROM admin_audit_log ORDER BY id DESC LIMIT ?', [limit]);
    res.json({ success: true, data: rows });
  } catch (e) {
    console.error('[Users] audit:', e.message);
    fail(res, 500, 'No se pudo consultar la actividad.');
  }
}

module.exports = { list, create, update, resetPassword, resetMfa, unlock, remove, auditLog };
