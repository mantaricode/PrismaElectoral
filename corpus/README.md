# Corpus de Prisma Electoral

Este corpus nuevo corresponde al esquema de `database/schema.sql`. Los identificadores externos (`externalId`) y sus referencias son estables y no dependen de IDs autoincrementales de MariaDB. El importador solo lee los 19 archivos en español enumerados en `collectionFiles`; no consume colecciones ni documentos del corpus anterior.

Los 19 JSON comienzan vacíos. Agrega únicamente datos respaldados por sus documentos o ingresados manualmente por el dueño del corpus. Un dato ausente se representa como `null`; no uses textos que afirmen ausencia de antecedentes o declaraciones.

## Un archivo por tabla

| Archivo | Tabla |
|---|---|
| `fuentes.json` | `fuentes` |
| `partidos.json` | `partidos` |
| `partido_ideologia.json` | `partido_ideologia` |
| `partido_directivos.json` | `partido_directivos` |
| `partido_fuente.json` | `partido_fuente` |
| `temas.json` | `temas` |
| `planes_gobierno.json` | `planes_gobierno` |
| `propuestas.json` | `propuestas` |
| `propuesta_tema.json` | `propuesta_tema` |
| `propuesta_acciones.json` | `propuesta_acciones` |
| `propuesta_indicadores.json` | `propuesta_indicadores` |
| `distritos_electorales.json` | `distritos_electorales` |
| `candidatos.json` | `candidatos` |
| `postulaciones.json` | `postulaciones` |
| `candidato_hoja_vida.json` | `candidato_hoja_vida` |
| `candidato_trayectoria.json` | `candidato_trayectoria` |
| `candidato_declaraciones.json` | `candidato_declaraciones` |
| `casos_vinculados.json` | `casos_vinculados` |
| `videos_cobertura.json` | `videos_cobertura` |

Cada JSON es un arreglo. Los registros tienen `externalId`, por ejemplo `partido:fuerza-popular`; las relaciones usan campos `*_ref` con el `externalId` del registro relacionado. No uses IDs internos de MariaDB.

## Regla de candidatos

Cada objeto de `candidatos.json` requiere `verificado`. El extractor crea siempre borradores con `verificado: false`. `validate`, `dry-run` y `apply` bloquean el corpus completo si algún candidato está pendiente; la lista de pendientes se imprime en español. Cambia a `true` solo tras revisar el PDF fuente. Esta marca autoriza cargar también su hoja de vida, trayectoria y declaraciones asociadas.

Los candidatos de la fórmula presidencial usan `distrito_ref: "distrito:nivel-nacional"` y `numero_lista: 0`. Senadores, diputados y Parlamento Andino usan números desde 1 y solo se muestran como tarjetas simples, sin perfil propio. El importador resuelve el distrito nacional al registro obligatorio `distrito_id=1`.

## Extracción documental

Los PDF proporcionados por el dueño van en:

- `documents/planes/`
- `documents/partidos/`
- `documents/hojas-de-vida/`

Los extractores guardan texto por página, respuestas crudas de IA, borradores e informes bajo `backend/.work/pdf-extraction/` (ignorado por Git). La API key de IA no se guarda allí ni se imprime. Se envían bloques de cinco páginas, con temperatura 0, timeout por llamada y hasta tres intentos con espera creciente. Gemini recibe `response_format: { "type": "json_object" }`; Zod valida la forma y el código comprueba cada cita contra la página.

Una página con menos de 100 caracteres extraídos se marca `POSIBLE ESCANEO` y se informa como “sin texto extraíble”; nunca genera datos. Si las páginas marcadas superan el 20 % del PDF, ese archivo se detiene sin producir JSON. OCR no está implementado.

Las citas se comparan uniendo palabras cortadas por guion al final de línea, colapsando espacios, quitando tildes y pasando a minúsculas. Los borradores conservan el texto original de las citas. Si una propuesta no contiene una cita coincidente, se rechaza y aparece en el informe de rechazos.

Los extractores de partidos y hojas de vida producen informes con dato y página. El DNI puede existir solo en el JSON privado de importación; los informes de revisión lo ocultan. No se extraen direcciones ni placas. Los datos no encontrados permanecen en `null`.

## Importación

Instala dependencias del backend y ejecuta:

```powershell
cd backend
npm run import:corpus -- --mode validate
npm run import:corpus -- --mode dry-run
npm run import:corpus -- --mode apply
```

- `validate` valida estructura, valores, referencias e IDs externos sin conectarse a MariaDB.
- `dry-run` simula el plan y muestra conteos; no escribe en la base.
- `apply` verifica candidatos antes de obtener conexión y luego inserta/actualiza todas las tablas en una transacción. Un error revierte el lote. `corpus_import_map` conserva la relación de IDs externos a internos y hace repetibles las ejecuciones.

Ejecuta una vez `database/corpus_import_map.sql` después de crear el esquema. `planes_gobierno.periodo`, `postulaciones.distrito_id` y `postulaciones.numero_lista` son obligatorios en el JSON; no se infieren desde defaults.

## Datos manuales y cobertura

`fuentes.json`, `partidos.json` (logos), `candidatos.json` (fotos), `postulaciones.json` (URL externa de hoja de vida) y `casos_vinculados.json`/`videos_cobertura.json` son también plantillas para los datos que el dueño cargará manualmente. El mismo validador Zod del importador valida esos registros.

Genera el estado de planes por partido con:

```powershell
cd backend
npm run corpus:coverage
```

El informe `corpus/informe-cobertura.json` enumera partidos con plan y partidos pendientes, sin añadir partidos de ejemplo.
