import Image from 'next/image'
import AgendaClockRefresh from '@/components/AgendaClockRefresh'
import Link from 'next/link'
import ShareActions, { CalendarAddLink } from '@/components/ShareActions'
import AgendaEventThread from '@/components/AgendaEventThread'
import AgendaFollowedInPeriod from '@/components/AgendaFollowedInPeriod'
import { agendaItemBrotherhoodSlugs } from '@/lib/followed-brotherhoods'
import { agendaItemShare, agendaPeriodShare } from '@/lib/share'
import { agendaDisplayTitle, agendaEventAnchor, agendaRowStatus, scheduleTimeHint } from '@/lib/agenda-event-presentation'
import { agendaThreadLinks, organizerIncludesPlace, repeatsPlace } from '@/lib/agenda-event-relations'
import { cultTimeParts } from '@/lib/agenda-cult-time'
import { isSecondaryCult } from '@/lib/agenda-priority'
import { agendaScheduleSteps, nextScheduleStepAt } from '@/lib/agenda-schedule-steps'
import { contributionReadiness } from '@/lib/contributions/security'
import styles from './AgendaTemporalEventList.module.css'

function itemTime(item) {
  if (item.timeText) return item.timeText
  if (item.startTime && item.endTime) return `${item.startTime}–${item.endTime}`
  return item.startTime || scheduleTimeHint(item.schedule) || 'Hora por confirmar'
}

function dayLabel(item) {
  return item.temporalDateInfo?.weekdayLabel || item.dateInfo?.weekdayLabel || item.dateInfo?.label || item.temporalDate || item.date || 'Fecha por confirmar'
}

function groupByDate(items = []) {
  const groups = []
  const byDate = new Map()

  for (const item of items) {
    const key = item.temporalDate || item.date || 'sin-fecha'
    const info = item.temporalDateInfo || item.dateInfo || {}
    if (!byDate.has(key)) {
      const group = {
        key,
        label: dayLabel(item),
        day: info.day || '',
        month: info.month || '',
        items: [],
      }
      byDate.set(key, group)
      groups.push(group)
    }
    byDate.get(key).items.push(item)
  }

  return groups
}

// Foto del acto (#agenda-fotos): la propia del acto va en grande; la del titular
// o el escudo, en miniatura. Sin imagen, la cita no reserva hueco.
const OPTIMIZABLE = /^(\/(?!\/)|https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/)/i

function eventMedia(item) {
  const photo = item.photo
  if (photo?.path && photo.source === 'event') {
    const isPoster = photo.fit === 'contain'
    return {
      variant: 'feature', src: photo.path, alt: photo.alt || item.title || '', fit: photo.fit,
      credit: isPoster ? String(photo.credit || '').replace(/^Fotografía/, 'Cartel') : photo.credit,
    }
  }
  if (photo?.path && photo.source === 'titular') {
    return { variant: 'thumb', src: photo.path, alt: photo.alt || '', fit: 'cover', credit: photo.credit }
  }
  if (item.crestPath) return { variant: 'thumb', src: item.crestPath, alt: '', fit: 'contain', credit: '', crest: true }
  return null
}

function EventMedia({ item, media }) {
  const unoptimized = !OPTIMIZABLE.test(media.src) || /\.svg(\?|$)/i.test(media.src)
  // Miniaturas (escudo o titular) a tamaño fijo: srcset 1x/2x en vez de los 16
  // anchos que genera «fill» con «sizes» (≈2,5 KB de HTML por miniatura).
  const image = media.variant === 'thumb' ? (
    <Image
      src={media.src}
      alt={media.alt}
      width={104}
      height={104}
      unoptimized={unoptimized}
      style={{ display: 'block', width: '100%', height: '100%', boxSizing: 'border-box', objectFit: media.fit === 'contain' ? 'contain' : 'cover' }}
    />
  ) : (
    <Image
      src={media.src}
      alt={media.alt}
      fill
      sizes={media.variant === 'feature' ? '(max-width: 720px) 100vw, 260px' : '(max-width: 720px) 76px, 104px'}
      unoptimized={unoptimized}
      style={{ objectFit: media.fit === 'contain' ? 'contain' : 'cover' }}
    />
  )
  return (
    <figure className={styles.media} data-variant={media.variant} data-fit={media.fit} data-crest={media.crest ? 'true' : undefined}>
      {item.eventHref
        ? <Link href={item.eventHref} tabIndex={-1} aria-hidden={media.alt ? undefined : true} className={styles.mediaFrame}>{image}</Link>
        : <span className={styles.mediaFrame}>{image}</span>}
      {media.variant === 'feature' && media.credit ? <figcaption>{media.credit}</figcaption> : null}
    </figure>
  )
}

// «Ahora en la calle» (#agenda-hoy): en Hoy, lo que está en curso arriba del
// todo, con hasta cuándo y su próximo tramo. Se calcula en cada petición.
function LiveNow({ items }) {
  const seen = new Set()
  const live = items.filter((item) => item.liveState?.isLive && !seen.has(item.key) && seen.add(item.key))
  if (!live.length) return null
  const now = new Date()
  return (
    <section className={styles.liveNow} aria-labelledby="agenda-en-la-calle">
      <h3 id="agenda-en-la-calle"><span className={styles.livePulse} aria-hidden="true" />Ahora en la calle</h3>
      <ul>
        {live.map((item) => {
          const next = nextScheduleStepAt(item, now)
          return (
            <li key={item.key}>
              {item.eventHref ? <Link href={item.eventHref}>{agendaDisplayTitle(item)}</Link> : <strong>{agendaDisplayTitle(item)}</strong>}
              <small>{['Según horario publicado', item.liveState.timingLabel, next ? `Próximo: ${next.label} ${next.time}` : '', item.municipality].filter(Boolean).join(' · ')}</small>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// Cultos del día (#agenda-prioridad): después de besamanos, certámenes y
// salidas, en una lista compacta (hora, culto, Hermandad y lugar).
function DayCults({ items }) {
  if (!items.length) return null
  return (
    <div className={styles.cults}>
      <h4>Cultos <small>{items.length}</small></h4>
      <ul>
        {items.map((item) => {
          const time = cultTimeParts(itemTime(item))
          return (
          <li key={item.displayKey || item.key}>
            {time.lead === '—'
              ? <span className={styles.cultNoTime}>Hora por confirmar</span>
              : <time>{time.lead}</time>}
            <div>
              {item.eventHref ? <Link href={item.eventHref}>{agendaDisplayTitle(item)}</Link> : <strong>{agendaDisplayTitle(item)}</strong>}
              {time.detail ? <span className={styles.cultSchedule}>{time.detail}</span> : null}
              <small>{[item.organizer && !String(item.title).includes(item.organizer) ? item.organizer : '', item.place, item.municipality].filter(Boolean).join(' · ')}</small>
            </div>
          </li>
          )
        })}
      </ul>
    </div>
  )
}

// En los conciertos `actionLabel` es «Ver banda»: la acción principal abre la cita.
function primaryLabel(item) {
  return item.category === 'concerts' ? 'Ver cita' : item.actionLabel || 'Ver cita'
}

function categoryLabel(item) {
  return item.categoryLabel || item.calendarLabel || item.categoryName || 'Acto'
}

export default function AgendaTemporalEventList({ landing }) {
  const groups = groupByDate(landing.items)
  // Actos distintos: el de varios días se lista en cada uno de sus días.
  const count = landing.count ?? landing.items.length
  const periodShare = agendaPeriodShare(landing)

  return (
    <section className={styles.section} id="agenda-del-periodo" aria-labelledby="agenda-periodo-title">
      <div className="shell">
        <AgendaClockRefresh />
        <header className={styles.header}>
          <div>
            <span>{landing.shortLabel || (landing.period === 'cuaresma' ? 'Cuaresma' : landing.period === 'advent' ? 'Adviento' : landing.period === 'today' ? 'Hoy' : landing.period === 'tomorrow' ? 'Mañana' : 'Fin de semana')}</span>
            <h2 id="agenda-periodo-title">{landing.listHeading || 'Todos los actos cofrades'}</h2>
          </div>
          <strong>{count} {count === 1 ? 'acto' : 'actos'}</strong>
        </header>
        {/* Toda la agenda del periodo en un mensaje, para grupos de WhatsApp. */}
        {periodShare ? (
          <div className={styles.periodShare}>
            <span>{landing.period === 'cuaresma' ? 'Pásala a tu grupo: la agenda de Cuaresma' : landing.period === 'advent' ? 'Pásala a tu grupo: la agenda de Adviento' : landing.shortLabel ? `Pásala a tu grupo: los próximos ${landing.shortLabel.toLocaleLowerCase('es')}` : landing.period === 'weekend' ? 'Pásala a tu grupo: la agenda del fin de semana' : landing.period === 'tomorrow' ? 'Pásala a tu grupo: la agenda de mañana' : 'Pásala a tu grupo: la agenda de hoy'}</span>
            <ShareActions className={styles.periodShareFull} share={periodShare} contentType="agenda_period" analytics={{ agenda_period: landing.period, items_count: count }} />
            <ShareActions className={styles.periodShareIcons} compact iconsOnly share={periodShare} contentType="agenda_period" analytics={{ agenda_period: landing.period, items_count: count }} />
          </div>
        ) : null}

        <AgendaFollowedInPeriod
          periodLabel={landing.period === 'cuaresma' ? 'esta Cuaresma' : landing.period === 'advent' ? 'este Adviento' : landing.period === 'weekend' ? 'este fin de semana' : landing.period === 'tomorrow' ? 'mañana' : 'hoy'}
          items={[...new Map(landing.items.map((item) => [item.key || item.displayKey, {
            key: item.displayKey || item.key,
            title: item.title,
            time: itemTime(item) === 'Hora por confirmar' ? '' : itemTime(item),
            eventHref: item.eventHref || '',
            slugs: agendaItemBrotherhoodSlugs(item),
          }])).values()].filter((item) => item.slugs.length)}
        />

        {landing.period === 'today' ? <LiveNow items={landing.items} /> : null}

        <div className={styles.groups}>
          {groups.map((group) => (
            <section className={styles.dayGroup} data-single={groups.length === 1 ? 'true' : undefined} key={group.key} aria-labelledby={`agenda-dia-${group.key}`}>
              <header className={styles.dayHeading}>
                <time dateTime={group.key !== 'sin-fecha' ? group.key : undefined}>
                  <strong>{group.day || '—'}</strong>
                  <span>{group.month || 'FECHA'}</span>
                </time>
                <div>
                  <span>Jornada</span>
                  <h3 id={`agenda-dia-${group.key}`}>{group.label}</h3>
                  <small>{group.items.length} {group.items.length === 1 ? 'cita' : 'citas'}</small>
                </div>
              </header>

              {group.items.some((item) => !isSecondaryCult(item)) ? (
              <div className={styles.list}>
                {group.items.filter((item) => !isSecondaryCult(item)).map((item) => {
                  const media = eventMedia(item)
                  const status = landing.period === 'today' ? agendaRowStatus(item) : null
                  const placeText = organizerIncludesPlace(item.organizer, item.place) ? item.organizer : item.place
                  return (
                  <article
                    className={styles.row}
                    data-category={item.category || 'other'}
                    data-media={media?.variant}
                    data-status={status?.kind}
                    key={item.displayKey || item.key || item.href || item.id}
                  >
                    {media ? <EventMedia item={item} media={media} /> : null}
                    <div className={styles.time}>
                      <span className="sr-only">Hora: </span>
                      <strong>{itemTime(item)}</strong>
                    </div>

                    <div className={styles.copy}>
                      <div className={styles.topline}>
                        <span>{categoryLabel(item)}</span>
                        {status ? <em className={styles.rowStatus} data-kind={status.kind}>{status.label}</em> : null}
                        <ShareActions
                          compact
                          iconsOnly
                          className={styles.shareIcons}
                          share={agendaItemShare(item)}
                          contentType="agenda"
                          analytics={{ event_type: item.category, municipality: item.municipality, agenda_period: landing.period }}
                        />
                      </div>
                      <h4 className={styles.title}>{item.eventHref ? <Link href={item.eventHref}>{agendaDisplayTitle(item)}</Link> : agendaDisplayTitle(item)}</h4>
                      {/* Lugar en una línea de texto: el separador va pegado al dato anterior
                          (espacio duro), así nunca empieza una línea con «·». */}
                      <p className={styles.meta}>
                        {item.municipality ? (
                          item.municipalityHref
                            ? <Link className={styles.municipality} href={item.municipalityHref} aria-label={`Guía local de ${item.municipality}`}>{item.municipality}</Link>
                            : <strong className={styles.municipality}>{item.municipality}</strong>
                        ) : null}
                        {placeText ? <span className={styles.place}>{item.municipality ? '\u00a0· ' : ''}{placeText}</span> : null}
                        {/* Si la Hermandad tiene ficha, su nombre ya va enlazado en el hilo; si
                            solo repite el lugar, tampoco se muestra. Una banda enlazada no
                            es la organizadora: no la oculta. */}
                        {item.organizer
                          && !agendaThreadLinks(item).some((link) => link.kind === 'brotherhood')
                          && !repeatsPlace(item.organizer, item.place)
                          && placeText !== item.organizer
                          ? <span className={styles.organizer}>{item.municipality || item.place ? '\u00a0· ' : ''}{item.organizer}</span>
                          : null}
                      </p>
                      {/* Tramos (Salida, Carrera oficial, Entrada…), si hay más de uno. */}
                      {agendaScheduleSteps(item).length > 1 ? (
                        <p className={styles.steps}>
                          {agendaScheduleSteps(item).map((step) => <span key={step.label}><b>{step.label}</b> {step.time}</span>)}
                        </p>
                      ) : null}
                      {item.summary ? <p className={styles.summary}>{item.summary}</p> : null}
                      {(item.music || []).filter((band) => band.name && !band.href).length ? <p className={styles.summary}>♪ {(item.music || []).filter((band) => band.name && !band.href).map((band) => band.name).join(' · ')}</p> : null}
                      {media?.variant === 'thumb' && media.credit ? <p className={styles.photoCredit}>{item.photo?.name ? `Fotografía de ${item.photo.name}` : 'Fotografía'} · {media.credit.replace(/^Fotografía · /, '')}</p> : null}
                      <AgendaEventThread item={item} compact className={styles.thread} />
                    </div>
                    <div className={styles.actions}>
                      {item.eventHref ? <Link className={styles.primary} href={item.eventHref}>{primaryLabel(item)}<span aria-hidden="true" className={styles.arrow}>→</span></Link> : null}
                      <CalendarAddLink
                        href={item.date ? `/calendario/acto/${agendaEventAnchor(item)}.ics` : ''}
                        title={item.title}
                        contentType="agenda"
                        analytics={{ event_type: item.category, municipality: item.municipality, agenda_period: landing.period }}
                      />
                    </div>
                  </article>
                  )
                })}
              </div>
              ) : null}
              <DayCults items={group.items.filter(isSecondaryCult)} />
            </section>
          ))}
        </div>

        <nav className={styles.footer} aria-label="Seguir explorando la Agenda Cofrade">
          <span>Seguir explorando</span>
          <Link href="/agenda-cofrade">Agenda completa</Link>
          <Link href="/procesiones-de-gloria">Glorias</Link>
          <Link href="/extraordinarias">Extraordinarias</Link>
          <Link href="/igualas-y-ensayos">Igualás y ensayos</Link>
          {/* Solo con los envíos públicos abiertos (#agenda-envia). */}
          {contributionReadiness().enabled ? <Link href="/colabora/acto">¿Falta un acto? Envíalo</Link> : null}
        </nav>
      </div>
    </section>
  )
}
