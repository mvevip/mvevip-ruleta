import React, { useState } from 'react';
import { Eye, EyeOff, Check, Circle, Lock } from 'lucide-react';

/** Mismas reglas que el servidor (api/src/services/authService.js → passwordIssues). El servidor es quien decide. */
export function passwordRules(pw, email = '') {
  const v = String(pw || '');
  const local = String(email || '').split('@')[0].toLowerCase();
  const low = v.toLowerCase();
  return [
    { ok: v.length >= 12, label: 'Al menos 12 caracteres' },
    { ok: /[a-z]/.test(v) && /[A-Z]/.test(v), label: 'Mayúsculas y minúsculas' },
    { ok: /[0-9]/.test(v), label: 'Un número' },
    { ok: /[^A-Za-z0-9]/.test(v), label: 'Un símbolo (! ? # $ %)' },
    { ok: v.length > 0 && !(local.length >= 3 && low.includes(local)) && !/(password|contrasena|qwerty|123456|mvevip|marketingvip|ruleta|admin|vip2026)/.test(low), label: 'Sin tu correo ni palabras obvias' }
  ];
}
export const passwordValid = (pw, email) => passwordRules(pw, email).every((r) => r.ok);

export function PasswordChecklist({ value, email }) {
  const rules = passwordRules(value, email);
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 mt-2" aria-label="Requisitos de la clave">
      {rules.map((r) => (
        <li key={r.label} className={`flex items-center gap-1.5 text-xs font-semibold ${r.ok ? 'text-emerald-600' : 'text-ink-muted'}`}>
          {r.ok ? <Check className="w-3.5 h-3.5" /> : <Circle className="w-3 h-3" />} {r.label}
        </li>
      ))}
    </ul>
  );
}

/** Campo de clave con botón para mostrar/ocultar. */
export function PasswordInput({ id, value, onChange, placeholder = 'Clave', autoComplete = 'current-password', autoFocus = false, invalid = false }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Lock className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
      <input
        id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder} autoComplete={autoComplete} autoFocus={autoFocus} autoCapitalize="none" autoCorrect="off" spellCheck="false"
        className="input pl-10 pr-11" aria-invalid={invalid}
      />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 btn-icon w-8 h-8" aria-label={show ? 'Ocultar clave' : 'Mostrar clave'}>
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

/** Lista de códigos de recuperación con copiar y descargar. */
export function RecoveryCodes({ codes, email }) {
  const [copied, setCopied] = useState(false);
  const text = `Códigos de recuperación - Marketing VIP Ruleta\nCuenta: ${email || ''}\nCada código sirve UNA sola vez.\n\n${codes.join('\n')}\n`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (_) { /* sin portapapeles */ }
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'codigos-recuperacion-mvevip.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div>
      <ul className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-50 border border-line font-mono text-sm font-bold text-ink text-center">
        {codes.map((c) => <li key={c} className="py-1">{c}</li>)}
      </ul>
      <div className="flex gap-2 mt-3">
        <button type="button" onClick={copy} className="btn-ghost flex-1">{copied ? '¡Copiados!' : 'Copiar'}</button>
        <button type="button" onClick={download} className="btn-ghost flex-1">Descargar</button>
      </div>
    </div>
  );
}
