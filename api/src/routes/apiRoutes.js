const express = require('express');
const router = express.Router();
const rouletteController = require('../controllers/rouletteController');
const leadsController = require('../controllers/leadsController');
const destinationsController = require('../controllers/destinationsController');
const displaysController = require('../controllers/displaysController');
const testUsersController = require('../controllers/testUsersController');
const mailController = require('../controllers/mailController');
const channelsController = require('../controllers/channelsController');
const eventsController = require('../controllers/eventsController');
const pushController = require('../controllers/pushController');
const kioskController = require('../controllers/kioskController');
const qrController = require('../controllers/qrController');
const emailController = require('../controllers/emailController');
const { spinLimiter, adminLimiter, authLimiter, lookupLimiter } = require('../middlewares/rateLimiter');
const { requireAuth, requireModule, requireSuperadmin } = require('../middlewares/authMiddleware');
const authController = require('../controllers/authController');
const usersController = require('../controllers/usersController');
const { verifyTurnstile } = require('../middlewares/turnstileMiddleware');

// Rutas Públicas de Ruleta & Destinos
router.get('/prizes', rouletteController.getPrizes);
router.post('/spin', spinLimiter, verifyTurnstile, rouletteController.processSpin);
router.get('/spin/latest', rouletteController.getLatestSpin);
router.get('/spin/queue/status', rouletteController.getQueueStatus);
router.post('/spin/queue/next', rouletteController.nextInQueue);
router.post('/screen/activity', rouletteController.recordScreenActivity);
router.get('/ticket/:code', rouletteController.verifyTicket);
router.get('/destinations', destinationsController.getDestinations);

// Canales de acceso habilitados y canal por defecto (el frontend móvil lo consulta al abrir)
router.get('/channels', channelsController.getPublicChannels);

// Kiosco de 2 pantallas (KIOSK_01): registro desde el celular, botón en la pantalla de abajo, giro en la de arriba
router.post('/kiosk/register', spinLimiter, verifyTurnstile, kioskController.registerParticipant);
router.get('/kiosk/state', kioskController.getState);
router.post('/kiosk/start', adminLimiter, kioskController.requireKioskKey, kioskController.startSpin);
router.post('/kiosk/revealed', adminLimiter, kioskController.markRevealed);
router.post('/kiosk/printed', adminLimiter, kioskController.requireKioskKey, kioskController.reportPrinted);
router.post('/admin/kiosk/reprint/:code', adminLimiter, requireModule('redeem'), kioskController.requestReprint);

// QR dinámicos: /api/q/<slug> redirige (302 sin caché) al destino que se elige en el Admin y cuenta el escaneo
router.get('/q/:slug', qrController.redirect);
router.get('/admin/qr', adminLimiter, requireModule('qr'), qrController.list);
router.post('/admin/qr', adminLimiter, requireModule('qr'), qrController.create);
router.put('/admin/qr/:id', adminLimiter, requireModule('qr'), qrController.update);
router.delete('/admin/qr/:id', adminLimiter, requireModule('qr'), qrController.remove);
router.get('/admin/qr/:id/stats', adminLimiter, requireModule('qr'), qrController.stats);

// Correo de bienvenida por Brevo (plantilla por frente, prueba y registro de envíos)
router.get('/admin/email', adminLimiter, requireModule('welcome_email'), emailController.overview);
router.put('/admin/email/:stand', adminLimiter, requireModule('welcome_email'), emailController.save);
router.post('/admin/email/:stand/test', adminLimiter, requireModule('welcome_email'), emailController.test);

// Canal Correo (Brevo): búsqueda del cliente en el CRM por correo + token firmado
router.get('/mail/lookup', lookupLimiter, mailController.lookupMailClient);

// Rutas Públicas de Cartelería Digital y Sincronización
router.get('/displays/config', displaysController.getDisplaysConfig);
router.get('/displays/slider-images', displaysController.getSliderImages);
router.get('/displays/sync', displaysController.getSyncStatus);

// Rutas Administrativas de Premios y Canjes (Protegidas con PIN y Rate Limit)
router.post('/ticket/:code/redeem', adminLimiter, requireModule('redeem'), rouletteController.redeemTicket);
router.get('/admin/prizes', adminLimiter, requireModule('prizes', ['dashboard']), rouletteController.getAdminPrizes);
router.post('/admin/prizes', adminLimiter, requireModule('prizes', ['dashboard']), rouletteController.createPrize);
router.put('/admin/prizes/:id', adminLimiter, requireModule('prizes', ['dashboard']), rouletteController.updatePrize);

// Rutas Administrativas de Canales de acceso (habilitar/deshabilitar y canal por defecto)
router.get('/admin/channels', adminLimiter, requireModule('channels'), channelsController.getAdminChannels);
// Notificaciones push del Admin (VAPID): la clave pública es la única ruta pública
router.get('/push/public-key', pushController.getPublicKey);
router.post('/admin/push/subscribe', adminLimiter, requireModule('notifications'), pushController.subscribe);
router.post('/admin/push/unsubscribe', adminLimiter, requireModule('notifications'), pushController.unsubscribe);
router.get('/admin/push/status', adminLimiter, requireModule('notifications'), pushController.status);
router.put('/admin/push/filters', adminLimiter, requireModule('notifications'), pushController.updateFilters);
router.post('/admin/push/test', adminLimiter, requireModule('notifications'), pushController.test);
router.get('/admin/push/devices', adminLimiter, requireModule('notifications'), pushController.listDevices);
router.delete('/admin/push/devices/:id', adminLimiter, requireModule('notifications'), pushController.removeDevice);
// Datos de las ferias (Riobamba / Ambato) editables desde el Admin
router.get('/admin/events', adminLimiter, requireAuth, eventsController.getAdminEvents);
router.put('/admin/events/:event', adminLimiter, requireModule('event_settings'), eventsController.updateEvent);
router.put('/admin/channels', adminLimiter, requireModule('channels'), channelsController.updateChannels);

// Rutas Administrativas de Destinos Soñados
router.get('/admin/destinations', adminLimiter, requireModule('destinations'), destinationsController.getAdminDestinations);
router.post('/admin/destinations', adminLimiter, requireModule('destinations'), destinationsController.createDestination);
router.put('/admin/destinations/:id', adminLimiter, requireModule('destinations'), destinationsController.updateDestination);
router.delete('/admin/destinations/:id', adminLimiter, requireModule('destinations'), destinationsController.deleteDestination);

// Rutas Administrativas de Pantallas, Slider y Sincronización Remota
router.get('/admin/displays/config', adminLimiter, requireModule('displays'), displaysController.getDisplaysConfig);
router.put('/admin/displays/config', adminLimiter, requireModule('displays'), displaysController.updateDisplayConfig);
router.get('/admin/displays/slider-images', adminLimiter, requireModule('displays'), displaysController.getAdminSliderImages);
router.post('/admin/displays/slider-images', adminLimiter, requireModule('displays'), displaysController.createSliderImage);
router.put('/admin/displays/slider-images/reorder', adminLimiter, requireModule('displays'), displaysController.reorderSliderImages);
router.put('/admin/displays/slider-images/:id', adminLimiter, requireModule('displays'), displaysController.updateSliderImage);
router.delete('/admin/displays/slider-images/:id', adminLimiter, requireModule('displays'), displaysController.deleteSliderImage);
router.post('/admin/displays/reload', adminLimiter, requireModule('displays'), displaysController.triggerRemoteReload);

// Rutas Administrativas de Leads & Estadísticas de feria
router.get('/leads', adminLimiter, requireModule('leads', ['dashboard']), leadsController.getLeads);
router.put('/leads/:id/assign', adminLimiter, requireModule('leads'), leadsController.assignAdvisorToLead);
router.get('/metrics', adminLimiter, requireModule('dashboard', ['leads']), leadsController.getMetrics);

// Rutas Administrativas de Usuarios de Prueba (Modo Demo Stand)
router.get('/admin/test-users', adminLimiter, requireModule('demo_users'), testUsersController.getTestUsers);
router.post('/admin/test-users', adminLimiter, requireModule('demo_users'), testUsersController.createTestUser);
router.put('/admin/test-users/:id', adminLimiter, requireModule('demo_users'), testUsersController.toggleTestUser);
router.delete('/admin/test-users/:id', adminLimiter, requireModule('demo_users'), testUsersController.deleteTestUser);

// ---- Autenticación del Admin (correo + clave + MFA) y gestión de usuarios (solo superadmin) ----
router.get('/admin/auth/status', authController.status);
router.post('/admin/auth/bootstrap', authLimiter, authController.bootstrap);
router.post('/admin/auth/login', authLimiter, authController.login);
router.post('/admin/auth/mfa', authLimiter, authController.mfa);
router.post('/admin/auth/setup/start', authLimiter, authController.setupStart);
router.post('/admin/auth/setup/confirm', authLimiter, authController.setupConfirm);
router.get('/admin/auth/me', adminLimiter, requireAuth, authController.me);
router.post('/admin/auth/password', authLimiter, requireAuth, authController.changePassword);
router.post('/admin/auth/recovery/regenerate', authLimiter, requireAuth, authController.regenerateRecovery);
router.post('/admin/auth/logout', adminLimiter, requireAuth, authController.logout);

router.get('/admin/users', adminLimiter, requireSuperadmin, usersController.list);
router.get('/admin/users/audit', adminLimiter, requireSuperadmin, usersController.auditLog);
router.post('/admin/users', adminLimiter, requireSuperadmin, usersController.create);
router.put('/admin/users/:id', adminLimiter, requireSuperadmin, usersController.update);
router.post('/admin/users/:id/reset-password', adminLimiter, requireSuperadmin, usersController.resetPassword);
router.post('/admin/users/:id/reset-mfa', adminLimiter, requireSuperadmin, usersController.resetMfa);
router.post('/admin/users/:id/unlock', adminLimiter, requireSuperadmin, usersController.unlock);
router.delete('/admin/users/:id', adminLimiter, requireSuperadmin, usersController.remove);

module.exports = router;

