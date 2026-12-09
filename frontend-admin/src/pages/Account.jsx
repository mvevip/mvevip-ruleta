import React, { useState } from 'react';
import { UserCircle, KeyRound, ShieldCheck, LogOut, Loader2 } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { PageHeader } from '../components/ui';
import { PasswordInput, PasswordChecklist, passwordValid, RecoveryCodes } from '../components/auth/password';

/** Mi cuenta: datos, cambio de clave y códigos de recuperación del usuario con sesión. */
export default function Account() {
  const { user, apiFetch, startSession, logout, toast } = useAdmin();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState([]);

  const [rPass, setRPass] = useState('');
  const [rCode, setRCode] = useState('');
  const [codes, setCodes] = useState(null);
  const [rBusy, setRBusy] = useState(false);

  if (!user) return null;
  const legacy = Boolean(user.legacy);

  const changePassword = async (e) => {
    e.preventDefault();
    setIssues([]);
    if (!passwordValid(pw, user.email)) { toast('La nueva clave aún no cumple los requisitos.', 'error'); return; }
    if (pw !== pw2) { toast('Las dos claves nuevas no coinciden.', 'error'); return; }
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword: cur, newPassword: pw }) });
      const json = await res.json();
      if (json.success) { startSession(json); toast('Clave actualizada. Se cerró tu sesión en otros dispositivos.'); setCur(''); setPw(''); setPw2(''); }
      else { toast(json.message || 'No se pudo cambiar la clave', 'error'); setIssues(json.issues || []); }
    } catch (_) { /* sesión vencida: ya avisó */ }
    setBusy(false);
  };

  const regenerate = async (e) => {
    e.preventDefault();
    setRBusy(true);
    try {
      const res = await apiFetch('/api/admin/auth/recovery/regenerate', { method: 'POST', body: JSON.stringify({ password: rPass, code: rCode.trim() }) });
      const json = await res.json();
      if (json.success) { setCodes(json.recoveryCodes); setRPass(''); setRCode(''); toast('Códigos nuevos generados. Los anteriores ya no sirven.'); }
      else toast(json.message || 'No se pudieron generar los códigos', 'error');
    } catch (_) { /* sesión vencida */ }
    setRBusy(false);
  };

  return (
    <div className="space-y-5 anim-fade-in max-w-3xl">
      <PageHeader title="Mi cuenta" icon={UserCircle} subtitle="Tus datos de acceso, tu clave y tu verificación en dos pasos." />

      <section className="card card-pad flex items-center gap-4">
        <span className="w-14 h-14 rounded-2xl bg-brand text-ink flex items-center justify-center font-racing font-black text-xl shrink-0">{(user.name || '?').trim().charAt(0).toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <div className="font-bold text-ink truncate">{user.name}</div>
          <div className="text-sm text-ink-muted truncate">{user.email}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <span className={user.role === 'superadmin' ? 'badge-navy' : 'badge-slate'}>{user.role === 'superadmin' ? 'Superadmin' : 'Usuario'}</span>
            {!legacy && <span className={user.mfaEnabled ? 'badge-green' : 'badge-amber'}>{user.mfaEnabled ? 'Verificación en dos pasos activa' : 'Sin verificación en dos pasos'}</span>}
          </div>
        </div>
        <button type="button" onClick={logout} className="btn-ghost text-red-600 shrink-0"><LogOut className="w-4 h-4" /> Salir</button>
      </section>

      {legacy ? (
        <div className="card card-pad text-sm text-ink-2">Estás usando el acceso temporal por PIN. Inicia sesión con tu correo para gestionar tu clave y tu verificación.</div>
      ) : (
        <>
          <form onSubmit={changePassword} className="card card-pad space-y-3">
            <h2 className="panel-title flex items-center gap-2"><KeyRound className="w-4 h-4" /> Cambiar mi clave</h2>
            <div><label className="label" htmlFor="ac-cur">Clave actual</label><PasswordInput id="ac-cur" value={cur} onChange={setCur} placeholder="Clave actual" /></div>
            <div>
              <label className="label" htmlFor="ac-new">Clave nueva</label>
              <PasswordInput id="ac-new" value={pw} onChange={setPw} placeholder="Clave nueva" autoComplete="new-password" />
              <PasswordChecklist value={pw} email={user.email} />
            </div>
            <div><label className="label" htmlFor="ac-new2">Repite la clave nueva</label><PasswordInput id="ac-new2" value={pw2} onChange={setPw2} placeholder="Repite la clave nueva" autoComplete="new-password" /></div>
            {issues.length > 0 && <ul className="list-disc pl-5 text-sm text-red-600 font-semibold">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}
            <button type="submit" disabled={busy || !cur || !pw || !pw2} className="btn-primary">{busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Guardando…</> : 'Guardar clave'}</button>
          </form>

          <section className="card card-pad space-y-3">
            <h2 className="panel-title flex items-center gap-2"><ShieldCheck className="w-4 h-4" /> Códigos de recuperación</h2>
            <p className="text-sm text-ink-muted">Te quedan <strong className="text-ink">{user.recoveryLeft}</strong> de 8. Sirven si pierdes tu celular. Al generar nuevos, los anteriores dejan de funcionar.</p>
            {codes ? (
              <div className="space-y-3">
                <RecoveryCodes codes={codes} email={user.email} />
                <button type="button" onClick={() => setCodes(null)} className="btn-ghost w-full">Ya los guardé</button>
              </div>
            ) : (
              <form onSubmit={regenerate} className="grid sm:grid-cols-2 gap-3 items-end">
                <div><label className="label" htmlFor="rc-pw">Tu clave</label><PasswordInput id="rc-pw" value={rPass} onChange={setRPass} placeholder="Tu clave" /></div>
                <div><label className="label" htmlFor="rc-code">Código de tu app</label><input id="rc-code" value={rCode} onChange={(e) => setRCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className="input font-mono tracking-widest" /></div>
                <button type="submit" disabled={rBusy || !rPass || rCode.length !== 6} className="btn-soft sm:col-span-2">{rBusy ? 'Generando…' : 'Generar códigos nuevos'}</button>
              </form>
            )}
          </section>
        </>
      )}
    </div>
  );
}
