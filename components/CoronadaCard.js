import Image from 'next/image'
import Link from 'next/link'
import CoronationFrontEdit from '@/components/CoronationFrontEdit'
import EntityVisualFallback from '@/components/EntityVisualFallback'
import FrontPhotoEdit from '@/components/FrontPhotoEdit'
import styles from './CoronadasExplorer.module.css'

const ACT_STATUS_SUFFIX = { unconfirmed: ' · sin confirmar', postponed: ' · aplazada', suspended: ' · suspendida', cancelled: ' · cancelada' }
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']

// Día, mes y año de una fecha completa (AAAA-MM-DD), sin depender de la zona
// horaria del navegador. Con solo el año no hay hoja de calendario.
function dateParts(date = '') {
  const match = String(date).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const month = MONTHS[Number(match[2]) - 1]
  return month ? { day: String(Number(match[3])), month, year: match[1] } : null
}

function countdown(days) {
  if (days === 0) return 'Es hoy'
  if (days === 1) return 'Mañana'
  if (days > 1) return `Faltan ${days.toLocaleString('es-ES')} días`
  return ''
}

function isSvg(path = '') {
  return /\.svg(?:$|\?)/i.test(path)
}

// Sin foto: escudo de la hermandad sobre sus colores; sin escudo, el hilo de
// Hilo Cofrade sobre esos mismos colores. Nunca un hueco vacío.
function Visual({ item, priority }) {
  if (item.photo?.src) {
    return (
      <Image
        className={styles.photo}
        src={item.photo.src}
        alt={item.photo.alt || item.name}
        fill
        sizes="(max-width: 719px) 100vw, (max-width: 1099px) 50vw, 360px"
        priority={priority}
        style={{ objectPosition: item.photo.focus || '50% 30%' }}
      />
    )
  }
  if (item.crest) {
    return (
      <Image
        className={styles.crest}
        src={item.crest}
        alt={item.brotherhood ? `Escudo de ${item.brotherhood.name}` : ''}
        width={120}
        height={146}
        unoptimized={isSvg(item.crest)}
      />
    )
  }
  return <EntityVisualFallback className={styles.fallback} />
}

function Officiants({ officiants = [] }) {
  if (!officiants.length) return null
  return (
    <span className={styles.officiant}>
      {officiants.map((officiant, index) => (
        <span key={officiant.id}>
          {index ? ' y ' : ''}
          {officiant.href ? <Link href={officiant.href}>{officiant.name}</Link> : officiant.name}
        </span>
      ))}
    </span>
  )
}

// Bandas y formaciones que pusieron la música en la coronación y su procesión.
function Bands({ bands = [] }) {
  if (!bands.length) return null
  return (
    <span className={styles.bands}>
      <span className={styles.bandsLabel}>Música</span>{' '}
      {bands.map((band, index) => (
        <span key={`${band.href || band.name}-${index}`}>
          {index ? ', ' : ''}
          {band.href ? <Link href={band.href}>{band.name}</Link> : band.name}
        </span>
      ))}
    </span>
  )
}

export default function CoronadaCard({ item, priority = false, headingLevel = 3 }) {
  const Heading = `h${headingLevel}`
  const palette = item.palette || {}
  const style = {
    '--coronada-primary': palette.primario || undefined,
    '--coronada-dark': palette.oscuro || undefined,
  }

  return (
    <article className={styles.card} style={style} id={`coronada-${item.id}`}>
      <div className={`${styles.media} ${item.photo?.src ? styles.mediaPhoto : styles.mediaIdentity}`}>
        <Visual item={item} priority={priority} />
        {/* Lápiz de la foto de la imagen (#coronadas-lapiz-foto): solo con la
            sesión del Panel y, en móvil, oculto (la miniatura es pequeña). */}
        <FrontPhotoEdit kind="image" targetId={item.id} targetName={item.name} hasPhoto={Boolean(item.photo?.src)} placement="cover" />
        {item.year ? (
          <span className={styles.year}>
            <small>{item.isInProcess ? (/^Cabildo/.test(item.acts.at(-1)?.label || '') ? 'Cabildo' : 'Expediente') : item.isUpcoming ? 'Prevista' : item.kindLabel === 'Coronada' ? 'Coronada' : item.kindLabel}</small>
            {item.year}
          </span>
        ) : null}
      </div>
      <div className={styles.body}>
        <Heading className={styles.name}>
          {item.href ? <Link href={item.href}>{item.name}</Link> : item.name}
        </Heading>
        {item.brotherhood || item.municipality ? (
          <p className={styles.place}>
            {item.brotherhood
              ? (item.brotherhood.href ? <Link href={item.brotherhood.href}>{item.brotherhood.name}</Link> : item.brotherhood.name)
              : null}
            {item.brotherhood && item.municipality ? ' · ' : null}
            {item.municipality}
          </p>
        ) : null}
        <ol className={styles.acts}>
          {item.acts.map((act) => {
            const isProcess = act.kind === 'tramite'
            // La fecha de la coronación que viene es el dato principal: hoja de
            // calendario con los colores de la hermandad y cuenta atrás.
            const tile = act.status === 'upcoming' ? dateParts(act.date) : null
            const left = act.status === 'upcoming' ? countdown(act.daysLeft) : ''
            const editName = `${act.label} · ${item.name}`
            return (
              <li key={act.id} className={tile ? styles.actFeatured : isProcess ? styles.actProcess : undefined}>
                <div className={styles.actHead}>
                  <span className={styles.actLabel}>{act.label}{act.status === 'upcoming' && !tile ? ' · prevista' : ACT_STATUS_SUFFIX[act.status] || ''}</span>
                  {act.id ? <CoronationFrontEdit eventId={act.id} eventName={editName} /> : null}
                </div>
                {tile ? (
                  <div className={styles.dateHero}>
                    <time className={styles.dateTile} dateTime={act.date} aria-label={act.dateLabel}>
                      <span className={styles.dateMonth}>{tile.month}</span>
                      <span className={styles.dateDay}>{tile.day}</span>
                      <span className={styles.dateYear}>{tile.year}</span>
                    </time>
                    <span className={styles.dateText}>
                      <strong>{act.dateLabel}</strong>
                      {left ? <span className={styles.countdown}>{left}</span> : null}
                    </span>
                  </div>
                ) : act.status === 'upcoming' && act.dateLabel ? (
                  <time className={styles.dateStrong} dateTime={act.date || undefined}>{act.dateLabel}</time>
                ) : act.dateLabel ? (
                  <time dateTime={act.date || undefined}>{act.dateLabel}</time>
                ) : null}
                {isProcess && item.isInProcess ? (
                  <span className={styles.pending}>Fecha de la coronación: <strong>por anunciar</strong></span>
                ) : null}
                <Officiants officiants={act.officiants} />
                <Bands bands={act.bands} />
              </li>
            )
          })}
        </ol>
        {item.isInProcess && item.acts.at(-1)?.id ? (
          <CoronationFrontEdit mode="announce" eventId={item.acts.at(-1).id} eventName={item.name} />
        ) : null}
        {item.photo?.credit ? <p className={styles.credit}>{item.photo.credit}</p> : null}
      </div>
    </article>
  )
}
