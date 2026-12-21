-- Vírgenes Coronadas · «Camino de la coronación»: cabildo general
-- extraordinario de la Hermandad de la Sed (Sevilla) para aprobar la propuesta
-- de coronación canónica de Santa María de Consolación Madre de la Iglesia.
-- Pedido por Nacho el 17/12/2026 («puedes incorporar el cabildo que va a tener
-- lugar de la Virgen de Consolación»). Solo DML. Idempotente. Aplicado en
-- producción el 17/12/2026 por SQL directo (solo se ve al fusionar la PR #1598).
--
-- Jueves 18/02/2027, casa de hermandad (calle Alejandro Collantes, 93), tras el
-- cabildo general ordinario de salida. Punto único: aprobación de la propuesta.
-- Es una convocatoria: se carga como anunciada (announced). Si se aprueba, pasa
-- a celebrada (held); si no, a cancelada y sale del «Camino».
-- Imagen y Hermandad ya existen y están publicadas.
--
-- Recuperación:
--   delete from public.source_links where entity_id = 'c0261217-c0e1-4000-8000-000000000002';
--   delete from public.entity_relations where source_entity_id = 'c0261217-c0e1-4000-8000-000000000002';
--   delete from public.entities where id = 'c0261217-c0e1-4000-8000-000000000002';

begin;

insert into public.entities (id, entity_type, name, slug, summary, status)
select 'c0261217-c0e1-4000-8000-000000000002', 'event',
       'Cabildo general extraordinario para aprobar la propuesta de coronación canónica de Santa María de Consolación Madre de la Iglesia',
       'cabildo-propuesta-coronacion-consolacion-sed-2027',
       'La Hermandad de la Sed somete a sus hermanos, el 18 de febrero de 2027, la propuesta de coronación canónica de Santa María de Consolación Madre de la Iglesia.',
       'published'
where not exists (select 1 from public.entities where id = 'c0261217-c0e1-4000-8000-000000000002' or slug = 'cabildo-propuesta-coronacion-consolacion-sed-2027');

insert into public.events (entity_id, event_type, event_date, event_date_text, event_category, event_status,
                           brotherhood_entity_id, municipality_id, location_text, description)
select 'c0261217-c0e1-4000-8000-000000000002', 'Cabildo de propuesta de coronación', date '2027-02-18', '18 de febrero de 2027',
       'historical', 'announced', '7a576010-348d-4ec1-a253-00ec9849dcd8', 'ca85889c-21fe-4367-8477-a57656b25da4',
       'Casa de hermandad, calle Alejandro Collantes, 93',
       'Cabildo general extraordinario, tras el cabildo general ordinario de salida, con un único punto: la aprobación de la propuesta de coronación canónica de Santa María de Consolación Madre de la Iglesia. Es una convocatoria, no una coronación concedida.'
where exists (select 1 from public.entities where id = 'c0261217-c0e1-4000-8000-000000000002')
  and not exists (select 1 from public.events where entity_id = 'c0261217-c0e1-4000-8000-000000000002');

insert into public.entity_relations (source_entity_id, relation_type, target_entity_id, status, notes)
select 'c0261217-c0e1-4000-8000-000000000002', 'involves', t.id, 'published', t.notes
from (values
  ('3258ab18-7e18-489e-a77f-cdaa46d6e25c'::uuid, 'Imagen propuesta para la coronación'),
  ('7a576010-348d-4ec1-a253-00ec9849dcd8'::uuid, null)
) as t(id, notes)
where exists (select 1 from public.events where entity_id = 'c0261217-c0e1-4000-8000-000000000002')
  and exists (select 1 from public.entities e where e.id = t.id and e.status = 'published')
  and not exists (select 1 from public.entity_relations r
                  where r.source_entity_id = 'c0261217-c0e1-4000-8000-000000000002' and r.target_entity_id = t.id and r.relation_type = 'involves');

with new_sources(name, url, source_type, author) as (values
  ('Cabildo General Extraordinario para aprobar la propuesta de Coronación Canónica de Santa María de Consolación Madre de la Iglesia', 'https://www.artesacro.org/Noticia/Ver/170328/ultima-hora-cabildo-general-extraordinario-aprobar-propuesta-coronacion', 'Prensa cofrade', 'ArteSacro'),
  ('La Sed votará en febrero la propuesta de coronación canónica de la Virgen de Consolación', 'https://www.andaluciainformacion.es/sevilla/la-pasion/sed-votara-febrero-propuesta-coronacion-canonica-virgen-consolacion/202612161302363567547.html', 'Prensa', 'Andalucía Información')
)
insert into public.sources (name, url, source_type, author_or_publisher, accessed_at)
select s.name, s.url, s.source_type, s.author, date '2026-12-17'
from new_sources s
where not exists (select 1 from public.sources x where x.url = s.url);

insert into public.source_links (source_id, entity_id, scope, notes)
select s.id, 'c0261217-c0e1-4000-8000-000000000002', 'Vírgenes Coronadas · cabildo de la propuesta', null
from public.sources s
where s.url in (
  'https://www.artesacro.org/Noticia/Ver/170328/ultima-hora-cabildo-general-extraordinario-aprobar-propuesta-coronacion',
  'https://www.andaluciainformacion.es/sevilla/la-pasion/sed-votara-febrero-propuesta-coronacion-canonica-virgen-consolacion/202612161302363567547.html'
)
  and exists (select 1 from public.events where entity_id = 'c0261217-c0e1-4000-8000-000000000002')
  and not exists (select 1 from public.source_links l where l.source_id = s.id and l.entity_id = 'c0261217-c0e1-4000-8000-000000000002');

commit;
