# HC-TEMPLOS-01 · «Visita el templo»

## Modelo
- **Un horario por templo**: `places.opening_hours` (jsonb v1) + `places.opening_hours_text` (texto publicado, se conserva) + `places.opening_hours_verified_at`. Todas las Hermandades con la misma `brotherhoods.canonical_see_place_id` lo comparten. No hay horarios por Hermandad ni páginas nuevas.
- **Festivos**: `public_holidays` (autonómicos por comunidad, locales por municipio, con fuente).
- Validación y cálculo: `lib/temple-hours.js` (sin dependencias; lo usan la ficha, el JSON-LD y el Panel).

## Formato de `opening_hours`
```json
{
  "version": 1,
  "validFrom": "2026-09-14", "validTo": "2027-05-30",
  "seasons": [{ "id": "invierno", "label": "Invierno", "from": "10-01", "to": "05-31" }],
  "slots": [{ "kind": "visit|mass|cult|museum|office", "days": ["mon", "…", "sun", "hol"], "start": "08:00", "end": "13:30", "season": "invierno", "note": "" }],
  "exceptions": [{ "kind": "closed|hours|cult", "from": "2026-12-24", "to": "2026-12-24", "label": "Nochebuena", "appliesTo": ["visit"], "slots": [] }],
  "source": { "label": "Web oficial", "url": "https://…" },
  "notes": "Cultos mensuales, cita previa…"
}
```
`hol` = festivo oficial. Si un tipo no tiene franjas `hol`, en festivo la web dice «Sin horario publicado para festivos».

## Cuándo se muestra «Hoy» y «Abierto ahora»
Solo si se cumplen **todas**: horario estructurado; comprobado hace ≤ 180 días; fecha dentro de la vigencia y de una temporada; calendario de festivos del año cargado (autonómico **y** local del municipio). Se calcula en el navegador con la hora de Madrid (la ficha está en caché 15 min). Si falla algo, se ve el horario semanal abierto o el texto publicado, sin afirmar si está abierto.

## Lote revisado el 8 de diciembre de 2026

De las 13 sedes propuestas, 7 tienen franjas verificadas para 10 fichas publicadas. El calendario incorpora los 24 festivos autonómicos y los 4 locales de Sevilla de 2026 y 2027. La carga sigue pendiente de autorización.

| Sede | Fichas | Qué puede consultar el visitante |
|---|---:|---|
| Basílica del Gran Poder | 1 | Apertura de invierno y verano, incluidos festivos. Las misas de precepto tienen tratamiento propio. |
| Capilla de la Piedad | 1 | Apertura ordinaria desde la reapertura de septiembre. El sábado por la tarde y el domingo solo se abre para misa. |
| Capilla de Montserrat | 1 | Horario del cartel 2026/27, incluido el domingo de 18:00 a 21:00. |
| Capilla del Mayor Dolor, Molviedro | 1 | Apertura ordinaria, horario de julio y cierre en agosto. El despacho está en Padre Marchena, 22. |
| Iglesia de San Esteban | 2 | Misas, rezo de verano y cultos. La visita monumental está suspendida. |
| Parroquia del Sagrario | 1 | Acceso al culto de 11:00 a 14:00 y de 18:00 a 21:00. |
| Santa María de la Estrella, Coria del Río | 3 | Misas de invierno y programa del 7 y 8 de diciembre en esta parroquia. El calendario local de Coria queda pendiente. |

Sevilla reúne 6 sedes y 7 fichas. Coria del Río, 1 sede y 3 fichas. Cuatro sedes disponen de franjas de visita. Las siete ya tenían texto en producción, por lo que la cobertura general sigue en 71 de 307 lugares.

Cada entrada enlaza la página oficial que sustenta su horario. Para la Inmaculada se contrastaron el calendario litúrgico y las convocatorias de cada sede. La exposición de los jueves del Gran Poder figura en las notas porque las dos publicaciones dan horas distintas de inicio. El 24, 25 y 31 de diciembre y el 1 y 6 de enero siguen sujetos a los avisos especiales de cada templo. Los avisos de otros años quedan fuera del lote.

[Calendario litúrgico 2026/27 de la Conferencia Episcopal, p. 24](https://www.conferenciaepiscopal.es/wp-content/uploads/2026/11/Calendario%20Liturgico%202026-2027.pdf#page=24) · [Hoja de cultos 2026 del Gran Poder](https://www.gran-poder.es/wp-content/uploads/2026/02/GP_Hoja_104_feb26_web-1.pdf#page=9) · [Cartel de Montserrat](https://www.montserratsevilla.com/wp-content/uploads/2026/09/HORARIO-CAPILLA-2026-2027-1024x724.jpg) · [Misas en Molviedro](https://jesusdespojado.org/horario-de-misas/) · [Parroquia del Sagrario](https://www.catedraldesevilla.es/culto/parroquia-del-sagrario/)

### Seis sedes pendientes de la propuesta inicial

| Sede | Dato pendiente |
|---|---|
| Macarena | Confirmar los cambios por vísperas y el acceso durante el besamanos de diciembre. |
| Los Negritos | Conciliar el cartel aportado para el curso y los tramos de tarde de la [web oficial](https://www.hermandadlosnegritos.org/horarios-y-contacto/). |
| Las Aguas | El [horario de contacto](https://lasaguas.es/contacto/) y el publicado al pie de la web difieren, también el sábado. |
| Estrella de Triana | Las visitas se interrumpen durante la eucaristía. El [aviso del puente](https://hermandad-estrella.org/horarios-de-la-capilla-en-el-puente-de-la-inmaculada-2026/) confirma apertura el día 8 de 10:30 a 14:00 y misa a las 13:00, sin hora de reanudación. |
| San Ignacio de Loyola | El texto de la sede vincula el cierre al fin de misa. La [guía del Consejo, p. 159](https://www.hermandades-de-sevilla.org/wp-content/uploads/2026/01/guia_hermandades_sacramentales_2026.pdf#page=159) recoge otras horas. |
| San José de San José de la Rinconada | Pendiente fuente parroquial vigente para las misas y el despacho de invierno. |

### Dry-run y preparación

La consulta a producción cotejó UUID, slug, huella del texto y fecha de verificación para las siete sedes. Las siete coincidieron y tenían la columna estructurada vacía. Las 28 claves de ámbito y fecha son únicas y ninguna estaba registrada. La simulación en tablas temporales reprodujo la carga dos veces, con 7 sedes, 28 festivos y un solo asiento de auditoría. El componente de la ficha usa las franjas de visita para calcular el estado y exige calendario local y autonómico del municipio.

Los archivos `horarios-estructurados.mjs` y `revision-2026-12-08.json` contienen las franjas, las fuentes y las correcciones al texto previo. Para regenerar la propuesta se usa `node docs/hc-templos-01/generar-sql.mjs`. La carga comprueba el estado previo y se detiene si encuentra una edición incompatible. Todas las escrituras y el registro de auditoría se agrupan en una transacción.

## Panel
- `/panel/datos/lugares/horarios`: índice de templos (por franjas, solo texto, sin horario, a comprobar).
- `/panel/datos/lugares/[id]/horario`: editor móvil (días en botones, horas nativas, temporadas, excepciones, fuente, vista previa y validación en vivo).
- La ficha de Hermandad y la lista de Lugares enlazan aquí y ya no editan el horario.
