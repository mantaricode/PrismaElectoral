# API CRUD administrativa

Las operaciones de escritura pueden autorizarse con una sesión administrativa del navegador o con `Authorization: Bearer <ADMIN_API_TOKEN>` para clientes de confianza como el runner de integración. El token se configura solo en el backend con un secreto aleatorio de al menos 32 caracteres. Si no está configurado, el login y las escrituras responden `503`; no se acepta un token en query string ni en el body.

## Sesiones administrativas

- `POST /api/admin/auth/login` recibe `{ "credential": "<ADMIN_API_TOKEN>" }`. Requiere el `Origin` exacto de `FRONTEND_URL` y aplica un límite de intentos fallidos.
- `GET /api/admin/auth/me` comprueba la cookie y devuelve `{ "authenticated": true, "csrfToken": "...", "expiresAt": 0 }`.
- `POST /api/admin/auth/logout` requiere la cookie de sesión y el encabezado `X-CSRF-Token`; responde `204` y revoca la sesión.
- El login emite una cookie `HttpOnly`, `SameSite=Strict` y `Path=/`; es `Secure` en producción. Su duración se configura con `ADMIN_SESSION_TTL_SECONDS` (60–86400 segundos, predeterminado 1800).
- Las escrituras autenticadas por cookie requieren el `Origin` permitido y el `X-CSRF-Token` recibido del login o de `/me`. Las escrituras Bearer conservan compatibilidad con el runner.
- CORS permite credenciales solo desde el origen de `FRONTEND_URL`. En producción, el frontend debe usar HTTPS; configura `TRUST_PROXY_HOPS` únicamente según la topología real del proxy TLS.
- Las sesiones se guardan en memoria y se invalidan al cerrar sesión, expirar o reiniciar el backend. Un despliegue con varias instancias necesita un almacenamiento compartido antes de escalar.

La API conserva los GET existentes. En particular, `/api/candidates` sigue listando **candidaturas**, no personas; el CRUD de `candidatos` usa `/api/people`. Los planes pertenecen a una elección y un partido; las propuestas pertenecen a un plan. Los identificadores y las tablas asociativas siguen el esquema SQL vigente.

## Recursos y tablas

Cada recurso tiene `GET` de colección, `POST` de creación, `GET` de detalle, `PUT` de actualización y `DELETE`, salvo que se indique que el detalle GET existente conserva su respuesta histórica. Las colecciones nuevas aceptan `limit` (1–500, por defecto 100) y `offset` (por defecto 0) y responden `{ "data": [], "total": 0, "limit": 100, "offset": 0 }`.

| Recurso REST | Tabla |
|---|---|
| `/api/elections` | `elecciones` |
| `/api/parties` | `partidos_politicos` |
| `/api/people` | `candidatos` |
| `/api/candidacies` | `candidaturas` |
| `/api/plans` | `planes_gobierno` |
| `/api/topics` | `temas` |
| `/api/sources` | `fuentes` |
| `/api/proposals` | `propuestas` |
| `/api/proposal-actions` | `propuesta_acciones` |
| `/api/proposal-indicators` | `propuesta_indicadores` |
| `/api/proposal-topics` | `propuesta_tema` |
| `/api/plan-sources` | `plan_fuente` |
| `/api/proposal-evidence` | `propuesta_evidencia` |
| `/api/candidate-evidence` | `candidato_evidencia` |
| `/api/party-evidence` | `partido_evidencia` |
| `/api/antecedents` | `antecedentes` |
| `/api/antecedent-evidence` | `antecedente_evidencia` |
| `/api/conflicts` | `conflictos_documentales` |
| `/api/conflict-sources` | `conflicto_fuente` |

`propuesta_tema` usa clave compuesta: el detalle, `PUT` y `DELETE` se identifican con `/api/proposal-topics/:proposalId/:topicId`. Los demás detalles usan `/:id`.

## Altas compuestas atómicas

Estas rutas crean un registro padre y sus relaciones en una transacción única. Las listas de relaciones son opcionales:

- `POST /api/proposals/with-topics`: `{ "proposal": <propuesta>, "topics": [{ "tema_id": 4, "es_principal": true }] }`.
- `POST /api/plans/with-sources`: `{ "plan": <plan>, "sources": [{ "fuente_id": 2, "es_fuente_principal": true }] }`.
- `POST /api/antecedents/with-evidence`: `{ "antecedent": <antecedente>, "evidences": [{ "fuente_id": 2, "extracto_literal": "..." }] }`.
- `POST /api/conflicts/with-sources`: `{ "conflict": <conflicto>, "sources": [{ "fuente_id": 2, "papel_en_conflicto": "CONTEXTUAL" }] }`.

Los campos del padre usan los mismos esquemas Zod que los endpoints individuales; los hijos no aceptan la FK del padre, ya que el servicio la asigna usando el ID recién creado. Una FK faltante, duplicado o fallo de restricción revierte el padre y todos los hijos.

## Formato HTTP

- `POST` responde `201` con `{ "data": <registro> }`.
- `GET` de detalle responde `200` con `{ "data": <registro> }`, excepto las rutas GET históricas conservadas (`/api/parties/:id`, `/api/sources/:id` y `/api/topics`).
- `PUT` responde `200` con `{ "data": <registro actualizado> }`.
- `DELETE` responde `204` sin body.
- Body inválido o actualización vacía: `400`.
- Recurso inexistente: `404`.
- Clave única duplicada, referencia ausente o restricción FK/CHECK: `409`.
- Base no disponible: `503`.

Las rutas de detalle y colecciones nuevas devuelven registros en nombres de columna SQL. Los esquemas Zod estrictos rechazan columnas desconocidas, incluidas las columnas virtuales generadas (`unicidad_principal`). En las evidencias principales se escribe `es_evidencia_principal` o `rol_evidencia`; nunca la columna virtual.

## Reglas de borrado y transacciones

- `DELETE /api/people/:id`, `/api/parties/:id` y `/api/topics/:id` desactivan el registro (`activo = 0`) y conservan sus evidencias y relaciones para trazabilidad.
- Los demás `DELETE` aplican el comportamiento exacto de las claves foráneas del SQL. Una restricción `RESTRICT` se informa como `409`; cascadas y `SET NULL` son responsabilidad de MariaDB según el esquema.
- Cada escritura y sus comprobaciones de referencias se ejecutan en una transacción de una única conexión del pool. Las referencias faltantes se rechazan antes de escribir.
- Las relaciones se administran mediante sus recursos asociativos (por ejemplo, `POST /api/proposal-topics`). No se realizan importaciones ni se cargan registros de prueba.

## Ejemplos

```http
POST /api/elections
Authorization: Bearer <ADMIN_API_TOKEN>
Content-Type: application/json

{"nombre":"Elecciones generales"}
```

```http
POST /api/candidacies
Authorization: Bearer <ADMIN_API_TOKEN>
Content-Type: application/json

{"eleccion_id":1,"candidato_id":2,"partido_id":3,"cargo_postulado":"Presidencia"}
```

```http
POST /api/proposal-topics
Authorization: Bearer <ADMIN_API_TOKEN>
Content-Type: application/json

{"propuesta_id":10,"tema_id":4,"es_principal":true}
```

Respuesta para una colección vacía:

```json
{"data":[],"total":0,"limit":100,"offset":0}
```

Error de autorización:

```json
{"error":{"code":"UNAUTHORIZED","message":"Se requiere un token de administrador válido."}}
```

Las pruebas unitarias de rutas, validación y transacciones usan mocks. La suite de integración real está aislada y solo se inicia mediante el comando dedicado descrito a continuación.

## Integración CRUD con MariaDB

Las pruebas reales se ejecutan aparte y en serie:

```powershell
cd backend
npm run test:integration
```

Configura primero `ADMIN_API_TOKEN` solo en `backend/.env` con al menos 32 caracteres; no lo compartas ni lo añadas al repositorio. El runner exige que `DB_NAME` sea `prisma_electoral_bd`, comprueba que las 19 tablas estén vacías y aborta antes de escribir si falta la autorización, el destino es incorrecto o hay datos iniciales.

Cada escenario obtiene una conexión, inicia una transacción y enlaza las peticiones CRUD a esa misma conexión. Las escrituras de cada request usan savepoints; al terminar el escenario se ejecuta `ROLLBACK` obligatorio y se comparan los conteos de las 19 tablas con los iniciales. `npm test` no ejecuta las pruebas reales; estas requieren el comando dedicado.
