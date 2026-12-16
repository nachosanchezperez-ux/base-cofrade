import 'server-only'

import { CATEGORY_LABELS } from '@/lib/contributions/categories'
import { contributionData } from '@/lib/contributions/review'
import { createClient } from '@/lib/supabase/server'

export const CONTRIBUTION_TYPE_LABELS = {
  correction: 'Corrección de ficha',
  new_record: 'Información nueva',
  media: 'Fotografías o documentos',
  suggestion: 'Sugerencia general',
}

export const CONTRIBUTION_STATUS_LABELS = {
  pending: 'Pendiente',
  in_review: 'En revisión',
  needs_info: 'Falta información',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
  applied: 'Incorporada',
  expired: 'Caducada',
}

export { CATEGORY_LABELS as CONTRIBUTION_CATEGORY_LABELS }

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const ENTITY_EMBED = 'entity:entities!contributions_entity_id_fkey(id, name, slug, entity_type, status)'
const LIST_BASE = 'id, contribution_type, title, status, contact_name, assigned_to, created_at, entity_id, contribution_attachments(id)'
const DETAIL_BASE = `
  id, contribution_type, title, description, page_url, source_urls,
  contact_name, photo_credit, photo_alt_text,
  rights_confirmed, privacy_version, consented_at, status, assigned_to,
  reviewed_by, reviewed_at, resolved_at, internal_notes,
  resolution_summary, expires_at, created_at, updated_at, entity_id, submission_hash,
  contribution_attachments(
    id, storage_path, original_name, verified_mime_type, byte_size,
    width, height, status, credit, alt_text, created_at
  )
`
const CATEGORY_COLUMNS = 'category, payload, linked_object_type, linked_object_id'

function queryValue(value) {
  return String(value || '').trim()
}

// Las columnas de categoría llegan con la migración de Colabora general. Hasta
// entonces la bandeja funciona igual que antes, sin ellas.
export function isMissingCategoryColumn(error) {
  const text = `${error?.code || ''} ${error?.message || ''}`
  return /42703|PGRST204|PGRST200/.test(text) && /category|payload|linked_object/.test(text)
}

async function withCategoryFallback(run) {
  const first = await run(true)
  if (first.error && isMissingCategoryColumn(first.error)) return { ...(await run(false)), categoriesAvailable: false }
  return { ...first, categoriesAvailable: true }
}

export async function getPanelContributions({ status = '', type = '', category = '', search = '', focusedId = '', role = '' } = {}) {
  const supabase = await createClient()
  const safeStatus = queryValue(status)
  const safeType = queryValue(type)
  const safeCategory = queryValue(category)
  const safeSearch = queryValue(search).slice(0, 100)

  const listResult = await withCategoryFallback((withCategories) => {
    let query = supabase
      .from('contributions')
      .select(`${LIST_BASE}, ${ENTITY_EMBED}${withCategories ? ', category, payload' : ''}`)
      .order('created_at', { ascending: false })
      .limit(100)
    if (safeStatus && Object.hasOwn(CONTRIBUTION_STATUS_LABELS, safeStatus)) query = query.eq('status', safeStatus)
    if (safeType && Object.hasOwn(CONTRIBUTION_TYPE_LABELS, safeType)) query = query.eq('contribution_type', safeType)
    if (withCategories && safeCategory && Object.hasOwn(CATEGORY_LABELS, safeCategory)) query = query.eq('category', safeCategory)
    if (safeSearch) query = query.ilike('title', `%${safeSearch.replace(/[%_]/g, '\\$&')}%`)
    return query
  })
  if (listResult.error) throw new Error(`No se pudo cargar la cola de aportaciones: ${listResult.error.message}`)

  let focused = null
  if (UUID.test(focusedId)) {
    const detailResult = await withCategoryFallback((withCategories) => supabase
      .from('contributions')
      .select(`${DETAIL_BASE}, ${ENTITY_EMBED}${withCategories ? `, ${CATEGORY_COLUMNS}` : ''}`)
      .eq('id', focusedId)
      .maybeSingle())
    if (detailResult.error) throw new Error(`No se pudo abrir la aportación: ${detailResult.error.message}`)
    focused = detailResult.data || null
  }

  // El correo solo lo ve la administración (HC-PANEL-360 · C2): la columna no es
  // legible por API y la función comprueba el rol en la base.
  if (focused && role === 'admin') {
    const contact = await supabase.rpc('panel_contribution_contact_email', { p_contribution_id: focused.id })
    focused.contact_email = contact.error ? null : contact.data || null
    focused.contact_email_checked = !contact.error
  }

  if (focused?.contribution_attachments?.length) {
    focused.contribution_attachments = await Promise.all(
      focused.contribution_attachments.map(async (attachment) => {
        const signed = await supabase.storage
          .from('hilo-contributions-quarantine')
          .createSignedUrl(attachment.storage_path, 300, { download: attachment.original_name })
        return {
          ...attachment,
          signedUrl: signed.error ? '' : signed.data?.signedUrl || '',
        }
      }),
    )
  }

  const duplicates = focused ? await findContributionDuplicates(supabase, focused) : { contributions: [], records: [] }

  return {
    contributions: listResult.data || [],
    focused,
    duplicates,
    categoriesAvailable: listResult.categoriesAvailable,
  }
}

// Duplicados de una aportación: otras aportaciones de la misma ficha (o con el
// mismo contenido) y registros ya publicados o en borrador el mismo día.
// Solo lectura; cada fallo degrada a «sin duplicados conocidos».
async function findContributionDuplicates(supabase, focused) {
  const data = contributionData(focused)
  const date = data.fields?.date || ''
  const brotherhoodId = focused.entity?.entity_type === 'brotherhood' ? focused.entity.id : ''
  const since = new Date(Date.now() - 180 * 24 * 60 * 60_000).toISOString()
  const tasks = []

  const sameContent = focused.submission_hash
    ? supabase.from('contributions').select('id, title, status, created_at').eq('submission_hash', focused.submission_hash).neq('id', focused.id).limit(5)
    : null
  const sameEntity = focused.entity_id
    ? supabase.from('contributions').select('id, title, status, created_at').eq('entity_id', focused.entity_id).neq('id', focused.id).gte('created_at', since).order('created_at', { ascending: false }).limit(8)
    : null
  tasks.push(sameContent, sameEntity)

  if (brotherhoodId && date && data.category === 'igualas') {
    tasks.push(supabase.from('events')
      .select('entity_id, event_type, event_date, entity:entities!events_entity_id_fkey(name, status)')
      .eq('event_category', 'crew_call').eq('brotherhood_entity_id', brotherhoodId).eq('event_date', date).limit(5))
  } else tasks.push(null)
  if (brotherhoodId && date && data.category === 'cultos') {
    tasks.push(supabase.from('outings').select('id, title, outing_type, outing_date, status').eq('brotherhood_entity_id', brotherhoodId).eq('outing_date', date).neq('status', 'archived').limit(5))
    tasks.push(supabase.from('cults').select('id, title, cult_type, cult_date, status').eq('brotherhood_entity_id', brotherhoodId).neq('status', 'archived').ilike('cult_type', `%${String(data.fields.act_kind || '').slice(0, 40).replace(/[%_]/g, '')}%`).limit(5))
  } else tasks.push(null, null)
  if (focused.entity_id && data.category === 'patrimonio') {
    tasks.push(supabase.from('heritage_updates').select('id, title, update_type, update_date, year, status')
      .or(`brotherhood_entity_id.eq.${focused.entity_id},target_entity_id.eq.${focused.entity_id}`)
      .order('created_at', { ascending: false }).limit(6))
  } else tasks.push(null)

  const results = await Promise.all(tasks.map((task) => (task ? task : Promise.resolve({ data: [] }))))
  const ok = (result) => (result?.error ? [] : result?.data || [])
  const [content, entity, crew, outings, cults, heritage] = results.map(ok)

  const contributions = [...new Map([...content, ...entity].map((row) => [row.id, row])).values()]
  const records = [
    ...crew.map((row) => ({ kind: 'Convocatoria', title: row.entity?.name || 'Igualá o ensayo', date: row.event_date, status: row.entity?.status, href: `/panel/igualas-y-ensayos/${row.entity_id}` })),
    ...outings.map((row) => ({ kind: 'Salida', title: row.title || row.outing_type, date: row.outing_date, status: row.status, href: brotherhoodId ? `/panel/hermandades/${brotherhoodId}/salidas#outing-${row.id}` : '' })),
    ...cults.map((row) => ({ kind: 'Culto', title: row.title || row.cult_type, date: row.cult_date, status: row.status, href: brotherhoodId ? `/panel/hermandades/${brotherhoodId}/cultos#culto-${row.id}` : '' })),
    ...heritage.map((row) => ({ kind: 'Patrimonio', title: row.title || row.update_type, date: row.update_date || row.year, status: row.status, href: '' })),
  ]
  return { contributions, records }
}
