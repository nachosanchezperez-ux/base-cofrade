// Color de cada Hermandad para las tarjetas del directorio (24/11/2026).
// Primero el color «primary»; si no hay, el primero de su paleta. Los colores
// claros pasan a azul marino para que el texto blanco y la franja contrasten.
import { accentColor } from './holy-week-programme.js'

const ROLE_ORDER = { primary: 0, identity: 1, secondary: 2, accent: 3 }

export function directoryColorMap(rows = []) {
  const best = new Map()
  for (const row of rows) {
    if (!row?.brotherhood_entity_id || !/^#?[0-9a-f]{6}$/i.test(String(row.hex_value || '').trim())) continue
    const rank = [ROLE_ORDER[row.color_role] ?? 9, Number(row.sort_order) || 999]
    const current = best.get(row.brotherhood_entity_id)
    if (!current || rank[0] < current.rank[0] || (rank[0] === current.rank[0] && rank[1] < current.rank[1])) {
      best.set(row.brotherhood_entity_id, { rank, hex: row.hex_value })
    }
  }
  return new Map([...best].map(([id, { hex }]) => [id, accentColor(hex)]))
}

// Identidad visual, separada del color de contraste de texto y controles.
// Mantener los HEX documentados incluso si son blancos o muy claros.
export function directoryVisualPaletteMap(rows = []) {
  const groups = new Map()
  for (const row of rows) {
    const raw = String(row?.hex_value || '').trim()
    if (!row?.brotherhood_entity_id || !/^#?[0-9a-f]{6}$/i.test(raw)) continue
    const list = groups.get(row.brotherhood_entity_id) || []
    list.push({ hex: '#' + raw.replace(/^#/, '').toUpperCase(), role: ROLE_ORDER[row.color_role] ?? 9, order: Number(row.sort_order) || 999 })
    groups.set(row.brotherhood_entity_id, list)
  }

  return new Map([...groups].map(([id, entries]) => {
    const colors = [...new Set(entries.sort((a, b) => a.role - b.role || a.order - b.order).map((entry) => entry.hex))]
    const primary = colors[0]
    const remaining = colors.slice(1)
    // El blanco se conserva en la franja, pero no oculta un segundo color vivo.
    const accent = remaining.find((color) => color !== '#FFFFFF') || remaining[0] || primary
    const third = remaining.find((color) => color !== accent) || accent
    return [id, { primary, accent, third }]
  }))
}
