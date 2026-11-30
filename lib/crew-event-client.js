// Igualás y ensayos (#agenda-peso): lo que viaja al componente de cliente
// CrewEventDirectory. Antes se serializaban las convocatorias enteras (resumen,
// requisitos, descripción, notas de paso y capataz…), ≈2,4 KB por convocatoria
// en la carga RSC de /igualas-y-ensayos. Solo se conserva lo que pinta o filtra.
const pick = (source = {}, keys = []) => Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]))

const EVENT_KEYS = [
  'id', 'anchor', 'detailHref', 'title', 'eventType', 'eventTypeLabel', 'date', 'monthKey', 'monthLabel',
  'startTime', 'endTime', 'timeText', 'eventStatus', 'urgencyLabel', 'isUpcoming', 'isPast',
  'brotherhoodId', 'brotherhoodName', 'brotherhoodHref', 'crestPath', 'municipalityId', 'municipality', 'location',
]

export function compactCrewEventForClient(event = {}) {
  return {
    ...pick(event, EVENT_KEYS),
    dateParts: pick(event.dateParts, ['day', 'month', 'year', 'weekdayLabel']),
    steps: (event.steps || []).map((step) => pick(step, ['id', 'name', 'href', 'isPrimary'])),
    agents: (event.agents || []).map((agent) => pick(agent, ['id', 'name', 'roleName', 'href', 'isPrimary'])),
    ...(event.photo?.path ? { photo: pick(event.photo, ['path', 'alt', 'credit', 'fit', 'position', 'mobilePosition', 'source', 'name']) } : {}),
  }
}
