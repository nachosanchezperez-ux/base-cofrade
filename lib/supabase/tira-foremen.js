import 'server-only'

import { unstable_cache } from 'next/cache'
import { PROGRAMME_YEAR, REFERENCE_YEAR } from '@/lib/holy-week-programme'
import { buildForemenResponse, isRosterForeman, rosterSteps } from '@/lib/tira-foremen'
import { getHolyWeekProgramme } from '@/lib/supabase/holy-week-programme'
import { createPublicClient } from '@/lib/supabase/public'
import { runWithPublicSupabaseRead } from '@/lib/supabase/public-read-context'
import { loadPublicRowsInBatches, loadPublicRowsInPages } from '@/lib/supabase/public-query-batches'

async function loadRosterData(scope) {
  const { days } = await getHolyWeekProgramme()
  const steps = rosterSteps(days, { scope })
  const supabase = createPublicClient()
  const batchOptions = { batchSize: 75, attempts: 1 }

  const stepRows = await loadPublicRowsInBatches(steps.map(({ slug }) => slug), (slugs) => supabase
    .from('entities').select('id, slug').eq('entity_type', 'step').eq('status', 'published').in('slug', slugs), 'Pasos del listado', batchOptions)
  const stepIds = new Map(stepRows.map(({ id, slug }) => [slug, id]))
  const periods = (await loadPublicRowsInBatches([...stepIds.values()], async (ids) => ({
    data: await loadPublicRowsInPages((from, to) => supabase.from('step_personnel_periods')
      .select('id, step_entity_id, agent_entity_id, role_name, date_from, year_from, date_to, year_to, is_current, status')
      .eq('status', 'published').in('step_entity_id', ids).order('id').range(from, to), 'Periodos de capataces', { attempts: 1 }),
  }), 'Capataces del listado', batchOptions)).filter((row) => isRosterForeman(row.role_name))
  const people = await loadPublicRowsInBatches(periods.map((row) => row.agent_entity_id), (ids) => supabase
    .from('entities').select('id, name').eq('entity_type', 'agent').eq('status', 'published').in('id', ids), 'Personas del listado', batchOptions)
  const agents = new Map(people.map(({ id, name }) => [id, name]))
  return { steps, periods, stepIds: [...stepIds], agents: [...agents] }
}

const getCachedRoster = unstable_cache(
  loadRosterData,
  ['hilo-tira-capataces-v2'],
  { revalidate: 300, tags: ['public-step-detail', 'public-holy-week-programme'] },
)

export async function askForemenRoster(intent) {
  if (![PROGRAMME_YEAR, REFERENCE_YEAR].includes(intent.year)) return buildForemenResponse(intent)
  const { steps, periods, stepIds, agents } = await runWithPublicSupabaseRead(() => getCachedRoster(intent.scope))
  const selected = intent.day ? steps.filter(({ dayId }) => dayId === intent.day) : steps
  return buildForemenResponse(intent, selected, periods, new Map(stepIds), new Map(agents))
}
