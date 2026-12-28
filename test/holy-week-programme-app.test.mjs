import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  ALL_PROVINCE,
  blockStatusLabel,
  clientProgrammeDays,
  dayBands,
  dayBandsHeading,
  referenceMusicPeriods,
  dayShareUrl,
  filterItems,
  filterOptions,
  isProgrammeOutingType,
  itemSearchMatch,
  itemShareText,
  itemShareUrl,
  itemsForMunicipality,
  municipalityFacets,
  relatedProgrammeItems,
  pairProvinceOutings,
  programmeDayIdForOuting,
  programmeSchedule,
  shiftIsoDate,
  timesStatus,
  whatsAppUrl,
} from '../lib/holy-week-programme-app.js'
import { PROGRAMME_DAYS, pickYearOuting } from '../lib/holy-week-programme.js'
import { programmeDayJsonLd } from '../lib/holy-week-programme-jsonld.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ROUTE_2026 = 'Capilla de la Piedad → Adriano → Reyes Católicos → Carrera Oficial → Catedral → Arfe → Adriano'

// ─── Horario campo a campo ─────────────────────────────────────────────────

test('una salida de 2027 solo con la fecha no borra el horario ni el recorrido de 2026', () => {
  // Caso real de producción (07/12/2026): 2027 «confirmada» sin hora ni recorrido.
  const current = { outing_date: '2027-03-24', departure_time: null, return_time: null, route_summary: null, confirmation_status: 'confirmed' }
  const reference = { outing_date: '2026-04-01', departure_time: '17:10:00', return_time: '01:30:00', route_summary: ROUTE_2026 }
  const schedule = programmeSchedule({ current, reference })
  assert.equal(schedule.departure, '17:10')
  assert.equal(schedule.arrival, '01:30')
  assert.equal(schedule.timesSource, 'hilo')
  assert.equal(schedule.year, 2026)
  assert.equal(schedule.routeSource, 'hilo')
  assert.ok(schedule.routePoints.length >= 4)
  assert.equal(schedule.dateConfirmed, true)
  assert.equal(timesStatus({ ...schedule }).label, 'Ref. 2026')
})

test('el horario de 2027 manda cuando está publicado, y el recorrido por su lado', () => {
  const current = { outing_date: '2027-03-28', departure_time: '08:30:00', return_time: '16:30:00', route_summary: null }
  const reference = { outing_date: '2026-04-05', departure_time: '08:15:00', return_time: '16:30:00', route_summary: ROUTE_2026 }
  const schedule = programmeSchedule({ current, reference })
  assert.equal(schedule.departure, '08:30')
  assert.equal(schedule.timesSource, 'oficial')
  assert.equal(schedule.year, 2027)
  // Sin recorrido de 2027: el de 2026, rotulado como referencia.
  assert.equal(schedule.routeSource, 'hilo')
  assert.equal(blockStatusLabel(schedule, 'times'), 'Oficial 2027')
  assert.equal(blockStatusLabel(schedule, 'route'), 'Referencia 2026')
  assert.equal(timesStatus(schedule).tone, 'oficial')
})

test('la nómina del Consejo de 2026 sigue siendo referencia, nunca oficial de 2027', () => {
  const current = { outing_date: '2027-03-19', departure_time: null, confirmation_status: 'confirmed' }
  const schedule = programmeSchedule({ current, reference: null, consejoTimes: ['17:00', '02:00'] })
  assert.equal(schedule.timesSource, 'consejo')
  assert.equal(schedule.year, 2026)
  assert.equal(blockStatusLabel(schedule, 'times'), 'Consejo · 2026')
  assert.equal(timesStatus(schedule).tone, 'referencia')
})

test('sin hora conocida no se inventa', () => {
  const schedule = programmeSchedule({ current: { outing_date: '2027-03-25' } })
  assert.equal(schedule.departure, '')
  assert.equal(timesStatus(schedule).label, 'Hora por confirmar')
})

test('pickYearOuting separa la salida de 2027 de la de 2026', () => {
  const outings = [
    { brotherhood_entity_id: 'a', outing_date: '2026-04-01', departure_time: '17:10:00' },
    { brotherhood_entity_id: 'a', outing_date: '2027-03-24', departure_time: null },
  ]
  assert.equal(pickYearOuting(outings, 'a', 2027).outing_date, '2027-03-24')
  assert.equal(pickYearOuting(outings, 'a', 2026).outing_date, '2026-04-01')
  assert.equal(pickYearOuting(outings, 'b', 2026), null)
})

// ─── Provincia: jornada de cada salida ─────────────────────────────────────

test('2026 se traslada a la misma jornada de 2027 (357 días, mismo día de la semana)', () => {
  assert.equal(shiftIsoDate('2026-03-27', 357), '2027-03-19')
  assert.equal(shiftIsoDate('2026-04-05', 357), '2027-03-28')
  assert.equal(programmeDayIdForOuting({ outing_date: '2026-03-29', outing_type: 'Estación de Penitencia' }), 'domingo-de-ramos')
  assert.equal(programmeDayIdForOuting({ outing_date: '2026-04-02', outing_type: 'Estación de Penitencia' }), 'jueves-santo')
  assert.equal(programmeDayIdForOuting({ outing_date: '2027-03-25', outing_type: 'Jueves Santo' }), 'jueves-santo')
  assert.equal(programmeDayIdForOuting({ outing_date: '2025-04-17' }), '')
})

test('el viernes se reparte entre Madrugada y Viernes Santo por tipo u hora', () => {
  assert.equal(programmeDayIdForOuting({ outing_date: '2026-04-03', outing_type: 'Estación de Penitencia', departure_time: '01:30:00' }), 'madrugada')
  assert.equal(programmeDayIdForOuting({ outing_date: '2026-04-03', outing_type: 'Estación de Penitencia', departure_time: '19:00:00' }), 'viernes-santo')
  assert.equal(programmeDayIdForOuting({ outing_date: '2027-03-26', outing_type: 'Madrugá' }), 'madrugada')
  assert.equal(programmeDayIdForOuting({ outing_date: '2027-03-26', outing_type: 'Viernes Santo' }), 'viernes-santo')
  // Sin hora ni tipo: no se decide aquí.
  assert.equal(programmeDayIdForOuting({ outing_date: '2027-03-26', outing_type: 'Estación de Penitencia' }), '')
})

test('solo salidas de Semana Santa: sin vía crucis; gloria y sacramental, el Domingo de Resurrección', () => {
  assert.equal(isProgrammeOutingType('Estación de Penitencia', 'jueves-santo'), true)
  assert.equal(isProgrammeOutingType('Salida procesional', 'viernes-santo'), true)
  assert.equal(isProgrammeOutingType('Vía Crucis', 'lunes-santo'), false)
  assert.equal(isProgrammeOutingType('Procesión de Gloria', 'jueves-santo'), false)
  assert.equal(isProgrammeOutingType('Procesión de Gloria', 'domingo-de-resurreccion'), true)
  assert.equal(isProgrammeOutingType('Procesión sacramental', 'domingo-de-resurreccion'), true)
  assert.equal(isProgrammeOutingType('', 'jueves-santo'), false)
})

test('cada referencia de 2026 se empareja con la salida de 2027 de su jornada', () => {
  const pairs = pairProvinceOutings([
    { id: 'r1', outing_date: '2026-03-29', outing_type: 'Estación de Penitencia', departure_time: '17:30:00' },
    { id: 'r2', outing_date: '2026-04-03', outing_type: 'Estación de Penitencia', departure_time: '13:00:00' },
    { id: 'c1', outing_date: '2027-03-21', outing_type: 'Estación de Penitencia', departure_time: null },
    // Viernes sin hora: toma la jornada de su referencia del viernes.
    { id: 'c2', outing_date: '2027-03-26', outing_type: 'Estación de Penitencia', departure_time: null },
    { id: 'v', outing_date: '2026-03-30', outing_type: 'Vía Crucis' },
  ])
  assert.deepEqual(pairs.map((pair) => [pair.dayId, pair.reference?.id || null, pair.current?.id || null]), [
    ['viernes-santo', 'r2', 'c2'],
    ['domingo-de-ramos', 'r1', 'c1'],
  ])
})

test('un viernes sin hora ni tipo va al Viernes Santo marcado como jornada por confirmar', () => {
  const [pair] = pairProvinceOutings([{ id: 'c', outing_date: '2027-03-26', outing_type: 'Estación de Penitencia' }])
  assert.equal(pair.dayId, 'viernes-santo')
  assert.equal(pair.uncertainDay, true)
})

// ─── Municipios y filtros ──────────────────────────────────────────────────

const day = {
  id: 'jueves-santo',
  name: 'Jueves Santo',
  items: [
    { key: 'negritos', slug: 'negritos', name: 'Los Negritos', neighborhood: 'San Roque', scope: 'capital', bandNames: ['Banda A'], streets: ['Recaredo'], departure: '19:00', timesSource: 'hilo' },
    { key: 'valle', slug: 'valle', name: 'El Valle', neighborhood: 'Encarnación-Regina', scope: 'capital', bandNames: [], streets: [] },
  ],
  provinceItems: [
    { key: 'a', slug: 'a', name: 'Amargura', scope: 'provincia', municipality: 'Alcalá de Guadaíra', municipalitySlug: 'alcala-de-guadaira', bandNames: ['Banda B'], streets: [] },
    { key: 'e1', slug: 'e1', name: 'Sin Soga', scope: 'provincia', municipality: 'Écija', municipalitySlug: 'ecija', bandNames: [], streets: ['Plaza de España'] },
    { key: 'e2', slug: 'e2', name: 'La Piedad', scope: 'provincia', municipality: 'Écija', municipalitySlug: 'ecija', bandNames: [], streets: [] },
  ],
}

test('municipios de la jornada: Sevilla, la provincia y cada pueblo con su número', () => {
  const facets = municipalityFacets(day)
  assert.deepEqual(facets.capital, { slug: 'sevilla', name: 'Sevilla', count: 2 })
  assert.deepEqual(facets.province.map((entry) => [entry.slug, entry.count]), [['alcala-de-guadaira', 1], ['ecija', 2]])
  assert.equal(facets.provinceCount, 3)
  assert.equal(itemsForMunicipality(day, 'sevilla').length, 2)
  assert.equal(itemsForMunicipality(day, ALL_PROVINCE).length, 3)
  assert.deepEqual(itemsForMunicipality(day, 'ecija').map((item) => item.key), ['e1', 'e2'])
})

test('filtros por barrio y por banda', () => {
  const options = filterOptions(day.items)
  assert.deepEqual(options.neighborhoods, ['Encarnación-Regina', 'San Roque'])
  assert.deepEqual(options.bands, ['Banda A'])
  assert.deepEqual(filterItems(day.items, { neighborhood: 'San Roque' }).map((item) => item.key), ['negritos'])
  assert.deepEqual(filterItems(day.items, { band: 'Banda A' }).map((item) => item.key), ['negritos'])
  assert.equal(filterItems(day.items, {}).length, 2)
})

test('el buscador encuentra hermandad, pueblo, barrio, banda y calle', () => {
  assert.equal(itemSearchMatch(day.items[0], 'negritos'), 'Hermandad')
  assert.equal(itemSearchMatch(day.items[0], 'san roque'), 'Barrio · San Roque')
  assert.equal(itemSearchMatch(day.items[0], 'banda a'), 'Banda A')
  assert.match(itemSearchMatch(day.items[0], 'recaredo'), /^Pasa por Recaredo · sale a las 19:00/)
  assert.equal(itemSearchMatch(day.provinceItems[1], 'ecija'), 'Écija')
  assert.equal(itemSearchMatch(day.provinceItems[0], 'amargura'), 'Hermandad · Alcalá de Guadaíra')
  assert.equal(itemSearchMatch(day.items[1], 'zzz'), '')
})

// ─── Peso: solo la jornada de la página viaja completa ─────────────────────

test('el resto de la semana viaja sin cortejo, fotos ni recorrido', () => {
  const full = { key: 'x', slug: 'x', name: 'X', cortejo: [{ bands: [{ name: 'B' }], photo: { src: 'p' } }], legs: [{ points: ['Calle'] }], photo: { src: 'p' }, origin: 'Iglesia' }
  const days = [
    { id: 'jueves-santo', items: [full], provinceItems: [] },
    { id: 'madrugada', items: [full], provinceItems: [{ ...full, scope: 'provincia', municipality: 'Écija', municipalitySlug: 'ecija' }] },
  ]
  const [active, other] = clientProgrammeDays(days, 'jueves-santo')
  assert.equal(active.slim, false)
  assert.ok(active.items[0].cortejo)
  assert.deepEqual(active.items[0].bandNames, ['B'])
  assert.equal(other.slim, true)
  assert.equal(other.items[0].cortejo, undefined)
  assert.equal(other.items[0].photo, undefined)
  assert.deepEqual(other.items[0].bandNames, ['B'])
  assert.deepEqual(other.items[0].streets, ['Calle'])
  assert.equal(other.provinceItems[0].municipalitySlug, 'ecija')
  // Sin campos vacíos y sin calles de la provincia fuera de su jornada.
  assert.equal(other.provinceItems[0].streets, undefined)
  assert.equal('parentName' in other.items[0], false)
  assert.equal(other.items[0].scope, undefined)
})

// ─── Compartir ─────────────────────────────────────────────────────────────

test('enlaces directos para compartir jornada y hermandad, también por WhatsApp', () => {
  assert.equal(dayShareUrl('jueves-santo'), 'https://hilocofrade.es/semana-santa-sevilla-2027/jueves-santo')
  assert.equal(dayShareUrl('jueves-santo', 'ecija'), 'https://hilocofrade.es/semana-santa-sevilla-2027/jueves-santo?municipio=ecija')
  assert.equal(itemShareUrl('jueves-santo', day.items[0]), 'https://hilocofrade.es/semana-santa-sevilla-2027/jueves-santo#jueves-santo--negritos')
  assert.equal(itemShareUrl('jueves-santo', day.provinceItems[1]), 'https://hilocofrade.es/semana-santa-sevilla-2027/jueves-santo?municipio=ecija#jueves-santo--e1')
  assert.equal(itemShareText(day, day.items[0]), 'Los Negritos · Jueves Santo 2027, salida a las 19:00 (referencia 2026)')
  assert.equal(itemShareText(day, { ...day.items[0], timesSource: 'oficial' }), 'Los Negritos · Jueves Santo 2027, salida a las 19:00')
  assert.equal(itemShareText(day, day.provinceItems[1]), 'Sin Soga (Écija) · Jueves Santo 2027')
  const wa = whatsAppUrl('Texto', 'https://hilocofrade.es/x')
  assert.ok(wa.startsWith('https://wa.me/?text='))
  assert.equal(decodeURIComponent(wa.split('text=')[1]), 'Texto\nhttps://hilocofrade.es/x')
})

// ─── Contrato de la interfaz ───────────────────────────────────────────────

test('la interfaz: municipios, filtros, foto del paso, WhatsApp y Mi programa sin registro', () => {
  const component = read('components/HolyWeekProgramme.js')
  assert.match(component, /role="group" aria-label="Municipio"/)
  assert.match(component, /aria-pressed=\{municipality === CAPITAL_MUNICIPALITY\.slug\}/)
  assert.match(component, /<span>Barrio<\/span>/)
  assert.match(component, /<span>Banda<\/span>/)
  assert.match(component, /href=\{whatsAppUrl\(text, url\)\}/)
  assert.match(component, /<StepPhoto photo=\{item\.photo\}/)
  assert.match(component, /<StepPhoto photo=\{step\.photo\}/)
  assert.match(component, /sin registro/)
  assert.match(component, /followed-brotherhoods/)
  // Sevilla capital es la vista que se pinta en el servidor (SEO intacto).
  assert.match(component, /useState\(CAPITAL_MUNICIPALITY\.slug\)/)
  const shell = read('app/semana-santa-sevilla-2027/ProgrammeShell.js')
  assert.match(shell, /clientProgrammeDays\(days, activeDayId\)/)
})

test('SEO local: la página de la jornada publica también los Event de la provincia', () => {
  const page = read('app/semana-santa-sevilla-2027/[jornada]/page.js')
  assert.match(page, /programmeDayJsonLd\(day, day\.items, day\.provinceItems\)/)
  // Y sus enlaces van en el HTML aunque el pueblo no esté elegido.
  const component = read('components/HolyWeekProgramme.js')
  assert.match(component, /hidden=\{!group\.inView\}/)
  assert.match(component, /Semana Santa de \$\{group\.name\}/)
})

test('Event de la provincia: su pueblo en nombre y dirección; referencia 2026 honesta', () => {
  const day = PROGRAMME_DAYS.find((entry) => entry.id === 'jueves-santo')
  const item = { key: 'hermandad-confalon-ecija', name: 'Confalón', sentenceName: 'la Hermandad del Confalón', scope: 'provincia', municipality: 'Écija', municipalitySlug: 'ecija', departure: '19:15', arrival: '00:30', timesSource: 'hilo', href: '/hermandades/hermandad-confalon-ecija', origin: 'Iglesia de la Victoria' }
  const graph = programmeDayJsonLd(day, [], [item, { ...item, key: 'dudosa', uncertainDay: true }])['@graph']
  const events = graph.filter((node) => node['@type'] === 'Event')
  assert.equal(events.length, 1)
  const [event] = events
  assert.equal(event.name, 'Estación de penitencia de la Hermandad del Confalón · Jueves Santo 2027 en Écija')
  assert.equal(event.location.address.addressLocality, 'Écija')
  assert.equal(event.startDate, '2027-03-25')
  assert.match(event.description, /^Semana Santa de Écija 2027: Jueves Santo\./)
  assert.match(event.description, /Referencia 2026: salida a las 19:15 y entrada a las 00:30\./)
  assert.doesNotMatch(event.description, /Consejo|Carrera Oficial/)
  assert.equal(event.url, 'https://hilocofrade.es/semana-santa-sevilla-2027/jueves-santo#jueves-santo--hermandad-confalon-ecija')
  const list = graph.find((node) => node['@id']?.endsWith('#provincia'))
  assert.equal(list.numberOfItems, 1)
  assert.equal(list.itemListElement[0].name, 'Confalón (Écija)')
  // Oficial de 2027 en la provincia: hora en startDate.
  const official = programmeDayJsonLd(day, [], [{ ...item, timesSource: 'oficial' }])['@graph'].find((node) => node['@type'] === 'Event')
  assert.equal(official.startDate, '2027-03-25T19:15:00+01:00')
  assert.match(official.description, /Horario oficial de 2027/)
})

test('la capital sigue igual: Sevilla en la dirección y sin lista de provincia si no hay pueblos', () => {
  const day = PROGRAMME_DAYS.find((entry) => entry.id === 'jueves-santo')
  const graph = programmeDayJsonLd(day, [{ key: 'x', name: 'X', href: '/hermandades/x', timesSource: 'hilo', departure: '19:00' }])['@graph']
  assert.equal(graph.filter((node) => node['@type'] === 'ItemList').length, 1)
  assert.equal(graph.find((node) => node['@type'] === 'Event').location.address.addressLocality, 'Sevilla')
})

test('PROGRAMME_DAYS: Madrugada y Viernes Santo comparten fecha', () => {
  assert.equal(PROGRAMME_DAYS.filter((entry) => entry.date === '2027-03-26').length, 2)
})

// 08/12/2026: al fusionar los escudos (#1485) con el modo aplicación, la foto
// del paso se quedó sin su import y la jornada daba 500. Cada componente JSX
// usado en el programa tiene que estar importado.
test('cada componente usado en el programa de mano está importado', () => {
  for (const file of ['components/HolyWeekProgramme.js', 'app/semana-santa-sevilla-2027/ProgrammeShell.js', 'components/FramedCrest.js']) {
    const source = read(file)
    const used = new Set([...source.matchAll(/<([A-Z][A-Za-z0-9]*)[\s/>]/g)].map((match) => match[1]))
    const declared = new Set([
      ...[...source.matchAll(/^import\s+([A-Z][A-Za-z0-9]*)/gm)].map((match) => match[1]),
      ...[...source.matchAll(/^import\s+\{([^}]*)\}/gm)].flatMap((match) => match[1].split(',').map((name) => name.trim().split(/\s+as\s+/).pop())),
      ...[...source.matchAll(/^(?:export\s+)?(?:default\s+)?function\s+([A-Z][A-Za-z0-9]*)/gm)].map((match) => match[1]),
    ])
    for (const name of used) assert.ok(declared.has(name), `${file}: <${name}> sin importar ni declarar`)
  }
})

// ─── Escudo y hábitos de los nazarenos (08/12/2026) ────────────────────────
// Decisión de Nacho: el programa coge directamente los hábitos subidos a la
// ficha (su imagen), sin textos generados ni colocación por paso.

test('los hábitos son los subidos a la ficha: su imagen y su cromo', async () => {
  const { programmeHabits } = await import('../lib/holy-week-programme-app.js')
  const rows = [
    { id: 'h1', name: 'Cortejo del Cristo', image_path: 'https://example.org/cristo.png', image_alt: 'Nazareno del Cristo' },
    { id: 'h2', name: 'Cortejo del paso de palio', image_path: 'https://example.org/palio.png' },
    { id: 'h3', name: 'Hábito de penitente', image_path: '' },
  ]
  const habits = programmeHabits({ rows, slug: 'la-x' })
  assert.deepEqual(habits.map((habit) => habit.id), ['h1', 'h2'])
  assert.deepEqual(habits.map((habit) => habit.name), ['Cristo', 'Palio'])
  assert.equal(habits[0].href, '/hermandades/la-x#tunica-h1')
  assert.equal(habits[0].imagenAlt, 'Nazareno del Cristo')
  assert.equal(habits[0].summary, undefined)
})

test('nombres de hábito: uno genérico va sin rótulo; las variantes con el suyo', async () => {
  const { programmeHabits } = await import('../lib/holy-week-programme-app.js')
  const rows = [
    { id: 'a', name: 'Hábito de nazareno', image_path: 'x' },
    { id: 'b', name: 'De manigüetero', image_path: 'y' },
    { id: 'c', name: 'Hábito de nazareno con capa', image_path: 'z' },
  ]
  assert.deepEqual(programmeHabits({ rows, slug: 's' }).map((habit) => habit.name), ['', 'Manigüetero', 'Con capa'])
  assert.deepEqual(programmeHabits({ rows: [], slug: 's' }), [])
})

test('la interfaz: escudo a la ficha y cada hábito subido a su cromo, sin textos', () => {
  const component = read('components/HolyWeekProgramme.js')
  assert.match(component, /aria-label=\{`Escudo de \$\{item\.name\}: ver su ficha`\}/)
  assert.match(component, /<HabitFigure key=\{habit\.id\} habit=\{habit\}/)
  assert.doesNotMatch(component, /habit\.summary|step\.habits/)
  const loader = read('lib/supabase/holy-week-programme.js')
  assert.match(loader, /from\('brotherhood_habits'\)[^\n]*\.eq\('status', 'published'\)\.not\('image_path', 'is', null\)/)
})

test('seguir en el programa enlaza jornada y municipio sin repetir una hermandad', () => {
  const item = (key, slug, municipalitySlug) => ({ key, slug, scope: 'provincia', municipalitySlug, municipality: municipalitySlug })
  const algaba = item('jesus', 'jesus-algaba', 'la-algaba')
  const dolores = item('dolores', 'dolores-lebrija', 'lebrija')
  const soledad = item('soledad', 'soledad-algaba', 'la-algaba')
  const madruga = { id: 'madrugada', provinceItems: [algaba, dolores] }
  const viernes = { id: 'viernes-santo', provinceItems: [soledad, { ...algaba, key: 'jesus-tarde' }] }
  const result = relatedProgrammeItems([madruga, viernes], madruga, algaba)
  assert.deepEqual(result.sameDay.map(({ item }) => item.key), ['dolores'])
  assert.deepEqual(result.sameMunicipality.map(({ item }) => item.key), ['soledad'])
  assert.equal(relatedProgrammeItems([madruga], madruga, dolores).sameMunicipality.length, 0)
})

test('las bandas de la jornada siguen al municipio elegido', () => {
  const band = (slug, name) => ({ slug, name, href: `/bandas/${slug}`, logoPath: `/logos/${slug}.png`, logoBackground: '' })
  const capital = { key: 'sed', name: 'La Sed', href: '/hermandades/sed', cortejo: [{ bands: [band('oliva', 'Oliva de Salteras')] }] }
  const ecija = { key: 'confalon', name: 'Confalón', href: '/hermandades/confalon', scope: 'provincia', municipality: 'Écija', municipalitySlug: 'ecija', cortejo: [{ bands: [band('guillena', 'Villa de Guillena')] }, { bands: [band('guillena', 'Villa de Guillena')] }] }
  const benacazon = { key: 'vera-cruz', name: 'Vera Cruz', href: '/hermandades/vera-cruz-benacazon', scope: 'provincia', municipality: 'Benacazón', municipalitySlug: 'benacazon', cortejo: [{ bands: [band('guillena', 'Villa de Guillena'), band('paterna', 'Municipal Paterna del Campo')] }] }
  const cena = { key: 'cena', name: 'Sagrada Cena de Dos Hermanas', href: '/hermandades/cena-dos-hermanas', scope: 'provincia', municipality: 'Dos Hermanas', municipalitySlug: 'dos-hermanas', cortejo: [{ bands: [band('valme', 'Valme')] }] }
  const day = { name: 'Jueves Santo', items: [capital], provinceItems: [ecija, benacazon, cena] }

  assert.deepEqual(dayBands(itemsForMunicipality(day, 'sevilla')).map((entry) => entry.slug), ['oliva'])
  const enEcija = dayBands(itemsForMunicipality(day, 'ecija'))
  assert.deepEqual(enEcija.map((entry) => entry.slug), ['guillena'])
  assert.deepEqual(enEcija[0].brotherhoods, [{ name: 'Confalón', href: '/hermandades/confalon' }])
  assert.equal(enEcija[0].logoPath, '/logos/guillena.png')

  const provincia = dayBands(itemsForMunicipality(day, ALL_PROVINCE), { withMunicipality: true })
  assert.deepEqual(provincia.map((entry) => entry.slug), ['paterna', 'valme', 'guillena'])
  assert.deepEqual(provincia.find((entry) => entry.slug === 'valme').brotherhoods.map((item) => item.name), ['Sagrada Cena de Dos Hermanas'])
  assert.deepEqual(provincia.find((entry) => entry.slug === 'guillena').brotherhoods.map((item) => item.name), ['Confalón (Écija)', 'Vera Cruz (Benacazón)'])

  assert.equal(dayBandsHeading('Jueves Santo', 'ecija', 'Écija'), 'Bandas del Jueves Santo en Écija')
  assert.equal(dayBandsHeading('Jueves Santo', ALL_PROVINCE, 'la provincia'), 'Bandas del Jueves Santo en la provincia')
  assert.equal(dayBandsHeading('Jueves Santo', 'sevilla', 'Sevilla'), 'Bandas del Jueves Santo en Sevilla')

  const component = read('components/HolyWeekProgramme.js')
  assert.match(component, /<DayBands day=\{day\} items=\{baseItems\} municipality=\{municipality\}/)
  assert.doesNotMatch(read('app/semana-santa-sevilla-2027/ProgrammeShell.js'), /DayBands|dayBands/)
})

test('provincia: la banda de 2026 entra como referencia solo donde no consta la de 2027', () => {
  const period = (over) => ({ brotherhood_entity_id: 'sangre', band_entity_id: 'b', step_entity_id: 'cristo', position: '', outing_type: 'Jueves Santo', is_current: false, year_from: 2026, year_to: 2026, ...over })
  const province = new Set(['sangre', 'columna'])
  const rows = [
    period({ band_entity_id: 'tejera' }),                                        // Cristo: solo 2026 → referencia
    period({ band_entity_id: 'vieja', step_entity_id: 'palio' }),                 // Palio: hay 2027 → fuera
    period({ band_entity_id: 'adios', step_entity_id: 'palio', year_from: 2019 }), // despedida tras años → fuera
    period({ band_entity_id: 'cruz', step_entity_id: null, position: 'Cruz de guía' }),
    period({ brotherhood_entity_id: 'capital', band_entity_id: 'x' }),            // capital → fuera
    period({ brotherhood_entity_id: 'columna', band_entity_id: 'sin-dia', outing_type: '' }), // 2027 sin jornada en el mismo paso → fuera
  ]
  const live = [
    period({ band_entity_id: 'nueva', step_entity_id: 'palio', year_from: 2027, year_to: null, is_current: true }),
    period({ brotherhood_entity_id: 'columna', band_entity_id: 'actual', is_current: true, year_from: null, year_to: null, outing_type: 'Viernes Santo' }),
  ]
  const result = referenceMusicPeriods(rows, live, province)
  assert.deepEqual(result.map((item) => item.band_entity_id), ['tejera', 'cruz'])
  assert.ok(result.every((item) => item.reference === true))
})

test('la banda de referencia se marca en el programa y no va como intérprete de 2027', () => {
  const band = (slug, reference) => ({ slug, name: slug, href: `/bandas/${slug}`, ...(reference ? { reference: true } : {}) })
  const sangre = { key: 'sangre', name: 'La Sangre', href: '/hermandades/sangre-ecija', scope: 'provincia', municipality: 'Écija', municipalitySlug: 'ecija', cortejo: [{ title: 'Cristo', bands: [band('tejera', true)] }, { title: 'Palio', bands: [band('guillena')] }] }
  const [guillena, tejera] = dayBands([sangre], { withMunicipality: true })
  assert.equal(tejera.brotherhoods[0].name, 'La Sangre (Écija · ref. 2026)')
  assert.equal(guillena.brotherhoods[0].name, 'La Sangre (Écija)')
  assert.equal(dayBands([sangre])[1].brotherhoods[0].name, 'La Sangre (ref. 2026)')

  const event = programmeDayJsonLd({ id: 'jueves-santo', name: 'Jueves Santo', date: '2027-03-25', items: [] }, [], [sangre])
  const performers = JSON.stringify(event).match(/"MusicGroup"/g) || []
  assert.equal(performers.length, 1)
  assert.doesNotMatch(JSON.stringify(event), /bandas\/tejera/)

  assert.match(read('components/HolyWeekProgramme.js'), /band\.reference \? `Ref\. \$\{REFERENCE_YEAR\}`/)
  const loader = read('lib/supabase/holy-week-programme.js')
  assert.match(loader, /year_to\.eq\.\$\{REFERENCE_YEAR\}/)
  assert.match(loader, /referenceMusicPeriods\(musicRows\.filter\(holyWeek\), live, provinceIds\)/)
})

test('las bandas de la jornada salen también en la portada del programa', () => {
  const component = read('components/HolyWeekProgramme.js')
  assert.doesNotMatch(component, /mode === 'day' \? <DayBands/)
  assert.match(component, /\n\s*<DayBands day=\{day\} items=\{baseItems\}/)
})

test('las pestañas leen «Viernes de Dolores», «Sábado de Pasión» y «Domingo de Ramos»', async () => {
  const { PROGRAMME_DAYS } = await import('../lib/holy-week-programme.js')
  const short = Object.fromEntries(PROGRAMME_DAYS.map((day) => [day.id, day.short]))
  assert.equal(short['viernes-de-dolores'], 'Viernes de Dolores')
  assert.equal(short['sabado-de-pasion'], 'Sábado de Pasión')
  assert.equal(short['domingo-de-ramos'], 'Domingo de Ramos')
})
