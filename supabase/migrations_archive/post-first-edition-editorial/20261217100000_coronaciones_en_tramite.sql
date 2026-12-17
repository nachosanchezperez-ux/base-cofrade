-- Vírgenes Coronadas · «Camino de la coronación»: imágenes que han iniciado el
-- trámite de su coronación canónica (17/12/2026). Pedido por Nacho el
-- 17/12/2026 («Puedes incorporar a las que han iniciado el trámite como la
-- Inmaculada de Morón»). Solo DML. Idempotente. Aplicado en producción el
-- 17/12/2026 por SQL directo. La ficha de la imagen ya existe (noindex); el
-- «Camino de la coronación» solo se ve al fusionar la PR #1598.
--
-- 1. Inmaculada Concepción, patrona de Morón de la Frontera. El 7/12/2026,
--    último día de la novena en la Parroquia Mayor de San Miguel Arcángel, el
--    delegado diocesano de Hermandades y Cofradías anunció la apertura del
--    expediente. Sin fecha: la dará a conocer el arzobispo.
--    · Imagen nueva, publicada (se sirve noindex mientras la ficha sea escasa,
--      como la Sangre de Huévar) y titular de su asociación. En revisión no se
--      veía: la RLS pública solo deja leer entidades publicadas.
--    · Acontecimiento «Inicio de expediente de coronación», celebrado.
--    · Hermandad: Asociación de Fieles de la Inmaculada Concepción, Patrona de
--      Morón y San Fernando Rey (ya en Hilo). Dos fuentes de prensa.
-- 2. María Santísima de la Piedad (la Sagrada Mortaja, Sevilla). El acto del
--    cabildo de 8/3/2026 ya existía, con su fuente, pero sin enlazar con la
--    imagen ni con la hermandad: se enlaza. No se toca nada más.
--
-- Recuperación:
--   delete from public.source_links where entity_id = 'c0261217-c0e1-4000-8000-000000000001';
--   delete from public.brotherhood_images where image_entity_id = 'c0261217-1a00-4000-8000-000000000001';
--   delete from public.entity_relations where source_entity_id = 'c0261217-c0e1-4000-8000-000000000001';
--   delete from public.entities where id in ('c0261217-c0e1-4000-8000-000000000001', 'c0261217-1a00-4000-8000-000000000001');
--   delete from public.entity_relations where source_entity_id = '880da4bd-fc09-4e1f-b977-5c0de063d0fb'
--     and notes = 'Vírgenes Coronadas · en trámite (17/12/2026)';
--   (las dos fuentes nuevas pueden quedarse: no cuelgan de nada más)

begin;

-- 1 · Inmaculada de Morón
insert into public.entities (id, entity_type, name, slug, status)
select 'c0261217-1a00-4000-8000-000000000001', 'image', 'Inmaculada Concepción', 'inmaculada-concepcion-moron', 'published'
where not exists (select 1 from public.entities where id = 'c0261217-1a00-4000-8000-000000000001' or slug = 'inmaculada-concepcion-moron');

insert into public.images (entity_id, image_type)
select 'c0261217-1a00-4000-8000-000000000001', 'Virgen de Gloria'
where exists (select 1 from public.entities where id = 'c0261217-1a00-4000-8000-000000000001')
  and not exists (select 1 from public.images where entity_id = 'c0261217-1a00-4000-8000-000000000001');

update public.entities set status = 'published', updated_at = now()
where id = 'c0261217-1a00-4000-8000-000000000001' and status = 'review';

insert into public.brotherhood_images (brotherhood_entity_id, image_entity_id, relation_type, status)
select '52c7ddc3-ea53-423e-9c00-e7f0318998b9', 'c0261217-1a00-4000-8000-000000000001', 'titular', 'published'
where exists (select 1 from public.images where entity_id = 'c0261217-1a00-4000-8000-000000000001')
  and not exists (select 1 from public.brotherhood_images
                  where brotherhood_entity_id = '52c7ddc3-ea53-423e-9c00-e7f0318998b9'
                    and image_entity_id = 'c0261217-1a00-4000-8000-000000000001');

insert into public.entities (id, entity_type, name, slug, summary, status)
select 'c0261217-c0e1-4000-8000-000000000001', 'event',
       'Apertura del expediente de coronación canónica de la Inmaculada Concepción de Morón de la Frontera',
       'expediente-coronacion-inmaculada-moron-2026',
       'El 7 de diciembre de 2026 se anunció la apertura del expediente para la coronación canónica de la Inmaculada, patrona de Morón.',
       'published'
where not exists (select 1 from public.entities where id = 'c0261217-c0e1-4000-8000-000000000001' or slug = 'expediente-coronacion-inmaculada-moron-2026');

insert into public.events (entity_id, event_type, event_date, event_date_text, event_category, event_status,
                           brotherhood_entity_id, municipality_id, location_text, description)
select 'c0261217-c0e1-4000-8000-000000000001', 'Inicio de expediente de coronación', date '2026-12-07', '7 de diciembre de 2026',
       'historical', 'held', '52c7ddc3-ea53-423e-9c00-e7f0318998b9', 'c0160037-0201-4000-8000-000000000001',
       'Parroquia Mayor de San Miguel Arcángel',
       'El delegado diocesano de Hermandades y Cofradías anunció la apertura del expediente de coronación canónica durante el último día de la novena. Es el inicio del trámite, no una coronación concedida: la fecha la dará a conocer el arzobispo.'
where exists (select 1 from public.entities where id = 'c0261217-c0e1-4000-8000-000000000001')
  and not exists (select 1 from public.events where entity_id = 'c0261217-c0e1-4000-8000-000000000001');

insert into public.entity_relations (source_entity_id, relation_type, target_entity_id, status, notes)
select 'c0261217-c0e1-4000-8000-000000000001', 'involves', t.id, 'published', t.notes
from (values
  ('c0261217-1a00-4000-8000-000000000001'::uuid, 'Imagen en trámite de coronación'),
  ('52c7ddc3-ea53-423e-9c00-e7f0318998b9'::uuid, null)
) as t(id, notes)
where exists (select 1 from public.events where entity_id = 'c0261217-c0e1-4000-8000-000000000001')
  and exists (select 1 from public.entities e where e.id = t.id)
  and not exists (select 1 from public.entity_relations r
                  where r.source_entity_id = 'c0261217-c0e1-4000-8000-000000000001' and r.target_entity_id = t.id and r.relation_type = 'involves');

-- Un trigger deja en draft la relación si la imagen aún estaba en revisión al
-- crearla (pasó en la primera aplicación): se publica de forma explícita.
update public.entity_relations set status = 'published'
where source_entity_id = 'c0261217-c0e1-4000-8000-000000000001'
  and target_entity_id = 'c0261217-1a00-4000-8000-000000000001'
  and relation_type = 'involves' and status = 'draft';

with new_sources(name, url, source_type, author) as (values
  ('Se inicia el expediente para la coronación canónica de la Inmaculada de Morón', 'https://moroninformacion.es/destacado/se-inicia-el-expediente-para-la-coronacion-canonica-de-la-inmaculada-de-moron/', 'Prensa local', 'Morón Información'),
  ('La Inmaculada de Morón inicia el camino hacia su coronación canónica', 'https://www.elpespunte.es/cofrade/inmaculada-moron-inicia-camino-coronacion-canonica/20261207205751167062.html', 'Prensa cofrade', 'El Pespunte')
)
insert into public.sources (name, url, source_type, author_or_publisher, accessed_at)
select s.name, s.url, s.source_type, s.author, date '2026-12-17'
from new_sources s
where not exists (select 1 from public.sources x where x.url = s.url);

insert into public.source_links (source_id, entity_id, scope, notes)
select s.id, 'c0261217-c0e1-4000-8000-000000000001', 'Vírgenes Coronadas · inicio del trámite', null
from public.sources s
where s.url in (
  'https://moroninformacion.es/destacado/se-inicia-el-expediente-para-la-coronacion-canonica-de-la-inmaculada-de-moron/',
  'https://www.elpespunte.es/cofrade/inmaculada-moron-inicia-camino-coronacion-canonica/20261207205751167062.html'
)
  and exists (select 1 from public.events where entity_id = 'c0261217-c0e1-4000-8000-000000000001')
  and not exists (select 1 from public.source_links l where l.source_id = s.id and l.entity_id = 'c0261217-c0e1-4000-8000-000000000001');

-- 2 · Piedad de la Sagrada Mortaja: enlazar el acto existente
insert into public.entity_relations (source_entity_id, relation_type, target_entity_id, status, notes)
select '880da4bd-fc09-4e1f-b977-5c0de063d0fb', 'involves', t.id, 'published', 'Vírgenes Coronadas · en trámite (17/12/2026)'
from (values
  ('9f174708-1943-4377-b4c0-9260b37afa4f'::uuid),
  ('967703f5-16dd-472f-9098-f12c5ce18dbc'::uuid)
) as t(id)
where exists (select 1 from public.events where entity_id = '880da4bd-fc09-4e1f-b977-5c0de063d0fb')
  and exists (select 1 from public.entities e where e.id = t.id)
  and not exists (select 1 from public.entity_relations r
                  where r.source_entity_id = '880da4bd-fc09-4e1f-b977-5c0de063d0fb' and r.target_entity_id = t.id and r.relation_type = 'involves');

commit;
