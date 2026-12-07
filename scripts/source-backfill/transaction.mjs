// Un solo contrato DML, sin migraciones ni funciones privilegiadas.
// Se compara la instantánea completa de fuentes y las relaciones aprobadas bajo
// bloqueos breves. Cualquier divergencia, auditoría fallida o error revierte todo.
const inventoryTables = [
  'entities','brotherhoods','municipalities','brotherhood_images','brotherhood_steps',
  'image_steps','image_authorships','entity_relations','sources','source_links',
]
const allReadTables = [...inventoryTables,'band_release_sources','band_premieres',
  'brotherhood_procession_stats','concert_programs','musical_repertoires','document_imports',
  'crew_event_steps','events','panel_users','bulk_imports','bulk_import_items','audit_log']
const tableArray = allReadTables.map(t => `'public.${t}'::regclass`).join(',')
export const assertCompleteReadSql = `do $hc_read$ begin
  if exists(select 1 from unnest(array[${tableArray}]) t where row_security_active(t)) then
    raise exception 'HC_BACKFILL: la cuenta no dispone de lectura completa; no se certifica.';
  end if;
end $hc_read$;`

export function transactionSql(plan, inventorySql) {
  if (typeof plan?.batchId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(plan.batchId)) throw new Error('Identificador de lote inválido.')
  // JSON se transporta como base64: ninguna nota, nombre o cita se interpreta como SQL.
  const encoded = Buffer.from(JSON.stringify(plan),'utf8').toString('base64')
  return `BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SET LOCAL idle_in_transaction_session_timeout = '30s';
${assertCompleteReadSql}
LOCK TABLE ${[...inventoryTables,'panel_users'].sort().map(t=>'public.'+t).join(', ')} IN SHARE ROW EXCLUSIVE MODE;
DO $hc_apply$
DECLARE
  p jsonb := convert_from(decode('${encoded}', 'base64'), 'UTF8')::jsonb;
  actual_relations jsonb;
  actual_sources jsonb;
  i jsonb;
  link_id uuid;
  member_name text;
  pos integer := 0;
  n integer;
  batch uuid := (p->>'batchId')::uuid;
  reviewer uuid := (p->>'reviewerId')::uuid;
BEGIN
  n := jsonb_array_length(p->'items');
  if n < 1 or n > 200 or n <> jsonb_array_length(p->'relations') then
    raise exception 'HC_BACKFILL: cantidad de registros inválida.';
  end if;
  if clock_timestamp() > (p->>'capturedAt')::timestamptz + interval '10 minutes' then
    raise exception 'HC_BACKFILL: preflight caducado; recertificar.';
  end if;
  select display_name into member_name from public.panel_users where user_id=reviewer and active and role in ('admin','editor');
  if member_name is null then raise exception 'HC_BACKFILL: el revisor no es editor activo.'; end if;
  if exists(select 1 from public.bulk_imports where id=batch) then
    raise exception 'HC_BACKFILL: lote ya registrado; consultar acta, no repetir.';
  end if;
  with inv as (
    ${inventorySql.trim()}
  )
  select
    coalesce(jsonb_agg(item - 'upcoming' order by id) filter(where section='relation' and id in (
      select (x->>'id')::uuid from jsonb_array_elements(p->'items') x)), '[]'::jsonb),
    coalesce(jsonb_agg(item - 'uses' order by id) filter(where section='source'), '[]'::jsonb)
    into actual_relations, actual_sources
    from inv;
  if actual_relations is distinct from p->'relations' or actual_sources is distinct from p->'sources' then
    raise exception 'HC_BACKFILL: cambió el inventario documental o relacional; no se aplicó nada.';
  end if;
  insert into public.bulk_imports(id,label,source_name,source_format,status,expected_items,staged_items,valid_items,invalid_items,applied_items,failed_items,metadata,created_by,completed_at)
    values(batch,'HC-SOURCE-BACKFILL · Fuentes de relaciones','Originales institucionales certificados','json','completed',n,n,n,0,n,0,
      jsonb_build_object('contract','source-backfill-v1','approval_sha256',p->>'approvalSha256','approved_at',p->>'approvedAt','preflight_at',p->>'capturedAt','reviewer_id',reviewer,'reviewer_name',member_name,'operator_db_role',current_user),null,now());
  for i in select value from jsonb_array_elements(p->'items') loop
    if (i->'evidence'->>'fetchedAt')::timestamptz < clock_timestamp() - interval '10 minutes' then
      raise exception 'HC_BACKFILL: original caducado; recertificar.';
    end if;
    -- Se generan los destinos exclusivamente a partir de cuatro familias fijas.
    insert into public.source_links (source_id, brotherhood_image_id, brotherhood_step_id, image_step_id, image_authorship_id, scope, notes)
    values ((i->>'sourceId')::uuid,
      case when i->>'kind'='brotherhood_image' then (i->>'id')::uuid end,
      case when i->>'kind'='brotherhood_step' then (i->>'id')::uuid end,
      case when i->>'kind'='image_step' then (i->>'id')::uuid end,
      case when i->>'kind'='image_authorship' then (i->>'id')::uuid end,
      'relation', i->'payload'->>'notes') returning id into link_id;
    if not exists(select 1 from public.source_links l where l.id=link_id
      and l.source_id=(i->>'sourceId')::uuid and l.scope='relation'
      and l.notes is not distinct from i->'payload'->>'notes'
      and ((i->>'kind'='brotherhood_image' and l.brotherhood_image_id=(i->>'id')::uuid)
        or (i->>'kind'='brotherhood_step' and l.brotherhood_step_id=(i->>'id')::uuid)
        or (i->>'kind'='image_step' and l.image_step_id=(i->>'id')::uuid)
        or (i->>'kind'='image_authorship' and l.image_authorship_id=(i->>'id')::uuid))) then
      raise exception 'HC_BACKFILL: vínculo creado no concordante; revertir.';
    end if;
    insert into public.bulk_import_items(import_id,position,table_name,operation,record,status,result,applied_at)
    values(batch,pos,'source_links','insert',jsonb_build_object('table','source_links','operation','insert','data',i->'payload'),'applied',
      jsonb_build_object('id',link_id,'relation_id',i->>'id','relation_kind',i->>'kind','source_id',i->>'sourceId','relation_hash',i->>'relationHash','document_hash',i->>'documentHash','report_sha256',i->>'reportSha256'),now());
    insert into public.audit_log(actor_user_id,actor_label,action_type,object_type,object_id,entity_id,summary,changed_fields)
    values(null,'HC-SOURCE-BACKFILL · ' || current_user,'link',(i->>'kind') || '_source',link_id,(i->>'contextId')::uuid,'HC-SOURCE-BACKFILL · Fuente de relación vinculada',
      jsonb_build_object('batch_id',batch,'approval_sha256',p->>'approvalSha256','approved_at',p->>'approvedAt','reviewer_id',reviewer,'reviewer_name',member_name,'operator_db_role',current_user,'relation_kind',i->>'kind','relation_id',i->>'id','source_id',i->>'sourceId','relation_hash',i->>'relationHash','document_hash',i->>'documentHash','report_sha256',i->>'reportSha256','evidence',i->'evidence','reason',i->>'reason'));
    pos := pos+1;
  end loop;
  if pos <> n or (select count(*) from public.bulk_import_items where import_id=batch and status='applied') <> n
    or (select count(*) from public.audit_log where changed_fields->>'batch_id'=batch::text and action_type='link') <> n
    then raise exception 'HC_BACKFILL: acta incompleta; revertir lote.'; end if;
END $hc_apply$;
COMMIT;
SELECT jsonb_build_object('batch_id',b.id,'status',b.status,'count',b.applied_items,
  'links',coalesce((SELECT jsonb_agg(i.result ORDER BY i.position) FROM public.bulk_import_items i WHERE i.import_id=b.id AND i.status='applied'),'[]'::jsonb))
  FROM public.bulk_imports b WHERE b.id='${plan.batchId}'::uuid;
`
}
