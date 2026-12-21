import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  bandSlugOf,
  brotherhoodSlugOf,
  buildMiHiloAgenda,
  groupMiHiloAgenda,
  matchMiHiloAgenda,
  matchMiHiloUpdates,
  miHiloAgendaEntry,
  miHiloFollowCount,
  miHiloSuggestions,
  municipalitySlugOf,
  miHiloReturnBucket,
  MI_HILO_LAST_OPEN_KEY,
} from '../lib/mi-hilo.js'
import {
  FOLLOWED_MUNICIPALITIES_STORAGE_KEY,
  followedMunicipalitiesServerSnapshot,
  normalizeFollowedMunicipalities,
  toggleFollowedMunicipality,
} from '../lib/followed-municipalities.js'
import { FOLLOWED_STORAGE_KEY } from '../lib/followed-brotherhoods.js'
import { FOLLOWED_BANDS_STORAGE_KEY } from '../lib/followed-bands.js'
import { buildPlatformUpdates } from '../lib/platform-updates.js'
import { MENU_GROUPS } from '../lib/site-navigation.js'
import { activeTab, TAB_ITEMS } from '../lib/tab-bar.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// Lunes 14/12/2026, 10:00 en Madrid.
const NOW = new Date('2026-12-14T09:00:00Z')
const TODAY = '2026-12-14'

const besamanos = {
  key: 'devotions:1', id: 1, category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos de la Esperanza',
  date: '2026-12-13', endDate: '2026-12-15', isUpcoming: true, municipality: 'Sevilla',
  organizer: 'La Macarena', organizerHref: '/hermandades/la-macarena', timeText: '09:00–21:00',
}
const concierto = {
  key: 'concerts:2', id: 2, category: 'concerts', categoryLabel: 'Concierto', title: 'Concierto de Navidad',
  date: '2026-12-19', startTime: '20:30', isUpcoming: true, municipality: 'Utrera',
  organizer: 'Banda de Utrera', organizerHref: '/bandas/banda-de-utrera',
  bands: [{ name: 'Banda de Utrera', href: '/bandas/banda-de-utrera' }],
  relatedBrotherhoodName: 'La Macarena', relatedBrotherhoodHref: '/hermandades/la-macarena',
}
const procesion = {
  key: 'processions:3', id: 3, category: 'processions', categoryLabel: 'Procesión extraordinaria', title: 'Salida extraordinaria',
  date: '2027-01-10', startTime: '17:00', isUpcoming: true, isExtraordinary: true, municipality: 'Carmona',
  organizer: 'Hermandad de Carmona', organizerHref: '/hermandades/carmona-x',
  music: [{ name: 'Banda de Utrera', href: '/bandas/banda-de-utrera' }, { name: 'Sin ficha', href: '' }],
}
const cancelado = { ...procesion, key: 'processions:4', id: 4, isCancelled: true }
const pasado = { ...concierto, key: 'concerts:5', id: 5, date: '2026-12-14', startTime: '07:00', endTime: '08:00' }
const lejano = { ...concierto, key: 'concerts:6', id: 6, date: '2027-09-01' }
const igualá = {
  id: 9, title: 'Igualá del paso de palio', eventTypeLabel: 'Igualá', date: '2026-12-15', startTime: '21:00',
  isUpcoming: true, brotherhoodName: 'La Macarena', brotherhoodHref: '/hermandades/la-macarena', municipality: 'Sevilla',
  detailHref: '/igualas-y-ensayos/iguala-macarena',
}

const entries = buildMiHiloAgenda({ agendaItems: [besamanos, concierto, procesion, cancelado, pasado, lejano, concierto], crewEvents: [igualá], today: TODAY, now: NOW })

test('los identificadores canónicos salen de las rutas de las fichas', () => {
  assert.equal(brotherhoodSlugOf('/hermandades/la-macarena#cultos'), 'la-macarena')
  assert.equal(bandSlugOf('/bandas/banda-de-utrera'), 'banda-de-utrera')
  assert.equal(municipalitySlugOf('/agenda-cofrade/localidad/sevilla-capital'), 'sevilla-capital')
  assert.equal(brotherhoodSlugOf('https://otra.web/hermandades/x'), '')
})

test('la agenda de Mi Hilo: sin cancelados, terminados, duplicados ni citas más allá del horizonte', () => {
  assert.deepEqual(entries.map((entry) => entry.key), ['devotions:1', 'crew:9', 'concerts:2', 'processions:3'])
  const concert = entries.find((entry) => entry.key === 'concerts:2')
  assert.deepEqual(concert.entities.map((entity) => `${entity.type}:${entity.slug}`), ['brotherhood:la-macarena', 'band:banda-de-utrera'])
  assert.equal(concert.municipalitySlug, 'utrera')
  assert.equal(entries[0].municipalitySlug, 'sevilla-capital')
  const extraordinary = entries.find((entry) => entry.key === 'processions:3')
  assert.equal(extraordinary.extraordinary, true)
  assert.deepEqual(extraordinary.entities.map((entity) => entity.slug), ['carmona-x', 'banda-de-utrera'], 'solo bandas con ficha')
})

test('no se inventan relaciones: un acto sin fichas enlazadas solo cuenta por su localidad', () => {
  const entry = miHiloAgendaEntry({ key: 'devotions:7', category: 'devotions', title: 'Culto', date: '2026-12-20', organizer: 'Parroquia', organizerHref: '/agenda-cofrade', municipality: 'Lebrija' })
  assert.equal(entry.entities, undefined)
  assert.equal(entry.municipalitySlug, 'lebrija')
})

test('cada cita aparece una vez aunque coincida con varias entidades seguidas, con todos sus motivos', () => {
  const follows = {
    brotherhoods: [{ slug: 'la-macarena', name: 'La Macarena' }],
    bands: [{ slug: 'banda-de-utrera', name: 'Banda de Utrera' }],
    municipalities: [{ slug: 'utrera', name: 'Utrera' }],
  }
  const matched = matchMiHiloAgenda([...entries, ...entries], follows, NOW)
  assert.equal(new Set(matched.map((entry) => entry.key)).size, matched.length)
  const concert = matched.find((entry) => entry.key === 'concerts:2')
  assert.deepEqual(concert.reasons.map((reason) => reason.type), ['brotherhood', 'band', 'municipality'])
  assert.equal(miHiloFollowCount(follows), 3)
})

test('sin nada seguido no aparece ninguna cita', () => {
  assert.deepEqual(matchMiHiloAgenda(entries, {}, NOW), [])
})

test('Hoy, Mañana, Fin de semana y Próximas: un besamanos que sigue abierto cuenta como de hoy', () => {
  const follows = { brotherhoods: [{ slug: 'la-macarena', name: 'La Macarena' }], bands: [{ slug: 'banda-de-utrera', name: 'Banda de Utrera' }] }
  const groups = groupMiHiloAgenda(matchMiHiloAgenda(entries, follows, NOW), TODAY)
  const byKey = Object.fromEntries(groups.map((group) => [group.key, group.items.map((entry) => entry.key)]))
  assert.deepEqual(groups.map((group) => group.label), ['Hoy', 'Mañana', 'Este fin de semana', 'Próximas citas'])
  assert.deepEqual(byKey.today, ['devotions:1'])
  assert.deepEqual(byKey.tomorrow, ['crew:9'])
  assert.deepEqual(byKey.weekend, ['concerts:2'])
  assert.deepEqual(byKey.upcoming, ['processions:3'])
  assert.equal(groups[0].items[0].effectiveDate, TODAY)
})

test('el sábado, el fin de semana no repite lo que ya es hoy o mañana', () => {
  const saturday = [{ key: 'a', date: '2026-12-19', reasons: [{}] }, { key: 'b', date: '2026-12-20', reasons: [{}] }]
  const groups = groupMiHiloAgenda(saturday, '2026-12-19')
  assert.deepEqual(groups.map((group) => group.items.length), [1, 1, 0, 0])
})

test('las novedades se cruzan por su marca o por la ficha a la que enlazan', () => {
  const updates = [
    { id: 'a', title: 'Cambio musical', href: '/semana-santa/2027/cambios-musicales#cambio-1', follow: { brotherhood: 'la-macarena', band: 'banda-de-utrera', municipality: 'sevilla-capital' } },
    { id: 'b', title: 'Nueva marcha', href: '/hermandades/la-macarena#musica' },
    { id: 'c', title: 'Otra cosa', href: '/marchas/x' },
  ]
  const matched = matchMiHiloUpdates(updates, { brotherhoods: [{ slug: 'la-macarena', name: 'La Macarena' }] })
  assert.deepEqual(matched.map((update) => update.id), ['a', 'b'])
  assert.equal(matched[0].reasons.length, 1, 'la misma Hermandad no se repite como motivo')
})

test('los cambios musicales llevan la marca de Hermandad, banda y localidad', () => {
  const [update] = buildPlatformUpdates({
    musicChanges: [{
      id: 'c1', status: 'published', year: 2027, newBandName: 'Banda de Utrera', newBandSlug: 'banda-de-utrera',
      brotherhoodName: 'La Macarena', brotherhoodSlug: 'la-macarena', municipality: 'Sevilla', day: 'Madrugada',
      createdAt: '2026-12-10T10:00:00Z',
    }],
    now: NOW,
  })
  assert.deepEqual(update.follow, { brotherhood: 'la-macarena', band: 'banda-de-utrera', municipality: 'sevilla-capital' })
})

test('sugerencias del estado vacío: solo entidades con ficha y citas próximas', () => {
  const suggestions = miHiloSuggestions(entries, { today: TODAY })
  assert.equal(suggestions.brotherhoods[0].slug, 'la-macarena')
  assert.ok(!suggestions.brotherhoods.some((item) => item.slug === 'carmona-x'), 'fuera de las dos próximas semanas')
  assert.equal(suggestions.municipalities[0].name, 'Sevilla capital')
})

test('seguir localidad: slug canónico de la guía municipal, sin duplicados', () => {
  const one = toggleFollowedMunicipality([], { slug: 'sevilla', name: 'Sevilla capital' })
  assert.deepEqual(one, [{ slug: 'sevilla-capital', name: 'Sevilla capital', municipality: '' }])
  assert.deepEqual(toggleFollowedMunicipality(one, { slug: 'sevilla-capital' }), [])
  assert.deepEqual(normalizeFollowedMunicipalities([{ slug: 'sevilla' }, { slug: 'sevilla-capital' }]).map((item) => item.slug), ['sevilla-capital'])
  assert.deepEqual(followedMunicipalitiesServerSnapshot(), [])
})

test('Mi Hilo reutiliza los favoritos guardados: mismas claves, sin migración', () => {
  assert.equal(FOLLOWED_STORAGE_KEY, 'hc:mis-hermandades:v1')
  assert.equal(FOLLOWED_BANDS_STORAGE_KEY, 'hc:mis-bandas:v1')
  assert.equal(FOLLOWED_MUNICIPALITIES_STORAGE_KEY, 'hc:mis-localidades:v1')
  const component = read('components/MiHilo.js')
  assert.match(component, /useFollowedBrotherhoods\(\)/)
  assert.match(component, /useFollowedBands\(\)/)
  // El Programa de Mano sigue escribiendo en el mismo almacén.
  assert.match(read('components/HolyWeekProgramme.js'), /writeFollowed\(toggleFollowed\(followed, brotherhood\)\)/)
})

test('la página no se indexa, no hace consultas nuevas y no pide registro', () => {
  const page = read('app/mi-hilo/page.js')
  assert.match(page, /robots: \{ index: false, follow: true \}/)
  assert.match(page, /await connection\(\)/)
  assert.doesNotMatch(page, /from\('|createClient|auth/)
  assert.match(page, /getAgendaCofrade\(\)/)
  assert.match(page, /getCrewEventDirectory\(\)/)
  assert.match(page, /getPublicPlatformUpdates\(PLATFORM_UPDATES_EXTENDED_LIMIT\)/)
})

test('analítica con consentimiento y sin nombres en las aperturas', () => {
  const component = read('components/MiHilo.js')
  for (const event of ['mi_hilo_open', 'mi_hilo_agenda_view', 'mi_hilo_entity_click']) assert.match(component, new RegExp(`'${event}'`))
  assert.match(read('components/useFollowedMunicipalities.js'), /'follow_municipality'/)
  assert.match(read('components/HolyWeekProgramme.js'), /placement: 'programa_de_mano'/)
})

test('accesos: menú y pestaña propia en la barra inferior (propuesta 15/12/2026)', () => {
  const agenda = MENU_GROUPS.find((group) => group.id === 'agenda').sections[0].links.map(([href]) => href)
  assert.ok(agenda.includes('/mi-hilo'))
  assert.deepEqual(TAB_ITEMS.map((item) => item.key), ['inicio', 'agenda', 'semana-santa', 'musica', 'mi-hilo'])
  assert.equal(activeTab('/mi-hilo'), 'mi-hilo')
  // Extraordinarias conserva su grupo del menú.
  assert.ok(MENU_GROUPS.some((group) => group.id === 'extraordinarias'))
  assert.match(read('components/MunicipalityAgendaHub.js'), /<FollowMunicipalityButton slug=\{hub\.slug\}/)
})

test('retorno a Mi Hilo por tramos, guardando solo la fecha de la última apertura', () => {
  assert.equal(MI_HILO_LAST_OPEN_KEY, 'hc:mi-hilo:ultima-apertura:v1')
  assert.equal(miHiloReturnBucket('', '2026-12-15'), 'primera')
  assert.equal(miHiloReturnBucket('2026-12-15', '2026-12-15'), 'mismo_dia')
  assert.equal(miHiloReturnBucket('2026-12-14', '2026-12-15'), '1_7_dias')
  assert.equal(miHiloReturnBucket('2026-12-08', '2026-12-15'), '1_7_dias')
  assert.equal(miHiloReturnBucket('2026-12-07', '2026-12-15'), '8_30_dias')
  assert.equal(miHiloReturnBucket('2026-11-14', '2026-12-15'), 'mas_30_dias')
  // Fechas imposibles o futuras: como una primera apertura.
  assert.equal(miHiloReturnBucket('2027-01-01', '2026-12-15'), 'primera')
  assert.equal(miHiloReturnBucket('basura', '2026-12-15'), 'primera')
  assert.equal(miHiloReturnBucket('2026-12-14', ''), '')
  assert.match(read('components/MiHilo.js'), /return_bucket: miHiloReturnBucket\(lastOpen, today\)/)
})

test('el botón activo sobre fondo claro (Agenda, guía municipal) se ve en granate', () => {
  assert.match(read('components/FollowBrotherhoodButton.module.css'), /\.compact \.active \{ border-color: #9f1730; background: #9f1730; color: #fff; \}/)
})

test('Mi Hilo pide 40 novedades; la campana y la portada siguen con 10', () => {
  const page = readFileSync(new URL('../app/mi-hilo/page.js', import.meta.url), 'utf8')
  assert.match(page, /getPublicPlatformUpdates\(PLATFORM_UPDATES_EXTENDED_LIMIT\)/)
  const api = readFileSync(new URL('../app/api/novedades/route.js', import.meta.url), 'utf8')
  assert.match(api, /getPublicPlatformUpdates\(\)/)
  const loader = readFileSync(new URL('../lib/supabase/platform-updates.js', import.meta.url), 'utf8')
  assert.match(loader, /hilo-cofrade-platform-updates-v6-mi-hilo-40/)
})
