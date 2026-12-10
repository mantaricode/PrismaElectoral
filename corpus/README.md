# Corpus de Prisma Electoral

Este corpus nuevo corresponde al esquema de `database/schema.sql`. Los identificadores externos (`externalId`) y sus referencias son estables y no dependen de IDs autoincrementales de MariaDB. El importador solo lee los 19 archivos en español enumerados en `collectionFiles`; no consume colecciones ni documentos del corpus anterior.

Los 19 JSON se inicializaron vacíos. Como preparación del piloto, `partidos.json` contiene la ficha mínima `partido:sicreo` y `fuentes.json` la fuente oficial del JNE. El piloto de bloque 3 está en `backend/.work`; todavía no se han promovido propuestas al corpus. Agrega únicamente datos respaldados por sus documentos o ingresados manualmente por el dueño del corpus. Un dato ausente se representa como `null`; no uses textos que afirmen ausencia de antecedentes o declaraciones.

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

El extractor crea candidatos con `verificado: false`. La revisión se exige únicamente a quienes tengan una postulación `PRESIDENTE`, `VICEPRESIDENTE_1` o `VICEPRESIDENTE_2`, o filas en `candidato_hoja_vida`, `candidato_trayectoria` o `candidato_declaraciones`. Los candidatos con solo postulaciones de `SENADOR`, `DIPUTADO` o `PARLAMENTARIO_ANDINO` no necesitan esa marca. `validate` y `dry-run` muestran los pendientes como advertencias y continúan; `apply` detiene todo el lote antes de abrir una conexión si alguno sigue pendiente. Cambia `verificado` a `true` solo tras revisar el PDF fuente.

Los candidatos de la fórmula presidencial usan `distrito_ref: "distrito:nivel-nacional"` y `numero_lista: 0`. Senadores, diputados y Parlamento Andino usan números desde 1 y solo se muestran como tarjetas simples, sin perfil propio. El importador resuelve el distrito nacional al registro obligatorio `distrito_id=1`.

## Extracción documental

Los PDF proporcionados por el dueño van en:

- `documents/planes/`
- `documents/partidos/`
- `documents/hojas-de-vida/`

La ficha mínima del piloto es `partido:sicreo` (`Partido Político SíCreo`, siglas `null`). Su fuente oficial es `fuente:jne-plan-sicreo-2026`, Jurado Nacional de Elecciones (JNE), categoría `OFICIAL`, con URL principal <https://plataformaelectoral.jne.gob.pe/>.

### Piloto del plan de SíCreo

El PDF del piloto es `Plan de Gobierno - Si Creo.pdf` y debe permanecer en `corpus/documents/planes/`. Desde `backend/`, ejecuta primero el preflight sin `--yes`:

```powershell
npm run extract:plan -- --pdf "..\corpus\documents\planes\Plan de Gobierno - Si Creo.pdf" --party-id partido:sicreo --source-id fuente:jne-plan-sicreo-2026 --model gemini-3.5-flash-lite
```

El preflight lee el texto por página para contar páginas, páginas sin texto, bloques y máximo de llamadas posibles; no llama a la IA ni crea borradores. Revisa esas cifras. Solo para autorizar el procesamiento completo, repite el comando agregando `--yes` al final:

```powershell
npm run extract:plan -- --pdf "..\corpus\documents\planes\Plan de Gobierno - Si Creo.pdf" --party-id partido:sicreo --source-id fuente:jne-plan-sicreo-2026 --model gemini-3.5-flash-lite --yes
```

Para elegir un modelo sin editar `backend/.env`, añade `--model <nombre>` tanto al preflight como a la ejecución autorizada. Para previsualizar o procesar solo bloques concretos, añade `--blocks 3` o una lista como `--blocks 1,3`. Los bloques son grupos consecutivos de cinco páginas legibles, numerados desde 1, y no se solapan. Por ejemplo:

```powershell
npm run extract:plan -- --pdf "..\corpus\documents\planes\Plan de Gobierno - Si Creo.pdf" --party-id partido:sicreo --source-id fuente:jne-plan-sicreo-2026 --model gemini-3.5-flash-lite --blocks 3
```

El preflight detalla para cada bloque sus páginas, caracteres del texto PDF, caracteres de los prompts y llamadas máximas. La ejecución requiere agregar `--yes`. La extracción requiere `AI_API_KEY` en `backend/.env`; el timeout de cada llamada lee `AI_REQUEST_TIMEOUT` de esa configuración. `AI_BASE_URL`, `AI_MODEL` y `AI_REQUEST_TIMEOUT` tienen valores predeterminados en el backend. Para comprobar la conexión con una llamada mínima, sin contenido de PDF, ejecuta `npm run check:ai` desde `backend/`; el informe no imprime la clave ni la cabecera de autorización.

Para limitar el presupuesto de una recuperación, añade `--max-calls 20` al preflight y a la ejecución con `--yes`; el extractor detiene nuevas solicitudes al alcanzar ese total, incluidos reintentos y divisiones por truncamiento. La versión `plan-proposals-v3` puede procesar solo los bloques con omisiones y reutilizar las cachés v2 de los demás. En el bloque reprocesado, la fusión prefiere las propuestas v3 y deduplica por página y cita normalizada.

El extractor procesa solo ese PDF y guarda el resultado bajo `backend/.work/pdf-extraction/drafts/sicreo/<run-id>/` (ignorado por Git). El directorio es estable para el mismo PDF, modelo y versión del prompt, por lo que repetir el mismo comando reanuda el trabajo y reutiliza los bloques terminados. Un cambio en los bytes del PDF, el modelo o la versión del prompt crea una ejecución independiente.

- `planes_gobierno.json`, `propuestas.json`, `temas.json`, `propuesta_tema.json`, `propuesta_acciones.json` y `propuesta_indicadores.json`: borradores para las tablas del plan.
- `informe-rechazos.json`: propuestas, bloques u otros datos rechazados y el motivo.
- `informe-revision.json`: resumen de páginas, propuestas extraídas, verificadas y rechazadas, llamadas realizadas, regla y evidencia del periodo, páginas sin propuestas y muestra aleatoria de revisión.
- `informe-escaneos.json`: páginas marcadas como posible escaneo.
- `paginas-extraidas.json`: texto extraído por página.
- `respuestas-ia.jsonl`: respuestas crudas de cada llamada y reintento; no incluye la clave de IA.
- `extraccion-metadata.json`: modelo, fecha, versión del prompt, periodo y evidencia, bloques solicitados, terminados, pendientes y reutilizados, y el ámbito de páginas de cada propuesta para la revalidación.
- `blocks/block-NNNN.json`: respuesta estructurada validada por bloque, con huella del PDF, modelo, versión del prompt y páginas para comprobar que el cache corresponde a esta ejecución.
- `informe-verificaciones-promocion.json`: resultado de volver a comprobar cada propuesta al promover el borrador.

Las páginas se numeran por su posición en el visor PDF, empezando en 1; la carátula es la página 1. El informe indica el total de páginas, páginas marcadas como “sin texto extraíble”, propuestas extraídas, verificadas y no verificadas con sus motivos, páginas de contenido sin propuestas, llamadas realizadas y detalle por bloque. El periodo se busca localmente en todo el texto, normalizando espacios, saltos de línea y espacios no separables. Un rango explícito `2026-2031` (también con guiones `–`/`—` o las formas “2026 al 2031” y “2026 a 2031”) se guarda como `2026-2031` con página y cita de evidencia. Solo si no aparece ningún rango explícito, se usa `2026` cuando la carátula acredita “Elecciones Generales 2026”; no se infiere 2031. Si se detectan rangos incompatibles o falta evidencia de carátula para el fallback, se detiene antes de llamar a la IA.

Revisa `informe-revision.json` y contrasta en el PDF las propuestas y citas de la muestra. Antes de marcar una propuesta como verificada, el extractor y el promotor ejecutan controles deterministas sin IA: la cita debe aparecer en la página indicada y tener al menos ocho palabras; si no aparece allí, se busca en las páginas del mismo bloque y solo se corrige si aparece literalmente en una página única; las cifras y fechas del resumen deben aparecer en la cita o `meta_texto`; los valores numéricos de `meta_texto` deben existir en la página; y las marcas de meta, plazo y presupuesto no pueden ser verdaderas si la cita carece de evidencia numérica. Si aparece en varias páginas o en ninguna, no se corrige y se registra el motivo. Las propuestas que pasan se guardan con `verificada: true` y `verificacion: "AUTOMATICA"`; las demás con `verificada: false` y `verificacion: null`, y el informe registra el motivo. La muestra sirve para revisión y auditoría; no requiere editar manualmente las marcas de verificación.

Promueve únicamente las propuestas aprobadas y sus relaciones, usando el identificador de ejecución que aparece como `<run-id>` en la ruta del borrador:

```powershell
npm run promote:plan -- --draft ".work\pdf-extraction\drafts\sicreo\<run-id>"
```

El promotor vuelve a ejecutar los controles sobre cada propuesta usando `paginas-extraidas.json` y el ámbito de páginas del bloque registrado en `extraccion-metadata.json`, escribe `informe-verificaciones-promocion.json` (incluidas las páginas corregidas) y promueve únicamente las propuestas con `verificada: true` y `verificacion: "AUTOMATICA"` que vuelven a pasar. Valida el borrador y el corpus completo antes de escribir, no toca MariaDB, filtra las relaciones de propuestas no verificadas y rechaza conflictos de identificadores. Después ejecuta:

```powershell
npm run import:corpus -- --mode validate
npm run import:corpus -- --mode dry-run
```

No ejecutes `apply` hasta que el dueño lo autorice.

Los extractores guardan texto por página, respuestas crudas de IA, borradores e informes bajo `backend/.work/pdf-extraction/` (ignorado por Git). La API key de IA no se guarda allí ni se imprime. Se envían bloques de cinco páginas, solicitando temperatura 0, con timeout por llamada configurado con `AI_REQUEST_TIMEOUT`. Ante HTTP 503 se realizan hasta tres reintentos, esperando 30, 60 y 120 segundos. Los errores de validación JSON reciben hasta dos reintentos distintos de los reintentos por 503. Si el proveedor termina con `finish_reason=length` o el JSON acaba antes de cerrar un objeto o arreglo, el bloque se divide recursivamente en mitades y no se repite la petición truncada. El preflight estima hasta siete llamadas por cada subbloque posible (63 para un bloque inicial de cinco páginas). La temperatura 0 no garantiza respuestas reproducibles y el modelo puede no respetarla. La garantía del pipeline está en validar la estructura con Zod y comprobar cada cita contra el PDF; la revisión humana sigue siendo necesaria.

Las páginas se reparten en bloques contiguos sin solapamiento. Al combinar bloques, las propuestas con el mismo identificador derivado de partido, página de inicio y cita se consideran duplicadas y la segunda aparición se registra como rechazo.

Una página con menos de 100 caracteres extraídos se marca `POSIBLE ESCANEO` y se informa como “sin texto extraíble”; nunca genera datos. Si las páginas marcadas superan el 20 % del PDF, ese archivo se detiene sin producir JSON. OCR no está implementado.

Las citas se comparan uniendo palabras cortadas por guion al final de línea, colapsando espacios, quitando tildes y pasando a minúsculas. Los borradores conservan el texto original de las citas. Si una propuesta no contiene una cita coincidente en las páginas de su bloque o no supera los controles automáticos, queda no verificada y aparece con su motivo en el informe de rechazos. Cada página sin propuestas indica si contiene `Metas (2026-2031)` o `propuestas de gobierno`; si encuentra cualquiera, el informe la marca `POSIBLE OMISIÓN`.

Los extractores de partidos y hojas de vida producen informes con dato y página. No se extraen ni almacenan DNI, direcciones, placas u otros números de documento; `candidatos.dni` se importa siempre como `null`. Los datos no encontrados permanecen en `null`.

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
- Para importar solo `distritos_electorales.json`, `candidatos.json` y `postulaciones.json`, usa `--scope listas`; no carga los archivos de hoja de vida ni modifica otras colecciones.

Ejecuta una vez `database/corpus_import_map.sql` después de crear el esquema. `planes_gobierno.periodo`, `postulaciones.distrito_id` y `postulaciones.numero_lista` son obligatorios en el JSON; no se infieren desde defaults.

## Datos manuales y cobertura

`fuentes.json`, `partidos.json` (logos), `candidatos.json` (fotos), `postulaciones.json` (URL externa de hoja de vida) y `casos_vinculados.json`/`videos_cobertura.json` son también plantillas para los datos que el dueño cargará manualmente. El mismo validador Zod del importador valida esos registros.

Genera el estado de planes por partido con:

```powershell
cd backend
npm run corpus:coverage
```

El informe `corpus/informe-cobertura.json` enumera partidos con plan y partidos pendientes, sin añadir partidos de ejemplo.
