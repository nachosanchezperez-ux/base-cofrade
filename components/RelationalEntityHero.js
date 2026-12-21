import Image from 'next/image';
import Link from 'next/link';
import { getPublishedBrotherhoodCrestPathBySlug } from '@/lib/supabase/brotherhood-public-authority';
import BrotherhoodDirectoryCrestImage from './BrotherhoodDirectoryCrestImage';
import EntityVisualFallback from './EntityVisualFallback';
import FrontPhotoEdit from './FrontPhotoEdit';
import HeroTopRow from './HeroTopRow';
import RelationalEntityHeroMedia from './RelationalEntityHeroMedia';
import SiteBreadcrumb from './SiteBreadcrumb';
import styles from './RelationalEntityHero.module.css';
import polishStyles from './RelationalEntityHeroPolish.module.css';
import brotherhoodStyles from './RelationalEntityHeroBrotherhood.module.css';
import bandStyles from './RelationalEntityHeroBand.module.css';

function brotherhoodSlugFromRelation(relation) {
  const match = String(relation?.href || '').match(/^\/hermandades\/([^/?#]+)/);
  return match?.[1] || '';
}

async function withBrotherhoodCrest(relation) {
  if (!relation?.name || !relation?.href || relation.crestSrc) return relation;

  const slug = brotherhoodSlugFromRelation(relation);
  if (!slug) return relation;

  const crestSrc = await getPublishedBrotherhoodCrestPathBySlug(slug);
  return crestSrc ? { ...relation, crestSrc } : relation;
}

function ParentRelation({ relation }) {
  if (!relation?.name || !relation?.href) return null;

  return (
    <Link className={`${styles.relation} ${polishStyles.relation}`} href={relation.href}>
      {relation.crestSrc ? (
        <span className={styles.relationCrest}>
          <Image
            src={relation.crestSrc}
            alt=""
            width={42}
            height={50}
            sizes="42px"
          />
        </span>
      ) : (
        <EntityVisualFallback className={styles.relationNode} />
      )}
      <span className={styles.relationCopy}>
        <small>{relation.label || 'Pertenece a'}</small>
        <strong>{relation.name}</strong>
      </span>
      <span className={styles.relationArrow} aria-hidden="true">↗</span>
    </Link>
  );
}

function BrotherhoodCrest({ src, alt }) {
  if (!src) {
    return <EntityVisualFallback className={`${styles.identityCrest} ${polishStyles.identityCrest} ${brotherhoodStyles.crest}`} />;
  }

  return (
    <span className={`${styles.identityCrest} ${polishStyles.identityCrest} ${brotherhoodStyles.crest}`}>
      <Image
        className={brotherhoodStyles.crestImage}
        src={src}
        alt={alt || ''}
        width={154}
        height={180}
        sizes="(max-width: 390px) 68px, (max-width: 620px) 80px, (max-width: 1120px) 124px, 154px"
        priority
      />
    </span>
  );
}

function isOpaqueRasterLogo(src = '') {
  const path = String(src).split('?')[0].toLowerCase();
  return path.endsWith('.jpg') || path.endsWith('.jpeg');
}

// editSlug: lápiz del logotipo con la sesión del Panel (#bandas-lapiz).
function BandIdentity({ src, alt, editSlug = '', name = '' }) {
  const opaqueRaster = isOpaqueRasterLogo(src);
  const removeLightRasterBackground = opaqueRaster;

  return (
    <div className={bandStyles.identityStage} aria-label={alt || 'Identidad visual de la formación'}>
      {removeLightRasterBackground ? (
        <svg className={bandStyles.logoFilterDefs} aria-hidden="true" focusable="false">
          <defs>
            <filter id="band-logo-remove-light-raster-background" colorInterpolationFilters="sRGB">
              <feColorMatrix
                in="SourceGraphic"
                type="matrix"
                values="1 0 0 0 0
                        0 1 0 0 0
                        0 0 1 0 0
                        -0.333 -0.333 -0.333 0 1"
              />
              <feComponentTransfer>
                <feFuncA type="linear" slope="5" intercept="-0.45" />
              </feComponentTransfer>
            </filter>
          </defs>
        </svg>
      ) : null}
      <span className={bandStyles.identityAura} aria-hidden="true" />
      <div className={bandStyles.logoStage}>
        {src ? (
          <BrotherhoodDirectoryCrestImage
            className={`${bandStyles.logo} ${removeLightRasterBackground ? bandStyles.logoOpaqueRaster : ''}`}
            src={src}
            alt={alt || ''}
            width={230}
            height={236}
            sizes="(max-width: 390px) 184px, (max-width: 620px) 200px, 230px"
            priority
            maxScale={2.4}
            fallbackClassName={bandStyles.initials}
          />
        ) : (
          <EntityVisualFallback className={bandStyles.initials} />
        )}
        {editSlug ? <FrontPhotoEdit kind="bandLogo" targetId={editSlug} targetName={name} hasPhoto={Boolean(src)} placement="bandLogo" /> : null}
      </div>
    </div>
  );
}

export default async function RelationalEntityHero({
  variant = 'image',
  entityType,
  title,
  titleContext = '',
  subtitle = '',
  breadcrumbItems = [],
  editHref = '',
  badges = [],
  relation = null,
  facts = [],
  media = {},
  actions = null,
}) {
  const visibleBadges = badges.filter(Boolean).slice(0, 4);
  const visibleFacts = facts.filter((fact) => fact?.label && fact?.value).slice(0, 3);
  const isBrotherhood = variant === 'brotherhood';
  const isBand = variant === 'band';
  const visibleRelation = isBand ? await withBrotherhoodCrest(relation) : relation;
  // Un paso sin fotografía no pinta un relleno (escudo o logotipo) en su lugar:
  // la cabecera se queda con el texto.
  const showMedia = !isBand && (variant !== 'step' || Boolean(media.photoSrc));

  const heading = (
    <div className={styles.titleBody}>
      <div className={styles.identityRow}>
        <span className={styles.entityType}>{entityType}</span>
        {visibleBadges.map((badge) => (
          <span className={styles.badge} key={badge}>{badge}</span>
        ))}
      </div>

      <h1 id="entity-hero-title">
        {title}
        {titleContext ? <span className={styles.titleQualifier}><span className="sr-only"> · </span>{titleContext}</span> : null}
      </h1>
      {subtitle ? <p className={`${styles.subtitle} ${polishStyles.subtitle}`}>{subtitle}</p> : null}
    </div>
  );

  const identityHeading = isBrotherhood ? (
    <div className={`${styles.brotherhoodLockup} ${polishStyles.brotherhoodLockup} ${brotherhoodStyles.lockup}`}>
      <BrotherhoodCrest src={media.crestSrc} alt={media.crestAlt} />
      {heading}
    </div>
  ) : isBand ? (
    <div className={bandStyles.identityLockup}>
      <BandIdentity
        src={media.crestSrc}
        alt={media.crestAlt}
        editSlug={media.editSlug}
        name={title}
      />
      {heading}
    </div>
  ) : heading;

  return (
    <section
      className={`${styles.hero} ${styles[`hero_${variant}`] || ''} ${polishStyles.hero} ${polishStyles[`hero_${variant}`] || ''} ${isBand ? bandStyles.heroBand : ''} ${!isBand && !showMedia ? polishStyles.heroNoMedia : ''}`}
      aria-labelledby="entity-hero-title"
    >
      <div className={styles.texture} aria-hidden="true" />
      <div className="shell">
        <HeroTopRow editHref={editHref}>
          <SiteBreadcrumb items={breadcrumbItems} tone="dark" ariaLabel="Ruta de navegación" />
        </HeroTopRow>

        <div className={`${styles.grid} ${polishStyles.grid} ${isBand ? `${bandStyles.bandGrid} ${bandStyles.bandGridIdentityOnly}` : ''} ${!isBand && !showMedia ? polishStyles.gridNoMedia : ''}`}>
          <div className={`${styles.copy} ${polishStyles.copy} ${isBand ? `${bandStyles.bandCopy} ${bandStyles.bandCopyIdentityOnly}` : ''}`}>
            {identityHeading}

            <ParentRelation relation={visibleRelation} />

            {visibleFacts.length ? (
              <dl className={`${styles.facts} ${polishStyles.facts} ${isBand ? bandStyles.bandFacts : ''}`} data-count={visibleFacts.length}>
                {visibleFacts.map((fact) => (
                  <div key={fact.label}>
                    <dt>{fact.label}</dt>
                    <dd>
                      {fact.href ? <Link href={fact.href}>{fact.value}</Link> : fact.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}

            {actions ? <div style={{ marginTop: 18 }}>{actions}</div> : null}
          </div>

          {showMedia ? (
            <RelationalEntityHeroMedia variant={variant} {...media} />
          ) : null}
        </div>
      </div>
    </section>
  );
}
