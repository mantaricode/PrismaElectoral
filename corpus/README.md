# Corpus de Prisma Electoral

Este corpus está diseñado para alimentar `prisma_electoral_bd`. Los archivos de entidades contienen arreglos JSON vacíos hasta que se incorporen datos investigados y revisados. No añadas filas de ejemplo ni copies contenido de corpus anteriores.

La información se incorpora manualmente en las 19 colecciones JSON. Para conocer qué registrar, el formato de cada colección y el procedimiento recomendado, consulta la [Guía de carga manual](./GUIA-CARGA-MANUAL.md).

## Identificadores y referencias

- Cada registro usa `externalId`: cadena estable, inmutable y sensible a mayúsculas/minúsculas.
- Las relaciones contienen el `externalId` exacto del registro relacionado. No contienen IDs autoincrementales de MariaDB.
- Cada `externalId` debe ser único dentro de su colección. No reutilices un identificador eliminado.
- No se fusionan entidades por coincidencias aproximadas de nombres. Un posible duplicado exige revisión humana.
- `manifest.json` declara el formato y los nombres de las colecciones.

## Archivos y tablas destino

| Archivo | Tabla | Relación principal |
|---|---|---|
| `elections.json` | `elecciones` | Registro electoral. |
| `parties.json` | `partidos_politicos` | Organización política; no almacena candidatos. |
| `candidates.json` | `candidatos` | Persona independiente de su participación. |
| `candidacies.json` | `candidaturas` | Referencia a elección, persona y partido; contiene el cargo. |
| `government_plans.json` | `planes_gobierno` | Pertenece a una elección y un partido. No tiene candidato. |
| `topics.json` | `temas` | Tema y, opcionalmente, referencia al tema padre. |
| `sources.json` | `fuentes` | Metadatos de fuente y ruta relativa del documento. |
| `proposals.json` | `propuestas` | Pertenece a un plan por `planId`; no tiene candidato. |
| `proposal_actions.json` | `propuesta_acciones` | Referencia a una propuesta. |
| `proposal_indicators.json` | `propuesta_indicadores` | Referencia a una propuesta. |
| `proposal_topics.json` | `propuesta_tema` | Relación N:M explícita entre propuesta y tema. |
| `plan_sources.json` | `plan_fuente` | Relación N:M explícita entre plan y fuente. |
| `proposal_evidence.json` | `propuesta_evidencia` | Propuesta, fuente, cita literal y páginas. |
| `candidate_evidence.json` | `candidato_evidencia` | Candidato, dato respaldado, fuente, cita y páginas. |
| `party_evidence.json` | `partido_evidencia` | Partido, dato respaldado, fuente, cita y páginas. |
| `antecedents.json` | `antecedentes` | Antecedente asociado a una persona candidata. |
| `antecedent_evidence.json` | `antecedente_evidencia` | Antecedente, fuente, cita literal y páginas. |
| `documentary_conflicts.json` | `conflictos_documentales` | Un único objeto afectado, descrito por referencia externa. |
| `conflict_sources.json` | `conflicto_fuente` | Conflicto, fuente y ubicación documental. |

## Campos por entidad

`externalId` es obligatorio en cada registro y asociación; se usa como identidad del corpus, no como columna de MariaDB.

| Archivo | Obligatorios | Opcionales / anulables |
|---|---|---|
| `elections.json` | `externalId`, `name` | `type`, `country`, `votingDate`, `governmentPeriod`, `status`, `description` |
| `parties.json` | `externalId`, `name` | `acronym`, `description`, `website`, `logoUrl`, `registrationStatus`, `active` |
| `candidates.json` | `externalId`, `fullName` | `biography`, `photoUrl`, `birthDate`, `active` |
| `candidacies.json` | `externalId`, `electionId`, `candidateId`, `partyId`, `office` | `registrationStatus`, `listNumber`, `notes` |
| `government_plans.json` | `externalId`, `electionId`, `partyId`, `title` | `description`, `period`, `documentVersion`, `verificationStatus` |
| `topics.json` | `externalId`, `name`, `slug` | `parentTopicId`, `description`, `active` |
| `sources.json` | `externalId`, `nature`, `title` | `documentType`, `issuer`, `publishedAt`, `consultedAt`, `url`, `documentPath`, `fileName`, `mimeType`, `pageCount`, `sha256`, `verificationStatus`, `notes` |
| `proposals.json` | `externalId`, `planId`, `code`, `title`, `summary` | `objective`, `targetPopulation`, `territorialScope`, `generalTimeline`, `documentOrder`, `verificationStatus` |
| `proposal_actions.json` | `externalId`, `proposalId`, `description` | `order` |
| `proposal_indicators.json` | `externalId`, `proposalId`, `name` | `description`, `baselineValue`, `targetValue`, `unit`, `baselineYear`, `targetYear`, `textualGoal` |
| `proposal_topics.json` | `externalId`, `proposalId`, `topicId` | `isPrimary` |
| `plan_sources.json` | `externalId`, `planId`, `sourceId` | `documentRole`, `isPrimary`, `notes` |
| `proposal_evidence.json` | `externalId`, `proposalId`, `sourceId`, `literalExcerpt` | `pdfPageStart`, `pdfPageEnd`, `printedPageStart`, `printedPageEnd`, `evidenceRole`, `verificationStatus`, `notes` |
| `candidate_evidence.json` | `externalId`, `candidateId`, `sourceId`, `supportedData`, `literalExcerpt` | páginas PDF/impresas, `verificationStatus`, `isPrimary`, `notes` |
| `party_evidence.json` | `externalId`, `partyId`, `sourceId`, `supportedData`, `literalExcerpt` | páginas PDF/impresas, `verificationStatus`, `isPrimary`, `notes` |
| `antecedents.json` | `externalId`, `candidateId`, `title`, `description` | `type`, `legalStatus`, `caseIdentifier`, `eventDate`, `registeredDate`, `statusAsOfDate`, `verificationStatus` |
| `antecedent_evidence.json` | `externalId`, `antecedentId`, `sourceId`, `literalExcerpt` | páginas PDF/impresas, `evidenceRole`, `verificationStatus`, `notes` |
| `documentary_conflicts.json` | `externalId`, `description` y exactamente uno de `proposalId`, `antecedentId`, `candidateId`, `partyId`, `planId` | `type`, `status`, `resolutionCriteria`, `resolvedAt` |
| `conflict_sources.json` | `externalId`, `conflictId`, `sourceId` | `pdfPage`, `literalExcerpt`, `role`, `notes` |

## Enumeraciones SQL

Usa exactamente los valores siguientes, respetando mayúsculas:

- Elecciones: `GENERAL`, `REGIONAL`, `MUNICIPAL`, `CONGRESAL`, `PARLAMENTO_ANDINO`, `OTRA`; estados `PLANIFICADA`, `EN_CURSO`, `FINALIZADA`, `CANCELADA`.
- Partidos: `INSCRITO`, `EN_PROCESO`, `CANCELADO`, `NO_VERIFICADO`, `OTRO`.
- Candidaturas: `INSCRITA`, `EN_TRAMITE`, `EXCLUIDA`, `RETIRADA`, `NO_VERIFICADA`, `OTRO`.
- Planes: `PENDIENTE`, `EN_REVISION`, `VERIFICADO`, `OBSERVADO`.
- Fuentes: naturaleza `OFICIAL`, `TERCERO`; tipo `PLAN_GOBIERNO`, `HOJA_VIDA`, `RESOLUCION`, `DISPOSICION_FISCAL`, `SENTENCIA`, `NORMA`, `NOTICIA`, `INFORME`, `DECLARACION`, `OTRO`.
- Propuestas y evidencias: verificación `PENDIENTE`, `EN_REVISION`, `VERIFICADA`, `OBSERVADA`; evidencias `PRINCIPAL`, `COMPLEMENTARIA`, `CONTRADICTORIA`.
- Antecedentes: verificación `PENDIENTE`, `EN_REVISION`, `VERIFICADO`, `OBSERVADO`.
- Acciones, indicadores y temas: sin ENUM en sus columnas de contenido.
- Relación plan-fuente: `DOCUMENTO_ORIGINAL`, `COPIA`, `REFERENCIA_COMPLEMENTARIA`, `OTRO`.
- Antecedentes: `DENUNCIA`, `INVESTIGACION`, `PROCESO_FISCAL`, `PROCESO_JUDICIAL`, `SENTENCIA`, `SANCION_ADMINISTRATIVA`, `OTRO`.
- Conflictos: tipo `CONTENIDO`, `FECHA`, `ESTADO_JURIDICO`, `IDENTIDAD`, `CIFRA`, `OTRO`; estado `PENDIENTE`, `EN_REVISION`, `RESUELTO`, `NO_RESOLUBLE`.
- Fuentes de conflicto: `RESPALDA_VERSION_A`, `RESPALDA_VERSION_B`, `CONTEXTUAL`, `OTRO`.

Los valores opcionales con DEFAULT SQL pueden omitirse; no se deben inventar. Las columnas generadas `unicidad_principal` no se incluyen en el corpus.

## Integridad y documentos

- Todas las referencias deben resolver por `externalId` dentro de la colección indicada.
- Una propuesta referencia un plan; un plan referencia elección y partido; una candidatura relaciona elección, candidato, partido y cargo.
- `proposal_topics.json` es la única fuente de asociaciones propuesta-tema. El tema principal es único por propuesta.
- Puede existir como máximo una evidencia principal por propuesta, antecedente, candidato+dato respaldado o partido+dato respaldado, conforme a los índices SQL.
- Se respetan las claves únicas de elecciones, candidaturas, planes por elección/partido/versión, propuestas por plan/código, acciones por propuesta/orden, temas, partidos y relaciones asociativas.
- Un conflicto debe apuntar exactamente a una entidad afectada.
- Fechas usan `YYYY-MM-DD`; valores numéricos deben respetar los rangos SQL. Las páginas PDF son posiciones desde 1 del visor; no las confundas con numeración impresa.
- `literalExcerpt` debe transcribirse de la fuente. No se generan citas ni páginas automáticamente.
- Los documentos originales se guardan bajo `documents/`; `documentPath` usa una ruta relativa que comienza por `documents/`, sin segmentos `..` ni rutas absolutas. No se guardan credenciales ni datos de conexión aquí.

## Importación

La validación y el dry-run disponibles verifican este contrato sin escribir en MariaDB. El modo `APPLY` permanece bloqueado; ninguna importación persistente debe ejecutarse sin autorización expresa. Ningún importador debe usar relaciones del modelo anterior ni escribir desde React.

## Comprobación Fase 9.1

Los archivos del corpus se validan sin abrir MariaDB:

```powershell
cd backend
npm run import:corpus -- --mode validate
npm run import:corpus -- --mode dry-run
```

Los resultados separan registros válidos e inválidos, referencias resueltas e incorrectas, duplicados, operaciones previstas y ciclos. Los archivos reales deben permanecer con arreglos vacíos hasta una revisión humana y una autorización posterior.

Flujo recomendado para la carga manual:

1. Añadir registros relacionados en sus colecciones.
2. Ejecutar VALIDATE y resolver errores.
3. Ejecutar DRY-RUN y revisar el resumen.

Los comandos paso a paso y el fixture educativo validado están en la [Guía de carga manual](./GUIA-CARGA-MANUAL.md).

El SQL no conserva `externalId` ni contiene una tabla de correspondencia persistente. Por ello, aún no se garantiza idempotencia entre ejecuciones; no se han añadido columnas, tablas ni archivos de estado persistentes.

## Fase 9.2

Las claves naturales existentes permiten identificar con garantías variables algunas entidades. Candidatos, fuentes, indicadores, evidencias, antecedentes y conflictos no tienen una clave natural completa y no pueden garantizar idempotencia únicamente con el esquema actual.

Se han diseñado interfaces de transacción y repositorio mediante mocks. El motor simulado puede probar commit, rollback y liberación, pero no está conectado a MariaDB ni a `APPLY`.
