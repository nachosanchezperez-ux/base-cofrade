'use client'

import { useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import FrontPhotoEdit from '@/components/FrontPhotoEdit'
import { FollowBrotherhoodStar } from '@/components/FollowStar'
import { brotherhoodSlugFromHref } from '@/lib/followed-brotherhoods'
import { MAPS_ROUTE_MAX_STOPS, mapsRouteUrl, routeTravelMode } from '@/lib/inmaculada-route'
import styles from './InmaculadaRoute.module.css'

// «Mi ruta» de la Inmaculada (29/11/2026): días en pestañas, paradas por
// localidad y selección propia que se abre en Google Maps (a pie, o en coche
// si junta varias localidades). La
// selección se recuerda en este navegador; si el almacenamiento falla, se
// queda en memoria.
function storageKey(year, routeKey = 'inmaculada') {
  return `hc-ruta-${routeKey}-${year}`
}

function readSaved(year, routeKey) {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey(year, routeKey)) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function StopCard({ stop, selected, onToggle }) {
  return (
    <li className={styles.stop} data-selected={selected ? 'true' : undefined}>
      <span className={styles.visual}>
        {stop.imagePath
          ? <Image src={stop.imagePath} alt="" fill sizes="64px" />
          : stop.crestPath
            ? <Image src={stop.crestPath} alt="" fill sizes="64px" className={styles.crest} />
            : <span className={styles.initial} aria-hidden="true">{(stop.brotherhood || stop.displayTitle || stop.title).charAt(0)}</span>}
        {/* Lápiz de la foto de la imagen (HC-AGENDA-LAPIZ-01): solo con sesión del Panel. */}
        {stop.photoEdit ? <FrontPhotoEdit kind="image" placement="agenda" targetId={stop.photoEdit.id} targetName={stop.photoEdit.name} hasPhoto={Boolean(stop.imagePath)} /> : null}
      </span>
      <span className={styles.body}>
        {stop.isMagno || stop.isExtraordinary ? <span className={styles.badge}>{stop.isMagno ? 'Besamanos Magno' : 'Extraordinario'}</span> : null}
        <strong className={styles.stopTitle}>{stop.displayTitle || stop.title}</strong>
        {stop.brotherhoodHref
          ? <span className={styles.brotherhoodRow}>
            <Link className={styles.brotherhood} href={stop.brotherhoodHref}>{stop.brotherhood}</Link>
            {/* Seguir sin salir de la ruta: mismo almacén que la ficha y Mi Hilo. */}
            <FollowBrotherhoodStar slug={brotherhoodSlugFromHref(stop.brotherhoodHref)} name={stop.brotherhood} municipality={stop.municipality} placement="ruta_besamanos" variant="inline" />
          </span>
          : stop.brotherhood ? <span className={styles.brotherhood}>{stop.brotherhood}</span> : null}
        <span className={styles.meta}>
          {stop.place ? <span>{stop.place}</span> : null}
          <b className={stop.timeText && !/confirmar/i.test(stop.timeText) ? styles.time : styles.timePending}>
            {stop.timeText || 'Horario por confirmar'}
          </b>
        </span>
        <span className={styles.actions}>
          {stop.mapsUrl ? <a className={styles.action} href={stop.mapsUrl} target="_blank" rel="noopener noreferrer">Cómo llegar</a> : null}
          <button type="button" className={styles.toggle} aria-pressed={selected} onClick={() => onToggle(stop.id)}>
            {selected ? '✓ En mi ruta' : '+ Añadir a mi ruta'}
          </button>
        </span>
      </span>
    </li>
  )
}

function TownList({ towns, selected, onToggle }) {
  return towns.map((town) => (
    <div key={town.municipality} className={styles.town}>
      <h3 className={styles.townTitle}>{town.municipality} <span>{town.stops.length}</span></h3>
      <ul className={styles.stops}>
        {town.stops.map((stop) => (
          <StopCard key={stop.id} stop={stop} selected={selected.includes(stop.id)} onToggle={onToggle} />
        ))}
      </ul>
    </div>
  ))
}

// othersLabel: título del bloque de otros besamanos del día (solo la ruta de
// la Esperanza lo trae); también se pueden añadir a «Mi ruta».
export default function InmaculadaRoute({ route, today = '', routeKey = 'inmaculada', feastLabel = 'La Inmaculada', othersLabel = 'Otros besamanos del día' }) {
  const { days, window: range } = route
  const initialDay = days.find((day) => day.date === today)?.date
    || days.find((day) => day.date >= today)?.date
    || days.find((day) => day.isFeast)?.date
    || days[0].date
  const [activeDay, setActiveDay] = useState(initialDay)
  const [selected, setSelected] = useState([])

  useEffect(() => { setSelected(readSaved(range.year, routeKey)) }, [range.year, routeKey])
  useEffect(() => {
    try { window.localStorage.setItem(storageKey(range.year, routeKey), JSON.stringify(selected)) } catch { /* sin almacenamiento */ }
  }, [selected, range.year, routeKey])

  const stopsById = useMemo(() => new Map(days.flatMap((day) => [...day.towns, ...(day.others || [])].flatMap((town) => town.stops)).map((stop) => [stop.id, stop])), [days])
  const chosen = selected.map((id) => stopsById.get(id)).filter(Boolean)
  const day = days.find((item) => item.date === activeDay) || days[0]
  const toggle = (id) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const routeUrl = mapsRouteUrl(chosen)

  return (
    <div className={styles.route}>
      <nav className={styles.days} aria-label="Días de la ruta">
        <div className={`shell ${styles.daysInner}`}>
          {days.map((item) => (
            <button
              key={item.date}
              type="button"
              className={styles.dayChip}
              aria-pressed={item.date === day.date}
              data-feast={item.isFeast ? 'true' : undefined}
              onClick={() => setActiveDay(item.date)}
            >
              <span>{item.info.weekdayLabel.split(',')[0]}</span>
              <b>{Number(item.info.day)}</b>
              <small>{item.count} besamanos{item.processions?.length ? ' · procesión' : ''}</small>
            </button>
          ))}
        </div>
      </nav>

      <section className="shell" aria-labelledby={`ruta-dia-${day.date}`}>
        <h2 id={`ruta-dia-${day.date}`} className={styles.dayTitle}>
          {day.info.weekdayLabel}{day.isFeast ? <span className={styles.feast}> · {feastLabel}</span> : null}
        </h2>
        {day.processions?.map((procession) => (
          <Link key={procession.id} className={styles.procession} href={procession.href || '#'}>
            <span className={styles.processionKind}>{procession.kind}</span>
            <strong>{procession.title}</strong>
            <span className={styles.processionMeta}>
              {procession.timeText ? <b>{procession.timeText}</b> : null}
              {procession.place ? <span>Desde {procession.place}</span> : null}
            </span>
          </Link>
        ))}
        <TownList towns={day.towns} selected={selected} onToggle={toggle} />
        {day.others?.length ? (
          <div className={styles.others}>
            <h3 className={styles.othersTitle}>{othersLabel} <span>{day.othersCount}</span></h3>
            <TownList towns={day.others} selected={selected} onToggle={toggle} />
          </div>
        ) : null}
      </section>

      {chosen.length ? (
        <div className={styles.bar} role="region" aria-label="Mi ruta">
          <div className={`shell ${styles.barInner}`}>
            <span className={styles.barText}>
              <b>Mi ruta · {chosen.length} {chosen.length === 1 ? 'parada' : 'paradas'}</b>
              {chosen.length > MAPS_ROUTE_MAX_STOPS
                ? <small>Google Maps abre las {MAPS_ROUTE_MAX_STOPS} primeras</small>
                : <small>{routeTravelMode(chosen) === 'driving' ? 'En coche, por varias localidades' : 'A pie'}, en el orden en que las elegiste</small>}
            </span>
            <a className={styles.barOpen} href={routeUrl} target="_blank" rel="noopener noreferrer">Abrir en Google Maps</a>
            <button type="button" className={styles.barClear} onClick={() => setSelected([])}>Vaciar</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
