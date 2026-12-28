import { createPublicClient } from '@/lib/supabase/public'
import { loadPublicRowsInPages } from '@/lib/supabase/public-query-batches'
import { usesBrotherhoodChapters } from '@/lib/brotherhood-chapters-rollout'
import { gloryOutingsWithOwnPage } from '@/lib/glory-sitemap-policy'
import { madridDateKey } from '@/lib/relative-day'

// Procesiones de Gloria que responden con página propia. Las que ya destaca la
// ficha de su Hermandad redirigen a ella (app/procesiones-de-gloria/[slug]) y
// no deben ofrecerse a Google. Dos lecturas ligeras: cargar la ficha completa
// de cada Hermandad multiplicaría las consultas del sitemap.
export async function getGloryOutingsWithOwnPage(outings = []) {
  const ids = [...new Set(outings
    .filter((outing) => outing.brotherhoodHref && usesBrotherhoodChapters(outing.brotherhoodId))
    .map((outing) => outing.brotherhoodId))]
  if (!ids.length) return outings

  const supabase = createPublicClient()
  const [rows, brotherhoods] = await Promise.all([
    loadPublicRowsInPages(
      (from, to) => supabase.from('outings')
        .select('id, brotherhood_entity_id, outing_type, outing_date, event_status')
        .eq('status', 'published').in('brotherhood_entity_id', ids).order('id').range(from, to),
      'No se pudieron consultar las salidas de las Hermandades de Gloria'
    ),
    loadPublicRowsInPages(
      (from, to) => supabase.from('brotherhoods')
        .select('entity_id, brotherhood_types').in('entity_id', ids).order('entity_id').range(from, to),
      'No se pudieron consultar los tipos de las Hermandades de Gloria'
    ),
  ])
  return gloryOutingsWithOwnPage(outings, { rows, brotherhoods, today: madridDateKey() })
}
