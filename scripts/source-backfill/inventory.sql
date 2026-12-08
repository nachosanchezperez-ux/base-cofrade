-- A single SELECT. The CLI runs it in a read-only repeatable-read transaction.
with relations as (
  select 'brotherhood_image' kind, id, brotherhood_entity_id lhs, image_entity_id rhs,
    status, relation_type role, to_jsonb(r) - 'notes' - 'created_at' details from public.brotherhood_images r
  union all select 'brotherhood_step', id, brotherhood_entity_id, step_entity_id,
    status, relation_type, to_jsonb(r) - 'notes' - 'created_at' from public.brotherhood_steps r
  union all select 'image_step', id, image_entity_id, step_entity_id,
    status, relation_type, to_jsonb(r) - 'notes' - 'created_at' from public.image_steps r
  union all select 'image_authorship', id, image_entity_id, agent_entity_id,
    status, authorship_type, to_jsonb(r) - 'notes' - 'created_at' from public.image_authorships r
), specific as (
  select distinct v.kind, v.id, l.source_id from public.source_links l
  cross join lateral (values ('brotherhood_image', l.brotherhood_image_id), ('brotherhood_step', l.brotherhood_step_id),
    ('image_step', l.image_step_id), ('image_authorship', l.image_authorship_id)) v(kind,id)
  where v.id is not null
  union select r.kind,r.id,l.source_id from relations r join public.source_links l
    on l.scope=concat('relation:',r.kind,':',r.id)
), shared as (
  select distinct l.entity_id,l.source_id from public.source_links l
  where l.entity_id is not null and coalesce(l.scope,'') not like 'relation:%'
), specific_groups as (
  select kind,id,array_agg(source_id order by source_id) ids from specific group by kind,id
), shared_groups as (
  select r.kind,r.id,array_agg(p.source_id order by p.source_id) ids from relations r
  join shared p on p.entity_id=r.lhs join shared q on q.entity_id=r.rhs and q.source_id=p.source_id
  group by r.kind,r.id
), source_usage as (
  -- All public FKs to sources, including two independent columns in procession stats.
  select source_id,'source_links' origin from public.source_links
  union all select source_id,'band_release_sources' from public.band_release_sources
  union all select source_id,'band_premieres' from public.band_premieres
  union all select source_id,'brotherhood_procession_stats' from public.brotherhood_procession_stats
  union all select members_source_id,'brotherhood_procession_stats.members' from public.brotherhood_procession_stats
  union all select source_id,'concert_programs' from public.concert_programs
  union all select source_id,'musical_repertoires' from public.musical_repertoires
  union all select source_id,'document_imports' from public.document_imports
), usage_groups as (
  select source_id,array_agg(distinct origin order by origin) origins from source_usage group by source_id
), parents as (
  select image_entity_id child,brotherhood_entity_id parent from public.brotherhood_images where status='published' and date_to is null
  union select step_entity_id,brotherhood_entity_id from public.brotherhood_steps where status='published' and date_to is null
), upcoming as (
  select cs.step_entity_id,min(ev.event_date) next_date from public.crew_event_steps cs
  join public.events ev on ev.entity_id=cs.event_entity_id join public.entities e on e.id=ev.entity_id
  where cs.status='published' and e.status='published' and ev.event_date>=current_date
    and ev.event_type ilike '%igual%' and coalesce(ev.event_status,'') not in ('cancelled','postponed')
  group by cs.step_entity_id
)
select 'relation' section,r.id, jsonb_build_object(
  'id',r.id,'kind',r.kind,'role',r.role,'details',r.details,'status',r.status,
  'left',jsonb_build_object('id',r.lhs,'name',a.name,'slug',a.slug,'status',a.status),
  'right',jsonb_build_object('id',r.rhs,'name',b.name,'slug',b.slug,'status',b.status),
  'owners',coalesce(owners.items,'[]'::jsonb),'upcoming',u.next_date,
  'linked',coalesce(sp.ids,'{}'::uuid[]),'shared',coalesce(sh.ids,'{}'::uuid[]),
  'parallel_count',(select count(*) from relations x where x.kind=r.kind and x.lhs=r.lhs and x.rhs=r.rhs and x.role is not distinct from r.role),
  'other_edges',array(select distinct er.id from public.entity_relations er join public.source_links sl on sl.entity_relation_id=er.id
    where er.status='published' and ((er.source_entity_id=r.lhs and er.target_entity_id=r.rhs)
    or (er.source_entity_id=r.rhs and er.target_entity_id=r.lhs)) order by er.id)
) item
from relations r left join public.entities a on a.id=r.lhs left join public.entities b on b.id=r.rhs
left join specific_groups sp on sp.id=r.id and sp.kind=r.kind
left join shared_groups sh on sh.id=r.id and sh.kind=r.kind
left join lateral (select jsonb_agg(jsonb_build_object('slug',h.slug,'province',m.province,'types',bh.brotherhood_types) order by h.slug) items
 from public.brotherhoods bh join public.entities h on h.id=bh.entity_id left join public.municipalities m on m.id=bh.municipality_id
 where bh.entity_id=case when r.kind like 'brotherhood_%' then r.lhs end
 or (r.kind not like 'brotherhood_%' and bh.entity_id in(select parent from parents where child in(r.lhs,r.rhs)))) owners on true
left join upcoming u on u.step_entity_id=case when r.kind in ('image_step','brotherhood_step') then r.rhs end
union all
select 'source',s.id,jsonb_build_object('id',s.id,'name',s.name,'url',s.url,'type',s.source_type,'publisher',s.author_or_publisher,
  'uses',coalesce(u.origins,'{}'::text[]))
from public.sources s left join usage_groups u on u.source_id=s.id
