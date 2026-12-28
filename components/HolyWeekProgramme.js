'use client'

import FramedCrest from '@/components/FramedCrest'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { trackEvent } from '@/lib/analytics/client'
import {
  followedServerSnapshot,
  followedSnapshot,
  subscribeFollowed,
  toggleFollowed,
  writeFollowed,
} from '@/lib/followed-brotherhoods'
import { REFERENCE_YEAR, dayPath, daySeo, normalizeSearch, programmeCountLabel } from '@/lib/holy-week-programme'
import { PROGRAMME_RETURN_KEY, programmeReturnEntry } from '@/lib/programme-return'
import {
  ALL_PROVINCE,
  CAPITAL_MUNICIPALITY,
  blockStatusLabel,
  dayBands,
  dayBandsHeading,
  dayShareText,
  dayShareUrl,
  filterItems,
  filterOptions,
  itemSearchMatch,
  itemShareText,
  itemShareUrl,
  itemsForMunicipality,
  municipalityFacets,
  municipalityOf,
  municipalityQuery,
  relatedProgrammeItems,
  timesStatus,
  whatsAppUrl,
} from '@/lib/holy-week-programme-app'
import styles from './HolyWeekProgramme.module.css'

const MINE = 'mi-programa'
const MUNICIPALITY_KEY = 'hc:programa-2027:municipio'

function SearchIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
}

function StarIcon({ filled = false, size = 20 }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
}

function ShareIcon() {
  return <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
}

function WhatsAppIcon({ size = 19 }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="currentColor"><path d="M12 2.2A9.7 9.7 0 0 0 3.6 16.8L2.3 21.7l5-1.3A9.7 9.7 0 1 0 12 2.2zm0 17.7c-1.5 0-2.9-.4-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.9zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.7-1.1.2-.6.2-1 .1-1.1l-.5-.3z" /></svg>
}

function ChevronIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
}

function CloseIcon() {
  return <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
}

function Crest({ item, size = 48 }) {
  // Todos los escudos a la misma medida, encuadrados por su silueta.
  if (item.crestPath) return <FramedCrest src={item.crestPath} size={size} fill={1} className={styles.crest} />
  return <span className={styles.crestFallback} style={{ '--crest-size': `${size}px`, '--entity-color': item.color || 'var(--hc-navy, #112339)' }} aria-hidden="true" />
}

// Bandas de la jornada en el municipio elegido (Sevilla, un pueblo o toda la
// provincia), con su escudo y enlace natural a la ficha de la Banda.
function DayBands({ day, items, municipality, municipalityName }) {
  const bands = dayBands(items, { withMunicipality: municipality === ALL_PROVINCE })
  if (!bands.length) return null
  return <section className={styles.dayBands} aria-labelledby="bandas-jornada">
    <h2 id="bandas-jornada">{dayBandsHeading(day.name, municipality, municipalityName)}</h2>
    <ul>
      {bands.map((band) => <li key={band.slug}>
        <BandBadge band={band} size={36} />
        <span>
          <Link href={band.href}>{band.name}</Link>
          <small>{band.brotherhoods.map((brotherhood) => brotherhood.name).join(' · ')}</small>
        </span>
      </li>)}
    </ul>
  </section>
}

// Escudo de banda a tamaño fijo (srcset 1x/2x): el componente compartido pide
// un srcset completo que, multiplicado por cada banda, encarecía la página.
function BandBadge({ band, size = 32, bare = false }) {
  if (!band.logoPath) return <span className={styles.bandEmpty} aria-hidden="true">♪</span>
  // En el cortejo (bare), el escudo suelto, sin círculo: solo lleva fondo la
  // banda que tiene color propio para su logo. En las listas, dentro del círculo.
  if (bare && !band.logoBackground) {
    return <span className={styles.bandCrest} aria-hidden="true"><FramedCrest src={band.logoPath} size={size} fill={1} /></span>
  }
  return <span className={styles.bandLogo} style={{ background: band.logoBackground || '#fff' }} aria-hidden="true">
    <FramedCrest src={band.logoPath} size={Math.round(size * 0.72)} fill={1} />
  </span>
}

// Foto del paso a tamaño fijo (srcset 1x/2x) y con carga diferida: la misma
// portada que su ficha. Sin foto no se pinta hueco.
function StepPhoto({ photo, size = 64, className }) {
  if (!photo?.src) return null
  // La Cruz de Guía se ve entera, sin recortar (como en la ficha).
  return <span className={className} data-contain={photo.contain ? 'true' : undefined} style={{ '--photo-size': `${size}px` }}>
    <Image src={photo.src} alt="" width={size} height={size} sizes={`${size}px`} loading="lazy" style={{ objectPosition: photo.focus || '50% 50%' }} />
  </span>
}

// Horario de la tarjeta: confirmado de 2027 (macizo) o referencia de 2026 (con borde).
function TimeChip({ item, day }) {
  const routeOfficial = item.routeSource === 'oficial' && item.timesSource !== 'oficial'
  const routeChip = routeOfficial ? <span className={styles.timeChip} data-tone="oficial"><em>Recorrido 2027</em></span> : null
  const status = timesStatus(item)
  if (!item.departure) {
    const pending = item.uncertainDay ? 'Madrugada o Viernes · hora por confirmar' : (day.order === 'salida' ? 'Hora de salida por confirmar' : 'Hora por confirmar')
    return <><span className={styles.timeChip} data-tone="pending">{pending}</span>{routeChip}</>
  }
  return <><span className={styles.timeChip} data-tone={status.tone}>
    <span>
      <span className={styles.srOnly}>Salida </span><strong>{item.departure}</strong>
      {item.arrival ? <><span aria-hidden="true"> → </span><span className={styles.srOnly}>, entrada </span><strong>{item.arrival}</strong></> : null}
    </span>
    <em>{routeOfficial ? `Horario · ${status.label}` : status.label}</em>
  </span>{routeChip}</>
}

function canShareNatively() {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
}

async function shareLink({ title, text, url }) {
  if (canShareNatively()) {
    try {
      await navigator.share({ title, text, url })
      return 'shared'
    } catch {
      return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}

function ShareButtons({ title, text, url, label, onDone }) {
  const [state, setState] = useState('')
  async function share() {
    const result = await shareLink({ title, text, url })
    setState(result === 'copied' ? 'Enlace copiado' : '')
    if (result === 'shared' || result === 'copied') onDone?.(result)
  }
  return <>
    <a
      className={styles.iconButton}
      href={whatsAppUrl(text, url)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Compartir ${label} por WhatsApp`}
      data-tone="whatsapp"
      onClick={() => onDone?.('whatsapp')}
    >
      <WhatsAppIcon />
    </a>
    <button type="button" className={styles.iconButton} aria-label={`Compartir ${label}`} onClick={share}>
      <ShareIcon />
    </button>
    <span className={styles.shareState} role="status">{state}</span>
  </>
}

function RouteLegs({ item, onPull }) {
  if (!item.legs.length) return null
  const routeLabel = blockStatusLabel(item, 'route')
  const timesLabel = item.departure ? blockStatusLabel(item, 'times') : ''
  return <div className={styles.block}>
    <div className={styles.blockHead}>
      <h4>Recorrido</h4>
      <span className={styles.references}>
        {timesLabel && timesLabel !== routeLabel ? <span className={styles.reference} data-tone={item.timesSource === 'oficial' ? 'oficial' : undefined}>Horario · {timesLabel}</span> : null}
        <span className={styles.reference} data-tone={item.routeSource === 'oficial' ? 'oficial' : undefined}>{timesLabel && timesLabel !== routeLabel ? `Recorrido · ${routeLabel}` : routeLabel}</span>
      </span>
    </div>
    <ol className={styles.legs} style={{ '--entity-color': item.color || 'var(--hc-navy, #112339)' }}>
      <li className={styles.legStop}>
        <span className={styles.legMarkFilled} aria-hidden="true" />
        <div>
          <p className={styles.legTitle}>Salida {item.departure ? <strong>{item.departure}</strong> : null}</p>
          {item.origin ? <p className={styles.legPlace}>{item.origin}</p> : null}
        </div>
      </li>
      {item.legs.map((leg) => leg.id === 'carrera'
        ? <li key={leg.id} className={styles.legCarrera}>
          <span className={styles.legMarkSquare} aria-hidden="true" />
          <div>
            <p className={styles.carreraTitle}>Carrera Oficial{item.campana ? <> · Campana <strong>{item.campana}</strong></> : null}</p>
            {/* La descripción es la de Sevilla: los pueblos tienen su propia Carrera Oficial. */}
            {item.scope === 'provincia' ? null : <p className={styles.legPlace}>Campana · Sierpes · Plaza de San Francisco · Avenida · Catedral</p>}
          </div>
        </li>
        : <li key={leg.id} className={styles.legStreets}>
          <span aria-hidden="true" />
          <div>
            <p className={styles.legLabel}>{leg.id === 'barrio' && item.scope === 'provincia' ? 'Itinerario' : leg.label}</p>
            <p className={styles.streets}>
              {leg.points.map((point, index) => <span key={`${point}-${index}`}>
                <button type="button" onClick={() => onPull(point)}>{point}</button>
                {index < leg.points.length - 1 ? <span aria-hidden="true" className={styles.dot}> · </span> : null}
              </span>)}
            </p>
          </div>
        </li>)}
      <li className={styles.legEnd}>
        <span className={styles.legMarkEmpty} aria-hidden="true" />
        <p className={styles.legTitle}>Entrada {item.arrival ? <strong>{item.arrival}</strong> : null}</p>
      </li>
    </ol>
  </div>
}

// Segunda línea de la tarjeta: la cofradía madre (la Borriquita) y el barrio;
// sin barrio, la sede en la capital.
function itemMeta(item) {
  return [
    item.parentName,
    item.neighborhood || (item.scope === 'provincia' ? '' : item.origin),
  ].filter(Boolean).join(' · ')
}

// Hábito de nazareno tal como está subido a la ficha: su imagen, que lleva a
// su cromo (#tunica-<id>). Con varios, cada uno con su nombre debajo.
function HabitFigure({ habit, named = false }) {
  return <Link href={habit.href} className={styles.habit} aria-label={habit.name ? `Hábito de nazareno: ${habit.name}` : 'Hábito de nazareno'}>
    <span className={styles.habitFigure}>
      <Image src={habit.imagenPath} alt={habit.imagenAlt} width={64} height={96} sizes="64px" loading="lazy" />
    </span>
    {named && habit.name ? <span className={styles.habitName}>{habit.name}</span> : null}
  </Link>
}

function RelatedProgramme({ days, day, item, onRelated }) {
  const { sameDay, sameMunicipality, municipality } = relatedProgrammeItems(days, day, item)
  const sections = [
    { label: 'En la misma jornada', items: sameDay, showDay: false },
    { label: `Más en ${municipality.name}`, items: sameMunicipality, showDay: true },
  ].filter((section) => section.items.length)
  if (!sections.length) return null
  return <nav className={styles.related} aria-label="Seguir por el Programa de Mano">
    <h4>Seguir en el programa</h4>
    {sections.map((section) => <div key={section.label}>
      <p>{section.label}</p>
      <ul className={styles.relatedLinks}>
        {section.items.map(({ day: targetDay, item: target }) => <li key={`${targetDay.id}--${target.key}`}>
          <Link href={itemShareUrl(targetDay.id, target, '')} prefetch={false} style={{ '--entity-color': target.color || 'var(--hc-navy, #112339)' }} onClick={(event) => {
            if (targetDay.id !== day.id || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            onRelated(targetDay.id, target)
          }}>
            <Crest item={target} size={32} />
            <span className={styles.relatedText}>
              <small>{section.showDay ? targetDay.name : municipalityOf(target).name}</small>
              <strong>{target.name}</strong>
            </span>
          </Link>
        </li>)}
      </ul>
    </div>)}
  </nav>
}

function ProgrammeItem({ item, day, open, onToggle, followed, onFollow, onPull, days, onRelated, hidden = false }) {
  const panelId = `panel-${day.id}--${item.key}`
  const accent = item.color || 'var(--hc-navy, #112339)'
  const hasTimes = item.departure && !item.legs.length
  const empty = !item.cortejo.length && !item.legs.length && !item.departure
  const meta = itemMeta(item)

  return <li id={`${day.id}--${item.key}`} className={styles.item} style={{ '--entity-color': accent }} hidden={hidden}>
    <h3 className={styles.itemTitle}><button type="button" className={styles.itemHead} aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
      <span className={styles.crestWrap}>
        <Crest item={item} />
        {item.position ? <span className={styles.position}>{item.position}</span> : null}
      </span>
      <span className={styles.itemName}>
        <strong>{item.name}</strong>
        {meta ? <span>{meta}</span> : null}
        <TimeChip item={item} day={day} />
      </span>
      <span className={styles.itemSide}>
        {followed ? <span className={styles.followedMark} aria-label="En mi programa"><StarIcon filled size={15} /></span> : null}
        {item.move ? <span className={item.move > 0 ? styles.moveUp : styles.moveDown} title="Cambio de puesto respecto a 2026">{item.move > 0 ? `↑ ${item.move}` : `↓ ${-item.move}`}</span> : null}
      </span>
      <StepPhoto photo={item.photo} size={56} className={styles.thumb} />
      <span className={styles.chevron} data-open={open ? 'true' : undefined}><ChevronIcon /></span>
    </button></h3>

    <div id={panelId} className={styles.panel} hidden={!open}>
      {open ? <>
      {/* Cómo reconocerla en la calle: el escudo (lleva a su ficha) y los
          hábitos de sus nazarenos tal como están subidos a la ficha. */}
      {item.habits?.length ? <div className={styles.identity}>
        <Link href={item.href} className={styles.identityCrest} aria-label={`Escudo de ${item.name}: ver su ficha`}>
          <Crest item={item} size={56} />
        </Link>
        <div className={styles.identityHabits}>
          {item.habits.map((habit) => <HabitFigure key={habit.id} habit={habit} named={item.habits.length > 1} />)}
        </div>
      </div> : null}

      {item.nazarenos ? <div className={styles.block}>
        <div className={styles.blockHead}>
          <h4>En la calle</h4>
          <span className={styles.reference}>Recuento {item.nazarenos.year}</span>
        </div>
        <div className={styles.times}>
          <div><span>Nazarenos</span><strong>{item.nazarenos.total}</strong>{item.nazarenos.totalNote ? <small>{item.nazarenos.totalNote}</small> : null}</div>
          {item.nazarenos.cortejo ? <div><span>Cortejo completo</span><strong>{item.nazarenos.cortejo}</strong>{item.nazarenos.cortejoNote ? <small>{item.nazarenos.cortejoNote}</small> : null}</div> : null}
        </div>
      </div> : null}

      {hasTimes ? <div className={styles.block}>
        <div className={styles.blockHead}>
          <h4>Horario</h4>
          <span className={styles.reference} data-tone={item.timesSource === 'oficial' ? 'oficial' : undefined}>{blockStatusLabel(item, 'times')}</span>
        </div>
        <div className={styles.times}>
          <div><span>Salida</span><strong>{item.departure}</strong></div>
          {item.arrival ? <div><span>Entrada</span><strong>{item.arrival}</strong></div> : null}
        </div>
        {item.origin ? <p className={styles.origin}>Desde {item.origin}</p> : null}
      </div> : null}

      {item.cortejo.length ? <div className={styles.block}>
        <div className={styles.blockHead}><h4>Qué verás pasar</h4></div>
        <ol className={styles.cortejo}>
          {item.cortejo.map((step) => <li key={step.key}>
            <span className={styles.cortejoDot} aria-hidden="true" />
            <div className={styles.stepBody}>
              <div>
                {step.href ? <Link href={step.href} className={styles.stepTitle}>{step.title}</Link> : <span className={styles.stepTitle}>{step.title}</span>}
                {/* HC-CORTEJO-VISUAL-01: la pieza de la Cruz de Guía (autor de la
                    pieza) y las insignias documentadas, como en la ficha. */}
                {step.meta ? <span className={styles.stepMeta}>{step.meta}</span> : null}
                {step.kind === 'insignias' ? <span className={styles.stepMeta}>{step.names.join(' · ')}</span> : null}
                {step.note ? <span className={styles.silent}>{step.note}</span> : null}
                {step.silent && !step.bands.length ? <span className={styles.silent}>Sin acompañamiento musical</span> : null}
                {step.bands.length ? <div className={styles.bands}>
                  {step.bands.map((band) => <button key={band.slug} type="button" className={styles.band} onClick={() => onPull(band.name)}>
                    <BandBadge band={band} size={40} bare />
                    <span className={styles.bandText}>
                      {band.segment || band.reference ? <small>{[band.segment, band.reference ? `Ref. ${REFERENCE_YEAR}` : ''].filter(Boolean).join(' · ')}</small> : null}
                      <span>{band.name}</span>
                    </span>
                  </button>)}
                </div> : null}
              </div>
              <span className={styles.stepAside}>
                <StepPhoto photo={step.photo} size={72} className={styles.stepPhoto} />
                {step.credit && step.photo ? <small className={styles.stepCredit}>Foto: {step.credit}</small> : null}
              </span>
            </div>
          </li>)}
        </ol>
      </div> : null}

      <RouteLegs item={item} onPull={onPull} />

      {empty ? <p className={styles.empty}>Cortejo y horario en preparación. Mientras tanto, su ficha reúne titulares, pasos y patrimonio.</p> : null}
      </> : null}

      {/* El enlace a la ficha va siempre en el HTML (aunque el panel esté
          cerrado) para que los buscadores sigan el hilo hasta cada Hermandad. */}
      <div className={styles.actions}>
        <Link href={item.href} className={styles.fichaLink}><span>Conoce {item.sentenceName}&nbsp;<span className={styles.fichaArrow} aria-hidden="true">→</span></span></Link>
        <button type="button" className={styles.iconButton} data-active={followed ? 'true' : undefined} aria-pressed={followed} aria-label={followed ? 'Quitar de mi programa' : 'Añadir a mi programa'} onClick={onFollow}>
          <StarIcon filled={followed} />
        </button>
        <ShareButtons
          title={item.name}
          text={itemShareText(day, item)}
          url={itemShareUrl(day.id, item)}
          label={item.name}
          onDone={(method) => trackEvent('programme_share', { share_target: 'hermandad', share_method: method, day: day.id })}
        />
      </div>
      {open ? <RelatedProgramme days={days} day={day} item={item} onRelated={onRelated} /> : null}
    </div>
  </li>
}

function dayKicker(day) {
  if (day.kind === 'visperas') return 'Vísperas'
  if (day.status === 'pending') return 'Orden pendiente'
  return 'Orden por la Carrera Oficial'
}

function dayBadge(day) {
  if (day.kind === 'visperas') return { label: 'Por hora de salida', tone: 'neutral' }
  if (day.status === 'pending') return { label: 'Pendiente', tone: 'warn' }
  if (day.status === 'reference2026') return { label: 'Orden de 2026', tone: 'neutral' }
  return null
}

function allItems(day) {
  return [...(day.items || []), ...(day.provinceItems || [])]
}

function findItem(day, itemKey) {
  return allItems(day).find((item) => item.key === itemKey) || null
}

function readMunicipalityPreference() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('municipio')
    if (fromUrl) return fromUrl
    return window.sessionStorage.getItem(MUNICIPALITY_KEY) || ''
  } catch {
    return ''
  }
}

function rememberMunicipality(value) {
  try {
    window.sessionStorage.setItem(MUNICIPALITY_KEY, value)
  } catch {
    // Sin almacenamiento: vale para esta visita.
  }
  try {
    const url = new URL(window.location.href)
    if (value && value !== CAPITAL_MUNICIPALITY.slug) url.searchParams.set('municipio', value)
    else url.searchParams.delete('municipio')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  } catch {
    // Navegadores muy antiguos: el filtro sigue funcionando sin tocar la URL.
  }
}

// Cada jornada tiene su URL (/semana-santa-sevilla-2027/miercoles-santo): las
// pestañas y el paginador son enlaces reales, rastreables, y la navegación
// sigue siendo instantánea. Solo la jornada de la página viaja completa; del
// resto de la semana llega lo justo para el buscador y «Mi programa».
// Sevilla capital es la vista inicial (orden de paso del Consejo); la provincia
// se elige por municipio, sin URL propia (?municipio= solo para compartir).
export default function HolyWeekProgramme({ days = [], activeDayId = '', dateLabels = {}, mode = 'hub' }) {
  const router = useRouter()
  const activeDay = activeDayId || days[0]?.id || ''
  const [showMine, setShowMine] = useState(false)
  const [openKey, setOpenKey] = useState('')
  const [query, setQuery] = useState('')
  const [municipality, setMunicipality] = useState(CAPITAL_MUNICIPALITY.slug)
  const [neighborhood, setNeighborhood] = useState('')
  const [band, setBand] = useState('')
  // Tarjeta a la que bajar cuando ya esté pintada (al cambiar de municipio la
  // lista se vuelve a pintar antes de que exista).
  const [scrollTarget, setScrollTarget] = useState(null)
  const followed = useSyncExternalStore(subscribeFollowed, followedSnapshot, followedServerSnapshot)
  const followedSlugs = useMemo(() => new Set(followed.map((item) => item.slug)), [followed])

  const dayIndex = days.findIndex((day) => day.id === activeDay)
  const day = days[dayIndex]
  const facets = useMemo(() => (day ? municipalityFacets(day) : { capital: { ...CAPITAL_MUNICIPALITY, count: 0 }, province: [], provinceCount: 0 }), [day])

  function chooseMunicipality(value, { remember = true } = {}) {
    setMunicipality(value)
    setNeighborhood('')
    setBand('')
    if (remember) rememberMunicipality(value)
  }

  // Municipio elegido: el del enlace (?municipio=) o el de esta visita.
  useEffect(() => {
    const preferred = readMunicipalityPreference()
    if (!preferred || preferred === CAPITAL_MUNICIPALITY.slug) return
    if (preferred === ALL_PROVINCE || facets.province.some((entry) => entry.slug === preferred)) {
      setMunicipality(preferred)
      return
    }
    // Ese municipio no tiene hermandades hoy: se abre Sevilla y se recuerda.
    setMunicipality(CAPITAL_MUNICIPALITY.slug)
  }, [facets])

  // Enlace compartido: #miercoles-santo--el-baratillo abre esa cofradía. Los
  // enlaces antiguos a la portada con el ancla de otra jornada llevan a su página.
  useEffect(() => {
    function openFromHash() {
      const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''))
      if (!hash) return
      const [dayId, itemKey] = hash.split('--')
      if (!days.some((candidate) => candidate.id === dayId)) return
      setQuery('')
      setShowMine(false)
      if (dayId !== activeDay) {
        router.replace(`${dayPath(dayId)}${window.location.search}#${hash}`)
        return
      }
      if (itemKey) {
        const target = findItem(days[days.findIndex((candidate) => candidate.id === dayId)], itemKey)
        if (target) {
          setMunicipality(target.scope === 'provincia' ? municipalityOf(target).slug : CAPITAL_MUNICIPALITY.slug)
          setNeighborhood('')
          setBand('')
        }
        setOpenKey(hash)
        setScrollTarget({ id: hash, behavior: 'auto' })
      }
    }
    openFromHash()
    window.addEventListener('hashchange', openFromHash)
    return () => window.removeEventListener('hashchange', openFromHash)
  }, [days, activeDay, router])

  useEffect(() => {
    if (!scrollTarget) return
    const element = document.getElementById(scrollTarget.id)
    if (!element) return
    element.scrollIntoView({ block: 'start', behavior: scrollTarget.behavior })
    setScrollTarget(null)
  }, [scrollTarget, municipality, openKey])

  // El municipio elegido, siempre a la vista en su tira.
  useEffect(() => {
    const chip = document.querySelector('[data-municipality-chip][aria-pressed="true"]')
    const strip = chip?.parentElement
    if (!chip || !strip || strip.scrollWidth <= strip.clientWidth) return
    strip.scrollTo({ left: chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2 })
  }, [municipality])

  // La pestaña de la jornada activa siempre a la vista en la tira.
  useEffect(() => {
    const tab = document.querySelector(`[data-day-tab="${showMine ? MINE : activeDay}"]`)
    const strip = tab?.closest('nav')
    if (!tab || !strip) return
    // Solo desplazamiento horizontal de la tira: la página no se mueve.
    strip.scrollTo({ left: tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2 })
  }, [activeDay, showMine])

  const normalizedQuery = normalizeSearch(query)
  const searching = normalizedQuery.length >= 2
  const results = useMemo(() => {
    if (!searching) return []
    return days.flatMap((resultDay) => allItems(resultDay).map((item) => {
      const why = itemSearchMatch(item, normalizedQuery)
      return why ? { day: resultDay, item, why } : null
    }).filter(Boolean))
  }, [days, normalizedQuery, searching])

  const mine = useMemo(() => days.flatMap((mineDay) => allItems(mineDay)
    .filter((item) => followedSlugs.has(item.slug))
    .map((item) => ({ day: mineDay, item }))), [days, followedSlugs])

  const baseItems = useMemo(() => (day ? itemsForMunicipality(day, municipality) : []), [day, municipality])
  const options = useMemo(() => filterOptions(baseItems), [baseItems])
  const visible = useMemo(() => filterItems(baseItems, { neighborhood, band }), [baseItems, neighborhood, band])
  const visibleKeys = useMemo(() => new Set(visible.map((item) => item.key)), [visible])
  const filtering = Boolean(neighborhood || band)
  // Todas las hermandades de la jornada van en el HTML (SEO local: Google lee
  // también las de cada pueblo y sus enlaces); el municipio elegido decide qué
  // grupo se ve. Sevilla, sin rótulo; cada pueblo, con el suyo.
  const groups = useMemo(() => {
    if (!day) return []
    const province = facets.province.map((entry) => ({
      slug: entry.slug,
      name: entry.name,
      items: itemsForMunicipality(day, entry.slug),
    }))
    return [{ slug: CAPITAL_MUNICIPALITY.slug, name: '', items: day.items || [] }, ...province].map((group) => {
      const inView = municipality === ALL_PROVINCE ? group.slug !== CAPITAL_MUNICIPALITY.slug : group.slug === municipality
      const shown = inView ? group.items.filter((item) => visibleKeys.has(item.key)) : []
      return { ...group, inView: inView && shown.length > 0, shownCount: shown.length }
    })
  }, [day, facets, municipality, visibleKeys])

  function goTo(dayId, item = null) {
    setQuery('')
    setShowMine(false)
    const itemKey = item?.key || ''
    const target = item?.scope === 'provincia' ? municipalityOf(item).slug : CAPITAL_MUNICIPALITY.slug
    if (dayId !== activeDay) {
      if (item) rememberMunicipality(target)
      router.push(itemKey ? `${dayPath(dayId)}${municipalityQuery(target)}#${dayId}--${itemKey}` : dayPath(dayId))
      return
    }
    if (item) chooseMunicipality(target)
    setOpenKey(itemKey ? `${dayId}--${itemKey}` : '')
    setScrollTarget({ id: itemKey ? `${dayId}--${itemKey}` : 'programa-jornada', behavior: 'smooth' })
  }

  function follow(item) {
    const isFollowing = followedSlugs.has(item.slug)
    const brotherhood = { slug: item.slug, name: item.parentName || item.name, municipality: municipalityOf(item).name }
    writeFollowed(toggleFollowed(followed, brotherhood))
    // Mismo evento que «Seguir hermandad» (Mi Hilo): el favorito es el mismo.
    trackEvent(isFollowing ? 'unfollow_brotherhood' : 'follow_brotherhood', {
      brotherhood_name: brotherhood.name,
      municipality: brotherhood.municipality,
      placement: 'programa_de_mano',
    })
  }

  const badge = day ? dayBadge(day) : null
  const seo = day ? daySeo(day, day.items.length) : null
  const selectedName = municipality === ALL_PROVINCE
    ? 'la provincia'
    : municipality === CAPITAL_MUNICIPALITY.slug
      ? CAPITAL_MUNICIPALITY.name
      : facets.province.find((entry) => entry.slug === municipality)?.name || ''

  // Al ir a la ficha de una Hermandad desde su cofradía, se recuerda dónde
  // volver («‹ Programa» en la ficha). Captura: vale para escudo, hábitos y
  // «Conoce…», sin tocar cada enlace.
  const rememberReturn = (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href^="/hermandades/"]') : null
    const card = link?.closest('li[id*="--"]')
    if (!link || !card) return
    const entry = programmeReturnEntry({ href: link.getAttribute('href'), itemId: card.id, days, activeDayId: activeDay, search: window.location.search })
    if (!entry) return
    try { window.sessionStorage.setItem(PROGRAMME_RETURN_KEY, JSON.stringify(entry)) } catch { /* sin almacenamiento, sin botón */ }
  }

  return <div className={styles.programme} onClickCapture={rememberReturn}>
    <div className={styles.searchBar}>
      <label className={styles.search}>
        <SearchIcon />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Hermandad, banda, barrio, pueblo o calle"
          aria-label="Buscar en el programa una hermandad, una banda, un barrio, un municipio o una calle"
          enterKeyHint="search"
        />
        {query ? <button type="button" onClick={() => setQuery('')} aria-label="Borrar búsqueda"><CloseIcon /></button> : null}
      </label>
      <p>Busca en toda la semana. Toca una banda o una calle para tirar del hilo.</p>
    </div>

    {searching ? <section className={styles.results} aria-live="polite">
      <p className={styles.resultsCount}><strong>{results.length}</strong> {results.length === 1 ? 'resultado' : 'resultados'} para «{query}»</p>
      {results.length ? <ul>
        {results.map(({ day: resultDay, item, why }) => <li key={`${resultDay.id}-${item.key}`}>
          <button type="button" onClick={() => goTo(resultDay.id, item)}>
            <Crest item={item} size={36} />
            <span>
              <small>{resultDay.name}{item.departure ? ` · ${item.departure}` : ''}</small>
              <strong>{item.name}</strong>
              <span>{why}</span>
            </span>
          </button>
        </li>)}
      </ul> : <p className={styles.noResults}>No aparece en el programa. Prueba con otra calle o con el nombre corto de la banda.</p>}
    </section> : null}

    <div hidden={searching}>
      <nav className={styles.days} aria-label="Jornadas">
        <ul>
          {days.map((tabDay) => <li key={tabDay.id}>
            <Link
              href={dayPath(tabDay.id)}
              scroll={false}
              aria-current={tabDay.id === activeDay && !showMine ? 'page' : undefined}
              data-day-tab={tabDay.id}
              data-pending={tabDay.status === 'pending' ? 'true' : undefined}
              onClick={() => { setShowMine(false); setOpenKey('') }}
            >
              <strong>{tabDay.short}</strong>
              <span>{dateLabels[tabDay.id]?.short}</span>
            </Link>
          </li>)}
          <li>
            <button type="button" aria-pressed={showMine} data-day-tab={MINE} onClick={() => setShowMine(!showMine)} className={styles.mineTab}>
              <StarIcon filled={showMine} size={16} />
              <span>Mi programa{followed.length ? ` · ${mine.length}` : ''}</span>
            </button>
          </li>
        </ul>
      </nav>

      <section id="programa-jornada" className={styles.mine} hidden={!showMine} aria-labelledby="mi-programa-titulo">
        <h2 id="mi-programa-titulo">Mi programa</h2>
        <p>Las cofradías que marcas con la estrella, jornada a jornada y en el orden en que salen. Son las mismas de «Mis hermandades» y se guardan solo en este dispositivo, sin registro.</p>
        {mine.length ? <ul>
          {mine.map(({ day: mineDay, item }) => <li key={`${mineDay.id}-${item.key}`}>
            <button type="button" onClick={() => goTo(mineDay.id, item)}>
              <Crest item={item} size={36} />
              <span>
                <small>{mineDay.name} · {dateLabels[mineDay.id]?.short}{item.scope === 'provincia' ? ` · ${municipalityOf(item).name}` : ''}</small>
                <strong>{item.name}</strong>
                <TimeChip item={item} day={mineDay} />
              </span>
            </button>
          </li>)}
        </ul> : <p className={styles.noResults}>Aún no has marcado ninguna. Abre una cofradía y toca la estrella para añadirla.</p>}
        {/* Las mismas estrellas alimentan Mi Hilo: una sola línea, solo si hay algo marcado. */}
        {mine.length ? <p className={styles.mineMore}><Link href="/mi-hilo" onClick={() => trackEvent('mi_hilo_entry', { placement: 'programa_de_mano' })}>Sus cultos y citas de todo el año, en Mi Hilo <span aria-hidden="true">→</span></Link></p> : null}
      </section>

      {day ? <section id={day.id} className={styles.day} hidden={showMine} aria-labelledby={`${day.id}-titulo`}>
        <header className={styles.dayHead}>
          {mode === 'day'
            ? <h2 id={`${day.id}-titulo`}>{seo.listHeading}</h2>
            : <>
              <p className={styles.kicker}>{dayKicker(day)}</p>
              <h2 id={`${day.id}-titulo`}><Link href={dayPath(day.id)} className={styles.dayTitleLink}>{day.name}</Link></h2>
            </>}
          {/* En la página de la jornada, la fecha y el número ya van en la
              cabecera y el rótulo del orden es el propio H2: sin repetirlos. */}
          {mode === 'day' ? null : <p className={styles.dayMeta}>{dateLabels[day.id]?.long} · {programmeCountLabel(day.items)}</p>}
          {(badge && mode !== 'day') || day.note ? <p className={styles.dayNote}>
            {badge && mode !== 'day' ? <span data-tone={badge.tone}>{badge.label}</span> : null}
            {day.note ? <span>{day.note}</span> : null}
          </p> : null}
        </header>

        {facets.province.length ? <div className={styles.places} role="group" aria-label="Municipio">
          <button type="button" data-municipality-chip aria-pressed={municipality === CAPITAL_MUNICIPALITY.slug} onClick={() => chooseMunicipality(CAPITAL_MUNICIPALITY.slug)}>
            Sevilla <span>{facets.capital.count}</span>
          </button>
          <button type="button" data-municipality-chip aria-pressed={municipality === ALL_PROVINCE} onClick={() => chooseMunicipality(ALL_PROVINCE)}>
            Provincia <span>{facets.provinceCount}</span>
          </button>
          {facets.province.map((entry) => <button key={entry.slug} type="button" data-municipality-chip aria-pressed={municipality === entry.slug} onClick={() => chooseMunicipality(entry.slug)}>
            {entry.name} <span>{entry.count}</span>
          </button>)}
        </div> : null}

        <div className={styles.toolbar}>
          {options.neighborhoods.length > 1 ? <label className={styles.filter}>
            <span>Barrio</span>
            <select value={neighborhood} onChange={(event) => setNeighborhood(event.target.value)}>
              <option value="">Todos</option>
              {options.neighborhoods.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label> : null}
          {options.bands.length > 1 ? <label className={styles.filter}>
            <span>Banda</span>
            <select value={band} onChange={(event) => setBand(event.target.value)}>
              <option value="">Todas</option>
              {options.bands.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label> : null}
        </div>

        <div className={styles.metaRow}>
          <p className={styles.legend}>
            <span className={styles.timeChip} data-tone="oficial"><em>Oficial 2027</em></span>
            <span className={styles.timeChip} data-tone="referencia"><em>Ref. 2026</em></span>
            <span>horario publicado o el del año pasado</span>
          </p>
          <div className={styles.dayShare}>
            <span>Compartir</span>
            <ShareButtons
              title={`${day.name} · Semana Santa 2027`}
              text={dayShareText(day, municipality === ALL_PROVINCE ? 'la provincia' : selectedName)}
              url={dayShareUrl(day.id, municipality)}
              label={municipality === CAPITAL_MUNICIPALITY.slug ? `el ${day.name}` : `el ${day.name} en ${selectedName}`}
              onDone={(method) => trackEvent('programme_share', { share_target: 'jornada', share_method: method, day: day.id })}
            />
          </div>
        </div>

        <p className={styles.count} aria-live="polite">
          {filtering
            ? <>{visible.length} de {baseItems.length} {baseItems.length === 1 ? 'salida' : 'salidas'}{municipality !== CAPITAL_MUNICIPALITY.slug ? ` en ${selectedName}` : ''}</>
            : municipality !== CAPITAL_MUNICIPALITY.slug && baseItems.length
              ? <>{baseItems.length} {baseItems.length === 1 ? 'salida' : 'salidas'} en {selectedName}, por hora de salida</>
              : null}
          {filtering ? <button type="button" onClick={() => { setNeighborhood(''); setBand('') }}>Quitar filtros</button> : null}
        </p>

        {groups.map((group) => <div key={group.slug} className={styles.group} hidden={!group.inView}>
          {group.name ? <h3 className={styles.groupTitle}>{group.slug !== CAPITAL_MUNICIPALITY.slug ? `Semana Santa de ${group.name}` : group.name} <span>{group.inView ? group.shownCount : group.items.length}</span></h3> : null}
          <ol className={styles.list}>
            {group.items.map((item) => {
              const key = `${day.id}--${item.key}`
              return <ProgrammeItem
                key={key}
                item={item}
                day={day}
                hidden={group.inView && !visibleKeys.has(item.key)}
                open={openKey === key}
                onToggle={() => setOpenKey(openKey === key ? '' : key)}
                followed={followedSlugs.has(item.slug)}
                onFollow={() => follow(item)}
                days={days}
                onRelated={(dayId, target) => {
                  // La apertura manual no añade un hash. Guarda la salida de origen
                  // en la entrada actual para que Atrás restaure esta tarjeta.
                  window.history.replaceState(window.history.state, '', itemShareUrl(day.id, item, ''))
                  window.history.pushState(null, '', itemShareUrl(dayId, target, ''))
                  goTo(dayId, target)
                }}
                onPull={(text) => { setQuery(text); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
              />
            })}
          </ol>
        </div>)}
        {visible.length ? null : <p className={styles.noResults}>
          {filtering ? 'Ninguna hermandad de la jornada cumple esos filtros.' : `No hay hermandades de ${selectedName} en el programa del ${day.name}.`}
          {municipality !== CAPITAL_MUNICIPALITY.slug ? <> <button type="button" className={styles.inlineButton} onClick={() => chooseMunicipality(CAPITAL_MUNICIPALITY.slug)}>Ver Sevilla</button></> : null}
        </p>}

        <nav className={styles.pager} aria-label="Jornadas contiguas">
          {dayIndex > 0 ? <Link href={dayPath(days[dayIndex - 1].id)}><span>‹ Anterior</span><strong>{days[dayIndex - 1].name}</strong></Link> : <span />}
          {dayIndex < days.length - 1 ? <Link href={dayPath(days[dayIndex + 1].id)} data-next="true"><span>Sigue con ›</span><strong>{days[dayIndex + 1].name}</strong></Link> : null}
        </nav>

        {/* También en la portada (panel de la jornada en curso): sigue al chip de municipio. */}
        <DayBands day={day} items={baseItems} municipality={municipality} municipalityName={selectedName} />
      </section> : null}
    </div>
  </div>
}
