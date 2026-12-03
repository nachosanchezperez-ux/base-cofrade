import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  ANDALUSIAN_PROVINCES,
  calendarFiltersSearch,
  extraordinaryCalendarYear,
  extraordinaryKind,
  matchesCalendarFilters,
  outingImages,
  provinceKey,
  readCalendarFilters,
  temporalWindow,
  territorialScope,
} from '../lib/extraordinary-andalucia.js'
import { extraordinaryDetailHref, isStandaloneExtraordinaryPath } from '../lib/agenda-event-url-policy.js'
import { getOutingTemporalState } from '../lib/outing-temporal-state.js'
import { agendaEventJsonLd } from '../lib/agenda-event-jsonld.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('las ocho provincias andaluzas, con Sevilla primero', () => {
  assert.deepEqual(ANDALUSIAN_PROVINCES.map((item) => item.name), ['Sevilla', 'Cádiz', 'Córdoba', 'Granada', 'Huelva', 'Jaén', 'Málaga', 'Almería'])
  assert.equal(provinceKey('Cádiz'), 'cadiz')
  assert.equal(provinceKey('Badajoz'), '')
})

test('ámbito: capital, provincia de Sevilla o resto de Andalucía', () => {
  assert.equal(territorialScope({ municipality: 'Sevilla', province: 'Sevilla' }), 'capital')
  assert.equal(territorialScope({ municipality: 'Utrera', province: 'Sevilla' }), 'province')
  assert.equal(territorialScope({ municipality: 'Jerez de la Frontera', province: 'Cádiz' }), 'andalucia')
})

test('tipos de acontecimiento para el filtro', () => {
  assert.equal(extraordinaryKind({ outingType: 'Procesión', title: 'Coronación canónica de la Virgen' }), 'coronacion')
  assert.equal(extraordinaryKind({ outingType: 'Traslado' }), 'traslado')
  assert.equal(extraordinaryKind({ outingType: 'Rosario de la Aurora' }), 'rosario')
  assert.equal(extraordinaryKind({ outingType: 'Vía Crucis' }), 'via-crucis')
  assert.equal(extraordinaryKind({ outingType: 'Procesión' }), 'procesion')
  assert.equal(extraordinaryKind({ outingType: 'Otra salida pública' }), 'otra')
})

test('una cita anunciada solo por mes sigue próxima hasta que acaba el mes', () => {
  const window = temporalWindow({ date: '2027-10-01', datePrecision: 'month' })
  assert.deepEqual(window, { date: '2027-10-01', returnDate: '2027-10-31' })
  const state = getOutingTemporalState({ ...window }, new Date('2027-10-20T10:00:00Z'))
  assert.equal(state.isUpcoming, true)
  assert.deepEqual(temporalWindow({ date: '2027-05-09', returnDate: '', datePrecision: 'day' }), { date: '2027-05-09', returnDate: '' })
})

test('imagen: primero la vinculada; si no hay ficha, el nombre en texto', () => {
  assert.deepEqual(outingImages({ linked: [{ name: 'Virgen de la Palma', href: '/imagenes/palma' }], imageText: 'Otra' }), [{ name: 'Virgen de la Palma', href: '/imagenes/palma' }])
  assert.deepEqual(outingImages({ linked: [], imageText: 'Virgen del Rocío; Divino Pastor' }), [{ name: 'Virgen del Rocío', href: '' }, { name: 'Divino Pastor', href: '' }])
  assert.deepEqual(outingImages({}), [])
})

test('filtros en la URL sin páginas nuevas', () => {
  assert.deepEqual(readCalendarFilters('?provincia=cadiz&anio=2027&tipo=coronacion&vista=archivo'), { province: 'cadiz', year: '2027', kind: 'coronacion', view: 'archive' })
  assert.deepEqual(readCalendarFilters('?provincia=madrid&anio=x&tipo=y'), { province: 'andalucia', year: 'all', kind: 'all', view: 'upcoming' })
  assert.equal(calendarFiltersSearch({}), '')
  assert.equal(calendarFiltersSearch({ province: 'sevilla', year: '2027' }), '?provincia=sevilla&anio=2027')
  const cadiz = { provinceKey: 'cadiz', scope: 'province', year: 2027, kind: 'procesion' }
  assert.equal(matchesCalendarFilters(cadiz, { province: 'andalucia' }), true)
  assert.equal(matchesCalendarFilters(cadiz, { province: 'sevilla' }), false)
  assert.equal(matchesCalendarFilters({ provinceKey: 'sevilla', scope: 'capital', year: 2027, kind: 'procesion' }, { province: 'sevilla', sevillaScope: 'province' }), false)
})

test('una salida andaluza sin ficha se comparte con el ancla de su tarjeta', () => {
  const href = extraordinaryDetailHref({ id: 'uuid', slug: 'jerez-salida-extraordinaria-2027' })
  assert.equal(href, '/extraordinarias#jerez-salida-extraordinaria-2027')
  assert.equal(isStandaloneExtraordinaryPath(href), false)
  assert.equal(extraordinaryDetailHref({ id: 'uuid-sin-slug' }), '/extraordinarias#uuid-sin-slug')
})

test('Event de schema.org con la provincia real', () => {
  const event = agendaEventJsonLd({ title: 'Salida extraordinaria', date: '2027-05-09', municipality: 'Jerez de la Frontera', region: 'Cádiz', eventHref: '/extraordinarias#jerez' })
  assert.equal(event.location.address.addressRegion, 'Cádiz')
  assert.equal(agendaEventJsonLd({ title: 'Acto', date: '2027-05-09' }).location.address.addressRegion, 'Sevilla')
})

test('desde diciembre el calendario mira a la temporada siguiente', () => {
  assert.equal(extraordinaryCalendarYear(new Date('2026-12-03T12:00:00Z')), 2027)
  assert.equal(extraordinaryCalendarYear(new Date('2027-03-01T12:00:00Z')), 2027)
  assert.equal(extraordinaryCalendarYear(new Date('2026-11-30T12:00:00Z')), 2026)
})

test('Sevilla sigue siendo el ámbito por defecto de Agenda, portada y Tira', () => {
  const reader = read('lib/supabase/extraordinary-directory.js')
  assert.match(reader, /region = 'sevilla'/)
  assert.match(reader, /baseQuery\.eq\('province', 'Sevilla'\)/)
  assert.match(read('app/extraordinarias/page.js'), /getExtraordinaryDirectory\(\{ region: 'andalucia' \}\)/)
  assert.match(read('lib/supabase/agenda-cofrade.js'), /getExtraordinaryDirectory\(\{ throwOnError: true \}\)/)
  assert.match(read('lib/supabase/home-ephemeris-sources.js'), /\.eq\('province', 'Sevilla'\)/)
})

test('las columnas nuevas son opcionales: el lector degrada sin la migración', () => {
  const reader = read('lib/supabase/extraordinary-directory.js')
  assert.match(reader, /normalizeDatePrecision\(item\.date_precision\)/)
  assert.match(reader, /normalizeConfirmation\(item\.confirmation_status\)/)
  assert.match(reader, /imageText: item\.image_text \|\| ''/)
  assert.doesNotMatch(reader, /select\('[^']*image_text/)
})
