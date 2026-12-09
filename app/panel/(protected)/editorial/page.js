import { requirePanelUser } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { buildEditorialInbox, loadProposalHistory } from '@/lib/editorial/inbox-data'
import { normalizeFilters } from '@/lib/editorial/inbox-model'
import InboxView, { pageSlice } from './InboxView'

export const metadata = { title: 'Bandeja editorial · Panel' }

const EMPTY = { proposals: [], batches: [], summary: { detected: 0, pending: 0, approved: 0, postponed: 0, rejected: 0, published: 0, conflicts: 0 } }

export default async function EditorialInboxPage({ searchParams }) {
  const user = await requirePanelUser()
  const filters = normalizeFilters(await searchParams)
  const canEdit = ['admin', 'editor'].includes(user.role)
  const supabase = await createClient()

  let inbox = EMPTY
  let loadError = ''
  try {
    // Con perfil de edición se guarda en el lote el resumen (para el contador) y
    // la certificación calculada; nunca se tocan las decisiones ni los registros.
    inbox = await buildEditorialInbox(supabase, { canPersist: canEdit })
  } catch (error) {
    loadError = error instanceof Error ? error.message : 'No se pudo leer la Bandeja.'
  }

  const { slice } = pageSlice(inbox, filters)
  const [history, reviewImports] = await Promise.all([
    loadProposalHistory(supabase, slice.map((proposal) => proposal.mainItemId)).catch(() => new Map()),
    supabase.from('document_imports').select('id', { count: 'exact', head: true }).eq('status', 'review'),
  ])

  return <InboxView inbox={inbox} filters={filters} user={user} history={history} reviewCount={reviewImports.count || 0} loadError={loadError} />
}
