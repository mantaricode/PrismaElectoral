# Importador del nuevo corpus

El contrato de datos, la matriz de correspondencia con las 19 tablas, los campos requeridos/opcionales y las reglas de integridad están documentados en [`../corpus/README.md`](../corpus/README.md).

## Alcance vigente: planes

Sin `--scope`, el importador y el promotor conservan el comportamiento de corpus completo. Para trabajar solo con los planes, ambos admiten `--scope planes`:

```powershell
cd backend
npm run import:corpus -- --scope planes --mode validate
npm run import:corpus -- --scope planes --mode dry-run
npm run import:corpus -- --scope planes --mode apply
npm run promote:plan -- --scope planes --draft <borrador>
```

En este alcance se leen, validan y escriben únicamente `fuentes`, `partidos`, `partido_ideologia`, `partido_directivos`, `partido_fuente`, `temas`, `planes_gobierno`, `propuestas`, `propuesta_tema`, `propuesta_acciones`, `propuesta_indicadores` y `distritos_electorales`. Los archivos y las tablas de personas no forman parte del alcance y no se leen, validan ni modifican. El bloqueo por `verificado` se evalúa únicamente entre las colecciones seleccionadas.

`dry-run` consulta MariaDB en modo de solo lectura para comprobar conflictos de claves únicas. `apply` ejecuta las escrituras del alcance seleccionado dentro de una transacción; no elimina filas ausentes del corpus. Las notas históricas de las fases 9.1 y 9.2 más abajo no describen estas capacidades actuales.

`validate` no abre una conexión MariaDB. `dry-run` usa una conexión de solo lectura para comprobar restricciones UNIQUE:

```powershell
cd backend
npm run import:corpus -- --mode validate
npm run import:corpus -- --mode dry-run
```

`APPLY` está reconocido como modo, pero se rechaza antes de leer el corpus o conectarse a la base. No se implementa ni habilita escritura hasta aprobar la resolución de identificadores externos a claves internas, la persistencia del mapeo para reejecuciones y el flujo transaccional. No ejecutes importaciones durante esta fase.

## Fase 9.1: validación y simulación

La validación usa los esquemas Zod de `backend/src/validation/corpusSchemas.ts` y el resolutor central de `backend/src/importer/corpus.ts`.

### VALIDATE

`VALIDATE`:

1. Comprueba la existencia y el JSON de las 19 colecciones.
2. Valida cada registro contra su esquema específico.
3. Comprueba el manifiesto y los nombres declarados de las colecciones.
4. Detecta identificadores externos duplicados.
5. Detecta duplicados incompatibles con restricciones UNIQUE conocidas del SQL.
6. Resuelve las referencias externas exactas.
7. Detecta referencias faltantes o ambiguas.
8. Detecta ciclos internos de temas padre.

Los diagnósticos incluyen colección, registro, campo, valor y descripción. Las referencias se clasifican como resueltas, inexistentes o ambiguas. Los errores son bloqueantes; las advertencias se reservan para resultados que no impiden validar.

### DRY-RUN

`DRY-RUN` ejecuta las mismas validaciones y resoluciones que `VALIDATE`, calcula el orden topológico determinista de las colecciones y genera operaciones previstas de tipo `insert`, con conteos por colección y tabla. No abre un pool, no conecta a MariaDB y no modifica archivos ni crea estado persistente.

El resultado incluye:

- conteos detectados por colección y tabla;
- registros válidos e inválidos;
- referencias resueltas e incorrectas;
- duplicados;
- operaciones previstas;
- orden de procesamiento;
- ciclos detectados;
- diagnósticos y errores.

### Orden de procesamiento

Las colecciones independientes se procesarían antes que sus dependientes:

- elecciones, partidos y candidatos;
- temas y fuentes;
- candidaturas y planes;
- propuestas y asociaciones;
- evidencias y antecedentes;
- conflictos y fuentes de conflictos.

El orden se obtiene mediante dependencias topológicas y desempate alfabético. Si existen ciclos internos se reportan. Los ciclos de temas padre se rechazan mediante recorrido de referencias; el modelo SQL permite la relación recursiva mediante una clave foránea, pero el corpus no debe contener ciclos.

## Auditoría de identificadores externos

El SQL definitivo no contiene columnas `external_id` ni tablas de correspondencia. Todas las entidades usan `id INT UNSIGNED AUTO_INCREMENT`, con claves naturales o únicas adicionales en varias tablas.

Por tanto, el JSON puede validar y resolver su contrato externo, pero no existe hoy una relación persistente suficiente para reejecutar una carga sin ambigüedad. Sería necesario disponer de una clave natural estable disponible para cada entidad, o definir una correspondencia persistente aprobada, antes de implementar idempotencia. No se propone modificar el SQL ni añadir tablas o columnas en esta fase.

Las tablas con identificadores naturales útiles son, por ejemplo, elecciones por nombre/fecha, partidos por nombre/siglas, propuestas por plan/código y asociaciones por sus pares únicos. Sin embargo, el corpus no debe implementar búsquedas aproximadas ni asumir que nombres iguales representan el mismo registro.

## Bloqueo de APPLY

`APPLY` está bloqueado en la lógica interna del importador antes de leer el corpus y antes de cargar configuración o conexión de MariaDB. El mensaje es:

`APPLY está bloqueado. La carga persistente del corpus requiere autorización expresa.`

## Fase 9.2: identidad e idempotencia

### Matriz técnica

| Colección | Tabla | Identidad natural disponible | Recuperación persistente | Clasificación |
|---|---|---|---|---|
| elections | elecciones | `(nombre, fecha_votacion)` mediante UNIQUE | Nombre y fecha permiten búsquedas con limitaciones | IDEMPOTENCIA CON LIMITACIONES |
| parties | partidos_politicos | `nombre` y `siglas` mediante UNIQUE | Recuperable por nombre o siglas; los cambios pueden colisionar | IDEMPOTENCIA CON LIMITACIONES |
| candidates | candidatos | Sin UNIQUE natural | Solo `id`; no permite reidentificar una persona con certeza | IDEMPOTENCIA NO GARANTIZABLE |
| candidacies | candidaturas | `(eleccion_id, candidato_id, cargo_postulado)` UNIQUE | Recuperable mediante las tres claves internas | IDEMPOTENCIA GARANTIZABLE |
| government_plans | planes_gobierno | `(eleccion_id, partido_id, version_documento)` UNIQUE | Recuperable mediante elecciones, partidos y versión | IDEMPOTENCIA GARANTIZABLE |
| topics | temas | `slug` UNIQUE; el tema padre es opcional | Recuperable por slug; la jerarquía puede cambiar | IDEMPOTENCIA CON LIMITACIONES |
| sources | fuentes | Sin UNIQUE natural; `hash_sha256` tiene índice no único | URL, título y archivo no son inequívocos | IDEMPOTENCIA NO GARANTIZABLE |
| proposals | propuestas | `(plan_id, codigo)` UNIQUE | Recuperable mediante plan interno y código | IDEMPOTENCIA GARANTIZABLE |
| proposal_actions | propuesta_acciones | `(propuesta_id, orden)` UNIQUE | Recuperable mediante propuesta interna y orden | IDEMPOTENCIA GARANTIZABLE |
| proposal_indicators | propuesta_indicadores | Sin UNIQUE natural adicional | Solo PK; indicadores similares pueden ser distintos | IDEMPOTENCIA NO GARANTIZABLE |
| proposal_topics | propuesta_tema | PRIMARY KEY `(propuesta_id, tema_id)` | Recuperable mediante las dos claves internas | IDEMPOTENCIA GARANTIZABLE |
| plan_sources | plan_fuente | `(plan_id, fuente_id)` UNIQUE | Recuperable mediante las dos claves internas | IDEMPOTENCIA GARANTIZABLE |
| proposal_evidence | propuesta_evidencia | Sin clave natural completa; solo unicidad de principal | No identifica evidencias complementarias | IDEMPOTENCIA NO GARANTIZABLE |
| candidate_evidence | candidato_evidencia | Principalidad por `(candidato_id, dato_respaldado)` | No identifica evidencias complementarias | IDEMPOTENCIA NO GARANTIZABLE |
| party_evidence | partido_evidencia | Principalidad por `(partido_id, dato_respaldado)` | No identifica evidencias complementarias | IDEMPOTENCIA NO GARANTIZABLE |
| antecedents | antecedentes | Sin UNIQUE natural | Solo PK o un mapeo externo aprobado | IDEMPOTENCIA NO GARANTIZABLE |
| antecedent_evidence | antecedente_evidencia | Principalidad por antecedente; sin clave completa | No identifica evidencias complementarias | IDEMPOTENCIA NO GARANTIZABLE |
| documentary_conflicts | conflictos_documentales | CHECK de una entidad afectada; sin UNIQUE natural | Sin identidad documental persistida única | IDEMPOTENCIA NO GARANTIZABLE |
| conflict_sources | conflicto_fuente | `(conflicto_id, fuente_id, pagina_pdf)` UNIQUE | Recuperable si la página y referencias permanecen iguales | IDEMPOTENCIA CON LIMITACIONES |

### Estrategia adoptada

No está habilitada una estrategia persistente. Las claves naturales solo sirven como criterio de detección futuro. No se utilizan nombres aproximados ni coincidencias parciales.

Un archivo externo `externalId` → `id` no se implementa: no sería automáticamente consistente con una transacción SQL. Un COMMIT puede ocurrir antes o después de actualizar el archivo y no existe atomicidad compartida sin una decisión aprobada.

### Política INSERT/UPDATE/SKIP/ERROR

- **INSERT**: solo sin identidad persistente previa, con claves naturales inequívocas y referencias válidas.
- **UPDATE**: solo mediante una identidad interna recuperada inequívocamente.
- **SKIP**: solo registros verificados sin cambios.
- **ERROR**: referencias ausentes, duplicados naturales, identidades ambiguas o datos incompatibles.

No se sobrescriben automáticamente fuentes, evidencias, extractos ni páginas. Los cambios históricos deben conservar trazabilidad y revisión humana.

### Motor transaccional simulado

Se añadió `backend/src/importer/importTransaction.ts`. El motor está desacoplado mediante proveedor de transacción y repositorio, admite únicamente `executionMode: 'simulated'` y no contiene consultas ni conexión a MariaDB.

Prueba begin, operación, commit, rollback y release. No realiza persistencia ni mantiene identidades externas entre ejecuciones.

### Recuperación ante fallos

- Antes de iniciar: no existen cambios persistentes.
- Fallo de FK o repositorio: rollback y liberación.
- Interrupción antes del commit: el motor debe confiar en el rollback de MariaDB.
- Interrupción durante el commit: puede existir incertidumbre hasta reconsultar; sin mapa externo no puede reidentificarse el corpus.
- Reinicio: no existe persistencia de `externalId`.
- Archivo externo: no implementado; puede quedar inconsistente respecto al COMMIT.
- Importaciones simultáneas: no existe bloqueo distribuido aprobado.
- Corpus cambiado: se rechazan cambios ambiguos y referencias nuevas no resueltas.

### Decisiones pendientes

No se desbloquea APPLY hasta aprobar una estrategia entre:

1. modificar el SQL para persistir identidades externas;
2. introducir un mecanismo externo con recuperación y concurrencia verificadas;
3. limitar permanentemente la importación a claves naturales inequívocas y declarar explícitamente las colecciones no garantizables.
