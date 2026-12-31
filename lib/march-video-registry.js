// Vídeos principales de las fichas de Marcha (HC-SEO-VIDEO-01).
//
// Cada entrada se ha comprobado a mano en YouTube antes de anotarla: título,
// canal, fecha real de subida (con hora y zona), duración, miniatura que existe
// y permiso para incrustarse. `uploadDate` NO es la fecha del estreno.
//
// `active: false` = datos verificados, ficha sin activar. Piloto de cinco marchas:
// Soberana Entrega (31/12/2026) y, tras confirmar Search Console que Google la
// detecta sin pulsar, las otras cuatro (HC-SEO-VIDEO-02).
//
// La ficha solo usa la entrada si ese mismo vídeo sigue publicado para esa misma
// marcha en la base (lib/supabase/march-videos.js).
export const MARCH_VIDEOS = [
  {
    marchId: 'fecaeae9-ac79-47e2-a919-99ad75d33f45',
    slug: 'marcha-soberana-entrega-miguel-angel-font-morgado',
    videoId: 'RwI7D1qz89M',
    active: true,
    name: 'Soberana entrega | Estreno 2026 | Las Cigarreras en la Misericordia',
    description: 'Estreno de «Soberana Entrega», marcha de Miguel Ángel Font Morgado dedicada a la Hermandad de los Panaderos por su 425.º aniversario fundacional. La interpreta la Banda de Las Cigarreras el 16 de octubre de 2026 en la iglesia de la Misericordia de Sevilla.',
    thumbnailUrl: 'https://i.ytimg.com/vi/RwI7D1qz89M/maxresdefault.jpg',
    uploadDate: '2026-10-16T22:43:48-07:00',
    durationSeconds: 219,
    channel: 'Las Cigarreras',
    verifiedOn: '2026-12-31',
  },
  {
    marchId: '1c659dda-b941-4455-b3f4-88701428d10a',
    slug: 'asi-mueren-los-hombres-moreno-barranco',
    videoId: 'WUR4mdiIXhc',
    active: true,
    name: 'Así mueren los hombres | Estreno 2026 | Rosario de Cádiz',
    description: 'Grabación en vivo, en su estudio, de «Así mueren los hombres» por la Banda de Cornetas y Tambores Rosario de Cádiz. Marcha de Alejandro Moreno Rodríguez y Daniel Barranco Ortega dedicada al Santísimo Cristo de la Expiración, titular del Cachorro.',
    thumbnailUrl: 'https://i.ytimg.com/vi/WUR4mdiIXhc/maxresdefault.jpg',
    uploadDate: '2026-11-25T14:00:05-08:00',
    durationSeconds: 303,
    channel: 'Rosario de Cádiz',
    verifiedOn: '2026-12-31',
  },
  {
    marchId: 'ef6e731b-5b36-4e30-b285-8a888f0920c2',
    slug: 'regina-angustiarum-coronata-rafael-romero',
    videoId: 'uBViSM3aGig',
    active: true,
    name: 'Regina Angustiarum Coronata - Rafael Romero Tortosa',
    description: '«Regina Angustiarum Coronata», marcha compuesta por Rafael Romero Tortosa con motivo de la coronación canónica de Nuestra Señora de las Angustias de Utrera, en el canal de la Banda de Música Virgen de las Angustias.',
    thumbnailUrl: 'https://i.ytimg.com/vi/uBViSM3aGig/maxresdefault.jpg',
    uploadDate: '2026-09-21T09:00:06-07:00',
    durationSeconds: 204,
    channel: 'Banda de Música Virgen de las Angustias',
    verifiedOn: '2026-12-31',
  },
  {
    // Sin maxresdefault: YouTube devuelve un relleno de 120×90 (comprobado).
    marchId: 'fbad33db-a806-47e5-9240-70229b130e13',
    slug: 'marcha-reina',
    videoId: 'WrEa2WtSHIQ',
    active: true,
    name: '"¡REINA!" ESTRENO en Directo - B.M. La Soledad de Cantillana - Cantillana Agosto 2026',
    description: '«¡Reina!», marcha de José Miguel López Rueda, interpretada en directo por la Banda de Música de Nuestra Señora de la Soledad de Cantillana. Vídeo del canal Al Son del Martillo, publicado en agosto de 2026.',
    thumbnailUrl: 'https://i.ytimg.com/vi/WrEa2WtSHIQ/hqdefault.jpg',
    uploadDate: '2026-08-09T13:11:31-07:00',
    durationSeconds: 296,
    channel: 'AL SON DEL MARTILLO',
    verifiedOn: '2026-12-31',
  },
  {
    marchId: 'd90a951a-bc00-4902-a9a3-a6d6ad50f136',
    slug: 'marcha-mi-alma',
    videoId: 'Ae_kZJHwFnA',
    active: true,
    name: 'Mi Alma | Estreno (Audio)',
    description: 'Audio de «Mi Alma», marcha de Francisco Javier Cebrero Arias dedicada a la ciudad de Sevilla, publicado por la Agrupación Musical Santa María Magdalena de Arahal.',
    thumbnailUrl: 'https://i.ytimg.com/vi/Ae_kZJHwFnA/maxresdefault.jpg',
    uploadDate: '2026-01-22T10:00:06-08:00',
    durationSeconds: 247,
    channel: 'Agrupación Musical Santa María Magdalena',
    verifiedOn: '2026-12-31',
  },
]
