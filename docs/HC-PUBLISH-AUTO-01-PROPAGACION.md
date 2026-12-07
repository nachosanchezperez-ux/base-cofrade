# HC-PUBLISH-AUTO-01 · Publicación conectada

**Objetivo.** Que cada incorporación editorial validada llegue, desde un único registro canónico, a todas las secciones públicas que le corresponden, sin otro motor de publicación, sin tablas nuevas y sin coste.

**Qué se ha hecho, en una frase.** Se ha escrito la matriz de propagación (qué tipo debe aparecer en qué sección y de dónde lo lee), se ha conectado la invalidación de caché de todos los editores a esa matriz, se han añadido las dos conexiones que faltaban (Paso ← próxima igualá, Imagen ← próximo culto) y el certificador editorial comprueba ahora la propagación.

## Piezas

| Pieza | Archivo | Qué hace |
|---|---|---|
| Matriz | `lib/publication/propagation-matrix.js` | Fuente única: 10 tipos × 12 secciones, registro canónico, condición de visibilidad, lectura que lo muestra, etiquetas y rutas a invalidar. Pura (sin Next ni Supabase). |
| Invalidación | `lib/panel/revalidate-publication.js` | `revalidatePublication(kinds)` invalida todas las etiquetas y rutas de las secciones del tipo. `revalidatePublicationForRecords(records)` deduce los tipos de un lote del importador. |
| Conexiones | `lib/publication/connections.js`, `components/StepCrewFacts.js`, `components/ImageNextCult.js` | Próxima igualá/ensayo en la ficha del Paso; próximo culto en la ficha de la Imagen. Leen las mismas cachés que la portada y la Agenda: ninguna consulta nueva cuando están calientes. |
| Certificador | `lib/integrity/certifier/propagation.js` | Familia nueva «Propagación a las secciones públicas»: `publish.invisible`, `publish.capataz-propagation`, `publish.concert-duplicate`, y auditoría de invalidación (`publish.cache-invalidation`). |
| Piloto | `scripts/publish-pilot/`, `.github/workflows/publish-pilot.yml` | 10 incorporaciones reales: comprueba en la web pública que aparecen donde dice la matriz y mide cada página. |

## Editores conectados

Cada editor llama a `revalidatePublication` con su tipo, además de lo que ya hacía (no se ha quitado ninguna invalidación existente):

- Igualás (editor, edición rápida, fotos) → `iguala`
- Hermandad: salidas → `procesion`; cultos → `culto`; patrimonio → `estreno_patrimonial`; aportaciones e intervenciones → `restauracion`
- Cultos (fechas) → `culto` · Salidas (helper común) → `procesion` / `extraordinaria` según el carácter
- Paso: fases → `estreno_patrimonial`; personal → `cambio_capataz`; música → `cambio_musical`
- Banda: acompañamientos → `cambio_musical`; estrenos → `estreno_marcha`; patrimonio → `estreno_patrimonial` / `restauracion`
- Marchas → `estreno_marcha` · Conciertos → `concierto` · Intervenciones de Imagen → `restauracion`
- Importador gobernado (Aplicar) → tipos deducidos de las filas del lote

Dos cachés de datos no tenían etiqueta y no se podían invalidar: las fuentes de la Agenda (`public-agenda`) y el directorio de conciertos (`public-concert-events`). Ahora la tienen.

## Matriz de propagación

| Tipo | Portada | Agenda | Fichas de Hermandades | Fichas de Bandas | Fichas de Pasos | Fichas de Imágenes | Igualás | Música 2027 | Programa de mano | Guías municipales | Novedades | Especiales temáticos |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Igualás y ensayos | ✅ | ◐ | ✅ | · | ✅ | · | ✅ | · | · | ✅ | · | · |
| Cultos | ✅ | ✅ | ✅ | · | · | ✅ | · | · | · | ✅ | · | ✅ |
| Procesiones | ✅ | ✅ | ✅ | ✅ | ◐ | ◐ | · | · | ✅ | ✅ | ✅ | ✅ |
| Extraordinarias | ✅ | ✅ | ✅ | ✅ | ◐ | ◐ | · | · | · | ✅ | ✅ | ✅ |
| Conciertos | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | ✅ | · | · |
| Cambios y renovaciones musicales | ✅ | · | ◐ | ◐ | ✅ | · | · | ✅ | ✅ | · | ✅ | ✅ |
| Estrenos patrimoniales | ✅ | · | ✅ | · | ◐ | · | · | · | · | · | ✅ | · |
| Restauraciones | ✅ | · | ✅ | ✅ | ✅ | ✅ | · | · | · | · | ✅ | · |
| Estrenos de marchas | ✅ | · | ◐ | ✅ | · | ◐ | · | · | · | · | ✅ | · |
| Cambios de capataces | ✅ | · | ✅ | · | ✅ | · | ◐ | · | · | · | ✅ | · |

✅ conectada · ◐ parcial · ❌ falta · · no aplica

### Igualás y ensayos

Registro canónico: `events (event_category = crew_call) + entities`. Visible si: Ficha publicada con slug y localidad de la provincia de Sevilla (lib/supabase/crew-events.js).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | home-snapshot → getCrewEventDirectory | Convocatorias desde hace 2 días. Antes el editor no invalidaba la portada: hasta 5 min de retraso (HC-PUBLISH-AUTO-01). |
| Agenda | parcial | agenda-crew-period (Hoy, Mañana, Fin de semana) | Por diseño (#1476): la Agenda general no lista igualás; tienen su sección propia. |
| Fichas de Hermandades | conectada | brotherhood-page-cached → BrotherhoodCrewEventsSection |  |
| Fichas de Pasos | conectada | StepCrewFacts → getCrewEventDirectory (caché compartida) | Antes faltaba: el Paso no mostraba su próxima igualá (HC-PUBLISH-AUTO-01). |
| Igualás | conectada | getCrewEventDirectoryWithPhotos |  |
| Guías municipales | conectada | agenda-cofrade/localidad → getCrewEventDirectory |  |

### Cultos

Registro canónico: `cults + cult_occurrences`. Visible si: Culto y edición publicados, localidad de Sevilla (lib/supabase/kissing-devotions.js).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | home-snapshot → getAgendaCofradeSources (besamanos y cultos) |  |
| Agenda | conectada | agenda-cofrade → getKissingDevotions({ allCults }) |  |
| Fichas de Hermandades | conectada | brotherhoods.js (cults + cult_occurrences) |  |
| Fichas de Imágenes | conectada | ImageNextCult → getAgendaCofradeSources (caché compartida) | Antes faltaba: la Imagen no mostraba su próximo culto (HC-PUBLISH-AUTO-01). Solo cultos con image_entity_id. |
| Guías municipales | conectada | agenda-cofrade/localidad → getAgendaCofrade |  |
| Especiales temáticos | conectada | Besamanos, Adviento y Ruta de la Inmaculada (subpáginas de la Agenda) |  |

### Procesiones

Registro canónico: `outings (character = ordinary)`. Visible si: Salida publicada; localidad de Sevilla o sin localidad (lib/supabase/general-public-outings.js).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | home-snapshot → Agenda y salidas destacadas |  |
| Agenda | conectada | getRosaryOutings · getGloryDirectory · getGeneralPublicOutings |  |
| Fichas de Hermandades | conectada | brotherhood-page (outings) · brotherhood-agenda |  |
| Fichas de Bandas | conectada | bands-core (outing_music_assignments) · band-agenda | Solo con banda asignada a la salida. |
| Fichas de Pasos | parcial | Música del Paso (periodos) | La ficha del Paso no lista sus salidas; se llega desde la Hermandad. |
| Fichas de Imágenes | parcial | outing_entities (processional_image) en la ficha de salida | La ficha de la Imagen no lista sus salidas. |
| Programa de mano | conectada | holy-week-programme (Semana Santa 2027) | Solo estaciones de penitencia de Sevilla capital 2027. |
| Guías municipales | conectada | agenda-cofrade/localidad → getAgendaCofrade |  |
| Novedades | conectada | platform-updates (crucetas y salidas con repertorio) | Solo salidas con repertorio musical publicado. |
| Especiales temáticos | conectada | Procesiones de Gloria · Rosarios |  |

### Extraordinarias

Registro canónico: `outings (character = extraordinary)`. Visible si: Salida publicada con slug (vista extraordinary_outings_directory).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | home-featured-outings · Agenda |  |
| Agenda | conectada | getExtraordinaryDirectory |  |
| Fichas de Hermandades | conectada | brotherhood-extraordinary-events |  |
| Fichas de Bandas | conectada | outing_music_assignments → bands-core |  |
| Fichas de Pasos | parcial | Enlace del Paso a su Hermandad (extraordinarias) | La ficha del Paso no lista sus salidas; se llega desde la Hermandad. |
| Fichas de Imágenes | parcial | outing_entities | La ficha de la Imagen no lista sus salidas. |
| Guías municipales | conectada | agenda-cofrade/localidad → getAgendaCofrade |  |
| Novedades | conectada | platform-updates |  |
| Especiales temáticos | conectada | /extraordinarias · Vírgenes coronadas (coronaciones) |  |

### Conciertos

Registro canónico: `events (event_category = concert) + concert_event_bands`. Visible si: Ficha publicada con slug, al menos una Banda publicada y localidad de Sevilla (lib/supabase/concert-events.js).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | home-snapshot → Agenda (categoría conciertos) | Antes el editor de conciertos no invalidaba la portada (HC-PUBLISH-AUTO-01). |
| Agenda | conectada | getConcertEventDirectory |  |
| Fichas de Hermandades | conectada | brotherhood-agenda (conciertos con Hermandad) | Solo si el concierto indica Hermandad. |
| Fichas de Bandas | conectada | band-agenda → getConcertEventDirectory | La ficha ya se refrescaba por ruta; la caché de conciertos no tenía etiqueta y la portada y las guías tardaban hasta 5 min (HC-PUBLISH-AUTO-01). |
| Guías municipales | conectada | agenda-cofrade/localidad → getAgendaCofrade |  |

### Cambios y renovaciones musicales

Registro canónico: `music_accompaniment_periods`. Visible si: Periodo publicado; Música 2027 solo con year_from = 2027 y localidad de Sevilla (lib/supabase/music-changes.js).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | home-dynamic.latestMusicChanges · cifra de cambios 2027 |  |
| Fichas de Hermandades | parcial | brotherhood-page (music_accompaniment_periods) | Un cambio para la próxima temporada no se muestra como vigente hasta que empieza (futureMusicAccompanimentPeriodIds): hasta entonces sigue la banda anterior. Se ve ya en Música 2027 y en el Paso (piloto HC-PUBLISH-AUTO-01). |
| Fichas de Bandas | parcial | bands-core (music_accompaniment_periods) | Igual que la Hermandad: la ficha de la Banda no lista aún el acompañamiento de la próxima temporada (piloto HC-PUBLISH-AUTO-01). |
| Fichas de Pasos | conectada | public-entity-pages (periodos del Paso) | Solo si el periodo indica Paso. |
| Música 2027 | conectada | music-changes (year_from = 2027) · renovaciones | Antes el editor de la Banda no invalidaba esta página: hasta 5 min (HC-PUBLISH-AUTO-01). |
| Programa de mano | conectada | holy-week-programme (bandas por paso) |  |
| Novedades | conectada | platform-updates (music_change) |  |
| Especiales temáticos | conectada | /acompanamientos-musicales |  |

### Estrenos patrimoniales

Registro canónico: `heritage_updates (+ heritage_assets)`. Visible si: Novedad publicada de una Hermandad publicada (lib/supabase/home-releases.js).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | home-releases (heritage_updates) · Últimos hilos |  |
| Fichas de Hermandades | conectada | brotherhoods.js (heritage_updates) · #estrenos-recientes |  |
| Fichas de Pasos | parcial | step-heritage (fases y piezas) | La novedad no se lista en el Paso aunque afecte a una de sus piezas. |
| Novedades | conectada | home_knowledge_threads (heritage_updates) |  |

### Restauraciones

Registro canónico: `heritage_interventions`. Visible si: Intervención publicada sobre una Imagen, Paso o bien publicado.

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | Últimos hilos (home_knowledge_threads) |  |
| Fichas de Hermandades | conectada | brotherhoods.js (heritage_interventions) |  |
| Fichas de Bandas | conectada | bands-core (heritage_interventions del patrimonio de la Banda) |  |
| Fichas de Pasos | conectada | public-entity-pages (heritage_interventions) |  |
| Fichas de Imágenes | conectada | image-restoration-display | Antes el editor de intervenciones solo invalidaba el Panel: la ficha tardaba hasta 6 h (caché de fichas) (HC-PUBLISH-AUTO-01). |
| Novedades | conectada | home_knowledge_threads (heritage_interventions) |  |

### Estrenos de marchas

Registro canónico: `band_premieres (+ marches, march_recordings)`. Visible si: Estreno publicado de una Banda y una Marcha publicadas (lib/supabase/bands-core.js).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | Marchas recientes (home.js) · Últimos hilos |  |
| Fichas de Hermandades | parcial | brotherhood-musical-heritage (dedicatorias y grabaciones) | El estreno aparece por la dedicatoria, no como estreno. |
| Fichas de Bandas | conectada | bands-core (band_premieres) |  |
| Fichas de Imágenes | parcial | Dedicatorias a la imagen (march_dedications) | Solo si la marcha está dedicada a la imagen. |
| Novedades | conectada | home_knowledge_threads (march_publications) |  |

### Cambios de capataces

Registro canónico: `step_personnel_periods (is_current)`. Visible si: Periodo publicado y vigente de una persona publicada (components/StepCrewFacts.js, vista current_step_personnel).

| Sección | Estado | Lectura | Nota |
|---|---|---|---|
| Portada | conectada | Últimos hilos (home_knowledge_threads · step_personnel) |  |
| Fichas de Hermandades | conectada | brotherhoods.js (current_step_personnel) |  |
| Fichas de Pasos | conectada | StepCrewFacts (step_personnel_periods vigentes) | Ya se refrescaba por ruta (/pasos/slug); ahora también por etiqueta. Coherencia con las igualás: publish.capataz-propagation. |
| Igualás | parcial | crew_event_agents (capataz de cada convocatoria) | La convocatoria guarda su propio capataz: el certificador avisa si difiere del vigente (publish.capataz-propagation). |
| Novedades | conectada | home_knowledge_threads (step_personnel) |  |

## Incidencias encontradas

| # | Incidencia | Estado |
|---|---|---|
| 1 | La ficha del Paso no mostraba su próxima igualá o ensayo. | Corregida: «Próxima cita de la cuadrilla». |
| 2 | La ficha de la Imagen no mostraba su próximo culto (besamanos, triduo…). | Corregida: «Próximo culto» / «Culto en curso». |
| 3 | El directorio de conciertos no tenía etiqueta de caché: la portada y las guías tardaban hasta 5 min. | Corregida. |
| 4 | Las fuentes de la Agenda no tenían etiqueta: solo se refrescaban por ruta o por caducidad (5 min). | Corregida. |
| 5 | El importador solo invalidaba la portada: las fichas guardan sus datos hasta 6 h (`lib/public-detail-cache.js`) y no veían lo importado hasta entonces. | Corregida. |
| 6 | El editor de igualás no invalidaba la portada (hasta 5 min). | Corregida. |
| 7 | El editor de la Banda no invalidaba Música 2027 (5 min), el Programa (15 min) ni las fichas de Hermandad y Paso (hasta 6 h). | Corregida. |
| 8 | El editor de intervenciones de Imagen solo invalidaba el Panel (fichas hasta 6 h). | Corregida. |
| 9 | Capataz: la convocatoria de una igualá puede seguir con el capataz anterior tras un cambio en el Paso. | Detectada por `publish.capataz-propagation` (aviso, no se corrige sola: puede ser correcto que convoque otro). |
| 10 | Igualás en la Agenda general. | Parcial por diseño (#1476): tienen sección propia. |
| 11 | Las fichas de Paso e Imagen no listan sus salidas; los estrenos patrimoniales no aparecen en el Paso; los estrenos de marchas solo en la Hermandad si hay dedicatoria. | Parciales documentados en la matriz. No se cambian aquí (sería diseño público nuevo). |
| 12 | Piloto: el besamanos de la Esperanza de Dos Hermanas (incorporado a las 17:11) no estaba en la ficha de la Hermandad a las 17:32; apareció en la visita siguiente. Es el retraso que corrige esta PR. | Corregida para lo que se guarde desde el Panel o el importador. |
| 13 | Piloto: un cambio musical para 2027 se ve en Música 2027 y en la ficha del Paso, pero no en las fichas de la Hermandad ni de la Banda, que siguen mostrando la banda anterior hasta que empiece la temporada (regla `futureMusicAccompanimentPeriodIds`). Comprobado también en la vista previa, con la caché vacía: no es un problema de caché. | Documentada como parcial. **Decisión pendiente:** ¿la Hermandad y la Banda deben anunciar «desde 2027» como ya hace el Paso? |

## Retraso al guardar: antes y después

Según la matriz y el código de `main` (079db82): de 64 apariciones esperadas (suma de secciones de los 10 tipos), 35 no se refrescaban al guardar con el editor principal y esperaban a que caducase su caché: 1 min (Novedades), 5 min (listados), 15 min (Programa) o hasta 6 h (fichas de Hermandad, Banda, Paso e Imagen, cuando el cambio no pasaba por su ruta). Con HC-PUBLISH-AUTO-01, todas se invalidan al guardar: los listados muestran el cambio en la siguiente visita y las fichas relacionadas, como mucho, en la segunda (la primera dispara la regeneración en segundo plano). La tabla por tipo la calcula el piloto (`stalenessReport`).

Trabajo manual eliminado: no hace falta volver a guardar ni esperar para comprobar que un cambio se ve en todas sus secciones, ni enlazar a mano la igualá en el Paso o el culto en la Imagen.

## Rendimiento

- Sin consultas nuevas en caliente: el Paso usa `getCrewEventDirectory()` (misma clave de caché que la portada y las guías) y la Imagen usa `getAgendaCofradeSources()` (misma que la Agenda y la portada). En frío, la primera visita a una ficha calienta una caché que ya existía.
- Si la lectura falla, la ficha se muestra sin ese dato (try/catch).
- Invalidación en dos velocidades. Los listados (portada, Agenda, Igualás, Música 2027, Programa, Novedades, especiales) se caducan al instante: son pocas páginas. Las cachés de fichas (Hermandades, Bandas, Pasos, Imágenes, marchas, personas) cubren miles de páginas y se marcan como antiguas sin borrarlas (stale-while-revalidate): la siguiente visita recibe la copia al instante y la regenera en segundo plano. La ficha editada se refresca al momento por su ruta concreta, como ya hacía cada editor. Así un guardado nunca obliga a renderizar en frío miles de fichas.
- El plan no invalida patrones dinámicos (`/hermandades/[slug]`): caducarían todas esas páginas a la vez.

## Certificador

- `publish.invisible` (error): igualá o concierto publicado que la web descarta (sin localidad, fuera de la provincia de Sevilla o concierto sin Banda publicada). Indica de qué secciones falta.
- `publish.capataz-propagation` (aviso): próxima igualá con un capataz distinto del vigente del Paso.
- `publish.concert-duplicate` (aviso): mismo día, hora y Banda en dos fichas de concierto.
- `publish.cache-invalidation`: auditoría del código; la calcula `scripts/editorial-certifier.mjs`.
- Duplicados y estados temporales siguen en las comprobaciones que ya existían (`editorial.crew-call-duplicate`, `agenda.duplicate-outing`, `music.period-overlap-same-band`, `agenda.outing-dates-incoherent`, `music.period-current-*`, `editorial.event-contradiction`).
- El informe añade la sección «Propagación a las secciones públicas».

## Piloto

`node scripts/publish-pilot/run.mjs --base=https://hilocofrade.es` (también en Actions al tocar la matriz). Los 10 registros están en `scripts/publish-pilot/pilot-2026-12-07.json`: 2 igualás, 2 conciertos, 2 cultos, 1 extraordinaria, 2 cambios musicales y 1 cambio de capataz, creados el 6 y 7 de diciembre de 2026. Dos de ellos están en la provincia de Cádiz y sirven para comprobar que las reglas de ámbito se respetan (no aparecen en Agenda ni Música 2027).

Resultados posibles: aparece · conexión nueva pendiente de despliegue (Paso/Imagen antes del merge) · fuera de la ventana de la sección · incidencia.

## Restricciones

0 €/mes. Sin IA, sin VPS, sin servicios nuevos, sin tablas ni migraciones, sin cambios de diseño salvo los dos datos nuevos en Paso e Imagen, que reutilizan el estilo de sus fichas.
