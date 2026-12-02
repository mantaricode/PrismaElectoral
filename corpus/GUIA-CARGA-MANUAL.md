# Guía de carga manual del corpus

Esta guía explica cómo documentar información investigada en los archivos JSON de `corpus/`. Los ejemplos son ficticios, solo ilustrativos y no deben copiarse a las colecciones reales. No rellenes datos por intuición ni cambies los esquemas.

## Antes de empezar

1. Consulta [README.md](./README.md) para ver la relación completa entre archivos y tablas.
2. Trabaja únicamente con información respaldada por documentos identificables.
3. Conserva los nombres de propiedades que aparecen aquí: JSON usa `externalId`, `candidateId`, `partyId`, etc., en camelCase. No escribas `external_id` ni IDs autoincrementales de MariaDB.
4. Cada archivo de colección debe seguir siendo un arreglo JSON (`[]` si no hay registros).
5. Se puede omitir un campo opcional. Escribe `null` solo cuando el esquema admite valores nulos. No inventes un valor para satisfacer un campo obligatorio.
6. Las referencias deben coincidir exactamente con el `externalId` de otra colección. Respeta las mayúsculas y minúsculas.
7. Guarda documentos originales bajo `documents/`. El `documentPath`, si se informa, debe ser relativo y empezar por `documents/`; además, el archivo debe existir al validar.

Los registros de abajo son fichas de forma: describen qué se recopila y muestran cómo se escribe. Toda mención a personas, organizaciones, elecciones, títulos, citas y documentos ficticios es inventada.

## Identificadores externos

- Usa una etiqueta legible y un consecutivo, por ejemplo `ELECCION-001`, `PARTIDO-001`, `CANDIDATO-001`, `CANDIDATURA-001`, `PLAN-001`, `FUENTE-001` o `PROPUESTA-001`.
- El patrón admitido es de 1 a 255 caracteres ASCII: debe empezar por una letra o número y luego puede contener letras, números, punto, guion, guion bajo, dos puntos o barra. No uses espacios ni tildes.
- Cada identificador debe ser único dentro de su archivo. El mismo texto puede existir en otra colección, aunque usar prefijos distintos facilita la revisión.
- No reutilices IDs eliminados ni los renombres después de referenciarlos. Renombrarlo deja referencias antiguas sin resolver.
- Para relacionar registros, copia exactamente el ID, por ejemplo `candidateId: "CANDIDATO-001"`.
- La sensibilidad a mayúsculas/minúsculas forma parte de la política del corpus: `PLAN-001` y `plan-001` son IDs distintos. Mantén una sola grafía.

## Orden recomendado de incorporación

1. **Elección, partido y persona candidata**: primero `elections.json`, `parties.json` y `candidates.json`; son entidades base.
2. **Candidatura**: `candidacies.json` después de que existan la elección, el candidato y el partido. Aquí se registra el cargo postulado. La persona y su participación electoral son conceptos distintos.
3. **Fuentes y temas**: registra los documentos en `sources.json` y los temas en `topics.json`. Un tema padre debe existir si se informa.
4. **Plan de gobierno**: `government_plans.json` depende de una elección y un partido. No depende directamente de una persona candidata.
5. **Propuestas y componentes**: `proposals.json` requiere el plan; acciones e indicadores requieren la propuesta; `proposal_topics.json` requiere propuesta y tema; `plan_sources.json` requiere plan y fuente.
6. **Evidencias**: añade las colecciones de evidencia después de registrar sus entidades y fuentes. Las citas y páginas deben revisarse contra el documento original.
7. **Antecedentes y conflictos**: un antecedente requiere candidato; su evidencia requiere antecedente y fuente. Un conflicto debe referirse exactamente a una entidad existente; sus fuentes requieren conflicto y fuente.

El orden refleja las dependencias de las referencias. No es necesario que el orden físico de las filas en los JSON coincida, pero sí que todas las referencias existan al ejecutar VALIDATE.

## Colecciones

### 1. `elections.json` — elecciones

**Para qué sirve y cuándo usarla:** identifica un proceso electoral al que pueden asociarse candidaturas y planes. Crea un registro por proceso, no por candidatura.

**Recopila:** nombre oficial, tipo, país, fecha de votación, periodo de gobierno, estado y descripción si están documentados.

**Campos:** obligatorios `externalId` (cadena, 1–255, patrón de ID) y `name` (cadena no vacía, máximo 200). Opcionales: `type` (`GENERAL`, `REGIONAL`, `MUNICIPAL`, `CONGRESAL`, `PARLAMENTO_ANDINO`, `OTRA`); `country` (cadena, máximo 100); `votingDate` (fecha `YYYY-MM-DD` o `null`); `governmentPeriod` (cadena de hasta 40, o `null`); `status` (`PLANIFICADA`, `EN_CURSO`, `FINALIZADA`, `CANCELADA`); `description` (texto o `null`). Los campos opcionales no anulables deben omitirse cuando no se conozcan.

**Fuentes:** calendario, resolución o publicación oficial del organismo electoral.

**Depende de:** ninguna. La referencian candidaturas y planes.

**Ejemplo ficticio:**

```json
{
  "externalId": "ELECCION-001",
  "name": "Elección Nacional Ficticia",
  "type": "GENERAL",
  "country": "País Ficticio",
  "votingDate": "2030-04-14",
  "governmentPeriod": "2030-2035",
  "status": "PLANIFICADA"
}
```

### 2. `parties.json` — partidos políticos

**Para qué sirve y cuándo usarla:** registra la organización política, independientemente de las candidaturas que presente.

**Recopila:** nombre oficial, siglas, descripción institucional, sitio web, logo y estado registral si hay respaldo.

**Campos:** obligatorios `externalId` y `name` (cadena no vacía, máximo 200). Opcionales: `acronym` (máximo 30, puede ser `null`); `description` (texto, puede ser `null`); `website` y `logoUrl` (URL válida de hasta 2048 caracteres o `null`); `registrationStatus` (`INSCRITO`, `EN_PROCESO`, `CANCELADO`, `NO_VERIFICADO`, `OTRO`); `active` (booleano).

**Fuentes:** registro oficial de organizaciones políticas y páginas institucionales verificables.

**Depende de:** ninguna. La referencian candidaturas, planes, evidencias y conflictos.

**Ejemplo ficticio:**

```json
{
  "externalId": "PARTIDO-001",
  "name": "Movimiento Horizonte Ficticio",
  "acronym": "MHF",
  "registrationStatus": "NO_VERIFICADO",
  "active": true
}
```

### 3. `candidates.json` — personas candidatas

**Para qué sirve y cuándo usarla:** describe a una persona como entidad independiente de cualquier elección, partido o cargo.

**Recopila:** nombre completo, biografía y datos personales solo cuando estén documentados y sean pertinentes.

**Campos:** obligatorios `externalId` y `fullName` (cadena no vacía, máximo 220). Opcionales: `biography` (texto o `null`), `photoUrl` (URL válida de hasta 2048 o `null`), `birthDate` (fecha `YYYY-MM-DD` o `null`), `active` (booleano).

**Fuentes:** hoja de vida oficial y otras fuentes primarias verificables. No infieras la identidad por similitud de nombres.

**Depende de:** ninguna. La colección `candidacies.json` relaciona la persona con elección y partido.

**Ejemplo ficticio:**

```json
{
  "externalId": "CANDIDATO-001",
  "fullName": "Persona Candidata Ficticia",
  "biography": "Biografía inventada únicamente para este ejemplo.",
  "active": true
}
```

### 4. `candidacies.json` — candidaturas

**Para qué sirve y cuándo usarla:** registra una participación concreta de una persona en una elección, el partido que la presenta y el cargo postulado.

**Recopila:** elección, persona, partido, cargo, estado de inscripción, número de lista y observaciones.

**Campos:** obligatorios `externalId`, `electionId`, `candidateId`, `partyId` (IDs externos) y `office` (cadena no vacía, máximo 120). Opcionales: `registrationStatus` (`INSCRITA`, `EN_TRAMITE`, `EXCLUIDA`, `RETIRADA`, `NO_VERIFICADA`, `OTRO`); `listNumber` (cadena de hasta 30 o `null`); `notes` (texto o `null`).

**Fuentes:** listas y registros oficiales de candidaturas.

**Depende de:** una elección en `elections.json`, una persona en `candidates.json` y un partido en `parties.json`. La combinación elección + candidato + cargo debe ser única.

**Ejemplo ficticio:**

```json
{
  "externalId": "CANDIDATURA-001",
  "electionId": "ELECCION-001",
  "candidateId": "CANDIDATO-001",
  "partyId": "PARTIDO-001",
  "office": "Cargo Nacional Ficticio",
  "registrationStatus": "NO_VERIFICADA"
}
```

### 5. `government_plans.json` — planes de gobierno

**Para qué sirve y cuándo usarla:** registra la versión de un plan de gobierno perteneciente a un partido en una elección.

**Recopila:** título, elección, partido, periodo, versión documental y estado de verificación.

**Campos:** obligatorios `externalId`, `electionId`, `partyId` y `title` (cadena no vacía, máximo 300). Opcionales: `description` (texto o `null`), `period` (hasta 40 o `null`), `documentVersion` (cadena de hasta 40; si se omite, la base define su valor por defecto), `verificationStatus` (`PENDIENTE`, `EN_REVISION`, `VERIFICADO`, `OBSERVADO`).

**Fuentes:** documento original publicado por el partido y registro o repositorio electoral que lo conserva.

**Depende de:** elección y partido. La versión debe distinguirse para esa pareja elección-partido.

**Ejemplo ficticio:**

```json
{
  "externalId": "PLAN-001",
  "electionId": "ELECCION-001",
  "partyId": "PARTIDO-001",
  "title": "Plan Nacional Ficticio",
  "period": "2030-2035",
  "documentVersion": "1",
  "verificationStatus": "EN_REVISION"
}
```

### 6. `topics.json` — temas

**Para qué sirve y cuándo usarla:** mantiene el catálogo de temas que pueden clasificarse como principales o secundarios para propuestas.

**Recopila:** nombre, slug estable, descripción y, si corresponde, tema padre.

**Campos:** obligatorios `externalId`, `name` (no vacía, máximo 150) y `slug` (no vacío, máximo 170). Opcionales: `parentTopicId` (ID de otro tema o `null`), `description` (texto o `null`), `active` (booleano). El slug debe ser único.

**Fuentes:** taxonomía editorial aprobada por el proyecto. No crees temas duplicados con nombres parecidos sin revisar el catálogo.

**Depende de:** solo de otro tema si se usa `parentTopicId`. La relación propuesta-tema se registra por separado.

**Ejemplo ficticio:**

```json
{
  "externalId": "TEMA-001",
  "name": "Gestión Pública Ficticia",
  "slug": "gestion-publica-ficticia",
  "parentTopicId": null,
  "active": true
}
```

### 7. `sources.json` — fuentes documentales

**Para qué sirve y cuándo usarla:** describe una obra, documento o recurso documental una sola vez. Las relaciones con planes, propuestas, personas y partidos se registran en otras colecciones.

**Recopila:** naturaleza, tipo documental, título, emisor, fechas, URL, nombre/ruta de archivo, MIME, páginas, hash y estado de verificación, cuando se conozcan.

**Campos:** obligatorios `externalId`, `nature` (`OFICIAL` o `TERCERO`) y `title` (no vacío, máximo 500). Opcionales: `documentType` (`PLAN_GOBIERNO`, `HOJA_VIDA`, `RESOLUCION`, `DISPOSICION_FISCAL`, `SENTENCIA`, `NORMA`, `NOTICIA`, `INFORME`, `DECLARACION`, `OTRO`); `issuer` (hasta 220 o `null`); `publishedAt`, `consultedAt` (fecha o `null`); `url` (URL válida de hasta 2048 o `null`); `fileName` (hasta 255 o `null`); `documentPath` (ruta segura bajo `documents/`, máximo 1000, o `null`); `mimeType` (hasta 120 o `null`); `pageCount` (entero no negativo hasta 4294967295 o `null`); `sha256` (64 caracteres hexadecimales o `null`); `verificationStatus` (`PENDIENTE`, `EN_REVISION`, `VERIFICADA`, `OBSERVADA`, `NO_DISPONIBLE`); `notes` (texto o `null`).

**Fuentes de la ficha:** el propio documento, su sitio de publicación y sus metadatos. No inventes URLs, hashes ni fechas.

**Depende de:** ninguna. Las demás colecciones la referencian. Un `documentPath` informado debe existir al ejecutar el importador en modo VALIDATE o DRY-RUN.

**Ejemplo ficticio:**

```json
{
  "externalId": "FUENTE-001",
  "nature": "OFICIAL",
  "documentType": "PLAN_GOBIERNO",
  "title": "Documento Ficticio de Ejemplo",
  "issuer": "Entidad Ficticia",
  "publishedAt": "2030-01-15",
  "verificationStatus": "EN_REVISION",
  "notes": "Metadatos inventados para ilustrar el formato; no identifica una fuente real."
}
```

### 8. `proposals.json` — propuestas

**Para qué sirve y cuándo usarla:** representa una propuesta individual contenida en un plan de gobierno.

**Recopila:** código dentro del plan, título, resumen y, si el documento lo aporta, objetivo, población, alcance, plazo y orden documental.

**Campos:** obligatorios `externalId`, `planId`, `code` (no vacío, máximo 60), `title` (no vacío, máximo 300) y `summary` (no vacío, máximo 65535). Opcionales: `objective`, `targetPopulation`, `territorialScope` (texto o `null`); `generalTimeline` (hasta 150 o `null`); `documentOrder` (entero sin signo hasta 4294967295 o `null`); `verificationStatus` (`PENDIENTE`, `EN_REVISION`, `VERIFICADA`, `OBSERVADA`).

**Fuentes:** plan de gobierno identificado en `sources.json`, junto con la referencia documental adecuada.

**Depende de:** un plan existente. Candidato y partido se obtienen a través del plan y las relaciones electorales; no se deben agregar campos de candidato o partido a la propuesta.

**Ejemplo ficticio:**

```json
{
  "externalId": "PROPUESTA-001",
  "planId": "PLAN-001",
  "code": "P-001",
  "title": "Servicio Público Ficticio",
  "summary": "Resumen inventado para mostrar el formato.",
  "objective": "Objetivo ficticio de ejemplo.",
  "verificationStatus": "PENDIENTE"
}
```

### 9. `proposal_actions.json` — acciones de propuestas

**Para qué sirve y cuándo usarla:** desglosa una propuesta en acciones explícitas cuando el documento las presenta.

**Recopila:** descripción fiel de la acción y su orden relativo dentro de la propuesta.

**Campos:** obligatorios `externalId`, `proposalId` y `description` (texto no vacío, máximo 65535). Opcional `order` (entero entre 0 y 65535; si se omite, la base usa su valor predeterminado). La combinación propuesta + orden debe ser única.

**Fuentes:** sección correspondiente del plan. No conviertas una interpretación editorial en una acción supuestamente declarada.

**Depende de:** propuesta existente.

**Ejemplo ficticio:**

```json
{
  "externalId": "ACCION-001",
  "proposalId": "PROPUESTA-001",
  "description": "Acción ficticia descrita únicamente para este ejemplo.",
  "order": 1
}
```

### 10. `proposal_indicators.json` — indicadores y metas

**Para qué sirve y cuándo usarla:** registra indicadores o metas vinculados a una propuesta, sin inventar una línea base que el plan no ofrezca.

**Recopila:** nombre, descripción, valores, unidad, años y meta textual si aparecen en la fuente.

**Campos:** obligatorios `externalId`, `proposalId` y `name` (no vacío, máximo 250). Opcionales: `description` (texto o `null`); `baselineValue`, `targetValue` (número finito o `null`, precisión/rango compatibles con DECIMAL(18,4)); `unit` (hasta 80 o `null`); `baselineYear`, `targetYear` (entero entre 0 y 65535 o `null`); `textualGoal` (texto o `null`).

**Fuentes:** plan original, en la sección que formula el indicador.

**Depende de:** propuesta existente.

**Ejemplo ficticio:**

```json
{
  "externalId": "INDICADOR-001",
  "proposalId": "PROPUESTA-001",
  "name": "Cobertura ficticia",
  "baselineValue": 10,
  "targetValue": 25,
  "unit": "porcentaje",
  "baselineYear": 2025,
  "targetYear": 2030
}
```

### 11. `proposal_topics.json` — relación propuesta-tema

**Para qué sirve y cuándo usarla:** asigna uno o varios temas del catálogo a una propuesta; no se escribe un campo `topicId` dentro de `proposals.json`.

**Recopila:** propuesta, tema y si es la clasificación principal.

**Campos:** obligatorios `externalId`, `proposalId`, `topicId` (IDs externos). Opcional `isPrimary` (booleano). La pareja propuesta + tema es única y solo puede haber un tema principal por propuesta.

**Fuentes:** clasificación editorial del proyecto basada en el contenido de la propuesta; no es una afirmación del documento salvo que este lo diga explícitamente.

**Depende de:** propuesta y tema existentes.

**Ejemplo ficticio:**

```json
{
  "externalId": "PROPUESTA-TEMA-001",
  "proposalId": "PROPUESTA-001",
  "topicId": "TEMA-001",
  "isPrimary": true
}
```

### 12. `plan_sources.json` — relación plan-fuente

**Para qué sirve y cuándo usarla:** registra qué documentos constituyen, reproducen o complementan el plan.

**Recopila:** plan, fuente, rol documental, si es la fuente principal y notas.

**Campos:** obligatorios `externalId`, `planId`, `sourceId`. Opcionales: `documentRole` (`DOCUMENTO_ORIGINAL`, `COPIA`, `REFERENCIA_COMPLEMENTARIA`, `OTRO`); `isPrimary` (booleano); `notes` (texto o `null`). La pareja plan + fuente debe ser única.

**Fuentes:** archivo oficial del plan y versiones/copies verificables.

**Depende de:** plan y fuente existentes.

**Ejemplo ficticio:**

```json
{
  "externalId": "PLAN-FUENTE-001",
  "planId": "PLAN-001",
  "sourceId": "FUENTE-001",
  "documentRole": "DOCUMENTO_ORIGINAL",
  "isPrimary": true
}
```

### 13. `proposal_evidence.json` — evidencias de propuestas

**Para qué sirve y cuándo usarla:** vincula una afirmación/propuesta con una fuente y conserva la cita literal y la localización que permiten comprobarla.

**Recopila:** propuesta, fuente, extracto copiado fielmente, páginas del visor PDF y numeración impresa por separado.

**Campos:** obligatorios `externalId`, `proposalId`, `sourceId`, `literalExcerpt` (texto no vacío, máximo 65535). Opcionales: `pdfPageStart`, `pdfPageEnd` (entero desde 1 hasta 4294967295 o `null`); `printedPageStart`, `printedPageEnd` (cadena de hasta 30 o `null`); `evidenceRole` (`PRINCIPAL`, `COMPLEMENTARIA`, `CONTRADICTORIA`); `verificationStatus` (`PENDIENTE`, `EN_REVISION`, `VERIFICADA`, `OBSERVADA`); `notes` (texto o `null`). La página final no puede ser menor que la inicial y se admite una evidencia principal por propuesta.

**Fuentes:** documento original asociado a la propuesta. La cita y páginas deben cotejarse visualmente.

**Depende de:** propuesta y fuente existentes.

**Ejemplo ficticio (cita y páginas no reales):**

```json
{
  "externalId": "EVIDENCIA-PROPUESTA-001",
  "proposalId": "PROPUESTA-001",
  "sourceId": "FUENTE-001",
  "pdfPageStart": 2,
  "pdfPageEnd": 2,
  "printedPageStart": "2",
  "printedPageEnd": "2",
  "literalExcerpt": "Texto de cita completamente inventado para esta guía.",
  "evidenceRole": "PRINCIPAL",
  "verificationStatus": "PENDIENTE"
}
```

### 14. `candidate_evidence.json` — evidencias de candidatos

**Para qué sirve y cuándo usarla:** respalda un dato biográfico concreto de una persona; no almacena la candidatura.

**Recopila:** persona, nombre del dato respaldado, fuente, cita literal y páginas.

**Campos:** obligatorios `externalId`, `candidateId`, `sourceId`, `supportedData` (no vacío, máximo 220), `literalExcerpt` (no vacío, máximo 65535). Opcionales: páginas PDF desde 1 (enteros hasta 4294967295 o `null`), páginas impresas (cadenas hasta 30 o `null`), `verificationStatus` (`PENDIENTE`, `EN_REVISION`, `VERIFICADA`, `OBSERVADA`), `isPrimary` (booleano), `notes` (texto o `null`). Solo una evidencia principal por candidato y `supportedData`.

**Fuentes:** hoja de vida, resolución u otro documento primario relacionado con el dato.

**Depende de:** candidato y fuente existentes.

**Ejemplo ficticio:**

```json
{
  "externalId": "EVIDENCIA-CANDIDATO-001",
  "candidateId": "CANDIDATO-001",
  "sourceId": "FUENTE-001",
  "supportedData": "Dato biográfico ficticio",
  "literalExcerpt": "Cita inventada, no atribuible a documento real.",
  "verificationStatus": "PENDIENTE",
  "isPrimary": true
}
```

### 15. `party_evidence.json` — evidencias de partidos

**Para qué sirve y cuándo usarla:** respalda un dato institucional concreto del partido.

**Recopila:** partido, dato respaldado, fuente, extracto literal y páginas.

**Campos:** mismos tipos y límites que `candidate_evidence.json`, reemplazando `candidateId` por `partyId`: `externalId`, `partyId`, `sourceId`, `supportedData` (no vacío, máximo 220) y `literalExcerpt` (no vacío, máximo 65535) son obligatorios. Páginas PDF desde 1, páginas impresas, `verificationStatus`, `isPrimary` y `notes` son opcionales. Solo una principal por partido y dato respaldado.

**Fuentes:** registro oficial, estatuto, plan u otro documento adecuado al dato.

**Depende de:** partido y fuente existentes.

**Ejemplo ficticio:**

```json
{
  "externalId": "EVIDENCIA-PARTIDO-001",
  "partyId": "PARTIDO-001",
  "sourceId": "FUENTE-001",
  "supportedData": "Dato institucional ficticio",
  "literalExcerpt": "Cita inventada exclusivamente como ejemplo.",
  "verificationStatus": "PENDIENTE",
  "isPrimary": true
}
```

### 16. `antecedents.json` — antecedentes

**Para qué sirve y cuándo usarla:** registra un antecedente documental asociado a una persona. Debe describirse con precisión neutral y distinguiendo una alegación de una investigación, proceso o decisión firme.

**Recopila:** título, descripción, tipo, estado jurídico expresado por la fuente, identificador del caso y fechas que estén respaldadas.

**Campos:** obligatorios `externalId`, `candidateId`, `title` (no vacío, máximo 300) y `description` (no vacía, máximo 65535). Opcionales: `type` (`DENUNCIA`, `INVESTIGACION`, `PROCESO_FISCAL`, `PROCESO_JUDICIAL`, `SENTENCIA`, `SANCION_ADMINISTRATIVA`, `OTRO`); `legalStatus` (hasta 220 o `null`); `caseIdentifier` (hasta 150 o `null`); `eventDate`, `registeredDate`, `statusAsOfDate` (fecha o `null`); `verificationStatus` (`PENDIENTE`, `EN_REVISION`, `VERIFICADO`, `OBSERVADO`).

**Fuentes:** resolución, expediente, disposición fiscal, sentencia o documento primario pertinente. No conviertas una denuncia en una condena ni presentes una alegación como hecho probado.

**Depende de:** candidato existente. Su evidencia documental se registra por separado.

**Ejemplo ficticio:**

```json
{
  "externalId": "ANTECEDENTE-001",
  "candidateId": "CANDIDATO-001",
  "title": "Registro administrativo ficticio",
  "description": "Caso neutral e inventado para ilustrar el formato; no se refiere a una persona real.",
  "type": "OTRO",
  "verificationStatus": "PENDIENTE"
}
```

### 17. `antecedent_evidence.json` — evidencias de antecedentes

**Para qué sirve y cuándo usarla:** conserva la fuente y el pasaje que respaldan un antecedente.

**Recopila:** antecedente, fuente, extracto literal, páginas del PDF y numeración impresa.

**Campos:** obligatorios `externalId`, `antecedentId`, `sourceId`, `literalExcerpt` (no vacío, máximo 65535). Opcionales: `pdfPageStart`, `pdfPageEnd` (entero sin signo hasta 4294967295 o `null`; el estándar documental del proyecto es numeración de visor desde 1); páginas impresas (cadenas hasta 30 o `null`); `evidenceRole` (`PRINCIPAL`, `COMPLEMENTARIA`, `CONTRADICTORIA`); `verificationStatus` (`PENDIENTE`, `EN_REVISION`, `VERIFICADA`, `OBSERVADA`); `notes` (texto o `null`). La página final debe ser al menos la inicial; se admite una evidencia principal por antecedente.

**Fuentes:** el documento que sustenta el dato del antecedente. No escribas citas reconstruidas.

**Depende de:** antecedente y fuente existentes.

**Ejemplo ficticio:**

```json
{
  "externalId": "EVIDENCIA-ANTECEDENTE-001",
  "antecedentId": "ANTECEDENTE-001",
  "sourceId": "FUENTE-001",
  "pdfPageStart": 1,
  "pdfPageEnd": 1,
  "literalExcerpt": "Pasaje completamente ficticio, sin fuente real.",
  "evidenceRole": "PRINCIPAL",
  "verificationStatus": "PENDIENTE"
}
```

### 18. `documentary_conflicts.json` — conflictos documentales

**Para qué sirve y cuándo usarla:** registra discrepancias entre documentos sobre una entidad cuando no deben resolverse fusionando o sobrescribiendo datos.

**Recopila:** descripción del desacuerdo, entidad afectada, tipo, estado y criterio de resolución.

**Campos:** obligatorios `externalId`, `description` (texto no vacío, máximo 65535) y exactamente una de estas referencias: `proposalId`, `antecedentId`, `candidateId`, `partyId` o `planId`. Opcionales: `type` (`CONTENIDO`, `FECHA`, `ESTADO_JURIDICO`, `IDENTIDAD`, `CIFRA`, `OTRO`); `status` (`PENDIENTE`, `EN_REVISION`, `RESUELTO`, `NO_RESOLUBLE`); `resolutionCriteria` (texto o `null`); `resolvedAt` (fecha-hora `YYYY-MM-DD HH:mm:ss` o `YYYY-MM-DDTHH:mm:ss`, hasta 6 decimales, o `null`).

**Fuentes:** documentos discrepantes, cuya vinculación se registra en `conflict_sources.json`.

**Depende de:** exactamente una entidad afectada ya registrada.

**Ejemplo ficticio:**

```json
{
  "externalId": "CONFLICTO-001",
  "candidateId": "CANDIDATO-001",
  "type": "FECHA",
  "description": "Dos documentos ficticios muestran fechas distintas; discrepancia no resuelta.",
  "status": "EN_REVISION"
}
```

### 19. `conflict_sources.json` — fuentes de conflictos

**Para qué sirve y cuándo usarla:** vincula cada documento participante en un conflicto y permite señalar página y pasaje pertinente.

**Recopila:** conflicto, fuente, página PDF, extracto y rol de esa fuente en la discrepancia.

**Campos:** obligatorios `externalId`, `conflictId`, `sourceId`. Opcionales: `pdfPage` (entero desde 1 hasta 4294967295 o `null`); `literalExcerpt` (texto hasta 65535 o `null`); `role` (`RESPALDA_VERSION_A`, `RESPALDA_VERSION_B`, `CONTEXTUAL`, `OTRO`); `notes` (texto o `null`). La combinación conflicto + fuente + página debe respetar la clave única SQL.

**Fuentes:** documento original involucrado en la discrepancia.

**Depende de:** conflicto y fuente existentes.

**Ejemplo ficticio:**

```json
{
  "externalId": "CONFLICTO-FUENTE-001",
  "conflictId": "CONFLICTO-001",
  "sourceId": "FUENTE-001",
  "pdfPage": 1,
  "literalExcerpt": "Fragmento inventado para ilustrar el campo.",
  "role": "RESPALDA_VERSION_A"
}
```

## Fuentes, evidencias y verificación

- **Fuente (`sources.json`)**: identidad y metadatos del documento/recurso. No contiene por sí sola el extracto que respalda cada afirmación.
- **Evidencia de propuesta**: cita localizada que respalda o contradice contenido de una propuesta.
- **Evidencia de candidato/partido**: cita para un dato concreto, indicada en `supportedData`.
- **Evidencia de antecedente**: cita asociada a un antecedente específico.
- **Fuente de conflicto**: vincula un documento con la discrepancia y puede conservar su página, fragmento y rol.
- Registra `PENDIENTE` o `EN_REVISION` cuando el estado aún no esté comprobado. Usa `VERIFICADA`/`VERIFICADO` solo tras revisar el documento; respeta la forma singular/plural y el ENUM del tipo de registro.
- Un texto citado debe ser literal y cotejado. La página PDF es la posición del visor; la página impresa va en los campos `printed...` por separado.
- Conserva el documento original, su nombre y localización. No inventes URL, emisor, hash, número de página ni fecha. Si no hay URL o archivo local, omite ese campo o usa `null` solo si lo permite el esquema.

## Calidad y datos faltantes

- Antes de crear un partido, candidato, fuente o tema, busca en su colección un registro existente. La validación detecta algunos duplicados definidos por SQL, pero no identifica automáticamente a una persona por nombre.
- Candidato = persona. Candidatura = relación entre persona, partido, elección y cargo.
- Plan = pertenece a elección y partido. Propuesta = pertenece al plan. No añadas relaciones candidaturas-propuestas que el esquema no define.
- Añade evidencia cuando el dato requiera trazabilidad documental. No uses un `sourceId` como si equivaliera a una evidencia: la evidencia requiere sus propios campos y una cita literal.
- Si un campo obligatorio no está disponible, no inventes un valor: busca el documento o deja el registro pendiente fuera del corpus hasta que pueda completarse. Los campos opcionales se omiten cuando se desconocen; para campos anulables se admite `null`.
- No anotes acusaciones como conclusiones. Identifica el tipo de actuación y estado jurídico conforme al documento y deja la verificación pendiente si no hay confirmación.
- No borres una fuente o evidencia para “corregir” una discrepancia. Registra el conflicto y preserva la trazabilidad.
- Los objetos Zod son estrictos: no agregues propiedades que no aparecen en los esquemas.

## Ejemplo de flujo completo (fixture ficticio)

El siguiente objeto agrupa las filas que, en el uso real, se distribuirían entre sus respectivos 19 archivos. Es solo un fixture educativo, no se debe copiar a los JSON reales. La cita, la paginación, los nombres y los datos son completamente ficticios.

```json
{
  "elections": [
    {
      "externalId": "ELECCION-001",
      "name": "Elección Nacional Ficticia",
      "type": "GENERAL",
      "country": "País Ficticio",
      "votingDate": "2030-04-14",
      "governmentPeriod": "2030-2035",
      "status": "PLANIFICADA"
    }
  ],
  "parties": [
    {
      "externalId": "PARTIDO-001",
      "name": "Movimiento Horizonte Ficticio",
      "acronym": "MHF",
      "registrationStatus": "NO_VERIFICADO",
      "active": true
    }
  ],
  "candidates": [
    {
      "externalId": "CANDIDATO-001",
      "fullName": "Persona Candidata Ficticia",
      "biography": "Biografía inventada únicamente para este ejemplo.",
      "active": true
    }
  ],
  "candidacies": [
    {
      "externalId": "CANDIDATURA-001",
      "electionId": "ELECCION-001",
      "candidateId": "CANDIDATO-001",
      "partyId": "PARTIDO-001",
      "office": "Cargo Nacional Ficticio",
      "registrationStatus": "NO_VERIFICADA"
    }
  ],
  "government_plans": [
    {
      "externalId": "PLAN-001",
      "electionId": "ELECCION-001",
      "partyId": "PARTIDO-001",
      "title": "Plan Nacional Ficticio",
      "period": "2030-2035",
      "documentVersion": "1",
      "verificationStatus": "EN_REVISION"
    }
  ],
  "topics": [
    {
      "externalId": "TEMA-001",
      "name": "Gestión Pública Ficticia",
      "slug": "gestion-publica-ficticia",
      "parentTopicId": null,
      "active": true
    }
  ],
  "sources": [
    {
      "externalId": "FUENTE-001",
      "nature": "OFICIAL",
      "documentType": "PLAN_GOBIERNO",
      "title": "Documento Ficticio de Ejemplo",
      "issuer": "Entidad Ficticia",
      "publishedAt": "2030-01-15",
      "verificationStatus": "EN_REVISION",
      "notes": "Metadatos inventados; no identifica una fuente real."
    }
  ],
  "proposals": [
    {
      "externalId": "PROPUESTA-001",
      "planId": "PLAN-001",
      "code": "P-001",
      "title": "Servicio Público Ficticio",
      "summary": "Resumen inventado para mostrar el formato.",
      "objective": "Objetivo ficticio de ejemplo.",
      "verificationStatus": "PENDIENTE"
    }
  ],
  "proposal_actions": [
    {
      "externalId": "ACCION-001",
      "proposalId": "PROPUESTA-001",
      "description": "Acción ficticia descrita únicamente para este ejemplo.",
      "order": 1
    }
  ],
  "proposal_indicators": [
    {
      "externalId": "INDICADOR-001",
      "proposalId": "PROPUESTA-001",
      "name": "Cobertura ficticia",
      "baselineValue": 10,
      "targetValue": 25,
      "unit": "porcentaje",
      "baselineYear": 2025,
      "targetYear": 2030
    }
  ],
  "proposal_topics": [
    {
      "externalId": "PROPUESTA-TEMA-001",
      "proposalId": "PROPUESTA-001",
      "topicId": "TEMA-001",
      "isPrimary": true
    }
  ],
  "plan_sources": [
    {
      "externalId": "PLAN-FUENTE-001",
      "planId": "PLAN-001",
      "sourceId": "FUENTE-001",
      "documentRole": "DOCUMENTO_ORIGINAL",
      "isPrimary": true
    }
  ],
  "proposal_evidence": [
    {
      "externalId": "EVIDENCIA-PROPUESTA-001",
      "proposalId": "PROPUESTA-001",
      "sourceId": "FUENTE-001",
      "pdfPageStart": 2,
      "pdfPageEnd": 2,
      "printedPageStart": "2",
      "printedPageEnd": "2",
      "literalExcerpt": "Texto de cita completamente inventado para esta guía.",
      "evidenceRole": "PRINCIPAL",
      "verificationStatus": "PENDIENTE"
    }
  ],
  "candidate_evidence": [
    {
      "externalId": "EVIDENCIA-CANDIDATO-001",
      "candidateId": "CANDIDATO-001",
      "sourceId": "FUENTE-001",
      "supportedData": "Dato biográfico ficticio",
      "literalExcerpt": "Cita inventada, no atribuible a documento real.",
      "verificationStatus": "PENDIENTE",
      "isPrimary": true
    }
  ],
  "party_evidence": [
    {
      "externalId": "EVIDENCIA-PARTIDO-001",
      "partyId": "PARTIDO-001",
      "sourceId": "FUENTE-001",
      "supportedData": "Dato institucional ficticio",
      "literalExcerpt": "Cita inventada exclusivamente como ejemplo.",
      "verificationStatus": "PENDIENTE",
      "isPrimary": true
    }
  ],
  "antecedents": [
    {
      "externalId": "ANTECEDENTE-001",
      "candidateId": "CANDIDATO-001",
      "title": "Registro administrativo ficticio",
      "description": "Caso neutral e inventado para ilustrar el formato; no se refiere a una persona real.",
      "type": "OTRO",
      "verificationStatus": "PENDIENTE"
    }
  ],
  "antecedent_evidence": [
    {
      "externalId": "EVIDENCIA-ANTECEDENTE-001",
      "antecedentId": "ANTECEDENTE-001",
      "sourceId": "FUENTE-001",
      "pdfPageStart": 1,
      "pdfPageEnd": 1,
      "literalExcerpt": "Pasaje completamente ficticio, sin fuente real.",
      "evidenceRole": "PRINCIPAL",
      "verificationStatus": "PENDIENTE"
    }
  ],
  "documentary_conflicts": [
    {
      "externalId": "CONFLICTO-001",
      "candidateId": "CANDIDATO-001",
      "type": "FECHA",
      "description": "Dos documentos ficticios muestran fechas distintas; discrepancia no resuelta.",
      "status": "EN_REVISION"
    }
  ],
  "conflict_sources": [
    {
      "externalId": "CONFLICTO-FUENTE-001",
      "conflictId": "CONFLICTO-001",
      "sourceId": "FUENTE-001",
      "pdfPage": 1,
      "literalExcerpt": "Fragmento inventado para ilustrar el campo.",
      "role": "RESPALDA_VERSION_A"
    }
  ]
}
```

Al trasladar el fixture a archivos, cada propiedad superior indica un archivo sin extensión: `elections` va en `elections.json`, `government_plans` en `government_plans.json`, etc. El contenido de ese archivo sería únicamente el arreglo correspondiente.

## Comandos disponibles

Desde PowerShell, en la carpeta `backend/`:

```powershell
npm run import:corpus -- --mode validate
npm run import:corpus -- --mode dry-run
npm test -- src/importer/corpus.test.ts
npm test -- src/importer/importTransaction.test.ts
```

1. Añade registros relacionados en sus colecciones.
2. Guarda y revisa los archivos JSON.
3. Ejecuta `validate`; corrige los errores bloqueantes.
4. Vuelve a ejecutar `validate` hasta que termine sin errores.
5. Ejecuta `dry-run`.
6. Revisa conteos, referencias, orden de procesamiento y operaciones previstas.

VALIDATE y DRY-RUN no escriben en MariaDB. APPLY continúa bloqueado y no debe ejecutarse para incorporar información.
