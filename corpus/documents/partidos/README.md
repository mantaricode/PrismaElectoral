# Documentos de partidos

Coloca aquí el PDF original con información e historia del partido. El extractor solo acepta archivos dentro de esta carpeta y genera borradores con evidencia por página para revisión humana.

Para evitar problemas de codificación con nombres que llevan tildes en PowerShell, ejecuta `npm run extract:party -- --party-id partido:peru-libre` (o el identificador del partido) y deja que el extractor resuelva el PDF por nombre normalizado. También acepta `--pdf` como alternativa; en PowerShell, un nombre con tilde pasado por línea de comandos puede llegar alterado.
