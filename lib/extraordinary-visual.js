// Piezas puras del calendario visual de /extraordinarias (#extraordinarias-visual).
// Sin Supabase ni alias, para probarlas con node --test.

import { agendaPhotoFit } from './agenda-event-photo.js'

// Foto de la tarjeta, sin inventar nada y en este orden:
//   1. La foto o el cartel de la propia salida.
//   2. La portada de la imagen que sale a la calle.
//   3. La portada de la hermandad (solo hay una por hermandad).
//   4. null: la tarjeta pone el escudo sobre los colores de la hermandad.
// Las portadas ya llegan filtradas por derechos de publicación.
export function pickExtraordinaryPhoto({ item = {}, imageCover = null, brotherhoodCover = null } = {}) {
  if (item.heroImagePath) {
    return {
      src: item.heroImagePath,
      alt: item.heroImageAlt || item.title || '',
      focus: '50% 30%',
      credit: item.heroImageCredit || '',
      fit: item.heroImageFit === 'contain' ? 'contain' : 'cover',
    }
  }
  const cover = imageCover?.path ? imageCover : brotherhoodCover?.path ? brotherhoodCover : null
  if (!cover) return null
  return {
    src: cover.path,
    alt: cover.alt || item.title || '',
    focus: cover.focusPosition || '50% 30%',
    credit: cover.credit || '',
    fit: agendaPhotoFit(cover),
  }
}

const KIND_SINGULAR = {
  coronacion: 'Coronación',
  procesion: 'Procesión',
  traslado: 'Traslado',
  rosario: 'Rosario',
  'via-crucis': 'Vía Crucis',
}

// Rótulo corto sobre la foto: qué tipo de salida es.
export function extraordinaryKindBadge(kind = '') {
  return KIND_SINGULAR[kind] || 'Extraordinaria'
}

// La fecha es el dato principal, como en Vírgenes Coronadas: cuenta atrás solo
// para citas con día exacto que aún no han pasado.
export function extraordinaryCountdown(days) {
  if (!Number.isInteger(days) || days < 0) return ''
  if (days === 0) return 'Es hoy'
  if (days === 1) return 'Mañana'
  return `Faltan ${days.toLocaleString('es-ES')} días`
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

// Hoja de calendario según la precisión de la fecha. Con mes o solo año no se
// pinta un día que no está documentado.
export function extraordinaryDateTile({ date = '', datePrecision = 'day', year = null } = {}) {
  const match = String(date).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (datePrecision === 'year' || !match) {
    const value = String(year || (match ? match[1] : '') || '')
    return value ? { kind: 'year', month: 'año', day: value, year: '', label: `En ${value} · fecha por concretar` } : null
  }
  const monthIndex = Number(match[2]) - 1
  if (datePrecision === 'month') {
    return {
      kind: 'month',
      month: MONTHS[monthIndex],
      day: '—',
      year: match[1],
      label: `${MONTH_NAMES[monthIndex].charAt(0).toUpperCase()}${MONTH_NAMES[monthIndex].slice(1)} de ${match[1]} · día por concretar`,
    }
  }
  return { kind: 'day', month: MONTHS[monthIndex], day: String(Number(match[3])), year: match[1], label: '' }
}

// La confirmación del día es independiente de que se haya publicado la hora.
export function extraordinaryDateStatusLabel(item = {}) {
  if (!item.isUpcoming || item.isCancelled || item.isCelebrated || item.isPast) return ''
  if (item.datePrecision !== 'day') return 'Fecha por concretar'
  if (item.confirmation === 'pending') return 'Fecha por confirmar'
  if (item.confirmation === 'confirmed') return 'Fecha confirmada'
  return ''
}

export function extraordinarySchedulePending(item = {}) {
  return extraordinaryDateStatusLabel(item) === 'Fecha confirmada' && !item.departureTime
}

// Etiqueta compacta del tablero: no ocultar la fecha anunciada por faltar la hora.
export function extraordinaryUpcomingTag(item = {}, date = '', isNext = false) {
  const dateStatus = extraordinaryDateStatusLabel(item)
  if (dateStatus === 'Fecha por confirmar' || dateStatus === 'Fecha por concretar') {
    return [date, dateStatus].filter(Boolean).join(' · ')
  }
  return [isNext ? 'Próxima' : '', date, item.departureTime || (extraordinarySchedulePending(item) ? 'Horario por confirmar' : '')].filter(Boolean).join(' · ')
}

// Horario de una línea: solo con día exacto y hora confirmada.
export function extraordinaryTimeLine(item = {}) {
  if (item.datePrecision !== 'day') return ''
  if (item.confirmation === 'pending') return item.departureTime || item.returnTime ? 'Horario por confirmar' : ''
  if (extraordinarySchedulePending(item) && !item.returnTime) return 'Horario por confirmar'
  return [
    item.departureTime ? `Salida ${item.departureTime}` : '',
    item.returnTime ? `Entrada ${item.returnTime}` : '',
  ].filter(Boolean).join(' · ')
}

// Tramo de la banda junto a su nombre («Cruz de guía», «Paso de palio»…). El
// rótulo genérico «Acompañamiento musical» no dice nada nuevo y se omite.
export function musicContextLabel(context = '') {
  const text = String(context || '').trim()
  const folded = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es')
  return /^acompanamiento( musical)?$/.test(folded) ? '' : text
}
