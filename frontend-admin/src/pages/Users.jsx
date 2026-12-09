import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Users as UsersIcon, UserPlus, ShieldCheck, ShieldOff, Lock, Pencil, KeyRound, Smartphone, Trash2, Copy, History, Unlock } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { PageHeader, EmptyState, Modal, Switch, formatQuito, timeAgo } from '../components/ui';

const PRESETS = {
  asesor: { label: 'Asesor', hint: 'Leads, canje y resumen', perms: { leads: 'edit', redeem: 'edit', dashboard: 'view' } },
  canje: { label: 'Solo canje', hint: 'Entregar premios', perms: { redeem: 'edit' } },
  lectura: { label: 'Solo lectura', hint: 'Ver todo, sin modificar', perms: 'ALL_VIEW' },
  vacio: { label: 'Personalizado', hint: 'Marcar módulo por módulo', perms: {} }
};
const LEVEL_LABEL = { none: 'Sin acceso', view: 'Ver', edit: 'Editar' };

function PermissionEditor({ modules, value, onChange }) {
  return (
    <div className="divide-y divide-line rounded-xl border border-line overflow-hidden">
      {Object.entries(modules).map(([key, label]) => {
        const cur = value[key] || 'none';
        return (
          <div key={key} className="flex items-center justify-between gap-3 px-3 py-2 bg-white">
            <span className="text-sm font-semibold text-ink min-w-0">{label}</span>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 shrink-0" role="radiogroup" aria-label={label}>
              {['none', 'view', 'edit'].map((lvl) => (
                <button key={lvl} type="button" role="radio" aria-checked={cur === lvl}
                  onClick={() => { const next = { ...value }; if (lvl === 'none') delete next[key]; else next[key] = lvl; onChange(next); }}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${cur === lvl ? (lvl === 'edit' ? 'bg-brand text-ink shadow-sm' : lvl === 'view' ? 'bg-white text-navy shadow-sm' : 'bg-white text-ink-muted shadow-sm') : 'text-ink-muted hover:text-ink'}`}>
                  {LEVEL_LABEL[lvl]}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function summary(modules, perms) {
  const entries = Object.entries(perms || {});
  if (!entries.length) return 'Sin permisos';
  const edit = entries.filter(([, l]) => l === 'edit').map(([m]) => modules[m]).filter(Boolean);
  const view = entries.filter(([, l]) => l === 'view').map(([m]) => modules[m]).filter(Boolean);
  return [edit.length ? `Edita: ${edit.join(', ')}` : '', view.length ? `Ve: ${view.join(', ')}` : ''].filter(Boolean).join(' · ');
}

function CopyBox({ label, value }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch (_) { /* sin portapapeles */ } };
  return (
    <div>
      <div className="label">{label}</div>
      <div className="flex gap-2">
        <input readOnly value={value} onFocus={(e) => e.target.select()} className="input font-mono font-bold flex-1" aria-label={label} />
        <button type="button" onClick={copy} className="btn-soft shrink-0"><Copy className="w-4 h-4" /> {done ? 'Copiado' : 'Copiar'}</button>
      </div>
    </div>
  );
}

/** Usuarios del Admin (solo superadmin): alta con clave temporal, permisos por módulo, restablecimientos y actividad. */
export default function Users() {
  const { apiFetch, toast, user: me } = useAdmin();
  const [users, setUsers] = useState(null);
  const [modules, setModules] = useState({});
  const [tab, setTab] = useState('usuarios');
  const [audit, setAudit] = useState(null);
  const [editing, setEditing] = useState(null);   // usuario o 'new'
  const [form, setForm] = useState({ email: '', name: '', perms: {}, active: true, preset: 'asesor' });
  const [secret, setSecret] = useState(null);     // { title, email, tempPassword } (se muestra una sola vez)
  const [confirm, setConfirm] = useState(null);   // { title, text, action }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/users');
      const json = await res.json();
      if (json.success) { setUsers(json.data); setModules(json.modules || {}); }
    } catch (_) { /* sesión */ }
  }, [apiFetch]);
  useEffect(() => { load(); }, [load]);

  const loadAudit = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/users/audit?limit=150');
      const json = await res.json();
      if (json.success) setAudit(json.data);
    } catch (_) { /* sesión */ }
  }, [apiFetch]);
  useEffect(() => { if (tab === 'actividad') loadAudit(); }, [tab, loadAudit]);

  const presetPerms = (key) => (PRESETS[key].perms === 'ALL_VIEW' ? Object.fromEntries(Object.keys(modules).map((m) => [m, 'view'])) : { ...PRESETS[key].perms });

  const openNew = () => { setForm({ email: '', name: '', perms: presetPerms('asesor'), active: true, preset: 'asesor' }); setEditing('new'); };
  const openEdit = (u) => { setForm({ email: u.email, name: u.name, perms: { ...u.permissions }, active: u.active, preset: 'vacio' }); setEditing(u); };

  const send = async (path, method, body) => {
    const res = await apiFetch(path, { method, body: body ? JSON.stringify(body) : undefined });
    return res.json();
  };

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (editing === 'new') {
        const json = await send('/api/admin/users', 'POST', { email: form.email, name: form.name, permissions: form.perms });
        if (json.success) { setEditing(null); setSecret({ title: 'Usuario creado', email: json.user.email, tempPassword: json.tempPassword }); await load(); }
        else toast(json.message || 'No se pudo crear el usuario', 'error');
      } else {
        const body = { name: form.name, permissions: form.perms };
        if (editing.role !== 'superadmin' && editing.id !== me.id) body.active = form.active;
        const json = await send(`/api/admin/users/${editing.id}`, 'PUT', body);
        if (json.success) { toast('Cambios guardados. Se aplican al instante.'); setEditing(null); await load(); }
        else toast(json.message || 'No se pudo guardar', 'error');
      }
    } catch (_) { /* sesión */ }
    setBusy(false);
  };

  const askResetPassword = (u) => setConfirm({
    title: 'Restablecer clave',
    text: `Se generará una clave temporal nueva para ${u.name}, se cerrará su sesión y deberá cambiarla y volver a enlazar su app autenticadora.`,
    action: async () => {
      const json = await send(`/api/admin/users/${u.id}/reset-password`, 'POST');
      if (json.success) { setSecret({ title: 'Clave restablecida', email: u.email, tempPassword: json.tempPassword }); await load(); } else toast(json.message || 'No se pudo restablecer', 'error');
    }
  });
  const askResetMfa = (u) => setConfirm({
    title: 'Restablecer verificación en dos pasos',
    text: `${u.name} conserva su clave pero deberá enlazar de nuevo su app autenticadora (por ejemplo si cambió de celular).`,
    action: async () => { const json = await send(`/api/admin/users/${u.id}/reset-mfa`, 'POST'); if (json.success) { toast('Verificación restablecida'); await load(); } else toast(json.message || 'No se pudo restablecer', 'error'); }
  });
  const askDelete = (u) => setConfirm({
    title: 'Eliminar usuario', danger: true,
    text: `Se eliminará a ${u.name} (${u.email}). Su historial de actividad se conserva. Para quitar el acceso sin borrarlo, desactívalo.`,
    action: async () => { const json = await send(`/api/admin/users/${u.id}`, 'DELETE'); if (json.success) { toast('Usuario eliminado'); await load(); } else toast(json.message || 'No se pudo eliminar', 'error'); }
  });
  const unlock = async (u) => { try { const json = await send(`/api/admin/users/${u.id}/unlock`, 'POST'); if (json.success) { toast('Cuenta desbloqueada'); await load(); } } catch (_) { /* sesión */ } };

  const runConfirm = async () => { setBusy(true); try { await confirm.action(); } catch (_) { /* sesión */ } setBusy(false); setConfirm(null); };

  const locked = (u) => u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now();
  const ACTION_LABEL = useMemo(() => ({
    login: 'Ingreso', logout: 'Salida', login_fail: 'Ingreso fallido', login_blocked: 'Intento en cuenta bloqueada', locked: 'Cuenta bloqueada', mfa_fail: 'Código MFA incorrecto',
    mfa_setup_fail: 'Activación MFA fallida', mfa_enabled: 'MFA activado', recovery_used: 'Código de recuperación usado', recovery_regenerated: 'Códigos de recuperación nuevos',
    password_changed: 'Cambio de clave', password_fail: 'Cambio de clave fallido', user_created: 'Usuario creado', user_updated: 'Usuario modificado', user_deleted: 'Usuario eliminado',
    user_password_reset: 'Clave restablecida', user_mfa_reset: 'MFA restablecido', user_unlocked: 'Cuenta desbloqueada', bootstrap: 'Superadmin creado', bootstrap_fail: 'Arranque fallido'
  }), []);

  return (
    <div className="space-y-5 anim-fade-in">
      <PageHeader title="Usuarios" icon={UsersIcon} subtitle="Quién puede entrar al panel y qué puede hacer. Cada acceso exige correo, clave y verificación en dos pasos."
        actions={<button type="button" onClick={openNew} className="btn-primary"><UserPlus className="w-4 h-4" /> Nuevo usuario</button>} />

      <div className="flex items-center gap-1.5" role="tablist">
        {[['usuarios', 'Usuarios', UsersIcon], ['actividad', 'Actividad', History]].map(([k, l, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`chip ${tab === k ? 'chip-active' : ''}`}><Icon className="w-4 h-4" /> {l}</button>
        ))}
      </div>

      {tab === 'usuarios' && (
        users === null ? <div className="card card-pad"><div className="skeleton h-5 w-1/3" /></div> :
        users.length === 0 ? <EmptyState title="Sin usuarios" text="Crea el primero con «Nuevo usuario»." icon={UsersIcon} /> : (
          <div className="grid gap-3 lg:grid-cols-2">
            {users.map((u) => (
              <article key={u.id} className={`card card-pad space-y-3 ${u.active ? '' : 'opacity-70'}`}>
                <div className="flex items-start gap-3">
                  <span className="w-11 h-11 rounded-xl bg-brand-soft text-brand-dark flex items-center justify-center font-racing font-black shrink-0">{u.name.trim().charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-ink truncate">{u.name}</div>
                    <div className="text-sm text-ink-muted truncate">{u.email}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {u.role === 'superadmin' && <span className="badge-navy">Superadmin</span>}
                  {!u.active && <span className="badge-slate">Desactivado</span>}
                  {locked(u) && <span className="badge-red"><Lock className="w-3 h-3" /> Bloqueado</span>}
                  {u.mfaEnabled ? <span className="badge-green"><ShieldCheck className="w-3 h-3" /> MFA activo</span> : <span className="badge-amber"><ShieldOff className="w-3 h-3" /> MFA pendiente</span>}
                  {u.mustChangePassword && <span className="badge-amber">Clave temporal</span>}
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">{u.role === 'superadmin' ? 'Acceso total, incluida la gestión de usuarios.' : summary(modules, u.permissions)}</p>
                <div className="text-[11px] text-ink-muted">Último ingreso: {u.lastLoginAt ? `${formatQuito(u.lastLoginAt)} (${timeAgo(u.lastLoginAt)})` : 'nunca'}</div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button type="button" onClick={() => openEdit(u)} className="btn-soft btn-sm"><Pencil className="w-3.5 h-3.5" /> {u.role === 'superadmin' ? 'Nombre' : 'Permisos'}</button>
                  {locked(u) && <button type="button" onClick={() => unlock(u)} className="btn-soft btn-sm"><Unlock className="w-3.5 h-3.5" /> Desbloquear</button>}
                  {u.role !== 'superadmin' && <button type="button" onClick={() => askResetPassword(u)} className="btn-ghost btn-sm"><KeyRound className="w-3.5 h-3.5" /> Restablecer clave</button>}
                  {u.id !== me.id && <button type="button" onClick={() => askResetMfa(u)} className="btn-ghost btn-sm"><Smartphone className="w-3.5 h-3.5" /> Restablecer MFA</button>}
                  {u.role !== 'superadmin' && <button type="button" onClick={() => askDelete(u)} className="btn-danger-soft btn-sm"><Trash2 className="w-3.5 h-3.5" /> Eliminar</button>}
                </div>
              </article>
            ))}
          </div>
        )
      )}

      {tab === 'actividad' && (
        <div className="card overflow-hidden">
          {audit === null ? <div className="p-5"><div className="skeleton h-4 w-1/2" /></div> : audit.length === 0 ? <div className="p-8 text-center text-sm text-ink-muted">Sin actividad todavía.</div> : (
            <ul className="divide-y divide-line">
              {audit.map((a) => (
                <li key={a.id} className="px-4 py-2.5 flex items-start gap-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-ink">{ACTION_LABEL[a.action] || a.action}</div>
                    <div className="text-xs text-ink-muted truncate">{a.email || '—'}{a.detail ? ` · ${a.detail}` : ''}</div>
                  </div>
                  <div className="text-right text-[11px] text-ink-muted shrink-0">{formatQuito(a.created_at)}<br />{a.ip || ''}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'Nuevo usuario' : `Editar: ${editing.name}`} wide onClose={() => setEditing(null)}>
          <form onSubmit={save} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="label" htmlFor="u-name">Nombre</label><input id="u-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" placeholder="Nombre y apellido" /></div>
              <div><label className="label" htmlFor="u-email">Correo</label><input id="u-email" type="email" value={form.email} disabled={editing !== 'new'} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input" placeholder="persona@mvevip.com" autoCapitalize="none" /></div>
            </div>
            {(editing === 'new' || editing.role !== 'superadmin') && (
              <>
                {editing === 'new' && (
                  <div>
                    <div className="label">Perfil rápido</div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(PRESETS).map(([k, p]) => (
                        <button key={k} type="button" onClick={() => setForm({ ...form, preset: k, perms: presetPerms(k) })} className={`chip ${form.preset === k ? 'chip-active' : ''}`} title={p.hint}>{p.label}</button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <div className="label">Permisos por módulo</div>
                  <PermissionEditor modules={modules} value={form.perms} onChange={(perms) => setForm({ ...form, perms, preset: 'vacio' })} />
                  <p className="text-xs text-ink-muted mt-1.5">«Ver» consulta sin modificar. «Editar» consulta y modifica. Los cambios se aplican al instante.</p>
                </div>
                {editing !== 'new' && editing.id !== me.id && (
                  <div className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5">
                    <div><div className="text-sm font-bold text-ink">Usuario activo</div><div className="text-xs text-ink-muted">Si lo desactivas, su sesión se cierra y no puede entrar.</div></div>
                    <Switch checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Usuario activo" />
                  </div>
                )}
                {editing === 'new' && <p className="text-xs text-ink-muted rounded-xl bg-slate-50 border border-line p-3">Se generará una <strong>clave temporal</strong> que verás una sola vez para entregársela. En su primer ingreso la cambiará y enlazará su app autenticadora.</p>}
              </>
            )}
            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={() => setEditing(null)} className="btn-ghost">Cancelar</button>
              <button type="submit" disabled={busy || !form.name.trim() || (editing === 'new' && !form.email.trim())} className="btn-primary">{busy ? 'Guardando…' : editing === 'new' ? 'Crear usuario' : 'Guardar'}</button>
            </div>
          </form>
        </Modal>
      )}

      {secret && (
        <Modal title={secret.title} onClose={() => setSecret(null)}>
          <div className="space-y-4">
            <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold p-3">Copia esta clave ahora y entrégala por un canal seguro. <strong>No se vuelve a mostrar.</strong></div>
            <CopyBox label="Correo" value={secret.email} />
            <CopyBox label="Clave temporal" value={secret.tempPassword} />
            <p className="text-xs text-ink-muted">En su primer ingreso elegirá su clave definitiva y enlazará Google o Microsoft Authenticator.</p>
            <button type="button" onClick={() => setSecret(null)} className="btn-primary w-full">Listo, ya la copié</button>
          </div>
        </Modal>
      )}

      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <p className="text-sm text-ink-2">{confirm.text}</p>
          <div className="flex gap-2 justify-end mt-5">
            <button type="button" onClick={() => setConfirm(null)} className="btn-ghost">Cancelar</button>
            <button type="button" disabled={busy} onClick={runConfirm} className={confirm.danger ? 'btn-danger' : 'btn-primary'}>{busy ? 'Procesando…' : 'Confirmar'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
