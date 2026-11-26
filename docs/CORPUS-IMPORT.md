# Importador del nuevo corpus

El contrato de datos, la matriz de correspondencia con las 19 tablas, los campos requeridos/opcionales y las reglas de integridad están documentados en [`../corpus/README.md`](../corpus/README.md).

La validación y la simulación se ejecutan sin importar módulos de conexión MariaDB:

```powershell
cd backend
npm run import:corpus -- --mode validate
npm run import:corpus -- --mode dry-run
```

`APPLY` está reconocido como modo, pero se rechaza antes de leer el corpus o conectarse a la base. No se implementa ni habilita escritura hasta aprobar la resolución de identificadores externos a claves internas, la persistencia del mapeo para reejecuciones y el flujo transaccional. No ejecutes importaciones durante esta fase.
