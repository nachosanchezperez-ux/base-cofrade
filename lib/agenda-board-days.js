// Días del tablero del día fuera de la portada de la Agenda (HC-AGENDA-DIA-06).
// Aparte del componente de cliente para poder llamarlos desde el servidor.

export function agendaItemOnDay(item, day) {
  return Boolean(item?.date) && item.date <= day && (item.endDate || item.date) >= day
}

// Días del periodo con algún acto, en orden.
export function explorerDays(items = [], { from = '', to = '' } = {}) {
  const days = new Set()
  for (const item of items) {
    if (item.temporalDate) { days.add(item.temporalDate); continue }
    // Varios días sin día de periodo: desde el primero que queda por delante.
    if (item.date) days.add(from && item.date < from && (item.endDate || item.date) >= from ? from : item.date)
  }
  return [...days].filter((day) => (!from || day >= from) && (!to || day <= to)).sort()
}
