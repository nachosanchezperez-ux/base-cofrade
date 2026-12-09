# HC-EDITORIAL-INBOX-01 · Bandeja editorial

Panel → **Bandeja editorial** (`/panel/editorial`). Un único sitio para revisar,
desde el móvil, todo lo que llega en lotes del importador gobernado antes de que
toque la web: aprobar, editar, rechazar o aplazar, una a una o por lotes.

## Qué no es

- **No es otro sistema de importación.** Las propuestas son las filas de
  `bulk_import_items` de los lotes abiertos (`staging` o `ready`). Llegan igual
  que hasta ahora: HC-INGEST-01A (Ingesta estructurada), la ingestión asistida,
  los lotes preparados por ChatGPT/Work o a mano.
- **No hay tablas ni migraciones nuevas.**
  - Decisiones y correcciones → `bulk_imports.metadata.editorial`.
  - Historial → `audit_log` (`object_type = 'editorial_proposal'`).
  - Publicación → un lote más del importador gobernado, con
    `metadata.editorial_origin_import_id`.
- **No aplica nada.** Publicar prepara un lote solo con las aprobadas; se aplica
  de forma expresa en Panel → Datos → Importar, como cualquier otro lote.
- **Coste 0 €.** Sin IA, sin `fetch`, sin dependencias nuevas.

## Propuestas

Una propuesta es lo que un editor entiende y decide de una vez. Se agrupan las filas del lote:

| Agrupación | Ejemplo |
|---|---|
| `entities` + su ficha específica (`bands`, `agents`, `marches`, `heritage_assets`…) | Banda nueva |
| Filas hijas con su madre del lote (`outing_music_assignments` → `outing_music_positions`, `march_authors` → marcha…) | Puesto musical de una salida con su Banda |
| Hijas de una madre que ya existe, agrupadas por madre | Pistas y fuentes de un disco |
| `source_links` con el dato que documentan; si el dato ya existe, por dato | Fuentes nuevas de un acompañamiento existente |
| `sources`: filas de apoyo compartidas, viajan con quien las usa | — |

Cada tarjeta muestra:

- **Dato anterior y nuevo**: tabla «Campo · Antes · Ahora», leída en vivo de la base. Las relaciones se muestran por nombre.
- **Situación actual**: en los acompañamientos, quién acompaña hoy en esa Hermandad.
- **Fuente**: las del lote y las que ya existían, enlazadas por id. Si no hay ninguna, se avisa.
- **Fichas afectadas**: con enlace a la ficha pública o al editor.
- **Hermandad y municipio**.
- **Conflictos**:
  - **Bloquean la aprobación**:
    - error del preflight;
    - P0 del certificador;
    - dependencia rechazada;
    - un alta cuyo registro ya existe con otros datos.
  - **Solo avisan**: el mismo registro propuesto con otros datos en otro lote.
- **Certificador**: P1 y P2.
- **Dependencias**: por ejemplo, un acompañamiento que necesita la Banda nueva del mismo lote.
- **Historial de decisiones**.

## Estados

`pendiente → aprobada | aplazada | rechazada → publicada`. «Deshacer» devuelve a pendiente.

Una propuesta pasa a **publicada** en dos casos:

- su fila se aplicó en el lote de publicación;
- la base ya contiene exactamente esos datos, aplicados por otra vía.

En los dos casos ya no se puede decidir sobre ella.

**Idempotencia**:

- repetir la misma decisión no cambia nada ni añade historial;
- una corrección igual al original se elimina;
- preparar la publicación dos veces con lo mismo devuelve el mismo lote, gracias a la huella SHA-256 de sus registros y a una reserva previa en el lote de origen.

Las escrituras en `metadata` usan control de concurrencia por `updated_at`: se reintentan y nunca pisan una decisión ajena.

## Editar

Se corrigen los campos de contenido de la fila principal:

- **se pueden corregir**: textos, años y casillas;
- **no se pueden corregir**: claves, relaciones ni estado.

La corrección se guarda aparte, con su antes y después en el historial. El registro original del lote no cambia. Se valida con `validateBulkImportRecord` y se aplica al preparar la publicación.

## Publicar

1. **Simular publicación (dry-run)**. Solo lee, y lo puede usar cualquier perfil de edición:
   - construye el lote con las aprobadas;
   - les añade sus Fuentes y sus correcciones;
   - excluye, explicando por qué, las bloqueadas y las que dependen de algo sin aprobar;
   - pasa el **preflight real** del importador;
   - lista las secciones públicas que se actualizarán (matriz de propagación HC-PUBLISH-AUTO-01).
2. **Preparar publicación** (administrador). Crea el lote con `createBulkImportAction` → `appendBulkImportItemsAction` → `finalizeBulkImportAction`.
3. **Aplicar en Importar**. Es el paso expreso de siempre. `revalidatePublicationForRecords` refresca fichas, Agenda, Música 2027, Programa de mano y el resto de secciones afectadas.

Para que lo decidido mande, Importar ya no aplica entero un lote de origen con decisiones (`EDITORIAL_REVIEW`). El lote de publicación sí se aplica allí.

**Cerrar lote** cancela el lote de origen en el importador; no se borra nada. Solo se puede cuando no le quedan propuestas pendientes, aplazadas ni aprobadas sin publicar.

## Permisos

| Acción | Perfil |
|---|---|
| Ver la Bandeja | Cualquier miembro del Panel |
| Simular publicación | Editor o administrador (solo lectura) |
| Aprobar, editar, rechazar, aplazar, preparar publicación, cerrar lote | **Administrador** (`requirePanelAdmin`) |

Las políticas RLS de `bulk_imports`, `bulk_import_items` y `audit_log` no cambian.

## Filtros y contador

- **Filtros**:
  - estado;
  - Hermandad, municipio y tipo de contenido;
  - fuente (dominio) y lote;
  - fecha de detección (24 h, 7 o 30 días);
  - búsqueda libre.
  
  Las opciones muestran cuántas propuestas hay en cada una. Se pagina de 25 en 25.
- **Contador**:
  - aparece en la navegación (Inicio → Bandeja editorial) y en el Resumen del Panel;
  - lee solo `metadata->editorial->summary` de los lotes abiertos;
  - el resumen se guarda al abrir la Bandeja con perfil de edición;
  - para un lote que aún no se ha abierto, la cifra es aproximada (filas que no son Fuentes ni `entities`).
- **Certificación**: se calcula por lote y se guarda con la huella de sus registros y correcciones. Solo se recalcula si algo cambia.

## Pruebas

- `test/editorial-inbox-model.test.mjs`: agrupación, decisiones, ediciones, conflictos, filtros y plan de publicación.
- `test/editorial-inbox-pipeline.test.mjs`: circuito completo sin red, con un cliente de solo lectura:
  - Bandeja;
  - decisiones;
  - edición;
  - simulación con el preflight real;
  - huella estable;
  - publicadas por otra vía y por lote de publicación.
- `test/editorial-inbox-guarantees.test.mjs`:
  - permisos de administrador;
  - sin tablas ni migraciones;
  - sin IA ni `fetch`;
  - reutilización del importador, el certificador y la propagación;
  - guardia de Importar;
  - contador.
- `scripts/editorial-inbox/dry-run.mjs`: dry-run sobre una exportación SELECT de producción. La exportación no se sube al repositorio porque contiene borradores.

## Dry-run con los lotes musicales (09/12/2026)

Nueve lotes en `ready`: HC-MUSICAL-GROWTH-01 (contratos, discografía, estrenos) y el Archivo musical histórico (cinco tandas y fichas de bandas).

| | Resultado |
|---|---|
| Filas | 1.068 |
| Propuestas | 412 |
| Conflictos | 0 |
| Certificador | 0 incidencias, con sus Fuentes |
| Escrituras intentadas | 0 |

Circuito completo en «Contratos, renovaciones y destinos de 2027» (54 propuestas):

- **Decisiones**: 52 aprobadas, 1 rechazada y 1 aplazada.
- **Corrección**: válida y presente en el lote.
- **Lote simulado**: 115 filas; el preflight no da errores (98 altas y 17 cambios).
- **Excluidas**: la rechazada y la aplazada quedan fuera.
- **Idempotencia**: dos simulaciones dan la misma huella.
- **Secciones que se refrescarían**: fichas, Agenda, Música 2027 y Programa de mano.

## Reversión

Revertir el commit retira la página, el contador y la guardia de Importar. Lo que queda no tiene efecto en la web:

- las decisiones en `metadata.editorial`;
- las líneas de `audit_log`;
- los lotes de publicación sin aplicar.
