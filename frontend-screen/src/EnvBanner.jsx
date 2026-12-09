import React from 'react';

/**
 * Franja "ENTORNO DE PRUEBAS". Solo aparece si el build se compiló con VITE_ENV_LABEL (el pipeline de pruebas lo define);
 * en producción no existe. No captura toques.
 */
export default function EnvBanner() {
  const label = import.meta.env.VITE_ENV_LABEL;
  if (!label) return null;
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed', top: 0, left: '50%', transform: 'translateX(-50%)', zIndex: 2147483000,
        pointerEvents: 'none', background: '#F59E0B', color: '#111827', fontFamily: 'monospace',
        fontWeight: 800, fontSize: 10, letterSpacing: '0.12em', padding: '2px 12px',
        borderRadius: '0 0 8px 8px', boxShadow: '0 2px 6px rgba(0,0,0,.35)'
      }}
    >
      {label}
    </div>
  );
}
