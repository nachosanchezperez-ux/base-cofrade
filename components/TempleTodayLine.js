'use client'

import { useEffect, useState } from 'react'
import { templeTodaySummary } from '@/lib/temple-hours'
import styles from './TempleTodayLine.module.css'

// «Hoy en el templo» bajo la portada de la ficha (HC-TEMPLOS-01 · lectura).
// Una sola línea con lo que se viene a buscar: si está abierto, hasta cuándo y la
// próxima misa. Solo aparece con datos fiables (mismas reglas que «Visita el
// templo»); si no, no ocupa sitio. Lleva al bloque completo y lo despliega.

function ChurchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M12 2.5v4M10 4.5h4M7 21.5v-9l5-4.5 5 4.5v9M3.5 21.5h17M10 21.5v-4a2 2 0 0 1 4 0v4" />
    </svg>
  )
}

export default function TempleTodayLine({ seat, renderedAt }) {
  const [nowIso, setNowIso] = useState(renderedAt)

  useEffect(() => {
    const tick = () => setNowIso(new Date().toISOString())
    tick()
    const timer = window.setInterval(tick, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  if (!seat?.horario?.slots?.length) return null
  const summary = templeTodaySummary({ hours: seat.horario, holidays: seat.festivos, verifiedAt: seat.horarioVerificadoEn, now: nowIso })
  if (!summary) return null
  const { headline, extras } = summary

  const openBlock = (event) => {
    const target = document.getElementById('visita-el-templo')
    if (!target) return
    event.preventDefault()
    for (let node = target.parentElement; node; node = node.parentElement) {
      if (node.tagName === 'DETAILS') node.open = true
    }
    target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    window.history.replaceState(null, '', '#visita-el-templo')
  }

  return (
    <a className={styles.line} href="#visita-el-templo" onClick={openBlock} aria-label={`${headline.label}${headline.detail ? ` ${headline.detail}` : ''}. ${seat.nombre}. Ver horario del templo`}>
      <span className={styles.icon}><ChurchIcon /></span>
      <span className={styles.text}>
        <span className={`${styles.headline} ${styles[`tone_${headline.tone}`]}`}>
          {headline.tone !== 'neutral' && headline.tone !== 'special' ? <i aria-hidden="true" /> : null}
          <b>{headline.label}</b>
          {headline.detail ? <span>{headline.detail}</span> : null}
        </span>
        <span className={styles.meta}>{[...extras, seat.nombre].filter(Boolean).join(' · ')}</span>
      </span>
      <b className={styles.chevron} aria-hidden="true">›</b>
    </a>
  )
}
