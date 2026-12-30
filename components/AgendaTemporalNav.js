import Link from 'next/link'
import styles from './AgendaTemporalNav.module.css'
import { esperanzaWindow, ESPERANZA_ROUTE_PATH } from '@/lib/esperanza-route'
import { adventSeason } from '@/lib/advent-season'
import { cuaresmaSeason } from '@/lib/cuaresma-season'

const baseLinks = [
  { key: 'today', href: '/agenda-cofrade/hoy', label: 'Hoy', copy: 'Qué ver hoy' },
  { key: 'tomorrow', href: '/agenda-cofrade/manana', label: 'Mañana', copy: 'Planifica mañana' },
  { key: 'weekend', href: '/agenda-cofrade/fin-de-semana', label: 'Fin de semana', copy: 'Sábado y domingo' },
]

const adventLink = { key: 'advent', href: '/agenda-cofrade/adviento', label: 'Adviento', copy: 'Hasta el 6 de enero' }

function madridToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
}

export default function AgendaTemporalNav({ active = '', variant = 'bar', className = '' }) {
  // El acceso a Adviento aparece del 1 de noviembre al 6 de enero.
  const today = madridToday()
  const links = adventSeason(today)?.visible || active === 'advent' ? [...baseLinks, adventLink] : [...baseLinks]
  if (cuaresmaSeason(today)?.visible || active === 'cuaresma') links.push({ key: 'cuaresma', href: '/agenda-cofrade/cuaresma', label: `Cuaresma ${cuaresmaSeason(today)?.year || ''}`, copy: 'Cultos, vía crucis y conciertos' })
  if (esperanzaWindow(today)?.homeVisible) links.push({ key: 'esperanza', href: ESPERANZA_ROUTE_PATH, label: 'La Esperanza', copy: 'Besamanos · 18 de diciembre' })
  // Dentro de la cabecera azul de las páginas de periodo (HC-AGENDA-DIA-06):
  // botones redondeados, sin la barra fija.
  if (variant === 'pills') {
    return (
      <nav className={className} aria-label="Agenda Cofrade por fecha">
        <Link href="/agenda-cofrade">Agenda</Link>
        {links.map((item) => (
          <Link href={item.href} aria-current={active === item.key ? 'page' : undefined} key={item.key}>{item.label}</Link>
        ))}
      </nav>
    )
  }
  return (
    <nav className={styles.nav} aria-label="Agenda Cofrade por fecha">
      <div className="shell">
        <span>Consultar por fecha</span>
        <div>
          {links.map((item) => (
            <Link
              href={item.href}
              data-active={active === item.key ? 'true' : undefined}
              aria-current={active === item.key ? 'page' : undefined}
              key={item.key}
            >
              <strong>{item.label}</strong>
              <small>{item.copy}</small>
            </Link>
          ))}
        </div>
      </div>
    </nav>
  )
}
