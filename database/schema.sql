DROP DATABASE IF EXISTS prisma_electoral_bd;
CREATE DATABASE prisma_electoral_bd
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE prisma_electoral_bd;

CREATE TABLE fuentes (
  fuente_id      INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nombre         VARCHAR(150) NOT NULL,
  categoria      ENUM('OFICIAL','TERCIARIA') NOT NULL,
  subtipo        VARCHAR(80)  NOT NULL,
  descripcion_uso VARCHAR(280) NULL,
  url_principal  VARCHAR(300) NOT NULL,
  url_icono      VARCHAR(300) NULL,
  en_directorio  BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE KEY uq_fuente_nombre (nombre),
  KEY idx_fuentes_categoria (categoria)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE partidos (
  partido_id        INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nombre_oficial    VARCHAR(150) NOT NULL,
  siglas            VARCHAR(20)  NULL,
  url_logo          VARCHAR(300) NULL,
  fecha_fundacion   DATE NULL,
  lider_presidente  VARCHAR(150) NULL,
  sede_principal    VARCHAR(200) NULL,
  membresia_afiliados INT UNSIGNED NULL,
  descripcion_corta VARCHAR(240) NULL,
  historia_origen       TEXT NULL,
  historia_trayectoria  TEXT NULL,
  historia_escenario    TEXT NULL,
  posicion_espectro VARCHAR(60) NULL,
  fuente_espectro_id INT UNSIGNED NULL,
  ideologia_sintesis TEXT NULL,
  actualizado_en    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_partido_nombre (nombre_oficial),
  UNIQUE KEY uq_partido_siglas (siglas),
  FOREIGN KEY (fuente_espectro_id) REFERENCES fuentes(fuente_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE partido_ideologia (
  partido_id INT UNSIGNED NOT NULL,
  orden      TINYINT UNSIGNED NOT NULL,
  etiqueta   VARCHAR(60) NOT NULL,
  PRIMARY KEY (partido_id, orden),
  CONSTRAINT ck_ideologia_orden CHECK (orden BETWEEN 1 AND 4),  -- máximo 4 etiquetas ideológicas
  FOREIGN KEY (partido_id) REFERENCES partidos(partido_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE partido_directivos (
  directivo_id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  partido_id   INT UNSIGNED NOT NULL,
  cargo        VARCHAR(100) NOT NULL,
  nombre       VARCHAR(150) NOT NULL,
  orden        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  FOREIGN KEY (partido_id) REFERENCES partidos(partido_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE partido_fuente (
  partido_id INT UNSIGNED NOT NULL,
  fuente_id  INT UNSIGNED NOT NULL,
  titulo     VARCHAR(180) NOT NULL,
  url        VARCHAR(500) NOT NULL,
  PRIMARY KEY (partido_id, fuente_id, url),
  FOREIGN KEY (partido_id) REFERENCES partidos(partido_id) ON DELETE CASCADE,
  FOREIGN KEY (fuente_id)  REFERENCES fuentes(fuente_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE temas (
  tema_id    INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  dimension  ENUM('SOCIAL','ECONOMICA','INSTITUCIONAL','AMBIENTAL') NOT NULL,
  nombre     VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_tema (dimension, nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE planes_gobierno (
  plan_id        INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  partido_id     INT UNSIGNED NOT NULL,
  periodo        VARCHAR(20) NOT NULL,  -- sin valor por defecto: debe venir del documento
  url_pdf        VARCHAR(500) NOT NULL,
  total_paginas  INT UNSIGNED NULL,
  fuente_id      INT UNSIGNED NULL,
  UNIQUE KEY uq_plan_partido (partido_id, periodo),
  FOREIGN KEY (partido_id) REFERENCES partidos(partido_id) ON DELETE CASCADE,
  FOREIGN KEY (fuente_id)  REFERENCES fuentes(fuente_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE propuestas (
  propuesta_id     INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  plan_id          INT UNSIGNED NOT NULL,
  titulo_corto     VARCHAR(180) NOT NULL,
  resumen_conciso  VARCHAR(350) NOT NULL,
  cita_textual     TEXT NOT NULL,
  seccion_documento VARCHAR(150) NULL,
  pagina_pdf_inicio INT UNSIGNED NOT NULL,
  meta_texto       VARCHAR(250) NULL,
  tiene_meta       BOOLEAN NOT NULL DEFAULT FALSE,
  tiene_plazo      BOOLEAN NOT NULL DEFAULT FALSE,
  tiene_presupuesto BOOLEAN NOT NULL DEFAULT FALSE,
  tiene_responsable BOOLEAN NOT NULL DEFAULT FALSE,
  verificada       BOOLEAN NOT NULL DEFAULT FALSE,
  verificacion     ENUM('AUTOMATICA','HUMANA') NULL,
  KEY idx_propuestas_plan (plan_id),
  FOREIGN KEY (plan_id) REFERENCES planes_gobierno(plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE propuesta_tema (
  propuesta_id INT UNSIGNED NOT NULL,
  tema_id      INT UNSIGNED NOT NULL,
  es_principal BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (propuesta_id, tema_id),
  KEY idx_tema (tema_id),
  FOREIGN KEY (propuesta_id) REFERENCES propuestas(propuesta_id) ON DELETE CASCADE,
  FOREIGN KEY (tema_id)      REFERENCES temas(tema_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE propuesta_acciones (
  accion_id    INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  propuesta_id INT UNSIGNED NOT NULL,
  orden        SMALLINT UNSIGNED NOT NULL,
  descripcion  VARCHAR(500) NOT NULL,
  UNIQUE KEY uq_accion_orden (propuesta_id, orden),
  FOREIGN KEY (propuesta_id) REFERENCES propuestas(propuesta_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE propuesta_indicadores (
  indicador_id  INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  propuesta_id  INT UNSIGNED NOT NULL,
  nombre        VARCHAR(200) NOT NULL,
  valor_meta    VARCHAR(80)  NULL,
  anio_objetivo SMALLINT UNSIGNED NULL,
  KEY idx_ind_anio (anio_objetivo),
  FOREIGN KEY (propuesta_id) REFERENCES propuestas(propuesta_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE distritos_electorales (
  distrito_id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nombre      VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_distrito (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Fila obligatoria: postulaciones.distrito_id apunta a ella por defecto
INSERT INTO distritos_electorales (distrito_id, nombre) VALUES (1, 'Nivel Nacional');

CREATE TABLE candidatos (
  candidato_id      INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  dni               VARCHAR(15) NULL,
  nombres_completos VARCHAR(180) NOT NULL,
  url_foto          VARCHAR(300) NULL,
  actualizado_en    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_candidato_dni (dni),
  KEY idx_candidato_nombre (nombres_completos)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE postulaciones (
  postulacion_id     INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  candidato_id       INT UNSIGNED NOT NULL,
  partido_id         INT UNSIGNED NOT NULL,
  cargo ENUM('PRESIDENTE','VICEPRESIDENTE_1','VICEPRESIDENTE_2',
             'SENADOR','DIPUTADO','PARLAMENTARIO_ANDINO') NOT NULL,
  distrito_id        INT UNSIGNED NOT NULL,  -- 1 = Nivel Nacional. NOT NULL porque un UNIQUE no detecta duplicados con NULL; sin DEFAULT para no asignar un distrito por omisión
  numero_lista       SMALLINT UNSIGNED NOT NULL,  -- 0 = fórmula presidencial; 1 en adelante = posición en la lista
  estado_inscripcion ENUM('INSCRITA','EN_TRAMITE','EXCLUIDA','RETIRADA','NO_VERIFICADA')
                     NOT NULL DEFAULT 'NO_VERIFICADA',
  url_hoja_vida      VARCHAR(500) NULL,
  CONSTRAINT ck_lista_cargo CHECK (
    (cargo IN ('PRESIDENTE','VICEPRESIDENTE_1','VICEPRESIDENTE_2') AND numero_lista = 0) OR
    (cargo IN ('SENADOR','DIPUTADO','PARLAMENTARIO_ANDINO') AND numero_lista >= 1)),
  UNIQUE KEY uq_posicion (partido_id, cargo, distrito_id, numero_lista),
  KEY idx_post_partido_cargo (partido_id, cargo),
  KEY idx_post_candidato (candidato_id),
  FOREIGN KEY (candidato_id) REFERENCES candidatos(candidato_id) ON DELETE CASCADE,
  FOREIGN KEY (partido_id)   REFERENCES partidos(partido_id) ON DELETE CASCADE,
  FOREIGN KEY (distrito_id)  REFERENCES distritos_electorales(distrito_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE candidato_hoja_vida (
  candidato_id           INT UNSIGNED PRIMARY KEY,
  fecha_nacimiento       DATE NULL,
  lugar_nacimiento       VARCHAR(120) NULL,
  grado_academico_maximo VARCHAR(200) NULL,
  educacion_tecnica      VARCHAR(200) NULL,
  estudios_posgrado      VARCHAR(200) NULL,
  anio_declaracion       SMALLINT UNSIGNED NULL,
  ingresos_totales       DECIMAL(12,2) NULL,
  ingresos_publicos      DECIMAL(12,2) NULL,
  ingresos_privados      DECIMAL(12,2) NULL,
  valor_inmuebles        DECIMAL(12,2) NULL,
  cantidad_inmuebles     SMALLINT UNSIGNED NULL,
  valor_muebles          DECIMAL(12,2) NULL,
  cantidad_vehiculos     SMALLINT UNSIGNED NULL,
  acciones_empresas      VARCHAR(250) NULL,
  fuente_id              INT UNSIGNED NULL,
  FOREIGN KEY (candidato_id) REFERENCES candidatos(candidato_id) ON DELETE CASCADE,
  FOREIGN KEY (fuente_id)    REFERENCES fuentes(fuente_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE candidato_trayectoria (
  trayectoria_id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  candidato_id   INT UNSIGNED NOT NULL,
  categoria ENUM('ELECCION_POPULAR','PARTIDARIO','RENUNCIA','LABORAL') NOT NULL,
  anio_inicio    SMALLINT UNSIGNED NULL,
  anio_fin       SMALLINT UNSIGNED NULL,
  cargo_o_puesto VARCHAR(180) NOT NULL,
  institucion    VARCHAR(180) NOT NULL,
  nota           VARCHAR(200) NULL,
  KEY idx_tray (candidato_id, categoria, anio_inicio),
  FOREIGN KEY (candidato_id) REFERENCES candidatos(candidato_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE candidato_declaraciones (
  candidato_id            INT UNSIGNED PRIMARY KEY,
  sentencias_penales      ENUM('DECLARA','NO_DECLARA') NULL,
  detalle_sentencias      VARCHAR(250) NULL,
  obligaciones_familiares ENUM('DECLARA','NO_DECLARA') NULL,
  detalle_obligaciones    VARCHAR(250) NULL,
  anotaciones_jee         VARCHAR(250) NULL,
  observaciones_patrimonio VARCHAR(250) NULL,
  verificado_en           DATE NULL,
  fuente_id               INT UNSIGNED NULL,
  FOREIGN KEY (candidato_id) REFERENCES candidatos(candidato_id) ON DELETE CASCADE,
  FOREIGN KEY (fuente_id)    REFERENCES fuentes(fuente_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE casos_vinculados (
  caso_id        INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  candidato_id   INT UNSIGNED NOT NULL,
  fuente_id      INT UNSIGNED NOT NULL,
  titulo         VARCHAR(160) NOT NULL,
  resumen_corto  VARCHAR(220) NOT NULL,
  origen         ENUM('OFICIAL','PERIODISTICA') NOT NULL,
  estado_caso    ENUM('DENUNCIA','INVESTIGACION','ACUSACION','SENTENCIA','ARCHIVO','OTRO') NOT NULL,
  fecha_publicacion DATE NOT NULL,
  url_noticia    VARCHAR(500) NOT NULL,
  verificado_en  DATE NULL,
  KEY idx_casos (candidato_id, fecha_publicacion),
  FOREIGN KEY (candidato_id) REFERENCES candidatos(candidato_id) ON DELETE CASCADE,
  FOREIGN KEY (fuente_id)    REFERENCES fuentes(fuente_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE videos_cobertura (
  video_id      INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  candidato_id  INT UNSIGNED NOT NULL,
  fuente_id     INT UNSIGNED NOT NULL,
  titulo_video  VARCHAR(180) NOT NULL,
  youtube_id    CHAR(11) NOT NULL,
  fecha_publicacion DATE NOT NULL,
  resumen_contexto VARCHAR(250) NOT NULL,
  UNIQUE KEY uq_video (candidato_id, youtube_id),
  FOREIGN KEY (candidato_id) REFERENCES candidatos(candidato_id) ON DELETE CASCADE,
  FOREIGN KEY (fuente_id)    REFERENCES fuentes(fuente_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
