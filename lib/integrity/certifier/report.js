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

const MEDIA_PANEL_URL = 'https://hilocofrade.es/panel/datos/fotos-y-cuadrillas'
const STAFF_STATUS_TEXT = {
  'no-step': 'sin Paso',
  ambiguous: 'varios capataces vigentes',
  'agent-not-public': 'capataz sin ficha publicada',
  doubtful: 'periodo dudoso',
  'step-mismatch': 'Paso de otra Hermandad',
}

// Propuestas operativas de HC-MEDIA-AUTO-01: toda la temporada, no solo el
// alcance del informe, ordenadas por la convocatoria más próxima.
export function renderMediaCrewSection(plan, { limit = MAX_TABLE_ROWS } = {}) {
  const lines = []
  const { summary } = plan
  const more = (list) => (list.length > limit ? ['', `… y ${list.length - limit} más en el JSON y en el Panel.`] : [])
  lines.push('## Fotos, escudos y cuadrillas · propuestas', '')
  lines.push(`Se aplican a un toque, con comprobación previa, en [Panel → Datos → Fotos y cuadrillas](${MEDIA_PANEL_URL}). Nada se asigna sin revisión.`, '')
  lines.push('| Indicador | Valor |', '|---|---|')
  lines.push(`| Igualás y ensayos próximos | ${summary.upcomingCalls} |`)
  lines.push(`| … sin capataz | ${summary.callsWithoutForeman} (${summary.callsWithProposal} con propuesta · ${summary.callsAmbiguous} ambiguas · ${summary.callsWithoutStep} sin Paso) |`)
  lines.push(`| … que solo muestran escudo o nada | ${summary.callsWithoutPhoto} (${summary.callsShowingNothing} sin nada) |`)
  lines.push(`| Pasos sin foto propia ni heredada | ${summary.stepsPending} (${summary.stepsPendingWithCall} con igualá próxima) |`)
  lines.push(`| Pasos con foto heredada de su titular | ${summary.stepsInherited} |`)
  lines.push(`| Fotos reutilizables sin volver a subirlas | ${summary.photoReuse} (+${summary.relationHints} por relación titular ↔ Paso) |`)
  lines.push(`| Hermandades sin escudo | ${summary.crestsMissing} (${summary.crestsMissingWithAct} con cita próxima) |`)
  lines.push(`| Escudos repetidos o con fondo | ${summary.crestIssues} |`)
  lines.push(`| Subidas repetidas · archivos sin uso | ${summary.duplicateUploads} · ${summary.unusedUploads} |`)
  lines.push(`| Fotos en uso con problemas de calidad | ${summary.qualityIssues} (${summary.unknownDimensions} archivos sin medidas registradas) |`, '')

  lines.push(`### Capataces propuestos (${plan.staffProposals.length})`, '')
  if (plan.staffProposals.length) {
    lines.push('| Fecha | Convocatoria | Paso | Capataz propuesto | Evidencia |', '|---|---|---|---|---|')
    for (const item of plan.staffProposals.slice(0, limit)) lines.push(`| ${item.date}${item.startTime ? ` ${item.startTime}` : ''} | ${cell(item.eventName)} | ${cell(item.stepName)} | ${cell(`${item.agentName} (${item.role})`)} | ${cell(item.evidence)} |`)
    lines.push(...more(plan.staffProposals), '')
  } else lines.push('Sin propuestas.', '')

  lines.push(`### Convocatorias sin capataz que necesitan decisión (${plan.staffPending.length})`, '')
  if (plan.staffPending.length) {
    lines.push('| Fecha | Convocatoria | Motivo | Detalle |', '|---|---|---|---|')
    for (const call of plan.staffPending.slice(0, limit)) {
      const detail = call.stepSuggestion ? `Paso propuesto: «${call.stepSuggestion.stepName}» (${call.stepSuggestion.reason}).` : call.staff.notes.join(' ')
      lines.push(`| ${call.date} | ${cell(call.name)} | ${STAFF_STATUS_TEXT[call.staff.status] || call.staff.status} | ${cell(detail)} |`)
    }
    lines.push(...more(plan.staffPending), '')
  } else lines.push('Ninguna.', '')

  lines.push(`### Fotografías reutilizables (${plan.photoReuse.length + plan.relationHints.length})`, '')
  for (const item of [...plan.photoReuse, ...plan.relationHints].slice(0, limit)) lines.push(`- ${item.text}${item.nextCallDate ? ` Próxima igualá: ${item.nextCallDate}.` : ''}`)
  if (!plan.photoReuse.length && !plan.relationHints.length) lines.push('Ninguna pendiente.')
  lines.push('')

  const withCall = plan.stepsPending.filter((step) => step.nextCallId)
  lines.push(`### Pasos pendientes de foto con igualá próxima (${withCall.length})`, '')
  if (withCall.length) {
    lines.push('| Próxima igualá | Paso | Hermandad | Situación |', '|---|---|---|---|')
    const kind = { none: 'sin foto', gallery: 'foto en galería sin portada', blocked: 'portada sin derechos' }
    for (const step of withCall.slice(0, limit)) lines.push(`| ${step.nextCallDate} | ${cell(step.stepName)} | ${cell(step.brotherhoodName)} | ${kind[step.kind] || step.kind} |`)
    lines.push(...more(withCall), '')
  } else lines.push('Ninguno.', '')

  const crestsSoon = plan.crestsMissing.filter((row) => row.nextActDate)
  lines.push(`### Hermandades sin escudo con cita próxima (${crestsSoon.length} de ${plan.crestsMissing.length})`, '')
  if (crestsSoon.length) {
    lines.push('| Próxima cita | Hermandad |', '|---|---|')
    for (const row of crestsSoon.slice(0, limit)) lines.push(`| ${row.nextActDate} | ${cell(row.name)} |`)
    lines.push(...more(crestsSoon), '')
  } else lines.push('Ninguna.', '')

  if (plan.crestIssues.length) {
    lines.push(`### Escudos repetidos o con fondo (${plan.crestIssues.length})`, '')
    for (const item of plan.crestIssues.slice(0, limit)) lines.push(`- **${cell(item.name)}:** ${item.text}`)
    lines.push('')
  }

  lines.push(`### Subidas repetidas (${plan.duplicateUploads.length})`, '')
  for (const group of plan.duplicateUploads.slice(0, limit)) lines.push(`- **${cell(group.entityName)}:** ${group.text}`)
  if (!plan.duplicateUploads.length) lines.push('Ninguna.')
  lines.push('')

  lines.push(`### Calidad de las fotos en uso (${plan.quality.length})`, '')
  for (const item of plan.quality.slice(0, limit)) lines.push(`- **${cell(item.entityName)}**${item.nextCallDate ? ` (igualá ${item.nextCallDate})` : ''}: ${item.problems.map((problem) => problem.text).join('; ')}.`)
  if (!plan.quality.length) lines.push('Sin problemas detectados en las fotos con medidas registradas.')
  lines.push(...more(plan.quality), '')
  return lines
}

// HC-PUBLISH-AUTO-01 · Propagación: registros del alcance por tipo y secciones
// que alimentan según la matriz. Las que no llegan salen como incidencias
// (familia «Propagación a las secciones públicas»).
export function renderPropagationSection(propagation) {
  const lines = ['## Propagación a las secciones públicas', '']
  lines.push('| Tipo | Registros del alcance | Secciones (matriz) | Apariciones esperadas | Observado |', '|---|---|---|---|---|')
  for (const row of propagation.summary || []) lines.push(`| ${cell(row.label)} | ${row.records} | ${row.sections} | ${row.reach} | ${row.observed} |`)
  lines.push('')
  if (propagation.wiringMissing == null) lines.push('_Invalidación de caché: no comprobada (solo desde el script con el código)._', '')
  else if (!propagation.wiringMissing.length) lines.push('**Invalidación de caché:** todos los editores invalidan las secciones de su tipo.', '')
  else {
    lines.push(`**Invalidación de caché sin conectar (${propagation.wiringMissing.length}):**`, '')
    for (const item of propagation.wiringMissing) lines.push(`- ${item.kind} · \`${item.file}\` debe llamar a \`${item.expects}\``)
    lines.push('')
  }
  return lines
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

  if (result.proposals) lines.push(...renderMediaCrewSection(result.proposals))

  if (result.propagation) lines.push(...renderPropagationSection(result.propagation))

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
