-- Tabla tecnica separada del modelo de negocio.
-- Ejecutar una vez despues de database/schema.sql.

CREATE TABLE IF NOT EXISTS `corpus_import_map` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `table_name` VARCHAR(64) NOT NULL,
  `external_id` VARCHAR(255)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `internal_id` BIGINT UNSIGNED NULL,
  `record_key_json` JSON NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_corpus_import_map_table_external` (`table_name`, `external_id`),
  KEY `idx_corpus_import_map_internal` (`table_name`, `internal_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
