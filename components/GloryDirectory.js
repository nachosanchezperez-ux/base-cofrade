'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { gloryDisplayTitle, gloryRepeatsBrotherhood } from '@/lib/glory-display'
import { trackEvent } from '@/lib/analytics/client'
import { BoardTile } from './AgendaDayBoard'
import board from './AgendaDayBoard.module.css'
import styles from './GloryDirectory.module.css'
import { plural } from '@/lib/plural'

const AGENDA_TYPE = 'glorias'

function groupByMonth(items) {
  const groups = []
  const index = new Map()

  for (const item of items) {
    if (!index.has(item.monthKey)) {
      const group = { key: item.monthKey, label: item.monthLabel, items: [] }
      index.set(item.monthKey, group)
      groups.push(group)
    }
    index.get(item.monthKey).items.push(item)
  }

  return groups
}

// Imagen del tablero: la foto de la salida y, si no, el escudo de la Hermandad.
function gloryVisual(outing) {
  return {
    imagePath: outing.heroImagePath || outing.crestPath || '',
    imageKind: outing.heroImagePath ? (outing.heroImageFit === 'contain' ? 'poster' : 'photo') : outing.crestPath ? 'crest' : 'fallback',
    imageAlt: outing.heroImagePath ? outing.heroImageAlt : `Escudo de ${outing.brotherhoodName}`,
    category: 'processions',
    categoryLabel: 'Gloria',
    title: outing.title,
    place: outing.municipality,
  }
}

function statusLabel(item) {
  if (item.isCancelled) return 'Cancelada'
  if (item.isCelebrated) return 'Celebrada'
  if (item.isPast) return 'Fecha pasada'
  return item.urgencyLabel || 'Próxima'
}

function trackGloryOpen(outing) {
  trackEvent('agenda_event_open', {
    event_name: outing.title,
    event_type: 'gloria',
    municipality: outing.municipality,
    event_date: outing.date,
    agenda_type: AGENDA_TYPE,
  })
}

function trackGloryBrotherhood(outing) {
  trackEvent('entity_click', {
    source_entity_type: 'evento',
    source_entity_name: outing.title,
    destination_entity_type: 'hermandad',
    destination_entity_name: outing.brotherhoodName,
    link_context: 'agenda_glorias',
  })
}

export default function GloryDirectory({ outings }) {
  const [status, setStatus] = useState('upcoming')
  const [territory, setTerritory] = useState('all')
  const [year, setYear] = useState('all')

  const upcoming = useMemo(
    () => outings.filter((item) => item.isUpcoming && !item.isCancelled),
    [outings]
  )
  const celebrated = useMemo(
    () => outings.filter((item) => (item.isCelebrated || item.isPast) && !item.isCancelled),
    [outings]
  )
  const years = useMemo(
    () => [...new Set(outings.map((item) => item.year).filter(Boolean))].sort((a, b) => b - a),
    [outings]
  )
  const featured = upcoming[0] || null

  const filtered = useMemo(() => {
    const source = status === 'upcoming' ? upcoming : [...celebrated].reverse()

    return source.filter((item) => {
      const matchesTerritory = territory === 'all'
        || (territory === 'capital' && item.scope === 'capital')
        || (territory === 'province' && item.scope === 'province')
      const matchesYear = year === 'all' || String(item.year) === year
      return matchesTerritory && matchesYear
    })
  }, [status, territory, year, upcoming, celebrated])

  const visibleItems = status === 'upcoming' && featured
    ? filtered.filter((item) => item.id !== featured.id)
    : filtered
  const monthGroups = useMemo(() => groupByMonth(visibleItems), [visibleItems])

  const trackFilter = (filterType, filterValue) => {
    trackEvent('agenda_filter', {
      filter_type: filterType,
      filter_value: filterValue,
      agenda_type: AGENDA_TYPE,
    })
  }

  return (
    <div className={styles.directory}>
      {/* Próxima salida con el tablero del día (HC-AGENDA-DIA-06): foto o escudo
          grande, aviso sobre la imagen y salida y entrada debajo. */}
      {featured ? (
        <section className={styles.featuredBoard} aria-label="Próxima salida">
          <h2 className={board.groupTitle}>Próxima salida</h2>
          <BoardTile
            hero
            priority
            visual={gloryVisual(featured)}
            href={featured.detailHref}
            onClick={() => trackGloryOpen(featured)}
            typeLabel="Gloria"
            tag={featured.urgencyLabel || 'Próxima'}
            tagTone="urgent"
            title={gloryDisplayTitle(featured.title, featured.year)}
            organizer={gloryRepeatsBrotherhood(gloryDisplayTitle(featured.title, featured.year), featured.brotherhoodName) ? '' : featured.brotherhoodName}
            subline={[featured.dateParts.weekdayLabel || featured.dateParts.label, `Salida ${featured.departureTime || 'Por confirmar'}`, `Entrada ${featured.returnTime || 'Por confirmar'}`, featured.municipality].filter(Boolean).join(' · ')}
          />
          {featured.brotherhoodHref ? (
            <Link className={styles.tileLink} href={featured.brotherhoodHref} onClick={() => trackGloryBrotherhood(featured)} data-analytics-skip-entity="true">
              {gloryRepeatsBrotherhood(gloryDisplayTitle(featured.title, featured.year), featured.brotherhoodName) ? 'Ficha de la hermandad →' : `${featured.brotherhoodName} →`}
            </Link>
          ) : null}
        </section>
      ) : null}

      <section className={styles.explorer} aria-labelledby="calendario-glorias">
        <div className={styles.explorerHead}>
          <div>
            <span className={styles.kicker}>Calendario</span>
            <h2 id="calendario-glorias">Procesiones por meses</h2>
          </div>
          <p>Consulta las procesiones por fecha, territorio y año.</p>
        </div>

        <div className={styles.filters}>
          <div className={styles.segmented} aria-label="Filtrar por estado">
            <button
              type="button"
              className={status === 'upcoming' ? styles.active : ''}
              aria-pressed={status === 'upcoming'}
              onClick={() => { setStatus('upcoming'); trackFilter('estado', 'proximas') }}
            >
              Próximas <small>{upcoming.length}</small>
            </button>
            <button
              type="button"
              className={status === 'celebrated' ? styles.active : ''}
              aria-pressed={status === 'celebrated'}
              onClick={() => { setStatus('celebrated'); trackFilter('estado', 'archivo') }}
            >
              Archivo <small>{celebrated.length}</small>
            </button>
          </div>

          <div className={styles.segmented} aria-label="Filtrar por territorio">
            {[
              ['all', 'Todas'],
              ['capital', 'Sevilla capital'],
              ['province', 'Provincia'],
            ].map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={territory === value ? styles.active : ''}
                aria-pressed={territory === value}
                onClick={() => { setTerritory(value); trackFilter('territorio', value) }}
              >
                {label}
              </button>
            ))}
          </div>

          <label className={styles.yearFilter}>
            <span className="sr-only">Filtrar por año</span>
            <select value={year} onChange={(event) => { setYear(event.target.value); trackFilter('anio', event.target.value) }}>
              <option value="all">Todos los años</option>
              {years.map((item) => <option key={item} value={String(item)}>{item}</option>)}
            </select>
          </label>
        </div>

        <div className={styles.resultHead}>
          <div>
            <strong>{plural(filtered.length, 'procesión', 'procesiones')}</strong>
            <span>{status === 'upcoming' ? 'por celebrar' : 'en archivo'} · Sevilla y provincia</span>
          </div>
          {territory !== 'all' || year !== 'all' ? (
            <button
              type="button"
              onClick={() => {
                setTerritory('all')
                setYear('all')
                trackFilter('filtros', 'restablecidos')
              }}
            >
              Limpiar filtros
            </button>
          ) : null}
        </div>

        {monthGroups.length ? (
          <div className={styles.months}>
            {monthGroups.map((group) => (
              <section className={styles.monthGroup} key={group.key} aria-labelledby={`gloria-${group.key}`}>
                <h3 className={`${board.groupTitle} ${board.tileGroupTitle}`} id={`gloria-${group.key}`}>{group.label} <small>{group.items.length}</small></h3>
                <div className={`${board.grid} ${board.tileGrid}`}>
                  {group.items.map((outing) => (
                    <BoardTile
                      key={outing.id}
                      visual={gloryVisual(outing)}
                      href={outing.detailHref}
                      onClick={() => trackGloryOpen(outing)}
                      typeLabel="Gloria"
                      tag={outing.isUpcoming ? [outing.dateParts.day && `${Number(outing.dateParts.day)} ${String(outing.dateParts.month || '').toLowerCase()}`, outing.departureTime].filter(Boolean).join(' · ') : statusLabel(outing)}
                      tagTone={outing.isUpcoming ? 'later' : 'muted'}
                      title={gloryDisplayTitle(outing.title, outing.year)}
                      subline={[outing.municipality || 'Localidad por confirmar', gloryRepeatsBrotherhood(gloryDisplayTitle(outing.title, outing.year), outing.brotherhoodName) ? '' : outing.brotherhoodName].filter(Boolean).join(' · ')}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className={styles.empty}>
            <strong>No hay procesiones con estos filtros</strong>
            <span>Prueba con otro año o territorio.</span>
          </div>
        )}
      </section>
    </div>
  )
}
