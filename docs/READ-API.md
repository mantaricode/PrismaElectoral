# Auditoría funcional de la API de lectura

Base URL local: `http://localhost:3001` (puerto efectivo confirmado desde la configuración del backend).

Los listados históricos conservan sus respuestas actuales como arrays JSON directos. Los nuevos catálogos generales de partidos y fuentes devuelven `{ "data": ..., "pagination": ... }`. Los filtros desconocidos se rechazan con `400` en lugar de ignorarse.

## Endpoints GET

| Método | Endpoint | Controlador | Servicio | Repositorio y tablas consultadas | Parámetros | Respuesta | Códigos HTTP |
|---|---|---|---|---|---|---|---|
| GET | `/api/health` | Manejador en [`app.ts`](../backend/src/app.ts) | — | Pool; `SELECT 1`, sin tablas | Ninguno | Objeto de estado | `200`, `503` |
| GET | `/api/candidates` | [`listCandidates`](../backend/src/controllers/CandidateController.ts) | — | [`CandidateRepository.list`](../backend/src/repositories/CandidateRepository.ts): `candidaturas`, `candidatos`, `elecciones`, `partidos_politicos` | `search` opcional, máximo 100 caracteres | Array de candidaturas; `[]` sin registros | `200`, `400`, `500`, `503` |
| GET | `/api/candidates/:id` | [`getCandidate`](../backend/src/controllers/CandidateController.ts) | — | [`findById`, `getPlans`, `getProposals`, `getAntecedents`, `getCandidateSources`, `getPartySources`](../backend/src/repositories/CandidateRepository.ts). Incluye `candidaturas`, `candidatos`, `elecciones`, `partidos_politicos`, `planes_gobierno`, `plan_fuente`, `fuentes`, `propuestas`, `propuesta_tema`, `temas`, `propuesta_acciones`, `propuesta_indicadores`, `propuesta_evidencia`, `candidato_evidencia`, `partido_evidencia`, `antecedentes`, `antecedente_evidencia` | `id` positivo de **candidatura** | Objeto con persona, partido, elección, cargo y arrays relacionados | `200`, `400`, `404`, `500`, `503` |
| GET | `/api/candidates/:id/antecedents` | [`getAntecedents`](../backend/src/controllers/CandidateController.ts) | — | `candidaturas`, `candidatos`, `elecciones`, `partidos_politicos`, `antecedentes`, `antecedente_evidencia`, `fuentes` | `id` de candidatura | Array; `[]` si existe sin antecedentes | `200`, `400`, `404`, `500`, `503` |
| GET | `/api/candidates/:id/plans` | [`getPlans`](../backend/src/controllers/CandidateController.ts) | — | `candidaturas`, `candidatos`, `elecciones`, `partidos_politicos`, `planes_gobierno`, `plan_fuente`, `fuentes` | `id` de candidatura | Array de planes y fuentes; `[]` si existe sin planes | `200`, `400`, `404`, `500`, `503` |
| GET | `/api/candidates/:id/proposals` | [`getProposals`](../backend/src/controllers/CandidateController.ts) | — | `candidaturas`, `candidatos`, `elecciones`, `partidos_politicos`, `planes_gobierno`, `propuestas`, `propuesta_tema`, `temas`, `propuesta_evidencia`, `fuentes`, `propuesta_acciones`, `propuesta_indicadores` | `id` de candidatura; `topicId` opcional, entero positivo | Array de propuestas del plan; `[]` si existe sin propuestas | `200`, `400`, `404`, `500`, `503` |
| GET | `/api/candidates/:id/conflicts` | [`getConflicts`](../backend/src/controllers/CandidateController.ts) | — | `candidaturas`, `conflictos_documentales`, `planes_gobierno`, `propuestas`, `antecedentes`, `conflicto_fuente`, `fuentes` | `id` de candidatura | Array; `[]` si existe sin conflictos | `200`, `400`, `404`, `500`, `503` |
| GET | `/api/parties` | [`listParties`](../backend/src/controllers/CatalogController.ts) | [`CatalogService`](../backend/src/services/CatalogService.ts) | [`CatalogRepository`](../backend/src/repositories/CatalogRepository.ts): `partidos_politicos` | Filtros, paginación y orden indicados abajo | `{ data, pagination }`; `data: []` sin registros | `200`, `400`, `500`, `503` |
| GET | `/api/parties/:id` | [`getParty`](../backend/src/controllers/CandidateController.ts) | — | `partidos_politicos`, `partido_evidencia`, `fuentes` | `id` de partido | Partido con fuentes | `200`, `400`, `404`, `500`, `503` |
| GET | `/api/topics` | [`getTopics`](../backend/src/controllers/CandidateController.ts) | — | `temas` | Ninguno | Array de temas activos; `[]` sin registros | `200`, `500`, `503` |
| GET | `/api/sources` | [`listSources`](../backend/src/controllers/CatalogController.ts) | [`CatalogService`](../backend/src/services/CatalogService.ts) | [`CatalogRepository`](../backend/src/repositories/CatalogRepository.ts): `fuentes` | Filtros, paginación y orden indicados abajo | `{ data, pagination }`; `data: []` sin registros | `200`, `400`, `500`, `503` |
| GET | `/api/sources/:id` | [`getSource`](../backend/src/controllers/CandidateController.ts) | — | `fuentes` | `id` de fuente | Metadatos documentales públicos; sin rutas internas ni hashes | `200`, `400`, `404`, `500`, `503` |

## Catálogos generales

Ambos listados responden con HTTP `200` y un objeto paginado, incluso cuando no hay registros:

```json
{
  "data": [],
  "pagination": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```

Parámetros comunes: `page` (entero desde 1, predeterminado `1`), `limit` (entero de 1 a 100, predeterminado `20`), `sortBy` (columna permitida por catálogo) y `sortOrder` (`asc` o `desc`, predeterminado `asc`). Los filtros y parámetros desconocidos se rechazan con `400`.

### Partidos

`GET /api/parties` filtra `search` por coincidencia parcial en nombre o siglas; `estado_registro` acepta `INSCRITO`, `EN_PROCESO`, `CANCELADO`, `NO_VERIFICADO` u `OTRO`; `activo` acepta `true` o `false`. Si se omite `activo`, no se excluye ninguno de los dos estados de actividad.

`sortBy` permite `id`, `nombre`, `siglas` o `estado_registro`. La respuesta contiene `id`, `name`, `acronym`, `description`, `website`, `logoUrl`, `registrationStatus` y `active`.

```http
GET http://localhost:3001/api/parties?search=Partido&estado_registro=INSCRITO&activo=true&page=1&limit=20&sortBy=nombre&sortOrder=asc
```

### Fuentes

`GET /api/sources` filtra `search` por coincidencia parcial en título o entidad emisora; `naturaleza` acepta `OFICIAL` o `TERCERO`; `tipo_documento` acepta `PLAN_GOBIERNO`, `HOJA_VIDA`, `RESOLUCION`, `DISPOSICION_FISCAL`, `SENTENCIA`, `NORMA`, `NOTICIA`, `INFORME`, `DECLARACION` u `OTRO`; `entidad_emisora` es una coincidencia exacta; `estado_verificacion` acepta `PENDIENTE`, `EN_REVISION`, `VERIFICADA`, `OBSERVADA` o `NO_DISPONIBLE`.

`sortBy` permite `id`, `titulo`, `entidad_emisora`, `fecha_publicacion`, `naturaleza`, `tipo_documento` o `estado_verificacion`. La respuesta contiene únicamente metadatos de catálogo (`id`, `title`, `issuingOrganization`, `publishedAt`, `url`, `sourceType`, `nature` y `verificationStatus`); no incluye rutas de almacenamiento, nombres locales de archivo, MIME ni hashes.

```http
GET http://localhost:3001/api/sources?search=plan&naturaleza=OFICIAL&tipo_documento=PLAN_GOBIERNO&page=1&limit=20&sortBy=fecha_publicacion&sortOrder=desc
```

`—` en la columna Servicio significa que el controlador de lectura llama directamente al repositorio; no hay una capa de servicio de lectura en estas rutas. `AIService` participa en rutas POST, no en las GET.

## Semántica de identificadores

Aunque la ruta conserva `/api/candidates/:id`, `id` es `candidaturas.id`, no `candidatos.id`. La respuesta devuelve por separado `personId`, `election`, `party` y `cargoPostulado`. Los planes y propuestas se asocian al partido y elección mediante el plan de gobierno; no se consulta ni se presupone `propuestas.candidato_id`.

## Consultas de ejemplo

```http
GET http://localhost:3001/api/health
GET http://localhost:3001/api/candidates
GET http://localhost:3001/api/candidates?search=Persona
GET http://localhost:3001/api/candidates/21
GET http://localhost:3001/api/candidates/21/plans
GET http://localhost:3001/api/candidates/21/proposals?topicId=3
GET http://localhost:3001/api/candidates/21/antecedents
GET http://localhost:3001/api/candidates/21/conflicts
GET http://localhost:3001/api/parties?search=Partido&estado_registro=INSCRITO&page=1&limit=20
GET http://localhost:3001/api/parties/3
GET http://localhost:3001/api/topics
GET http://localhost:3001/api/sources?naturaleza=OFICIAL&estado_verificacion=VERIFICADA
GET http://localhost:3001/api/sources/12
```

Los IDs de ejemplo son ilustrativos; no se insertaron esos registros.

## Respuestas y errores esperados

Listado sin filas:

```json
[]
```

Estado de base disponible:

```json
{ "status": "ok", "database": "connected", "aiConfigured": false }
```

Detalle de candidatura (forma ilustrativa):

```json
{
  "id": 21,
  "personId": 7,
  "fullName": "Nombre de la persona",
  "cargoPostulado": "Cargo registrado",
  "election": { "id": 5, "name": "Elección registrada" },
  "party": { "id": 3, "name": "Partido registrado", "sources": [] },
  "plans": [],
  "proposals": [],
  "antecedents": [],
  "sources": []
}
```

Los endpoints de planes, propuestas, antecedentes y conflictos devuelven un array. Un partido individual incluye `sources`; las fuentes individuales y del catálogo general no incluyen rutas internas de almacenamiento ni hashes. Por ejemplo:

```json
{
  "id": 3,
  "name": "Partido registrado",
  "acronym": null,
  "description": null,
  "website": null,
  "logoUrl": null,
  "registrationStatus": "NO_VERIFICADO",
  "active": true,
  "sources": []
}
```

ID o filtro inválido (`400`):

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Los datos enviados no son válidos." } }
```

Entidad inexistente (`404`; el código depende del recurso):

```json
{ "error": { "code": "CANDIDATE_NOT_FOUND", "message": "No se encontró la candidatura solicitada." } }
```

Base no disponible (`503`):

```json
{ "error": { "code": "DATABASE_UNAVAILABLE", "message": "La base de datos no está disponible temporalmente." } }
```

Error SQL no clasificado (`500`):

```json
{ "error": { "code": "INTERNAL_ERROR", "message": "Ocurrió un error interno. Inténtalo más tarde." } }
```

Una ruta no registrada devuelve `404` con `NOT_FOUND`. Los detalles inexistentes devuelven `404`; un array vacío corresponde a una relación sin filas **cuando la entidad padre sí existe**. Los catálogos generales devuelven resultados paginados y `page=999` se acepta como una página sin resultados; filtros no reconocidos se rechazan con `400`.

## Otros métodos detectados (fuera de esta validación)

Las siguientes rutas son POST y no se ejecutaron en esta auditoría:

- `/api/comparisons`
- `/api/ai/questions`
- `/api/ai/candidates/:id/questions`
- `/api/ai/comparisons/questions`

## Pruebas ejecutadas

- Suite Vitest/Supertest: incluye escenarios simulados con repositorio mockeado, sin insertar datos.
- Smoke HTTP contra MariaDB vacía: `/api/health`, listados, búsquedas, detalles inexistentes, subrecursos, filtros inválidos y ruta no registrada. Solo solicitudes GET.
- Ninguna operación de escritura o modificación del esquema forma parte de estas comprobaciones.
