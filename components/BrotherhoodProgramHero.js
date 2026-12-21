import Image from 'next/image'
import Link from 'next/link'
import BrotherhoodDirectoryCrestImage from './BrotherhoodDirectoryCrestImage'
import FrontPhotoEdit from './FrontPhotoEdit'
import EntityVisualFallback from './EntityVisualFallback'
import HeroTopRow from './HeroTopRow'
import SiteBreadcrumb from './SiteBreadcrumb'
import styles from './BrotherhoodProgramHero.module.css'
import corporateStyles from './BrotherhoodProgramHeroCorporate.module.css'
import readingHeroStyles from './BrotherhoodReadingHero.module.css'

function isWikimediaUpload(photoSrc = '') {
  try {
    return new URL(photoSrc).hostname === 'upload.wikimedia.org'
  } catch {
    return false
  }
}

function resolveCreditHref(photoSrc = '') {
  try {
    const url = new URL(photoSrc)
    if (url.hostname !== 'upload.wikimedia.org') return ''
    const fileName = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) || '')
    return fileName ? `https://commons.wikimedia.org/wiki/File:${fileName}` : ''
  } catch {
    return ''
  }
}

export default function BrotherhoodProgramHero({
  entityType = 'Hermandad',
  title,
  officialName = '',
  locality = '',
  localityHref = '',
  seat = '',
  breadcrumbItems = [],
  facts = [],
  media = {},
  compact = false,
  actions = null,
  editHref = '',
  collapseOfficialName = false,
  localityOnce = false,
  // Hermandad cuyo escudo se puede subir con el lápiz (#escudos-front). El
  // lápiz solo aparece con la sesión del Panel abierta.
  crestEditId = '',
}) {
  const visibleFacts = facts.filter((fact) => fact?.label && fact?.value).slice(0, 4)
  const hasPhoto = Boolean(media.photoSrc)
  // localityOnce (ficha por capítulos): la localidad ya va junto al tipo; la
  // línea de contexto queda solo para la sede.
  const context = (localityOnce ? [seat] : [seat, locality]).filter(Boolean).join(' · ')
  const width = Number(media.width)
  const height = Number(media.height)
  const hasDimensions = width > 0 && height > 0
  const aspect = hasDimensions ? width / height : null
  const fitMode = media.fitMode || 'auto'
  const resolvedFit = fitMode === 'auto'
    ? (aspect !== null && aspect < 1.35 ? 'contain' : 'cover')
    : fitMode
  const desktopFocus = media.focusPosition || `${media.focusX ?? 50}% ${media.focusY ?? 50}%`
  const mobileFocus = `${media.mobileFocusX ?? media.focusX ?? 50}% ${media.mobileFocusY ?? media.focusY ?? 50}%`
  const heroStyle = {
    '--hero-desktop-focus': desktopFocus,
    '--hero-mobile-focus': mobileFocus,
  }
  const creditHref = resolveCreditHref(media.photoSrc)
  const bypassImageOptimizer = String(media.photoSrc || '').startsWith('/') || isWikimediaUpload(media.photoSrc)

  return (
    <section
      className={`${styles.hero} ${corporateStyles.corporateHero} ${compact ? readingHeroStyles.hero : ''} ${hasPhoto ? styles.hasPhoto : styles.noPhoto} ${resolvedFit === 'contain' ? styles.contained : styles.covered}`}
      data-hero-photo={hasPhoto ? 'true' : 'false'}
      data-hero-crest={media.crestSrc ? 'true' : 'false'}
      aria-labelledby="brotherhood-program-title"
      style={heroStyle}
    >
      {hasPhoto ? (
        <>
          {resolvedFit === 'contain' ? (
            <Image
              className={styles.photoBackdrop}
              src={media.photoSrc}
              alt=""
              fill
              priority
              unoptimized={bypassImageOptimizer}
              sizes="100vw"
              aria-hidden="true"
            />
          ) : null}
          <Image
            className={styles.photo}
            src={media.photoSrc}
            alt={media.photoAlt || `Fotografía de ${title}`}
            fill
            priority
            unoptimized={bypassImageOptimizer}
            sizes="100vw"
            style={{ objectFit: resolvedFit }}
          />
        </>
      ) : null}
      <span className={`${styles.photoVeil} ${!hasPhoto ? corporateStyles.noPhotoVeil : ''}`} aria-hidden="true" />
      <span className={styles.texture} aria-hidden="true" />

      <div className={`shell ${styles.shell}`}>
        <HeroTopRow editHref={editHref}>
          <SiteBreadcrumb items={breadcrumbItems} tone="dark" ariaLabel="Ruta de navegación" />
        </HeroTopRow>

        <div className={styles.content}>
          <div className={styles.identityLockup}>
            {media.crestSrc ? (
              <span className={styles.crest}>
                <BrotherhoodDirectoryCrestImage
                  src={media.crestSrc}
                  alt={media.crestAlt || `Escudo de ${title}`}
                  width={178}
                  height={202}
                  sizes="(max-width: 700px) 102px, (max-width: 980px) 144px, 178px"
                  priority
                  fallbackClassName={styles.crest}
                />
                <FrontPhotoEdit kind="crest" targetId={crestEditId} targetName={title} hasPhoto placement="crest" />
              </span>
            ) : (
              <span className={styles.crestSlot}>
                {/* Sin escudo: en móvil no se pinta el relleno (ver .crestFallback). */}
                <EntityVisualFallback className={`${styles.crest} ${styles.crestFallback}`} />
                <FrontPhotoEdit kind="crest" targetId={crestEditId} targetName={title} placement="crestEmpty" />
              </span>
            )}
            <div className={styles.identityBody}>
              <div className={styles.identityCopy}>
                <span>{entityType}</span>
                {locality ? (
                  <small>
                    {localityHref ? <Link href={localityHref}>{locality}</Link> : locality}
                  </small>
                ) : null}
              </div>
              <h1 id="brotherhood-program-title">{title}</h1>
            </div>
          </div>

          {context ? <p className={styles.context}>{context}</p> : null}
          {officialName && collapseOfficialName ? (
            // Ficha por capítulos: en móvil el título oficial ocupa dos líneas y
            // se despliega al tocarlo; el texto completo está siempre en el HTML.
            <details className={`${readingHeroStyles.official} ${readingHeroStyles.officialCollapsible}`}>
              <summary><span>{officialName}</span></summary>
            </details>
          ) : officialName ? <p className={compact ? readingHeroStyles.official : styles.officialName}>{officialName}</p> : null}
          {actions}

          {visibleFacts.length ? (
            <dl className={`${styles.facts} ${corporateStyles.corporateFacts}`} data-count={visibleFacts.length}>
              {visibleFacts.map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>

      {hasPhoto && media.credit ? (
        creditHref ? (
          <a className={styles.credit} href={creditHref} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>{media.credit}</a>
        ) : (
          <span className={styles.credit}>{media.credit}</span>
        )
      ) : null}
    </section>
  )
}
