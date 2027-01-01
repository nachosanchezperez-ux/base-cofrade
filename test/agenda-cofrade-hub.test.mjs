import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

test('Agenda Cofrade agrega las familias de interés general en paralelo', () => {
  const source = read('lib/supabase/agenda-cofrade.js')
  assert.match(source, /Promise\.all/)
  assert.match(source, /getExtraordinaryDirectory/)
  assert.match(source, /getGloryDirectory/)
  assert.match(source, /getRosaryOutings/)
  assert.match(source, /getGeneralPublicOutings/)
  assert.match(source, /getKissingDevotions/)
  assert.doesNotMatch(source, /getCrewEventDirectory/)
})

test('un rosario extraordinario aparece una sola vez y conserva su carácter', () => {
  const source = read('lib/supabase/agenda-cofrade.js')
  assert.match(source, /const rosaryIds = new Set/)
  assert.match(source, /extraordinary\.filter\(\(item\) => !rosaryIds\.has\(item\.id\)\)/)
  assert.match(source, /isExtraordinary: item\.isExtraordinary/)
})

test('la Agenda pública muestra solo actos próximos y elimina el acceso histórico', () => {
  const directory = (read('components/AgendaCofradeDirectoryV4.js') + read('components/AgendaActSheet.js') + read('components/AgendaActDetailParts.js') + read('components/AgendaDayBoard.js'))
  const fromUrl = read('lib/agenda-cofrade-url-state.js')
  const page = read('app/agenda-cofrade/page.js')
  const seoCalendar = read('lib/seo-calendar.js')

  assert.match(directory, /Hoy/)
  assert.match(directory, /Mañana/)
  assert.match(directory, /period === 'tomorrow'/)
  assert.match(directory, /Fin de semana/)
  assert.match(directory, /Próximos/)
  assert.match(directory, /upcomingItems/)
  assert.doesNotMatch(directory, /Archivo \(/)
  assert.doesNotMatch(directory, /period === 'archive'/)
  assert.match(directory, /Procesiones/)
  assert.match(directory, /Traslados/)
  assert.match(directory, /Romerías/)
  assert.match(directory, /Cultos y besamanos/)
  assert.match(directory, /Sevilla capital/)
  assert.match(directory, /Municipios/)
  // Hermandad, imágenes, pasos, bandas y guía local van en el hilo de cada acto.
  assert.match(directory, /<AgendaEventThread item=\{item\} includeMunicipality \/>/)
  assert.match(directory, /Ver calendario/)

  assert.doesNotMatch(fromUrl, /'archive'/)
  assert.match(fromUrl, /'tomorrow'/)
  assert.match(page, /interactiveItems = upcoming\.map\(compactAgendaItem\)/)
  assert.match(page, /items=\{interactiveItems\}/)
  assert.match(page, /Elige tu día/)
  assert.match(page, /agendaSeoCopy/)
  assert.match(seoCalendar, /Agenda cofrade de Sevilla y provincia/)
  assert.match(page, /collectionPageJsonLd/)
  assert.doesNotMatch(page, /Próxima cita/)
})

test('Agenda conserva una procesión nocturna aunque su fecha de salida sea ayer', () => {
  const source = read('lib/supabase/agenda-cofrade.js')
  assert.match(source, /withProcessionLiveState/)
  assert.match(source, /liveItem\.liveState\.isLive/)
  assert.match(source, /isUpcoming: true/)
  assert.match(source, /isPast: false/)
})

test('Agenda Cofrade destaca todas las procesiones que están en curso', () => {
  const directory = (read('components/AgendaCofradeDirectoryV4.js') + read('components/AgendaActSheet.js') + read('components/AgendaActDetailParts.js') + read('components/AgendaDayBoard.js'))
  const page = read('app/agenda-cofrade/page.js')

  assert.match(directory, /getProcessionLiveState/)
  assert.match(directory, /Ahora mismo/)
  assert.match(directory, /procesiones en curso/)
  assert.match(directory, /setInterval\(\(\) => setNowIso/)
  // HC-AGENDA-DIA-07: en el tablero, «En la calle» y el grupo «Abierto ahora».
  assert.match(read('lib/agenda-day-board.js'), /En la calle/)
  assert.match(page, /initialNowIso=\{nowIso\}/)
})

test('igualás y ensayos conservan un calendario especializado relacionado', () => {
  const page = read('app/agenda-cofrade/page.js')
  assert.doesNotMatch(page, /getCrewEventDirectory/)
  assert.match(page, /Ver próximas convocatorias/)
  assert.match(page, /Calendario especializado/)
  assert.match(page, /\/igualas-y-ensayos/)
})

test('besamanos y besapiés parten de cultos y ediciones publicadas', () => {
  const source = read('lib/supabase/kissing-devotions.js')
  assert.match(source, /\.from\('cults'\)/)
  assert.match(source, /cult_type\.ilike\.%besaman%/)
  assert.match(source, /cult_type\.ilike\.%besapi%/)
  assert.match(source, /\.from\('cult_occurrences'\)/)
  assert.match(source, /\.eq\('status', 'published'\)/)
  assert.match(source, /#cultos/)
})


test('la Agenda oculta el año actual y solo lo muestra al cambiar de año', () => {
  const directory = read('components/AgendaCofradeDirectoryV4.js')
  // HC-AGENDA-DIA-07: el año va en la cabecera de cada mes de «Próximos», no en cada tarjeta.
  assert.match(directory, /<h3 id=\{`\$\{anchor\}-title`\}>\{group\.label\}<\/h3>/)
  assert.match(directory, /groupByMonth\(filtered\.slice\(0, visibleCount\)\)/)
})

// 15/10/2026: el listado viajaba dos veces en el HTML (reserva de Suspense + versión
// que leía la URL en el navegador). La página lee los filtros en el servidor.
test('la Agenda pinta el listado una sola vez y lee los filtros en el servidor', () => {
  const page = read('app/agenda-cofrade/page.js')
  assert.doesNotMatch(page, /<Suspense|from 'react'/)
  assert.doesNotMatch(page, /AgendaCofradeDirectoryFromUrl/)
  assert.equal(page.match(/<AgendaCofradeDirectoryV4\b/g).length, 1)
  assert.match(page, /agendaInitialStateFromParams\(\(name\) => params\[name\]\)/)
  assert.match(page, /await connection\(\)/)
})

test('los escudos y fotos de la Agenda usan tamaño fijo (srcset 1x/2x)', () => {
  const board = read('components/AgendaDayBoard.js')
  const visual = board.slice(board.indexOf('export function ActVisual'), board.indexOf('export function StatusTag'))
  // Escudos a tamaño fijo; las fotos, con sizes ajustado a la tarjeta.
  assert.match(visual, /width=\{160\} height=\{180\}/)
  assert.match(visual, /sizes=\{sizes\}/)
  assert.match(board, /'\(max-width: 720px\) 50vw, 260px'/)
})
