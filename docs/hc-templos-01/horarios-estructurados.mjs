// HC-TEMPLOS-01 · Transcripción estructurada de los horarios ya publicados.
//
// PROPUESTA, SIN APLICAR. Cada entrada traduce `places.opening_hours_text` tal
// como está hoy en producción (consultado el 08/12/2026). No se añade ningún dato
// que no esté en ese texto: lo que no cabe en franjas semanales (cultos mensuales,
// citas previas, «hasta el final de la misa») va a `notes`. El texto original no se
// toca y la fecha de comprobación (`opening_hours_verified_at`) se conserva.
//
// Quedan SOLO CON TEXTO, sin estructurar, los templos cuyo texto es ambiguo:
// temporadas sin fechas (María Auxiliadora, Concepción Inmaculada, Magdalena),
// cierre «hasta la finalización de la misa» (Expiración) o calendario con días
// sueltos de agosto y visita cultural por quincenas (Santa Ana). Se estructurarán
// desde el Panel cuando se compruebe la fuente.

const LJ = ['mon', 'tue', 'wed', 'thu']
const LV = ['mon', 'tue', 'wed', 'thu', 'fri']
const LS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const ALL = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

const visit = (days, start, end, extra = {}) => ({ kind: 'visit', days, start, end, ...extra })
const museum = (days, start, end, extra = {}) => ({ kind: 'museum', days, start, end, ...extra })
const office = (days, start, end, extra = {}) => ({ kind: 'office', days, start, end, ...extra })
const masses = (days, times, extra = {}) => times.map((start) => ({ kind: 'mass', days, start, ...extra }))
const cult = (days, start, note, extra = {}) => ({ kind: 'cult', days, start, note, ...extra })

export const STRUCTURED_TEMPLES = [
  {
    slug: 'basilica-jesus-del-gran-poder',
    name: 'Basílica de Jesús del Gran Poder',
    hours: {
      seasons: [
        { id: 'invierno', label: 'Invierno', from: '10-01', to: '05-31' },
        { id: 'verano', label: 'Verano', from: '06-01', to: '09-30' },
      ],
      slots: [
        visit(LJ, '08:00', '13:30', { season: 'invierno' }),
        visit(LJ, '17:30', '21:00', { season: 'invierno' }),
        visit(['fri'], '07:30', '22:00', { season: 'invierno' }),
        visit(['sat', 'sun', 'hol'], '09:00', '14:00', { season: 'invierno' }),
        visit(['sat', 'sun', 'hol'], '17:30', '21:00', { season: 'invierno' }),
        ...masses(LV, ['09:30', '10:30', '12:30', '19:30', '20:30'], { season: 'invierno' }),
        ...masses(['mon', 'tue', 'wed', 'fri'], ['18:30'], { season: 'invierno' }),
        cult(['thu'], '18:30', 'Exposición del Santísimo (sustituye a la misa de 18:30)', { season: 'invierno' }),
        ...masses(['sat'], ['09:30', '10:30', '13:15', '19:30', '20:30'], { season: 'invierno' }),
        ...masses(['sun', 'hol'], ['09:30', '11:00', '12:30', '13:30', '19:30', '20:30'], { season: 'invierno' }),
        visit(LJ, '08:00', '13:00', { season: 'verano' }),
        visit(LJ, '18:00', '21:00', { season: 'verano' }),
        visit(['fri'], '07:30', '14:00', { season: 'verano' }),
        visit(['fri'], '17:00', '22:00', { season: 'verano' }),
        visit(['sat', 'sun', 'hol'], '09:00', '13:30', { season: 'verano' }),
        visit(['sat', 'sun', 'hol'], '18:00', '21:00', { season: 'verano' }),
        ...masses(LS, ['09:30', '10:30', '19:30', '20:30'], { season: 'verano' }),
        ...masses(['sun', 'hol'], ['09:30', '11:00', '12:30', '19:30', '20:30'], { season: 'verano' }),
      ],
    },
  },
  {
    slug: 'basilica-esperanza-macarena',
    name: 'Basílica de Santa María de la Esperanza Macarena',
    hours: {
      validFrom: '2026-09-14',
      validTo: '2027-05-30',
      slots: [
        visit(LS, '08:00', '14:00'),
        visit(LS, '17:00', '21:00'),
        visit(['sun', 'hol'], '09:30', '14:00'),
        visit(['sun', 'hol'], '17:00', '21:00'),
        ...masses(LV, ['09:00', '11:30', '19:00', '20:00']),
        ...masses(['sat'], ['09:00']),
        { kind: 'mass', days: ['sat'], start: '20:00', note: 'Santo Rosario, Salve y Sabatina' },
        ...masses(['sun', 'hol'], ['10:00', '12:30', '20:00'], { note: 'Domingos y festivos de precepto' }),
        cult(ALL, '19:40', 'Rosario'),
        museum(LS, '09:00', '14:00', { note: 'Museo-Tesoro · acceso hasta 30 minutos antes del cierre' }),
        museum(LS, '17:00', '21:00', { note: 'Museo-Tesoro · acceso hasta 30 minutos antes del cierre' }),
        museum(['sun', 'hol'], '09:30', '14:00', { note: 'Museo-Tesoro · acceso hasta 30 minutos antes del cierre' }),
        museum(['sun', 'hol'], '17:00', '21:00', { note: 'Museo-Tesoro · acceso hasta 30 minutos antes del cierre' }),
        office(['tue', 'wed', 'thu'], '18:30', '19:30', { note: 'Despacho rectoral' }),
      ],
      notes: 'Las vísperas de festivo siguen el horario de lunes a sábado. Misa de la Sentencia: primer viernes de mes, 20:00. Confesiones: media hora antes de cada misa.',
      source: { label: 'Cartel oficial · horarios de invierno 2026-2027' },
    },
  },
  {
    slug: 'capilla-de-la-piedad-sevilla',
    name: 'Capilla de la Piedad',
    hours: {
      slots: [
        visit(LV, '11:00', '13:00'),
        visit(LV, '19:00', '21:00'),
        visit(['sat'], '11:00', '13:00'),
        ...masses(['wed', 'sat'], ['20:30']),
        ...masses(['sun'], ['11:00']),
      ],
      notes: 'Sábados por la tarde y domingos: cerrada, salvo para la Santa Misa.',
    },
  },
  {
    slug: 'capilla-montserrat-sevilla',
    name: 'Capilla de Montserrat',
    hours: {
      slots: [
        visit(LV, '10:00', '13:30'),
        visit(LV, '18:00', '21:00'),
        visit(['sat'], '10:30', '13:30'),
        visit(['sat'], '18:00', '21:00'),
        visit(['sun'], '10:00', '13:30'),
        visit(['sun'], '18:00', '21:00'),
        ...masses(['fri'], ['20:00']),
        ...masses(['sun'], ['12:30']),
      ],
    },
  },
  {
    slug: 'capilla-nuestra-senora-angeles-negritos-sevilla',
    name: 'Capilla de Nuestra Señora de los Ángeles',
    hours: {
      slots: [
        visit(['mon', 'wed', 'sun'], '10:00', '13:00'),
        visit(['fri'], '11:00', '13:00'),
        visit(LV, '18:30', '20:30'),
        visit(['sat'], '18:45', '20:30'),
        ...masses(LV, ['19:30']),
        ...masses(['sat'], ['19:15']),
        ...masses(['sun'], ['11:00']),
        office(['wed'], '11:30', '13:00', { note: 'Oficina' }),
        office(LJ, '19:00', '21:30', { note: 'Oficina' }),
      ],
      notes: 'Curso 2026/27. Casa de hermandad: lunes, miércoles, viernes y domingos 10:00–13:00; lunes a viernes 18:00–21:30; sábados 18:30–21:00. Cita previa: 954 41 22 57, secretaria@hermandadlosnegritos.org y mayordomia@hermandadlosnegritos.org.',
      source: { label: 'Cartel oficial del curso 2026/27' },
    },
  },
  {
    slug: 'capilla-mayor-dolor-molviedro',
    name: 'Capilla de Nuestra Señora del Mayor Dolor',
    hours: {
      seasons: [
        { id: 'curso', label: 'Septiembre a junio', from: '09-01', to: '06-30' },
        { id: 'julio', label: 'Julio', from: '07-01', to: '07-31' },
      ],
      slots: [
        visit(['mon'], '19:00', '20:30', { season: 'curso' }),
        visit(['tue', 'wed', 'thu'], '12:00', '13:30', { season: 'curso' }),
        visit(['tue', 'wed', 'thu'], '19:00', '20:30', { season: 'curso' }),
        visit(['sat'], '19:00', '20:30', { season: 'curso' }),
        visit(['sun'], '11:00', '13:00', { season: 'curso' }),
        ...masses(['tue'], ['19:45'], { season: 'curso' }),
        ...masses(['sun', 'hol'], ['12:00'], { season: 'curso', note: 'Domingos y días de precepto' }),
        office(['tue', 'thu'], '20:00', '21:30', { season: 'curso', note: 'Secretaría y Mayordomía · días no festivos' }),
        visit(['tue', 'thu'], '19:30', '20:30', { season: 'julio' }),
        office(['tue', 'thu'], '20:00', '21:30', { season: 'julio', note: 'Secretaría y Mayordomía · días no festivos' }),
      ],
      notes: 'Agosto: capilla cerrada y sin atención presencial. No se celebran misas en julio ni agosto.',
      source: { label: 'Jesús Despojado · Horarios', url: 'https://jesusdespojado.org/horarios/' },
    },
  },
  {
    slug: 'capilla-nuestra-senora-rosario-dos-mayo',
    name: 'Capilla de Nuestra Señora del Rosario',
    hours: {
      slots: [
        visit(['mon', 'wed', 'fri'], '11:00', '13:00'),
        visit(LV, '18:30', '20:30'),
        visit(['sun'], '12:00', '14:00'),
        ...masses(['fri'], ['20:30']),
        ...masses(['sun', 'hol'], ['13:00']),
      ],
      source: { label: 'Hermandad de Las Aguas · sitio oficial', url: 'https://lasaguas.es/' },
    },
  },
  {
    slug: 'capilla-virgen-de-la-estrella-sevilla',
    name: 'Capilla Virgen de la Estrella',
    hours: {
      slots: [
        visit(LS, '10:00', '13:30'),
        visit(LS, '18:00', '21:00'),
        visit(['sun'], '10:30', '14:00'),
        ...masses(LS, ['20:30']),
        { kind: 'mass', days: ['sun'], start: '13:00', note: 'Misa de Hermandad' },
        cult(['thu'], '18:00', 'Exposición del Santísimo'),
        cult(['thu'], '20:00', 'Santo Rosario'),
      ],
      notes: 'Durante las misas no se realizan visitas. La tienda abre durante las visitas, salvo durante la Eucaristía y la exposición del Santísimo.',
    },
  },
  {
    slug: 'iglesia-de-san-esteban-sevilla',
    name: 'Iglesia de San Esteban',
    hours: {
      slots: [
        ...masses(LS, ['09:00']),
        { kind: 'mass', days: ['sat'], start: '19:45', note: 'Rosario, misa y sabatina' },
        ...masses(['sun', 'hol'], ['11:00']),
        cult(['tue'], '20:30', 'Cultos semanales de San Esteban'),
      ],
      notes: 'Segundo martes de mes, 20:30: misa de Hermandad. Primer domingo de mes, 13:00: misa por sus intenciones. Visitas turísticas (lunes 10:30–13:00; martes y jueves 18:00–21:00) suspendidas según la web oficial.',
    },
  },
  {
    slug: 'parroquia-de-la-milagrosa-sevilla',
    name: 'Parroquia de la Milagrosa',
    hours: {
      validFrom: '2026-09-01',
      validTo: '2026-09-30',
      notes: 'Estas franjas corresponden a septiembre de 2026.',
      slots: [
        visit(LS, '19:00', '21:00'),
        visit(['sun'], '10:00', '13:00'),
        ...masses(LS, ['20:00']),
        ...masses(['sun'], ['10:00', '12:00']),
        office(LV, '19:00', '20:00', { note: 'Despacho parroquial' }),
      ],
    },
  },
  {
    slug: 'parroquia-san-ignacio-loyola-sevilla',
    name: 'Parroquia de San Ignacio de Loyola',
    hours: {
      slots: [
        ...masses(['tue', 'wed', 'thu', 'fri', 'sat'], ['20:00']),
        ...masses(['sun'], ['10:00', '12:30']),
      ],
      notes: 'Lunes: cerrado. De martes a sábado abre 30 minutos antes de la misa y cierra al terminar.',
    },
  },
  {
    slug: 'parroquia-san-jose-san-jose-rinconada',
    name: 'Parroquia de San José',
    hours: {
      slots: [
        ...masses(['tue', 'wed', 'thu', 'fri', 'sat'], ['20:00']),
        ...masses(['sun'], ['11:00', '12:00']),
        office(['tue', 'thu'], '18:00', '19:00', { note: 'Despacho parroquial' }),
        office(['fri'], '11:30', '13:00', { note: 'Despacho parroquial' }),
      ],
    },
  },
  {
    slug: 'parroquia-santa-maria-estrella-coria-del-rio',
    name: 'Parroquia de Santa María de la Estrella',
    hours: {
      slots: [
        ...masses(LS, ['21:00']),
        ...masses(['sun'], ['12:00', '21:00']),
      ],
      notes: 'Domingos a las 10:00, misa en la Capilla de la Soledad.',
      source: { label: 'Parroquia Santa María de la Estrella · horarios', url: 'https://www.parroquiasantamariadelaestrelladecoria.com/' },
    },
  },
  {
    slug: 'parroquia-sagrario-catedral-sevilla',
    name: 'Parroquia del Sagrario de la Catedral de Sevilla',
    hours: {
      validFrom: '2026-09-14',
      validTo: '2027-05-27',
      slots: [
        visit(ALL, '11:00', '14:00'),
        visit(ALL, '18:00', '21:00'),
        ...masses(LS, ['12:30', '20:00']),
        ...masses(['sun'], ['11:30', '12:30', '19:00', '20:00']),
      ],
      notes: 'Vigente hasta la Solemnidad del Corpus Christi de 2027. Los horarios de culto pueden modificarse sin previo aviso.',
    },
  },
]

export const TEXT_ONLY_TEMPLES = [
  { slug: 'basilica-maria-auxiliadora-coronada-sevilla', reason: 'Las misas de invierno y verano no indican fechas de temporada.' },
  { slug: 'basilica-del-santisimo-cristo-de-la-expiracion-sevilla', reason: 'La apertura de tarde termina «con la finalización de la misa», sin hora.' },
  { slug: 'parroquia-concepcion-inmaculada-nervion-sevilla', reason: 'Invierno y verano sin fechas de temporada.' },
  { slug: 'real-parroquia-santa-maria-magdalena-sevilla', reason: 'Invierno y verano sin fechas de temporada.' },
  { slug: 'real-parroquia-senora-santa-ana-triana', reason: 'Agosto con días sueltos y visita cultural por quincenas: se estructura a mano en el Panel.' },
]

// Festivos oficiales cargados con esta tarea. Solo fuentes oficiales o el acuerdo
// municipal publicado. Las fiestas locales del resto de municipios se añadirán cuando
// se carguen desde la Resolución de fiestas locales de cada año.
export const PUBLIC_HOLIDAYS = {
  andalucia2026: {
    source: 'https://www.juntadeandalucia.es/boja/2025/93/1',
    sourceLabel: 'Decreto 101/2025 (BOJA núm. 93, 19/05/2025)',
    items: [
      ['2026-01-01', 'Año Nuevo'], ['2026-01-06', 'Epifanía del Señor'], ['2026-02-28', 'Día de Andalucía'],
      ['2026-04-02', 'Jueves Santo'], ['2026-04-03', 'Viernes Santo'], ['2026-05-01', 'Fiesta del Trabajo'],
      ['2026-08-15', 'Asunción de la Virgen'], ['2026-10-12', 'Fiesta Nacional de España'],
      ['2026-11-02', 'Todos los Santos (trasladado)'], ['2026-12-07', 'Día de la Constitución (trasladado)'],
      ['2026-12-08', 'Inmaculada Concepción'], ['2026-12-25', 'Natividad del Señor'],
    ],
  },
  andalucia2027: {
    source: 'https://www.juntadeandalucia.es/eboja/2026/84/BOJA26-084-00002-5812-01_00337048.pdf',
    sourceLabel: 'Decreto 84/2026 (BOJA núm. 84, 05/05/2026)',
    items: [
      ['2027-01-01', 'Año Nuevo'], ['2027-01-06', 'Epifanía del Señor'], ['2027-03-01', 'Día de Andalucía (trasladado)'],
      ['2027-03-25', 'Jueves Santo'], ['2027-03-26', 'Viernes Santo'], ['2027-05-01', 'Fiesta del Trabajo'],
      ['2027-08-16', 'Asunción de la Virgen (trasladado)'], ['2027-10-12', 'Fiesta Nacional de España'],
      ['2027-11-01', 'Todos los Santos'], ['2027-12-06', 'Día de la Constitución'],
      ['2027-12-08', 'Inmaculada Concepción'], ['2027-12-25', 'Natividad del Señor'],
    ],
  },
  sevilla2026: {
    municipalitySlug: 'sevilla',
    source: 'https://www.elespanol.com/sevilla/20250717/ayuntamiento-aprueba-nuevos-festivos-locales-sevilla-abril-junio/1003743852142_0.html',
    sourceLabel: 'Acuerdo del Pleno de Sevilla (17/07/2025), incluido en la Resolución de 6/10/2025 (BOJA núm. 197)',
    items: [['2026-04-22', 'Miércoles de Feria'], ['2026-06-04', 'Corpus Christi']],
  },
  sevilla2027: {
    municipalitySlug: 'sevilla',
    source: 'https://juntadeandalucia.es/boja/2026/210/25',
    sourceLabel: 'Resolución de 23/10/2026 (BOJA núm. 210)',
    items: [['2027-04-14', 'Miércoles de Feria'], ['2027-05-27', 'Corpus Christi']],
  },
}
