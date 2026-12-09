/**
 * Módulos del Admin sobre los que se asignan permisos por usuario.
 * Nivel: 'view' (solo consultar) o 'edit' (consultar y modificar). El superadmin tiene 'edit' en todo
 * y es el único que accede a "Usuarios".
 */
const MODULES = {
  dashboard: 'Resumen y métricas',
  leads: 'Leads y asignación a asesores',
  redeem: 'Canjear premios',
  prizes: 'Premios (stock y probabilidades)',
  displays: 'Pantallas y videos',
  qr: 'Códigos QR',
  destinations: 'Destinos',
  event_settings: 'Datos de la feria',
  welcome_email: 'Correo de bienvenida',
  notifications: 'Notificaciones',
  channels: 'Canales de acceso',
  demo_users: 'Usuarios demo'
};

const LEVELS = ['view', 'edit'];

/** Limpia un objeto de permisos: solo módulos y niveles válidos. */
function sanitizePermissions(input) {
  const out = {};
  if (input && typeof input === 'object') {
    for (const [mod, level] of Object.entries(input)) {
      if (MODULES[mod] && LEVELS.includes(level)) out[mod] = level;
    }
  }
  return out;
}

function allEdit() {
  const out = {};
  for (const m of Object.keys(MODULES)) out[m] = 'edit';
  return out;
}

module.exports = { MODULES, LEVELS, sanitizePermissions, allEdit };
