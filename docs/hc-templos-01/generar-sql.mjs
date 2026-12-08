#!/usr/bin/env node
// Genera docs/hc-templos-01/carga-propuesta.sql a partir de horarios-estructurados.mjs.
// Uso: node docs/hc-templos-01/generar-sql.mjs
// No se conecta a ninguna base de datos.

import { writeFile } from 'node:fs/promises'
import { normalizeOpeningHours } from '../../lib/temple-hours.js'
import { PUBLIC_HOLIDAYS, STRUCTURED_TEMPLES, TEXT_ONLY_TEMPLES } from './horarios-estructurados.mjs'

const quote = (value) => `'${String(value).replaceAll("'", "''")}'`
const lines = [
  '-- HC-TEMPLOS-01 · Carga propuesta de horarios estructurados y festivos.',
  '-- PROPUESTA: NO APLICAR SIN AUTORIZACIÓN EXPRESA. Requiere la migración 20261208090000_temple_opening_hours.',
  '-- Generado por docs/hc-templos-01/generar-sql.mjs. Idempotente.',
  '-- No modifica opening_hours_text ni opening_hours_verified_at: solo rellena opening_hours',
  '-- donde hoy es NULL (columna nueva) y añade festivos oficiales con su fuente.',
  '--',
  '-- Templos que se quedan solo con texto (ambiguo):',
  ...TEXT_ONLY_TEMPLES.map((item) => `--   ${item.slug}: ${item.reason}`),
  '',
  'begin;',
  '',
]

for (const temple of STRUCTURED_TEMPLES) {
  const { value, errors } = normalizeOpeningHours(temple.hours)
  if (errors.length) throw new Error(`${temple.slug}: ${errors.join(' ')}`)
  lines.push(`-- ${temple.name}`)
  lines.push(`update public.places set opening_hours = $hc$${JSON.stringify(value)}$hc$::jsonb`)
  lines.push(`where slug = ${quote(temple.slug)} and opening_hours is null and opening_hours_text is not null;`)
  lines.push('')
}

lines.push('-- Festivos oficiales')
for (const group of Object.values(PUBLIC_HOLIDAYS)) {
  for (const [date, name] of group.items) {
    if (group.municipalitySlug) {
      lines.push(`insert into public.public_holidays (holiday_date, name, scope, municipality_id, source_label, source_url) select date ${quote(date)}, ${quote(name)}, 'local', m.id, ${quote(group.sourceLabel)}, ${quote(group.source)} from public.municipalities m where m.slug = ${quote(group.municipalitySlug)} on conflict do nothing;`)
    } else {
      lines.push(`insert into public.public_holidays (holiday_date, name, scope, autonomous_community, source_label, source_url) values (date ${quote(date)}, ${quote(name)}, 'autonomico', 'Andalucía', ${quote(group.sourceLabel)}, ${quote(group.source)}) on conflict do nothing;`)
    }
  }
}

lines.push('', 'insert into public.audit_log (actor_label, action_type, object_type, summary, changed_fields)')
lines.push(`values ('Claude · HC-TEMPLOS-01', 'update', 'place', 'Horario estructurado de ${STRUCTURED_TEMPLES.length} templos y festivos 2026-2027', ${quote(JSON.stringify({ places: STRUCTURED_TEMPLES.map((item) => item.slug), holidays: Object.keys(PUBLIC_HOLIDAYS) }))}::jsonb);`)
lines.push('', 'commit;', '')
lines.push('-- Reversión (en este orden):')
lines.push(`-- update public.places set opening_hours = null where slug in (${STRUCTURED_TEMPLES.map((item) => quote(item.slug)).join(', ')});`)
lines.push(`-- delete from public.public_holidays where source_url in (${[...new Set(Object.values(PUBLIC_HOLIDAYS).map((group) => quote(group.source)))].join(', ')});`)
lines.push('')

await writeFile(new URL('./carga-propuesta.sql', import.meta.url), lines.join('\n'))
console.log(`carga-propuesta.sql: ${STRUCTURED_TEMPLES.length} templos, ${Object.values(PUBLIC_HOLIDAYS).reduce((sum, group) => sum + group.items.length, 0)} festivos`)
