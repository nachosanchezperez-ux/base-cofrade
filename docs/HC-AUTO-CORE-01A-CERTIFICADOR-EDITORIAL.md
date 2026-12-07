# HC-AUTO-CORE-01A · Certificador editorial incremental

**Estado:** primera versión ejecutable (07/12/2026). Solo lectura: no escribe en Supabase, no aplica migraciones ni cambios de contenido.

## Qué hace

Revisa lo que se ha incorporado o modificado recientemente y devuelve una **lista priorizada (P0/P1/P2)** de incidencias editoriales. Cada incidencia incluye la entidad afectada, la evidencia, una propuesta de solución, el motivo de su prioridad y el enlace al editor del Panel donde se corrige.

```bash
# Últimas 24 horas (por defecto), últimos 7 días o desde una fecha (medianoche de Madrid)
node scripts/editorial-certifier.mjs --since=24h
node scripts/editorial-certifier.mjs --since=7d
node scripts/editorial-certifier.mjs --since=2026-11-30

# Una entidad concreta (id o slug) y todo lo que cuelga de ella
node scripts/editorial-certifier.mjs --entity=amparo-sevilla

# Opciones: --horizon=14 (días de citas próximas) · --out=dir · --fail-on=never|P0|P1
#           --mode=public|full · --today=AAAA-MM-DD · --snapshot=archivo.json
```

Genera `editorial-certifier.md` (legible) y `editorial-certifier.json` (completo).

## Reutilización (no se ha creado infraestructura paralela)

| Pieza existente | Uso en el certificador |
|---|---|
| `lib/integrity` (Tarea 07): 36 comprobaciones, lectura paginada, contexto | Se ejecutan sin cambios y sus incidencias se **filtran al alcance**. `core.cover-coverage` (agregado) se queda en el informe semanal. |
| Datos → Salud (`lib/panel/data-health.js`) | Mismos criterios de Fuente directa, escudo, relaciones mínimas y autoría, aplicados solo a lo nuevo. |
| `publicEntityHref`, `crewEventDetailHref` | Enlaces públicos. |
| `canonicalSemanaSantaDay` (Música 2027) | Distinguir contratos de Semana Santa de los de Glorias. |
| Editores del Panel | Cada incidencia enlaza al editor existente. **No hay Panel nuevo.** |
| Patrón de `integrity-audit.yml` | Mismo esquema de secretos, resumen y artefacto. |

Único cambio en una comprobación existente: `agenda.outing-out-of-scope` ya no marca las salidas **extraordinarias** de otras provincias andaluzas, porque desde el 03/12/2026 `/extraordinarias` es el calendario de toda Andalucía. Las salidas ordinarias fuera de Sevilla siguen avisando.

## Alcance incremental

Cada registro entra con un motivo, y cada comprobación elige cuáles le interesan:

- **cambio reciente** (`direct`): entidades, actos, salidas, acompañamientos, cultos y relaciones con `created_at`/`updated_at` dentro de la ventana; también la composición de igualás (pasos y capataces) y la música de las salidas.
- **contexto** (`context`): la entidad que gana visibilidad por un cambio ajeno (la Hermandad de una igualá nueva, los extremos de una relación nueva).
- **cita próxima** (`horizon`, solo en modo ventana): actos publicados de hoy a hoy + 14 días, aunque no hayan cambiado, porque su urgencia la marca el calendario.

## Detecciones

| Familia | Comprobación | Fuente |
|---|---|---|
| Entidades sin fuentes | `editorial.missing-source` (fichas, salidas, acompañamientos) | nueva (criterio de Salud) |
| Relaciones incompletas | `editorial.relations-incomplete` + 6 de integridad | nueva + reutilizada |
| Posibles duplicados | `editorial.name-collision`, `editorial.crew-call-duplicate` + 6 de integridad | nueva + reutilizada |
| Pasos sin fotografía reutilizable | `editorial.step-without-reusable-photo` (portada propia o heredada de su imagen titular, con derechos suficientes; desde HC-MEDIA-AUTO-01) + `media.photo-reuse`, `media.quality`, `media.duplicate-upload` | nueva |
| Hermandades sin escudo | `editorial.brotherhood-without-crest` | nueva (criterio de Salud) |
| Igualás sin paso o capataz | `editorial.crew-call-incomplete` | nueva |
| Acompañamientos caducados | `editorial.music-contract-expiring` + 5 de integridad (vigente con fin pasado, futuro ya vigente, contradicción 2027…) | nueva + reutilizada |
| Contradicciones en acontecimientos | `editorial.event-contradiction` + `agenda.outing-dates-incoherent` | nueva + reutilizada |
| Problemas de publicación pública | `editorial.publication`, `editorial.crew-link-not-public` + 11 de integridad (URL conservada rota, enlaces a fichas no publicadas…) | nueva + reutilizada |
| Información práctica de la Agenda | `agenda.upcoming-incomplete`, solo para citas de los próximos 30 días | reutilizada |

Criterios contra falsos positivos, comprobados con los datos reales: dos igualás el mismo día con pasos distintos son legítimas; un ensayo que acaba pasada la medianoche no es una contradicción; las bandas o hermandades homónimas de municipios distintos no son duplicados; las marchas homónimas solo cuentan si comparten autor; en Glorias y rosarios «hasta 2026» suele significar «documentado en 2026», así que no se tratan como contratos que vencen.

## Prioridad

Tres ejes: **gravedad** (error confirmado = 1 · requiere revisión = 2 · dato incompleto = 3), **impacto público** (no publicado +1 · rompe una URL pública −1) y **proximidad** (cita en ≤7 días −1 · cita pasada +1). Resultado: ≤0 → **P0**, 1 → **P1**, ≥2 → **P2**.

Así, un error confirmado y visible es P1, y solo sube a P0 si la cita es inminente o rompe una URL pública. Una igualá sin capataz es P1 en la semana de la igualá y P2 antes.

## Fotos, escudos y cuadrillas (HC-MEDIA-AUTO-01)

El informe incluye además las propuestas de capataz, Pasos sin foto, fotos reutilizables, escudos y calidad para toda la temporada, que se aplican a un toque en Panel → Datos → Fotos y cuadrillas. Detalle en [`HC-MEDIA-AUTO-01-FOTOS-Y-CUADRILLAS.md`](HC-MEDIA-AUTO-01-FOTOS-Y-CUADRILLAS.md).

## Ejecución diaria

`.github/workflows/editorial-certifier.yml`: cada día a las 05:23 UTC, ventana de 24 h + 14 días de horizonte. Deja el informe en el resumen de la ejecución y como artefacto durante 30 días. También se puede lanzar a mano con otra ventana o con una entidad.

**Requisito pendiente (lo hace el propietario):** crear en *Settings → Secrets and variables → Actions* `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (valores públicos, los mismos que usa el navegador). `SUPABASE_SECRET_KEY` es opcional y activa la lectura de borradores. Hoy no existen: el control de integridad semanal (`integrity-audit.yml`) lleva todas sus ejecuciones terminando en «sin configurar» sin leer nada, y el certificador haría lo mismo, indicándolo en el resumen.

## Limitaciones

- **Lectura pública:** sin la clave secreta no se ven borradores ni relaciones en borrador. `editorial.crew-link-not-public` y `core.cover-hidden` figuran como **no verificadas** y no cuentan como aprobadas. Las altas en borrador no entran en el alcance.
- **Señal de cambio:** depende de `created_at`/`updated_at`. `march_authors`, `outing_entities`, `entity_media` y `source_links` no se usan para detectar cambios (o no tienen esas columnas): un vínculo añadido a una ficha antigua solo se detecta si la ficha también se actualiza. Desde HC-MEDIA-AUTO-01, una foto nueva o modificada (`media_assets`) sí pone en revisión las fichas que la usan.
- **Fotografía:** se comprueba que el recurso exista con derechos y ruta, no que la imagen corresponda al paso.
- **Duplicados de Personas:** solo por nombre normalizado idéntico; no detecta variantes («J. M.» frente a «José María»).
- El informe incremental no sustituye al semanal de integridad, que sigue revisando toda la base.

## Prueba real (07/12/2026)

Instantánea de producción leída a las 11:20 UTC (solo SELECT, lectura completa) y recalculada con `--since=2026-11-30`. Informe: [`CERTIFICADOR-EDITORIAL-INFORME-2026-12-07.md`](CERTIFICADOR-EDITORIAL-INFORME-2026-12-07.md).

- 1.225 registros nuevos o modificados, 314 entidades por contexto y 6 citas próximas.
- **P0: 2** (verificados en producción): dos URL conservadas de la Agenda dan «Rosario no encontrado» porque sus salidas son de tipo «Procesión» y «Traslado».
- **P1: 8**: cuatro igualás de los próximos seis días sin capataz; un Rosario de la Aurora de mañana (Arahal) sin Hermandad ni organizador; dos salidas de Semana Santa 2027 con banda no pública; un acompañamiento sin nombre de banda.
- **P2: 454**, sobre todo pasos sin fotografía con derechos (155), Hermandades sin escudo (119) e igualás sin capataz más allá de una semana (98).
