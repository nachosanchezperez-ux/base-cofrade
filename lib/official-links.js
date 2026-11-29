// Web y redes oficiales de una entidad.
//
// La fuente principal es `entity_social_links`. Las columnas antiguas de la
// Hermandad (`website_url`, `instagram_url`) solo completan la plataforma que
// falte: antes se descartaban en cuanto había un solo enlace en la tabla, y la
// ficha (y su `sameAs`) perdía la web oficial.

function normalizedUrl(url = '') {
  return String(url).trim().replace(/\/+$/, '').toLowerCase()
}

export function mergeOfficialLinks(socialLinks = [], { websiteUrl = null, instagramUrl = null } = {}) {
  const links = Array.isArray(socialLinks) ? socialLinks.filter((link) => link?.url) : []
  const platforms = new Set(links.map((link) => link.platform))
  const urls = new Set(links.map((link) => normalizedUrl(link.url)))
  const legacy = [
    websiteUrl ? { id: 'legacy-website', platform: 'website', url: websiteUrl, label: 'Web oficial' } : null,
    instagramUrl ? { id: 'legacy-instagram', platform: 'instagram', url: instagramUrl, label: 'Instagram' } : null,
  ].filter((link) => link && !platforms.has(link.platform) && !urls.has(normalizedUrl(link.url)))

  // La web va primero, como en el bloque de la ficha cuando solo había columnas antiguas.
  const website = legacy.filter((link) => link.platform === 'website')
  const others = legacy.filter((link) => link.platform !== 'website')
  return [...website, ...links, ...others]
}
