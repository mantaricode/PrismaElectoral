# API pública de lectura

Base URL local: `http://localhost:3001`. La API no expone operaciones CRUD ni autenticación de administrador. Los datos se incorporan mediante el importador del corpus. Las rutas públicas de negocio son de lectura; las rutas POST de IA y comparación solo consultan información y no escriben en la base.

Todos los ejemplos de nombres y registros de esta documentación son marcadores ilustrativos, no datos electorales.

## Endpoints

| Método | Endpoint | Uso |
|---|---|---|
| GET | `/api/health` | Estado del backend y conexión con MariaDB |
| GET | `/api/candidates?search=` | Fórmulas presidenciales: presidente y dos vicepresidencias |
| GET | `/api/candidates/:id` | Perfil completo de una persona de fórmula |
| GET | `/api/parties?search=&page=&limit=` | Catálogo de partidos |
| GET | `/api/parties/:id` | Ficha con historia, ideología, directivos y fuentes |
| GET | `/api/parties/:id/plan?dimension=&topicId=` | Planes y propuestas del partido |
| GET | `/api/parties/:id/organization?cargo=&distritoId=` | Tarjetas de postulantes, sin perfiles parlamentarios |
| GET | `/api/topics` | Temas y dimensiones |
| GET | `/api/sources?category=&search=&page=&limit=` | Directorio de fuentes, con categorías `OFICIAL` y `TERCIARIA` |
| GET | `/api/sources/:id` | Metadatos de una fuente del directorio |
| POST | `/api/comparisons` | Propuestas verificadas y conteos de concreción por tema y partido |
| POST | `/api/ai/questions` | Consulta informativa general |
| POST | `/api/ai/candidates/:id/questions` | Consulta informativa sobre una persona de fórmula |
| POST | `/api/ai/comparisons/questions` | Consulta de IA sobre candidaturas y temas elegidos |

Las rutas POST de comparación y de IA tienen límite de 20 solicitudes por minuto. La comparación estructurada no llama al proveedor de IA.

## Filtros y validación

- `candidates`: admite `search` (máximo 100 caracteres). Devuelve exclusivamente los cargos `PRESIDENTE`, `VICEPRESIDENTE_1` y `VICEPRESIDENTE_2`; ordena por partido y nombre, sin priorizar el cargo.
- `parties`: `search`, `page` (predeterminado 1) y `limit` (predeterminado 20, máximo 100).
- `parties/:id/plan`: `dimension` (`SOCIAL`, `ECONOMICA`, `INSTITUCIONAL`, `AMBIENTAL`) y `topicId`, ambos opcionales.
- `parties/:id/organization`: `cargo` acepta los seis cargos del esquema y `distritoId` debe ser positivo. Las tarjetas contienen únicamente foto, nombre, cargo, número de lista, distrito y URL externa de hoja de vida.
- `sources`: filtra por `category` (`OFICIAL` o `TERCIARIA`), `search`, `page` y `limit`. Solo aparecen fuentes marcadas `en_directorio`.
- `comparisons`: el cuerpo contiene 2 o 3 `partyIds` distintos y al menos un `topicId`, sin IDs repetidos.
- Las entradas desconocidas, IDs no positivos, filtros no admitidos y cuerpos inválidos responden `400` (`VALIDATION_ERROR`). Una entidad inexistente responde `404`.

Los catálogos paginados usan esta forma:

```json
{
  "data": [],
  "pagination": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```

`GET /api/health`:

```json
{ "status": "ok", "database": "connected", "aiConfigured": false }
```

`GET /api/parties?search=...` devuelve el catálogo paginado:

```json
{
  "data": [{
    "id": 5,
    "name": "(partido importado)",
    "acronym": null,
    "shortDescription": null,
    "logoUrl": null
  }],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

## Ejemplos de respuestas

### Candidatos

`GET /api/candidates`

```json
[
  {
    "id": 12,
    "name": "(nombre importado)",
    "photoUrl": null,
    "cargo": "PRESIDENTE",
    "estadoInscripcion": "NO_VERIFICADA",
    "party": { "id": 5, "name": "(partido importado)", "siglas": null, "logoUrl": null }
  }
]
```

`GET /api/candidates/12` devuelve hoja de vida, trayectoria, declaraciones, casos y videos. Los datos no disponibles son `null` o arrays vacíos. El DNI no se selecciona ni se devuelve.

```json
{
  "id": 12,
  "name": "(nombre importado)",
  "photoUrl": null,
  "cargo": "PRESIDENTE",
  "estadoInscripcion": "NO_VERIFICADA",
  "party": {
    "id": 5,
    "name": "(partido importado)",
    "siglas": null,
    "description": null,
    "logoUrl": null
  },
  "hojaVida": null,
  "trayectoria": [],
  "declaraciones": null,
  "casos": [],
  "videos": []
}
```

### Partidos, plan y organización

`GET /api/parties/5`:

```json
{
  "id": 5,
  "name": "(partido importado)",
  "acronym": null,
  "logoUrl": null,
  "shortDescription": null,
  "history": { "origin": null, "trajectory": null, "scenario2026": null },
  "ideology": { "summary": null, "position": null, "source": null, "labels": [] },
  "directors": [],
  "sources": []
}
```

`GET /api/parties/5/plan?dimension=SOCIAL&topicId=2` devuelve `{ "plans": [...] }`. Cada plan incluye sus propuestas y datos de trazabilidad. Se incluye `verified` para distinguir el estado de revisión; el comparador y las rutas de IA recuperan solo propuestas verificadas.

```json
{
  "plans": [{
    "id": 8,
    "period": "2026-2031",
    "pdfUrl": "(URL del PDF)",
    "pageCount": null,
    "source": null,
    "proposals": [{
      "id": 21,
      "title": "(título extraído)",
      "summary": "(resumen extraído)",
      "citation": "(cita textual del documento)",
      "section": null,
      "pdfStartPage": 12,
      "metaText": null,
      "verified": false,
      "hasMeta": false,
      "hasDeadline": false,
      "hasBudget": false,
      "hasResponsible": false,
      "topics": [],
      "actions": [],
      "indicators": []
    }]
  }]
}
```

`GET /api/parties/5/organization?cargo=DIPUTADO&distritoId=1`:

```json
[
  {
    "candidateId": 18,
    "name": "(nombre importado)",
    "photoUrl": null,
    "cargo": "DIPUTADO",
    "listNumber": 1,
    "externalBiographyUrl": null,
    "district": { "id": 1, "name": "Nivel Nacional" }
  }
]
```

### Temas y fuentes

`GET /api/topics`:

```json
[{ "id": 2, "dimension": "SOCIAL", "name": "(tema importado)" }]
```

`GET /api/sources?category=OFICIAL` devuelve `{ "data": [...], "pagination": {...} }`. Cada elemento contiene `id`, `name`, `category`, `subtype`, `description`, `url` e `iconUrl`. No se exponen rutas locales ni credenciales.

```json
{
  "id": 4,
  "name": "(fuente importada)",
  "category": "OFICIAL",
  "subtype": "(tipo de fuente)",
  "description": null,
  "url": "(URL publicada)",
  "iconUrl": null
}
```

### Comparación

Solicitud:

```json
{ "partyIds": [5, 6], "topicIds": [2] }
```

`POST /api/comparisons` cuenta y devuelve en `proposals` solo las propuestas verificadas cuyo tema principal coincide con el tema consultado. `relacionadas` reúne las propuestas verificadas vinculadas al tema consultado cuyo tema principal es otro; cada una incluye `temaPrincipal`. Los totales y el perfil de concreción corresponden solo al tema principal. La ruta no genera puntajes, rankings ni conclusiones valorativas.

```json
{
  "topics": [{
    "id": 2,
    "dimension": "SOCIAL",
    "name": "(tema importado)",
    "parties": [{
      "party": { "id": 5, "name": "(partido importado)", "acronym": null },
      "total": 1,
      "verificadas": 1,
      "no_verificadas": 0,
      "excludedUnverifiedCount": 0,
      "proposals": [{
        "id": 21,
        "title": "(título importado)",
        "summary": "(resumen importado)",
        "citation": "(cita del plan)",
        "pdfStartPage": 12,
        "hasMeta": true,
        "hasDeadline": false,
        "hasBudget": false,
        "hasResponsible": false,
        "indicatorCount": 1,
        "plan": { "period": "2026-2031", "pdfUrl": "(URL del PDF)" },
        "source": null
      }],
      "relacionadas": [{
        "id": 22,
        "title": "(título relacionado)",
        "summary": "(resumen importado)",
        "citation": "(cita del plan)",
        "pdfStartPage": 14,
        "temaPrincipal": {
          "id": 4,
          "dimension": "ECONOMICA",
          "nombre": "(tema principal del catálogo)"
        }
      }],
      "concretion": {
        "proposalCount": 1,
        "withMeta": 1,
        "withDeadline": 0,
        "withBudget": 0,
        "withIndicators": 1
      }
    }]
  }]
}
```

### Consultas de IA

Los cuerpos son `{ "question": "..." }` para preguntas generales o de una persona; la ruta de comparación de IA recibe `candidateIds` (dos IDs), `topicIds` y `question`. La respuesta contiene texto, estado de evidencia, fuentes verificables y tiempos. Si no hay propuestas verificadas con fuente asociada, la API responde en modo `evidence-only` sin solicitar una respuesta factual al modelo.

```json
{
  "answer": "(respuesta descriptiva con referencias [F{id}] y página o fecha)",
  "evidenceAvailable": true,
  "sources": [{
    "id": 4,
    "title": "(documento o medio)",
    "issuingOrganization": "OFICIAL",
    "publishedAt": null,
    "url": "(URL publicada)",
    "sourceType": "(tipo)"
  }],
  "mode": "ai",
  "timing": { "systemMs": 1, "providerMs": 20 }
}
```

## Seguridad y pruebas

- Las consultas usan parámetros mysql2. Los nombres de columnas de ordenamiento no vienen del usuario.
- El DNI no se consulta en los DTO públicos.
- La IA valida que cada cita de un plan incluya página PDF y cada cita de un caso incluya fecha de publicación.
- Helmet permanece activo; CORS permite `GET`, `POST` y `OPTIONS`.
- Los endpoints comprueban parámetros y cuerpos con Zod, incluidos parámetros desconocidos.
- Las pruebas unitarias/API son `npm test`; `npm run build` verifica TypeScript.
- La integración MariaDB usa solo filas sintéticas dentro de una transacción con rollback y se habilita expresamente con `RUN_MARIADB_INTEGRATION=true`.
