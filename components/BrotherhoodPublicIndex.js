'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import BrotherhoodDirectoryCrestImage from '@/components/BrotherhoodDirectoryCrestImage'
import FrontPhotoEdit from '@/components/FrontPhotoEdit'
import { FollowBrotherhoodStar, FollowMunicipalityPill } from '@/components/FollowStar'
import { directorySecondaryLabel, directorySlug, displayName, localityLabel } from '@/lib/brotherhood-directory'
import { groupBrotherhoodsByLocality } from '@/lib/brotherhood-public-index'
import { CALENDAR_VIEWS, calendarSelection, calendarSections, localityAnchor } from '@/lib/brotherhood-locality-calendar'
import styles from './BrotherhoodPublicIndex.module.css'
import { plural } from '@/lib/plural'
import { directoryInitials } from '@/lib/brotherhood-directory-initials'

const LOCALITY_FILTERS = [
  ...CALENDAR_VIEWS,
  { key: 'sacramentales', label: 'Sacramentales' },
  { key: 'agrupaciones-parroquiales', label: 'Agrupaciones Parroquiales' },
]

// Tarjeta del directorio (24/11/2026): escudo grande sobre el color de la
// Hermandad (o azul marino si no consta) y nombre debajo. Sin escudo, sus
// iniciales en ese color: nunca un hueco vacío.
// Con la sesión del Panel, un lápiz en la banda del escudo permite subirlo o
// cambiarlo sin entrar en la ficha (#escudos-directorio). Va fuera del enlace.
function BrotherhoodRow({ item, showCrest }) {
  const secondary = directorySecondaryLabel(item)
  const name = displayName(item)
  // En la tarjeta y en el <li>: el escudo recién subido usa el mismo color.
  const palette = item.cardPalette
  const cardColor = {
    ...(item.color ? { '--hc-card-color': item.color } : {}),
    ...(palette ? {
      '--hc-card-main': palette.primary,
      '--hc-card-accent': palette.accent,
      '--hc-card-third': palette.third,
    } : {}),
  }
  return (
    <li className={styles.item} style={cardColor}>
      <Link href={`/hermandades/${item.slug}`} prefetch={false} className={styles.row}
        style={cardColor} data-color={item.color ? 'own' : 'hilo'}>
        <span className={styles.crest} aria-hidden="true">
          {item.escudoPath ? (
            showCrest ? <BrotherhoodDirectoryCrestImage src={item.escudoPath} alt="" width={56} height={66}
              sizes="56px" maxScale={1} className={styles.crestImage} fallbackClassName={styles.crestFallback} /> : null
          ) : (
            <span className={styles.initials}>{directoryInitials(name)}</span>
          )}
        </span>
        <span className={styles.copy}><strong>{name}</strong>{secondary ? <span>{secondary}</span> : null}</span>
      </Link>
      {showCrest ? <FrontPhotoEdit kind="crest" targetId={item.id} targetName={name} hasPhoto={Boolean(item.escudoPath)} placement="directory" /> : null}
      {/* Mi Hilo: seguir sin entrar en la ficha (fuera del enlace, a la izquierda; el lápiz va a la derecha). */}
      <FollowBrotherhoodStar slug={item.slug} name={name} municipality={localityLabel(item)} />
    </li>
  )
}

function LocalityCalendar({ group, navigation, expand }) {
  const [open, setOpen] = useState(expand)
  const [filter, setFilter] = useState('todos')
  // One visible selection; character views still preserve the existing calendar.
  // Derived values cannot retain a hidden cross-filter from a previous choice.
  const character = ['sacramentales', 'agrupaciones-parroquiales'].includes(filter) ? filter : 'todos'
  const view = character === 'todos' ? filter : 'todos'
  const id = localityAnchor(group)
  const name = group.key === 'sevilla' ? 'Sevilla capital' : group.locality
  const selected = calendarSelection(group.items, view, character)
  const sections = calendarSections(group.items, view, character)
  const localityPage = navigation.localities.find((item) => item.slug === group.slug)
  // La guía local es permanente (indexable) solo si la localidad tiene alguna ficha indexable.
  const indexableIds = navigation.indexableIds || []
  const hasGuide = Boolean(group.slug) && group.items.some((item) => indexableIds.includes(item.id))

  useEffect(() => { if (expand) setOpen(true) }, [expand])

  return (
    <details id={id} className={`${styles.locality} ${group.key === 'sevilla' ? styles.capital : ''}`}
      open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={styles.summary}>
        <h3 id={`${id}-titulo`}>{name}</h3>
        <span className={styles.count}>{selected.length} {selected.length === 1 ? 'corporación' : 'corporaciones'}</span>
        <span className={styles.chevron} aria-hidden="true" />
      </summary>
      <div className={styles.content}>
        <div className={styles.controls}>
          <div role="group" aria-label={`Filtrar corporaciones de ${name}`} className={styles.views} data-locality-filters="true">
            {LOCALITY_FILTERS.map((entry) => (
              <button type="button" key={entry.key} data-directory-filter={entry.key} aria-pressed={filter === entry.key}
                className={filter === entry.key ? styles.selected : ''} onClick={() => setFilter(entry.key)}>
                <span className={styles.viewLabel}>{entry.label}</span>
                <span className={styles.viewCount}>{calendarSelection(group.items, entry.key).length}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{selected.length} {selected.length === 1 ? 'corporación' : 'corporaciones'} en {name}</p>
        {sections.length ? sections.map((section) => (
          <section className={styles.calendar} key={section.key} aria-labelledby={`${id}-${section.key}`}>
            <h4 id={`${id}-${section.key}`}>{section.label}</h4>
            {section.key === 'gloria' ? <p className={styles.note}>Mes de salida documentado; no equivale a una convocatoria confirmada de este año.</p> : null}
            {section.periods.map((period) => {
              const href = `/hermandades/${section.key}/${group.slug}/${directorySlug(period.period)}`
              const canLink = !expand && character === 'todos' && Boolean(period.period) && Boolean(navigation.routes[href])
              return (
                <div className={styles.period} key={period.key}>
                  {period.label ? <h5>{canLink ? <Link href={href} prefetch={false} title={`Ver el directorio completo de ${period.label} en ${name}`}>{period.label} <span aria-hidden="true">→</span></Link> : period.label}</h5> : null}
                  <ul className={styles.rows}>{period.items.map((item) => <BrotherhoodRow key={item.id || item.slug} item={item} showCrest={open} />)}</ul>
                </div>
              )
            })}
          </section>
        )) : (
          <div className={styles.empty}>
            <p>No hay corporaciones de esta categoría en {name}.</p>
            <button type="button" onClick={() => setFilter('todos')}>Ver todas las de {name}</button>
          </div>
        )}
        {localityPage ? <Link href={localityPage.href} prefetch={false} className={styles.localityLink}>Ver directorio completo de {name} <span>({plural(localityPage.count, 'ficha', 'fichas')})</span> <span aria-hidden="true">→</span></Link> : null}
        {/* Cada localidad con fichas indexables enlaza su guía cofrade (página principal
            de la localidad), también las que no llegan al mínimo para tener listado propio. */}
        {hasGuide ? <Link href={`/agenda-cofrade/localidad/${group.slug}`} prefetch={false} className={styles.localityLink}>Guía cofrade de {name}: agenda, bandas, imágenes y pasos <span aria-hidden="true">→</span></Link> : null}
        {hasGuide ? <div className={styles.localityFollow}><FollowMunicipalityPill slug={group.slug} name={name} /></div> : null}
      </div>
    </details>
  )
}

export default function BrotherhoodPublicIndex({ brotherhoods = [], navigation, expand = false }) {
  const groups = useMemo(() => groupBrotherhoodsByLocality(brotherhoods), [brotherhoods])
  return <div className={styles.index}>{groups.map((group) => <LocalityCalendar key={group.key} group={group} navigation={navigation} expand={expand} />)}</div>
}
