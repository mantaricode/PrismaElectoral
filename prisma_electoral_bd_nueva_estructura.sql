-- ================================================================
-- PRISMA ELECTORAL - NUEVO ESQUEMA DE BASE DE DATOS
-- Compatible con MySQL 8.x y MariaDB 10.4+
-- Charset: utf8mb4 | Motor: InnoDB
--
-- AJUSTES INTEGRADOS:
-- 1) Evidencias homogéneas: páginas impresas y campos de auditoría.
-- 2) Índices únicos para permitir como máximo un registro principal
--    por propuesta/tema y por dato_respaldado en candidatos/partidos.
-- 3) La relación propuesta-candidato se resuelve en el repositorio
--    Node.js mediante candidaturas y cargo_postulado; no requiere DDL.
--
-- IMPORTANTE:
-- 1) Este script crea la nueva estructura en la base prisma_electoral_bd.
-- 2) ANTES de importarlo, la base anterior prisma_electoral_bd debe
--    haberse copiado y conservado con otro nombre (por ejemplo,
--    prisma_electoral_bd_backup). Este paso se realiza en phpMyAdmin.
-- 3) Este script NO elimina bases ni tablas existentes.
-- 4) El script crea estructura, no carga candidatos ni propuestas.
-- 5) Los PDF se almacenan como archivos del proyecto; MySQL conserva
--    su ruta, URL, metadatos, páginas y extractos documentales.
-- ================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE DATABASE IF NOT EXISTS `prisma_electoral_bd`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `prisma_electoral_bd`;

-- ================================================================
-- 1. PROCESOS ELECTORALES
-- ================================================================
CREATE TABLE IF NOT EXISTS `elecciones` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(200) NOT NULL,
  `tipo_eleccion` ENUM('GENERAL','REGIONAL','MUNICIPAL','CONGRESAL','PARLAMENTO_ANDINO','OTRA') NOT NULL DEFAULT 'OTRA',
  `pais` VARCHAR(100) NOT NULL DEFAULT 'Perú',
  `fecha_votacion` DATE DEFAULT NULL,
  `periodo_gobierno` VARCHAR(40) DEFAULT NULL,
  `estado` ENUM('PLANIFICADA','EN_CURSO','FINALIZADA','CANCELADA') NOT NULL DEFAULT 'PLANIFICADA',
  `descripcion` TEXT DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_elecciones_nombre_fecha` (`nombre`,`fecha_votacion`),
  KEY `idx_elecciones_estado_fecha` (`estado`,`fecha_votacion`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 2. ORGANIZACIONES POLITICAS
-- ================================================================
CREATE TABLE IF NOT EXISTS `partidos_politicos` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(200) NOT NULL,
  `siglas` VARCHAR(30) DEFAULT NULL,
  `descripcion` TEXT DEFAULT NULL,
  `sitio_web` VARCHAR(2048) DEFAULT NULL,
  `logo_url` VARCHAR(2048) DEFAULT NULL,
  `estado_registro` ENUM('INSCRITO','EN_PROCESO','CANCELADO','NO_VERIFICADO','OTRO') NOT NULL DEFAULT 'NO_VERIFICADO',
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_partidos_nombre` (`nombre`),
  UNIQUE KEY `uq_partidos_siglas` (`siglas`),
  KEY `idx_partidos_activo` (`activo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 3. PERSONAS CANDIDATAS
-- La participación electoral se registra en la tabla candidaturas.
-- ================================================================
CREATE TABLE IF NOT EXISTS `candidatos` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `nombre_completo` VARCHAR(220) NOT NULL,
  `biografia` TEXT DEFAULT NULL,
  `fotografia_url` VARCHAR(2048) DEFAULT NULL,
  `fecha_nacimiento` DATE DEFAULT NULL,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_candidatos_nombre` (`nombre_completo`),
  KEY `idx_candidatos_activo` (`activo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 4. CANDIDATURAS
-- Un candidato puede participar en distintos procesos electorales.
-- ================================================================
CREATE TABLE IF NOT EXISTS `candidaturas` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `eleccion_id` INT UNSIGNED NOT NULL,
  `candidato_id` INT UNSIGNED NOT NULL,
  `partido_id` INT UNSIGNED NOT NULL,
  `cargo_postulado` VARCHAR(120) NOT NULL,
  `estado_inscripcion` ENUM('INSCRITA','EN_TRAMITE','EXCLUIDA','RETIRADA','NO_VERIFICADA','OTRO') NOT NULL DEFAULT 'NO_VERIFICADA',
  `numero_lista` VARCHAR(30) DEFAULT NULL,
  `observaciones` TEXT DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_candidatura_persona_cargo` (`eleccion_id`,`candidato_id`,`cargo_postulado`),
  KEY `idx_candidaturas_eleccion_partido` (`eleccion_id`,`partido_id`),
  KEY `idx_candidaturas_candidato` (`candidato_id`),
  CONSTRAINT `fk_candidaturas_eleccion`
    FOREIGN KEY (`eleccion_id`) REFERENCES `elecciones` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_candidaturas_candidato`
    FOREIGN KEY (`candidato_id`) REFERENCES `candidatos` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_candidaturas_partido`
    FOREIGN KEY (`partido_id`) REFERENCES `partidos_politicos` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 5. PLANES DE GOBIERNO
-- El plan pertenece a una organización política en una elección.
-- ================================================================
CREATE TABLE IF NOT EXISTS `planes_gobierno` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `eleccion_id` INT UNSIGNED NOT NULL,
  `partido_id` INT UNSIGNED NOT NULL,
  `titulo` VARCHAR(300) NOT NULL,
  `descripcion` TEXT DEFAULT NULL,
  `periodo` VARCHAR(40) DEFAULT NULL,
  `version_documento` VARCHAR(40) NOT NULL DEFAULT '1',
  `estado_verificacion` ENUM('PENDIENTE','EN_REVISION','VERIFICADO','OBSERVADO') NOT NULL DEFAULT 'PENDIENTE',
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_plan_partido_eleccion_version` (`eleccion_id`,`partido_id`,`version_documento`),
  KEY `idx_planes_partido` (`partido_id`),
  KEY `idx_planes_estado` (`estado_verificacion`),
  CONSTRAINT `fk_planes_eleccion`
    FOREIGN KEY (`eleccion_id`) REFERENCES `elecciones` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_planes_partido`
    FOREIGN KEY (`partido_id`) REFERENCES `partidos_politicos` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 6. TEMAS Y SUBTEMAS
-- ================================================================
CREATE TABLE IF NOT EXISTS `temas` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tema_padre_id` INT UNSIGNED DEFAULT NULL,
  `nombre` VARCHAR(150) NOT NULL,
  `slug` VARCHAR(170) NOT NULL,
  `descripcion` TEXT DEFAULT NULL,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_temas_slug` (`slug`),
  KEY `idx_temas_padre` (`tema_padre_id`),
  KEY `idx_temas_activo` (`activo`),
  CONSTRAINT `fk_temas_padre`
    FOREIGN KEY (`tema_padre_id`) REFERENCES `temas` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 7. FUENTES DOCUMENTALES
-- naturaleza distingue procedencia; tipo_documento clasifica el recurso.
-- ================================================================
CREATE TABLE IF NOT EXISTS `fuentes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `naturaleza` ENUM('OFICIAL','TERCERO') NOT NULL,
  `tipo_documento` ENUM('PLAN_GOBIERNO','HOJA_VIDA','RESOLUCION','DISPOSICION_FISCAL','SENTENCIA','NORMA','NOTICIA','INFORME','DECLARACION','OTRO') NOT NULL DEFAULT 'OTRO',
  `titulo` VARCHAR(500) NOT NULL,
  `entidad_emisora` VARCHAR(220) DEFAULT NULL,
  `fecha_publicacion` DATE DEFAULT NULL,
  `fecha_consulta` DATE DEFAULT NULL,
  `url_original` VARCHAR(2048) DEFAULT NULL,
  `nombre_archivo` VARCHAR(255) DEFAULT NULL,
  `ruta_archivo` VARCHAR(1000) DEFAULT NULL,
  `tipo_mime` VARCHAR(120) DEFAULT NULL,
  `numero_paginas` INT UNSIGNED DEFAULT NULL,
  `hash_sha256` CHAR(64) DEFAULT NULL,
  `estado_verificacion` ENUM('PENDIENTE','EN_REVISION','VERIFICADA','OBSERVADA','NO_DISPONIBLE') NOT NULL DEFAULT 'PENDIENTE',
  `observaciones` TEXT DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_fuentes_naturaleza_tipo` (`naturaleza`,`tipo_documento`),
  KEY `idx_fuentes_emisor_fecha` (`entidad_emisora`,`fecha_publicacion`),
  KEY `idx_fuentes_estado` (`estado_verificacion`),
  KEY `idx_fuentes_hash` (`hash_sha256`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 8. PROPUESTAS
-- Se evita duplicar candidato_id: se obtiene mediante plan -> partido
-- y la candidatura asociada a la elección correspondiente.
-- ================================================================
CREATE TABLE IF NOT EXISTS `propuestas` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `plan_id` INT UNSIGNED NOT NULL,
  `codigo` VARCHAR(60) NOT NULL,
  `titulo` VARCHAR(300) NOT NULL,
  `resumen` TEXT NOT NULL,
  `objetivo` TEXT DEFAULT NULL,
  `poblacion_objetivo` TEXT DEFAULT NULL,
  `alcance_territorial` TEXT DEFAULT NULL,
  `plazo_general` VARCHAR(150) DEFAULT NULL,
  `orden_documento` INT UNSIGNED DEFAULT NULL,
  `estado_verificacion` ENUM('PENDIENTE','EN_REVISION','VERIFICADA','OBSERVADA') NOT NULL DEFAULT 'PENDIENTE',
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_propuestas_plan_codigo` (`plan_id`,`codigo`),
  KEY `idx_propuestas_plan_orden` (`plan_id`,`orden_documento`),
  KEY `idx_propuestas_estado` (`estado_verificacion`),
  FULLTEXT KEY `ft_propuestas_texto` (`titulo`,`resumen`,`objetivo`),
  CONSTRAINT `fk_propuestas_plan`
    FOREIGN KEY (`plan_id`) REFERENCES `planes_gobierno` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 9. ACCIONES DE CADA PROPUESTA
-- ================================================================
CREATE TABLE IF NOT EXISTS `propuesta_acciones` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `propuesta_id` INT UNSIGNED NOT NULL,
  `descripcion` TEXT NOT NULL,
  `orden` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_accion_propuesta_orden` (`propuesta_id`,`orden`),
  CONSTRAINT `fk_acciones_propuesta`
    FOREIGN KEY (`propuesta_id`) REFERENCES `propuestas` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 10. INDICADORES Y METAS DE CADA PROPUESTA
-- Se admiten valores numéricos o metas expresadas solo como texto.
-- ================================================================
CREATE TABLE IF NOT EXISTS `propuesta_indicadores` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `propuesta_id` INT UNSIGNED NOT NULL,
  `nombre` VARCHAR(250) NOT NULL,
  `descripcion` TEXT DEFAULT NULL,
  `valor_base` DECIMAL(18,4) DEFAULT NULL,
  `valor_objetivo` DECIMAL(18,4) DEFAULT NULL,
  `unidad_medida` VARCHAR(80) DEFAULT NULL,
  `anio_base` SMALLINT UNSIGNED DEFAULT NULL,
  `anio_objetivo` SMALLINT UNSIGNED DEFAULT NULL,
  `meta_textual` TEXT DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_indicadores_propuesta` (`propuesta_id`),
  KEY `idx_indicadores_anio` (`anio_objetivo`),
  CONSTRAINT `fk_indicadores_propuesta`
    FOREIGN KEY (`propuesta_id`) REFERENCES `propuestas` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 11. RELACION PROPUESTA - TEMA (N:M)
-- ================================================================
CREATE TABLE IF NOT EXISTS `propuesta_tema` (
  `propuesta_id` INT UNSIGNED NOT NULL,
  `tema_id` INT UNSIGNED NOT NULL,
  `es_principal` TINYINT(1) NOT NULL DEFAULT 0,
  `unicidad_principal` TINYINT(1)
    GENERATED ALWAYS AS (IF(`es_principal` = 1, 1, NULL)) VIRTUAL,
  `asignado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`propuesta_id`,`tema_id`),
  UNIQUE KEY `uq_propuesta_un_tema_principal` (`propuesta_id`,`unicidad_principal`),
  KEY `idx_propuesta_tema_tema` (`tema_id`),
  CONSTRAINT `fk_propuesta_tema_propuesta`
    FOREIGN KEY (`propuesta_id`) REFERENCES `propuestas` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_propuesta_tema_tema`
    FOREIGN KEY (`tema_id`) REFERENCES `temas` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 12. RELACION PLAN - FUENTE (N:M)
-- ================================================================
CREATE TABLE IF NOT EXISTS `plan_fuente` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `plan_id` INT UNSIGNED NOT NULL,
  `fuente_id` INT UNSIGNED NOT NULL,
  `rol_documental` ENUM('DOCUMENTO_ORIGINAL','COPIA','REFERENCIA_COMPLEMENTARIA','OTRO') NOT NULL DEFAULT 'DOCUMENTO_ORIGINAL',
  `es_fuente_principal` TINYINT(1) NOT NULL DEFAULT 0,
  `observaciones` TEXT DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_plan_fuente` (`plan_id`,`fuente_id`),
  KEY `idx_plan_fuente_fuente` (`fuente_id`),
  CONSTRAINT `fk_plan_fuente_plan`
    FOREIGN KEY (`plan_id`) REFERENCES `planes_gobierno` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_plan_fuente_fuente`
    FOREIGN KEY (`fuente_id`) REFERENCES `fuentes` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 13. EVIDENCIAS DE PROPUESTAS
-- pagina_pdf_* son posiciones 1-based del visor PDF.
-- pagina_impresa_* conservan la numeración visible en el documento.
-- ================================================================
CREATE TABLE IF NOT EXISTS `propuesta_evidencia` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `propuesta_id` INT UNSIGNED NOT NULL,
  `fuente_id` INT UNSIGNED NOT NULL,
  `pagina_pdf_inicio` INT UNSIGNED DEFAULT NULL,
  `pagina_pdf_fin` INT UNSIGNED DEFAULT NULL,
  `pagina_impresa_inicio` VARCHAR(30) DEFAULT NULL,
  `pagina_impresa_fin` VARCHAR(30) DEFAULT NULL,
  `extracto_literal` TEXT NOT NULL,
  `rol_evidencia` ENUM('PRINCIPAL','COMPLEMENTARIA','CONTRADICTORIA') NOT NULL DEFAULT 'COMPLEMENTARIA',
  `unicidad_principal` TINYINT(1)
    GENERATED ALWAYS AS (IF(`rol_evidencia` = 'PRINCIPAL', 1, NULL)) VIRTUAL,
  `estado_verificacion` ENUM('PENDIENTE','EN_REVISION','VERIFICADA','OBSERVADA') NOT NULL DEFAULT 'PENDIENTE',
  `observaciones` TEXT DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_propuesta_una_evidencia_principal` (`propuesta_id`,`unicidad_principal`),
  KEY `idx_propuesta_evidencia_propuesta` (`propuesta_id`),
  KEY `idx_propuesta_evidencia_fuente_pagina` (`fuente_id`,`pagina_pdf_inicio`),
  KEY `idx_propuesta_evidencia_estado` (`estado_verificacion`),
  CONSTRAINT `fk_propuesta_evidencia_propuesta`
    FOREIGN KEY (`propuesta_id`) REFERENCES `propuestas` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_propuesta_evidencia_fuente`
    FOREIGN KEY (`fuente_id`) REFERENCES `fuentes` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 14. EVIDENCIAS DE DATOS BIOGRAFICOS DE CANDIDATOS
-- ================================================================
CREATE TABLE IF NOT EXISTS `candidato_evidencia` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `candidato_id` INT UNSIGNED NOT NULL,
  `fuente_id` INT UNSIGNED NOT NULL,
  `dato_respaldado` VARCHAR(220) NOT NULL,
  `extracto_literal` TEXT NOT NULL,
  `pagina_pdf_inicio` INT UNSIGNED DEFAULT NULL,
  `pagina_pdf_fin` INT UNSIGNED DEFAULT NULL,
  `pagina_impresa_inicio` VARCHAR(30) DEFAULT NULL,
  `pagina_impresa_fin` VARCHAR(30) DEFAULT NULL,
  `estado_verificacion` ENUM('PENDIENTE','EN_REVISION','VERIFICADA','OBSERVADA') NOT NULL DEFAULT 'PENDIENTE',
  `es_evidencia_principal` TINYINT(1) NOT NULL DEFAULT 0,
  `unicidad_principal` TINYINT(1)
    GENERATED ALWAYS AS (IF(`es_evidencia_principal` = 1, 1, NULL)) VIRTUAL,
  `observaciones` TEXT DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_candidato_una_evidencia_principal` (`candidato_id`,`dato_respaldado`,`unicidad_principal`),
  KEY `idx_candidato_evidencia_candidato` (`candidato_id`),
  KEY `idx_candidato_evidencia_fuente` (`fuente_id`),
  CONSTRAINT `fk_candidato_evidencia_candidato`
    FOREIGN KEY (`candidato_id`) REFERENCES `candidatos` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_candidato_evidencia_fuente`
    FOREIGN KEY (`fuente_id`) REFERENCES `fuentes` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 15. EVIDENCIAS DE INFORMACION DE PARTIDOS POLITICOS
-- ================================================================
CREATE TABLE IF NOT EXISTS `partido_evidencia` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `partido_id` INT UNSIGNED NOT NULL,
  `fuente_id` INT UNSIGNED NOT NULL,
  `dato_respaldado` VARCHAR(220) NOT NULL,
  `extracto_literal` TEXT NOT NULL,
  `pagina_pdf_inicio` INT UNSIGNED DEFAULT NULL,
  `pagina_pdf_fin` INT UNSIGNED DEFAULT NULL,
  `pagina_impresa_inicio` VARCHAR(30) DEFAULT NULL,
  `pagina_impresa_fin` VARCHAR(30) DEFAULT NULL,
  `estado_verificacion` ENUM('PENDIENTE','EN_REVISION','VERIFICADA','OBSERVADA') NOT NULL DEFAULT 'PENDIENTE',
  `es_evidencia_principal` TINYINT(1) NOT NULL DEFAULT 0,
  `unicidad_principal` TINYINT(1)
    GENERATED ALWAYS AS (IF(`es_evidencia_principal` = 1, 1, NULL)) VIRTUAL,
  `observaciones` TEXT DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_partido_una_evidencia_principal` (`partido_id`,`dato_respaldado`,`unicidad_principal`),
  KEY `idx_partido_evidencia_partido` (`partido_id`),
  KEY `idx_partido_evidencia_fuente` (`fuente_id`),
  CONSTRAINT `fk_partido_evidencia_partido`
    FOREIGN KEY (`partido_id`) REFERENCES `partidos_politicos` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_partido_evidencia_fuente`
    FOREIGN KEY (`fuente_id`) REFERENCES `fuentes` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 16. ANTECEDENTES
-- El estado juridico se guarda como texto para respetar la terminologia
-- exacta de cada documento y no forzar una categoria que no corresponda.
-- ================================================================
CREATE TABLE IF NOT EXISTS `antecedentes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `candidato_id` INT UNSIGNED NOT NULL,
  `titulo` VARCHAR(300) NOT NULL,
  `descripcion` TEXT NOT NULL,
  `tipo_antecedente` ENUM('DENUNCIA','INVESTIGACION','PROCESO_FISCAL','PROCESO_JUDICIAL','SENTENCIA','SANCION_ADMINISTRATIVA','OTRO') NOT NULL DEFAULT 'OTRO',
  `estado_juridico` VARCHAR(220) DEFAULT NULL,
  `identificador_proceso` VARCHAR(150) DEFAULT NULL,
  `fecha_hecho` DATE DEFAULT NULL,
  `fecha_registro` DATE DEFAULT NULL,
  `fecha_corte_estado` DATE DEFAULT NULL,
  `estado_verificacion` ENUM('PENDIENTE','EN_REVISION','VERIFICADO','OBSERVADO') NOT NULL DEFAULT 'PENDIENTE',
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_antecedentes_candidato_fecha` (`candidato_id`,`fecha_hecho`),
  KEY `idx_antecedentes_estado` (`estado_verificacion`),
  KEY `idx_antecedentes_proceso` (`identificador_proceso`),
  CONSTRAINT `fk_antecedentes_candidato`
    FOREIGN KEY (`candidato_id`) REFERENCES `candidatos` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 17. EVIDENCIAS DE ANTECEDENTES
-- ================================================================
CREATE TABLE IF NOT EXISTS `antecedente_evidencia` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `antecedente_id` INT UNSIGNED NOT NULL,
  `fuente_id` INT UNSIGNED NOT NULL,
  `pagina_pdf_inicio` INT UNSIGNED DEFAULT NULL,
  `pagina_pdf_fin` INT UNSIGNED DEFAULT NULL,
  `pagina_impresa_inicio` VARCHAR(30) DEFAULT NULL,
  `pagina_impresa_fin` VARCHAR(30) DEFAULT NULL,
  `extracto_literal` TEXT NOT NULL,
  `rol_evidencia` ENUM('PRINCIPAL','COMPLEMENTARIA','CONTRADICTORIA') NOT NULL DEFAULT 'COMPLEMENTARIA',
  `unicidad_principal` TINYINT(1)
    GENERATED ALWAYS AS (IF(`rol_evidencia` = 'PRINCIPAL', 1, NULL)) VIRTUAL,
  `estado_verificacion` ENUM('PENDIENTE','EN_REVISION','VERIFICADA','OBSERVADA') NOT NULL DEFAULT 'PENDIENTE',
  `observaciones` TEXT DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_antecedente_una_evidencia_principal` (`antecedente_id`,`unicidad_principal`),
  KEY `idx_antecedente_evidencia_antecedente` (`antecedente_id`),
  KEY `idx_antecedente_evidencia_fuente` (`fuente_id`),
  CONSTRAINT `fk_antecedente_evidencia_antecedente`
    FOREIGN KEY (`antecedente_id`) REFERENCES `antecedentes` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_antecedente_evidencia_fuente`
    FOREIGN KEY (`fuente_id`) REFERENCES `fuentes` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 18. CONFLICTOS DOCUMENTALES
-- Un conflicto puede afectar a una propuesta, antecedente, candidato,
-- partido o plan. Exactamente una entidad afectada debe ser indicada.
-- ================================================================
CREATE TABLE IF NOT EXISTS `conflictos_documentales` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `propuesta_id` INT UNSIGNED DEFAULT NULL,
  `antecedente_id` INT UNSIGNED DEFAULT NULL,
  `candidato_id` INT UNSIGNED DEFAULT NULL,
  `partido_id` INT UNSIGNED DEFAULT NULL,
  `plan_id` INT UNSIGNED DEFAULT NULL,
  `tipo_conflicto` ENUM('CONTENIDO','FECHA','ESTADO_JURIDICO','IDENTIDAD','CIFRA','OTRO') NOT NULL DEFAULT 'OTRO',
  `descripcion_conflicto` TEXT NOT NULL,
  `estado` ENUM('PENDIENTE','EN_REVISION','RESUELTO','NO_RESOLUBLE') NOT NULL DEFAULT 'PENDIENTE',
  `criterio_resolucion` TEXT DEFAULT NULL,
  `resuelto_en` DATETIME DEFAULT NULL,
  `creado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_conflictos_estado` (`estado`),
  KEY `idx_conflictos_propuesta` (`propuesta_id`),
  KEY `idx_conflictos_antecedente` (`antecedente_id`),
  KEY `idx_conflictos_candidato` (`candidato_id`),
  KEY `idx_conflictos_partido` (`partido_id`),
  KEY `idx_conflictos_plan` (`plan_id`),
  CONSTRAINT `ck_conflicto_una_entidad`
    CHECK (
      (propuesta_id IS NOT NULL) +
      (antecedente_id IS NOT NULL) +
      (candidato_id IS NOT NULL) +
      (partido_id IS NOT NULL) +
      (plan_id IS NOT NULL) = 1
    ),
  CONSTRAINT `fk_conflictos_propuesta`
    FOREIGN KEY (`propuesta_id`) REFERENCES `propuestas` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_conflictos_antecedente`
    FOREIGN KEY (`antecedente_id`) REFERENCES `antecedentes` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_conflictos_candidato`
    FOREIGN KEY (`candidato_id`) REFERENCES `candidatos` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_conflictos_partido`
    FOREIGN KEY (`partido_id`) REFERENCES `partidos_politicos` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_conflictos_plan`
    FOREIGN KEY (`plan_id`) REFERENCES `planes_gobierno` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 19. FUENTES QUE PARTICIPAN EN CADA CONFLICTO
-- Se conserva página y extracto de cada documento involucrado.
-- ================================================================
CREATE TABLE IF NOT EXISTS `conflicto_fuente` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `conflicto_id` INT UNSIGNED NOT NULL,
  `fuente_id` INT UNSIGNED NOT NULL,
  `pagina_pdf` INT UNSIGNED DEFAULT NULL,
  `extracto_literal` TEXT DEFAULT NULL,
  `papel_en_conflicto` ENUM('RESPALDA_VERSION_A','RESPALDA_VERSION_B','CONTEXTUAL','OTRO') NOT NULL DEFAULT 'CONTEXTUAL',
  `observaciones` TEXT DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_conflicto_fuente_pagina` (`conflicto_id`,`fuente_id`,`pagina_pdf`),
  KEY `idx_conflicto_fuente_fuente` (`fuente_id`),
  CONSTRAINT `fk_conflicto_fuente_conflicto`
    FOREIGN KEY (`conflicto_id`) REFERENCES `conflictos_documentales` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_conflicto_fuente_fuente`
    FOREIGN KEY (`fuente_id`) REFERENCES `fuentes` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- FIN DEL ESQUEMA
-- No se insertan datos de ejemplo: el corpus se cargará después de
-- validar los documentos, páginas y extractos literales.
-- ================================================================
