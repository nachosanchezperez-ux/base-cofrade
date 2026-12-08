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

## Datos
- `horarios-estructurados.mjs`: transcripción de los 14 textos sin ambigüedad (sin añadir nada que no diga el texto) y festivos 2026-2027 (Andalucía y Sevilla capital) con fuente oficial.
- `carga-propuesta.sql`: generado con `node docs/hc-templos-01/generar-sql.mjs`. **No aplicado.** Idempotente, con reversión al final.
- Quedan solo con texto 5 templos ambiguos (ver cabecera del SQL). Se estructuran desde el Panel.

## Panel
- `/panel/datos/lugares/horarios`: índice de templos (por franjas, solo texto, sin horario, a comprobar).
- `/panel/datos/lugares/[id]/horario`: editor móvil (días en botones, horas nativas, temporadas, excepciones, fuente, vista previa y validación en vivo).
- La ficha de Hermandad y la lista de Lugares enlazan aquí y ya no editan el horario.
