#!/usr/bin/env node
// Lectura posterior: ejecutar independientemente en modo public y full.
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { verifyBackfillReceipt } from '../../lib/integrity/certifier/backfill-receipt.js'
import { CERTIFIER_TABLES, loadCertifierSnapshot } from '../../lib/integrity/certifier/tables.js'
import { BACKFILL_RELATIONS } from '../../lib/sources/relation-target.js'
const {values:a}=parseArgs({options:{receipt:{type:'string'},mode:{type:'string'},out:{type:'string'},'expected-url':{type:'string'}}})
if (!a.receipt || !a.out || !['public','full'].includes(a.mode)) throw new Error('Indica --receipt, --mode public|full y --out.')
const act=JSON.parse(readFileSync(a.receipt,'utf8'))
if (act.mode!=='executed') throw new Error('El expediente no acredita una ejecución completada.')
const url=process.env.NEXT_PUBLIC_SUPABASE_URL
const key=a.mode==='full'?process.env.SUPABASE_SECRET_KEY:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || url!==a['expected-url'] || !key) throw new Error('Destino o credenciales de lectura no concordantes.')
const {createClient}=await import('@supabase/supabase-js')
const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
const names=['entities','sources','source_links',...Object.values(BACKFILL_RELATIONS).map(c=>c.table)]
const tables=Object.fromEntries(names.map(t=>[t,CERTIFIER_TABLES[t]]))
const snapshot=await loadCertifierSnapshot(client,{mode:a.mode,tables})
const result=verifyBackfillReceipt(act.receipt,snapshot)
writeFileSync(a.out,JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'})
console.log(`Certificación ${a.mode}: ${result.verified}/${result.total}.`)
if (result.verified!==result.total) process.exitCode=2
