'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import {
  CROSS_GUIDE_PIECE_FIELDS,
  crossGuideFieldChanges,
  crossGuidePieceName,
  crossGuidePieceSlug,
  crossGuideRoleOf,
  crossGuideRoleOption,
  hasCrossGuidePieceData,
  normalizeCrossGuideCredit,
  normalizeCrossGuideFields,
} from '@/lib/brotherhood-cross-guide'
import { panelEditor } from '@/lib/panel/front-auth'
import { loadBrotherhoodCrossGuide } from '@/lib/supabase/brotherhood-cross-guide'
import { createClient } from '@/lib/supabase/server'

// Datos de la Cruz de Guía editados desde el cortejo de la ficha pública con
// la sesión del Panel abierta (HC-CRUZ-GUIA-02). Todo se guarda en la pieza
// de Patrimonio que ya existe (heritage_assets + heritage_interventions) y en
// el media_asset de su foto (crédito): no hay tablas nuevas ni copias.
// Si la Hermandad aún no tiene la pieza, se crea solo cuando se guarda algún
// dato real, y reutiliza la foto que ya abría el cortejo.
// Nada se borra: quitar una autoría la archiva. Todo queda en audit_log.

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const PIECE_COLUMNS = Object.keys(CROSS_GUIDE_PIECE_FIELDS)

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se han podido guardar los datos. Inténtalo de nuevo.'
}

function parseJson(formData, name, fallback) {
  try {
    const value = JSON.parse(String(formData.get(name) || ''))
    return value ?? fallback
  } catch {
    return fallback
  }
}

async function loadBrotherhood(supabase, brotherhoodId) {
  if (!UUID_PATTERN.test(String(brotherhoodId || ''))) throw new Error('Hermandad no válida.')
  const result = await supabase
    .from('entities')
    .select('id, name, slug, status')
    .eq('id', brotherhoodId)
    .eq('entity_type', 'brotherhood')
    .maybeSingle()
  if (result.error) throw new Error('No se pudo cargar la Hermandad.')
  if (!result.data) throw new Error('La Hermandad no existe.')
  return result.data
}

async function loadPieceFields(supabase, pieceId) {
  const result = await supabase
    .from('heritage_assets')
    .select(`entity_id, ${PIECE_COLUMNS.join(', ')}`)
    .eq('entity_id', pieceId)
    .maybeSingle()
  if (result.error) throw new Error(`No se pudieron leer los datos de la pieza: ${result.error.message}`)
  return normalizeCrossGuideFields(result.data || {})
}

async function loadContributions(supabase, pieceId) {
  const rows = await supabase
    .from('heritage_interventions')
    .select('id, agent_entity_id, intervention_type, phase, discipline, date_from_text, date_from')
    .eq('target_entity_id', pieceId)
    .neq('status', 'archived')
    .order('date_from_text', { ascending: true, nullsFirst: true })
  if (rows.error) throw new Error(`No se pudieron leer las autorías: ${rows.error.message}`)
  const agentIds = [...new Set((rows.data || []).map((row) => row.agent_entity_id).filter(Boolean))]
  const agents = agentIds.length
    ? await supabase.from('entities').select('id, name, status').in('id', agentIds)
    : { data: [], error: null }
  if (agents.error) throw new Error(`No se pudieron leer los autores: ${agents.error.message}`)
  const byId = new Map((agents.data || []).map((agent) => [agent.id, agent]))
  return (rows.data || []).map((row) => {
    const agent = byId.get(row.agent_entity_id)
    const role = crossGuideRoleOf({ intervencion: row.intervention_type, rol: row.phase, disciplina: row.discipline })
    return {
      id: row.id,
      agentId: row.agent_entity_id || '',
      name: agent?.name || 'Autor sin ficha',
      isPublished: agent?.status === 'published',
      role,
      roleLabel: [row.intervention_type, row.phase].filter(Boolean).join(' · ') || row.discipline || '',
      year: row.date_from_text || (row.date_from ? String(row.date_from).slice(0, 4) : ''),
    }
  })
}

async function loadContext(supabase, brotherhoodId) {
  const brotherhood = await loadBrotherhood(supabase, brotherhoodId)
  const crossGuide = await loadBrotherhoodCrossGuide(supabase, brotherhood.id)
  const piece = crossGuide.piece
  const fields = piece ? await loadPieceFields(supabase, piece.id) : normalizeCrossGuideFields({})
  const contributions = piece ? await loadContributions(supabase, piece.id) : []
  return { brotherhood, ...crossGuide, fields, contributions }
}

function refresh(brotherhood) {
  revalidateTag('public-brotherhood-detail', { expire: 0 })
  revalidatePath('/hermandades')
  if (brotherhood.slug) revalidatePath(`/hermandades/${brotherhood.slug}`)
  revalidatePath(`/panel/hermandades/${brotherhood.id}`)
  revalidatePath(`/panel/hermandades/${brotherhood.id}/patrimonio`)
}

export async function loadCrossGuideDataAction(brotherhoodId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, String(brotherhoodId || ''))
    return {
      context: {
        canEdit: auth.canEdit,
        brotherhood: { id: context.brotherhood.id, name: context.brotherhood.name },
        piece: context.piece ? { id: context.piece.id, name: context.piece.name } : null,
        fields: context.fields,
        contributions: context.contributions,
        // El crédito es el de la foto que se ve; sin media_asset no se puede cambiar aquí.
        credit: context.asset ? context.asset.author_name || '' : '',
        creditEditable: Boolean(context.asset),
        hasPhoto: Boolean(context.photo),
        panelHref: `/panel/hermandades/${context.brotherhood.id}/patrimonio`,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudieron abrir los datos de la Cruz de Guía', error)
    return { error: message(error) }
  }
}

async function createPiece(supabase, brotherhood, fields, asset, undo) {
  const base = crossGuidePieceSlug(brotherhood.slug || brotherhood.id)
  const taken = await supabase.from('entities').select('slug').like('slug', `${base}%`)
  if (taken.error) throw new Error(`No se pudo comprobar el nombre de la pieza: ${taken.error.message}`)
  const slug = crossGuidePieceSlug(brotherhood.slug || brotherhood.id, (taken.data || []).map((row) => row.slug))
  const id = randomUUID()
  const name = crossGuidePieceName(brotherhood.name)
  const entity = await supabase.from('entities').insert({ id, entity_type: 'heritage_asset', name, slug, status: 'published' })
  if (entity.error) throw new Error(`No se pudo crear la pieza: ${entity.error.message}`)
  undo.pieceId = id
  const values = Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, value || null]))
  const pieceRow = await supabase.from('heritage_assets').insert({
    entity_id: id,
    parent_entity_id: brotherhood.id,
    asset_type: 'Cruz de Guía',
    is_current: true,
    display_order: 0,
    ...values,
  })
  if (pieceRow.error) throw new Error(`No se pudo crear la pieza: ${pieceRow.error.message}`)
  // La foto que ya abría el cortejo pasa a ser también la de la pieza (mismo archivo).
  if (asset?.id) {
    const cover = await supabase.from('entity_media').insert({
      entity_id: id,
      media_asset_id: asset.id,
      relation_type: 'cover',
      sort_order: 0,
      is_cover: true,
      fit_mode: 'contain',
      notes: 'Cruz de Guía · misma foto del cortejo',
    })
    if (cover.error) throw new Error(`No se pudo vincular la foto a la pieza: ${cover.error.message}`)
  }
  return { id, name, slug }
}

async function rollbackPiece(supabase, undo) {
  if (!undo.pieceId) return
  try {
    // Solo lo recién creado en esta misma operación (ON DELETE CASCADE).
    await supabase.from('entities').delete().eq('id', undo.pieceId).eq('entity_type', 'heritage_asset')
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo deshacer la pieza de la Cruz de Guía', error)
  }
}

export async function saveCrossGuideDataAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  const undo = {}
  try {
    const context = await loadContext(supabase, String(formData.get('brotherhood_id') || ''))
    const { brotherhood } = context
    const original = normalizeCrossGuideFields(parseJson(formData, 'original', {}))
    const next = normalizeCrossGuideFields(parseJson(formData, 'fields', {}))
    const changes = crossGuideFieldChanges(original, next)
    const additions = (parseJson(formData, 'additions', []) || []).slice(0, 12)
    const removals = (parseJson(formData, 'removals', []) || []).filter((id) => UUID_PATTERN.test(String(id))).slice(0, 24)
    const creditChanged = formData.has('credit') && context.asset
      && normalizeCrossGuideCredit(formData.get('credit')) !== normalizeCrossGuideCredit(formData.get('original_credit'))

    // Alguien guardó antes: no se pisa su cambio.
    for (const name of Object.keys(changes)) {
      if ((context.fields[name] || '') !== (original[name] || '')) {
        throw new Error(`«${CROSS_GUIDE_PIECE_FIELDS[name].label}» ha cambiado mientras editabas. Cierra y vuelve a abrir para ver la versión actual.`)
      }
    }
    if (creditChanged && normalizeCrossGuideCredit(context.asset.author_name) !== normalizeCrossGuideCredit(formData.get('original_credit'))) {
      throw new Error('El crédito de la foto ha cambiado mientras editabas. Cierra y vuelve a abrir.')
    }

    // Autorías nuevas: autores que ya existen, rol conocido, sin repetir.
    const roles = additions.map((item) => ({
      agentId: String(item?.agentId || ''),
      role: crossGuideRoleOption(item?.role),
      year: String(item?.year || '').replace(/\s+/g, ' ').trim().slice(0, 60),
    }))
    if (roles.some((item) => !UUID_PATTERN.test(item.agentId) || !item.role)) throw new Error('Revisa las autorías: falta el autor o su papel.')
    const agentIds = [...new Set(roles.map((item) => item.agentId))]
    const agents = agentIds.length
      ? await supabase.from('entities').select('id, name').in('id', agentIds).eq('entity_type', 'agent').neq('status', 'archived')
      : { data: [], error: null }
    if (agents.error) throw new Error(`No se pudieron comprobar los autores: ${agents.error.message}`)
    const agentName = new Map((agents.data || []).map((agent) => [agent.id, agent.name]))
    if (agentIds.some((id) => !agentName.has(id))) throw new Error('Algún autor ya no existe en el Panel.')
    const fresh = roles.filter((item, index) => roles.findIndex((other) => other.agentId === item.agentId && other.role.value === item.role.value) === index)
      .filter((item) => !context.contributions.some((row) => row.agentId === item.agentId && row.role === item.role.value))

    const nothing = !Object.keys(changes).length && !fresh.length && !removals.length && !creditChanged
    if (nothing) return { saved: true, unchanged: true, message: 'No hay cambios que guardar.' }

    let piece = context.piece
    let created = false
    if (!piece && (Object.keys(changes).length || fresh.length)) {
      if (!hasCrossGuidePieceData(next, fresh)) throw new Error('Añade algún dato de la Cruz de Guía para crear su ficha.')
      piece = await createPiece(supabase, brotherhood, next, context.asset, undo)
      created = true
    } else if (piece && Object.keys(changes).length) {
      const updated = await supabase.from('heritage_assets').update(changes).eq('entity_id', piece.id).eq('parent_entity_id', brotherhood.id).select('entity_id')
      if (updated.error) throw new Error(`No se pudieron guardar los datos: ${updated.error.message}`)
      if (!updated.data?.length) throw new Error('No tienes permiso para cambiar esta pieza.')
    }

    if (piece && removals.length) {
      const valid = removals.filter((id) => context.contributions.some((row) => row.id === id))
      if (valid.length) {
        const archived = await supabase.from('heritage_interventions').update({ status: 'archived' }).in('id', valid).eq('target_entity_id', piece.id).select('id')
        if (archived.error) throw new Error(`No se pudieron quitar las autorías: ${archived.error.message}`)
      }
    }
    if (piece && fresh.length) {
      const inserted = await supabase.from('heritage_interventions').insert(fresh.map((item) => ({
        target_entity_id: piece.id,
        agent_entity_id: item.agentId,
        intervention_type: item.role.interventionType,
        discipline: item.role.discipline,
        date_from_text: item.year || null,
        status: 'published',
      }))).select('id')
      if (inserted.error) throw new Error(`No se pudieron guardar las autorías: ${inserted.error.message}`)
    }
    let credit = null
    if (creditChanged) {
      credit = normalizeCrossGuideCredit(formData.get('credit'))
      const updated = await supabase.from('media_assets').update({ author_name: credit || null }).eq('id', context.asset.id).select('id')
      if (updated.error) throw new Error(`No se pudo guardar el crédito: ${updated.error.message}`)
    }

    const { error: auditError } = await supabase.from('audit_log').insert({
      actor_user_id: auth.user.id,
      actor_label: auth.user.name,
      action_type: created ? 'create' : 'update',
      object_type: 'heritage_asset',
      object_id: piece?.id || brotherhood.id,
      entity_id: brotherhood.id,
      summary: `${created ? 'Ficha de la Cruz de Guía creada' : 'Datos de la Cruz de Guía cambiados'} desde la web: ${brotherhood.name}`,
      changed_fields: {
        source: 'front_cross_guide_data',
        fields: changes,
        previous: Object.fromEntries(Object.keys(changes).map((name) => [name, context.fields[name] || null])),
        added: fresh.map((item) => ({ agent_entity_id: item.agentId, agent: agentName.get(item.agentId), role: item.role.interventionType, year: item.year || null })),
        archived_interventions: removals,
        ...(creditChanged ? { media_asset_id: context.asset.id, author_name: credit || null, previous_author_name: context.asset.author_name || null } : {}),
        ...(created ? { created_piece: piece, reused_media_asset_id: context.asset?.id || null } : {}),
      },
    })
    if (auditError) console.error('[Hilo Cofrade] No se pudo registrar el cambio de la Cruz de Guía', auditError)

    try { refresh(brotherhood) } catch (error) { console.error('[Hilo Cofrade] Datos guardados, pero no se pudo revalidar toda la navegación', error) }
    return { saved: true, created, message: created ? 'Ficha de la Cruz de Guía creada en Patrimonio.' : 'Datos guardados.' }
  } catch (error) {
    await rollbackPiece(supabase, undo)
    console.error('[Hilo Cofrade] No se pudieron guardar los datos de la Cruz de Guía', error)
    return { error: message(error) }
  }
}
