const rateLimit = require('express-rate-limit');

// Limitador para giros de ruleta (Evita que scripts vacíen premios rápidamente)
const spinLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  max: 12, // Hasta 12 intentos por minuto por conexión
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Demasiadas solicitudes de giro desde esta conexión. Por favor espera 1 minuto.'
  }
});

// Limitador para la búsqueda de clientes del correo (evita barridos de correos)
const lookupLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Demasiadas consultas desde esta conexión. Espera 1 minuto.'
  }
});

// Limitador para endpoints administrativos (Protege contra ataques de fuerza bruta al PIN)
const adminLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  max: 60, // Hasta 60 peticiones FALLIDAS por minuto por IP (PIN incorrecto, validaciones): freno a la fuerza bruta
  // Las peticiones correctas no cuentan: varios equipos del stand comparten la misma conexión y el panel consulta con frecuencia
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Demasiadas solicitudes administrativas. Por favor espera un momento.'
  }
});

// Limitador de inicio de sesión (solo cuenta los intentos fallidos; el bloqueo real por cuenta está en la base de datos)
const authLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' }
});

// Limitador general de la API
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  skip: (req) => {
    // No limitar health check ni polling ultra ligero de pantalla de feria
    return req.path === '/health' || req.path.endsWith('/spin/latest') || req.path.endsWith('/screen/activity') || req.path.endsWith('/kiosk/state');
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Límite de solicitudes superado. Intenta nuevamente en breve.'
  }
});

module.exports = {
  spinLimiter,
  lookupLimiter,
  adminLimiter,
  authLimiter,
  globalLimiter
};
