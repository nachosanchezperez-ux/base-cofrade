import Link from 'next/link'

import { getPanelBandReadiness, getPanelBrotherhoodReadiness } from '@/lib/panel/holy-week-readiness'
import {
  BAND_CHECKS, BROTHERHOOD_CHECKS, CHECK_STATES, READINESS_AREAS, filterReadiness, summarizeChecks,
} from '@/lib/holy-week-readiness'
import { PROGRAMME_DAYS, PROGRAMME_YEAR, REFERENCE_YEAR } from '@/lib/holy-week-programme'
import { TRAFFIC_LIGHTS, countLights } from '@/lib/work-traffic-light'
import { plural } from '@/lib/plural'
import styles from '@/app/panel/panel.module.css'
import light from './semaforo.module.css'

const DAY_NAMES = Object.fromEntries(PROGRAMME_DAYS.map((day) => [day.id, day.name]))
const MEANING = { red: 'Le faltan tres datos o más', amber: 'Le faltan uno o dos', green: 'No le falta ninguno' }
const SYMBOL = { ok: '✓', ref: String(REFERENCE_YEAR), missing: '—' }

function href(view, filters) {
  const params = new URLSearchParams({ vista: view })
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
  return `/panel/datos/semaforo?${params}`
}

function Dot({ value }) {
  return <span className={`${light.dot} ${light[value]}`}>{TRAFFIC_LIGHTS[value].label}</span>
}

function meta(item, bands) {
  if (!bands) return [item.days.map((day) => DAY_NAMES[day]).join(' y '), item.municipality, item.silent ? 'Sale en silencio' : '']
  return [
    item.contracts ? `${plural(item.contracts, 'cofradía', 'cofradías')} en ${PROGRAMME_YEAR}` : `${plural(item.referenceContracts, 'cofradía', 'cofradías')} en ${REFERENCE_YEAR}`,
    item.municipality,
  ]
}

function Row({ item, bands }) {
  return (
    <li className={light.readyRow}>
      <Dot value={item.light} />
      <div className={light.main}>
        <strong><Link href={item.publicHref} target="_blank">{item.name}</Link></strong>
        <span>{meta(item, bands).filter(Boolean).join(' · ')}</span>
      </div>
      <ul className={light.checks} style={{ '--checks': item.checks.length }}>
        {item.checks.map((check) => (
          <li key={check.key}>
            <Link className={light[check.state]} href={`${item.editHref}${check.path ? `/${check.path}` : ''}`} aria-label={`${check.label}: ${CHECK_STATES[check.state]}. Editar`}>
              <small>{check.label}</small><b>{SYMBOL[check.state]}</b>
            </Link>
          </li>
        ))}
      </ul>
    </li>
  )
}

export default async function HolyWeekView({ view, query }) {
  const bands = view === 'bandas-semana-santa'
  const definitions = bands ? BAND_CHECKS : BROTHERHOOD_CHECKS
  const all = bands ? await getPanelBandReadiness() : await getPanelBrotherhoodReadiness()

  const pendingKeys = definitions.flatMap(({ key }) => [key, `${key}-ref`])
  const pick = (value, allowed) => allowed.includes(value) ? value : ''
  const filters = {
    q: String(query?.q || '').trim(),
    zona: pick(query?.zona, Object.keys(READINESS_AREAS)),
    dia: bands ? '' : pick(query?.dia, Object.keys(DAY_NAMES)),
    color: pick(query?.color, Object.keys(TRAFFIC_LIGHTS)),
    dato: pick(query?.dato, pendingKeys),
  }
  // Las cifras de arriba siguen a la zona y la jornada; el color y el dato solo filtran la lista.
  const scope = filterReadiness(all, { area: filters.zona, day: filters.dia, q: filters.q })
  const rows = filterReadiness(scope, { color: filters.color, pending: filters.dato })
  const counts = countLights(scope)
  const toggle = (key, value) => href(view, { ...filters, [key]: filters[key] === value ? '' : value })

  return (
    <>
      <nav className={light.lights} aria-label="Filtrar por color">
        {Object.keys(TRAFFIC_LIGHTS).map((key) => (
          <Link key={key} href={toggle('color', key)} aria-current={filters.color === key ? 'true' : undefined}>
            <Dot value={key} /><strong>{counts[key]}</strong><small>{MEANING[key]}</small>
          </Link>
        ))}
      </nav>

      <section className={styles.panelCard}>
        <div className={styles.listHeading}><strong>Qué falta</strong><small>Toca una cifra para ver cuáles son</small></div>
        <ul className={light.summary}>
          {summarizeChecks(scope, definitions).map((check) => (
            <li key={check.key}>
              <strong>{check.label}</strong>
              <div className={light.summaryBar} role="img" aria-label={`${check.ok} listas, ${check.ref} solo ${REFERENCE_YEAR} y ${check.missing} sin dato`}>
                {['ok', 'ref', 'missing'].map((key) => check[key] ? <i key={key} className={light[key]} style={{ flexGrow: check[key] }} /> : null)}
              </div>
              <span>
                <em>{check.ok} de {check.total}</em>
                {check.ref ? <Link href={toggle('dato', `${check.key}-ref`)} aria-current={filters.dato === `${check.key}-ref` ? 'true' : undefined}>{check.ref} solo {REFERENCE_YEAR}</Link> : null}
                {check.missing ? <Link href={toggle('dato', check.key)} aria-current={filters.dato === check.key ? 'true' : undefined}>{plural(check.missing, 'falta', 'faltan')}</Link> : null}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <form className={light.readyFilters}>
        <input type="hidden" name="vista" value={view} />
        {filters.color ? <input type="hidden" name="color" value={filters.color} /> : null}
        {filters.dato ? <input type="hidden" name="dato" value={filters.dato} /> : null}
        <label><span className={styles.srOnly}>Buscar</span><input type="search" name="q" defaultValue={filters.q} placeholder="Nombre o municipio…" /></label>
        <label><span className={styles.srOnly}>Zona</span><select name="zona" defaultValue={filters.zona}>
          <option value="">Todas las zonas</option>
          {Object.entries(READINESS_AREAS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        {bands ? null : <label><span className={styles.srOnly}>Jornada</span><select name="dia" defaultValue={filters.dia}>
          <option value="">Todas las jornadas</option>
          {Object.entries(DAY_NAMES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>}
        <button className={styles.secondaryButton} type="submit">Aplicar</button>
        {Object.values(filters).some(Boolean) ? <Link className={styles.secondaryButton} href={href(view, {})}>Quitar filtros</Link> : null}
      </form>

      <section className={styles.panelCard}>
        <div className={styles.listHeading}>
          <strong>{bands ? plural(rows.length, 'Banda', 'Bandas') : plural(rows.length, 'Hermandad', 'Hermandades')}</strong>
          <small>{bands ? 'Primero, las que tocan en más cofradías' : 'Primero, las que tienen más datos pendientes'}</small>
        </div>
        {rows.length ? <ol className={light.list}>{rows.map((item) => <Row item={item} bands={bands} key={item.id} />)}</ol>
          : <p className={styles.emptyText}>No hay resultados con estos filtros.</p>}
      </section>

      <p className={light.method}>
        ✓ listo · {REFERENCE_YEAR} solo consta el dato de la última Semana Santa y hay que confirmarlo para {PROGRAMME_YEAR} · — falta. El color cuenta lo que falta; un dato de {REFERENCE_YEAR} no lo baja.
        {bands ? ` Entran las Bandas con contrato para ${PROGRAMME_YEAR} o que tocaron en la Semana Santa de ${REFERENCE_YEAR}.` : ' «Banda» es una sola casilla por Hermandad: basta con que conste en uno de sus pasos.'}
      </p>
    </>
  )
}
