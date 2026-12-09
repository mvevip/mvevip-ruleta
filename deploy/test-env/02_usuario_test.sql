-- ============================================================================
-- 02_usuario_test.sql  |  Usuario de BD SOLO para el entorno de pruebas
-- Ejecutar con el usuario administrador, DESPUES de 01_copia_base_test.sql.
-- 1) Cambia CAMBIAR_CLAVE por una clave nueva y fuerte (minimo 16 caracteres, sin comillas ni backslash) y GUARDALA:
--    la pondras tu mismo en la variable DB_PASSWORD del Lambda MarketingVIP-Roulette-Api-test (consola de AWS).
-- 2) Este usuario solo puede trabajar en marketingvip_roulette_test (nada en marketingvip_roulette) y solo LEER el CRM (mve.mve_clientes).
-- ============================================================================

CREATE USER IF NOT EXISTS 'ruleta_test'@'%' IDENTIFIED BY 'CAMBIAR_CLAVE';
ALTER USER 'ruleta_test'@'%' IDENTIFIED BY 'CAMBIAR_CLAVE';

GRANT ALL PRIVILEGES ON marketingvip_roulette_test.* TO 'ruleta_test'@'%';
GRANT SELECT ON mve.mve_clientes TO 'ruleta_test'@'%';
FLUSH PRIVILEGES;

-- Verificacion: debe mostrar solo marketingvip_roulette_test (todos los privilegios) y mve.mve_clientes (SELECT)
SHOW GRANTS FOR 'ruleta_test'@'%';
