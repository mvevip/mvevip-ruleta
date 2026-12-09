import React, { useEffect, useState } from 'react';
import { Smartphone, Share, PlusSquare, Eye, LockKeyhole } from 'lucide-react';
import { useAdmin, PAGES } from './context/AdminContext';
import { Toasts, Modal, EmptyState } from './components/ui';
import { NAV_GROUPS } from './components/layout/nav';
import Sidebar from './components/layout/Sidebar';
import Topbar from './components/layout/Topbar';
import BottomNav from './components/layout/BottomNav';
import Overview from './pages/Overview';
import Leads from './pages/Leads';
import Prizes from './pages/Prizes';
import Redeem from './pages/Redeem';
import Destinations from './pages/Destinations';
import Metrics from './pages/Metrics';
import Displays from './pages/Displays';
import Settings from './pages/Settings';
import QrCodes from './pages/QrCodes';
import Login from './pages/Login';
import Account from './pages/Account';
import Users from './pages/Users';

const PAGE_VIEWS = {
  resumen: Overview,
  leads: Leads,
  premios: Prizes,
  canje: Redeem,
  destinos: Destinations,
  qr: QrCodes,
  metricas: Metrics,
  pantallas: Displays,
  ajustes: Settings,
  usuarios: Users,
  cuenta: Account
};

export default function App() {
  const { isAuthenticated, route, navigate, canOpen, can } = useAdmin();
  const [installHelp, setInstallHelp] = useState(false);

  // Primera página a la que el usuario tiene acceso (según el orden del menú)
  const firstAllowed = NAV_GROUPS.flatMap((g) => g.items).map((i) => i.page).find((p) => canOpen(p)) || 'cuenta';
  const allowed = isAuthenticated && canOpen(route.page);
  useEffect(() => {
    if (isAuthenticated && !allowed && route.page !== firstAllowed) navigate(firstAllowed);
  }, [isAuthenticated, allowed, route.page, firstAllowed, navigate]);

  if (!isAuthenticated) return (<><Login /><Toasts /></>);

  const View = PAGE_VIEWS[route.page] || Overview;
  const mod = PAGES[route.page] && PAGES[route.page].module;
  const readOnly = Boolean(mod) && can(mod, 'view') && !can(mod, 'edit');

  return (
    <div className="min-h-screen bg-canvas" style={{ minHeight: '100dvh' }}>
      <Sidebar onInstallHelp={() => setInstallHelp(true)} />
      <div className="lg:pl-[272px] min-h-screen flex flex-col">
        <Topbar />
        <main className="flex-1 w-full max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-10">
          {readOnly && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-sm font-semibold px-3.5 py-2.5" role="status">
              <Eye className="w-4 h-4 shrink-0" /> Tienes acceso de solo lectura en esta sección: puedes consultar, pero no modificar.
            </div>
          )}
          {allowed ? <View key={route.page} /> : (
            <EmptyState icon={LockKeyhole} title="Sin acceso a esta sección" text="Tu usuario no tiene permiso para verla. Si la necesitas, pídesela al superadmin." />
          )}
        </main>
      </div>
      <BottomNav onInstallHelp={() => setInstallHelp(true)} />
      <Toasts />

      {installHelp && (
        <Modal title="Instalar en iPhone o iPad" onClose={() => setInstallHelp(false)}>
          <ol className="space-y-3 text-sm text-ink-2">
            <li className="flex items-start gap-3"><span className="w-7 h-7 rounded-full bg-navy text-white text-xs font-bold flex items-center justify-center shrink-0">1</span><span>En Safari, toca el botón <Share className="inline w-4 h-4 mx-0.5 -mt-0.5" /> <strong>Compartir</strong>.</span></li>
            <li className="flex items-start gap-3"><span className="w-7 h-7 rounded-full bg-navy text-white text-xs font-bold flex items-center justify-center shrink-0">2</span><span>Elige <PlusSquare className="inline w-4 h-4 mx-0.5 -mt-0.5" /> <strong>Agregar a inicio</strong> y confirma.</span></li>
            <li className="flex items-start gap-3"><span className="w-7 h-7 rounded-full bg-navy text-white text-xs font-bold flex items-center justify-center shrink-0"><Smartphone className="w-3.5 h-3.5" /></span><span>Abre <strong>VIP Admin</strong> desde el ícono nuevo.</span></li>
          </ol>
        </Modal>
      )}
    </div>
  );
}
