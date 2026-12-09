const crypto = require('crypto');
const config = require('../config/env');
const authService = require('../services/authService');
const store = require('../services/adminUsersStore');
const { effectivePermissions } = require('../services/adminUsersStore');

/**
 * Autenticación del Admin.
 *  - Normal: `Authorization: Bearer <token de sesión>` firmado, que se revalida contra la base en cada petición
 *    (usuario activo y versión de sesión vigente) para poder bloquear o cerrar sesiones al instante.
 *  - Transición: solo si ADMIN_LEGACY_PIN=true se acepta el PIN histórico (`x-admin-pin`) como superadmin.
 */
async function authenticate(req) {
  const authHeader = String(req.headers['authorization'] || '');
  if (authHeader.startsWith('Bearer ')) {
    let payload = null;
    try { payload = authService.verifyToken(authHeader.slice(7).trim(), 'session'); } catch (_) { payload = null; }
    if (payload) {
      const user = await store.findById(payload.uid);
      if (user && user.active && user.token_version === payload.v) {
        return { id: user.id, email: user.email, name: user.name, role: user.role, permissions: effectivePermissions(user), legacy: false };
      }
    }
  }
  const pinHeader = String(req.headers['x-admin-pin'] || '').trim().toUpperCase();
  if (config.SECURITY.legacyPin && config.SECURITY.adminPin && pinHeader) {
    const a = Buffer.from(pinHeader), b = Buffer.from(config.SECURITY.adminPin);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { id: 0, email: 'pin-historico', name: 'PIN histórico', role: 'superadmin', permissions: effectivePermissions({ role: 'superadmin' }), legacy: true };
    }
  }
  return null;
}

function unauthorized(res) {
  return res.status(401).json({ success: false, message: 'Sesión no válida o vencida. Ingresa de nuevo.' });
}

const wrap = (fn) => async (req, res, next) => {
  try { await fn(req, res, next); } catch (e) {
    console.error('[Auth] error:', e.message);
    res.status(503).json({ success: false, message: 'La autenticación no está disponible en este momento.' });
  }
};

/** Cualquier usuario con sesión válida. */
const requireAuth = wrap(async (req, res, next) => {
  const admin = await authenticate(req);
  if (!admin) return unauthorized(res);
  req.admin = admin;
  next();
});

/**
 * Exige permiso sobre un módulo: GET/HEAD requieren 'view', cualquier otro método 'edit'.
 * `readAlso`: otros módulos que también bastan para LEER (por ejemplo, el Resumen lee leads y premios).
 */
function requireModule(module, readAlso = []) {
  return wrap(async (req, res, next) => {
    const admin = await authenticate(req);
    if (!admin) return unauthorized(res);
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    const has = (m, level) => {
      const p = admin.permissions[m];
      return p === 'edit' || (level === 'view' && p === 'view');
    };
    const ok = isRead ? [module, ...readAlso].some((m) => has(m, 'view')) : has(module, 'edit');
    if (!ok) return res.status(403).json({ success: false, message: 'No tienes permiso para esta acción.' });
    req.admin = admin;
    next();
  });
}

const requireSuperadmin = wrap(async (req, res, next) => {
  const admin = await authenticate(req);
  if (!admin) return unauthorized(res);
  if (admin.role !== 'superadmin' || admin.legacy) return res.status(403).json({ success: false, message: 'Solo el superadmin puede hacer esto.' });
  req.admin = admin;
  next();
});

module.exports = { requireAuth, requireModule, requireSuperadmin, requireAdminAuth: requireAuth, authenticate };
