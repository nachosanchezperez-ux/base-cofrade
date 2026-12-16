-- HC-PANEL-360 · C1 (aditiva): Colabora admite «Comunicaciones oficiales».
-- Solo amplía la lista de categorías permitidas; no toca filas ni columnas.
-- Vuelta atrás: volver a crear el CHECK sin 'comunicado' (solo si no hay filas
-- con esa categoría).

ALTER TABLE public.contributions
  DROP CONSTRAINT IF EXISTS contributions_category_check;
ALTER TABLE public.contributions
  ADD CONSTRAINT contributions_category_check CHECK (
    category IS NULL OR category IN (
      'igualas', 'cultos', 'musica', 'patrimonio', 'comunicado', 'correccion', 'documentos', 'sugerencia'
    )
  );

COMMENT ON COLUMN public.contributions.category IS
  'Categoría de Colabora elegida por quien aporta (igualas, cultos, musica, patrimonio, comunicado, correccion, documentos, sugerencia).';
