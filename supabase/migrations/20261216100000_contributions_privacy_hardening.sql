-- HC-PANEL-360 · C2: privacidad de Colabora.
--
-- 1. El correo de quien aporta y la huella antiabuso dejan de ser legibles por
--    API para el Panel: solo la administración ve el correo, mediante una función
--    que comprueba el rol. RLS es por filas; esto lo hace por columnas.
-- 2. El Panel solo puede modificar las columnas editoriales, nunca el contacto,
--    el consentimiento ni la huella.
--
-- hc-despliegue: tolerante
-- Si el código llega antes que la migración, la función aún no existe: la bandeja
-- muestra «No se pudo leer el correo» y nada falla. Si la migración llega antes,
-- solo la ficha de una aportación en el Panel falla unos minutos (hoy hay 0).
--
-- No borra ni modifica filas. Vuelta atrás:
--   grant select, update on public.contributions to authenticated;
--   drop function public.panel_contribution_contact_email(uuid);

revoke select, update on public.contributions from authenticated;

grant select (
  id, contribution_type, entity_id, title, description, source_url, contact_name,
  status, created_at, updated_at, page_url, source_urls, photo_credit, photo_alt_text,
  rights_confirmed, privacy_version, consented_at, submission_hash, assigned_to,
  reviewed_by, reviewed_at, resolved_at, internal_notes, resolution_summary, expires_at,
  category, payload, linked_object_type, linked_object_id
) on public.contributions to authenticated;

grant update (
  contribution_type, entity_id, title, description, status, updated_at, assigned_to,
  reviewed_by, reviewed_at, resolved_at, internal_notes, resolution_summary,
  category, payload, linked_object_type, linked_object_id
) on public.contributions to authenticated;

create or replace function public.panel_contribution_contact_email(p_contribution_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select contribution.contact_email
  from public.contributions as contribution
  where contribution.id = p_contribution_id
    and (select public.current_panel_role()) = 'admin'
$$;

revoke all on function public.panel_contribution_contact_email(uuid) from public, anon;
grant execute on function public.panel_contribution_contact_email(uuid) to authenticated;

comment on function public.panel_contribution_contact_email(uuid) is
  'Correo de contacto de una aportación de Colabora. Devuelve NULL si quien pregunta no es administrador del Panel.';
