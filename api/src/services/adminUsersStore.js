/**
 * Acceso a datos de usuarios del Admin y registro de auditoría.
 * Las tablas las crea la migración 017 (que ejecuta el usuario); como respaldo, `ensureTables`
 * las crea una vez por contenedor con CREATE TABLE IF NOT EXISTS.
 */
const { pool } = require('../config/db');
const { sanitizePermissions, allEdit } = require('../config/permissions');

let ensured = null;
function ensureTables() {
  if (!ensured) {
    ensured = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS admin_users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        email VARCHAR(190) NOT NULL,
        name VARCHAR(120) NOT NULL,
        role ENUM('superadmin','user') NOT NULL DEFAULT 'user',
        password_hash VARCHAR(255) NOT NULL,
        must_change_password TINYINT(1) NOT NULL DEFAULT 1,
        mfa_enabled TINYINT(1) NOT NULL DEFAULT 0,
        mfa_secret_enc VARCHAR(255) NULL,
        mfa_pending_enc VARCHAR(255) NULL,
        mfa_last_step BIGINT NOT NULL DEFAULT 0,
        recovery_codes TEXT NULL,
        permissions TEXT NULL,
        active TINYINT(1) NOT NULL DEFAULT 1,
        token_version INT NOT NULL DEFAULT 1,
        failed_attempts INT NOT NULL DEFAULT 0,
        locked_until DATETIME NULL,
        last_login_at DATETIME NULL,
        created_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_admin_users_email (email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      await pool.query(`CREATE TABLE IF NOT EXISTS admin_audit_log (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NULL,
        email VARCHAR(190) NULL,
        action VARCHAR(60) NOT NULL,
        detail VARCHAR(500) NULL,
        ip VARCHAR(64) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_admin_audit_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    })().catch((e) => { ensured = null; throw e; });
  }
  return ensured;
}

const normEmail = (e) => String(e || '').trim().toLowerCase();

async function findByEmail(email) {
  await ensureTables();
  const [rows] = await pool.query('SELECT * FROM admin_users WHERE email = ? LIMIT 1', [normEmail(email)]);
  return rows[0] || null;
}

async function findById(id) {
  await ensureTables();
  const [rows] = await pool.query('SELECT * FROM admin_users WHERE id = ? LIMIT 1', [id]);
  return rows[0] || null;
}

async function hasSuperadmin() {
  await ensureTables();
  const [rows] = await pool.query("SELECT COUNT(*) AS n FROM admin_users WHERE role = 'superadmin'");
  return rows[0].n > 0;
}

function effectivePermissions(user) {
  if (!user) return {};
  if (user.role === 'superadmin') return allEdit();
  try { return sanitizePermissions(JSON.parse(user.permissions || '{}')); } catch (_) { return {}; }
}

/** Datos que se pueden enviar al navegador (nunca hashes ni secretos). */
function publicUser(user) {
  let recoveryLeft = 0;
  try { recoveryLeft = JSON.parse(user.recovery_codes || '[]').length; } catch (_) {}
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    permissions: effectivePermissions(user),
    mfaEnabled: Boolean(user.mfa_enabled),
    mustChangePassword: Boolean(user.must_change_password),
    active: Boolean(user.active),
    recoveryLeft,
    lastLoginAt: user.last_login_at || null,
    lockedUntil: user.locked_until || null,
    createdAt: user.created_at || null
  };
}

function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return (xff || req.ip || '').slice(0, 64);
}

async function audit(req, user, action, detail = '') {
  try {
    await ensureTables();
    await pool.query('INSERT INTO admin_audit_log (user_id, email, action, detail, ip) VALUES (?, ?, ?, ?, ?)', [
      user && user.id ? user.id : null,
      user && user.email ? String(user.email).slice(0, 190) : null,
      String(action).slice(0, 60),
      String(detail).slice(0, 500),
      req ? clientIp(req) : null
    ]);
  } catch (e) {
    console.error('[Audit] no se pudo registrar:', e.message);
  }
}

module.exports = { ensureTables, normEmail, findByEmail, findById, hasSuperadmin, effectivePermissions, publicUser, clientIp, audit };
