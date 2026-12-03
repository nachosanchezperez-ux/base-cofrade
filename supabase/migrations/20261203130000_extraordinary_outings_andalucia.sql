-- Extraordinarias de Andalucía · fase 1 (solo esquema, aditiva).
-- Una salida extraordinaria puede existir sin ficha de hermandad, imagen, paso
-- o banda. Las relaciones existentes se conservan; cuando no hay ficha
-- vinculable se usan nombres textuales:
--   · organizador: outings.organizer_name (ya existía);
--   · acompañamiento: outing_music_assignments.band_name_text (ya existía);
--   · imagen protagonista: outings.image_text (nueva).
-- Código publicado: no lee ninguna columna nueva; la PR de código degrada sin
-- error mientras esta migración no esté aplicada.

ALTER TABLE public.outings
  ADD COLUMN IF NOT EXISTS image_text text,
  ADD COLUMN IF NOT EXISTS date_precision text NOT NULL DEFAULT 'day',
  ADD COLUMN IF NOT EXISTS confirmation_status text;

ALTER TABLE public.outings
  DROP CONSTRAINT IF EXISTS outings_date_precision_check;
ALTER TABLE public.outings
  ADD CONSTRAINT outings_date_precision_check
  CHECK (date_precision IN ('day', 'month', 'year'));

ALTER TABLE public.outings
  DROP CONSTRAINT IF EXISTS outings_confirmation_status_check;
ALTER TABLE public.outings
  ADD CONSTRAINT outings_confirmation_status_check
  CHECK (confirmation_status IS NULL OR confirmation_status IN ('confirmed', 'pending'));

COMMENT ON COLUMN public.outings.image_text IS
  'Imagen protagonista en texto cuando no existe ficha vinculable (no crea fichas).';
COMMENT ON COLUMN public.outings.date_precision IS
  'Precisión de outing_date: day (fecha exacta), month (solo mes; outing_date = día 1) o year.';
COMMENT ON COLUMN public.outings.confirmation_status IS
  'confirmed: fecha y hora confirmadas por fuente oficial; pending: anunciada pero por confirmar; NULL: sin indicar (registros anteriores).';

-- Localidades externas a Sevilla: una sola por nombre y provincia.
-- Comprobado el 03/12/2026: 0 duplicados en 85 localidades.
CREATE UNIQUE INDEX IF NOT EXISTS municipalities_province_name_key
  ON public.municipalities (province, lower(name));

-- Directorio público: mismas columnas y orden; se añaden al final la imagen en
-- texto, la precisión, la confirmación y el slug/comunidad de la localidad.
CREATE OR REPLACE VIEW public.extraordinary_outings_directory
WITH (security_invoker = true) AS
SELECT o.id,
    o.slug,
    o.brotherhood_entity_id,
    COALESCE(be.name, o.organizer_name) AS brotherhood_name,
    o.organizer_name,
    o.title,
    o.outing_type,
    o.outing_date,
    o.year,
    o.departure_time,
    o.return_date,
    o.return_time,
    o.reason,
    o.description,
    o.public_notes,
    o.event_status,
    o.municipality_id,
    m.name AS municipality_name,
    m.province,
    o.origin_place_id,
    COALESCE(op.name, o.origin_text) AS origin_place_name,
    o.destination_place_id,
    COALESCE(dp.name, o.destination_text) AS destination_place_name,
    o.route_summary,
    o.hero_image_path,
    o.hero_image_alt,
    o.hero_image_credit,
    o.reference_code,
    o.image_text,
    o.date_precision,
    o.confirmation_status,
    m.slug AS municipality_slug,
    m.autonomous_community
   FROM outings o
     LEFT JOIN entities be ON be.id = o.brotherhood_entity_id
     LEFT JOIN municipalities m ON m.id = o.municipality_id
     LEFT JOIN places op ON op.id = o.origin_place_id
     LEFT JOIN places dp ON dp.id = o.destination_place_id
  WHERE o.status = 'published'::text AND o."character" = 'extraordinary'::text;
