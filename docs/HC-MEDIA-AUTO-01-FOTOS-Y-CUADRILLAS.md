# HC-MEDIA-AUTO-01 · Automatización visual y relaciones de cuadrillas

**Estado:** primera versión (07/12/2026). Amplía el certificador editorial (HC-AUTO-CORE-01A, PR #1496) y añade una página operativa al Panel. Sin migraciones ni cambios de esquema.

## Qué resuelve

Preparar la Semana Santa 2027 exige saber, para cada igualá y ensayo, qué foto va a ver la gente, si el Paso está bien vinculado y quién es el capataz. Hasta ahora el certificador solo decía «falta capataz» o «Paso sin foto». Ahora además:

- calcula **qué foto muestra la web** en cada Paso y en cada convocatoria, con la misma cadena que el calendario (`lib/crew-event-photo.js`): foto propia → foto del Paso → foto de su imagen titular → escudo → nada;
- considera válida la **foto heredada** de la imagen titular (antes el Paso contaba como «sin foto»), y deja de decir que una igualá puede usar la foto de la Hermandad, porque el calendario nunca la usa;
- **propone el capataz** de cada convocatoria a partir de los periodos vigentes del Paso (`step_personnel_periods`);
- detecta **fotos ya subidas que la web no aprovecha** (foto de una igualá que es la del Paso; foto de galería sin portada; imagen titular sin relacionar con su Paso);
- prioriza **Pasos sin foto y Hermandades sin escudo** por su cita más próxima;
- detecta **escudos repetidos o con fondo opaco**, **fotos subidas varias veces** y problemas de **resolución, encuadre, fondo y crédito**;
- identifica **convocatorias sin Paso** o con un **Paso de otra Hermandad**.

## Dónde se usa

| Pieza | Qué hace |
|---|---|
| `lib/integrity/certifier/media-crews.js` | Núcleo puro (node --test). Recibe las filas ya leídas y devuelve el plan. No escribe. |
| Certificador editorial (diario, 06:23) | Las comprobaciones lo usan y el informe añade «Fotos, escudos y cuadrillas · propuestas». El JSON incluye `proposals`. |
| **Panel → Datos → Fotos y cuadrillas** (`/panel/datos/fotos-y-cuadrillas`) | Lista para móvil, por fecha. Botones «Asignar» (capataz) y «Usar como foto del Paso» / «Marcar como portada». Enlaces directos a la igualá (subida de foto desde el móvil), al Paso, a Multimedia y al escudo de la Hermandad. |

No se ha creado otro sistema: se reutilizan las tablas y la lectura paginada del certificador, la cadena de fotos de las igualás, `planCoverLink` de la subida desde el móvil, `writeAudit`, las revalidaciones de la Agenda y los editores existentes del Panel.

## Reglas

### Autorización de las fotos
Solo se proponen o reutilizan fotos con derechos `owned`, `authorized`, `licensed` o `public_domain`. Para licencia abierta o dominio público se exige además la procedencia completa, con la misma regla que la política de Supabase (`open_media_provenance_is_valid`). Una portada sin derechos no se sustituye automáticamente: se pide revisión.

### Capataz propuesto (sin inferencias ambiguas)
Solo se propone cuando la convocatoria no tiene capataz publicado y, para su Paso:

1. el Paso es un Paso vigente de la Hermandad de la convocatoria;
2. hay **un único** capataz vigente (`is_current`, publicado), con rol de capataz (Capataz, Capataz general, Capataz de paso, Capataces). «Auxiliar» o «Equipo de capataces y auxiliares» no cuentan;
3. su periodo cubre la fecha de la cita (`date_from`/`date_to`, `year_from`);
4. la persona tiene ficha publicada (la base de datos rechaza el vínculo si no).

Si hay dos o más capataces, si el periodo termina antes del año de la cita («hasta 2025» en una igualá de 2026) o si la persona no está publicada, **no se propone**: va a «Por decidir» con el motivo. Prueba con datos reales: el criterio coincide en 93 de 93 igualás que ya tenían capataz asignado a mano.

Sin Paso no se propone capataz. Se sugiere un Paso solo si es el **único** Paso vigente de la Hermandad o si el título de la convocatoria lo nombra sin dudas («palio», «misterio»…). Esa sugerencia nunca se aplica sola.

### Una sola subida
- Foto subida como propia de una igualá (no un cartel), con un solo Paso que no tiene portada: se propone vincular **el mismo archivo** como portada del Paso.
- Foto de galería del Paso sin portada: se propone marcarla como portada.
- Paso sin imágenes vinculadas cuya Hermandad tiene una titular con foto que el nombre del Paso identifica sin dudas: se sugiere crear la relación (en el editor del Paso, no a un toque).

### Calidad
- Resolución: lado mayor por debajo de 1.200 px (900 px en carteles). Por debajo de 800 px se marca para revisión.
- Encuadre: sin punto de encuadre, o foto vertical recortada en horizontal sin encuadre vertical.
- Fondo: foto de ficha mostrada entera (con bandas); escudo en JPG (fondo opaco).
- Crédito: sin autor ni Hermandad como fuente.
- Subidas repetidas: mismo título en la carpeta de la misma ficha (no hay huella del archivo en la base).

## Prioridad
Todo se ordena por la cita más próxima. En el certificador se aplica la regla existente (gravedad, impacto público y proximidad): una igualá sin capataz es P1 en su semana y P2 antes; un Paso sin foto entra en el informe por su igualá próxima aunque no haya cambiado.

## Seguridad de las acciones del Panel
Cada botón vuelve a leer la convocatoria o el Paso y recalcula la propuesta con el mismo módulo antes de guardar. Si algo ha cambiado (ya hay capataz, otra portada, derechos…), no guarda nada y lo explica. Solo inserta un vínculo `crew_event_agents` o una relación `entity_media`; nunca borra, nunca sube archivos y no toca el diseño público. Requiere perfil editor o administrador, queda en `audit_log` y revalida calendario, Agenda, portada, ficha de la Hermandad y del Paso.

## Alcance incremental
Una foto nueva o modificada (`media_assets.created_at/updated_at`) entra ahora en el alcance del certificador y pone en revisión las fichas que la usan, aunque `entity_media` no tenga fechas.

## Informe
[`HC-MEDIA-AUTO-01-INFORME-2026-12-07.md`](HC-MEDIA-AUTO-01-INFORME-2026-12-07.md): capataces propuestos, convocatorias sin Paso, Pasos pendientes, escudos ausentes, subidas repetidas y calidad, con datos de producción.
