import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import Header from './components/Header';
import LeadForm from './components/LeadForm';
import EngineStartButton from './components/EngineStartButton';
import SpinningProgress from './components/SpinningProgress';
import PrizeVoucher from './components/PrizeVoucher';
import QueueWaitingProgress from './components/QueueWaitingProgress';
import MailWheel, { MAIL_SPIN_MS } from './components/MailWheel';
import MailSteps from './components/MailSteps';
import { mobileAudio } from './utils/mobileSound';
import { ShieldCheck, AlertTriangle, Info, ArrowRight, Tv, Eye, ArrowUp, Sparkles } from 'lucide-react';

const isProduction = typeof window !== 'undefined' && !/^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname); // todo host que no sea local (mvevip.com, CloudFront de pruebas, dominio nuevo)

const API_URL = isProduction
  ? (typeof window !== 'undefined' ? window.location.origin : '')
  : (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:5500` : 'http://localhost:5500');

const WS_URL = isProduction
  ? (import.meta.env.VITE_WS_URL || '')
  : (typeof window !== 'undefined' ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.hostname}:5500` : 'ws://localhost:5500');

import TurnstileWidget from './components/TurnstileWidget';
import { getMobileBrandConfig, applyMobileBrandAttribute, channelUrl } from './brand';

// Obtener o generar identificador único de sesión/dispositivo aislado
function getOrCreateDeviceId() {
  try {
    let id = sessionStorage.getItem('vip_device_id');
    if (!id) {
      id = 'dev_' + Math.random().toString(36).substring(2, 12) + '_' + Date.now().toString(36);
      sessionStorage.setItem('vip_device_id', id);
    }
    return id;
  } catch (e) {
    return 'temp_' + Date.now();
  }
}

// Canal Correo desde el correo de Brevo: ?view=mail&correo=<email>&c=<clave de campaña> (o &t=<token firmado>)
function readCrmParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('correo') || params.get('email') || '';
    // Brevo inserta el correo sin codificar: un "+" llega como espacio al decodificar la URL
    const email = raw.trim().replace(/ /g, '+').toLowerCase();
    const token = (params.get('t') || '').trim();
    const campaignKey = (params.get('c') || '').trim();
    return { email, token, campaignKey };
  } catch (e) {
    return { email: '', token: '', campaignKey: '' };
  }
}

// Se quita el correo/token de la barra de direcciones para que no se compartan ni viajen en capturas o referers
function stripCrmParamsFromUrl(eventKey) {
  try {
    const url = new URL(window.location.href);
    // Se fija el evento resuelto: sin `c` en la URL, una recarga lo recalcularía mal (campana_cuotas sin ev = Riobamba)
    if (eventKey) url.searchParams.set('ev', eventKey);
    ['correo', 'email', 't', 'c'].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  } catch (e) {
    // sin efecto
  }
}

export default function App() {
  const brand = getMobileBrandConfig();
  const screenId = brand.screenId;

  useEffect(() => {
    applyMobileBrandAttribute();
  }, []);

  const [gameState, setGameState] = useState('FORM'); // 'FORM' | 'READY_TO_SPIN' | 'WAITING_QUEUE' | 'SPINNING' | 'WON'
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    accept_privacy: true,
    dream_destination: ''
  });
  const [destinations, setDestinations] = useState([]);
  const [errors, setErrors] = useState({});
  const [spinResult, setSpinResult] = useState(null);
  const [apiError, setApiError] = useState(null);
  const [alreadyPlayedNotice, setAlreadyPlayedNotice] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [queueInfo, setQueueInfo] = useState({ queueId: null, position: 1, ticketCode: null });
  // Canal Correo con enlace de Brevo: búsqueda del cliente en el CRM antes de mostrar nada
  const crmParamsRef = useRef(null);
  if (crmParamsRef.current === null) {
    crmParamsRef.current = brand.isMail ? readCrmParams() : { email: '', token: '', campaignKey: '' };
  }
  const [bootstrapping, setBootstrapping] = useState(Boolean(crmParamsRef.current.email));
  const [crmFlow, setCrmFlow] = useState(null); // 'direct' (pasó directo) | 'corrected' (corrigió datos) | null (enlace abierto)
  const crmCtxRef = useRef(null); // { email, token, campaignKey, flow }
  const [crmPhoneHint, setCrmPhoneHint] = useState(''); // celular enmascarado del CRM (nunca el completo)
  // Ferias: datos de la feria (del servidor) y cierre (domingo 15-nov 22:00): ya no se aceptan participaciones nuevas
  const [eventInfo, setEventInfo] = useState(null);
  const [eventClosed, setEventClosed] = useState(false);
  const lookupStartedRef = useRef(false);

  // Canal Correo: ruleta propia en el celular
  const [mailPrizes, setMailPrizes] = useState([]);
  const [wheelAngle, setWheelAngle] = useState(0);
  const wheelAngleRef = useRef(0);

  const socketRef = useRef(null);
  const deviceIdRef = useRef(getOrCreateDeviceId());
  const queuePollingRef = useRef(null);
  const queueTicketCodeRef = useRef(null);
  const isTriggeringTurnRef = useRef(false);

  // Canal Correo: cargar los premios del canal para dibujar la ruleta
  useEffect(() => {
    if (!brand.isMail) return;
    const fetchMailPrizes = async () => {
      try {
        const res = await fetch(`${API_URL}/api/prizes?stand=${brand.mailStand || 'mail'}`);
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) setMailPrizes(json.data);
      } catch (e) {
        console.warn('Error cargando premios:', e);
      }
    };
    fetchMailPrizes();
  }, []);

  // Cargar lista de destinos activos desde la API (no aplica al canal Correo)
  useEffect(() => {
    if (brand.isMail) return;
    const fetchDestinations = async () => {
      try {
        const res = await fetch(`${API_URL}/api/destinations`);
        const json = await res.json();
        if (json.success && json.data && json.data.length > 0) {
          setDestinations(json.data);
          const defaultDest = json.data.find(d => d.is_default);
          if (defaultDest) {
            setFormData(prev => ({
              ...prev,
              dream_destination: prev.dream_destination || defaultDest.name
            }));
          }
        }
      } catch (e) {
        console.warn('Error cargando destinos:', e);
      }
    };
    fetchDestinations();
  }, []);

  // Notificar al stand que un usuario escaneó el QR / abrió la app
  const pingScreenActivity = () => {
    // El canal Correo nunca debe despertar ni notificar pantallas de stand
    if (brand.isMail) return;
    try {
      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('USER_ENGAGED', { screenId });
      }
      fetch(`${API_URL}/api/screen/activity?screen_id=${screenId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      }).catch(() => {});
    } catch (e) {}
  };

  useEffect(() => {
    pingScreenActivity();
  }, [screenId]);

  useEffect(() => {
    // El canal Correo no usa sockets (sin sala, sin cola, sin pantalla)
    if (brand.isMail || !WS_URL) {
      return;
    }

    const socket = io(WS_URL, {
      transports: ['websocket'],
      reconnectionAttempts: 2,
      reconnectionDelay: 5000,
      timeout: 3000
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[Mobile] Conectado a socket:', socket.id);
      socket.emit('JOIN_ROOM', { screenId, role: 'mobile' });
      socket.emit('USER_ENGAGED', { screenId });
    });

    // Evento en tiempo real: ¡Es tu turno de acelerar en la pantalla!
    socket.on('QUEUE_YOUR_TURN', (data) => {
      console.log('[Mobile] Evento QUEUE_YOUR_TURN recibido:', data?.ticketCode, 'esperando:', queueTicketCodeRef.current);
      if (data && data.ticketCode && queueTicketCodeRef.current && data.ticketCode === queueTicketCodeRef.current) {
        console.log('[Mobile] ¡Coincidencia de ticket! Arrancando turno...');
        triggerPlayerTurn();
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [screenId]);

  // Transición a disparo de turno: Vibración táctil doble + inicio de ruleta
  const triggerPlayerTurn = () => {
    if (isTriggeringTurnRef.current) return;
    isTriggeringTurnRef.current = true;

    if (queuePollingRef.current) {
      clearInterval(queuePollingRef.current);
      queuePollingRef.current = null;
    }

    setGameState('SPINNING');
    setIsSubmitting(false);

    // Duración de giro en sincronía con la pantalla: 8 segundos
    setTimeout(() => {
      setGameState('WON');
    }, 8000);
  };

  // Polling de cola de respaldo cada 1.5s en caso de que el socket esté reconectando
  useEffect(() => {
    if (gameState === 'WAITING_QUEUE' && queueInfo.queueId) {
      queuePollingRef.current = setInterval(async () => {
        try {
          const res = await fetch(`${API_URL}/api/spin/queue/status?queue_id=${queueInfo.queueId}&screen_id=${screenId}`);
          if (!res.ok) return;
          const json = await res.json();
          if (json.success && json.data) {
            const { status, position } = json.data;
            if (status === 'SPINNING') {
              console.log('[Mobile Polling] El backend indica que nuestro turno comenzó!');
              triggerPlayerTurn();
            } else if (status === 'COMPLETED') {
              setGameState('WON');
              if (queuePollingRef.current) clearInterval(queuePollingRef.current);
            } else if (status === 'WAITING') {
              setQueueInfo(prev => ({ ...prev, position }));
            }
          }
        } catch (err) {}
      }, 1500);
    } else {
      if (queuePollingRef.current) {
        clearInterval(queuePollingRef.current);
        queuePollingRef.current = null;
      }
    }

    return () => {
      if (queuePollingRef.current) {
        clearInterval(queuePollingRef.current);
        queuePollingRef.current = null;
      }
    };
  }, [gameState, queueInfo.queueId, screenId]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: null }));
    }
    pingScreenActivity();
  };

  const validate = (data = formData) => {
    const newErrors = {};
    if (!data.name.trim() || data.name.trim().length < 3) {
      newErrors.name = 'Por favor ingresa tu nombre y apellido completos.';
    }

    // Validación estricta celular Ecuador: 10 dígitos iniciando con 09
    const ecuadorRegex = /^09\d{8}$/;
    if (!data.phone || !ecuadorRegex.test(data.phone)) {
      newErrors.phone = 'Ingresa un número de celular de Ecuador válido (10 dígitos iniciando con 09, ej: 0991234567).';
    }

    // Validación email RFC
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!data.email || !emailRegex.test(data.email.trim())) {
      newErrors.email = 'Ingresa un correo electrónico válido (ej: usuario@gmail.com).';
    }

    // Validación obligatoria: aceptación de políticas de privacidad
    if (!data.accept_privacy) {
      newErrors.accept_privacy = 'Debes aceptar las políticas de privacidad para participar.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Paso 1 -> Paso 2: Valida los campos y avanza a la pantalla del botón Start
  const handleProceedToSpin = () => {
    if (!validate()) {
      setApiError('Por favor revisa los campos obligatorios en rojo.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (import.meta.env.VITE_TURNSTILE_SITE_KEY && !turnstileToken) {
      setApiError('Por favor verifica el comprobante anti-bot antes de continuar.');
      return;
    }

    setApiError(null);
    // Si venía del correo y revisó/corrigió sus datos, ya no es "directo" (aceptó las políticas en el formulario)
    if (crmCtxRef.current) {
      crmCtxRef.current.flow = 'corrected';
      setCrmFlow('corrected');
    }
    setGameState('READY_TO_SPIN');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Canal Correo: gira la ruleta del celular hasta el sector del premio que ya decidió el servidor
  const spinMailWheel = (winner) => {
    const total = mailPrizes.length || winner.totalSlices || 6;
    const sliceAngle = 360 / total;

    let targetIndex = mailPrizes.findIndex(p => p.id === winner.id);
    if (targetIndex < 0) targetIndex = typeof winner.sliceIndex === 'number' ? winner.sliceIndex : 0;

    const targetSliceCenter = targetIndex * sliceAngle + sliceAngle / 2;
    const targetModAngle = (360 - (targetSliceCenter % 360)) % 360;
    const currentMod = wheelAngleRef.current % 360;

    let delta = (targetModAngle - currentMod) % 360;
    if (delta < 0) delta += 360;
    if (delta === 0) delta = 360;

    const newAngle = wheelAngleRef.current + 360 * 7 + delta;
    wheelAngleRef.current = newAngle;
    setWheelAngle(newAngle);
  };

  // Paso 2: Dispara el giro de la ruleta hacia el stand
  const handleStartSpin = async () => {
    if (isSubmitting) return;

    // Flujo directo desde el correo: los datos los lee el servidor del CRM; el navegador no los envía ni los tiene
    const isDirect = Boolean(crmCtxRef.current && crmCtxRef.current.flow === 'direct');
    const data = formData;

    if (!isDirect && !validate(data)) {
      setGameState('FORM');
      setApiError('Por favor revisa los campos obligatorios en rojo.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    
    // Si hay llave de Turnstile configurada pero aún no se ha obtenido el token
    if (!isDirect && import.meta.env.VITE_TURNSTILE_SITE_KEY && !turnstileToken) {
      setGameState('FORM');
      setApiError('Por favor verifica el comprobante anti-bot antes de continuar.');
      return;
    }

    setApiError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/api/spin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isDirect ? {} : data),
          screen_id: screenId,
          device_id: deviceIdRef.current,
          turnstile_token: turnstileToken || 'BYPASS_DEV',
          ...(crmCtxRef.current
            ? {
                crm_email: crmCtxRef.current.email,
                c: crmCtxRef.current.campaignKey,
                t: crmCtxRef.current.token,
                crm_flow: crmCtxRef.current.flow
              }
            : {})
        })
      });

      const json = await response.json();

      if (!response.ok || !json.success) {
        // El canal se deshabilitó mientras el cliente estaba en la página: se le lleva al canal por defecto
        if (json.code === 'CHANNEL_DISABLED' && json.default) {
          window.location.replace(channelUrl(json.default));
          return;
        }
        // La feria ya terminó: no se aceptan participaciones nuevas
        if (json.code === 'EVENT_CLOSED') {
          if (json.event) setEventInfo(json.event);
          setEventClosed(true);
          setIsSubmitting(false);
          return;
        }
        // Los datos del CRM cambiaron o ya no están completos: se pide al cliente que los confirme en el formulario
        if (json.code === 'CRM_INCOMPLETE' && crmCtxRef.current) {
          crmCtxRef.current.flow = 'corrected';
          setCrmFlow('corrected');
        }
        throw new Error(json.message || 'Error al procesar el tiro');
      }

      // CASO 1: Si ya jugó previamente y tiene premio asignado
      if (json.already_played) {
        setAlreadyPlayedNotice(true);
        setSpinResult(json.data);
        setIsSubmitting(false);
        // Mostrar directamente su premio sin girar la ruleta
        setGameState('WON');
        return;
      }

      // CASO MAIL: giro propio en el celular, sin cola ni pantalla
      if (brand.isMail) {
        setAlreadyPlayedNotice(false);
        setSpinResult(json.data);
        setGameState('SPINNING');
        spinMailWheel(json.data.winner);
        setTimeout(() => {
          setIsSubmitting(false);
          setGameState('WON');
        }, MAIL_SPIN_MS + 900);
        return;
      }

      // CASO 2: Entró a la COLA de espera porque la ruleta está ocupada
      if (json.in_queue) {
        setAlreadyPlayedNotice(false);
        setSpinResult(json.data);
        const ticket = json.data?.ticketCode;
        queueTicketCodeRef.current = ticket;
        setQueueInfo({
          queueId: json.queue_id,
          position: json.queue_position || 1,
          ticketCode: ticket
        });
        setGameState('WAITING_QUEUE');
        setIsSubmitting(false);
        return;
      }

      // CASO 3: Primer tiro válido sin cola -> Sincronizar giro inmediato de 8 segundos
      setAlreadyPlayedNotice(false);
      setGameState('SPINNING');
      setSpinResult(json.data);

      setTimeout(() => {
        setIsSubmitting(false);
        setGameState('WON');
      }, 8000);

    } catch (err) {
      console.error('Error enviando tiro:', err);
      setIsSubmitting(false);
      setApiError(err.message || 'No pudimos conectar con el stand. Intenta de nuevo.');
      setGameState('FORM');
    }
  };

  // Canal Correo con enlace de Brevo: buscar al cliente y decidir qué pantalla mostrar
  useEffect(() => {
    if (!brand.isMail || !crmParamsRef.current.email || lookupStartedRef.current) return;
    lookupStartedRef.current = true;
    const { email, token, campaignKey } = crmParamsRef.current;
    stripCrmParamsFromUrl(brand.mailEvent);

    // El correo del enlace se prellena siempre (ya lo tiene el navegador, no revela nada)
    const urlEmailOk = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email);
    const prefillEmail = () => {
      if (urlEmailOk) setFormData((prev) => ({ ...prev, email }));
    };

    (async () => {
      try {
        const qs = `correo=${encodeURIComponent(email)}&c=${encodeURIComponent(campaignKey)}&t=${encodeURIComponent(token)}&ev=${encodeURIComponent(brand.mailEvent || '')}`;
        const res = await fetch(`${API_URL}/api/mail/lookup?${qs}`);
        const json = await res.json();

        if (json.eventInfo) setEventInfo(json.eventInfo);
        // Feria cerrada: se muestra el aviso, salvo que ya haya participado (verá su premio)
        if (json.closed && !json.alreadyPlayed) setEventClosed(true);

        // No encontrado o enlace sin credencial válida: formulario normal con el correo prellenado
        if (!json.success || !json.found) {
          prefillEmail();
          return;
        }

        const d = json.data;
        crmCtxRef.current = { email: json.email, token, campaignKey, flow: json.complete ? 'direct' : 'corrected' };
        setCrmFlow(json.complete ? 'direct' : 'corrected');
        setCrmPhoneHint(d.phoneHint || '');
        // El celular nunca llega al navegador: queda vacío (se muestra enmascarado como ayuda)
        setFormData({ name: d.name, phone: '', email: d.email, accept_privacy: true, dream_destination: '' });

        if (json.complete) {
          // Datos completos y válidos: directo a la ruleta (o a su premio si ya participó)
          setGameState('READY_TO_SPIN');
          if (json.alreadyPlayed) await handleStartSpin();
        } else {
          // Datos incompletos o inválidos: formulario prellenado con los campos a corregir marcados
          const issues = json.issues || [];
          const newErrors = {};
          if (issues.includes('name')) newErrors.name = 'Por favor ingresa tu nombre y apellido completos.';
          if (issues.includes('phone')) newErrors.phone = 'Ingresa un número de celular de Ecuador válido (10 dígitos iniciando con 09, ej: 0991234567).';
          if (issues.includes('email')) newErrors.email = 'Ingresa un correo electrónico válido (ej: usuario@gmail.com).';
          setErrors(newErrors);
        }
      } catch (e) {
        // Sin conexión con la búsqueda: formulario normal
        prefillEmail();
      } finally {
        setBootstrapping(false);
      }
    })();
  }, []);

  // Feria cerrada: se reemplaza el formulario/ruleta por el aviso (quien ya participó sigue viendo su premio)
  const showClosed = brand.isMail && eventClosed && gameState !== 'WON';

  // Canal Correo, paso de la ruleta: toda la pantalla cabe en el alto del dispositivo (sin scroll)
  const isMailPlay = brand.isMail && (gameState === 'READY_TO_SPIN' || gameState === 'SPINNING');

  return (
    <div className={`ford-mobile-shell overflow-x-hidden text-zinc-900 flex flex-col justify-between ${
      isMailPlay ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
    } ${brand.isMail ? 'mail-shell' : 'bg-gradient-to-b from-zinc-100 via-zinc-200 to-zinc-300'}`}>
      {!brand.isMail && <Header />}

      {/* Canal Correo: cabecera de campaña (logo + título) mientras se juega; solo logo al mostrar el premio */}
      {brand.isMail && (gameState === 'FORM' || gameState === 'READY_TO_SPIN' || gameState === 'SPINNING') && (
        <img
          src="/mail-hero.jpg"
          alt="Marketing VIP · Viajes Internacionales Premium. Gira la ruleta y gana"
          className={`mail-hero mx-auto block select-none w-full max-w-md ${isMailPlay ? 'shrink-0 object-cover object-bottom' : ''}`}
          style={isMailPlay ? { aspectRatio: '900 / 452', maxHeight: '26dvh' } : undefined}
          draggable={false}
        />
      )}
      {brand.isMail && !(gameState === 'FORM' || gameState === 'READY_TO_SPIN' || gameState === 'SPINNING') && (
        <div className="w-full flex justify-center pt-3 [@media(max-height:719px)]:hidden">
          <img src="/logotipo.png" alt="Marketing VIP" className="h-12 w-auto drop-shadow-lg" />
        </div>
      )}

      <main className={`flex-1 max-w-md w-full mx-auto px-4 flex flex-col ${
        isMailPlay ? 'py-1 min-h-0' : brand.isMail ? (gameState === 'WON' ? 'py-2 justify-center' : 'py-2 justify-start') : 'py-5 justify-center'
      }`}>
        {brand.isMail && bootstrapping ? (
          <div className="flex flex-col items-center justify-center gap-3 py-14 text-white drop-shadow">
            <div className="w-10 h-10 rounded-full border-4 border-white/30 border-t-white animate-spin" />
            <p className="text-sm font-semibold">Preparando tu ruleta…</p>
          </div>
        ) : showClosed ? (
          <div className="bg-white/95 border-2 border-[#9AC31C] rounded-3xl p-6 shadow-xl text-center">
            <Info className="w-10 h-10 text-[#7A9E14] mx-auto mb-3" />
            <h2 className="font-racing font-black text-xl uppercase text-zinc-900">{brand.isGeneral ? 'La campaña ya terminó' : 'La feria ya terminó'}</h2>
            <p className="text-sm text-zinc-700 mt-2 font-medium">
              {brand.isGeneral
                ? 'La campaña ya finalizó y no se aceptan nuevas participaciones.'
                : eventInfo ? `${eventInfo.fairName} finalizó el ${eventInfo.datesText.split(' al ')[1] || 'domingo 15 de noviembre'}.` : 'La feria ya finalizó.'}
            </p>
            <p className="text-sm text-zinc-600 mt-2">{brand.isGeneral ? '¡Gracias por participar! Pronto tendremos nuevas sorpresas.' : '¡Gracias por acompañarnos! Pronto tendremos nuevas sorpresas.'}</p>
          </div>
        ) : (
        <>
        {gameState === 'FORM' && (
          <div className="bg-white/95 border border-zinc-200/80 rounded-3xl p-5 shadow-xl shadow-zinc-400/20 backdrop-blur-md flex flex-col items-center">
            {/* Canal Correo: encontramos al cliente pero sus datos requieren revisión */}
            {brand.isMail && crmFlow === 'corrected' && (
              <div className="w-full mb-3 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 text-xs flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Encontramos tus datos. Por seguridad, vuelve a escribir tu celular y revisa los campos marcados.</span>
              </div>
            )}
            {apiError && (
              <div className="w-full mb-3 p-3 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{apiError}</span>
              </div>
            )}

            <LeadForm
              formData={formData}
              onChange={handleInputChange}
              errors={errors}
              destinations={destinations}
              hideDestinations={brand.isFord || brand.isMail}
              phoneHint={crmPhoneHint}
              {...(brand.isMail ? { title: 'Completa tus datos', subtitle: 'Regístrate para girar la ruleta y descubrir tu premio' } : {})}
            />

            <div className="my-2 w-full flex justify-center">
              <TurnstileWidget
                onVerify={(token) => {
                  setTurnstileToken(token);
                  setApiError(null);
                }}
                onError={() => setTurnstileToken(null)}
              />
            </div>

            {/* Alerta de Error Adicional cerca al botón Engine Start */}
            {apiError && (
              <div className="w-full my-2 p-3 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs flex items-center gap-2 shadow-sm">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{apiError}</span>
              </div>
            )}

            {/* Botón Principal Paso 1: ¡Juega y Gana! */}
            <button
              type="button"
              onClick={handleProceedToSpin}
              className="ford-primary-btn w-full mt-3 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-[#9AC31C] via-[#b2dc27] to-[#84A816] hover:brightness-110 active:scale-98 text-black font-racing font-black text-base uppercase tracking-wider shadow-lg shadow-[#9AC31C]/30 flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <span>{brand.isMail ? 'Continuar' : '¡Juega y Gana!'}</span>
              <ArrowRight className="w-5 h-5 stroke-[2.5]" />
            </button>

            <div className="flex items-center gap-1.5 text-zinc-500 text-[11px] mt-2.5 text-center font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>{brand.isMail ? 'Solo 1 participación por persona' : `Stand #${screenId} • Solo 1 participación por persona`}</span>
            </div>
          </div>
        )}

        {/* PASO 2: PANTALLA DE LANZAMIENTO (AVISO SUPERIOR + BOTÓN START CENTRADO) */}
        {/* PASO 2 (CANAL CORREO): RULETA CON EL BOTÓN JUGAR Y GANAR EN EL CENTRO + 3 PASOS (todo sin scroll) */}
        {isMailPlay && (
          <div className="flex-1 min-h-0 flex flex-col items-center text-center">
            {apiError && (
              <div className="w-full mb-1 p-2 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs flex items-center justify-center gap-2 shadow-sm shrink-0">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{apiError}</span>
              </div>
            )}

            <div className="flex-1 min-h-0 w-full">
              {mailPrizes.length > 0 ? (
                <MailWheel
                  prizes={mailPrizes}
                  rotationAngle={wheelAngle}
                  isSpinning={gameState === 'SPINNING' || isSubmitting}
                  disabled={isSubmitting || gameState === 'SPINNING'}
                  onStart={handleStartSpin}
                />
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-white font-semibold animate-pulse">Cargando ruleta...</div>
              )}
            </div>

            <div className="w-full shrink-0 pt-1.5">
              <MailSteps fair={brand.isFair} general={brand.isGeneral} />
              <div className="flex items-center justify-center gap-2 text-[11px] text-white font-medium drop-shadow pt-1.5 pb-1">
                <span className="truncate">Participante: <strong className="font-bold">{formData.name}</strong></span>
                {gameState === 'READY_TO_SPIN' && (
                  <button
                    type="button"
                    onClick={() => { setApiError(null); setGameState('FORM'); }}
                    disabled={isSubmitting}
                    className="underline text-white/90 hover:text-white cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    ← Corregir mis datos
                  </button>
                )}
              </div>
              {crmFlow === 'direct' && (
                <p className="text-[10px] leading-tight text-white/85 drop-shadow pb-1">
                  Al jugar aceptas las{' '}
                  <a href="https://www.mvevip.com/privacidad" target="_blank" rel="noopener noreferrer" className="underline">
                    políticas de privacidad
                  </a>.
                </p>
              )}
            </div>
          </div>
        )}

        {!brand.isMail && gameState === 'READY_TO_SPIN' && (
          <div className="bg-white/95 border border-zinc-200/80 rounded-3xl p-5 shadow-xl shadow-zinc-400/20 backdrop-blur-md min-h-[72vh] flex flex-col justify-between items-center text-center">
            {/* 1. MENSAJE EN LA PARTE SUPERIOR */}
            <div className="w-full max-w-sm pt-1">
              <div className="ford-callout-box p-3.5 rounded-2xl bg-zinc-900 border-2 border-[#9AC31C] text-white shadow-[0_0_25px_rgba(154,195,28,0.35)] transition-all">
                <div className="flex items-center justify-center gap-2 font-racing font-black text-sm tracking-widest text-[#9AC31C] uppercase">
                  <Tv className="w-4 h-4 text-[#9AC31C] shrink-0" />
                  <span>¡MIRA LA PANTALLA GIGANTE!</span>
                  <Eye className="w-4 h-4 text-[#9AC31C] shrink-0" />
                </div>
                <p className="text-xs text-zinc-300 mt-1 font-medium flex items-center justify-center gap-1">
                  <ArrowUp className="w-3.5 h-3.5 text-[#9AC31C] animate-bounce shrink-0" />
                  <span>Levanta la mirada hacia el stand y presiona el botón para girar</span>
                  <ArrowUp className="w-3.5 h-3.5 text-[#9AC31C] animate-bounce shrink-0" />
                </p>
              </div>
            </div>

            {apiError && (
              <div className="w-full my-2 p-3 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs flex items-center justify-center gap-2 shadow-sm">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{apiError}</span>
              </div>
            )}

            {/* 2. BOTÓN DE START ENGINE CENTRADO HORIZONTAL Y VERTICALMENTE */}
            <div className="flex-1 flex flex-col items-center justify-center my-4 w-full">
              <EngineStartButton
                onClick={handleStartSpin}
                disabled={isSubmitting}
                loading={isSubmitting}
                showCallouts={false}
              />
            </div>

            {/* 3. PARTE INFERIOR: IDENTIFICACIÓN DEL JUGADOR Y RETORNO */}
            <div className="w-full pt-3 border-t border-zinc-200/80 flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1.5 text-xs text-zinc-600 font-medium">
                <Sparkles className="w-3.5 h-3.5 text-[#9AC31C]" />
                <span>Piloto: <strong className="text-zinc-900 font-bold">{formData.name}</strong></span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setApiError(null);
                  setGameState('FORM');
                }}
                disabled={isSubmitting}
                className="text-xs text-zinc-500 hover:text-zinc-800 underline font-sans transition-colors cursor-pointer py-1 disabled:opacity-50"
              >
                ← Corregir mis datos
              </button>
            </div>
          </div>
        )}

        {gameState === 'WAITING_QUEUE' && (
          <div className="bg-white/95 border border-zinc-200/80 rounded-3xl p-4 shadow-xl shadow-zinc-400/20 backdrop-blur-md">
            <QueueWaitingProgress
              queuePosition={queueInfo.position}
              leadName={formData.name}
            />
          </div>
        )}

        {!brand.isMail && gameState === 'SPINNING' && (
          <div className="bg-white/95 border border-zinc-200/80 rounded-3xl p-4 shadow-xl shadow-zinc-400/20 backdrop-blur-md">
            <SpinningProgress />
          </div>
        )}

        {gameState === 'WON' && spinResult && (
          <div className="flex flex-col items-center">
            {alreadyPlayedNotice && (
              <div className={`w-full rounded-2xl bg-amber-50 border border-amber-300 text-amber-800 flex items-center gap-2 shadow-sm ${brand.isMail ? 'mb-2 p-2 text-[11px] leading-tight [@media(max-height:799px)]:hidden' : 'mb-3 p-3 text-xs'}`}>
                <Info className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {brand.isMail
                    ? (brand.isFair
                      ? '¡Ya participaste con este contacto! Aquí tienes tu premio y dónde canjearlo.'
                      : brand.isGeneral
                        ? '¡Ya participaste con este contacto! Aquí tienes tu premio.'
                        : '¡Ya participaste con este contacto! Aquí tienes tu premio y tu cita.')
                    : '¡Ya registraste tu tiro con este contacto! Aquí tienes tu pase para canjear en el stand.'}
                </span>
              </div>
            )}
            <PrizeVoucher result={spinResult} />
          </div>
        )}
        </>
        )}
      </main>

      <footer className={`w-full ${isMailPlay ? 'py-1.5' : 'py-2.5'} px-4 text-center text-[10px] font-sans shrink-0 ${brand.isMail ? 'bg-[#0B2A4A]/80 text-white/80' : 'bg-white/80 border-t border-zinc-300 text-zinc-500'}`}>
        <div>{brand.footerText}</div>
        {!isProduction && (
          <div className="font-mono font-bold text-amber-600 text-[9px] mt-0.5 tracking-wider">
            [ENTORNO LOCAL 💻 - {brand.isMail ? 'CANAL CORREO' : `STAND #${screenId}`}]
          </div>
        )}
      </footer>
    </div>
  );
}
