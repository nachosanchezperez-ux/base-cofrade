-- Colabora · fase 1 (solo esquema, aditiva).
-- El formulario general de aportaciones pasa a tener categorías (igualás,
-- cultos, música, patrimonio, correcciones, documentos) con campos propios.
-- Se reutiliza la misma tabla `contributions`; no se crea otra:
--   · category: categoría editorial elegida por quien aporta;
--   · payload: los campos estructurados de esa categoría (fecha, hora,
--     municipio, lugar, banda, paso…), para que el Panel pueda precargar el
--     alta sin volver a teclear;
--   · linked_object_type / linked_object_id: el registro canónico en el que
--     terminó la aportación al aceptarla (acto, convocatoria o ficha).
-- `entity_id` ya existía: la ficha (Hermandad, banda, paso…) a la que se
-- refiere la aportación.
-- Código publicado: no lee ninguna columna nueva. La PR de código escribe con
-- reintento sin estas columnas mientras la migración no esté aplicada.

ALTER TABLE public.contributions
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_object_type text,
  ADD COLUMN IF NOT EXISTS linked_object_id uuid;

ALTER TABLE public.contributions
  DROP CONSTRAINT IF EXISTS contributions_category_check;
ALTER TABLE public.contributions
  ADD CONSTRAINT contributions_category_check CHECK (
    category IS NULL OR category IN (
      'igualas', 'cultos', 'musica', 'patrimonio', 'correccion', 'documentos', 'sugerencia'
    )
  );

ALTER TABLE public.contributions
  DROP CONSTRAINT IF EXISTS contributions_payload_object_check;
ALTER TABLE public.contributions
  ADD CONSTRAINT contributions_payload_object_check CHECK (
    jsonb_typeof(payload) = 'object' AND pg_column_size(payload) <= 16384
  );

ALTER TABLE public.contributions
  DROP CONSTRAINT IF EXISTS contributions_linked_object_check;
ALTER TABLE public.contributions
  ADD CONSTRAINT contributions_linked_object_check CHECK (
    (linked_object_type IS NULL AND linked_object_id IS NULL)
    OR (
      linked_object_type IN ('entity', 'outing', 'cult', 'crew_event', 'heritage_update')
      AND linked_object_id IS NOT NULL
    )
  );

-- Detección de duplicados en la bandeja: misma ficha y categoría.
CREATE INDEX IF NOT EXISTS contributions_entity_category_idx
  ON public.contributions (entity_id, category, created_at DESC)
  WHERE entity_id IS NOT NULL;

COMMENT ON COLUMN public.contributions.category IS
  'Categoría de Colabora elegida por quien aporta (igualas, cultos, musica, patrimonio, correccion, documentos, sugerencia).';
COMMENT ON COLUMN public.contributions.payload IS
  'Campos estructurados de la categoría, en texto plano validado por el servidor. Nunca se publican solos.';
COMMENT ON COLUMN public.contributions.linked_object_type IS
  'Tipo del registro canónico vinculado al aceptar la aportación.';
COMMENT ON COLUMN public.contributions.linked_object_id IS
  'Identificador del registro canónico vinculado al aceptar la aportación.';

-- Los permisos no cambian: anon sigue sin acceso; solo el servidor inserta y el
-- Panel lee y actualiza con las políticas existentes.
DO $$
BEGIN
  IF has_table_privilege('anon', 'public.contributions', 'select')
    OR has_table_privilege('anon', 'public.contributions', 'insert') THEN
    RAISE EXCEPTION 'Colabora: anon no debe tener acceso a contributions';
  END IF;
END
$$;
