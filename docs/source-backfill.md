# HC-SOURCE-BACKFILL-01 · Fuentes para relaciones publicadas

La herramienta produce un expediente local de revisión. Lee las cuatro tablas especializadas, las fichas de sus extremos, las dos representaciones de fuente específica y las referencias indirectas a fuentes. Usa la captura de ingestión asistida y el normalizador de URL del panel. Requiere Node 22 o superior. La conexión directa requiere también psql y las variables PG* de una cuenta de lectura con visibilidad sobre las tablas de inventory.sql.

## Ejecución

Desde la raíz del repositorio:

```sh
node scripts/source-backfill/run.mjs --size 50 --out /tmp/hc/lote-01
node scripts/source-backfill/run.mjs --size 100 --exclude /tmp/hc/lote-01/batch.json --out /tmp/hc/lote-02
node scripts/source-backfill/run.mjs --inventory inventario.ndjson --ids seleccion.json --out /tmp/hc/piloto
node scripts/source-backfill/run.mjs --out /tmp/hc/lote-01 --reviews revisiones.json
node scripts/source-backfill/run.mjs --out /tmp/hc/lote-01 --reviews revisiones.json --refresh
node --test tests/source-backfill.test.mjs tests/assisted-ingestion-contract.test.js
```

La ruta directa envuelve el único SELECT en una transacción de lectura con snapshot repetible. La alternativa NDJSON acepta la proyección exacta de inventory.sql, una fila {section,id,item} por línea. Para obtenerla con psql, usar SELECT row_to_json(i) FROM (…consulta…) i. Un inventario externo representa el instante de su extracción. Para comprobar cambios en una reanudación, volver a exportarlo o usar la conexión directa.

La selección reserva 20/15/10/5 plazas por cada 50 y redistribuye los huecos. Prioriza Sevilla, penitencia, documentación institucional y próximas igualás a 120 días. Acepta tamaños de 50, 100 o 200 según disponibilidad. --ids recibe una lista de UUID y permite una selección editorial concreta. --exclude acepta un manifiesto con ids, también la unión de varios lotes. Se excluye El Calvario de Sevilla antes de recuperar documentos. Los vínculos temáticos de una ficha no acreditan un año de salida o una igualá.

## Documentos y revisión

batch.json congela los identificadores. documents/ contiene checkpoints locales por URL canónica con el texto de trabajo, el hash SHA-256 de los bytes, las fechas, el destino y el resultado. report.json incluye las cinco clasificaciones, los extremos, las fuentes consultadas, el pasaje, la motivación y la propuesta si procede. audit.json detalla familias, URL duplicadas, usos indirectos y posibles fuentes institucionales reutilizables. Los resultados se sustituyen mediante rename atómico. Utilizar un directorio diferente para cada lote y un único proceso por directorio. Un fallo de captura queda registrado. --refresh reintenta las capturas y vuelve a comprobar las huellas. El texto íntegro del checkpoint queda en el equipo de trabajo.

El transporte común admite HTML y texto público con límites de redirección y tamaño. --captures DIRECTORIO permite usar originales descargados por el editor o por su proxy de confianza. Cada recibo JSON precisa requestedUrl, url (destino), fetchedAt, status HTTP, contentType y file (nombre local de los bytes originales), o error si falló la recuperación. El análisis calcula el hash de los bytes. La veracidad del recibo de una captura importada depende de su procedencia. Una página de bloqueo, un PDF no admitido o un error de transporte requieren otro intento o un formato accesible.

El clasificador da prioridad al vínculo específico existente, ya sea FK o scope. Una arista paralela impide la propuesta automática. Una declaración literal de titularidad o autoría, con nombres completos, un encabezado explícito de titularidad vigente o autoría documentada, un título concordante, una única versión documental de fuente oficial y sin periodo ni calificadores, puede producir CONFIRMED. Los demás originales legibles quedan para lectura editorial. Comprobar el documento en contexto, sus fechas, negaciones, atribuciones, restauraciones e identidades. Para valorar o rechazar evidencia, suministrar un objeto revisiones.json indexado por UUID:

```json
{
  "UUID_DE_RELACION": {
    "sourceId": "UUID_DE_FUENTE_COMPARTIDA",
    "hash": "SHA256_DE_LOS_BYTES",
    "relationHash": "HUELLA_DE_LA_RELACION_EN_REPORT",
    "quote": "Pasaje localizable en el original",
    "reason": "Qué acredita, incluida la vigencia y los calificadores pertinentes.",
    "status": "CONFIRMED",
    "reviewedAt": "2026-12-07T13:00:00Z"
  }
}
```

La herramienta valida versión y pasaje con espacios normalizados. REVIEW_REQUIRED conserva dudas y permite adjuntar un pasaje. INSUFFICIENT_EVIDENCE exige lectura negativa acreditada y queda pendiente si hay originales distintos, truncados o inaccesibles sin evaluar. SOURCE_UNAVAILABLE expresa el resultado de esta captura. ALREADY_LINKED cubre un vínculo específico encontrado al reanudar. Las propuestas se forman con una única clave de destino, como en la ingestión existente. El JSON carece de comando Apply.

## Certificación posterior

La preparación termina en la revisión. Para un futuro Apply autorizado, el importador gobernado deberá aceptar propuestas sobre relaciones existentes, cotejar la huella y la vigencia documental, revalidar ambos extremos, bloquear equivalencias y registrar en su auditoría el ID del lote, el revisor, el enlace creado y la evidencia. El lector del Panel reconoce desde HC-SOURCE-BACKFILL-03 ambos formatos de vínculo.

HC-AUTO-CORE-01A (#1496) ya resuelve ámbito, severidades e informes. Su proyección de source_links incluye entity_id, outing_id, music_accompaniment_period_id y scope. HC-SOURCE-BACKFILL-03 amplía esa proyección con source_id y las cuatro FK. Cotejar tras el futuro Apply el destino, su unicidad, evidencia y visibilidad pública. No hay un segundo certificador ni un flujo nuevo de escritura. Las aristas genéricas con los mismos extremos pueden describir otro hecho o periodo y se remiten a revisión.

El inventario de usos indirectos enumera las ocho FK existentes en el piloto. Si cambia el esquema, verificar pg_constraint antes de interpretar el listado de huérfanas. Las fuentes sin URL pueden ser perfectamente válidas en papel. La equivalencia de URL sigue la normalización de ingestión, conservando el original para la consulta editorial.

## Integración HC-SOURCE-BACKFILL-03 (solo lectura)

El informe incluye `certification` con una decisión por relación: `READY_FOR_REVIEW` o `HOLD`. Esta comprobación del certificador editorial verifica el destino, el estado publicado de ambos extremos, la huella relacional, la Fuente compartida, la coincidencia de URL y original/hash/pasaje, y el contrato de destino único. Rechaza duplicados en el lote, aristas paralelas y URL canónicas repetidas en el catálogo leído. No constituye aprobación editorial ni permiso de escritura. Un inventario antiguo sin `parallel_count` queda retenido; volver a exportar con inventory.sql. Una exportación parcial no garantiza la cobertura del catálogo: para un futuro Apply deberá revalidarse con la instantánea completa y una captura fresca.

El contrato canónico del backfill mantiene una sola FK de relación y `scope: 'relation'`; nunca añade `entity_id` al mismo vínculo (restricción de destino único). El Panel lee además el formato histórico `entity_id + scope relation:tipo:UUID`. Conserva los enlaces existentes; no hay migración. La comprobación incremental `editorial.relation-source-integrity` lee las cuatro FK y las fuentes, reconoce los dos formatos, detecta enlaces equivalentes y examina cambios de enlaces o relaciones. En lectura pública no confunde ausencia de visibilidad con destino huérfano.

La fase 03 no incorpora Apply. La fase 04 describe a continuación el mecanismo de ejecución supervisada; no se autoriza por el mero estado READY_FOR_REVIEW.


## HC-SOURCE-BACKFILL-04 · Aplicación transaccional supervisada

No hay ejecución automática, cron, nuevo servicio, migración ni cambio de RLS. El mecanismo utiliza únicamente una cuenta PostgreSQL operativa preexistente con permiso de lectura completa y escritura autorizada, y registra la operación en las tablas HC-016 (`bulk_imports`, `bulk_import_items`) y `audit_log`. El importador ordinario del Panel no se usa para aplicar este lote por fragmentos: aquí la unidad es una sola transacción. No se crean ni se editan relaciones o Fuentes, únicamente sus vínculos específicos.

### 1. Expediente (local, sin conexión)

`node scripts/source-backfill/apply.mjs --report /tmp/hc/lote-01/report.json --report /tmp/hc/lote-02/report.json --out /tmp/hc/expediente.json`

El archivo incluye las propuestas certificadas y una plantilla de aprobación **vacía**, con UUID nuevo de lote. El estado READY_FOR_REVIEW no equivale a aprobación editorial. Las relaciones HOLD nunca se pueden seleccionar; las tres autorías ambiguas siguen fuera. Revisar las evidencias en sus originales y elegir cada UUID de relación explícitamente.

### 2. Documento de aprobación y preflight

Copiar la plantilla a un archivo separado y completar `reviewerId` (UUID de un editor/admin activo existente en panel_users), `approvedAt` (fecha ISO de la aprobación) y `target` (host, puerto, base de datos y usuario PG). En `approved` incluir exclusivamente los objetos de las filas aprobadas con cinco campos exactos: `id`, `sourceId`, `relationHash`, `documentHash`, `reportSha256`. Los hashes ligan la selección al informe y original revisados; no son credenciales ni firmas digitales. La aprobación debe proceder del editor, no del generador.

Con `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` y una credencial legítima configurados fuera de archivos y parámetros, y psql instalado, ejecutar el mismo comando anterior con `--approval aprobacion.json` y una ruta de salida nueva. Usa TLS (preferir PGSSLMODE=verify-full), verifica el destino exacto y rechaza cuentas con RLS filtrando la instantánea. No modifica permisos ni asume identidad del editor. Comprueba el revisor activo, que el lote no exista, lee inventario completo en transacción de solo lectura y recupera los originales por URL una vez, sin caché ni capturas importadas. Si una huella cambia, falta una fuente o el pasaje, aparece una arista paralela/enlace FK o scope, o existe URL equivalente, se bloquea el lote entero. Las recuperaciones tienen que ser frescas; las páginas con contenidos dinámicos pueden cambiar de hash y requerir otra revisión. El acta dry-run no autoriza Apply.

### 3. Apply (requiere autorización separada)

Solo una vez aprobadas las filas y verificado el dry-run actual, el operador autorizado podrá añadir `--execute --authorize SHA256_DEL_ARCHIVO_DE_APROBACION` al comando anterior y usar una ruta de acta nueva. Repite todo el preflight y la obtención documental: no acepta un plan de escritura fabricado ni archivos externos de inventario/captura. La comprobación de editor y la lectura de las relaciones y del catálogo de Fuentes completos se repiten dentro de la transacción, bajo bloqueos de escritura breves y con timeouts. La comparación completa del catálogo es deliberadamente conservadora: hasta una modificación ajena del mismo obliga a repetir el dry-run. La instantánea tiene límite temporal de diez minutos; al declarar cualquier divergencia o fallo de auditoría se revierte todo.

Se insertan vínculos FK de destino único, el historial HC-016 y una auditoría por vínculo —ID del lote, huellas, selección y revisor, enlace creado, evidencia— en una sola transacción, no por fragmentos. El acta distingue el revisor aprobado del operador PostgreSQL: no suplanta al usuario del Panel en actor_user_id. Un UUID de lote registrado no se puede repetir. Si la conexión se corta y el resultado es incierto, consultar bulk_imports por UUID y sus items; nunca reintentar a ciegas. El acta de salida incluye los IDs de los vínculos registrados.

### 4. Certificación posterior (solo lectura)

Con el acta de ejecución completada, ejecutar el verificador con `--receipt acta.json --mode public --expected-url URL_SUPABASE --out verificacion-publica.json` y nuevamente con `--mode full --out verificacion-completa.json`:

`node scripts/source-backfill/verify.mjs --receipt acta.json --mode public --expected-url URL_SUPABASE --out verificacion-publica.json`

Reutiliza las proyecciones y paginación del certificador, con NEXT_PUBLIC_SUPABASE_URL y la clave de lectura apropiada ya configuradas (publishable para public, secret para full). No se modifica nada: exige que cada vínculo FK del acta sea visible, concordante con Fuente y relación, único frente a los scopes históricos y con extremos publicados. Si falta alguna comprobación o credencial, no dar por certificada la publicación. La lectura posterior no reemplaza al registro transaccional ni valida de nuevo el texto externo.

### Pruebas

`node --test tests/source-backfill-transaction.test.mjs` ejecuta los casos puros y la barrera CLI. El caso SQL opcional emplea PGlite (PostgreSQL en memoria) y la fixture mínima de pruebas, **no una conexión al proyecto**. Instalar el paquete de pruebas fuera del repositorio y establecer HC_TEST_PGLITE con la ruta absoluta de su módulo dist/index.js. Verifica rollback por cambio de catálogo, vínculo scope sobrevenido, fallo de auditoría a mitad del lote, y éxito/repetición del UUID. El caso es voluntario para no incorporar una dependencia de producción.
