import 'server-only'

import Link from 'next/link'
import { unstable_cache } from 'next/cache'
import { madridNow } from '@/lib/agenda-clock'
import { PUBLIC_DETAIL_DATA_REVALIDATE } from '@/lib/public-detail-cache'
import { nextCrewEventForStep } from '@/lib/publication/connections'
import { getCrewEventDirectory } from '@/lib/supabase/public-directory-cache'
import { createPublicClient } from '@/lib/supabase/public'

function isCapatazRole(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .includes('capataz')
}

async function loadStepCrewFacts(stepId) {
  const supabase = createPublicClient()
  const [stepResult, personnelResult] = await Promise.all([
    supabase
      .from('steps')
      .select('workbenches_count')
      .eq('entity_id', stepId)
      .maybeSingle(),
    supabase
      .from('step_personnel_periods')
      .select('id, agent_entity_id, role_name, created_at')
      .eq('step_entity_id', stepId)
      .eq('is_current', true)
      .eq('status', 'published')
      .order('created_at', { ascending: true }),
  ])

  if (stepResult.error) throw stepResult.error
  if (personnelResult.error) throw personnelResult.error

  const workbenches = stepResult.data?.workbenches_count || null
  const capatazPeriods = (personnelResult.data || []).filter((period) => isCapatazRole(period.role_name))
  const agentIds = [...new Set(capatazPeriods.map((period) => period.agent_entity_id).filter(Boolean))]
  const agentsResult = agentIds.length
    ? await supabase
        .from('entities')
        .select('id, name')
        .eq('entity_type', 'agent')
        .eq('status', 'published')
        .in('id', agentIds)
    : { data: [], error: null }

  if (agentsResult.error) throw agentsResult.error

  const nameById = new Map((agentsResult.data || []).map((agent) => [agent.id, agent.name]))
  const capataces = capatazPeriods
    .map((period) => nameById.get(period.agent_entity_id))
    .filter(Boolean)

  return { workbenches, capataces }
}

const getCachedStepCrewFacts = unstable_cache(
  loadStepCrewFacts,
  ['hilo-cofrade-public-step-crew-v2'],
  { revalidate: PUBLIC_DETAIL_DATA_REVALIDATE, tags: ['public-step-detail'] }
)

// HC-PUBLISH-AUTO-01: la próxima igualá o ensayo del Paso, de la misma caché
// que el calendario de igualás y la portada (sin consultas nuevas). Si falla,
// la ficha sigue sin ese dato.
async function nextCrewCall(stepId) {
  try {
    return nextCrewEventForStep(await getCrewEventDirectory(), stepId, madridNow().today)
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo cargar la próxima igualá del Paso', {
      stepId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

export default async function StepCrewFacts({ stepId }) {
  if (!stepId) return null

  try {
    const [{ workbenches, capataces }, crewCall] = await Promise.all([getCachedStepCrewFacts(stepId), nextCrewCall(stepId)])
    if (!workbenches && !capataces.length && !crewCall) return null

    return (
      <>
        {crewCall ? (
          <div>
            <small>Próxima cita de la cuadrilla</small>
            <strong>{crewCall.label} · {crewCall.dateLabel}{crewCall.time ? ` · ${crewCall.time}` : ''}</strong>
            <Link className="publication-next-link" href={crewCall.href}>Ver convocatoria{crewCall.more > 0 ? ` (+${crewCall.more})` : ''} →</Link>
          </div>
        ) : null}
        {workbenches ? (
          <div>
            <small>Trabajaderas</small>
            <strong>{workbenches}</strong>
          </div>
        ) : null}
        {capataces.length ? (
          <div>
            <small>Capataces</small>
            <strong>{capataces.join(' · ')}</strong>
          </div>
        ) : null}
      </>
    )
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo cargar la cuadrilla actual del Paso', {
      stepId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}
