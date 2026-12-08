import Link from 'next/link'
import CofradeTypeBadges from '@/components/CofradeTypeBadges'
import BrotherhoodQuickFacts from '@/components/BrotherhoodQuickFacts'
import BrotherhoodEditorialGuide from '@/components/BrotherhoodEditorialGuide'
import EntityLastUpdated from '@/components/EntityLastUpdated'
import TempleVisit from '@/components/TempleVisit'
import { publicText } from '@/lib/supabase/public-entity-page'
import styles from './BrotherhoodOverviewV2.module.css'
import balanceStyles from './BrotherhoodOverviewBalance.module.css'

function directionsUrl(seat) {
  if (!seat) return ''
  const hasCoordinates = Number.isFinite(seat.latitud) && Number.isFinite(seat.longitud)
  const query = hasCoordinates
    ? `${seat.latitud},${seat.longitud}`
    : [seat.nombre, seat.direccion, seat.localidad, seat.provincia].filter(Boolean).join(', ')
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : ''
}

function periodLabel(item) {
  if (item.desde && item.hasta) return `${item.desde}–${item.hasta}`
  if (item.desde) return `Desde ${item.desde}`
  if (item.hasta) return `Hasta ${item.hasta}`
  return 'Periodo documentado'
}

function MapPinIcon({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

function ArrowUpRightIcon({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  )
}

export default function BrotherhoodOverviewV2({ brotherhood, heroFactLabels = [], practicalOnly = false }) {
  const seat = brotherhood.sedeDetalle
  const types = brotherhood.tipos || []
  const mapUrl = directionsUrl(seat)
  const historicalSeats = seat?.sedesHistoricas || []
  const hasHistoricalSeats = historicalSeats.length > 0
  const showIdentity = types.length > 1 || hasHistoricalSeats
  const showSeat = Boolean(publicText(seat?.nombre))

  return (
    <>
      <section className={styles.section} id={practicalOnly ? 'sede-y-horarios' : 'resumen'}>
        <div className={`shell ${styles.shell}`}>
          {!practicalOnly && <header className={styles.header}>
            <span className={styles.eyebrow}>De un vistazo</span>
            <h2>La Hermandad durante el año</h2>
            <EntityLastUpdated value={brotherhood.updatedAt} />
          </header>}

          {!practicalOnly && <BrotherhoodQuickFacts brotherhood={brotherhood} heroFactLabels={heroFactLabels} />}

          {(showIdentity || showSeat) ? (
            <div className={`${styles.grid} ${showIdentity && showSeat ? balanceStyles.balancedGrid : styles.gridSingle}`}>
              {showIdentity ? (
                <article className={`${styles.identityCard} ${balanceStyles.equalCard}`}>
                  <div className={styles.cardTopline}>
                    <span>{hasHistoricalSeats ? 'Historia de sus sedes' : 'Identidad'}</span>
                    {types.length > 1 ? <CofradeTypeBadges tipos={types} compact /> : null}
                  </div>

                  {hasHistoricalSeats ? (
                    <details className={`${styles.seatHistory} ${balanceStyles.seatHistoryBalanced}`} open>
                      <summary>
                        Recorrido por sus sedes
                        <span>{historicalSeats.length} {historicalSeats.length === 1 ? 'sede' : 'sedes'}</span>
                      </summary>
                      <div>
                        {historicalSeats.map((item) => (
                          <article key={item.id}>
                            <small>{periodLabel(item)}</small>
                            <strong>{item.nombre}</strong>
                            {item.direccion ? <p>{item.direccion}</p> : null}
                          </article>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </article>
              ) : null}

              {showSeat ? (
                <article className={`${styles.seatCard} ${balanceStyles.equalCard} ${balanceStyles.seatBalanced}`} aria-label="Sede canónica, horarios y visita">
                  <div className={styles.cardTopline}>
                    <span>Sede canónica</span>
                    {seat.tipo ? <small>{String(seat.tipo).replaceAll('_', ' ')}</small> : null}
                  </div>

                  <div className={styles.seatIdentity}>
                    <span className={styles.pin} aria-hidden="true"><MapPinIcon /></span>
                    <div>
                      <h3>{publicText(seat.nombre)}</h3>
                      {publicText(seat.direccion) ? <p>{publicText(seat.direccion)}</p> : null}
                    </div>
                  </div>

                  <TempleVisit seat={seat} />

                  <div className={`${styles.seatActions} ${balanceStyles.seatActionsBalanced}`}>
                    {mapUrl ? <a href={mapUrl} target="_blank" rel="noreferrer">Cómo llegar <ArrowUpRightIcon className={styles.actionIcon} /></a> : null}
                    {!publicText(seat.direccion) && seat.localidad ? <span>{seat.localidad}{seat.provincia && seat.provincia !== seat.localidad ? ` · ${seat.provincia}` : ''}</span> : null}
                  </div>

                  {seat.hermandadesCompartidas?.length > 0 ? (
                    <div className={styles.shared}>
                      <small>También en esta sede</small>
                      <div>
                        {seat.hermandadesCompartidas.map((item) => (
                          <Link href={`/hermandades/${item.slug}`} key={item.id}>{item.nombre} <span aria-hidden="true">→</span></Link>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </article>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
      {!practicalOnly && <BrotherhoodEditorialGuide guide={brotherhood.editorialGuide} />}
    </>
  )
}
