'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import CalendarSubscribeLinks from '@/components/CalendarSubscribeLinks'
import useFollowedBands from '@/components/useFollowedBands'
import useFollowedBrotherhoods from '@/components/useFollowedBrotherhoods'
import useFollowedMunicipalities from '@/components/useFollowedMunicipalities'
import { trackEvent } from '@/lib/analytics/client'
import { agendaDayTimes, madridNow } from '@/lib/agenda-clock'
import { miHiloCalendarPath } from '@/lib/agenda-ics-links'
import { plural } from '@/lib/plural'
import {
  MI_HILO_ENTITY_HREF,
  MI_HILO_LAST_OPEN_KEY,
  MI_HILO_UPCOMING_PREVIEW,
  groupMiHiloAgenda,
  matchMiHiloAgenda,
  matchMiHiloUpdates,
  miHiloFollowCount,
  miHiloReturnBucket,
} from '@/lib/mi-hilo'
import styles from './MiHilo.module.css'

function StarIcon({ filled = true }) {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
      <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}

const DATE_FORMAT = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

function dateParts(value = '') {
  if (!value) return { day: '—', month: '', weekday: '' }
  const parts = DATE_FORMAT.formatToParts(new Date(`${value}T12:00:00Z`))
  const pick = (type) => parts.find((part) => part.type === type)?.value?.replace('.', '') || ''
  return { day: pick('day'), month: pick('month').toLocaleUpperCase('es'), weekday: pick('weekday') }
}

function timeLabel(entry) {
  const { start } = agendaDayTimes(entry, entry.effectiveDate || entry.date)
  if (start !== null && start !== undefined) return `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`
  return entry.timeText || 'Hora por confirmar'
}

// Lugar y localidad sin repetir el pueblo cuando el lugar ya lo nombra.
function placeLabel(entry) {
  const place = entry.place || ''
  const town = entry.municipality || ''
  if (!town || place.toLocaleLowerCase('es').includes(town.toLocaleLowerCase('es'))) return place || town
  return place ? `${place}, ${town}` : town
}

function trackEntity(type, placement) {
  trackEvent('mi_hilo_entity_click', { entity_type: type, placement })
}

function Reasons({ reasons = [] }) {
  return (
    <ul className={styles.reasons} aria-label="Por qué aparece">
      {reasons.map((reason) => (
        <li key={`${reason.type}:${reason.slug}`}>
          <Link href={MI_HILO_ENTITY_HREF[reason.type](reason.slug)} onClick={() => trackEntity(reason.type, 'cita')}>
            <StarIcon /> {reason.name}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function AgendaEntry({ entry }) {
  const date = dateParts(entry.effectiveDate || entry.date)
  const title = entry.href
    ? <Link href={entry.href} onClick={() => trackEvent('mi_hilo_event_open', { event_category: entry.category })}>{entry.title}</Link>
    : entry.title
  return (
    <li className={styles.entry} data-extraordinary={entry.extraordinary ? 'true' : undefined}>
      <time className={styles.date} dateTime={entry.effectiveDate || entry.date}>
        <span>{date.weekday}</span>
        <strong>{date.day}</strong>
        <span>{date.month}</span>
      </time>
      <div className={styles.entryBody}>
        <p className={styles.kind}>
          {entry.extraordinary ? <span className={styles.extraordinary}>Extraordinaria</span> : null}
          {entry.kind}
          {entry.status ? <span className={styles.status}> · {entry.status}</span> : null}
        </p>
        <h3 className={styles.entryTitle}>{title}</h3>
        <p className={styles.meta}>
          <strong>{timeLabel(entry)}</strong>
          {placeLabel(entry) ? ` · ${placeLabel(entry)}` : ''}
        </p>
        <Reasons reasons={entry.reasons} />
      </div>
    </li>
  )
}

function AgendaBucket({ bucket, expanded, onExpand }) {
  if (!bucket.items.length) return null
  const isUpcoming = bucket.key === 'upcoming'
  const visible = isUpcoming && !expanded ? bucket.items.slice(0, MI_HILO_UPCOMING_PREVIEW) : bucket.items
  return (
    <section className={styles.bucket} aria-labelledby={`mi-hilo-${bucket.key}`}>
      <h3 id={`mi-hilo-${bucket.key}`} className={styles.bucketTitle}>
        {bucket.label} <span>{plural(bucket.items.length, 'cita', 'citas')}</span>
      </h3>
      <ul className={styles.entries}>
        {visible.map((entry) => <AgendaEntry key={entry.key} entry={entry} />)}
      </ul>
      {visible.length < bucket.items.length ? (
        <button type="button" className={styles.more} onClick={onExpand}>
          Ver las {bucket.items.length} próximas citas
        </button>
      ) : null}
    </section>
  )
}

function FollowedGroup({ type, items, onRemove }) {
  if (!items.length) return null
  const labels = { brotherhood: ['Hermandad', 'Hermandades'], band: ['Banda', 'Bandas'], municipality: ['Localidad', 'Localidades'] }[type]
  return (
    <div className={styles.followedGroup}>
      <h3>{items.length === 1 ? labels[0] : labels[1]} <span>{items.length}</span></h3>
      <ul>
        {items.map((item) => (
          <li key={item.slug}>
            <Link href={MI_HILO_ENTITY_HREF[type](item.slug)} onClick={() => trackEntity(type, 'seguidas')}>
              <strong>{item.name}</strong>
              {item.municipality && type !== 'municipality' ? <span>{item.municipality}</span> : null}
            </Link>
            <button type="button" className={styles.remove} onClick={() => onRemove(item)} aria-label={`Dejar de seguir ${item.name}`}>
              Dejar de seguir
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SuggestionButton({ active, onClick, children }) {
  return (
    <button type="button" className={styles.suggestion} aria-pressed={active} data-active={active ? 'true' : undefined} onClick={onClick}>
      <StarIcon filled={active} /> {children}
    </button>
  )
}

function EmptyState({ suggestions, brotherhoods, municipalities }) {
  const followedBrotherhoods = new Set(brotherhoods.followed.map((item) => item.slug))
  const followedMunicipalities = new Set(municipalities.followed.map((item) => item.slug))
  return (
    <section className={styles.empty} aria-labelledby="mi-hilo-empty">
      <h2 id="mi-hilo-empty">Empieza a tirar del hilo</h2>
      <p>
        Sigue tus hermandades, tus bandas y tu pueblo con la estrella <StarIcon filled={false} /> de su ficha.
        Aquí verás sus próximas citas, de hoy al fin de semana, y lo último que cambie.
      </p>
      {suggestions.brotherhoods.length ? (
        <div className={styles.suggestions}>
          <h3>Con citas estos días</h3>
          <ul>
            {suggestions.brotherhoods.map((item) => (
              <li key={item.slug}>
                <SuggestionButton
                  active={followedBrotherhoods.has(item.slug)}
                  onClick={() => brotherhoods.toggle({ slug: item.slug, name: item.name, municipality: item.municipality }, 'mi_hilo_sugerencia')}
                >
                  {item.name}
                </SuggestionButton>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {suggestions.municipalities.length ? (
        <div className={styles.suggestions}>
          <h3>Localidades con más actos</h3>
          <ul>
            {suggestions.municipalities.map((item) => (
              <li key={item.slug}>
                <SuggestionButton
                  active={followedMunicipalities.has(item.slug)}
                  onClick={() => municipalities.toggle({ slug: item.slug, name: item.name }, 'mi_hilo_sugerencia')}
                >
                  {item.name}
                </SuggestionButton>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <nav className={styles.explore} aria-label="Descubrir qué seguir">
        <Link href="/hermandades" onClick={() => trackEntity('brotherhood', 'explorar')}>Hermandades <span aria-hidden="true">→</span></Link>
        <Link href="/bandas" onClick={() => trackEntity('band', 'explorar')}>Bandas <span aria-hidden="true">→</span></Link>
        <Link href="/agenda-cofrade" onClick={() => trackEntity('agenda', 'explorar')}>Agenda completa <span aria-hidden="true">→</span></Link>
      </nav>
    </section>
  )
}

export default function MiHilo({ entries = [], updates = [], suggestions = { brotherhoods: [], municipalities: [] } }) {
  const brotherhoods = useFollowedBrotherhoods()
  const bands = useFollowedBands()
  const municipalities = useFollowedMunicipalities()
  const [mounted, setMounted] = useState(false)
  const [nowIso, setNowIso] = useState('')
  const [expanded, setExpanded] = useState(false)
  const opened = useRef(false)
  const agendaViewed = useRef(false)

  useEffect(() => {
    setMounted(true)
    setNowIso(new Date().toISOString())
    // Al volver a la pestaña (o pasar la medianoche) se recalculan Hoy y Mañana.
    const refresh = () => { if (document.visibilityState === 'visible') setNowIso(new Date().toISOString()) }
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])

  const follows = useMemo(() => ({
    brotherhoods: brotherhoods.followed,
    bands: bands.followed,
    municipalities: municipalities.followed,
  }), [brotherhoods.followed, bands.followed, municipalities.followed])
  const followCount = miHiloFollowCount(follows)

  const now = useMemo(() => (nowIso ? new Date(nowIso) : null), [nowIso])
  const today = now ? madridNow(now).today : ''
  const matched = useMemo(() => (now ? matchMiHiloAgenda(entries, follows, now) : []), [entries, follows, now])
  const groups = useMemo(() => groupMiHiloAgenda(matched, today), [matched, today])
  const followedUpdates = useMemo(() => matchMiHiloUpdates(updates, follows), [updates, follows])

  // Medición (con consentimiento; solo cifras, ningún nombre ni identificador).
  useEffect(() => {
    if (!mounted || !now || opened.current) return
    opened.current = true
    let lastOpen = ''
    try {
      lastOpen = window.localStorage.getItem(MI_HILO_LAST_OPEN_KEY) || ''
      window.localStorage.setItem(MI_HILO_LAST_OPEN_KEY, today)
    } catch {
      // Sin almacenamiento: la apertura se mide sin tramo de retorno.
    }
    trackEvent('mi_hilo_open', {
      followed_brotherhoods: follows.brotherhoods.length,
      followed_bands: follows.bands.length,
      followed_municipalities: follows.municipalities.length,
      has_follows: followCount > 0,
      return_bucket: miHiloReturnBucket(lastOpen, today),
    })
  }, [mounted, now, today, follows, followCount])

  useEffect(() => {
    if (!mounted || !now || agendaViewed.current || !followCount) return
    agendaViewed.current = true
    trackEvent('mi_hilo_agenda_view', {
      items_count: matched.length,
      today_count: groups.find((group) => group.key === 'today')?.items.length || 0,
      updates_count: followedUpdates.length,
    })
  }, [mounted, now, followCount, matched.length, groups, followedUpdates.length])

  const summary = [
    follows.brotherhoods.length ? plural(follows.brotherhoods.length, 'hermandad', 'hermandades') : '',
    follows.bands.length ? plural(follows.bands.length, 'banda', 'bandas') : '',
    follows.municipalities.length ? plural(follows.municipalities.length, 'localidad', 'localidades') : '',
  ].filter(Boolean).join(' · ')

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className="shell">
          <p className={styles.eyebrow}>Mi Hilo</p>
          <h1>Lo que sigues</h1>
          <p className={styles.lead}>
            {mounted && followCount
              ? <>Sigues {summary}. Se guarda en este móvil, sin registro.</>
              : 'Tus hermandades, bandas y localidades, con sus próximas citas y novedades. Sin registro: se guarda en este móvil.'}
          </p>
        </div>
      </header>

      <div className={`shell ${styles.body}`}>
        {!mounted ? (
          <p className={styles.loading} role="status">Cargando lo que sigues…</p>
        ) : !followCount ? (
          <EmptyState suggestions={suggestions} brotherhoods={brotherhoods} municipalities={municipalities} />
        ) : (
          <>
            <section className={styles.agenda} aria-labelledby="mi-hilo-agenda">
              <h2 id="mi-hilo-agenda">Tu agenda</h2>
              {matched.length ? (
                groups.map((bucket) => (
                  <AgendaBucket key={bucket.key} bucket={bucket} expanded={expanded} onExpand={() => setExpanded(true)} />
                ))
              ) : (
                <p className={styles.note}>
                  Lo que sigues no tiene citas publicadas en los próximos meses. En cuanto se publiquen, aparecerán aquí.
                  Mientras, mira la <Link href="/agenda-cofrade">agenda completa</Link>.
                </p>
              )}
              {/* Una suscripción con todo lo seguido; solo hermandades mantiene la
                  ruta «Mis hermandades» de siempre. */}
              {followCount ? (
                <CalendarSubscribeLinks
                  path={miHiloCalendarPath(follows)}
                  label={follows.bands.length || follows.municipalities.length ? 'Mi Hilo' : 'Mis hermandades'}
                  scope="followed"
                  className={styles.subscribe}
                />
              ) : null}
            </section>

            <section className={styles.updates} aria-labelledby="mi-hilo-novedades">
              <h2 id="mi-hilo-novedades">Novedades de lo que sigues</h2>
              {followedUpdates.length ? (
                <ul>
                  {followedUpdates.map((update) => (
                    <li key={update.id}>
                      <p className={styles.kind}>{update.label}{update.dateLabel ? ` · ${update.dateLabel}` : ''}</p>
                      <h3 className={styles.entryTitle}>
                        <Link href={update.href} onClick={() => trackEntity(update.reasons[0]?.type || 'novedad', 'novedad')}>{update.title}</Link>
                      </h3>
                      {update.summary ? <p className={styles.summary}>{update.summary}</p> : null}
                      <Reasons reasons={update.reasons} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.note}>
                  No hay novedades recientes de lo que sigues: cambios musicales, crucetas o igualás nuevas aparecerán aquí.
                </p>
              )}
            </section>

            <section className={styles.followed} aria-labelledby="mi-hilo-sigues">
              <h2 id="mi-hilo-sigues">Lo que sigues</h2>
              <FollowedGroup type="brotherhood" items={follows.brotherhoods} onRemove={(item) => brotherhoods.toggle(item, 'mi_hilo')} />
              <FollowedGroup type="band" items={follows.bands} onRemove={(item) => bands.toggle(item, 'mi_hilo')} />
              <FollowedGroup type="municipality" items={follows.municipalities} onRemove={(item) => municipalities.toggle(item, 'mi_hilo')} />
              <p className={styles.note}>
                Añade más con la estrella de cada ficha: <Link href="/hermandades">hermandades</Link>, <Link href="/bandas">bandas</Link> o la guía de tu localidad desde la <Link href="/agenda-cofrade">Agenda</Link>.
              </p>
            </section>
          </>
        )}
      </div>
    </div>
  )
}

