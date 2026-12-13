import Image from 'next/image'
import BrotherhoodChapterNav, { ChapterIcon } from './BrotherhoodChapterNav'
import BrotherhoodQuickFacts from './BrotherhoodQuickFacts'
import BrotherhoodOverviewV2 from './BrotherhoodOverviewV2'
import HiloMovementCards from './HiloMovementCards'
import BandCrestBadge from './BandCrestBadge'
import { plural } from '@/lib/plural'
import BrotherhoodStreetStory from './BrotherhoodStreetStory'
import TempleTodayLine from './TempleTodayLine'
import { heritageFoldCount } from '@/lib/heritage-fold-count'
import styles from './BrotherhoodChaptersLayout.module.css'
import readingStyles from './BrotherhoodReadingLayout.module.css'

// Ficha 2.0 por capítulos (Tarea 13 · prototipo). Reutiliza las secciones ya
// existentes de la ficha (slots) y solo cambia su orden, su agrupación y la
// navegación. Todo se renderiza en el servidor: los plegables son <details>,
// cuyo contenido está en el HTML aunque empiece cerrado.

function Disclosure({ title, count, children, id }) {
  return <details className={readingStyles.disclosure} id={id}>
    <summary><span>{title}</span>{count ? <small>{count}</small> : null}<b aria-hidden="true">+</b></summary>
    <div className={readingStyles.disclosureBody}>{children}</div>
  </details>
}

function Chapter({ chapter, index, children, intro, owner, next, home }) {
  return <section className={styles.chapter} id={chapter.anchor} aria-labelledby={`${chapter.anchor}-titulo`} data-chapter={chapter.id}>
    <div className={`shell ${styles.chapterHead}`}>
      <p className={styles.chapterTitle} id={`${chapter.anchor}-titulo`} tabIndex={-1} data-chapter-title="">
        <span className={styles.chapterNumber} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
        <span className={styles.chapterOwner}>{owner}</span>
        <span className={styles.chapterName}>{chapter.label}</span>
      </p>
      {intro ? <p className={styles.chapterIntro}>{intro}</p> : null}
    </div>
    {children}
    {next || home ? <nav className={`shell ${styles.continue}`} aria-label={`Seguir desde ${chapter.label}`}>
      {next ? <a href={next.href} className={styles.continueNext}>
        <small>Sigue con</small>
        <strong><ChapterIcon icon={next.icon} className={styles.continueIcon} />{next.label}</strong>
        <span>{next.summary}</span>
        <b aria-hidden="true">›</b>
      </a> : null}
      {home ? <a href={home.href} className={styles.continueHome}>← Volver a {home.label}</a> : null}
    </nav> : null}
  </section>
}

function Supplement({ children }) {
  return <div className={`shell ${styles.supplement}`}>{children}</div>
}

export default function BrotherhoodChaptersLayout({
  brotherhood: h,
  chapters,
  profile,
  heroFactLabels = [],
  nextAppointment = null,
  movements = [],
  hasCrew = false,
  agendaCount = 0,
  hasMusic = false,
  tileMedia = null,
  crestSrc = '',
  milestone = null,
  currentBands = [],
  // «En la calle» (24/11/2026): novedades recientes; el resto, en Patrimonio.
  streetUpdates = [],
  archiveUpdates = null,
  slots,
}) {
  const byId = Object.fromEntries(chapters.map((chapter, index) => [chapter.id, { chapter, index }]))
  const owner = h.nombrePopular || h.nombreOficial || ''
  const render = (id, children, intro) => {
    if (!byId[id]) return null
    const { chapter, index } = byId[id]
    const next = chapters[index + 1] || null
    const home = index > 0 ? chapters[0] : null
    return <Chapter chapter={chapter} index={index} intro={intro} owner={owner} next={index > 0 ? next : null} home={home}>{children}</Chapter>
  }
  const [leadStory, ...otherStories] = movements
  const intro = h.resumen?.trim() || ''
  const renderedAt = new Date().toISOString()
  const destinations = chapters.filter((chapter) => chapter.id !== 'inicio')
  const isPenitencia = profile === 'penitencia'
  const hasHeritageExtras = h.simpecados?.length || h.cartelesFiestas?.length
  const heritageUpdates = archiveUpdates || h.estrenos || []
  const hasHeritage = h.patrimonio?.length || heritageUpdates.length
  const streetChapterId = isPenitencia ? 'cortejo' : 'procesion'
  const streetStory = <BrotherhoodStreetStory updates={streetUpdates} curiosities={h.curiosidades || []} />
  // Sin capítulo «En la calle» (sin titulares ni pasos), la historia lo acoge.
  const streetHost = byId[streetChapterId] ? streetChapterId : 'historia'

  // Música: el envoltorio #musica conserva el tratamiento lineal de la versión
  // lectura (sin tarjetas anidadas). En una Gloria vive dentro de Patrimonio.
  // Quién acompaña hoy (Cruz de Guía y pasos): el resumen musical de la
  // Hermandad; el detalle por paso sigue en Cortejo/Procesión.
  const bandsByProcession = new Map()
  for (const band of currentBands) {
    const group = band.procession || ''
    if (!bandsByProcession.has(group)) bandsByProcession.set(group, [])
    bandsByProcession.get(group).push(band)
  }
  const bandsToday = [...bandsByProcession].map(([procession, bands]) => <section key={procession} className={`shell ${styles.bandsToday}`}>
    <h3 className={styles.bandsTodayTitle}>{procession || 'Acompañan hoy'}</h3>
    <ul>{bands.map((band) => <li key={band.key} className={styles.bandToday}>
      <BandCrestBadge logoPath={band.logo?.logoPath} background={band.logo?.background} size={48} />
      <span className={styles.bandTodayText}>
        {band.bandaSlug ? <a href={`/bandas/${band.bandaSlug}`}>{band.banda}</a> : <strong>{band.banda}</strong>}
        {band.where.length ? <span>{band.where.join(' · ')}</span> : null}
      </span>
    </li>)}</ul>
  </section>)

  const music = <div id="musica" className={styles.flow}>
    {bandsToday}
    {slots.ownMusic}
    {slots.musicalHeritage}
    {slots.repertoires}
    {h.acompanamientos?.length ? <Supplement><Disclosure title="Acompañamientos históricos" count={plural(h.acompanamientos.length, 'etapa', 'etapas')}>{slots.historicalMusic}</Disclosure></Supplement> : null}
  </div>

  // Vida de hermandad: se llega desde Inicio; el detalle sigue en el HTML.
  const lifeLinks = [
    h.cultos?.length ? { title: 'Cultos', count: plural(h.cultos.length, 'culto', 'cultos'), body: slots.cults } : null,
    isPenitencia && h.salidas?.length ? { title: 'Salidas · ediciones y archivo', count: plural(slots.outingsCount ?? h.salidas.length, 'salida', 'salidas'), body: slots.outings, id: 'archivo-salidas' } : null,
    hasCrew ? { title: 'Igualás y ensayos', body: slots.crew } : null,
  ].filter(Boolean)

  // Accesos visuales de Inicio: el primero, con la foto del titular si existe.
  const tiles = <nav className={`shell ${styles.tiles}`} aria-label="Qué descubrir en esta ficha" data-count={destinations.length}>
    <ol>
      {destinations.map((chapter, index) => {
        const photo = index === 0 && tileMedia?.path ? tileMedia : null
        return <li key={chapter.id} className={photo ? styles.tilePhoto : ''}>
          <a href={chapter.href}>
            {photo ? <Image src={photo.path} alt="" fill sizes="(max-width: 899px) calc(100vw - 32px), 560px" className={styles.tileImage} /> : null}
            <span className={styles.tileIcon}><ChapterIcon icon={chapter.icon} /></span>
            <strong>{chapter.label}</strong>
            <span className={styles.tileSummary}>{chapter.summary}</span>
            <b aria-hidden="true">›</b>
          </a>
        </li>
      })}
    </ol>
  </nav>

  return <div className={styles.chapters} data-profile={profile} data-chapters-root="">
    <BrotherhoodChapterNav items={chapters} name={owner} crestSrc={crestSrc} />

    {render('inicio', <>
      {intro ? <div className="shell"><p className={styles.lead}>{intro}</p></div> : null}
      {/* «Hoy en el templo»: solo si el horario es fiable; lleva a «Visita el templo». */}
      <div className="shell"><TempleTodayLine seat={h.sedeDetalle} renderedAt={renderedAt} /></div>
      {destinations.length ? tiles : null}
      <div className={`shell ${styles.homeGrid}`}>
        <div className={styles.homeSide}>
          {nextAppointment}
          {milestone ? <div className={styles.milestone} id="gran-cita">{milestone}</div> : null}
          {leadStory ? <div className={styles.news} aria-labelledby="actualidad-titulo">
            <p className={styles.newsEyebrow} id="actualidad-titulo">Actualidad</p>
            <div className={styles.newsLead}><HiloMovementCards items={[leadStory]} compact headingLevel={3} hideProtagonist /></div>
            {otherStories.length ? <div className={styles.newsMore}><HiloMovementCards items={otherStories} secondary headingLevel={3} hideProtagonist /></div> : null}
          </div> : null}
        </div>
        <div className={styles.homeMain}>
          <div className={styles.essentials}>
            <BrotherhoodQuickFacts brotherhood={h} compact hidePeople heroFactLabels={[...heroFactLabels, 'Pasos', 'Titulares']} />
          </div>
          <Disclosure title="Sede, dirección y horarios">
            <BrotherhoodOverviewV2 brotherhood={h} practicalOnly />
          </Disclosure>
          {/* Vida de hermandad y canales en la misma columna: en ordenador
              ocupan el hueco junto a Próximamente; en móvil siguen debajo. */}
          {lifeLinks.length ? <div className={styles.life}>
            <p className={styles.subhead}>Vida de hermandad{agendaCount > 1 ? <small> · {plural(agendaCount, 'cita próxima', 'citas próximas')}</small> : null}</p>
            {lifeLinks.map((item) => <Disclosure key={item.title} title={item.title} count={item.count} id={item.id}>{item.body}</Disclosure>)}
          </div> : null}
          {slots.officialLinks}
        </div>
      </div>

    </>)}

    {render(streetChapterId, <>
      {slots.outingFeature}
      {streetHost === streetChapterId ? streetStory : null}
      {slots.steps}
      {isPenitencia ? slots.habit : null}
      {slots.titulars}
      {!isPenitencia && (slots.outingFeature ? slots.outingsCount : h.salidas?.length) ? <Supplement>
        <Disclosure
          title={slots.outingFeature ? 'Otras salidas' : 'La salida · horario y recorrido'}
          count={plural(slots.outingsCount ?? h.salidas.length, 'salida', 'salidas')}
          id="archivo-salidas"
        >{slots.outings}</Disclosure>
      </Supplement> : null}
      {isPenitencia && (hasHeritage || hasHeritageExtras) ? <Supplement>
        {hasHeritage ? <Disclosure title="Patrimonio y estrenos" count={heritageFoldCount(h.patrimonio, heritageUpdates)}>{slots.heritage}</Disclosure> : null}
        {h.simpecados?.length ? <Disclosure title="Simpecados" count={plural(h.simpecados.length, 'simpecado', 'simpecados')}>{slots.simpecados}</Disclosure> : null}
        {h.cartelesFiestas?.length ? <Disclosure title="Carteles" count={plural(h.cartelesFiestas.length, 'cartel', 'carteles')}>{slots.posters}</Disclosure> : null}
      </Supplement> : null}
    </>)}

    {render('musica', music)}

    {render('patrimonio', <div className={styles.flow}>
      {slots.occasion}
      {slots.heritage}
      {h.simpecados?.length || h.cartelesFiestas?.length ? <Supplement>
        {h.simpecados?.length ? <Disclosure title="Simpecados" count={plural(h.simpecados.length, 'simpecado', 'simpecados')}>{slots.simpecados}</Disclosure> : null}
        {h.cartelesFiestas?.length ? <Disclosure title="Carteles" count={plural(h.cartelesFiestas.length, 'cartel', 'carteles')}>{slots.posters}</Disclosure> : null}
      </Supplement> : null}
      {hasMusic ? music : null}
    </div>)}

    {render('historia', <>
      {streetHost === 'historia' ? streetStory : null}
      {isPenitencia && streetHost === 'historia' ? slots.habit : null}
      {slots.history}
      {/* Las curiosidades viven en «En la calle» (sin repetirlas aquí). */}
      {(h.viaCrucisCofradias?.length || h.participacionesConsejo?.length) ? <Supplement>
        <Disclosure title="Participaciones institucionales y Vía Crucis">{slots.council}{slots.viaCrucis}</Disclosure>
      </Supplement> : null}
    </>)}

    {render('hilo', <>
      {slots.thread}
      <Supplement><Disclosure title="Más rutas para tirar del hilo">{slots.discovery}</Disclosure></Supplement>
    </>)}
  </div>
}
