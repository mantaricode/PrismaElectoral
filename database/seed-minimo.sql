-- TODOS LOS REGISTROS DE ESTE ARCHIVO SON FICTICIOS Y SOLO SIRVEN PARA PRUEBAS.
-- No representan partidos, personas ni propuestas reales.

INSERT INTO partidos (nombre_oficial, siglas, descripcion_corta) VALUES
  ('PARTIDO FICTICIO DE PRUEBA ALFA', 'FIC-A', 'Registro ficticio para pruebas.'),
  ('PARTIDO FICTICIO DE PRUEBA BETA', 'FIC-B', 'Registro ficticio para pruebas.');

INSERT INTO candidatos (nombres_completos) VALUES
  ('PERSONA FICTICIA DE PRUEBA UNO'),
  ('PERSONA FICTICIA DE PRUEBA DOS'),
  ('PERSONA FICTICIA DE PRUEBA TRES');

SET @partido_alfa = (
  SELECT partido_id FROM partidos WHERE siglas = 'FIC-A'
);
SET @partido_beta = (
  SELECT partido_id FROM partidos WHERE siglas = 'FIC-B'
);
SET @candidato_uno = (
  SELECT candidato_id FROM candidatos WHERE nombres_completos = 'PERSONA FICTICIA DE PRUEBA UNO'
);
SET @candidato_dos = (
  SELECT candidato_id FROM candidatos WHERE nombres_completos = 'PERSONA FICTICIA DE PRUEBA DOS'
);
SET @candidato_tres = (
  SELECT candidato_id FROM candidatos WHERE nombres_completos = 'PERSONA FICTICIA DE PRUEBA TRES'
);

-- Las posiciones presidenciales fijan explícitamente distrito nacional (1) y lista 0.
INSERT INTO postulaciones
  (candidato_id, partido_id, cargo, distrito_id, numero_lista)
VALUES
  (@candidato_uno, @partido_alfa, 'PRESIDENTE', 1, 0),
  (@candidato_dos, @partido_alfa, 'VICEPRESIDENTE_1', 1, 0),
  (@candidato_tres, @partido_alfa, 'VICEPRESIDENTE_2', 1, 0);

INSERT INTO planes_gobierno (partido_id, periodo, url_pdf) VALUES
  (@partido_alfa, 'FICTICIO-PRUEBA-2026', 'https://example.invalid/plan-ficticio-alfa.pdf'),
  (@partido_beta, 'FICTICIO-PRUEBA-2026', 'https://example.invalid/plan-ficticio-beta.pdf');

SET @plan_alfa = (
  SELECT plan_id FROM planes_gobierno WHERE partido_id = @partido_alfa
);
SET @plan_beta = (
  SELECT plan_id FROM planes_gobierno WHERE partido_id = @partido_beta
);

INSERT INTO propuestas
  (plan_id, titulo_corto, resumen_conciso, cita_textual, pagina_pdf_inicio)
VALUES
  (@plan_alfa, 'Propuesta ficticia de prueba alfa uno',
   'Resumen ficticio para pruebas; no describe un plan real.',
   'TEXTO FICTICIO DE PRUEBA; no corresponde a una propuesta real.', 1),
  (@plan_alfa, 'Propuesta ficticia de prueba alfa dos',
   'Resumen ficticio para pruebas; no describe un plan real.',
   'TEXTO FICTICIO DE PRUEBA; no corresponde a una propuesta real.', 1),
  (@plan_beta, 'Propuesta ficticia de prueba beta uno',
   'Resumen ficticio para pruebas; no describe un plan real.',
   'TEXTO FICTICIO DE PRUEBA; no corresponde a una propuesta real.', 1);
