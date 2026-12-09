import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Shield, Mail, Loader2, KeyRound, ArrowLeft, Smartphone, ShieldCheck, UserPlus, AlertTriangle } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { PasswordInput, PasswordChecklist, passwordValid, RecoveryCodes } from '../components/auth/password';

/** Acceso al Admin: correo + clave -> código de la app autenticadora (MFA). Primer ingreso: enlazar la app y cambiar la clave temporal. */
export default function Login() {
  const { authCall, startSession } = useAdmin();
  const [step, setStep] = useState('loading'); // loading | creds | mfa | setup | codes | bootstrap
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [ready, setReady] = useState(true);
  const [error, setError] = useState('');
  const [issues, setIssues] = useState([]);
  const [busy, setBusy] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState('');
  const [who, setWho] = useState({ name: '', email: '' });
  const [mustChange, setMustChange] = useState(false);

  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);

  const [totp, setTotp] = useState(null); // { secret, qr }
  const [newPassword, setNewPassword] = useState('');
  const [newPassword2, setNewPassword2] = useState('');

  const [bootstrap, setBootstrap] = useState({ pin: '', name: '', email: '', password: '', password2: '' });
  const [finalData, setFinalData] = useState(null); // { session, recoveryCodes }
  const [saved, setSaved] = useState(false);
  const codeRef = useRef(null);

  useEffect(() => {
    let alive = true;
    authCall('status', null, 'GET').then(({ json }) => {
      if (!alive) return;
      setReady(json.ready !== false);
      setNeedsBootstrap(Boolean(json.needsBootstrap));
      setStep('creds');
    });
    return () => { alive = false; };
  }, [authCall]);

  const resetToCreds = (msg) => {
    setStep('creds'); setChallenge(''); setCode(''); setPassword(''); setUseRecovery(false); setTotp(null);
    setNewPassword(''); setNewPassword2(''); setError(msg || ''); setIssues([]);
  };

  const handleFail = (res, fallback) => {
    if (res.json && res.json.restart) { resetToCreds(res.json.message); return; }
    setError((res.json && res.json.message) || fallback);
    setIssues((res.json && res.json.issues) || []);
  };

  const submitCreds = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setIssues([]);
    const res = await authCall('login', { email: email.trim(), password });
    setBusy(false);
    if (res.status !== 200 || !res.json.success) { setPassword(''); setError(res.json.message || 'No se pudo iniciar sesión.'); return; }
    setChallenge(res.json.challenge); setWho({ name: res.json.name, email: res.json.email }); setMustChange(Boolean(res.json.mustChangePassword));
    setPassword('');
    if (res.json.step === 'setup') { await beginSetup(res.json.challenge); } else { setStep('mfa'); }
  };

  const beginSetup = async (ch) => {
    setStep('setup'); setTotp(null);
    const res = await authCall('setup/start', { challenge: ch });
    if (res.status !== 200 || !res.json.success) { handleFail(res, 'No se pudo preparar la verificación.'); return; }
    const qr = await QRCode.toDataURL(res.json.otpauth, { width: 220, margin: 1, errorCorrectionLevel: 'M' });
    setTotp({ secret: res.json.secret, qr });
  };

  const submitMfa = async (e, forcedCode) => {
    if (e) e.preventDefault();
    const value = (forcedCode !== undefined ? forcedCode : code).trim();
    if (!value) return;
    setBusy(true); setError('');
    const res = await authCall('mfa', { challenge, ...(useRecovery ? { recoveryCode: value } : { code: value }) });
    setBusy(false);
    if (res.status === 200 && res.json.success) { startSession(res.json); return; }
    setCode('');
    handleFail(res, 'No se pudo verificar el código.');
    setTimeout(() => codeRef.current && codeRef.current.focus(), 50);
  };

  const submitSetup = async (e) => {
    e.preventDefault();
    setError(''); setIssues([]);
    if (mustChange) {
      if (!passwordValid(newPassword, who.email)) { setError('La nueva clave aún no cumple los requisitos.'); return; }
      if (newPassword !== newPassword2) { setError('Las dos claves nuevas no coinciden.'); return; }
    }
    setBusy(true);
    const res = await authCall('setup/confirm', { challenge, code: code.trim(), ...(mustChange ? { newPassword } : {}) });
    setBusy(false);
    if (res.status === 200 && res.json.success) { setFinalData(res.json); setStep('codes'); setCode(''); return; }
    setCode('');
    handleFail(res, 'No se pudo activar la verificación.');
  };

  const submitBootstrap = async (e) => {
    e.preventDefault();
    setError(''); setIssues([]);
    const b = bootstrap;
    if (!passwordValid(b.password, b.email)) { setError('La clave aún no cumple los requisitos.'); return; }
    if (b.password !== b.password2) { setError('Las dos claves no coinciden.'); return; }
    setBusy(true);
    const res = await authCall('bootstrap', { pin: b.pin, name: b.name, email: b.email, password: b.password });
    setBusy(false);
    if (res.status !== 200 || !res.json.success) { handleFail(res, 'No se pudo crear el superadmin.'); return; }
    setChallenge(res.json.challenge); setWho({ name: res.json.name, email: res.json.email }); setMustChange(false);
    setBootstrap({ pin: '', name: '', email: '', password: '', password2: '' });
    await beginSetup(res.json.challenge);
  };

  const Err = () => (error || issues.length) ? (
    <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold p-3 flex gap-2" role="alert">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
      <div>{error}{issues.length > 0 && <ul className="list-disc pl-4 mt-1 font-medium">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}</div>
    </div>
  ) : null;

  const Header = ({ icon: Icon, title, sub }) => (
    <div className="flex flex-col items-center text-center gap-3">
      <span className="w-14 h-14 rounded-2xl bg-brand text-ink flex items-center justify-center shadow-card"><Icon className="w-7 h-7" /></span>
      <div>
        <h2 className="font-racing font-black text-xl uppercase text-navy">{title}</h2>
        {sub && <p className="text-sm text-ink-muted mt-1">{sub}</p>}
      </div>
    </div>
  );

  return (
    <main className="min-h-screen grid lg:grid-cols-2 bg-canvas">
      <section className="hidden lg:flex flex-col justify-between bg-navy text-white p-12 relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-brand/20 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 w-[28rem] h-[28rem] rounded-full bg-sky-400/10 blur-3xl" />
        <img src={`${import.meta.env.BASE_URL}logotipo.png`} alt="Marketing VIP" className="h-16 w-auto object-contain self-start rounded-2xl bg-white p-2 relative" />
        <div className="relative space-y-4 max-w-md">
          <h1 className="font-racing font-black text-4xl leading-tight uppercase">Ferias bajo control, en tiempo real.</h1>
          <p className="text-white/75 leading-relaxed">Leads, premios, canje y pantallas de todas las campañas, con un aviso al instante por cada registro nuevo.</p>
        </div>
        <p className="relative text-xs text-white/50">Marketing VIP · Especialistas en sueños</p>
      </section>

      <section className="flex items-center justify-center p-5 pt-safe">
        <div className="w-full max-w-sm card card-pad !p-7 space-y-5 anim-slide-up">
          {step === 'loading' && <div className="py-10 flex justify-center text-ink-muted"><Loader2 className="w-6 h-6 animate-spin" /></div>}

          {step === 'creds' && (
            <form onSubmit={submitCreds} className="space-y-5">
              <Header icon={Shield} title="Panel de administración" sub="Acceso exclusivo para el equipo de Marketing VIP" />
              {!ready && <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold p-3">El inicio de sesión aún no está configurado en el servidor.</div>}
              <div>
                <label className="label" htmlFor="email">Correo</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input id="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck="false" autoFocus
                    value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@mvevip.com" className="input pl-10" />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="password">Clave</label>
                <PasswordInput id="password" value={password} onChange={setPassword} placeholder="Tu clave" invalid={Boolean(error)} />
              </div>
              <Err />
              <button type="submit" disabled={busy || !email.trim() || !password} className="btn-primary w-full py-3 text-base">
                {busy ? <><Loader2 className="w-5 h-5 animate-spin" /> Verificando…</> : 'Continuar'}
              </button>
              {needsBootstrap && (
                <button type="button" onClick={() => { setError(''); setIssues([]); setStep('bootstrap'); }} className="w-full text-sm font-bold text-brand-dark hover:underline cursor-pointer flex items-center justify-center gap-1.5">
                  <UserPlus className="w-4 h-4" /> Es la primera vez: crear el superadmin
                </button>
              )}
            </form>
          )}

          {step === 'mfa' && (
            <form onSubmit={submitMfa} className="space-y-5">
              <Header icon={ShieldCheck} title="Verificación en dos pasos" sub={useRecovery ? 'Escribe uno de tus códigos de recuperación.' : 'Abre tu aplicación autenticadora y escribe el código de 6 dígitos.'} />
              <p className="text-center text-xs text-ink-muted -mt-2">{who.email}</p>
              <input
                ref={codeRef} autoFocus value={code} onChange={(e) => {
                  const v = useRecovery ? e.target.value : e.target.value.replace(/\D/g, '').slice(0, 6);
                  setCode(v);
                  if (!useRecovery && v.length === 6) submitMfa(null, v);
                }}
                inputMode={useRecovery ? 'text' : 'numeric'} autoComplete="one-time-code" autoCapitalize="none" spellCheck="false"
                placeholder={useRecovery ? 'xxxxx-xxxxx' : '000000'} aria-label={useRecovery ? 'Código de recuperación' : 'Código de 6 dígitos'}
                className="input text-center font-mono text-2xl tracking-[0.35em]"
              />
              <Err />
              <button type="submit" disabled={busy || !code.trim()} className="btn-primary w-full py-3 text-base">
                {busy ? <><Loader2 className="w-5 h-5 animate-spin" /> Verificando…</> : 'Ingresar al panel'}
              </button>
              <div className="flex items-center justify-between text-xs font-bold">
                <button type="button" onClick={() => resetToCreds()} className="text-ink-muted hover:text-ink cursor-pointer flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Volver</button>
                <button type="button" onClick={() => { setUseRecovery((u) => !u); setCode(''); setError(''); }} className="text-brand-dark hover:underline cursor-pointer">
                  {useRecovery ? 'Usar la app autenticadora' : 'Usar un código de recuperación'}
                </button>
              </div>
            </form>
          )}

          {step === 'setup' && (
            <form onSubmit={submitSetup} className="space-y-5">
              <Header icon={Smartphone} title={mustChange ? 'Primer ingreso' : 'Enlaza tu aplicación'} sub={`Hola ${who.name || ''}. Configura tu verificación en dos pasos${mustChange ? ' y elige tu clave definitiva' : ''}.`} />
              <ol className="space-y-4 text-sm text-ink-2">
                <li>
                  <p className="font-bold text-ink mb-1">1. Instala una aplicación autenticadora</p>
                  <p className="text-ink-muted">Google Authenticator o Microsoft Authenticator (gratis, en tu celular).</p>
                </li>
                <li>
                  <p className="font-bold text-ink mb-2">2. Escanea este código QR</p>
                  <div className="flex flex-col items-center gap-2">
                    {totp ? <img src={totp.qr} alt="Código QR para la aplicación autenticadora" className="w-[200px] h-[200px] rounded-xl border border-line" /> : <div className="w-[200px] h-[200px] rounded-xl bg-slate-100 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-ink-muted" /></div>}
                    {totp && <p className="text-[11px] text-ink-muted text-center">¿No puedes escanear? Escribe esta clave en la app:<br /><span className="font-mono font-bold text-ink break-all select-all">{totp.secret.match(/.{1,4}/g).join(' ')}</span></p>}
                  </div>
                </li>
                {mustChange && (
                  <li>
                    <p className="font-bold text-ink mb-1">3. Elige tu clave definitiva</p>
                    <PasswordInput id="np1" value={newPassword} onChange={setNewPassword} placeholder="Nueva clave" autoComplete="new-password" />
                    <PasswordChecklist value={newPassword} email={who.email} />
                    <div className="mt-2"><PasswordInput id="np2" value={newPassword2} onChange={setNewPassword2} placeholder="Repite la nueva clave" autoComplete="new-password" /></div>
                  </li>
                )}
                <li>
                  <p className="font-bold text-ink mb-1">{mustChange ? '4' : '3'}. Escribe el código que muestra la app</p>
                  <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" aria-label="Código de 6 dígitos"
                    className="input text-center font-mono text-2xl tracking-[0.35em]" />
                </li>
              </ol>
              <Err />
              <button type="submit" disabled={busy || !totp || code.length !== 6} className="btn-primary w-full py-3 text-base">
                {busy ? <><Loader2 className="w-5 h-5 animate-spin" /> Activando…</> : 'Activar y continuar'}
              </button>
              <button type="button" onClick={() => resetToCreds()} className="w-full text-xs font-bold text-ink-muted hover:text-ink cursor-pointer flex items-center justify-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Cancelar</button>
            </form>
          )}

          {step === 'codes' && finalData && (
            <div className="space-y-5">
              <Header icon={KeyRound} title="Guarda tus códigos" sub="Si pierdes tu celular, cada código te deja entrar UNA vez. No se vuelven a mostrar." />
              <RecoveryCodes codes={finalData.recoveryCodes} email={who.email} />
              <label className="flex items-start gap-2.5 text-sm font-semibold text-ink cursor-pointer">
                <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 w-4 h-4 accent-lime-600" />
                Ya guardé mis códigos en un lugar seguro.
              </label>
              <button type="button" disabled={!saved} onClick={() => startSession(finalData)} className="btn-primary w-full py-3 text-base">Entrar al panel</button>
            </div>
          )}

          {step === 'bootstrap' && (
            <form onSubmit={submitBootstrap} className="space-y-4">
              <Header icon={UserPlus} title="Crear el superadmin" sub="Solo se hace una vez. Necesitas la clave de arranque que se te entregó." />
              <div>
                <label className="label" htmlFor="b-pin">Clave de arranque</label>
                <PasswordInput id="b-pin" value={bootstrap.pin} onChange={(v) => setBootstrap({ ...bootstrap, pin: v })} placeholder="Clave de arranque" autoComplete="off" autoFocus />
              </div>
              <div>
                <label className="label" htmlFor="b-name">Nombre</label>
                <input id="b-name" value={bootstrap.name} onChange={(e) => setBootstrap({ ...bootstrap, name: e.target.value })} className="input" placeholder="Tu nombre" autoComplete="name" />
              </div>
              <div>
                <label className="label" htmlFor="b-email">Correo</label>
                <input id="b-email" type="email" value={bootstrap.email} onChange={(e) => setBootstrap({ ...bootstrap, email: e.target.value })} className="input" placeholder="tu@mvevip.com" autoComplete="username" autoCapitalize="none" />
              </div>
              <div>
                <label className="label" htmlFor="b-pw">Clave nueva</label>
                <PasswordInput id="b-pw" value={bootstrap.password} onChange={(v) => setBootstrap({ ...bootstrap, password: v })} placeholder="Clave segura" autoComplete="new-password" />
                <PasswordChecklist value={bootstrap.password} email={bootstrap.email} />
                <div className="mt-2"><PasswordInput id="b-pw2" value={bootstrap.password2} onChange={(v) => setBootstrap({ ...bootstrap, password2: v })} placeholder="Repite la clave" autoComplete="new-password" /></div>
              </div>
              <Err />
              <button type="submit" disabled={busy || !bootstrap.pin || !bootstrap.name || !bootstrap.email} className="btn-primary w-full py-3 text-base">
                {busy ? <><Loader2 className="w-5 h-5 animate-spin" /> Creando…</> : 'Crear y continuar'}
              </button>
              <button type="button" onClick={() => resetToCreds()} className="w-full text-xs font-bold text-ink-muted hover:text-ink cursor-pointer flex items-center justify-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Volver</button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
