// Menú principal de Hilo Cofrade.
//
// 17/10/2026 (fase 3 de la portada): grupos según lo que busca el visitante,
// ordenados por las visitas reales. 07/12/2026 (Tarea 2, vista aplicación): los
// cuatro primeros grupos son los de la barra inferior del móvil (Agenda, Semana
// Santa, Música y Extraordinarias); detrás, el archivo (Hermandades) y la
// actualidad.
//
// Lo usan el menú de escritorio y el menú móvil de components/HiloHeader.js.
// Cada ruta aparece una sola vez (comprobado en test/site-navigation.test.mjs).

export const MENU_GROUPS = Object.freeze([
  {
    id: 'agenda',
    label: 'Agenda',
    // Resumen del grupo en el menú móvil plegable.
    hint: 'Hoy, mañana, igualás y glorias',
    sections: [
      {
        links: [
          ['/agenda-cofrade', 'Toda la agenda'],
          ['/agenda-cofrade/hoy', 'Hoy'],
          ['/agenda-cofrade/manana', 'Mañana'],
          ['/agenda-cofrade/fin-de-semana', 'Fin de semana'],
          ['/igualas-y-ensayos', 'Igualás y ensayos'],
          ['/procesiones-de-gloria', 'Procesiones de Gloria'],
          // HC-RECURRENCIA-365-01: el espacio personal sin registro.
          ['/mi-hilo', 'Mi Hilo · lo que sigues'],
        ],
      },
    ],
  },
  {
    id: 'semana-santa',
    label: 'Semana Santa',
    hint: 'Programa de mano 2027 y cofradías',
    sections: [
      {
        links: [
          ['/semana-santa-sevilla-2027', 'Programa de mano 2027'],
          ['/hermandades/semana-santa', 'Hermandades de Semana Santa'],
          ['/via-crucis-sevilla', 'Vía Crucis del Consejo'],
        ],
      },
    ],
  },
  {
    id: 'musica',
    label: 'Música',
    hint: 'Bandas, marchas, estrenos y crucetas',
    sections: [
      {
        links: [
          ['/bandas', 'Bandas'],
          ['/marchas', 'Marchas'],
          ['/estrenos-musicales', 'Estrenos musicales'],
          ['/semana-santa/2027/cambios-musicales', 'Cambios musicales 2027'],
          ['/crucetas-musicales', 'Crucetas musicales'],
          ['/acompanamientos-musicales', 'Estadísticas musicales'],
        ],
      },
    ],
  },
  {
    id: 'extraordinarias',
    label: 'Extraordinarias',
    hint: 'Salidas de Andalucía y coronaciones',
    sections: [
      {
        links: [
          ['/extraordinarias', 'Calendario de extraordinarias'],
          ['/virgenes-coronadas', 'Vírgenes Coronadas'],
        ],
      },
    ],
  },
  {
    id: 'hermandades',
    label: 'Hermandades',
    hint: 'Todas, imágenes, pasos y autores',
    sections: [
      {
        links: [
          ['/hermandades', 'Todas las hermandades'],
          ['/hermandades/gloria', 'Hermandades de Gloria'],
          ['/pregon-de-las-glorias', 'Pregón de las Glorias'],
          ['/hermandades/sacramentales', 'Sacramentales'],
          ['/hermandades/agrupaciones-parroquiales', 'Agrupaciones parroquiales'],
          ['/imagenes', 'Imágenes'],
          ['/pasos', 'Pasos'],
          ['/autores', 'Autores'],
          ['/directorio', 'Directorio completo'],
        ],
      },
    ],
  },
  {
    id: 'actualidad',
    label: 'Actualidad',
    hint: 'Noticias y el juego del día',
    sections: [
      {
        links: [
          ['/el-hilo-se-mueve', 'El Hilo se mueve'],
          ['/juegos/el-hilo-escondido', 'El hilo escondido'],
        ],
      },
    ],
  },
])

export function menuLinks(groups = MENU_GROUPS) {
  return groups.flatMap((group) => group.sections.flatMap((section) => section.links))
}

function matchesPath(pathname, href) {
  return pathname === href || pathname.startsWith(`${href}/`)
}

// Enlace del menú que corresponde a la página actual: el de ruta más larga
// que la contiene (/agenda-cofrade/hoy gana a /agenda-cofrade).
export function activeMenuHref(pathname = '', groups = MENU_GROUPS) {
  const path = String(pathname || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  if (path === '/') return ''
  let best = ''
  for (const [href] of menuLinks(groups)) {
    if (matchesPath(path, href) && href.length > best.length) best = href
  }
  return best
}

// Grupo que se marca como actual en la cabecera.
export function activeMenuGroup(pathname = '', groups = MENU_GROUPS) {
  const href = activeMenuHref(pathname, groups)
  if (!href) return ''
  return groups.find((group) => group.sections.some((section) => section.links.some(([link]) => link === href)))?.id || ''
}
