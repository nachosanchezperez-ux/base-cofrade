# HC-EDITORIAL-INBOX-02 · Certificación operativa y conciliación editorial

Consolida el circuito de la Bandeja editorial (HC-EDITORIAL-INBOX-01) tras la
primera publicación real: «HC-PATRIMONIO-CORTEJO-01 · 25 cruces de guía»
(`7f71af60`), con 44 propuestas (34 aprobadas, 10 aplazadas) y su lote de
publicación `565b800d` aplicado el 10/12/2026 (168/168 filas, 0 fallos).

Sin tablas, sin migraciones, sin dependencias y sin coste.

## Qué pasaba

| Incidencia | Causa | Cambio |
|---|---|---|
| El resumen del lote de origen seguía en 0 publicadas | El resumen solo se recalcula al abrir la Bandeja; se guardó al preparar (18:23) y el lote se aplicó después (18:29) | Al terminar de aplicar un lote de publicación, Importar recalcula y guarda el resumen de su lote de origen (`refreshEditorialSummary`) |
| Segunda aplicación del expediente original | La guardia de Importar solo miraba si había decisiones y solo en `ready`: deshaciendo todas, el lote podía aplicarse entero otra vez | `isUnderEditorialReview`: bloquea en `ready` y `processing` si hay decisiones **o** un lote de publicación preparado |
| Una aplazada aprobada después repetía su Fuente | El plan volvía a incluir las filas de apoyo ya aplicadas con otras propuestas | `buildPublicationPlan` omite las posiciones ya aplicadas (`alreadyApplied`) y la simulación lo indica |
| Una posición en dos lotes de publicación | Ganaba el último leído, aunque no estuviera aplicado | Manda siempre la fila aplicada |
| Altas que repiten un acompañamiento existente | Solo se detectaba la misma clave | Aviso `duplicate` (no bloquea): misma Hermandad, Banda y sitio del cortejo (paso o Cruz de Guía) con años solapados |

Los puestos musicales por salida no se comparan con los acompañamientos:
conviven por diseño (241 de 256 estaciones de penitencia publicadas tienen
ambos).

## Estados certificados

- Una propuesta aprobada pasa a **publicada** cuando su fila principal se aplicó
  en un lote de publicación (`editorial_origin_positions` → fila `applied`).
- Publicada no se puede decidir de nuevo (`decideProposalsAction` la omite).
- Con todo publicado, «Preparar» no tiene nada que preparar.
- El contador del Panel suma `summary.pending` de los lotes abiertos y excluye
  los lotes de publicación.

## Pruebas

`test/editorial-inbox-02-conciliacion.test.mjs` (11 casos, sin red). Nueve
fallan con el código anterior; dos certifican lo que ya funcionaba (paso a
publicadas y segunda preparación vacía).
