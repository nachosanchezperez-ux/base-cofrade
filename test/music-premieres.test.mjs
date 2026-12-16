import test from 'node:test'
import assert from 'node:assert/strict'
import { ANDALUSIAN_PROVINCES, buildPremiereDirectory, filterPremieres, premiereFilters, premiereFacetOptions, premiereYears, groupPremieres, safePremiereUrl } from '../lib/music-premieres.js'
import { activeMenuGroup, activeMenuHref } from '../lib/site-navigation.js'
import { activeTab } from '../lib/tab-bar.js'

const entity = (id, name, entity_type, status = 'published') => ({ id, name, entity_type, slug: id, status })
const premiere = (id, extra = {}) => ({ id, band_entity_id: 'b', march_entity_id: 'm', status: 'published', title: 'Nueva marcha', composer_name: 'María Díaz', premiere_year: 2026, premiere_date: '2026-03-01', municipality_text: 'Archidona', description: 'Tipo de novedad: Estreno absoluto. Concierto', source_id: 's', ...extra })
const fixture = {
  premieres: [
    premiere('1'),
    premiere('2', { municipality_text: 'Montequinto (Dos Hermanas)', premiere_date: '2026-11-25' }),
    premiere('3', { municipality_text: 'Murcia' }),
    premiere('4', { municipality_text: null, premiere_date: null }),
    premiere('5', { status: 'draft' }),
    premiere('6', { march_entity_id: 'md' }),
    premiere('7', { source_id: null }),
    premiere('8', { premiere_year: 2025, premiere_date: '2025-01-03', municipality_text: 'Almería' }),
    premiere('9', { band_entity_id: 'out', municipality_text: 'Sevilla' }),
    premiere('10', { band_entity_id: 'unknown', municipality_text: 'Brenes' }),
    premiere('11', { band_entity_id: 'mal', municipality_text: 'Sevilla' }),
  ],
  entities: [entity('b','Banda de prueba','band'), entity('out','Banda murciana','band'), entity('unknown','Banda sin sede','band'), entity('mal','Banda malagueña','band'), entity('m','Nueva marcha','march'), entity('md','Marcha no pública','march','draft'), entity('a','María Díaz','agent'), entity('a2','José Pérez','agent'), entity('i','Virgen de la Caridad','image')],
  bands: [{ entity_id:'b', band_type:'Banda de Música', municipality_id:'sev' }, { entity_id:'out', municipality_id:'mur' }, {entity_id:'unknown'}, {entity_id:'mal', municipality_id:'arc'}],
  marches: [{ entity_id:'m',work_type:'Marcha procesional' }, { entity_id:'md' }],
  municipalities: [{id:'mur',name:'Murcia',province:'Murcia'}, { id:'sev',name:'Sevilla',province:'Sevilla' }, { id:'arc',name:'Archidona',province:'Málaga' }, { id:'dh',name:'Dos Hermanas',province:'Sevilla' }, { id:'alm',name:'Almería',province:'Almería' }],
  authors: [{ march_entity_id:'m',agent_entity_id:'a',author_role:'composer',status:'published' },{ march_entity_id:'m',agent_entity_id:'a2',author_role:'adapter',status:'published' }],
  dedications: [{ march_entity_id:'m',dedicatee_entity_id:'i',status:'published' }],
  sources: [{ id:'s',name:'Fuente',url:'https://example.org' }],
}
const items = buildPremiereDirectory(fixture)
test('geografía de la sede, incluye estrenos fuera de Andalucía y excluye bandas sin sede andaluza documentada', () => {
  assert.deepEqual(items.map(item => item.id), ['2','1','11','3','4','8'])
  assert.deepEqual(items.map(item => item.province), ['Sevilla','Sevilla','Málaga','Sevilla','Sevilla','Sevilla'])
  assert.equal(items.find(item=>item.id==='1').premiereMunicipality,'Archidona')
  assert.equal(items.find(item=>item.id==='3').premiereMunicipality,'Murcia')
  assert.equal(items.find(item=>item.id==='11').municipality,'Archidona')
  assert.equal(items[1].marchHref,'/marchas/m')
  assert.equal(items[1].dedications[0].href,'/imagenes/i')
  assert.equal(items[1].credits[0].href,'/autores/a')
  assert.equal(items[1].novelty,'Estreno absoluto')
  assert.equal(items[1].description,'Concierto')
  assert.deepEqual(premiereYears(items),[2026,2025])
  assert.deepEqual(groupPremieres(items.filter(item=>item.year===2026)).map(group=>group.key),['2026-11','2026-03','undated'])
})
test('filtros combinables por banda, autor, dedicatoria, provincia, localidad y novedad', () => {
  const filters = premiereFilters({ banda:'Banda de prueba', autor:'Jose Perez', dedicatoria:'Virgen de la Caridad', provincia:'Sevilla', localidad:'Sevilla', tipo:'Estreno absoluto', q:'ARCHIDONA' })
  assert.deepEqual(filterPremieres(items,filters).map(item=>item.id),['1'])
  assert.equal(filterPremieres(items, { provincia:'Granada' }).length,0)
  assert.deepEqual(premiereFacetOptions(items).provincia, ANDALUSIAN_PROVINCES)
  assert.deepEqual(premiereFacetOptions(items).autor, ['José Pérez','María Díaz'])
  assert.equal(safePremiereUrl('javascript:alert(1)'), '')
})
test('navegación independiente de Música en escritorio y móvil', () => {
  assert.equal(activeMenuGroup('/estrenos-musicales/2026'), 'musica')
  assert.equal(activeMenuHref('/estrenos-musicales/2026'), '/estrenos-musicales')
  assert.equal(activeTab('/estrenos-musicales/2026'), 'musica')
})

test('la tipología de las agrupaciones no se duplica por capitalización', () => {
  const data = buildPremiereDirectory({ ...fixture, bands: [{ ...fixture.bands[0], band_type: 'Agrupación musical' }] })
  assert.deepEqual(premiereFacetOptions(data).formacion, ['Agrupación Musical'])
})

test('el formulario se remonta al cambiar los filtros y limpiar no conserva valores previos', async () => {
  const { readFile } = await import('node:fs/promises')
  const page = await readFile(new URL('../app/estrenos-musicales/[year]/page.js', import.meta.url), 'utf8')
  assert.match(page, /<form key=\{JSON\.stringify\(filters\)\}/)
})
