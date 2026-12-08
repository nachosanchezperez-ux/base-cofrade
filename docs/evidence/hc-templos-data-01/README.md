# HC-TEMPLOS-DATA-01 · Visitas a los templos

Revisión de 8 de diciembre de 2026. El [lote editorial preparado](https://hilocofrade.es/panel/datos/importar/3e98fa89-f248-51b3-9433-5b0c3699d778) reúne 50 lugares existentes con el campo de horario vacío y alcanza 73 fichas publicadas. Diecisiete sedes sirven a varias fichas. El lote tiene 166 registros válidos y 0 aplicados. La publicación requiere autorización de Dirección. Coste adicional de 0 €.

| Municipio | Lugares en catálogo | Con texto antes | Templos del lote | Fichas beneficiarias |
|---|---:|---:|---:|---:|
| Sevilla | 116 | 18 | 33 | 42 |
| Écija | 13 | 0 | 8 | 12 |
| Estepa | 6 | 0 | 5 | 13 |
| Marchena | 9 | 0 | 2 | 3 |
| Osuna | 10 | 0 | 1 | 1 |
| Utrera | 10 | 0 | 1 | 2 |
| **Total del lote** | **164** | **18** | **50** | **73** |

En todo el catálogo hay 307 lugares, 21 con texto y fecha de verificación. Si se autoriza el lote, pasarían a 71 y quedarían 236 sin texto. El denominador incluye plazas, residencias y otros lugares. El Salvador concentra tres fichas. San Sebastián de Estepa y Santa Cruz de Écija alcanzan cuatro cada una.

## Material de revisión

- [Evidencias por templo](evidencias.json). Texto exacto, lugar, fecha de consulta, fuente, página del PDF cuando procede y fichas publicadas vinculadas.
- [Auditoría y pendientes](auditoria-y-pendientes.csv). Los 307 registros, con su municipio, identificador, verificación previa, fichas públicas y motivo de seguimiento. La columna «Situación» permite filtrar 170 registros pendientes, 169 de ellos asociados a fichas públicas de hermandad.
- [Cobertura por municipio](cobertura.csv). Incluye municipios que aún no reciben horarios en este lote.
- [Lote en el formato del importador](lote.json) y [resultado del dry-run](dry-run.json). El mismo lote ya está preparado en el panel.

## Fuentes y criterio de visita

Las webs parroquiales y de las hermandades tienen prioridad cuando publican una actualización. La guía oficial del Consejo aporta el horario de apertura declarado en la ficha de cada hermandad. Para las visitas culturales de la provincia se consultaron también las publicaciones municipales. El PDF de Écija fija expresamente su vigencia hasta el 30 de junio de 2027. En Estepa, la oferta de Turismo distingue los tramos de octubre a diciembre y de enero a mayo. La cartelera municipal de Marchena publica las condiciones de las visitas individuales y de grupo.

En San Benito se mantiene la distinción entre la apertura ordinaria y las misas de Nochebuena y Navidad. En Santa Marina, el calendario identifica la misa de Navidad a las 12:30. En Osuna, el cierre del 24 y 25 de diciembre afecta a la visita de la Colegiata. El cierre navideño de la visita cultural del Salvador y el acceso al culto en la capilla sacramental tienen alcances diferentes. En Jesús Obrero se conserva la indicación parroquial de visita después de la eucaristía, sin calcular una hora de inicio. Las excepciones con año se aplican solo a la edición indicada. Para el resto de los templos, el lote documenta el horario ordinario o estacional disponible. Las excepciones de Navidad sin confirmación específica siguen pendientes.

[San Benito](https://parroquiasanbenito.es/events-mes/mes/2026-12/) · [Santa Marina](https://www.hermandaddelaresurreccion.com/contacto/) · [Colegiata de Osuna](https://www.colegiatadeosuna.es/) · [Salvador](https://www.catedraldesevilla.es/iglesia-de-el-salvador/visita-cultural-iglesia-de-el-salvador/horarios-y-tarifas-iglesia-de-el-salvador/) · [Jesús Obrero](https://jesusobrero.es/parroquia-jesus-obrero/)

## Pendientes con repercusión editorial

| Sede | Comprobación pendiente |
|---|---|
| Santa María Magdalena de Dos Hermanas, Asunción de Cantillana y Santa María de la Mesa de Utrera | Conseguir las franjas ordinarias de apertura. Las tres sedes concentran varias fichas. |
| Capilla del Dulce Nombre de Jesús, Sevilla | Un solo identificador reúne a Vera+Cruz y Quinta Angustia. La capilla de la calle Baños y la capilla de la parroquia de la Magdalena necesitan identificación independiente antes de asignarles horarios. |
| San Juan de la Palma, San Julián, San Lorenzo, San Pedro y San Roque, Sevilla | Conciliar los identificadores de cada templo. Están excluidos del cómputo de 50. |
| San José Obrero, Sevilla | La hermandad anunció el cierre por obras y el acceso a la capilla provisional por la calle Iriarte. Falta la franja ordinaria de visita en la sede provisional. |
| Capilla de los Marineros | Contrastar el cartel de invierno 2026/27. El calendario de besamano del 15 al 18 de diciembre identifica el culto, pero no resuelve todas las horas de apertura. |
| Capilla de San Andrés, Sevilla | El horario de contacto de los Panaderos y el aviso específico difieren sobre el sábado por la tarde. El lote deja esa franja a consulta. |
| San Vicente Mártir y Santa María Madre de Dios de San José de la Rinconada | En San Vicente hay diferencias entre el horario de la parroquia y el del Consejo. En Santa María Madre de Dios falta una fuente oficial que concrete la apertura. |
| Cachorro y La Milagrosa | Sus textos actuales están fechados para septiembre. Revisar la vigencia antes de mostrarlos como horario de invierno. |
| San José de San José de la Rinconada, Santa María de la Estrella de Coria y capilla de Santa María de Jesús | Los textos previos documentan misas, despacho o adoración. Pendiente visita ordinaria. |
| Santa María de la Oliva, Lebrija | La parroquia anuncia la suspensión temporal de las visitas culturales por mantenimiento. Pendiente diferenciar acceso devocional y reapertura turística. |

[Comunicado de San José Obrero](https://hermandadsanjoseobrero.es/hermandad/comunicado-oficial-2/) · [Calendario de la Esperanza de Triana](https://esperanzadetriana.es/) · [Vera+Cruz](https://veracruzsevilla.org/contacto/) · [La Oliva de Lebrija](https://santamariadelaoliva.org/visitas/)

## Coordinación con Claude

La ficha ya resuelve la sede mediante `brotherhoods.canonical_see_place_id`. La función `loadSeatDetail` de `lib/supabase/brotherhood-display.js` lee los dos campos de `places` y expone `horarioApertura` y `horarioVerificadoEn`. Cada salto de línea delimita un bloque legible. Los días abreviados siguen el orden L, M, X, J, V, S, D. Los bloques de culto, misa, visita cultural y excepciones identifican expresamente su alcance. Una fecha de verificación indica cuándo se contrastó el texto.

Para la comprobación móvil sirven El Salvador (tres fichas y dos tipos de acceso), Jesús Obrero (visita vinculada a un culto), San Benito (dos temporadas y Navidad) y la Colegiata de Osuna (pases guiados y cierre puntual). La integración visual corresponde a Claude. La ficha de una sede sin horario se puede probar con Santa María Madre de Dios. Ningún texto del lote acredita por sí solo que un titular se encuentre hoy en el templo.

## Validación y trazabilidad

El importador gobernado analizó una instantánea paginada de Supabase con su función de producción `preflightBulkImportBatch`. Las 50 actualizaciones coinciden por UUID y la consulta previa al staging comprobó de nuevo que tanto texto como fecha seguían vacíos. Las 73 hermandades se cuentan por identificador publicado y enlace canónico. El lote contiene 30 documentos fuente, con 27 altas propuestas y tres reutilizaciones por URL. Las referencias a páginas de un mismo PDF se conservan en la evidencia y en las notas de cada relación.

Las 86 relaciones documentales usan `source_links` con alcance de horario de sede y destino de hermandad, siguiendo el precedente del repositorio. La tabla carece de destino directo para `place_id`. Solo `places` contiene el horario. El ámbito y las notas identifican el templo y la fuente. El expediente se guardó en `bulk_imports` y `bulk_import_items` con estado `ready`. La lectura posterior confirmó 166 válidos, 0 aplicados y las 50 sedes todavía vacías. Si cambia un horario de producción antes de autorizar Apply, procede comparar el nuevo valor con la propuesta.
