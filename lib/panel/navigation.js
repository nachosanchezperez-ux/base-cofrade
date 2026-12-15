export const PANEL_NAV_GROUPS = [
  {
    label: 'Inicio',
    items: [
      {
        href: '/panel',
        label: 'Resumen',
        mobileLabel: 'Inicio',
        mark: '⌂',
        description: 'Estado general del trabajo editorial',
      },
      {
        href: '/panel/editorial',
        label: 'Bandeja editorial',
        mobileLabel: 'Bandeja',
        mark: '✓',
        description: 'Novedades detectadas: aprobar, editar, rechazar o aplazar',
      },
      {
        href: '/panel/agenda/nuevo',
        label: 'Nuevo acto',
        mark: '+',
        description: 'Alta rápida de una salida o un culto en la Agenda, con su cartel',
      },
      {
        href: '/panel/agenda/extraordinarios',
        label: 'Actos extraordinarios',
        mark: '★',
        description: 'Coronaciones, salidas extraordinarias y aniversarios: primeros en su día',
      },
      {
        href: '/panel/hoy',
        label: 'Hoy',
        mark: '24',
        description: 'Agenda y contenido del día',
      },
    ],
  },
  {
    label: 'Contenido',
    items: [
      {
        href: '/panel/hermandades',
        label: 'Hermandades',
        mark: 'H',
        description: 'Fichas, cultos, patrimonio y portada',
      },
      {
        href: '/panel/glorias',
        label: 'Glorias',
        mark: 'G',
        description: 'Hermandades y próximas Procesiones de Gloria',
      },
      {
        href: '/panel/imagenes',
        label: 'Imágenes',
        mark: 'I',
        description: 'Titulares, advocaciones y relaciones',
      },
      {
        href: '/panel/pasos',
        label: 'Pasos',
        mark: 'P',
        description: 'Pasos procesionales y patrimonio',
      },
      {
        href: '/panel/bandas',
        label: 'Bandas',
        mark: 'B',
        description: 'Formaciones y acompañamientos',
      },
      {
        href: '/panel/marchas',
        label: 'Marchas',
        mark: '♫',
        description: 'Patrimonio musical y dedicatorias',
      },
      {
        href: '/panel/conciertos',
        label: 'Conciertos',
        mark: '♪',
        description: 'Agenda musical, certámenes y encuentros de bandas',
      },
      {
        href: '/panel/extraordinarias',
        label: 'Extraordinarias',
        mark: '✦',
        description: 'Salidas y agenda extraordinaria',
      },
      {
        href: '/panel/igualas-y-ensayos',
        label: 'Igualás y ensayos',
        mark: 'I/E',
        description: 'Convocatorias, Pasos y equipos de capataces',
      },
      {
        href: '/panel/acontecimientos',
        label: 'Acontecimientos',
        mark: 'A',
        description: 'Coronaciones, aniversarios y otros hitos',
      },
      {
        href: '/panel/noticias',
        label: 'Noticias',
        mark: 'N',
        description: 'Actualidad para El Hilo se mueve',
      },
    ],
  },
  {
    label: 'Documentación',
    items: [
      {
        href: '/panel/agentes',
        label: 'Personas',
        mark: 'Pe',
        description: 'Autores, capataces y otros agentes',
      },
      {
        href: '/panel/fuentes',
        label: 'Fuentes',
        mark: 'F',
        description: 'Documentación y trazabilidad',
      },
      {
        href: '/panel/multimedia',
        label: 'Multimedia',
        mark: 'Mu',
        description: 'Biblioteca avanzada de recursos',
      },
      {
        href: '/panel/relaciones',
        label: 'Relaciones',
        mark: '↔',
        description: 'Conexiones entre entidades',
      },
      {
        href: '/panel/legal',
        label: 'Legal',
        mark: 'L',
        description: 'Borradores legales y privacidad',
      },
      {
        href: '/panel/aportaciones',
        label: 'Aportaciones',
        mark: 'Ap',
        description: 'Colaboraciones públicas en revisión',
      },
    ],
  },
  {
    label: 'Sistema',
    items: [
      {
        href: '/panel/datos',
        label: 'Datos',
        mark: 'D',
        description: 'Control e integridad del archivo',
      },
    ],
  },
]

const DASHBOARD_GROUP_ORDER = [
  {
    label: 'Principal',
    hrefs: ['/panel/hermandades', '/panel/imagenes', '/panel/pasos', '/panel/bandas'],
  },
  {
    label: 'Contenido',
    hrefs: ['/panel/glorias', '/panel/marchas', '/panel/conciertos', '/panel/extraordinarias', '/panel/igualas-y-ensayos', '/panel/acontecimientos', '/panel/noticias', '/panel/hoy'],
  },
  {
    label: 'Documentación',
    hrefs: ['/panel/agentes', '/panel/fuentes', '/panel/multimedia', '/panel/relaciones', '/panel/aportaciones', '/panel/legal'],
  },
  {
    label: 'Sistema',
    hrefs: ['/panel/datos', '/panel/equipo'],
  },
]

export function getPanelNavigationGroups(role) {
  return PANEL_NAV_GROUPS.map((group) => {
    if (group.label !== 'Sistema' || role !== 'admin') return group
    return {
      ...group,
      items: [
        ...group.items,
        {
          href: '/panel/equipo',
          label: 'Equipo',
          mark: 'E',
          description: 'Usuarios y permisos editoriales',
        },
      ],
    }
  })
}

// HC-PANEL-360 · B1: la paleta (⌘K y barra móvil) lee los módulos de aquí, para
// que no vuelva a quedarse atrás respecto al menú (le faltaban 9 módulos).
export function getPanelCommandModules(role) {
  return getPanelNavigationGroups(role).flatMap((group) => group.items.map((item) => ({
    name: item.label,
    typeLabel: group.label,
    href: item.href,
    mark: item.mark,
    description: item.description || '',
  })))
}

// Altas que ya existen en el Panel. Las que viven al pie de su listado se abren
// con el ancla #crear de ese formulario.
export const PANEL_CREATE_ITEMS = [
  { name: 'Nuevo acto en la Agenda', typeLabel: 'Crear · salida o culto', href: '/panel/agenda/nuevo', mark: '+' },
  { name: 'Nueva igualá o ensayo', typeLabel: 'Crear', href: '/panel/igualas-y-ensayos#crear', mark: 'I/E' },
  { name: 'Nueva extraordinaria', typeLabel: 'Crear', href: '/panel/extraordinarias#crear', mark: '✦' },
  { name: 'Nuevo concierto', typeLabel: 'Crear', href: '/panel/conciertos#crear', mark: '♪' },
  { name: 'Nueva noticia', typeLabel: 'Crear · borrador', href: '/panel/noticias#crear', mark: 'N' },
  { name: 'Nueva hermandad', typeLabel: 'Crear', href: '/panel/hermandades/nueva', mark: 'H' },
  { name: 'Nueva imagen', typeLabel: 'Crear', href: '/panel/imagenes/nueva', mark: 'I' },
  { name: 'Nuevo paso', typeLabel: 'Crear', href: '/panel/pasos/nuevo', mark: 'P' },
  { name: 'Nueva marcha', typeLabel: 'Crear', href: '/panel/marchas#crear', mark: '♫' },
  { name: 'Nueva persona', typeLabel: 'Crear', href: '/panel/agentes/nuevo', mark: 'Pe' },
  { name: 'Nuevo acontecimiento', typeLabel: 'Crear', href: '/panel/acontecimientos#crear', mark: 'A' },
]

export function getPanelDashboardGroups(role) {
  const itemsByHref = new Map(
    getPanelNavigationGroups(role)
      .flatMap((group) => group.items)
      .filter((item) => item.href !== '/panel')
      .map((item) => [item.href, item]),
  )

  return DASHBOARD_GROUP_ORDER
    .map((group) => ({
      label: group.label,
      items: group.hrefs.map((href) => itemsByHref.get(href)).filter(Boolean),
    }))
    .filter((group) => group.items.length)
}
