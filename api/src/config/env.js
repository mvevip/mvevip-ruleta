const path = require('path');
const dotenv = require('dotenv');

// Cargar .env de la raíz del proyecto si existe
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
// Fallback a .env en carpeta actual
dotenv.config();

module.exports = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: process.env.PORT_API || 5500,
  DB: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    database: process.env.DB_NAME || 'marketingvip_roulette',
    user: process.env.DB_USER || 'vip_user',
    password: process.env.DB_PASSWORD || 'vip_secure_password',
  },
  COMPANY: {
    name: process.env.COMPANY_NAME || 'Marketing VIP',
    slogan: process.env.COMPANY_SLOGAN || 'Especialistas en sueños',
    whatsapp: process.env.WHATSAPP_NUMBER || '593987933325'
  },
  // Notificaciones push (Web Push / VAPID). Sin claves, las notificaciones quedan desactivadas (el resto del sistema no cambia).
  PUSH: {
    publicKey: (process.env.VAPID_PUBLIC_KEY || '').trim(),
    privateKey: (process.env.VAPID_PRIVATE_KEY || '').trim(),
    // Identifica al remitente ante los servicios de push (Google, Apple, Mozilla): una URL, no datos personales
    subject: (process.env.VAPID_SUBJECT || 'https://autos.mvevip.com').trim()
  },
  // Correo de bienvenida por Brevo (Lambda mvevip-brevo detrás de API Gateway). Sin remitente, queda desactivado.
  BREVO: {
    apiUrl: (process.env.BREVO_API_URL || 'https://nd29o09h3i.execute-api.us-west-2.amazonaws.com/prod').trim().replace(/\/+$/, ''),
    senderEmail: (process.env.BREVO_SENDER_EMAIL || '').trim(),
    senderName: (process.env.BREVO_SENDER_NAME || 'Marketing VIP').trim(),
    replyEmail: (process.env.BREVO_REPLY_EMAIL || '').trim()
  },
  SECURITY: {
    // PIN histórico: ya NO es una credencial de acceso salvo que ADMIN_LEGACY_PIN=true (transición).
    // También sirve como clave de arranque para crear el primer superadmin. Sin valor por defecto.
    adminPin: (process.env.ADMIN_PIN || '').trim().toUpperCase(),
    legacyPin: String(process.env.ADMIN_LEGACY_PIN || '').toLowerCase() === 'true',
    // Firma de sesiones del Admin y cifrado del secreto MFA (sin ellas el login con usuarios queda deshabilitado)
    sessionSecret: (process.env.ADMIN_SESSION_SECRET || '').trim(),
    mfaEncKey: (process.env.MFA_ENC_KEY || '').trim(),
    turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY || '',
    // Clave para firmar los enlaces del correo (?correo=...&t=...). Sin clave, la búsqueda por correo queda deshabilitada.
    // Clave del kiosco (pantalla del botón): protege iniciar el giro y confirmar la impresión. Sin clave, esas rutas quedan deshabilitadas.
    kioskKey: (process.env.KIOSK_KEY || '').trim(),
    // Una clave por kiosco (KIOSK_01 = KIOSK_KEY histórica; Riobamba y Ambato tienen la suya). Sin clave -> 503 en ese kiosco.
    kioskKeys: {
      KIOSK_01: (process.env.KIOSK_KEY || '').trim(),
      RIO_KIOSK: (process.env.KIOSK_KEY_RIO || '').trim(),
      AMB_KIOSK: (process.env.KIOSK_KEY_AMB || '').trim()
    },
    mailTokenSecret: process.env.MAIL_TOKEN_SECRET || '',
    allowedOrigins: (process.env.ALLOWED_ORIGINS || 'https://autos.mvevip.com,https://mvevip.com,http://localhost:5500,http://localhost:5502,http://localhost:5503,http://localhost:5504')
      .split(',')
      .map(origin => origin.trim())
      .filter(Boolean)
  }
};
