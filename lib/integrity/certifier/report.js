import { CATEGORIES, PRIORITIES, PRIORITY_LABELS } from './model.js'

const MAX_DETAILED = 80
const MAX_TABLE_ROWS = 40

const SCOPE_LABELS = { direct: 'cambio reciente', context: 'contexto de un cambio', horizon: 'cita próxima', global: 'invariante global (se revisa en cada ejecución)' }

function cell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim() || '—'
}

function link(label, url) {
  return url ? `[${label}](${url})` : '—'
}

function scopeText(issue) {
  const reasons = issue.scope.map((reason) => SCOPE_LABELS[reason] || reason)
  const notes = issue.scopeNotes.length ? ` (${issue.scopeNotes.join(', ')})` : ''
  return reasons.length ? `${reasons.join(' · ')}${notes}` : 'relacionada con un cambio'
}

function scopeHeading(result) {
  const { scope } = result
  if (scope.kind === 'entity') return `entidad «${scope.entityName}» (\`${scope.entityId}\`)`
  return `cambios desde ${scope.since} + citas de los próximos ${scope.horizonDays} días`
}

export function renderCertifierMarkdown(result, { title = 'Hilo Cofrade · Certificador editorial' } = {}) {
  const lines = []
  const { summary, scope } = result
  lines.push(`# ${title}`, '')
  lines.push(`**Alcance:** ${scopeHeading(result)} · **Fecha de referencia:** ${result.today} (Madrid) · **Temporada musical:** ${result.seasonYear} · **Lectura:** ${result.mode === 'full' ? 'completa' : 'pública (solo lo publicado)'} · **Generado:** ${result.generatedAt}`, '')
  lines.push('Solo lectura: este informe no modifica ningún dato. Cada incidencia enlaza al editor del Panel donde se corrige.', '')

  lines.push('| Prioridad | Incidencias |', '|---|---|')
  for (const priority of PRIORITIES) lines.push(`| ${PRIORITY_LABELS[priority]} | ${summary.byPriority[priority] || 0} |`)
  lines.push(`| **Total** | **${summary.total}** |`, '')

  const typeText = Object.entries(scope.directByType).sort((a, b) => b[1] - a[1]).map(([type, count]) => `${type}: ${count}`).join(', ')
  lines.push(`**Revisado:** ${scope.direct} registros nuevos o modificados${typeText ? ` (${typeText})` : ''}; ${scope.context} entidades por contexto; ${scope.horizon} citas próximas.`, '')

  lines.push('| Familia | Incidencias |', '|---|---|')
  for (const [category, label] of Object.entries(CATEGORIES)) lines.push(`| ${label} | ${summary.byCategory[category] || 0} |`)
  lines.push('')

  const unverified = result.coverage.filter((check) => check.status !== 'ok')
  if (unverified.length) {
    lines.push('> **Comprobaciones no verificadas (no cuentan como aprobadas):**')
    for (const check of unverified) lines.push(`> - \`${check.id}\` · ${check.status === 'skipped' ? 'omitida' : 'fallida'}: ${check.note}`)
    lines.push('')
  }

  for (const priority of ['P0', 'P1']) {
    const list = result.issues.filter((issue) => issue.priority === priority)
    lines.push(`## ${PRIORITY_LABELS[priority]} (${list.length})`, '')
    if (!list.length) { lines.push('Sin incidencias.', ''); continue }
    list.slice(0, MAX_DETAILED).forEach((issue, index) => {
      lines.push(`### ${index + 1}. ${issue.entityLabel} · ${cell(issue.entityName)}`)
      lines.push(`- **Familia:** ${issue.categoryLabel} · \`${issue.check}\``)
      lines.push(`- **Evidencia:** ${cell(issue.evidence)}`)
      lines.push(`- **Propuesta:** ${cell(issue.proposal)}`)
      if (issue.actDate) lines.push(`- **Cita:** ${issue.actDate} (${issue.proximity})`)
      lines.push(`- **Por qué ${priority}:** ${issue.priorityWhy.join(' · ')}`)
      lines.push(`- **Detectada por:** ${scopeText(issue)}`)
      lines.push(`- **Editor:** ${link('abrir en el Panel', issue.editorUrl)} · **Web:** ${link(issue.entityType === 'url' ? 'ver URL' : 'ver ficha', issue.publicUrl)}`)
      lines.push('')
    })
    if (list.length > MAX_DETAILED) lines.push(`… y ${list.length - MAX_DETAILED} más en el JSON.`, '')
  }

  const p2 = result.issues.filter((issue) => issue.priority === 'P2')
  lines.push(`## ${PRIORITY_LABELS.P2} (${p2.length})`, '')
  if (!p2.length) lines.push('Sin incidencias.', '')
  for (const [category, label] of Object.entries(CATEGORIES)) {
    const list = p2.filter((issue) => issue.category === category)
    if (!list.length) continue
    lines.push(`### ${label} (${list.length})`, '')
    lines.push('| Entidad | Nombre | Evidencia | Cita | Editor |', '|---|---|---|---|---|')
    for (const issue of list.slice(0, MAX_TABLE_ROWS)) {
      lines.push(`| ${cell(issue.entityLabel)} | ${cell(issue.entityName)} | ${cell(issue.evidence)} | ${cell(issue.actDate ? `${issue.actDate} (${issue.proximity})` : '')} | ${link('Panel', issue.editorUrl)} |`)
    }
    if (list.length > MAX_TABLE_ROWS) lines.push('', `… y ${list.length - MAX_TABLE_ROWS} más en el JSON.`)
    lines.push('', `**Propuesta:** ${list[0].proposal}`, '')
  }

  lines.push('## Cobertura efectiva', '')
  lines.push('| Comprobación | Origen | Familia | Revisados | Incidencias | Estado |', '|---|---|---|---|---|---|')
  for (const check of result.coverage) {
    const found = check.source === 'integridad' ? `${check.found} (de ${check.foundGlobal ?? 0} en toda la base)` : String(check.found)
    const status = check.status === 'ok' ? 'evaluada' : check.status === 'skipped' ? 'no verificada' : 'fallida'
    lines.push(`| \`${check.id}\` · ${cell(check.title)} | ${check.source} | ${cell(CATEGORIES[check.category])} | ${check.inspected ?? 'toda la base'} | ${found} | ${status} |`)
  }
  lines.push('')
  if (result.mode !== 'full') {
    lines.push('**Límite de la lectura pública:** los borradores, las relaciones en borrador y los multimedia sin derechos no son visibles. Las incidencias que dependen de ellos no se pueden verificar en este modo.', '')
  }
  return lines.join('\n')
}
