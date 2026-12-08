import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reviewCandidates, approvedItems, parseInventory, revalidateApproved } from '../scripts/source-backfill/apply-model.mjs'
import { transactionSql } from '../scripts/source-backfill/transaction.mjs'
import { relationFingerprint, sha } from '../scripts/source-backfill/model.mjs'
import { backfillLink } from '../lib/sources/relation-target.js'

const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`
const url='https://example.org/titulares', hash='a'.repeat(64)
const now=new Date().toISOString()
const kind='brotherhood_image'
const source={id:uid(4),name:'Fuente',url,type:'Web oficial',publisher:'Consejo',uses:[]}
const baseRelation={id:uid(5), kind, role:'titular', status:'published', details:{}, left:{id:uid(1),name:'Hermandad',slug:'hd',status:'published'},right:{id:uid(2),name:'Imagen',slug:'imagen',status:'published'},owners:[], upcoming:null,linked:[],shared:[source.id],other_edges:[],parallel_count:1}
const approvalId=uid(8)
const reviewFor=(row, status='READY_FOR_REVIEW')=>{
  const evidence={sourceId:source.id,hash,relationHash:relationFingerprint(row),requestedUrl:url,url,quote:'Titular',fetchedAt:now,reviewedAt:now,method:'editorial_reading'}
  const result={id:row.id,kind:row.kind, status:status==='READY_FOR_REVIEW'?'CONFIRMED':'REVIEW_REQUIRED',relationHash:evidence.relationHash,left:row.left,right:row.right,evidence,reason:'Consta como titular.',proposal:backfillLink(row.kind,row.id,source.id,'Consta como titular. — Titular')}
  const decision={id:row.id,kind:row.kind,status,sourceId:source.id,relationHash:evidence.relationHash,documentHash:hash}
  return {result,decision}
}
function reportFor(rows, held=[]) {
  const entries=rows.map(r=>reviewFor(r,held.includes(r.id)?'HOLD':'READY_FOR_REVIEW'))
  const report={mode:'proposal_only',results:entries.map(e=>e.result),certification:{mode:'read_only',apply:false,decisions:entries.map(e=>e.decision)}}
  return {report,reportSha256:sha(JSON.stringify(report))}
}
const documents=new Map([[url,{document:{url,contentSha256:hash,text:'Titular',fetchedAt:now,truncated:false}}]])
function approvalFor(candidates) {
  return {version:1,batchId:approvalId,reviewerId:uid(7),approvedAt:now,target:{host:'local',port:'5432',database:'test',user:'editor'},approved:candidates.map(({id,sourceId,relationHash,documentHash,reportSha256})=>({id,sourceId,relationHash,documentHash,reportSha256}))}
}
function preflight(rows=[baseRelation], sources=[source]) {
  const candidates=reviewCandidates([reportFor(rows)])
  const approval=approvalFor(candidates)
  const approved=approvedItems(approval,candidates)
  return {approved,approval,approvalSha256:sha(JSON.stringify(approval)),inventory:{rows,sources},documents}
}
test('selección explícita: HOLD nunca es autorizable y los informes no equivalen a aprobación',()=>{
  const second={...baseRelation,id:uid(6)}
  const c=reviewCandidates([reportFor([baseRelation,second],[second.id])])
  assert.equal(c.length,1)
  assert.throws(()=>approvedItems({...approvalFor(c),approved:[]},c),/No hay selección/)
  assert.throws(()=>approvedItems({...approvalFor(c),approved:[{...approvalFor(c).approved[0],id:second.id}]},c),/no certificada/)
  assert.throws(()=>approvedItems({...approvalFor(c),approved:[{...approvalFor(c).approved[0],documentHash:'b'.repeat(64)}]},c),/versión documental/)
  assert.throws(()=>reviewCandidates([reportFor([baseRelation]),reportFor([baseRelation])]),/repetida/)
})
test('revalidación fresca: documentos alterados, enlace sobrevenido, catálogo duplicado y capturas caducadas bloquean todo',()=>{
  const args=preflight()
  assert.equal(revalidateApproved(args).ready,true)
  for(const variant of [
    {documents:new Map([[url,{document:{...documents.get(url).document,contentSha256:'b'.repeat(64)}}]])},
    {inventory:{rows:[{...baseRelation,linked:[source.id]}],sources:[source]}},
    {inventory:{rows:[baseRelation],sources:[source,{...source,id:uid(9),url:url+'/?utm_source=x'}]}},
    {capturedAt:Date.now()+11*60_000},
  ]) assert.equal(revalidateApproved({...args,...variant}).ready,false)
})
test('plan de escritura solo usa un destino y SQL parametrizado por transporte base64',()=>{
  const {plan}=revalidateApproved(preflight())
  assert.equal(plan.items[0].payload.brotherhood_image_id,baseRelation.id)
  const sql=transactionSql(plan,'SELECT null::text section,null::uuid id,null::jsonb item')
  assert.match(sql,/^BEGIN;/)
  assert.match(sql,/SHARE ROW EXCLUSIVE MODE/)
  assert.match(sql,/actual_relations is distinct from/)
  assert.match(sql,/insert into public\.bulk_import_items/)
  assert.match(sql,/insert into public\.audit_log/)
  assert.match(sql,/COMMIT;/)
  assert.doesNotMatch(sql,/Consta como titular\./)
  assert.throws(()=>transactionSql({...plan,batchId:"'invalid"},'SELECT 1'),/inválido/)
})
test('CLI: expediente sin aprobación es de solo lectura; --execute sin autorización se bloquea antes de conectar',(t)=>{
  const root=mkdtempSync(join(tmpdir(),'hc-apply-test-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const path=join(root,'report.json'),out=join(root,'out.json')
  writeFileSync(path,JSON.stringify(reportFor([baseRelation]).report))
  execFileSync(process.execPath,['scripts/source-backfill/apply.mjs','--report',path,'--out',out])
  const plan=JSON.parse(readFileSync(out,'utf8'))
  assert.equal(plan.readyForReview,1)
  assert.deepEqual(plan.approvalTemplate.approved,[])
  assert.equal(plan.apply,false)
  assert.throws(()=>execFileSync(process.execPath,['scripts/source-backfill/apply.mjs','--report',path,'--out',join(root,'fail.json'),'--execute'],{stdio:'pipe'}),/requiere aprobación/)
})

// La prueba SQL opcional usa un motor PostgreSQL efímero en memoria, nunca la BD
// del proyecto. Instalar PGlite fuera del repositorio y pasar la ruta de su módulo.
test('PostgreSQL efímero: lote completo, colisión y rollback de auditoría', {skip:!process.env.HC_TEST_PGLITE},async()=>{
  const {PGlite}=await import(process.env.HC_TEST_PGLITE)
  const db=new PGlite()
  const inventorySql=readFileSync(new URL('../scripts/source-backfill/inventory.sql',import.meta.url),'utf8')
  const fixture=readFileSync(new URL('./source-backfill-transaction.fixture.sql',import.meta.url),'utf8')
  try {
    await db.exec(fixture)
    await db.exec(`
      insert into public.entities values ('${uid(1)}','Hermandad','hd','published'),('${uid(2)}','Imagen','imagen','published'),('${uid(3)}','Imagen 2','imagen2','published');
      insert into public.sources values ('${source.id}','Fuente','${url}','Web oficial','Consejo');
      insert into public.brotherhood_images(id,brotherhood_entity_id,image_entity_id,status,relation_type) values ('${uid(5)}','${uid(1)}','${uid(2)}','published','titular'),('${uid(6)}','${uid(1)}','${uid(3)}','published','titular');
      insert into public.source_links(source_id,entity_id) values ('${source.id}','${uid(1)}'),('${source.id}','${uid(2)}'),('${source.id}','${uid(3)}');
      insert into public.panel_users values ('${uid(7)}','Revisor de prueba','editor',true);
    `)
    const raw=await db.query(inventorySql)
    const inventory=parseInventory(raw.rows.map(r=>JSON.stringify(r)).join('\n'))
    const c=reviewCandidates([reportFor(inventory.rows)])
    const approval=approvalFor(c)
    const checked=revalidateApproved({approved:approvedItems(approval,c),inventory,documents,approval,approvalSha256:sha(JSON.stringify(approval))})
    assert.equal(checked.ready,true)
    const sql=transactionSql(checked.plan,inventorySql)
    const count=async table=>Number((await db.query(`select count(*) from public.${table}`)).rows[0].count)
    await db.exec(`update public.panel_users set active=false where user_id='${uid(7)}'`)
    await assert.rejects(()=>db.exec(sql),/revisor no es editor activo/)
    await db.exec('rollback')
    assert.equal(await count('bulk_imports'),0)
    await db.exec(`update public.panel_users set active=true where user_id='${uid(7)}'`)
    // Fuente añadida al catálogo después del dry-run: debe abortar antes de insertar.
    await db.exec(`insert into public.sources values ('${uid(9)}','Otra','https://example.org/otra','web','Otro')`)
    await assert.rejects(()=>db.exec(sql),/cambió el inventario/)
    await db.exec('rollback')
    assert.equal(await count('bulk_imports'),0)
    await db.exec(`delete from public.sources where id='${uid(9)}'`)
    // Vínculo de scope antiguo añadido después del preflight: también bloquea.
    await db.exec(`insert into public.source_links(source_id,entity_id,scope) values ('${source.id}','${uid(1)}','relation:brotherhood_image:${uid(5)}')`)
    await assert.rejects(()=>db.exec(sql),/cambió el inventario/)
    await db.exec('rollback')
    assert.equal(await count('bulk_imports'),0)
    await db.exec(`delete from public.source_links where scope='relation:brotherhood_image:${uid(5)}'`)
    // Simular fallo de auditoría en la segunda fila: los dos vínculos y el lote revierten.
    await db.exec(`alter table public.audit_log add constraint reject_second check (changed_fields->>'relation_id' <> '${uid(6)}')`)
    await assert.rejects(()=>db.exec(sql),/reject_second/)
    await db.exec('rollback')
    assert.deepEqual(await Promise.all(['source_links','bulk_imports','bulk_import_items','audit_log'].map(count)),[3,0,0,0])
    await db.exec('alter table public.audit_log drop constraint reject_second')
    const results=await db.exec(sql)
    assert.equal(results.at(-1).rows[0].jsonb_build_object.count,2)
    assert.equal(results.at(-1).rows[0].jsonb_build_object.links.length,2)
    assert.deepEqual(await Promise.all(['source_links','bulk_imports','bulk_import_items','audit_log'].map(count)),[5,1,2,2])
    await assert.rejects(()=>db.exec(sql),/lote ya registrado/)
    await db.exec('rollback')
    assert.deepEqual(await Promise.all(['source_links','bulk_imports','bulk_import_items','audit_log'].map(count)),[5,1,2,2])
  } finally { await db.close() }
})

test('certificación posterior: vínculo FK visible y único, no basta una fuente de ficha',async()=>{
  const {verifyBackfillReceipt}=await import('../lib/integrity/certifier/backfill-receipt.js')
  const id=uid(10),receipt={batch_id:approvalId,status:'completed',count:1,links:[{id,relation_id:baseRelation.id,relation_kind:kind,source_id:source.id}]}
  const snapshot={mode:'public',entities:[baseRelation.left,baseRelation.right],sources:[source],brotherhood_images:[{id:baseRelation.id,brotherhood_entity_id:baseRelation.left.id,image_entity_id:baseRelation.right.id,status:'published'}],source_links:[{id,...backfillLink(kind,baseRelation.id,source.id,'nota')}]}
  assert.equal(verifyBackfillReceipt(receipt,snapshot).verified,1)
  assert.equal(verifyBackfillReceipt(receipt,{...snapshot,source_links:[{id,source_id:source.id,entity_id:baseRelation.left.id,scope:'entity'}]}).verified,0)
  assert.equal(verifyBackfillReceipt(receipt,{...snapshot,source_links:[...snapshot.source_links,{id:uid(11),source_id:source.id,entity_id:baseRelation.left.id,scope:'relation:brotherhood_image:'+baseRelation.id}]}).verified,0)
  assert.equal(verifyBackfillReceipt(receipt,{...snapshot,entities:[baseRelation.left]}).verified,0)
  assert.equal(verifyBackfillReceipt(receipt,{...snapshot,sources:[source,{...source,id:uid(12),url:url+'/'}]}).verified,0)
})
