import { Fragment } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import CrossGuideDataEdit from '@/components/CrossGuideDataEdit'
import FrontPhotoEdit from '@/components/FrontPhotoEdit'
import { TitularDetails, photoPosition } from './BrotherhoodChapterTitulars'
import styles from './BrotherhoodChapterProcession.module.css'

// Cortejo (o procesión) como en un programa de mano: de la Cruz de Guía al
// último paso, en orden, cada uno con su foto, sus imágenes, su capataz y la
// banda que lo acompaña. Los datos técnicos van plegados. Conserva el ancla
// #pasos de la ficha. Solo se muestran datos documentados.
//
// HC-CORTEJO-VISUAL-01: orden natural de la calle (lib/processional-cortejo.js)
//   Cruz de Guía (con su banda) → nazarenos → insignias documentadas → paso.
// Con dos cofradías el mismo día (El Amor) cada una es un cortejo propio.
// Cada elemento lleva su propio lápiz (solo con la sesión del Panel; nunca en
// la cabecera): la Cruz de Guía, la túnica, cada insignia y cada paso. Las
// fotos son las mismas de su ficha y de Patrimonio.

function BandLink({ item }) {
  return item.bandaSlug
    ? <Link href={`/bandas/${item.bandaSlug}`} prefetch={false}>{item.banda}</Link>
    : <span>{item.banda}</span>
}

// Logo de la banda (como en su ficha y en el programa de mano). Sin logo, la nota.
function BandLogo({ item }) {
  if (!item.bandaLogo) return <span className={styles.musicIcon} aria-hidden="true">♪</span>
  return <span className={styles.bandLogo} style={{ background: item.bandaLogoFondo || '#fff' }} aria-hidden="true">
    <Image src={item.bandaLogo} alt="" width={32} height={32} sizes="32px" unoptimized={/\.svg(\?|$)/i.test(item.bandaLogo)} />
  </span>
}

function musicLabel(items, upcoming, label) {
  if (label) return label
  if (upcoming) return `Lo acompañará ${upcoming.toLowerCase()}`
  const period = items.length === 1 && /^desde\s+\d{4}$/i.test(String(items[0].periodo || '').trim()) ? ` ${String(items[0].periodo).trim().toLowerCase()}` : ''
  return `Lo acompaña${period}`
}

// Con logo: cada banda en su línea, con su logo delante. Sin ningún logo (o
// solo texto heredado), como siempre: la nota y los nombres seguidos.
function Music({ items = [], fallback = '', upcoming = '', label = '' }) {
  if (!items.length && !fallback) return null
  if (items.some((item) => item.bandaLogo)) {
    return <div className={styles.music}>
      <div className={styles.musicBands}>
        {/* «Lo acompañará desde 2027»: firmado para una temporada que aún no ha empezado. */}
        <small>{musicLabel(items, upcoming, label)}</small>
        {items.map((item) => <p key={item.id || item.banda} className={styles.bandRow}>
          <BandLogo item={item} />
          <BandLink item={item} />
        </p>)}
      </div>
    </div>
  }
  return <p className={styles.music}>
    <span className={styles.musicIcon} aria-hidden="true">♪</span>
    <span>
      <small>{musicLabel(items, upcoming, label)}</small>
      {items.length
        ? items.map((item, index) => <span key={item.id || item.banda}>{index ? ' · ' : ''}<BandLink item={item} /></span>)
        : <span>{fallback}</span>}
    </span>
  </p>
}

// Tramo de nazarenos: la figura sobre el hilo del cortejo y el acceso a su
// túnica. Las prendas están completas en el cromo (#tunica); aquí no se repiten.
function Nazarenes({ habit, editable = false }) {
  const name = habit.label || habit.nombre || 'Nazarenos'
  return <li className={`${styles.stop} ${styles.nazarenes}`}>
    {habit.imagenPath
      ? <figure className={styles.habitFigure}>
        <Image src={habit.imagenPath} alt="" width={1024} height={1536} sizes="110px" />
        {editable ? <FrontPhotoEdit kind="habit" targetId={habit.id} targetName={name} hasPhoto placement="thumb" /> : null}
      </figure>
      : <span className={styles.marker} aria-hidden="true">N</span>}
    <div className={styles.habitStack}>
      <a href={habit.anchor || '#tunica'} className={styles.habitCard}>
        <small className={styles.kind}>Nazarenos</small>
        {habit.label ? <span className={styles.habitLine}>{habit.label}</span> : null}
        <span className={styles.habitLink}>Ver la túnica <span aria-hidden="true">›</span></span>
      </a>
      {editable && !habit.imagenPath ? <FrontPhotoEdit kind="habit" targetId={habit.id} targetName={name} placement="inline" /> : null}
    </div>
  </li>
}

// Insignias documentadas en Patrimonio (lib/processional-cortejo.js): delante
// de su paso cuando su ficha dice en qué cortejo salen; si no, juntas y con el
// aviso de que su puesto exacto no está documentado. La pieza vive en
// Patrimonio (#pieza-…): aquí solo nombre, foto, autor y año.
function Insignias({ items = [], unplaced = false, editable = false }) {
  if (!items.length) return null
  return <li className={`${styles.stop} ${styles.insignias}`}>
    <span className={styles.marker} aria-hidden="true">✦</span>
    <div className={styles.body}>
      <small className={styles.kind}>{items.length > 1 ? 'Insignias' : 'Insignia'}</small>
      {unplaced ? <p className={styles.insigniaNote}>En el cortejo · su puesto exacto no está documentado</p> : null}
      <ul className={styles.insigniaList}>
        {items.map((item) => <li key={item.id}>
          {/* Sin foto no se pinta ningún hueco: el lápiz (solo con sesión) va en el texto. */}
          {item.photo?.path ? <span className={styles.insigniaThumb}>
            <Image src={item.photo.path} alt={item.photo.alt || item.name} fill sizes="56px" />
            {editable ? <FrontPhotoEdit kind="piece" targetId={item.id} targetName={item.name} hasPhoto placement="thumb" /> : null}
          </span> : null}
          <span className={styles.insigniaText}>
            <a href={item.anchor}>{item.name}</a>
            {item.meta ? <small>{item.meta}</small> : null}
            {item.photo?.credit ? <small className={styles.insigniaCredit}>Foto: {item.photo.credit}</small> : null}
            {editable && !item.photo?.path ? <FrontPhotoEdit kind="piece" targetId={item.id} targetName={item.name} placement="inline" /> : null}
          </span>
        </li>)}
      </ul>
    </div>
  </li>
}

// Marca de apertura sin atribuirle la foto, banda ni datos de otra pieza.
function CrossMarker({ label = 'Cruz de Guía' }) {
  return <li className={`${styles.stop} ${styles.cross}`}>
    <span className={styles.marker} aria-hidden="true">✝</span>
    <div className={styles.body}>
      <small className={styles.kind}>Abre el cortejo</small>
      <h3>{label}</h3>
    </div>
  </li>
}

// Cabecera de cada cortejo cuando la Hermandad saca dos el mismo día.
function CortejoHead({ cortejo }) {
  return <li className={styles.cortejoHead}>
    <h3>{cortejo.title || 'Cortejo'}</h3>
    {cortejo.time ? <small>Salida{cortejo.year ? ` en ${cortejo.year}` : ''}: {cortejo.time}</small> : null}
  </li>
}

// Cruz de Guía (HC-CRUZ-GUIA-01): abre el cortejo con el mismo diseño que el
// tramo de nazarenos: su foto sobre el hilo (o la cruz si aún no hay foto), el
// crédito debajo y, con la sesión del Panel abierta, el lápiz para subirla,
// cambiarla o corregir el crédito. La foto es la de su pieza de Patrimonio si
// existe (lib/brotherhood-cross-guide.js).
//
// HC-CRUZ-GUIA-02: junto a la foto, autor, datación y música; plegados, la
// descripción, materiales, medidas y restauraciones de la misma pieza de
// Patrimonio (lib/brotherhood-cross-guide.js · crossGuideCardData). Con la
// sesión del Panel, «Editar datos» abre la hoja de la pieza.
function PieceFacts({ piece }) {
  if (!piece || piece.empty) return null
  const makers = piece.authors.filter((author) => author.role !== 'design')
  const designers = piece.authors.filter((author) => author.role === 'design')
  // Autor de la PIEZA (orfebre, tallista…), distinto del autor de la FOTO
  // (crédito bajo la imagen).
  const names = makers.map((author) => (author.role === 'design_execution' ? `${author.name} (diseño y ejecución)` : author.name)).join(', ')
  const lead = [names ? `${makers.length > 1 ? 'Autores' : 'Autor'}: ${names}` : '', piece.date].filter(Boolean).join(' · ')
  const matter = [piece.materials, piece.technique ? piece.technique.charAt(0).toLowerCase() + piece.technique.slice(1) : ''].filter(Boolean).join(' · ')
  return <>
    {lead ? <p className={styles.crossLead}>{lead}</p> : null}
    {designers.length ? <p className={styles.crossDesign}>Diseño: {designers.map((author) => author.name).join(', ')}</p> : null}
    {matter ? <p className={styles.crossDesign}>{matter}</p> : null}
  </>
}

function PieceMore({ piece }) {
  if (!piece || piece.empty) return null
  // Materiales y técnica ya se ven junto a la foto: aquí no se repiten.
  const facts = [
    piece.dimensions ? ['Medidas', piece.dimensions] : null,
  ].filter(Boolean)
  if (!piece.description && !facts.length && !piece.restorations.length) return null
  return <details className={styles.more}>
    <summary>Sobre la pieza <b aria-hidden="true">+</b></summary>
    {piece.description ? <p>{piece.description}</p> : null}
    {facts.length ? <dl className={styles.crossFacts}>
      {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl> : null}
    {piece.restorations.length ? <div className={styles.crossRestorations}>
      <strong>Restauraciones</strong>
      <ul>{piece.restorations.map((item) => <li key={item.key}>
        {item.year ? <b>{item.year}</b> : null}
        <span>{[item.who, item.text].filter(Boolean).join(' · ') || 'Restauración documentada'}</span>
      </li>)}</ul>
    </div> : null}
  </details>
}

function CrossGuide({ music = [], upcoming = [], photo = null, editId = '', brotherhoodName = '', piece = null }) {
  const credit = String(photo?.credit || '').replace(/^Fotograf[ií]a\s*·\s*/i, '')
  return <li className={`${styles.stop} ${styles.cross}`}>
    {photo?.path ? <figure className={styles.crossFigure}>
      <span className={styles.crossFrame}>
        <Image src={photo.path} alt={photo.alt || `Cruz de Guía${brotherhoodName ? ` · ${brotherhoodName}` : ''}`} fill sizes="(max-width: 899px) 84px, 110px" style={{ objectPosition: 'center' }} />
        {editId ? <FrontPhotoEdit kind="crossGuide" targetId={editId} targetName={brotherhoodName} hasPhoto placement="thumb" /> : null}
      </span>
      {credit ? <figcaption className={styles.crossCredit}>Foto: {credit}</figcaption> : null}
    </figure> : <span className={styles.marker} aria-hidden="true">✝</span>}
    <div className={styles.body}>
      <small className={styles.kind}>Abre el cortejo</small>
      <h3>Cruz de Guía</h3>
      <PieceFacts piece={piece} />
      {!photo?.path && editId ? <FrontPhotoEdit kind="crossGuide" targetId={editId} targetName={brotherhoodName} placement="inline" /> : null}
      <Music items={music} />
      {upcoming.map((group) => <Music key={group.label} items={group.items} upcoming={group.label} />)}
      <PieceMore piece={piece} />
      {editId ? <CrossGuideDataEdit brotherhoodId={editId} brotherhoodName={brotherhoodName} /> : null}
    </div>
  </li>
}

function normalized(value = '') {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Imágenes del paso: nombre, autoría y «Sobre la imagen» (antes en Titulares).
function StepImages({ images }) {
  return <ul className={styles.images}>
    {images.map((image) => {
      const authorship = [image.autor, image.fecha].filter(Boolean).join(' · ')
      return <li key={image.id}>
        <h3 className={styles.imageName}>{image.fichaDisponible && image.slug ? <Link href={`/imagenes/${image.slug}`} prefetch={false}>{image.nombre}</Link> : image.nombre}</h3>
        {authorship ? <p className={styles.authorship}>{authorship}</p> : null}
        <TitularDetails item={image} />
      </li>
    })}
  </ul>
}

function Step({ step, number, mainCount, editable = false }) {
  const technical = [step.ejecucion, step.sistemaPortadores, step.materiales].filter(Boolean)
  const hasDetails = step.descripcion || technical.length || step.estadoActual
  const kind = [!step.separateProcession && mainCount > 1 ? String(number) : '', step.tipo].filter(Boolean).join(' · ')
  // Si el nombre del paso solo repite el de sus imágenes, manda la imagen:
  // el tipo enlaza a la ficha del paso y su nombre completo queda en el título.
  const repeats = step.images.length > 0 && step.images.every((image) => normalized(step.nombre).includes(normalized(image.nombre)))
  return <li className={`${styles.stop} ${step.media?.path ? styles.withPhoto : ''}`}>
    {/* Ficha visual (6/12/2026): con foto, el paso abre a todo el ancho con su
        número encima; sin foto, el número sobre el hilo del cortejo. */}
    {/* Encuadre: el punto guardado con el lápiz (#pasos-encuadre) y, si no
        hay, el fijo de lib/step-photo-framing. */}
    {step.media?.path ? <figure className={styles.photo}>
      <Image src={step.media.path} alt={step.media.alt || `Fotografía de ${step.nombre}`} fill sizes="(max-width: 899px) calc(100vw - 32px), 460px" style={{ objectPosition: photoPosition(step.media) || step.framing || 'center' }} />
      {number && mainCount > 1 ? <span className={styles.photoNumber} aria-hidden="true">{number}</span> : null}
      {editable ? <FrontPhotoEdit kind="step" targetId={step.id} targetName={step.nombre} hasPhoto /> : null}
    </figure> : <span className={styles.marker} aria-hidden="true">{number || '·'}</span>}
    <div className={styles.body}>
      {!repeats ? <>
        <small className={styles.kind}>{kind}</small>
        <h3>{step.fichaDisponible ? <Link href={`/pasos/${step.slug}`} prefetch={false}>{step.nombre}</Link> : step.nombre}</h3>
      </> : <small className={styles.kind} title={step.nombre}>
        {step.fichaDisponible ? <Link href={`/pasos/${step.slug}`} prefetch={false} aria-label={`${kind}: ${step.nombre}`}>{kind} <span aria-hidden="true">›</span></Link> : kind}
      </small>}
      {step.images.length ? <StepImages images={step.images} /> : null}
      {step.figures.length ? <p className={styles.figures}>Figuras: {step.figures.map((image, i) => <span key={image.id}>{i ? ', ' : ''}{image.fichaDisponible && image.slug ? <Link href={`/imagenes/${image.slug}`} prefetch={false}>{image.nombre}</Link> : image.nombre}</span>)}</p> : null}
      {step.capataz ? <p className={styles.people}>Capataz: <strong>{step.capataz}</strong></p> : null}
      <Music items={step.openingMusic} label="Abre el cortejo" />
      <Music items={step.music} fallback={step.musicFallback} label={step.separateProcession ? 'Tras el paso' : ''} />
      {(step.upcomingMusic || []).map((group) => <Music key={group.label} items={group.items} upcoming={group.label} />)}
      {step.media?.credit ? <small className={styles.credit}>Foto: {step.media.credit.replace(/^Fotograf[ií]a\s*·\s*/i, '')}</small> : null}
      {editable && !step.media?.path ? <FrontPhotoEdit kind="step" targetId={step.id} targetName={step.nombre} placement="inline" /> : null}
      {hasDetails ? <details className={styles.more}>
        <summary>Diseño y datos técnicos <b aria-hidden="true">+</b></summary>
        {step.descripcion ? <p>{step.descripcion}</p> : null}
        {technical.length ? <p className={styles.technical}>{technical.join(' · ')}</p> : null}
        {step.estadoActual ? <p>{step.estadoActual}</p> : null}
      </details> : null}
    </div>
  </li>
}

// cortejos: [{ key, title, time, year, main, opening, stepIds }] (lib/processional-cortejo.js
// · splitCortejos). Sin cortejos, uno solo con todos los pasos.
// insignias: { byStep: { [stepId]: [card] }, unplaced: [card] } (insigniaCard).
// editable: con la sesión del Panel aparecen los lápices (penitencia).
export default function BrotherhoodChapterProcession({ title = 'Pasos', crossGuide = [], crossGuideUpcoming = [], steps = [], showCrossGuide = true, habitsBefore = {}, crossGuidePhoto = null, crossGuideAlways = false, crossGuideEditId = '', brotherhoodName = '', crossGuidePiece = null, cortejos = null, insignias = null, editable = false }) {
  if (!steps.length && !crossGuide.length && !crossGuideUpcoming.length) return null
  // Penitencia (crossGuideAlways): la Cruz de Guía abre siempre el cortejo; en
  // el resto, solo si hay banda o foto documentadas.
  const crossVisible = showCrossGuide && (crossGuideAlways || crossGuide.length || crossGuideUpcoming.length || crossGuidePhoto?.path || (crossGuidePiece && !crossGuidePiece.empty))
  const crossEditable = crossGuideAlways || crossGuidePhoto?.path
  const byId = new Map(steps.map((step) => [step.id, step]))
  const separate = steps.filter((step) => step.separateProcession)
  const groups = (cortejos?.length > 1
    ? cortejos.map((cortejo) => ({ ...cortejo, steps: (cortejo.stepIds || []).map((id) => byId.get(id)).filter(Boolean) }))
    : [{ key: 'cortejo', title: '', main: true, steps }])
    .map((group) => ({ ...group, steps: group.steps.filter((step) => !step.separateProcession) }))
    .filter((group) => group.steps.length || (!separate.length && group.main))
  const many = groups.length > 1
  const placed = insignias?.byStep || {}
  const unplaced = insignias?.unplaced || []
  return <section className={`section ${styles.section}`} id="pasos" aria-labelledby="pasos-titulo">
    <div className="shell">
      <h2 className={styles.title} id="pasos-titulo">{groups.length ? title : 'Salidas procesionales'}</h2>
      {groups.length ? <ol className={styles.order} aria-label={title}>
        {groups.map((group) => {
          const mainCount = group.steps.filter((item) => !item.separateProcession).length
          return <Fragment key={group.key}>
            {many ? <CortejoHead cortejo={group} /> : null}
            {crossVisible ? (group.opening === 'cruz-alzada'
              ? <CrossMarker label="Cruz alzada" />
              : group.opening === 'cruz-de-guia' || group.main
              ? <CrossGuide music={crossGuide} upcoming={crossGuideUpcoming} photo={crossGuidePhoto} editId={crossEditable ? crossGuideEditId : ''} brotherhoodName={brotherhoodName} piece={crossGuidePiece} />
              : crossGuideAlways ? <CrossMarker /> : null) : null}
            {group.main ? <Insignias items={unplaced} unplaced editable={editable} /> : null}
            {group.steps.map((step, index) => {
              const number = step.separateProcession ? null : group.steps.slice(0, index + 1).filter((item) => !item.separateProcession).length
              return <Fragment key={step.id}>
                {(habitsBefore[step.id] || []).map((habit) => <Nazarenes key={habit.id} habit={habit} editable={editable} />)}
                <Insignias items={placed[step.id] || []} editable={editable} />
                <Step step={step} number={number} mainCount={mainCount} editable={editable} />
              </Fragment>
            })}
          </Fragment>
        })}
      </ol> : null}
      {separate.map((step) => <section key={step.id} aria-labelledby={`salida-${step.id}`}>
        <h3 className={styles.title} id={`salida-${step.id}`}>{step.separateTitle || 'Otra salida procesional'}</h3>
        <ol className={styles.order}>
          <Step step={step} mainCount={1} editable={editable} />
        </ol>
      </section>)}
    </div>
  </section>
}
