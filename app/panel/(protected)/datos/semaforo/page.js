import Link from 'next/link'

import { requirePanelUser } from '@/lib/panel/auth'
import { getPanelTrafficLight } from '@/lib/panel/work-traffic-light'
import { TRAFFIC_LIGHTS } from '@/lib/work-traffic-light'
import { plural } from '@/lib/plural'
import styles from '@/app/panel/panel.module.css'
import HolyWeekView from './HolyWeekView'
import light from './semaforo.module.css'

// Lo primero, la Semana Santa (petición del 29/12/2026); el resto sigue a un toque.
const HOLY_WEEK_VIEWS = {
  penitencia: 'Penitencia',
  'bandas-semana-santa': 'Bandas Semana Santa',
}

const VIEWS = {
  hoy: 'Todas: hoy',
  municipios: 'Municipios',
  hermandades: 'Hermandades',
  bandas: 'Bandas',
  difundir: 'Por difundir',
}
const TODAY_LIMIT = 10
const LIST_LIMIT = 100

const GOOGLE_NOTICE = {
  unconfigured: 'Search Console: no configurado. Los colores y el orden salen solo de las fichas y la agenda.',
  error: 'Search Console no ha respondido. Los colores y el orden salen solo de las fichas y la agenda.',
}

export const metadata = { title: 'Semáforo de trabajo · Datos · Panel' }

function href({ view, color, q }) {
  const params = new URLSearchParams()
  params.set('vista', view)
  if (color) params.set('color', color)
  if (q) params.set('q', q)
  return `/panel/datos/semaforo?${params}`
}

function Dot({ value }) {
  return <span className={`${light.dot} ${light[value]}`}>{TRAFFIC_LIGHTS[value].label}</span>
}

function when(days) {
  if (days === null) return ''
  if (days === 0) return 'Acto hoy'
  return days === 1 ? 'Acto mañana' : `Acto en ${days} días`
}

function googleText(item) {
  if (item.google === null) return ''
  if (item.google === 'hidden') return 'Sin apariciones en Google'
  return `${plural(item.search.impressions, 'aparición', 'apariciones')} en Google · posición ${item.search.position.toLocaleString('es-ES', { maximumFractionDigits: 1 })}`
}

function WorkRow({ item }) {
  const meta = [item.municipality?.name || 'Sin municipio', when(item.days), googleText(item)].filter(Boolean)
  const steps = item.light === 'green' ? [item.step] : item.gaps.slice(0, 3).map((gap) => gap.label)
  return (
    <li className={light.row}>
      <Dot value={item.light} />
      <div className={light.main}>
        <strong>{item.name}</strong>
        <span>{meta.join(' · ')}</span>
        <p>{steps.join(' · ') || item.step}</p>
      </div>
      <b className={light.score} aria-label={`${item.score} puntos de 100`}>{item.score}</b>
      <div className={light.actions}>
        {item.editHref ? <Link className={styles.smallButton} href={item.editHref}>Editar</Link> : null}
        {item.publicHref ? <Link className={styles.smallButton} href={item.publicHref} target="_blank">Ver ficha</Link> : null}
      </div>
    </li>
  )
}

function MunicipalityRow({ item }) {
  const parts = [
    item.brotherhoods ? plural(item.brotherhoods, 'Hermandad', 'Hermandades') : '',
    item.bands ? plural(item.bands, 'Banda', 'Bandas') : '',
    item.visible === null ? '' : `${item.visible} en Google`,
  ].filter(Boolean)
  return (
    <li className={light.row}>
      <Dot value={item.light} />
      <div className={light.main}>
        <strong>{item.name}{item.province && item.province !== 'Sevilla' ? ` (${item.province})` : ''}</strong>
        <span>{parts.join(' · ')}</span>
        <div className={light.bar} role="img" aria-label={`${item.red} en rojo, ${item.amber} en ámbar y ${item.green} en verde`}>
          {['red', 'amber', 'green'].map((key) => item[key] ? <i key={key} className={light[key]} style={{ flexGrow: item[key] }} /> : null)}
        </div>
        {item.first ? <p>Empezar por: {item.first.name}</p> : null}
      </div>
      <b className={light.score} aria-label={`Media de ${item.average} puntos`}>{item.average}</b>
    </li>
  )
}

function Heading() {
  return (
    <header className={styles.pageHeader}>
      <div>
        <span className={styles.eyebrow}>Calidad editorial</span>
        <h1>Semáforo de trabajo</h1>
        <p>Dónde merece la pena trabajar hoy. Solo ordena: no publica ni cambia nada.</p>
      </div>
      <Link className={styles.secondaryButton} href="/panel/datos">← Datos</Link>
    </header>
  )
}

function Tabs({ view, promote = true }) {
  return (
    <nav className={light.tabs} aria-label="Vistas del semáforo">
      {Object.entries({ ...HOLY_WEEK_VIEWS, ...VIEWS }).filter(([key]) => key !== 'difundir' || promote).map(([key, label]) => (
        <Link key={key} href={href({ view: key })} aria-current={key === view ? 'page' : undefined}>{label}</Link>
      ))}
    </nav>
  )
}

export default async function WorkTrafficLightPage({ searchParams }) {
  await requirePanelUser()
  const query = await searchParams
  const view = Object.hasOwn(VIEWS, query?.vista) || Object.hasOwn(HOLY_WEEK_VIEWS, query?.vista) ? query.vista : 'penitencia'
  if (Object.hasOwn(HOLY_WEEK_VIEWS, view)) {
    return <div className={styles.pageWrap}><Heading /><Tabs view={view} /><HolyWeekView view={view} query={query} /></div>
  }
  const color = view !== 'hoy' && view !== 'difundir' && Object.hasOwn(TRAFFIC_LIGHTS, query?.color) ? query.color : ''
  const q = view === 'hoy' ? '' : String(query?.q || '').trim()
  const needle = q.toLocaleLowerCase('es')
  const data = await getPanelTrafficLight()

  const source = {
    hoy: data.toComplete.slice(0, TODAY_LIMIT),
    municipios: data.municipalities,
    hermandades: data.items.filter((item) => item.entityType === 'brotherhood'),
    bandas: data.items.filter((item) => item.entityType === 'band'),
    difundir: data.toPromote,
  }[view]
  const rows = source.filter((item) => (
    (!color || item.light === color)
    && (!needle || `${item.name} ${item.municipality?.name || ''}`.toLocaleLowerCase('es').includes(needle))
  ))
  const shown = rows.slice(0, LIST_LIMIT)

  return (
    <div className={styles.pageWrap}>
      <Heading />
      <Tabs view={view} promote={data.visible !== null} />

      <section className={`${styles.metricGrid} ${light.counts}`} aria-label="Estado de las fichas">
        {Object.entries(TRAFFIC_LIGHTS).map(([key, item]) => (
          <article className={styles.metricCard} key={key}><span><Dot value={key} /></span><strong>{data.counts[key]}</strong><small>{item.meaning}</small></article>
        ))}
        <article className={styles.metricCard}><span>En Google</span><strong>{data.visible ?? '—'}</strong><small>{data.visible === null ? 'Sin datos' : `de ${data.items.length} fichas, en ${data.google.days} días`}</small></article>
      </section>

      {GOOGLE_NOTICE[data.google.state] ? <div className={styles.readOnlyNotice}>{GOOGLE_NOTICE[data.google.state]}</div> : null}

      {view !== 'hoy' ? (
        <form className={light.filters}>
          <input type="hidden" name="vista" value={view} />
          <label><span className={styles.srOnly}>Buscar</span><input type="search" name="q" defaultValue={q} placeholder="Buscar por nombre o municipio…" /></label>
          {view !== 'difundir' ? (
            <label><span className={styles.srOnly}>Color</span><select name="color" defaultValue={color}>
              <option value="">Todos los colores</option>
              {Object.entries(TRAFFIC_LIGHTS).map(([key, item]) => <option value={key} key={key}>{item.label} · {item.meaning}</option>)}
            </select></label>
          ) : null}
          <button className={styles.secondaryButton} type="submit">Aplicar</button>
        </form>
      ) : null}

      <section className={styles.panelCard}>
        <div className={styles.listHeading}>
          <strong>{view === 'hoy' ? 'Por dónde empezar' : plural(rows.length, 'resultado', 'resultados')}</strong>
          <small>{shown.length < rows.length ? `Primeros ${shown.length}: usa el buscador para acotar` : view === 'municipios' ? 'La cifra es la media de sus fichas' : 'Primero, lo que tiene un acto cerca o ya sale en Google'}</small>
        </div>
        {shown.length ? (
          <ol className={light.list}>
            {shown.map((item) => view === 'municipios' ? <MunicipalityRow item={item} key={item.id} /> : <WorkRow item={item} key={item.id} />)}
          </ol>
        ) : <p className={styles.emptyText}>{view === 'hoy' ? 'No queda ninguna ficha en rojo ni en ámbar.' : 'No hay resultados con estos filtros.'}</p>}
      </section>

      <p className={light.method}>El color es la nota de Profundidad documental: rojo por debajo de 45, ámbar de 45 a 64 y verde desde 65. Un municipio está en rojo si al menos un tercio de sus fichas lo está, y en verde si no tiene ninguna roja y al menos la mitad son verdes. Google se muestra aparte y no cambia el color.</p>
    </div>
  )
}
