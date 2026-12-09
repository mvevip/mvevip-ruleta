-- ============================================================================
-- 01_copia_base_test.sql  |  Crea/actualiza la base de PRUEBAS a partir de la de produccion
-- Base origen : marketingvip_roulette   (solo se LEE; este script no modifica nada en ella)
-- Base destino: marketingvip_roulette_test  (se BORRA y se vuelve a crear cada vez que se ejecuta: sirve tambien para "reiniciar" pruebas)
--
-- Que copia:
--   * Con datos : premios, leads (ANONIMIZADOS), giros, destinos, slider, configuracion de pantallas, sincronizacion,
--                 usuarios demo, canales, datos de ferias, QR dinamicos y plantillas de correo.
--   * Solo estructura (vacias): spin_queue, kiosk_sessions, push_subscriptions (para no notificar celulares reales),
--                 qr_scans y email_log.
-- Ejecutar con un usuario con permisos sobre ambas bases (p. ej. admin). Ejecutarlo como SCRIPT completo (todas las sentencias).
-- No usa procedimientos ni DELIMITER: funciona en cualquier cliente SQL.
-- ============================================================================

CREATE DATABASE IF NOT EXISTS marketingvip_roulette_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 0;

-- prizes (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.prizes;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.prizes LIKE marketingvip_roulette.prizes') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='prizes');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.prizes SELECT * FROM marketingvip_roulette.prizes') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='prizes');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- leads (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.leads;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.leads LIKE marketingvip_roulette.leads') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='leads');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.leads SELECT * FROM marketingvip_roulette.leads') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='leads');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- spins (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.spins;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.spins LIKE marketingvip_roulette.spins') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='spins');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.spins SELECT * FROM marketingvip_roulette.spins') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='spins');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- destinations (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.destinations;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.destinations LIKE marketingvip_roulette.destinations') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='destinations');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.destinations SELECT * FROM marketingvip_roulette.destinations') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='destinations');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- slider_images (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.slider_images;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.slider_images LIKE marketingvip_roulette.slider_images') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='slider_images');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.slider_images SELECT * FROM marketingvip_roulette.slider_images') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='slider_images');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- display_configs (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.display_configs;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.display_configs LIKE marketingvip_roulette.display_configs') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='display_configs');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.display_configs SELECT * FROM marketingvip_roulette.display_configs') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='display_configs');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- system_sync (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.system_sync;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.system_sync LIKE marketingvip_roulette.system_sync') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='system_sync');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.system_sync SELECT * FROM marketingvip_roulette.system_sync') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='system_sync');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- test_users (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.test_users;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.test_users LIKE marketingvip_roulette.test_users') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='test_users');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.test_users SELECT * FROM marketingvip_roulette.test_users') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='test_users');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- channel_settings (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.channel_settings;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.channel_settings LIKE marketingvip_roulette.channel_settings') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='channel_settings');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.channel_settings SELECT * FROM marketingvip_roulette.channel_settings') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='channel_settings');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- event_settings (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.event_settings;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.event_settings LIKE marketingvip_roulette.event_settings') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='event_settings');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.event_settings SELECT * FROM marketingvip_roulette.event_settings') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='event_settings');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- qr_links (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.qr_links;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.qr_links LIKE marketingvip_roulette.qr_links') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='qr_links');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.qr_links SELECT * FROM marketingvip_roulette.qr_links') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='qr_links');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- email_templates (con datos)
DROP TABLE IF EXISTS marketingvip_roulette_test.email_templates;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.email_templates LIKE marketingvip_roulette.email_templates') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='email_templates');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'INSERT INTO marketingvip_roulette_test.email_templates SELECT * FROM marketingvip_roulette.email_templates') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='email_templates');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- spin_queue (solo estructura)
DROP TABLE IF EXISTS marketingvip_roulette_test.spin_queue;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.spin_queue LIKE marketingvip_roulette.spin_queue') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='spin_queue');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- kiosk_sessions (solo estructura)
DROP TABLE IF EXISTS marketingvip_roulette_test.kiosk_sessions;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.kiosk_sessions LIKE marketingvip_roulette.kiosk_sessions') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='kiosk_sessions');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- push_subscriptions (solo estructura)
DROP TABLE IF EXISTS marketingvip_roulette_test.push_subscriptions;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.push_subscriptions LIKE marketingvip_roulette.push_subscriptions') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='push_subscriptions');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- qr_scans (solo estructura)
DROP TABLE IF EXISTS marketingvip_roulette_test.qr_scans;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.qr_scans LIKE marketingvip_roulette.qr_scans') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='qr_scans');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- email_log (solo estructura)
DROP TABLE IF EXISTS marketingvip_roulette_test.email_log;
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'CREATE TABLE marketingvip_roulette_test.email_log LIKE marketingvip_roulette.email_log') FROM information_schema.tables WHERE table_schema='marketingvip_roulette' AND table_name='email_log');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- Llaves foraneas (CREATE TABLE ... LIKE no las copia)
SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'ALTER TABLE marketingvip_roulette_test.spins ADD CONSTRAINT fk_spins_lead_id FOREIGN KEY (lead_id) REFERENCES marketingvip_roulette_test.leads(id) ON DELETE CASCADE') FROM information_schema.tables WHERE table_schema='marketingvip_roulette_test' AND table_name='spins');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'ALTER TABLE marketingvip_roulette_test.spins ADD CONSTRAINT fk_spins_prize_id FOREIGN KEY (prize_id) REFERENCES marketingvip_roulette_test.prizes(id) ON DELETE RESTRICT') FROM information_schema.tables WHERE table_schema='marketingvip_roulette_test' AND table_name='spins');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'ALTER TABLE marketingvip_roulette_test.spin_queue ADD CONSTRAINT fk_spin_queue_lead_id FOREIGN KEY (lead_id) REFERENCES marketingvip_roulette_test.leads(id) ON DELETE CASCADE') FROM information_schema.tables WHERE table_schema='marketingvip_roulette_test' AND table_name='spin_queue');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'ALTER TABLE marketingvip_roulette_test.spin_queue ADD CONSTRAINT fk_spin_queue_prize_id FOREIGN KEY (prize_id) REFERENCES marketingvip_roulette_test.prizes(id) ON DELETE RESTRICT') FROM information_schema.tables WHERE table_schema='marketingvip_roulette_test' AND table_name='spin_queue');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'ALTER TABLE marketingvip_roulette_test.kiosk_sessions ADD CONSTRAINT fk_kiosk_sessions_lead_id FOREIGN KEY (lead_id) REFERENCES marketingvip_roulette_test.leads(id) ON DELETE CASCADE') FROM information_schema.tables WHERE table_schema='marketingvip_roulette_test' AND table_name='kiosk_sessions');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET FOREIGN_KEY_CHECKS = 1;

-- ANONIMIZACION de los leads en la base de pruebas (no hay datos personales reales en marketingvip_roulette_test)
UPDATE marketingvip_roulette_test.leads
SET name = CONCAT('Lead Prueba ', id),
    email = CONCAT('lead', id, '@prueba.invalid'),
    phone = CONCAT('09', LPAD(id, 8, '0')),
    ip_address = NULL,
    user_agent = NULL;

SET @s = (SELECT IF(COUNT(*)=0, 'DO 0', 'UPDATE marketingvip_roulette_test.leads SET crm_email = CASE WHEN crm_email IS NULL THEN NULL ELSE CONCAT(''lead'', id, ''@prueba.invalid'') END') FROM information_schema.columns WHERE table_schema='marketingvip_roulette_test' AND table_name='leads' AND column_name='crm_email');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ============================================================================
-- VERIFICACION (revisa los resultados)
-- ============================================================================
-- 1) Leads reales que NO quedaron anonimizados (debe dar 0):
SELECT COUNT(*) AS leads_sin_anonimizar FROM marketingvip_roulette_test.leads WHERE email NOT LIKE '%@prueba.invalid';
-- 2) Tablas de produccion que NO se copiaron a pruebas (debe dar 0 filas; si aparece alguna, avisame):
SELECT p.table_name AS tabla_sin_copiar
FROM information_schema.tables p
LEFT JOIN information_schema.tables t ON t.table_schema = 'marketingvip_roulette_test' AND t.table_name = p.table_name
WHERE p.table_schema = 'marketingvip_roulette' AND p.table_type = 'BASE TABLE' AND t.table_name IS NULL;
-- 3) Conteo de filas (aprox.) produccion vs pruebas:
SELECT p.table_name AS tabla, p.table_rows AS filas_produccion, t.table_rows AS filas_pruebas
FROM information_schema.tables p
LEFT JOIN information_schema.tables t ON t.table_schema = 'marketingvip_roulette_test' AND t.table_name = p.table_name
WHERE p.table_schema = 'marketingvip_roulette' AND p.table_type = 'BASE TABLE'
ORDER BY p.table_name;
