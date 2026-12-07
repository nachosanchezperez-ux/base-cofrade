// Ficha visual de la Hermandad: funciones puras que reutilizan las fotografías
// ya publicadas. No añaden imágenes ni datos nuevos.

// Estrenos y restauraciones sin foto propia: si la pieza a la que pertenecen es
// una imagen o un paso de la Hermandad con fotografía, se muestra esa foto,
// rotulada con lo que se ve («En la foto: …») para no confundirla con la pieza
// estrenada o restaurada.
export function updatesWithTargetPhotos(updates = [], coverMedia = new Map(), targets = []) {
  const names = new Map(targets.filter((item) => item?.id && item?.nombre).map((item) => [String(item.id), item.nombre]))
  return (Array.isArray(updates) ? updates : []).map((update) => {
    if (String(update?.imagen?.src || '').trim()) return update
    const id = String(update?.objetivoId || '')
    const media = id && names.has(id) ? coverMedia?.get?.(id) : null
    if (!media?.path) return update
    const name = names.get(id)
    return {
      ...update,
      imagen: {
        src: media.path,
        alt: media.alt || `Fotografía de ${name}`,
        credito: String(media.credit || '').replace(/^Fotograf[ií]a\s*·\s*/i, ''),
        enFoto: name,
      },
    }
  })
}
