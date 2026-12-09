-- 017: usuarios del Admin (correo + clave + MFA) y registro de actividad.
-- Fase 1 del programa "Admin v2". Ejecutar en la base de PRUEBAS primero y en producción después.
-- (Si no se ejecuta, el API crea estas dos tablas solo al primer inicio de sesión; ejecutarla a mano es lo recomendado.)

CREATE TABLE IF NOT EXISTS admin_users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL,
  name VARCHAR(120) NOT NULL,
  role ENUM('superadmin','user') NOT NULL DEFAULT 'user',
  password_hash VARCHAR(255) NOT NULL,            -- scrypt con sal; nunca se guarda la clave
  must_change_password TINYINT(1) NOT NULL DEFAULT 1,
  mfa_enabled TINYINT(1) NOT NULL DEFAULT 0,
  mfa_secret_enc VARCHAR(255) NULL,               -- secreto TOTP cifrado (AES-256-GCM)
  mfa_pending_enc VARCHAR(255) NULL,              -- secreto en proceso de activación
  mfa_last_step BIGINT NOT NULL DEFAULT 0,        -- último código usado (evita reutilizarlo)
  recovery_codes TEXT NULL,                       -- hashes de los códigos de recuperación (JSON)
  permissions TEXT NULL,                          -- {"leads":"edit","prizes":"view",...} (JSON)
  active TINYINT(1) NOT NULL DEFAULT 1,
  token_version INT NOT NULL DEFAULT 1,           -- al subirlo se cierran todas las sesiones del usuario
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admin_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  email VARCHAR(190) NULL,
  action VARCHAR(60) NOT NULL,
  detail VARCHAR(500) NULL,
  ip VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_admin_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Verificación (deben aparecer las dos tablas)
SHOW TABLES LIKE 'admin_%';
