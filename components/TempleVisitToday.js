'use client'

import { useEffect, useState } from 'react'
import {
  HOUR_KINDS,
  HOUR_KIND_LABELS,
  formatIsoDate,
  formatSlot,
  holidayInfo,
  madridParts,
  openStatus,
  timeToMinutes,
  todayReliability,
} from '@/lib/temple-hours'
import styles from './TempleVisit.module.css'

function statusText(status) {
  if (!status) return null
  if (status.state === 'open') return { tone: status.closingSoon ? 'soon' : 'open', label: 'Abierto ahora', detail: `hasta las ${status.until}` }
  if (status.state === 'closed') return { tone: 'closed', label: 'Cerrado ahora', detail: `abre a las ${status.next}` }
  if (status.state === 'closed_rest_of_day') return { tone: 'closed', label: 'Cerrado', detail: 'hoy ya no abre' }
  if (status.state === 'closed_today') return { tone: 'closed', label: 'Hoy cerrado', detail: '' }
  return null
}

/**
 * «Hoy» y «Abierto ahora», calculados en el navegador con la hora de Madrid: la
 * ficha se sirve en caché y la hora del servidor no sirve para decir si está abierto.
 * El primer render usa la hora del servidor para que coincida con el HTML.
 */
export default function TempleVisitToday({ hours, holidays, verifiedAt, renderedAt }) {
  const [nowIso, setNowIso] = useState(renderedAt)

  useEffect(() => {
    const tick = () => setNowIso(new Date().toISOString())
    tick()
    const timer = window.setInterval(tick, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const now = madridParts(new Date(nowIso))
  const holiday = holidayInfo(holidays, now.isoDate)
  const reliability = todayReliability(hours, { verifiedAt, isoDate: now.isoDate, holiday })

  if (!reliability.reliable) {
    if (reliability.reason === 'stale') {
      return <p className={styles.caveat}>El horario se comprobó hace más de seis meses: no calculamos si hoy está abierto.</p>
    }
    return null
  }

  const { plan } = reliability
  const status = statusText(openStatus(plan, now.minutes, 'visit'))
  // Visita y misas siempre que el templo las publique; el resto, solo si hay algo hoy.
  const kinds = HOUR_KINDS.filter((kind) => {
    const published = (hours.slots || []).some((slot) => slot.kind === kind)
    if (kind === 'visit' || kind === 'mass') return published || plan.kinds[kind].length || plan.closedKinds.includes(kind)
    return plan.kinds[kind].length > 0 && !plan.holidayFallback.includes(kind)
  })

  return (
    <div className={styles.today} aria-live="polite">
      <div className={styles.todayHeader}>
        <strong>Hoy · {formatIsoDate(now.isoDate, 'weekday')}</strong>
        {holiday.isHoliday ? <span className={styles.holiday}>Festivo · {holiday.name}</span> : null}
      </div>

      {status ? (
        <p className={`${styles.status} ${styles[`status_${status.tone}`]}`}>
          <i aria-hidden="true" />
          <b>{status.label}</b>
          {status.detail ? <span>{status.detail}</span> : null}
        </p>
      ) : null}

      {plan.exceptions.map((exception) => (
        <p className={styles.todayException} key={`${exception.from}-${exception.label}`}>
          <b>{exception.label}</b>
          {exception.note ? ` · ${exception.note}` : ''}
        </p>
      ))}

      <dl className={styles.todayList}>
        {kinds.map((kind) => {
          const slots = plan.kinds[kind]
          return (
            <div className={styles.todayRow} key={kind}>
              <dt>{HOUR_KIND_LABELS[kind]}</dt>
              <dd>
                {plan.holidayFallback.includes(kind) ? (
                  <span className={styles.muted}>Sin horario publicado para festivos</span>
                ) : slots.length ? (
                  <span className={styles.slotList}>
                    {slots.map((slot) => {
                      const end = timeToMinutes(slot.end || slot.start) + (slot.end ? 0 : 1)
                      const past = end <= now.minutes
                      return (
                        <span key={`${slot.start}-${slot.end || ''}`} className={`${styles.slot} ${past ? styles.slotPast : ''}`}>
                          <b>{formatSlot(slot)}</b>
                          {slot.note || slot.exception ? <small>{slot.exception || slot.note}</small> : null}
                        </span>
                      )
                    })}
                  </span>
                ) : (
                  <span className={styles.muted}>{kind === 'visit' ? 'Cerrado' : 'Sin misas hoy'}</span>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}
