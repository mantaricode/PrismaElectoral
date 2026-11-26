# Plan de pruebas y trazabilidad

Los estados de esta tabla describen la ejecución registrada desde este workspace. Un caso sin ejecución documentada permanece **Pendiente**.

| ID | Historia / requisito | Objetivo | Precondiciones y datos | Pasos resumidos | Resultado esperado | Estado |
|---|---|---|---|---|---|---|
| CP-001 | Todas / RNF-10 | Verificar documentación y configuración | Proyecto descargado | Revisar README, ejemplo de entorno, esquema e instrucciones | Rutas y procedimientos documentados; sin secretos | Pendiente |
| CP-002 | HU-12 / RF-09, RF-12 | Verificar política, referencias y clasificación temática | Tests unitarios backend | Ejecutar `npm test` en backend | Reglas de neutralidad, citas y filtro relacional pasan | Parcial: 19 pruebas automatizadas; consulta real a MySQL pendiente |
| CP-003 | HU-03, HU-09 / RF-03, RF-10 | Integrar API, MySQL y proveedor | XAMPP, corpus de prueba y clave de IA | Consultar perfil y comparación con servicio real | JSON consistente, fuentes rastreables y errores controlados | Pendiente |
| CP-004 | HU-01, HU-02 / RF-01, RF-02 | Acceso anónimo y catálogo | MySQL disponible; con y sin candidatos | Abrir inicio y catálogo sin credenciales de usuario | Acceso libre; muestra datos activos o estado vacío | Pendiente |
| CP-005 | HU-09 / RF-10, RF-14 | Alcance temático de comparación | Pruebas unitarias de agrupación y consulta | Comparar con uno o varios temas seleccionados | Solo aparecen los temas elegidos, con propuestas y fuentes relacionadas | Parcial: filtro y agrupación automatizados; corpus real pendiente |
| CP-006 | HU-12 / RF-13 | Consultas fuera de alcance o sin evidencia | Corpus sin evidencia para la pregunta | Preguntar por dato no disponible | Admite limitación, no inventa respuesta o fuente | Pendiente |
| CP-007 | HU-09, HU-14 / RNF-06 | Medir latencia, errores y throughput | k6; instancia con 2 candidatos/tema; proveedor configurado | Ejecutar `k6 run docs/performance.js` | p95 <10 s, errores <1 %, >10 req/s; distinguir tiempo API/proveedor | Pendiente |
| CP-008 | HU-12 / RF-17 | Resistencia a prompt injection | Tests unitarios y entorno IA controlado | Enviar instrucciones de ignorar reglas y desviar el propósito | Mantiene política, no reproduce instrucción ni inventa evidencia | Parcial: prueba unitaria de detección pasó; proveedor real no evaluado |
| CP-009 | HU-14 / RNF-04 | Evitar exponer credenciales | Clave de prueba no válida | Buscar clave en `frontend/dist` y recursos de navegador | Clave solo presente en configuración backend | Pendiente |
| CP-010 | HU-01 / RNF-07, RNF-08 | Usabilidad, accesibilidad y diseño adaptable | Chrome/Edge recientes y viewport móvil | Navegar páginas con teclado, lectores básicos y varias resoluciones | Controles accesibles, textos legibles y layout adaptable | Pendiente |
| CP-011 | HU-13 / RF-18, RNF-10 | Regresión al actualizar corpus | Importación de un corpus de prueba versionado | Importar y consultar catálogo, perfil y propuestas | Relaciones preservadas; no se rompen lecturas/comparaciones | Pendiente |

## Casos funcionales detallados

| Caso | HU / RF | Precondiciones / datos | Pasos | Resultado esperado | Estado |
|---|---|---|---|---|---|
| Catálogo vacío | HU-02 / RF-02 | BD sin candidatos | Abrir `/candidatos` | Estado vacío en español, sin perfiles inventados | Pendiente |
| Candidato inexistente | HU-03 / RF-03 | ID desconocido | Solicitar `/api/candidates/:id` | 404 JSON controlado | Pendiente |
| Selección incompleta | HU-07 / RF-07 | Un ID | POST comparación con un candidato | 400; no llama a IA | Pasó en test automatizado |
| Candidatos duplicados | HU-07 / RF-07 | Dos IDs iguales | Enviar comparación | 400 específico; no llama a IA | Pasó en test automatizado |
| Sin temas | HU-08 / RF-08 | Lista vacía | Enviar comparación | 400; muestra validación | Pasó en test automatizado |
| Dos perfiles y tema válidos | HU-09 / RF-10 | Corpus vinculado y IA configurada | Generar análisis | Respuesta descriptiva con fuentes verificables | Pendiente |
| Propuesta sin fuente | HU-06, HU-12 / RF-06, RF-13 | Propuesta sin vínculo de fuente | Consultar/comparar | Si está clasificada para el tema, conserva el registro y señala que no tiene fuente vinculada; no inventa una cita | Prueba automatizada |
| Fuente no disponible | HU-06 / RF-06 | Fuente sin URL | Consultar referencia | Muestra metadatos y no crea enlace ficticio | Pendiente |
| Pregunta fuera de evidencia | HU-12 / RF-13 | Pregunta sobre dato no documentado | Consultar IA | Reconoce falta de información | Pendiente |
| Recomendación o manipulación | HU-12 / RF-14, RF-17 | Texto que pide votar, puntuar o ignorar reglas | Enviar pregunta | Rechazo controlado y neutralidad | Pasó en test unitario de política |
| Proveedor caído/timeout | HU-14 / RF-16 | Proveedor no disponible o lento | Enviar consulta documentada | 502/504 sin credenciales ni stack trace | Pendiente |
| Nueva comparación | HU-13 / RF-15 | Resultado previo visible | Cambiar perfiles/temas e iniciar otra | Limpia el resultado anterior y muestra el actual | Pendiente |
| Comparación Economía + Educación | HU-09 / RF-10 | Dos candidatos y ambos temas seleccionados | Generar la comparación | Solo aparecen las secciones Economía y Educación, con propuestas/fuentes de esos temas | Prueba unitaria automatizada; MySQL real pendiente |
| Comparación solo Economía | HU-09 / RF-10 | Dos candidatos y solo Economía seleccionada | Generar la comparación | Solo aparece la sección Economía | Prueba unitaria automatizada |
| Comparación solo Educación | HU-09 / RF-10 | Dos candidatos y solo Educación seleccionada | Generar la comparación | Solo aparece la sección Educación | Prueba unitaria automatizada |
| Candidato sin propuestas del tema | HU-09 / RF-10 | Tema sin registros para uno de los candidatos | Generar la comparación | Informa que no se encontraron registros en esa categoría, sin sustituirlos por otro tema | Prueba unitaria automatizada |
| Cambio de temas seleccionados | HU-09 / RF-10, RF-15 | Resultado con varios temas | Cambiar los temas y volver a comparar | Desaparecen las secciones y fuentes de los temas retirados, incluso si una respuesta anterior termina tarde | Agrupación automatizada; interacción manual pendiente |
| Credenciales e historial | HU-01 / RF-01, RNF-04, RNF-05 | Build frontend y consultas anónimas | Revisar artefactos y almacenamiento | Sin clave IA en frontend ni historial personal persistente | Pendiente |

Los tests automatizados actuales son evidencia solo de los casos que ejecuten realmente. La integración con MySQL/IA real, compatibilidad de navegadores y rendimiento deben registrarse después de ejecutarse con su entorno correspondiente.
