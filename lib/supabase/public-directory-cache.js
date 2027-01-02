import 'server-only'
import { unstable_cache } from 'next/cache'
import { getPublicBandsDirectory as loadPublicBandsDirectory } from '@/lib/supabase/bands-directory-public'
import { getHermandadesDirectory as loadHermandadesDirectory } from '@/lib/supabase/brotherhood-directory'
import { getMusicalRepertoires as loadMusicalRepertoires } from '@/lib/supabase/musical-repertoires'
import { PUBLIC_ENTITY_DIRECTORY_PARTS, getPublicEntityDirectoryPart as loadPublicEntityDirectoryPart } from '@/lib/supabase/public-entity-directory'
import { getExtraordinaryDirectory as loadExtraordinaryDirectory } from '@/lib/supabase/extraordinary-directory'
import { getGloryDirectory as loadGloryDirectory } from '@/lib/supabase/glory-directory'
import { getCrewEventDirectory as loadCrewEventDirectory } from '@/lib/supabase/crew-events'
import { withCrewEventPhotos } from '@/lib/supabase/crew-event-photos'
import { withExtraordinaryVisuals } from '@/lib/supabase/extraordinary-visuals'
import { getConcertEventDirectory as loadConcertEventDirectory } from '@/lib/supabase/concert-events'
import { getPublicMarchDirectory as loadPublicMarchDirectory } from '@/lib/supabase/public-marches'
import { getPublicIndexableEntityEntries as loadPublicIndexableEntityEntries } from '@/lib/supabase/public-indexability'
import { getMusicChangesForYear as loadMusicChangesForYear } from '@/lib/supabase/music-changes'
import { getPublicMusicAccompanimentPeriods } from '@/lib/supabase/music-accompaniment-summary'
import { buildMusicAccompanimentSummary } from '@/lib/music-accompaniment-summary'
import { buildMusicRenewals } from '@/lib/music-renewals'
import { packCacheEntry, unpackCacheEntry } from '@/lib/packed-cache-entry'

// Cache only successful reads. Rejected loads must never become empty snapshots.
export const getPublicBandsDirectory = unstable_cache(
  (options = {}) => loadPublicBandsDirectory({ ...options, throwOnError: true }),
  ['public-directory-bands-directory-public-strict-v4'],
  // El logotipo cambiado desde la web (#bandas-lapiz) se ve sin esperar 15 min.
  { revalidate: 900, tags: ['public-band-directory'] },
)

export const getHermandadesDirectory = unstable_cache(
  (options = {}) => loadHermandadesDirectory({ ...options, throwOnError: true }),
  ['public-directory-brotherhood-directory-strict-v2-color'],
  // El escudo cambiado desde la web (#escudos-front) se ve sin esperar 15 min.
  { revalidate: 900, tags: ['public-brotherhood-directory'] },
)

export const getMusicalRepertoires = unstable_cache(
  (options = {}) => loadMusicalRepertoires({ ...options, throwOnError: true }),
  ['public-directory-musical-repertoires-strict-v4'],
  { revalidate: 900 },
)

const getCachedPublicEntityDirectoryPart = unstable_cache(
  (part) => loadPublicEntityDirectoryPart(part, { throwOnError: true }),
  ['public-directory-public-entity-directory-strict-v2-part'],
  { revalidate: 900 },
)

// Se guarda por partes: el directorio completo supera los 2 MB que admite cada
// entrada de la caché. Si falla una parte, falla la lectura, como antes.
export async function getPublicEntityDirectory() {
  return (await Promise.all(PUBLIC_ENTITY_DIRECTORY_PARTS.map((part) => getCachedPublicEntityDirectoryPart(part)))).flat()
}

export const getExtraordinaryDirectory = unstable_cache(
  (options = {}) => loadExtraordinaryDirectory({ ...options, throwOnError: true }),
  ['public-directory-extraordinary-directory-strict-v2'],
  { revalidate: 300 },
)

// Calendario visual de /extraordinarias (#extraordinarias-visual): el directorio
// de Andalucía con foto, colores de la hermandad y bandas enlazadas. Si los
// extras fallan, lanza y no se guarda: la página vuelve al directorio sin ellos.
export const getExtraordinaryCalendar = unstable_cache(
  async () => withExtraordinaryVisuals(await loadExtraordinaryDirectory({ region: 'andalucia', throwOnError: true })),
  ['public-directory-extraordinary-calendar-visual-v1'],
  { revalidate: 300 },
)

export const getGloryDirectory = unstable_cache(
  (options = {}) => loadGloryDirectory({ ...options, throwOnError: true }),
  ['public-directory-glory-directory-strict-v2'],
  { revalidate: 300, tags: ['public-glory-directory'] },
)

// Comprimidas desde el 01/01/2027: con 539 convocatorias ocupaban 1,32 MB y Next
// no guarda más de 2 MB por entrada (lib/packed-cache-entry.js).
const getPackedCrewEventDirectory = unstable_cache(
  async (options = {}) => packCacheEntry(await loadCrewEventDirectory({ ...options, throwOnError: true })),
  ['public-directory-crew-events-strict-v4-packed'],
  { revalidate: 300, tags: ['public-crew-events'] },
)

export async function getCrewEventDirectory(options = {}) {
  return unpackCacheEntry(await getPackedCrewEventDirectory(options))
}

// Calendario de igualás con la foto de cada convocatoria (portada propia,
// titular que va en el Paso o el propio Paso). Sin foto, la tarjeta usa el
// escudo de la Hermandad: nunca una imagen genérica.
const getPackedCrewEventDirectoryWithPhotos = unstable_cache(
  async () => packCacheEntry(await withCrewEventPhotos(await loadCrewEventDirectory({ throwOnError: true }))),
  ['public-directory-crew-events-photos-v4-packed'],
  // La foto editada desde el Panel se ve al momento (#igualas-foto-movil).
  { revalidate: 300, tags: ['public-crew-events'] },
)

export async function getCrewEventDirectoryWithPhotos() {
  return unpackCacheEntry(await getPackedCrewEventDirectoryWithPhotos())
}

export const getConcertEventDirectory = unstable_cache(
  (options = {}) => loadConcertEventDirectory({ ...options, throwOnError: true }),
  // v2 (09/12/2026): también los conciertos sin banda (HC-MOBILE-AGENDA-01).
  ['public-directory-concert-events-strict-v2-no-band'],
  // HC-PUBLISH-AUTO-01: sin etiqueta, la Banda y la portada esperaban 5 minutos.
  { revalidate: 300, tags: ['public-concert-events'] },
)

export const getPublicMarchDirectory = unstable_cache(
  (options = {}) => loadPublicMarchDirectory({ ...options, throwOnError: true }),
  ['public-directory-public-marches-strict-v3-color'],
  { revalidate: 900 },
)

export const getPublicIndexableEntityEntries = unstable_cache(
  (options = {}) => loadPublicIndexableEntityEntries({ ...options, throwOnError: true }),
  ['public-directory-public-indexability-strict-v3'],
  { revalidate: 900 },
)


export const getPublicMusicChanges2027 = unstable_cache(
  () => loadMusicChangesForYear(2027, { throwOnError: true }),
  ['public-directory-music-changes-2027-v7-outing-day'],
  { revalidate: 300, tags: ['public-music-changes-2027'] },
)

const getCachedMusicAccompanimentPeriods = unstable_cache(
  getPublicMusicAccompanimentPeriods,
  ['public-music-accompaniment-periods-v5-calle-real-renewal'],
  { revalidate: 300, tags: ['public-music-accompaniment-summary'] },
)

export async function getPublicMusicAccompanimentSummary(year = 2026) {
  return buildMusicAccompanimentSummary(await getCachedMusicAccompanimentPeriods(), { year })
}

export async function getPublicMusicRenewals2027() {
  return buildMusicRenewals(await getCachedMusicAccompanimentPeriods(), { year: 2027 })
}
