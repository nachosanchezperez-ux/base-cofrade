// Calendario anual de la guía de Cuaresma y vísperas. La fecha de Pascua
// se calcula con el computus gregoriano (Meeus/Jones/Butcher).
import { addAgendaDays } from './municipality-temporal.js'

export function easterSunday(year) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  const month = Math.floor(n / 31)
  const day = (n % 31) + 1
  return [year, String(month).padStart(2,'0'), String(day).padStart(2,'0')].join('-')
}

export function cuaresmaSeason(today = '') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return null
  let year = Number(today.slice(0, 4))
  let easter = easterSunday(year)
  if (today > addAgendaDays(easter, -8)) {
    year += 1
    easter = easterSunday(year)
  }
  const start = addAgendaDays(easter, -46)
  // Guía pre-Semana Santa: hasta el Sábado de Pasión, inclusive.
  const end = addAgendaDays(easter, -8)
  return { year, start, end, visible: today >= `${year - 1}-11-01` && today <= end }
}
