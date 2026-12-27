'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PROGRAMME_RETURN_KEY, readProgrammeReturn } from '@/lib/programme-return'
import styles from './ProgrammeReturn.module.css'

// En la ficha de una Hermandad a la que se llegó desde el Programa de Mano:
// botón flotante «‹ Programa · Jueves Santo» que vuelve a esa misma cofradía,
// abierta y con el pueblo que estaba elegido. Si no se vino del programa, nada.
export default function ProgrammeReturn() {
  const pathname = usePathname()
  const [target, setTarget] = useState(null)

  useEffect(() => {
    let raw = null
    try { raw = window.sessionStorage.getItem(PROGRAMME_RETURN_KEY) } catch { raw = null }
    setTarget(readProgrammeReturn(raw, pathname))
  }, [pathname])

  if (!target) return null
  return <Link href={target.href} className={styles.back} aria-label={`Volver al programa de mano${target.dayName ? `: ${target.dayName}` : ''}`}>
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" /></svg>
    <span>
      <strong>Programa</strong>
      {target.dayName ? <small>{target.dayName}</small> : null}
    </span>
  </Link>
}
