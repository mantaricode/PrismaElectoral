# Prisma Electoral

Aplicación web pública para explorar perfiles, propuestas de gobierno y fuentes documentales electorales. La plataforma presenta información de forma neutral: no recomienda el voto, no declara ganadores ni calcula afinidades. No requiere cuentas y no conserva un historial personal de consultas.

## Tecnologías y arquitectura

- **Frontend:** React, TypeScript, Vite y React Router. Los componentes siguen una organización Atomic Design en `frontend/src/components/{atoms,molecules,organisms}` y las páginas separan el estado de cada vista.
- **Backend:** Node.js, TypeScript y Express con API REST organizada en controladores, servicios, repositorios, validadores y módulo documental de IA.
- **Base de datos:** MariaDB 10.4 con `mysql2`; el esquema nuevo se define en `database/schema.sql`.
- **IA:** proveedor compatible con la API de chat completions configurado exclusivamente en el servidor. La comparación principal agrupa directamente las propuestas de MySQL por los temas seleccionados y candidato; las preguntas de seguimiento usan IA con ese mismo alcance temático. Las citas se comprueban contra los identificadores recuperados.
- **Datos:** el catálogo inicial se mantiene vacío intencionalmente. No se incluyen candidatos ficticios ni información política sin verificar.

```text
frontend/src/
  components/atoms|molecules|organisms/
  pages/                 Inicio, catálogo, perfil y comparador
  services/api.ts        Comunicación HTTP con el backend
backend/src/
  controllers/           Validación y coordinación HTTP
  repositories/          Acceso parametrizado a MariaDB/MySQL
  validation/            Esquemas Zod del modelo relacional
  services/              Recuperación documental y lógica de IA
  ai/                    Política de respuesta y proveedor
  routes/                 Rutas REST
database/                 Esquema nuevo e importación técnica del corpus
backend/scripts/           Importador y extractores del corpus
docs/                      Casos de prueba y rendimiento
```

## Principios del producto

- La decisión de voto pertenece siempre al usuario. La aplicación informa y analiza documentos; no recomienda candidatos ni partidos.
- La información personal —hoja de vida, trayectoria, declaraciones, casos y videos— corresponde únicamente a la fórmula presidencial: presidente y dos vicepresidentes. Cada persona se registra una sola vez y puede aparecer también como tarjeta simple en la organización de su partido.
- Las listas parlamentarias y las propuestas de gobierno pertenecen al perfil del partido. Senadores, diputados y representantes al Parlamento Andino se muestran solo en tarjetas simples con foto, nombre, cargo, número de lista y enlace externo a su hoja de vida; no tienen perfil propio en la aplicación.
- El contenido editorial se redacta en tercera persona y sin adjetivos valorativos. No se asignan puntajes ni se elaboran rankings de partidos.
- Las afirmaciones de IA deben ser verificables: las relativas a planes citan el documento y la página; las relativas a casos citan el medio y la fecha. Si no existe una fuente comprobable para un dato, se conserva como `NULL` y no se sustituye por una afirmación predeterminada.
- Las claves y los tokens se mantienen exclusivamente en el servidor y fuera del control de versiones; nunca se incluyen en el frontend.

## Requisitos

- Node.js 22.13 o posterior (o Node.js 24 o posterior) y npm.
- MariaDB 10.4 y `mysql2`.
- phpMyAdmin es opcional, pero recomendado para importar y administrar el esquema.
- La configuración de cualquier proveedor de IA debe permanecer en el servidor. No se deben incluir claves o tokens en el frontend ni en el repositorio.

## Instalación local

1. Instala dependencias:

   ```powershell
   cd backend
   npm install
   cd ..\frontend
   npm install
   ```

2. En XAMPP, inicia MariaDB. Para crear la base nueva, primero respalda cualquier base existente: `database/schema.sql` contiene `DROP DATABASE IF EXISTS prisma_electoral_bd` y reemplaza la base completa. Guarda los respaldos fuera de `htdocs`, en `C:\respaldos\prisma`. `backend/scripts/validate-schema.mjs` rechaza respaldos ubicados dentro del repositorio o de `C:\xampp\htdocs`; para aplicar el esquema exige un archivo de respaldo existente y no vacío. Ejecuta `node backend/scripts/validate-schema.mjs --check-current` para validar la base vigente sin recrearla. Después de crearla, ejecuta `database/corpus_import_map.sql` para preparar la tabla técnica del importador.

3. Copia `.env.example` a `backend/.env` y configura las credenciales locales de MySQL. Para Gemini, añade tu clave de Google AI Studio en `AI_API_KEY`; `AI_BASE_URL` y `AI_MODEL` usan por defecto el endpoint compatible de Gemini y `gemini-3.6-flash`. No pongas claves en archivos del frontend.
4. Para el frontend, copia `frontend/.env.example` a `frontend/.env` si necesitas cambiar el origen de la API. `VITE_API_BASE_URL` debe contener solo el origen (por ejemplo, `http://localhost:3001`); el cliente agrega `/api`. Esta variable es pública y nunca debe contener tokens ni credenciales.

5. En dos terminales, ejecuta los servicios:

   ```powershell
   cd backend
   npm run dev
   ```

   ```powershell
   cd frontend
   npm run dev
   ```

   Vite estará disponible normalmente en `http://localhost:5173`, y la API en `http://localhost:3001/api`. La API permite por CORS el origen indicado en `FRONTEND_URL`.

Si MySQL no está configurado o disponible, el servidor puede iniciar para diagnóstico, pero las operaciones del catálogo devuelven un error controlado y `/api/health` informa estado degradado. Las funciones que requieren IA también informan de forma explícita cuando falta configuración.

## API

La aplicación expone la API de lectura y análisis documental; no hay una cuenta ni panel de administración. Los datos se cargan exclusivamente mediante el importador del corpus.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/health` | Estado del proceso, MySQL y configuración de IA |
| GET | `/api/candidates?search=` | Catálogo activo y búsqueda |
| GET | `/api/candidates/:id` | Perfil, partido, fuentes, planes, propuestas y antecedentes |
| GET | `/api/candidates/:id/antecedents` | Antecedentes documentados |
| GET | `/api/candidates/:id/plans` | Planes registrados |
| GET | `/api/candidates/:id/proposals?topicId=` | Propuestas, temas y fuentes |
| GET | `/api/candidates/:id/conflicts` | Conflictos documentales de la candidatura y sus entidades relacionadas |
| GET | `/api/parties?search=&estado_registro=&activo=&page=&limit=` | Catálogo paginado de partidos políticos |
| GET | `/api/parties/:id` | Organización política |
| GET | `/api/topics` | Temas activos |
| GET | `/api/sources?search=&naturaleza=&tipo_documento=&entidad_emisora=&estado_verificacion=&page=&limit=` | Catálogo paginado de fuentes documentales |
| GET | `/api/sources/:id` | Referencia original |
| POST | `/api/comparisons` | Comparación documental por tema, requiere `candidateIds` con dos IDs distintos y `topicIds` con al menos un ID |
| POST | `/api/ai/questions` | Pregunta libre sobre información documentada de candidaturas activas; requiere `question` |
| POST | `/api/ai/candidates/:id/questions` | Pregunta documental sobre un perfil |
| POST | `/api/ai/comparisons/questions` | Pregunta de seguimiento con los dos candidatos/temas de la comparación |

Los IDs de `/api/candidates` y rutas relacionadas identifican una **candidatura** de la tabla `candidaturas`, no una persona; la respuesta distingue elección, cargo y partido. Las operaciones de IA limitan la frecuencia a 20 solicitudes por minuto por cliente y las preguntas a 1000 caracteres. Errores HTTP usan `{ "error": { "code": "...", "message": "..." } }`. Las respuestas de IA incluyen referencias verificadas y la separación de tiempo interno/proveedor (`timing.systemMs`, `timing.providerMs`); no se almacenan consultas.

## Corpus

El contrato vacío del corpus se encuentra en [`corpus/README.md`](./corpus/README.md), con un JSON por tabla, referencias mediante identificadores externos y documentos en rutas relativas. El importador admite `validate`, `dry-run` y `apply`; la carga se ejecuta en una transacción y no se inicia automáticamente.

## Pruebas y calidad

```powershell
cd backend
npm test
npm run build
```

```powershell
cd frontend
npm run build
npm run lint
```

Los casos y su trazabilidad se registran en [docs/TEST-PLAN.md](./docs/TEST-PLAN.md). El escenario reproducible de carga se describe en [docs/performance.js](./docs/performance.js); requiere k6 y una base de datos/corpus de prueba con dos candidatos y al menos un tema. No se afirma que el rendimiento objetivo se haya alcanzado sin ejecutar dicho escenario y documentar sus resultados.

## Neutralidad, privacidad y límites conocidos

- La falta de una propuesta en la base no se presenta como prueba de que no exista.
- Antecedentes conservan por separado tipo y estado jurídico; una investigación no se convierte en condena.
- La IA recibe el contenido documental como dato no confiable, no recomienda el voto, no puntúa ni jerarquiza partidos o propuestas, y debe citar documento/página o medio/fecha según la afirmación.
- La comparación principal agrupa directamente propuestas y fuentes por las categorías seleccionadas en MySQL; no depende de la generación de texto. Las preguntas de seguimiento sí requieren fuentes vinculadas y credenciales configuradas y reciben únicamente el contexto de los temas seleccionados.
- Las preguntas, identidades y sesiones no se persisten.
- El corpus inicia vacío intencionalmente. Las propuestas generadas permanecen sin verificar y el importador bloquea los datos de personas hasta que se aprueben manualmente.
- La cobertura integral de integración MySQL, proveedor real, usabilidad entre navegadores y carga requiere los servicios de validación descritos en el plan.
