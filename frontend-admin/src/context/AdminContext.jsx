import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { STAND_META, EVENT_GROUPS, isKnownStand, groupOfStand } from '../utils/stands';

/**
 * Estado global del Admin: sesión (PIN), conexión con el API, navegación por hash, evento/frente activo,
 * avisos (toasts) y la señal de "hay un lead nuevo" (notificación push o sondeo).
 */

export const isProduction = typeof window !== 'undefined' && !/^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname); // todo host que no sea local (mvevip.com, CloudFront de pruebas, dominio nuevo)

export const API_URL = isProduction
  ? (typeof window !== 'undefined' ? window.location.origin : '')
  : (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:5500` : 'http://localhost:5500');

// Origen público para mostrar/copiar enlaces (en local se muestran los de producción)
export const PUBLIC_ORIGIN = isProduction ? window.location.origin : 'https://autos.mvevip.com';

// Páginas del Admin. `stand: true` = la página depende del evento/frente elegido arriba.
// `module`: permiso que exige (ver api/src/config/permissions.js). `anyOf`: basta con uno. `superadmin`: solo el superadmin.
export const PAGES = {
  resumen: { label: 'Resumen', stand: false, module: 'dashboard' },
  leads: { label: 'Leads', stand: true, module: 'leads' },
  canje: { label: 'Canjear premios', stand: false, module: 'redeem' },
  premios: { label: 'Premios', stand: true, module: 'prizes' },
  pantallas: { label: 'Pantallas y videos', stand: true, module: 'displays' },
  destinos: { label: 'Destinos', stand: false, module: 'destinations' },
  qr: { label: 'Códigos QR', stand: false, module: 'qr' },
  metricas: { label: 'Métricas', stand: true, module: 'dashboard' },
  ajustes: { label: 'Ajustes', stand: false, anyOf: ['event_settings', 'welcome_email', 'notifications', 'channels', 'demo_users'], always: true },
  usuarios: { label: 'Usuarios', stand: false, superadmin: true },
  cuenta: { label: 'Mi cuenta', stand: false, always: true }
};

const SESSION_KEY = 'vip_admin_session';
function readSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (s && s.token && s.expiresAt > Date.now()) return s;
  } catch (_) { /* sin sesión */ }
  return null;
}

function parseHash() {
  const raw = (typeof window !== 'undefined' ? window.location.hash : '').replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const page = PAGES[path] ? path : 'resumen';
  return { page, params: Object.fromEntries(new URLSearchParams(query)) };
}

const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);

export function AdminProvider({ children }) {
  // Sesión del usuario (token firmado por el servidor, 8 h). Ya no se guarda ningún PIN en el navegador.
  const [session, setSession] = useState(readSession);
  const isAuthenticated = Boolean(session);
  const user = session ? session.user : null;
  const [route, setRoute] = useState(parseHash);
  const [toasts, setToasts] = useState([]);
  const [leadTick, setLeadTick] = useState(0); // sube cada vez que llega un lead nuevo (push) para refrescar listados
  const [eventsInfo, setEventsInfo] = useState(null); // datos de las ferias (GET /api/admin/events): cierre, lugar, etc.
  const toastId = useRef(0);

  const [activeStand, setActiveStandState] = useState(() => {
    try {
      const saved = localStorage.getItem('vip_admin_stand');
      return isKnownStand(saved) ? saved : 'rio_stand';
    } catch (_) {
      return 'rio_stand';
    }
  });

  // ---------- Navegación (hash) ----------
  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((page, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    const next = `#/${page}${qs ? `?${qs}` : ''}`;
    if (window.location.hash === next) setRoute(parseHash());
    else window.location.hash = next;
    window.scrollTo({ top: 0 });
  }, []);

  // ---------- Evento / frente activo ----------
  const setActiveStand = useCallback((stand) => {
    if (!isKnownStand(stand)) return;
    setActiveStandState(stand);
    try { localStorage.setItem('vip_admin_stand', stand); } catch (_) {}
  }, []);

  const meta = STAND_META[activeStand] || STAND_META.autos;
  const group = groupOfStand(activeStand);

  // ---------- Avisos ----------
  const toast = useCallback((message, tone = 'ok') => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), tone === 'error' ? 5000 : 3000);
  }, []);

  // ---------- Sesión y API ----------
  const getAdminHeaders = useCallback(() => {
    const cur = readSession();
    return { 'Content-Type': 'application/json', ...(cur ? { Authorization: `Bearer ${cur.token}` } : {}) };
  }, []);

  const clearSession = useCallback(() => {
    setSession(null);
    try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
  }, []);

  const logout = useCallback(() => {
    const cur = readSession();
    if (cur) fetch(`${API_URL}/api/admin/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cur.token}` } }).catch(() => {});
    clearSession();
  }, [clearSession]);

  /** Guarda la sesión que devuelve el servidor tras un login completo, un cambio de clave o la activación del MFA. */
  const startSession = useCallback((data) => {
    const next = { token: data.token, expiresAt: data.expiresAt, user: data.user };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(next)); } catch (_) {}
    setSession(next);
  }, []);

  /** Llamadas del flujo de acceso (sin sesión todavía). Devuelve { status, json }; status 0 = sin conexión. */
  const authCall = useCallback(async (path, body, method = 'POST') => {
    try {
      const res = await fetch(`${API_URL}/api/admin/auth/${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(body || {})
      });
      let json = {};
      try { json = await res.json(); } catch (_) { /* sin cuerpo */ }
      return { status: res.status, json };
    } catch (_) {
      return { status: 0, json: { message: 'No hay conexión con el servidor.' } };
    }
  }, []);

  /** fetch al API con la sesión. 401 cierra la sesión; 403 avisa que falta permiso. */
  const apiFetch = useCallback(async (path, options = {}) => {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { ...getAdminHeaders(), ...(options.headers || {}) }
    });
    if (res.status === 401) {
      clearSession();
      toast('La sesión expiró. Ingresa de nuevo.', 'error');
      throw new Error('UNAUTHORIZED');
    }
    if (res.status === 403) toast('No tienes permiso para esta acción.', 'error');
    return res;
  }, [getAdminHeaders, clearSession, toast]);

  // Permisos del usuario actual
  const can = useCallback((module, level = 'view') => {
    const p = user && user.permissions ? user.permissions[module] : null;
    return p === 'edit' || (level === 'view' && p === 'view');
  }, [user]);
  const isSuperadmin = Boolean(user && user.role === 'superadmin' && !user.legacy);
  const canOpen = useCallback((page) => {
    const def = PAGES[page];
    if (!def) return false;
    if (def.superadmin) return isSuperadmin;
    if (def.module) return can(def.module);
    if (def.anyOf) return def.anyOf.some((m) => can(m));
    return Boolean(def.always);
  }, [can, isSuperadmin]);

  // Al abrir con una sesión guardada: validarla y refrescar permisos
  useEffect(() => {
    const cur = readSession();
    if (!cur) return;
    fetch(`${API_URL}/api/admin/auth/me`, { headers: { Authorization: `Bearer ${cur.token}` } })
      .then(async (res) => {
        if (res.status === 401) { clearSession(); return; }
        const json = await res.json().catch(() => ({}));
        if (json.success) {
          const next = { ...cur, user: json.user };
          try { localStorage.setItem(SESSION_KEY, JSON.stringify(next)); } catch (_) {}
          setSession(next);
        }
      })
      .catch(() => { /* sin conexión: se conserva la sesión local */ });
  }, [clearSession]);

  // Vencimiento de la sesión (8 h)
  useEffect(() => {
    if (!session) return undefined;
    const ms = Math.max(1000, session.expiresAt - Date.now());
    const id = setTimeout(() => { clearSession(); }, Math.min(ms, 2147483000));
    return () => clearTimeout(id);
  }, [session, clearSession]);

  // Limpieza de la versión anterior (PIN guardado en el navegador)
  useEffect(() => {
    try { localStorage.removeItem('vip_admin_pin'); localStorage.removeItem('vip_admin_auth'); } catch (_) {}
  }, []);

  const refreshEvents = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/events');
      const json = await res.json();
      if (json.success) setEventsInfo({ missingTable: Boolean(json.missingTable), data: json.data });
    } catch (_) { /* sin efecto */ }
  }, [apiFetch]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    refreshEvents();
    const id = setInterval(() => { if (document.visibilityState === 'visible') refreshEvents(); }, 90000);
    return () => clearInterval(id);
  }, [isAuthenticated, refreshEvents]);

  // Señal de lead nuevo: la envía el service worker cuando llega una notificación push
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (event) => {
      if (event.data && event.data.type === 'NEW_LEAD') setLeadTick((n) => n + 1);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  const value = useMemo(() => ({
    isAuthenticated, user, isSuperadmin, can, canOpen, startSession, authCall, logout, apiFetch, getAdminHeaders,
    route, navigate,
    activeStand, setActiveStand, meta, group,
    toast, toasts, leadTick, bumpLeads: () => setLeadTick((n) => n + 1),
    eventsInfo, refreshEvents,
    EVENT_GROUPS, STAND_META
  }), [isAuthenticated, user, isSuperadmin, can, canOpen, startSession, authCall, logout, apiFetch, getAdminHeaders, route, navigate, activeStand, setActiveStand, meta, group, toast, toasts, leadTick, eventsInfo, refreshEvents]);

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}
