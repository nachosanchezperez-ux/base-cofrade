// Barra inferior de la aplicación en móvil. 23/11/2026: cinco accesos siempre
// a mano. 07/12/2026 (Tarea 2, vista aplicación): la consulta diaria se ordena
// en Inicio, Agenda, Semana Santa, Música y Extraordinarias. Las Hermandades
// cuelgan de Semana Santa y el buscador sigue en la lupa de la cabecera.
// Módulo puro para poder probar qué pestaña se marca en cada ruta.

export const TAB_ITEMS = Object.freeze([
  { key: 'inicio', label: 'Inicio', href: '/' },
  {
    key: 'agenda',
    label: 'Agenda',
    href: '/agenda-cofrade',
    match: ['/agenda-cofrade', '/igualas-y-ensayos', '/procesiones-de-gloria', '/salidas', '/calendario', '/mi-hilo'],
  },
  {
    key: 'semana-santa',
    label: 'Semana Santa',
    href: '/semana-santa-sevilla-2027',
    match: ['/semana-santa-sevilla-2027', '/hermandades', '/imagenes', '/pasos', '/via-crucis-sevilla', '/pregon-de-las-glorias'],
  },
  {
    key: 'musica',
    label: 'Música',
    href: '/bandas',
    match: ['/bandas', '/marchas', '/crucetas-musicales', '/acompanamientos-musicales', '/semana-santa/2027/cambios-musicales'],
  },
  {
    key: 'extraordinarias',
    label: 'Extraordinarias',
    href: '/extraordinarias',
    match: ['/extraordinarias', '/virgenes-coronadas'],
  },
])

function startsWithPath(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

// Gana el prefijo más largo (/semana-santa/2027/cambios-musicales es Música).
export function activeTab(pathname = '') {
  const path = String(pathname || '').split(/[?#]/)[0] || '/'
  if (path === '/') return 'inicio'
  let best = { key: '', length: 0 }
  for (const item of TAB_ITEMS) {
    for (const prefix of item.match || []) {
      if (startsWithPath(path, prefix) && prefix.length > best.length) best = { key: item.key, length: prefix.length }
    }
  }
  return best.key
}

// Sin barra en el Panel.
export function showTabBar(pathname = '') {
  return !String(pathname || '').startsWith('/panel')
}
