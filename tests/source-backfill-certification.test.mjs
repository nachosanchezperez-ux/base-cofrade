import test from 'node:test'
import assert from 'node:assert/strict'
import { certifyBackfill } from '../lib/integrity/certifier/backfill.js'
import { relationSourceIssues } from '../lib/integrity/certifier/relation-sources.js'
import { backfillLink, relationTarget, matchesRelationSource, BACKFILL_RELATIONS } from '../lib/sources/relation-target.js'
import { relationFingerprint } from '../scripts/source-backfill/model.mjs'

const kind = 'brotherhood_image'
const url = 'https://example.org/titulares'
const time = '2026-12-07T12:00:00Z'
const sha = 'a'.repeat(64)
const relation = { id: 'r', kind, role: 'titular', status: 'published', left: { id:'h', slug:'h', status:'published' }, right:{ id:'i', slug:'i', status:'published' }, details: {}, owners: [], linked: [], other_edges: [], shared:['s'], parallel_count:1 }
const source = { id: 's', url }
const evidence = { sourceId:'s', requestedUrl:url, url, hash:sha, relationHash:relationFingerprint(relation), quote:'Titular', fetchedAt:time, reviewedAt:time }
const result = { id:'r', kind, status:'CONFIRMED', relationHash:evidence.relationHash, evidence, reason:'La ficha confirma la titularidad.', proposal:backfillLink(kind,'r','s','La ficha confirma la titularidad. — Titular') }
const documents = new Map([[url,{document:{url, contentSha256:sha,text:'Titular',fetchedAt:time,truncated:false}}]])
const input = { results:[result], rows:[relation], sources:[source], documents, fingerprint:relationFingerprint }
const run = extra => certifyBackfill({...input,...extra})

test('contrato: las cuatro FK y los scopes históricos apuntan a una sola relación', () => {
  for (const [k,c] of Object.entries(BACKFILL_RELATIONS)) {
    const fk=backfillLink(k,'r','s','nota')
    assert.deepEqual(relationTarget(fk), {kind:k,id:'r',mode:'fk'})
    assert.equal(matchesRelationSource(fk,k,'r','h'),true)
    assert.equal(Object.hasOwn(fk,'entity_id'),false)
    const old={entity_id:'h',scope:`relation:${k}:r` }
    assert.equal(matchesRelationSource(old,k,'r','h'),true)
    assert.equal(matchesRelationSource(old,k,'r','otro'),false)
    assert.equal(matchesRelationSource({...fk,scope:`relation:${k}:otro`},k,'r','h'),false)
    assert.equal(matchesRelationSource({...fk,entity_id:'h'},k,'r','h'),false)
    assert.equal(fk[c.column],'r')
  }
})
test('certificador: solo preparada para revisión, no Apply', () => {
  const out=run()
  assert.deepEqual([out.ready,out.held,out.apply],[1,0,false])
  assert.equal(out.decisions[0].status,'READY_FOR_REVIEW')
})
test('certificador bloquea enlace existente, arista paralela, inventario antiguo o extremo oculto', () => {
  for (const patch of [{linked:['s']},{other_edges:['x']},{parallel_count:2},{parallel_count:undefined},{right:{...relation.right,status:'draft'}},{shared:[]}]) assert.equal(run({rows:[{...relation,...patch}]}).held,1)
})
test('certificador bloquea fuente equivalente, texto cambiado, propuesta alterada y repetición', () => {
  assert.equal(run({sources:[source,{id:'s2',url:url+'/?utm_source=x'}]}).held,1)
  assert.equal(run({documents:new Map([[url,{document:{...documents.get(url).document,text:'Otro'}}]])}).held,1)
  assert.equal(run({results:[{...result,proposal:{...result.proposal,entity_id:'h'}}]}).held,1)
  assert.equal(run({results:[{...result,proposal:{...result.proposal,notes:'Otro'}}]}).held,1)
  assert.equal(run({results:[result,result]}).held,2)
  assert.equal(run({results:[{...result,status:'REVIEW_REQUIRED'}]}).held,1)
})
test('certificador diario detecta equivalencia FK/scope y contexto incorrecto, sin falsa alarma por otra relación', () => {
  const tables={brotherhood_images:[{id:'r',status:'published',brotherhood_entity_id:'h',image_entity_id:'i'}],entities:[{id:'h',status:'published'},{id:'i',status:'published'}],sources:[source,{id:'s2',url:url+'/'}],source_links:[{id:'1',...backfillLink(kind,'r','s','nota')},{id:'2',source_id:'s2',entity_id:'h',scope:'relation:brotherhood_image:r'},{id:'3',source_id:'s2',entity_id:'otro',scope:'relation:brotherhood_image:r'}]}
  const cx={rows:t=>tables[t]||[],scope:{has:id=>id==='r'},mode:'full',name:id=>id}
  const out=relationSourceIssues(cx)
  assert.equal(out.inspected,3)
  assert.equal(out.issues.length,2)
  assert.match(out.issues[0].reason,/duplicada/)
  assert.match(out.issues[1].reason,/destino/)
})
test('lectura pública no llama huérfano a un destino oculto', () => {
  const cx={rows:t=>t==='source_links'?[{id:'1',...backfillLink(kind,'r','s','nota')}]:[],scope:{has:()=>true},mode:'public',name:id=>id}
  assert.equal(relationSourceIssues(cx).issues.length,0)
})
