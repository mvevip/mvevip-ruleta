-- 016: volumen del video de las pantallas, controlado a distancia desde Admin > Pantallas (por pantalla).
-- volume = 0-100 (100 por defecto); volume_at = momento (ms) del último cambio hecho desde el Admin: la pantalla aplica el valor solo cuando es más nuevo que el que ya aplicó.
-- RDS es MySQL (no acepta IF NOT EXISTS en ADD COLUMN): ejecutar UNA sola vez. Si da "Duplicate column name" ya existen.
-- Si no se ejecuta, el API crea las columnas solas al primer guardado del volumen.
ALTER TABLE display_configs ADD COLUMN volume INT NOT NULL DEFAULT 100;
ALTER TABLE display_configs ADD COLUMN volume_at BIGINT NULL;
