import { useState, useEffect, useRef, useCallback } from 'react';
import { getScreenBrandConfig } from '../brand';

const isProduction = typeof window !== 'undefined' && !/^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname); // todo host que no sea local (mvevip.com, CloudFront de pruebas, dominio nuevo)

const API_URL = isProduction
  ? (typeof window !== 'undefined' ? window.location.origin : '')
  : (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:5500` : 'http://localhost:5500');

export default function useRemoteDisplaySync(screenKey = 'roulette', socket = null) {
  const brand = getScreenBrandConfig();
  const stand = brand.stand;
  // Cada stand guarda su propia copia de la configuración (Autos conserva la clave histórica sin prefijo)
  const storageKey = stand === 'autos'
    ? `vip_display_config_${screenKey}`
    : `vip_display_config_${stand}_${screenKey}`;
  const [displayConfig, setDisplayConfig] = useState(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (_) {}
    return {
      orientation: 'auto',
      slide_duration: 8,
      layout_ratio: '55/45'
    };
  });
  const [isConfigLoaded, setIsConfigLoaded] = useState(() => {
    try {
      return typeof window !== 'undefined' && Boolean(localStorage.getItem(storageKey));
    } catch (_) {
      return false;
    }
  });
  const [sliderImages, setSliderImages] = useState([]);
  const [lastVersion, setLastVersion] = useState(0);
  const [lastSyncTime, setLastSyncTime] = useState(Date.now());
  const isFetchingRef = useRef(false);

  // Cargar datos completos (configuraciones e imágenes)
  const refreshAllData = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      // 1. Obtener configuraciones de pantallas para el stand activo
      const resConfig = await fetch(`${API_URL}/api/displays/config?stand=${encodeURIComponent(stand)}`);
      if (resConfig.ok) {
        const jsonConfig = await resConfig.json();
        if (jsonConfig.success && jsonConfig.configs) {
          const myConfig = jsonConfig.configs[screenKey] || {
            orientation: 'auto',
            slide_duration: 8,
            layout_ratio: '55/45'
          };
          setDisplayConfig(myConfig);
          try {
            localStorage.setItem(storageKey, JSON.stringify(myConfig));
          } catch (_) {}
          if (jsonConfig.version) setLastVersion(jsonConfig.version);
        }
      }

      // 2. Si la pantalla utiliza slider (slider o combo), cargar imágenes activas del stand
      if (screenKey === 'slider' || screenKey === 'combo') {
        const resImages = await fetch(`${API_URL}/api/displays/slider-images?stand=${encodeURIComponent(stand)}`);
        if (resImages.ok) {
          const jsonImages = await resImages.json();
          if (jsonImages.success && Array.isArray(jsonImages.images)) {
            setSliderImages(jsonImages.images);
          }
        }
      }

      setLastSyncTime(Date.now());
    } catch (err) {
      console.warn('[useRemoteDisplaySync] Error actualizando datos remotos:', err);
    } finally {
      setIsConfigLoaded(true);
      isFetchingRef.current = false;
    }
  }, [screenKey, storageKey, stand]);

  // Carga inicial al montar
  useEffect(() => {
    refreshAllData();
  }, [refreshAllData]);

  // 1. Escuchar eventos Socket.io si están disponibles
  useEffect(() => {
    if (!socket) return;

    const handleRemoteReload = (data) => {
      if (data?.stand && data.stand !== stand) return;
      console.log('[useRemoteDisplaySync] Recibido ADMIN_REMOTE_RELOAD por socket:', data);
      if (data?.action === 'FORCE_RELOAD') {
        window.location.reload();
      } else {
        refreshAllData();
      }
    };

    socket.on('ADMIN_REMOTE_RELOAD', handleRemoteReload);
    return () => {
      socket.off('ADMIN_REMOTE_RELOAD', handleRemoteReload);
    };
  }, [socket, refreshAllData, stand]);

  // 2. Polling ultra ligero de verificación de versión cada 3.5 segundos
  useEffect(() => {
    const pollInterval = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/api/displays/sync?stand=${encodeURIComponent(stand)}`);
        if (!res.ok) return;
        const data = await res.json();

        if (data.success && data.version) {
          // Si es la primera versión detectada
          if (lastVersion === 0) {
            setLastVersion(data.version);
            return;
          }

          // Si el servidor emitió una nueva versión
          if (data.version > lastVersion) {
            console.log(`[useRemoteDisplaySync] Nueva versión detectada (${stand}): ${data.version} vs anterior: ${lastVersion}`);
            setLastVersion(data.version);

            if (data.action === 'FORCE_RELOAD') {
              console.log('[useRemoteDisplaySync] Ejecutando recarga forzada...');
              window.location.reload();
            } else {
              refreshAllData();
            }
          }
        }
      } catch (_) {
        // Silenciar errores de red intermitentes en la feria
      }
    }, 3500);

    return () => clearInterval(pollInterval);
  }, [lastVersion, refreshAllData, stand]);

  return {
    displayConfig,
    isConfigLoaded,
    sliderImages,
    lastSyncTime,
    refreshAllData,
    apiUrl: API_URL,
    stand
  };
}

