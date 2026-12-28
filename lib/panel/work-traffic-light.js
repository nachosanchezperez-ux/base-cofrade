import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { loadPublicRowsInPages } from '@/lib/supabase/public-query-batches'
import { loadEntityDepthItems } from '@/lib/panel/entity-depth'
import { getSearchConsolePages } from '@/lib/search-console/client'
import { buildMunicipalities, buildTrafficItems, countLights, searchPagesByPath, toComplete, toPromote } from '@/lib/work-traffic-light'

export async function getPanelTrafficLight() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
  const supabase = await createClient()
  const [depthItems, municipalities, google] = await Promise.all([
    loadEntityDepthItems(),
    loadPublicRowsInPages(
      (from, to) => supabase.from('municipalities').select('id, name, province').order('id').range(from, to),
      'No se pudieron cargar los municipios del Semáforo'
    ),
    getSearchConsolePages(today),
  ])

  const municipalityById = new Map(municipalities.map((row) => [row.id, row]))
  const items = buildTrafficItems(
    depthItems.map((item) => ({ ...item, municipality: municipalityById.get(item.municipalityId) || null })),
    { searchPages: google.rows ? searchPagesByPath(google.rows) : null, today }
  )

  return {
    items,
    municipalities: buildMunicipalities(items),
    counts: countLights(items),
    toComplete: toComplete(items),
    toPromote: toPromote(items),
    visible: google.rows ? items.filter((item) => item.google === 'visible').length : null,
    google: { state: google.state, days: google.days, startDate: google.startDate || null, endDate: google.endDate || null },
  }
}
