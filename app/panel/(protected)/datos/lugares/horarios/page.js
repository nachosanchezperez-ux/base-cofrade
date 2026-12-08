import Link from 'next/link'
import { requirePanelUser } from '@/lib/panel/auth'
import { loadTempleHoursIndex } from '@/lib/panel/temple-hours'
import { STALE_AFTER_DAYS } from '@/lib/temple-hours'
import styles from '@/app/panel/panel.module.css'
import local from '@/components/panel/TempleHoursEditor.module.css'

export const metadata = { title: 'Horarios de templos · Datos · Panel' }

const FILTERS = [
  { id: '', label: 'Todos' },
  { id: 'franjas', label: 'Por franjas' },
  { id: 'texto', label: 'Solo texto' },
  { id: 'sin', label: 'Sin horario' },
  { id: 'revisar', label: 'Comprobar de nuevo' },
]

function normalize(value = '') {
  return String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function stateOf(temple, today) {
  const age = temple.verifiedAt ? Math.floor((Date.parse(today) - Date.parse(temple.verifiedAt)) / 86400000) : null
  return {
    kind: temple.slots ? 'franjas' : temple.hasText ? 'texto' : 'sin',
    stale: (temple.slots || temple.hasText) && (age === null || age > STALE_AFTER_DAYS),
  }
}

export default async function TempleHoursIndexPage({ searchParams }) {
  const [query] = await Promise.all([searchParams, requirePanelUser()])
  const { temples, schemaReady } = await loadTempleHoursIndex()
  const today = new Date().toISOString().slice(0, 10)
  const q = normalize(query?.q || '')
  const filter = FILTERS.some((item) => item.id === query?.estado) ? query.estado : ''

  const rows = temples
    .map((temple) => ({ ...temple, state: stateOf(temple, today) }))
    .filter((temple) => !q || normalize(`${temple.name} ${temple.municipality}`).includes(q))
    .filter((temple) => !filter || (filter === 'revisar' ? temple.state.stale : temple.state.kind === filter))
    .sort((a, b) => b.brotherhoods - a.brotherhoods || a.name.localeCompare(b.name, 'es'))

  const count = (id) => temples.filter((temple) => {
    const state = stateOf(temple, today)
    return id === 'revisar' ? state.stale : !id || state.kind === id
  }).length

  return (
    <div className={styles.pageWrap}>
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>Visita el templo</span>
          <h1>Horarios de templos</h1>
          <p>Un único horario por templo: visita, misas, temporadas, festivos y excepciones. Lo comparten todas las Hermandades con esa sede.</p>
        </div>
      </header>

      {!schemaReady ? <div className={styles.readOnlyNotice}>Horario por franjas pendiente de activar (migración HC-TEMPLOS-01). Se puede editar el texto publicado.</div> : null}

      <form className={local.search} action="/panel/datos/lugares/horarios">
        <input type="search" name="q" defaultValue={query?.q || ''} placeholder="Buscar templo o localidad…" aria-label="Buscar templo" />
        {filter ? <input type="hidden" name="estado" value={filter} /> : null}
        <button className={styles.secondaryButton} type="submit">Buscar</button>
      </form>

      <nav className={local.filterChips} aria-label="Filtrar por estado">
        {FILTERS.map((item) => {
          const params = new URLSearchParams()
          if (query?.q) params.set('q', query.q)
          if (item.id) params.set('estado', item.id)
          const href = `/panel/datos/lugares/horarios${params.size ? `?${params}` : ''}`
          return (
            <Link key={item.id || 'todos'} href={href} aria-current={filter === item.id ? 'page' : undefined}>
              {item.label} <b>{count(item.id)}</b>
            </Link>
          )
        })}
      </nav>

      <ul className={local.templeList}>
        {rows.map((temple) => (
          <li key={temple.id}>
            <Link href={`/panel/datos/lugares/${temple.id}/horario`}>
              <span>
                <strong>{temple.name}</strong>
                <small>
                  {[temple.municipality, temple.brotherhoods ? `${temple.brotherhoods} ${temple.brotherhoods === 1 ? 'Hermandad' : 'Hermandades'}` : 'Sin Hermandad'].filter(Boolean).join(' · ')}
                </small>
              </span>
              <span className={local.badges}>
                {temple.state.kind === 'franjas' ? <em className={local.badgeOk}>{temple.slots} franjas</em> : null}
                {temple.state.kind === 'texto' ? <em className={local.badgeText}>Solo texto</em> : null}
                {temple.state.kind === 'sin' ? <em className={local.badgeEmpty}>Sin horario</em> : null}
                {temple.state.stale ? <em className={local.badgeWarn}>Comprobar</em> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {!rows.length ? <p className={styles.emptyText}>No hay templos con ese filtro.</p> : null}
    </div>
  )
}
