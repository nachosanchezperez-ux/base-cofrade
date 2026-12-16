import Link from 'next/link';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { EntityChapter, EntityChapters, chapterNavItems } from '@/components/EntityChapters';
import ContributeToEntity from '@/components/ContributeToEntity';
import EntityLastUpdated from '@/components/EntityLastUpdated';
import EntityMediaGallery from '@/components/EntityMediaGallery';
import JsonLd from '@/components/JsonLd';
import RelationalEntityHero from '@/components/RelationalEntityHero';
import SectionTitle from '@/components/SectionTitle';
import StepCrewFacts from '@/components/StepCrewFacts';
import { getStepPhotoFraming } from '@/lib/step-photo-framing';
import { heritageDirectoryTypePath, heritageTypeForValue } from '@/lib/heritage-directory';
import { agendaMunicipalityHref } from '@/lib/agenda-relations';
import { getPasoPageBySlug } from '@/lib/supabase/public-entity-pages';
import {
  meetsPublicEditorialMinimum,
  publicEditorialRobots,
  publicText,
} from '@/lib/supabase/public-entity-page';
import styles from './step.module.css';
import {
  absoluteUrl,
  breadcrumbJsonLd,
  contextualEntitySeoTitle,
  entityHeadingContext,
  entitySocialImages,
  pageTitle,
  seoDescription,
} from '@/lib/seo';

export const dynamic = 'force-static';
export const revalidate = 900;

const getPaso = cache(getPasoPageBySlug);

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const result = await getPaso(slug);

  if (!result) {
    return {
      title: 'Paso no encontrado',
      robots: { index: false, follow: false },
    };
  }

  const {
    paso,
    hermandad,
    imagenes = [],
    bandas = [],
    historicoMusical = [],
    efemerides = [],
    estrenos = [],
    coverMedia = null,
    heritage = { phases: [], pieces: [], sources: [] },
  } = result;
  const title = contextualEntitySeoTitle(paso.nombre, {
    context: hermandad?.nombrePopular,
    locality: hermandad?.localidad,
  });
  const description = seoDescription(
    hermandad
      ? `Ficha de ${paso.nombre}, de ${hermandad.nombrePopular}: imágenes que procesionan, configuración, patrimonio, autorías y evolución histórica.`
      : `Ficha de ${paso.nombre}: imágenes que procesionan, configuración y evolución patrimonial documentada.`
  );
  const canonical = `/pasos/${paso.slug}`;
  const editoriallyReady = meetsPublicEditorialMinimum({
    identity: paso.nombre,
    type: paso.tipo,
    context: hermandad?.localidad || hermandad?.nombrePopular,
    summary: paso.descripcion,
    relations: [hermandad?.id, imagenes, bandas, historicoMusical, efemerides, heritage.phases, heritage.pieces, estrenos],
    sources: heritage.sources || [],
    publicValues: [paso, heritage.phases, heritage.pieces],
  });

  // Sin foto de portada: tarjeta de su Hermandad o, en último caso, la general.
  const socialImage = entitySocialImages({
    coverPath: coverMedia?.path,
    coverAlt: coverMedia?.alt || `Fotografía de ${paso.nombre}`,
    brotherhoodSlug: hermandad?.slug,
    brotherhoodName: hermandad?.nombrePopular,
  });

  return {
    title,
    description,
    alternates: { canonical },
    robots: publicEditorialRobots(editoriallyReady),
    openGraph: {
      type: 'article',
      title: pageTitle(title),
      description,
      url: canonical,
      images: socialImage,
    },
    twitter: {
      card: 'summary_large_image',
      title: pageTitle(title),
      description,
      images: socialImage,
    },
  };
}

export default async function PasoDetailPage({params}){
  const {slug}=await params;
  const result=await getPaso(slug);
  if(!result) notFound();
  const {
    paso,
    hermandad,
    imagenes = [],
    bandas = [],
    historicoMusical = [],
    efemerides = [],
    estrenos = [],
    coverMedia = null,
    galleryMedia = [],
    heritage = { phases: [], pieces: [], sources: [] },
  } = result;
  const directoryType = heritageTypeForValue(paso.tipo, 'pasos');
  const municipalityHubHref = hermandad?.localidad
    ? agendaMunicipalityHref(hermandad.localidad)
    : '';
  const canonicalPath = `/pasos/${paso.slug}`;
  const breadcrumbs = [
    { name: 'Inicio', path: '/' },
    { name: 'Pasos', path: '/pasos' },
    { name: paso.nombre, path: canonicalPath },
  ];

  return (
    <div className="brotherhood-page" style={{
      '--brotherhood-primary': hermandad?.colores?.primario || '#153B69',
      '--brotherhood-secondary': hermandad?.colores?.secundario || '#A71930',
      '--brotherhood-light': hermandad?.colores?.claro || '#FFFFFF',
      '--brotherhood-dark': hermandad?.colores?.oscuro || '#0D2949',
      '--brotherhood-on-secondary': hermandad?.colores?.sobreSecundario || '#FFFFFF'
    }}>
      <JsonLd data={breadcrumbJsonLd(breadcrumbs)} />
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        '@id': `${absoluteUrl(canonicalPath)}#webpage`,
        url: absoluteUrl(canonicalPath),
        name: paso.nombre,
        isPartOf: { '@id': `${absoluteUrl('/')}#website` },
        mainEntity: { '@id': `${absoluteUrl(canonicalPath)}#work` },
        about: [
          { '@id': `${absoluteUrl(canonicalPath)}#work` },
          ...(hermandad ? [{
            '@type': 'Organization',
            '@id': `${absoluteUrl(`/hermandades/${hermandad.slug}`)}#organization`,
            url: absoluteUrl(`/hermandades/${hermandad.slug}`),
            name: hermandad.nombreOficial || hermandad.nombrePopular,
          }] : []),
        ],
      }} />
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'CreativeWork',
        '@id': `${absoluteUrl(canonicalPath)}#work`,
        url: absoluteUrl(canonicalPath),
        mainEntityOfPage: absoluteUrl(canonicalPath),
        name: paso.nombre,
        ...(publicText(paso.descripcion) ? { description: publicText(paso.descripcion) } : {}),
        ...(coverMedia?.path ? { image: absoluteUrl(coverMedia.path) } : {}),

      }} />
      <RelationalEntityHero
        variant="step"
        entityType="Paso procesional"
        title={paso.nombre}
        titleContext={entityHeadingContext(paso.nombre, { context: hermandad?.nombrePopular, locality: hermandad?.localidad })}
        breadcrumbItems={[
          { label: 'Pasos', href: '/pasos' },
          { label: paso.nombre },
        ]}
        relation={hermandad ? {
          label: 'Pertenece a',
          name: hermandad.nombrePopular,
          href: `/hermandades/${hermandad.slug}`,
          crestSrc: hermandad.escudoPath || '',
        } : null}
        facts={[
          publicText(paso.ejecucion) ? { label: 'Ejecución', value: publicText(paso.ejecucion) } : null,
          publicText(paso.sistemaPortadores) ? { label: 'Sistema de portadores', value: publicText(paso.sistemaPortadores) } : null,
        ]}
        media={{
          photoSrc: coverMedia?.path || '',
          photoAlt: coverMedia?.alt || `Fotografía de ${paso.nombre}`,
          credit: coverMedia?.credit || '',
          width: coverMedia?.width,
          height: coverMedia?.height,
          focusX: coverMedia?.focusX,
          focusY: coverMedia?.focusY,
          mobileFocusX: coverMedia?.mobileFocusX,
          mobileFocusY: coverMedia?.mobileFocusY,
          fitMode: coverMedia?.fitMode,
          focusPosition: coverMedia?.focusPosition || getStepPhotoFraming(paso.slug).hero,
        }}
      />

      {/* Modo aplicación (24/11/2026): Inicio · Música · Patrimonio · Fotos. */}
      <EntityChapters
        name={paso.nombre}
        crestSrc={hermandad?.escudoPath || ''}
        items={chapterNavItems([
          { id: 'resumen', label: 'Inicio', icon: 'inicio', show: true },
          { id: 'acompanamiento', label: 'Música', icon: 'musica', show: bandas.length > 0 || historicoMusical.length > 0 },
          { id: 'patrimonio', label: 'Patrimonio', icon: 'patrimonio', show: heritage.phases.length > 0 || heritage.pieces.length > 0 || heritage.sources.length > 0 || estrenos.length > 0 },
          { id: 'fotos', label: 'Fotos', icon: 'galeria', show: galleryMedia.length > 0 },
        ])}
      >

      <section className="section" id="resumen" data-chapter="resumen"><div className="shell">
        <div>
          <SectionTitle eyebrow="Configuración actual" title="Datos del paso" />
          <EntityLastUpdated value={paso.updatedAt} />
          {publicText(paso.descripcion) ? <p className="body-large">{publicText(paso.descripcion)}</p> : null}
          <div className="step-facts">
            {municipalityHubHref ? <div>
              <small>Localidad</small>
              <Link href={municipalityHubHref}>Guía cofrade de {hermandad.localidad} →</Link>
            </div> : null}
            {publicText(paso.tipo) ? <div><small>Tipo</small><strong>{publicText(paso.tipo)}</strong>{directoryType ? <Link href={heritageDirectoryTypePath('pasos', directoryType.slug)}>Ver {directoryType.label.toLowerCase()} →</Link> : null}</div> : null}
            {publicText(paso.materiales) ? <div><small>Materiales</small><strong>{publicText(paso.materiales)}</strong></div> : null}
            <StepCrewFacts stepId={paso.id} />
          </div>
        </div>
      </div>

      {imagenes.length > 0 ? <section className={`section ${styles.sculpturesSection}`} id="imagenes-del-paso">
        <div className="shell">
          <SectionTitle eyebrow="Conjunto escultórico" title="Imágenes del paso" />
          {[
            ['Imágenes principales', imagenes.filter((imagen) => imagen.rol !== 'secundaria')],
            [/misterio/i.test(paso.tipo) ? 'Figuras del misterio' : 'Figuras secundarias', imagenes.filter((imagen) => imagen.rol === 'secundaria')],
          ].filter(([, group]) => group.length).map(([label, group]) => (
            <div key={label} className={styles.figuresGroup}>
              <h3>{label}</h3>
              <div className={styles.figuresGrid}>
                {group.map((imagen) => {
                  const details = [
                    ['Material', imagen.material], ['Técnica', imagen.tecnica],
                    ['Dimensiones', imagen.dimensiones], ['Iconografía', imagen.iconografia],
                    ['Estado actual', imagen.estadoActual],
                  ].filter(([, value]) => publicText(value));
                  return (
                    <article key={imagen.id} className={styles.figureCard} id={`imagen-${imagen.slug || imagen.id}`}>
                      <div className={styles.figureSummary}>
                        {imagen.media?.path ? <figure className={styles.figurePortrait}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={imagen.media.path} alt={imagen.media.alt || imagen.nombre} loading="lazy" decoding="async" />
                          {imagen.media.credit ? <figcaption>{imagen.media.credit}</figcaption> : null}
                        </figure> : null}
                        <div className={styles.figureIdentity}>
                          <h4>{imagen.nombre}</h4>
                          {publicText(imagen.autor) ? <p><strong>Autoría:</strong> {publicText(imagen.autor)}</p> : null}
                          {publicText(imagen.fecha) ? <p><strong>Datación:</strong> {publicText(imagen.fecha)}</p> : null}
                          {publicText(imagen.vestidor) ? <p><strong>Vestidor:</strong> {publicText(imagen.vestidor)}</p> : null}
                        </div>
                      </div>
                      {publicText(imagen.descripcion) ? <p className={styles.figureDescription}>{publicText(imagen.descripcion)}</p> : null}
                      {details.length ? <details className={styles.figureDetails}>
                        <summary>Datos artísticos</summary>
                        <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{publicText(value)}</dd></div>)}</dl>
                      </details> : null}
                      {imagen.restauraciones?.length ? <div className={styles.figureRestorations}>
                        <h5>Restauraciones e intervenciones</h5>
                        <ul>{imagen.restauraciones.map(item => (
                          <li key={item.id}>
                            <strong>{[publicText(item.date), publicText(item.title)].filter(Boolean).join(' · ')}</strong>
                            {publicText(item.author) ? <span>{publicText(item.author)}</span> : null}
                            {publicText(item.description) ? <details><summary>Detalles</summary><p>{publicText(item.description)}</p></details> : null}
                          </li>
                        ))}</ul>
                      </div> : null}
                      {imagen.slug ? <Link className={styles.secondaryLink} href={`/imagenes/${imagen.slug}`} prefetch={false}>Ficha individual y documentación →</Link> : null}
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section> : null}

      {efemerides.length > 0 ? <section className={`section ${styles.eventsSection}`} id="efemerides">
        <div className="shell">
          <SectionTitle eyebrow="Historia de las imágenes" title="Efemérides y actos singulares" />
          <ol className={styles.eventTimeline}>
            {efemerides.map(item => (
              <li key={item.id} className={styles.eventItem}>
                <div className={styles.eventDate}>{item.date ? new Date(`${item.date}T00:00:00Z`).toLocaleDateString('es-ES', { dateStyle: 'long', timeZone: 'UTC' }) : item.year || ''}</div>
                <div className={styles.eventContent}>
                  <div className={styles.eventMeta}>{item.status ? <span>{item.status}</span> : null}{item.type ? <small>{item.type}</small> : null}</div>
                  <h3>{item.title}</h3>
                  {item.participants.length || item.step ? <p className={styles.participants}>
                    {item.participants.map(participant => <a key={participant.id} href={`#imagen-${participant.slug || participant.id}`}>{participant.name}</a>)}
                    {item.step ? <small>Paso procesional documentado</small> : null}
                  </p> : null}
                  {publicText(item.description) ? <p>{publicText(item.description)}</p> : null}
                  <div className={styles.eventLinks}>
                    {item.href ? <Link className={styles.secondaryLink} href={item.href} prefetch={false}>Más información →</Link> : null}
                    {item.sourceUrl ? <a className={styles.secondaryLink} href={item.sourceUrl} target="_blank" rel="noreferrer">Fuente oficial</a> : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section> : null}

      </section>

      {(bandas.length > 0 || historicoMusical.length > 0) && (
        <section className={`section ${styles.accompanimentSection}`} id="acompanamiento" data-chapter="acompanamiento">
          <div className="shell">
            <SectionTitle
              eyebrow={bandas.length > 0 ? 'Vigente y anunciado' : 'Histórico'}
              title="Acompañamiento musical"
            />
            {bandas.length > 0 ? <div className={styles.accompanimentGrid}>
              {bandas.map((banda) => (
                <Link className={styles.accompanimentCard} href={`/bandas/${banda.slug}`} key={banda.id}>
                  <span>{banda.futura ? 'Próxima temporada · ' : ''}{banda.posicion}</span>
                  <strong>{banda.nombre}</strong>
                  <small>{[banda.salida, banda.periodo].filter(Boolean).join(' · ')}</small>
                  {banda.anterior ? <small className={styles.accompanimentPredecessor}>{banda.anterior}</small> : null}
                  <em aria-hidden="true">→</em>
                </Link>
              ))}
            </div> : null}
            {historicoMusical.length > 0 ? (
              <div className={styles.musicHistory}>
                <h3>Histórico musical del paso</h3>
                <ol>
                  {historicoMusical.map((item) => (
                    <li key={item.id}>
                      {item.slug ? <Link href={`/bandas/${item.slug}`}>{item.name}</Link> : <strong>{item.name}</strong>}
                      <small>{[item.period, item.position].filter(Boolean).join(' · ')}</small>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </div>
        </section>
      )}

      {(heritage.phases.length > 0 || heritage.pieces.length > 0 || heritage.sources.length > 0 || estrenos.length > 0) ? <section className={`section brotherhood-soft ${styles.heritageSection}`} id="patrimonio" data-chapter="patrimonio">
        <div className="shell">
          <div className={styles.heritageIntro}>
            <SectionTitle
              eyebrow="Patrimonio documentado"
              title="Patrimonio y evolución"
            />
          </div>

          {estrenos.length ? <div className={styles.pieces} aria-label="Estrenos documentados">
              {estrenos.map(item => <article className={styles.piece} key={item.id}>
                <div className={styles.pieceMeta}><span>Estreno documentado</span><small>{item.year || item.date || ''}</small></div>
                <h3>{item.title}</h3>
                {item.imageName ? <small>{item.imageName}</small> : null}
                {publicText(item.description) ? <p>{publicText(item.description)}</p> : null}
              </article>)}
            </div> : null}

          {heritage.pieces.length ? (
            <div className={styles.pieces} aria-label="Piezas patrimoniales del paso">
              {heritage.pieces.map((piece) => (
                <article className={styles.piece} key={piece.id}>
                  <div className={styles.pieceMeta}>
                    <span>{piece.type}</span>
                    {piece.date ? <small>{piece.date}</small> : null}
                  </div>
                  <h3>{piece.title}</h3>
                  {piece.description ? <p>{piece.description}</p> : null}
                  {piece.detail ? <strong>{piece.detail}</strong> : null}
                  {piece.context ? <details><summary>Contexto histórico</summary><p>{piece.context}</p></details> : null}
                  {!piece.current ? <em>Elemento histórico</em> : null}
                </article>
              ))}
            </div>
          ) : null}

          {heritage.phases.length ? (
            <div className={styles.timeline}>
              {heritage.phases.map((phase) => (
                <article className={styles.phase} key={phase.id}>
                  <div className={styles.date}>{phase.date}</div>
                  <div className={styles.card}>
                    <div className={styles.meta}>
                      <span className={styles.type}>{phase.type}</span>
                    </div>
                    <h3>{phase.title}</h3>
                    {phase.description ? <p className={styles.description}>{phase.description}</p> : null}
                    {phase.responsibles.length ? (
                      <div className={styles.people} aria-label={`Responsables de ${phase.title}`}>
                        {phase.responsibles.map((person) => (
                          <div className={styles.person} key={person.id}>
                            <strong>{person.slug ? <Link href={`/autores/${person.slug}`} prefetch={false}>{person.name}</Link> : person.name}</strong>
                            <small>{[person.role, person.discipline].filter(Boolean).join(' · ')}</small>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          ) : null}

          {heritage.sources.length ? (
            <div className={styles.sources}>
              <strong>Documentación:</strong>
              {heritage.sources.map((source) => source.url ? (
                <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.name}</a>
              ) : (
                <span key={source.id}>{source.type || source.name}</span>
              ))}
            </div>
          ) : null}
        </div>
      </section> : null}

      {galleryMedia.length > 0 ? <EntityChapter id="fotos" label="Fotos" owner={paso.nombre}>
      <EntityMediaGallery
        items={galleryMedia}
        id="fotografias"
        eyebrow="Fotografías"
        title="El paso a través del tiempo"
        intro="Fotografías del paso, también históricas, con su procedencia."
      />
      </EntityChapter> : null}
      </EntityChapters>
      <ContributeToEntity
        path={`/pasos/${slug}`}
        name={paso.nombre}
        entityLabel="este paso"
        actions={[
          { label: 'Enviar fotos del paso', category: 'documentos' },
          { label: 'Igualá o ensayo', category: 'igualas' },
          { label: 'Corregir un dato', category: 'correccion' },
        ]}
      />
    </div>
  );
}
