import { BACKFILL_RELATIONS, relationTarget, matchesRelationSource } from '../../sources/relation-target.js'
import { normalizeSourceUrl } from '../../sources/source-url.js'

function urlKey(url) {
  try { return normalizeSourceUrl(url) } catch { return null }
}

// Certificación posterior del recibo; misma interpretación FK/scope del Panel.
export function verifyBackfillReceipt(receipt,snapshot) {
  if (receipt?.status !== 'completed' || !Number.isInteger(receipt.count) || receipt.count < 1 || receipt.count > 200 ||
    !Array.isArray(receipt.links) || receipt.links.length !== receipt.count ||
    new Set(receipt.links.map(l=>l.id)).size!==receipt.count ||
    new Set(receipt.links.map(l=>l.relation_id)).size!==receipt.count) throw new Error('Acta de backfill incompleta o inválida.')
  const entities=new Map((snapshot.entities||[]).map(e=>[e.id,e]))
  const sources=new Map((snapshot.sources||[]).map(s=>[s.id,s]))
  const urlCounts=new Map()
  for (const source of sources.values()) { const key=urlKey(source.url); if (key) urlCounts.set(key,(urlCounts.get(key)||0)+1) }
  const links=snapshot.source_links||[], byId=new Map(links.map(l=>[l.id,l]))
  const relations=new Map(Object.entries(BACKFILL_RELATIONS).map(([kind,c])=>[kind,new Map((snapshot[c.table]||[]).map(r=>[r.id,r]))]))
  const result=receipt.links.map(item=>{
    const kind=item.relation_kind, config=Object.hasOwn(BACKFILL_RELATIONS,kind)&&BACKFILL_RELATIONS[kind]
    const relation=relations.get(kind)?.get(item.relation_id)
    const link=byId.get(item.id), source=sources.get(item.source_id), target=link&&relationTarget(link)
    const errors=[]
    if (!config || !relation || relation.status!=='published' ||
      [relation[config.left],relation[config.right]].some(id=>entities.get(id)?.status!=='published')) errors.push('Relación o extremos no visibles/publicados.')
    if (!source) errors.push('Fuente no visible.')
    else if (!urlKey(source.url) || urlCounts.get(urlKey(source.url))!==1) errors.push('URL de Fuente ausente o equivalente a otra.')
    if (!link || link.source_id!==item.source_id || target?.mode!=='fk' || link.scope!=='relation' || !matchesRelationSource(link,kind,item.relation_id,relation?.[config?.left])) errors.push('Vínculo canónico no visible o no concordante.')
    if (relation && source && config) {
      const url=urlKey(source.url)
      const equivalent=links.filter(l=>matchesRelationSource(l,kind,item.relation_id,relation[config.left]) &&
        (l.source_id===source.id || (url && urlKey(sources.get(l.source_id)?.url)===url)))
      if (equivalent.length!==1) errors.push('No existe un único vínculo equivalente visible.')
    }
    return {relationId:item.relation_id,linkId:item.id,sourceId:item.source_id,verified:errors.length===0,errors}
  })
  return {mode:snapshot.mode,dryRun:true,batchId:receipt.batch_id,total:receipt.count,verified:result.filter(r=>r.verified).length,results:result}
}
