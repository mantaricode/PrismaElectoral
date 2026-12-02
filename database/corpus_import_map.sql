-- Ejecutar controladamente después de revisar el esquema.
-- No modifica las 19 tablas funcionales.

CREATE TABLE IF NOT EXISTS `corpus_import_map` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `collection_name` VARCHAR(64) NOT NULL,
  `external_id` VARCHAR(255)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `table_name` VARCHAR(64) NOT NULL,
  `record_key_json` JSON NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_corpus_import_map_collection_external`
    (`collection_name`, `external_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
