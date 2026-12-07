#!/usr/bin/env node
// Prepara el expediente, o revalida una aprobación sin escribir (por defecto).
// La única vía de ejecución exige --execute y la huella de autorización separada.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { parseArgs } from 'node:util'
import { fetchSourceDocument } from '../../lib/sources/fetch-document.js'
import { sha, urlKey } from './model.mjs'
import { reviewCandidates, approvedItems, parseInventory, revalidateApproved } from './apply-model.mjs'
import { assertCompleteReadSql, transactionSql } from './transaction.mjs'

const { values:a } = parseArgs({ options:{
  report:{type:'string',multiple:true}, approval:{type:'string'}, authorize:{type:'string'},
  out:{type:'string'}, execute:{type:'boolean'}, help:{type:'boolean'}
} })
if (a.help) {
  console.log('node scripts/source-backfill/apply.mjs --report report.json [--report report2.json] --out expediente.json [--approval aprobacion.json] [--execute --authorize SHA256_APROBACION]')
  process.exit(0)
}
if (!a.report?.length || !a.out) throw new Error('Indica --report y --out (archivo nuevo).')
if (a.execute && (!a.approval || !a.authorize)) throw new Error('Apply requiere aprobación editorial explícita y --authorize con su huella.')
if (!a.execute && a.authorize) throw new Error('--authorize solo acompaña a --execute.')
const save = value => writeFileSync(a.out, JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600})
const inventorySql = readFileSync(new URL('./inventory.sql',import.meta.url),'utf8')
const reports = a.report.map(path => {
  const bytes=readFileSync(path)
  return {report:JSON.parse(bytes),reportSha256:sha(bytes)}
})
const candidates=reviewCandidates(reports)
const metadata=candidates.map(({result,...c})=>c)

if (!a.approval) {
  save({mode:'review_only',apply:false,readyForReview:metadata.length,held:reports.reduce((n,r)=>n+r.report.results.length,0)-metadata.length,
    candidates:metadata, approvalTemplate:{version:1,batchId:randomUUID(),reviewerId:'',approvedAt:'',target:{host:'',port:'5432',database:'',user:''},approved:[]}})
  console.log(`Expediente: ${metadata.length} propuestas para revisión; ninguna aprobada ni aplicada.`)
  process.exit(0)
}
const approvalBytes=readFileSync(a.approval), approval=JSON.parse(approvalBytes), approvalSha256=sha(approvalBytes)
if (a.execute && a.authorize !== approvalSha256) throw new Error('La huella de autorización no coincide con la aprobación.')
const approved=approvedItems(approval,candidates)
// El destino se fija de modo explícito, no se acepta un DSN como nombre de BD.
// La cuenta del operador debe estar preexistente y autorizada; no cambia roles.
const target={host:process.env.PGHOST,port:process.env.PGPORT || '5432',database:process.env.PGDATABASE,user:process.env.PGUSER}
if (!target.host || !target.database || !target.user || process.env.PGHOSTADDR || process.env.PGSERVICE || process.env.PGOPTIONS || target.host.includes(',') || !/^[a-zA-Z0-9_-]+$/.test(target.database) ||
    !/^\d+$/.test(target.port) || !approval.target || Object.keys(target).some(k=>target[k]!==approval.target[k])) {
  throw new Error('El destino PG explícito no coincide con el destino aprobado.')
}
const psql = sql => execFileSync('psql',['-X','-w','-q','-A','-t','-v','ON_ERROR_STOP=1',
  '-h',target.host,'-p',target.port,'-d',target.database,'-U',target.user],{
  input:sql,encoding:'utf8',maxBuffer:128*1024*1024,timeout:90_000,env:{...process.env,PGCONNECT_TIMEOUT:'10',PGSSLMODE:['verify-ca','verify-full'].includes(process.env.PGSSLMODE) ? process.env.PGSSLMODE : 'require'}
})
// Selección global, no admite inventarios/capturas externos en la vía de Apply.
const inventory=parseInventory(psql(`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='30s';
${assertCompleteReadSql}
DO $check_approval$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.panel_users WHERE user_id='${approval.reviewerId}'::uuid AND active AND role IN ('admin','editor')) THEN
    RAISE EXCEPTION 'HC_BACKFILL: el revisor no es editor activo.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.bulk_imports WHERE id='${approval.batchId}'::uuid) THEN
    RAISE EXCEPTION 'HC_BACKFILL: lote ya registrado; consultar acta, no repetir.';
  END IF;
END $check_approval$;
SELECT row_to_json(i) FROM ( ${inventorySql} ) i;
COMMIT;`))
const sources=new Map(inventory.sources.map(s=>[s.id,s])), documents=new Map()
for (const c of approved) {
  const source=sources.get(c.sourceId), url=urlKey(source?.url)
  if (!url || url!==urlKey(c.sourceUrl) || documents.has(url)) continue
  try { documents.set(url,{document:await fetchSourceDocument(source.url)}) }
  catch (error) { documents.set(url,{error:error.message}) }
}
const checked=revalidateApproved({approved,inventory,documents,approval,approvalSha256})
if (!checked.ready) {
  save({mode:'dry_run',apply:false,approvalSha256,batchId:approval.batchId,certificate:checked.certificate,blocked:true})
  console.error('Preflight bloqueado: ninguna escritura. Revisar los casos retenidos.')
  process.exit(2)
}
if (!a.execute) {
  save({mode:'dry_run',apply:false,approvalSha256,batchId:approval.batchId,target,certificate:checked.certificate,blocked:false})
  console.log('Preflight superado. Ninguna escritura.')
} else {
  // Comprobar que el destino de acta es libre ANTES de conectar a escritura.
  writeFileSync(a.out,JSON.stringify({mode:'execute_pending',batchId:approval.batchId,approvalSha256,
    note:'Si la ejecución se interrumpe, consultar bulk_imports antes de repetir.'},null,2)+'\n',{flag:'wx',mode:0o600})
  console.log(`Lote ${approval.batchId}; consultar el historial si se interrumpe la conexión.`)
  // No reintentar ante resultado incierto. La BD bloquea la repetición del UUID.
  let receipt
  try { receipt=JSON.parse(psql(transactionSql(checked.plan,inventorySql)).trim()) }
  catch { throw new Error(`No se obtuvo acta definitiva. Verificar bulk_imports por UUID ${approval.batchId} antes de repetir. No hay reintento automático.`) }
  const expected = new Map(approved.map(c=>[c.id,c]))
  if (receipt.batch_id!==approval.batchId || receipt.status!=='completed' || receipt.count!==approved.length ||
    !Array.isArray(receipt.links) || receipt.links.length!==approved.length ||
    new Set(receipt.links.map(l=>l.relation_id)).size!==approved.length ||
    new Set(receipt.links.map(l=>l.id)).size!==approved.length ||
    receipt.links.some(l=>!l.id || expected.get(l.relation_id)?.sourceId!==l.source_id || expected.get(l.relation_id)?.kind!==l.relation_kind ||
      expected.get(l.relation_id)?.relationHash!==l.relation_hash || expected.get(l.relation_id)?.documentHash!==l.document_hash))
    throw new Error('Acta no concordante; verificar el lote en Supabase.')
  writeFileSync(a.out,JSON.stringify({mode:'executed',approvalSha256,receipt,certificate:checked.certificate},null,2)+'\n',{mode:0o600})
  console.log(`Lote registrado: ${receipt.count} vínculos y auditorías dentro de una transacción.`)
}
