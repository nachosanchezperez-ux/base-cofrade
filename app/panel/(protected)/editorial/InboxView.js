import Link from 'next/link'
import { batchQueue, filterFacets, filterProposals, sortByUrgency } from '@/lib/editorial/inbox-model'
import { DATE_FILTERS, INBOX_PATH, STATE_FILTERS } from '@/lib/editorial/inbox-labels'
import EditorialInbox from './EditorialInbox'
import BatchQueue, { ApproveReadyButton } from './BatchQueue'
import panelStyles from '@/app/panel/panel.module.css'
import styles from './editorial.module.css'

// HC-EDITORIAL-INBOX-01 · Vista de la Bandeja (sin lecturas): la página le pasa
// la Bandeja calculada, los filtros y el historial de las propuestas visibles.

export const PAGE_SIZE = 25

function hrefWith(filters, changes) {
  const params = new URLSearchParams()
  const next = { ...filters, ...changes }
  for (const [key, value] of Object.entries(next)) {
    if (!value || (key === 'pagina' && Number(value) === 1) || (key === 'estado' && value === 'pendientes')) continue
    params.set(key, String(value))
  }
  const query = params.toString()
  return query ? `${INBOX_PATH}?${query}` : INBOX_PATH
}

// Lo que necesita la tarjeta en el cliente (sin registros completos del lote).
function clientProposal(proposal, history) {
  return {
    uid: proposal.uid,
    key: proposal.key,
    importId: proposal.importId,
    batchLabel: proposal.batchLabel,
    detectedAt: proposal.detectedAt,
    table: proposal.table,
    kindLabel: proposal.kindLabel,
    operation: proposal.operation,
    isNew: proposal.isNew,
    title: proposal.title,
    subtitle: proposal.subtitle,
    state: proposal.state,
    decision: proposal.decision ? { state: proposal.decision.state, note: proposal.decision.note || '', by: proposal.decision.by_name || '', at: proposal.decision.at || '', edited: Boolean(proposal.decision.edits) } : null,
    brotherhood: proposal.brotherhood,
    municipality: proposal.municipality,
    changes: proposal.changes,
    current: proposal.current,
    rowLines: proposal.rowLines,
    sources: proposal.sources,
    affected: proposal.affected,
    conflicts: proposal.conflicts.map(({ level, message }) => ({ level, message })),
    certifier: proposal.certifier.map(({ priority, title, evidence, proposal: suggestion }) => ({ priority, title, evidence, proposal: suggestion })),
    hasBlockingConflict: proposal.hasBlockingConflict,
    editable: proposal.editable,
    dependsOn: proposal.dependsOn.length,
    rowCount: proposal.rowCount,
    publishedVia: proposal.publishedVia,
    publicationImportId: proposal.publicationImportId,
    history: (history.get(proposal.mainItemId) || []).map((entry) => ({ id: entry.id, summary: entry.summary, by: entry.actor_label || '', at: entry.created_at, note: entry.changed_fields?.note || '' })),
  }
}

function SelectFilter({ name, label, value, options, all }) {
  return <label className={styles.filterField}>
    <span>{label}</span>
    <select name={name} defaultValue={value}>
      <option value="">{all}</option>
      {options.map((option) => <option key={option.id} value={option.id}>{option.label} ({option.count})</option>)}
    </select>
  </label>
}

// Con estado «Pendientes» y sin filtros, la Bandeja abre por lotes (trabajos),
// no con la lista entera: «?vista=lista» la muestra completa.
export function showsQueue(filters) {
  const narrowed = ['hermandad', 'municipio', 'tipo', 'fuente', 'lote', 'desde', 'q'].some((key) => filters[key])
  return filters.estado === 'pendientes' && !narrowed && filters.vista !== 'lista'
}

export function pageSlice(inbox, filters) {
  if (showsQueue(filters)) return { filtered: [], pages: 1, page: 1, slice: [] }
  const filtered = sortByUrgency(filterProposals(inbox.proposals, filters))
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const page = Math.min(filters.pagina, pages)
  return { filtered, pages, page, slice: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) }
}

export default function InboxView({ inbox, filters, user, history = new Map(), reviewCount = 0, loadError = '' }) {
  const canEdit = ['admin', 'editor'].includes(user.role)
  const isAdmin = user.role === 'admin'
  const facets = filterFacets(filterProposals(inbox.proposals, { estado: filters.estado }))
  const { filtered, pages, page, slice } = pageSlice(inbox, filters)
  const activeFilters = ['hermandad', 'municipio', 'tipo', 'fuente', 'lote', 'desde', 'q'].filter((key) => filters[key]).length
  const summary = inbox.summary
  const queue = showsQueue(filters) ? batchQueue(inbox.proposals, inbox.batches) : null
  const lotQueue = filters.lote ? batchQueue(inbox.proposals, inbox.batches).find((entry) => entry.id === filters.lote) || null : null

  const cards = [
    ['detected', 'Novedades detectadas', 'todas'],
    ['pending', 'Pendientes', 'pendientes'],
    ['approved', 'Aprobadas', 'aprobadas'],
    ['published', 'Publicadas', 'publicadas'],
    ['conflicts', 'Con conflictos', 'conflictos'],
  ]

  return <div className={panelStyles.pageWrap}>
    <header className={panelStyles.pageHeader}>
      <div>
        <span className={panelStyles.eyebrow}>Bandeja editorial</span>
        <h1>Novedades por revisar</h1>
        <p>Cada propuesta llega de un lote del importador. Nada se publica hasta que lo apruebes y apliques su lote de publicación.</p>
      </div>
    </header>

    {loadError ? <div className={styles.errorBox}>{loadError}</div> : null}

    <nav className={styles.summary} aria-label="Resumen de la Bandeja">
      {cards.map(([key, label, estado]) => (
        <Link key={key} href={hrefWith({}, { estado })} className={`${styles.summaryCard} ${filters.estado === estado ? styles.summaryActive : ''} ${key === 'conflicts' && summary.conflicts ? styles.summaryAlert : ''}`} aria-current={filters.estado === estado ? 'page' : undefined}>
          <strong>{summary[key] || 0}</strong>
          <span>{label}</span>
        </Link>
      ))}
    </nav>
    <p className={styles.summaryNote}>
      {summary.postponed ? <>{summary.postponed} aplazada{summary.postponed === 1 ? '' : 's'} · </> : null}
      {summary.rejected ? <>{summary.rejected} rechazada{summary.rejected === 1 ? '' : 's'} · </> : null}
      {inbox.batches.length} lote{inbox.batches.length === 1 ? '' : 's'} sin aplicar
      {reviewCount ? <> · <Link href="/panel/datos/ingestion">{reviewCount} incorporaciones aún en Ingesta</Link></> : null}
    </p>

    <div className={styles.stateTabs} role="tablist" aria-label="Estado">
      {STATE_FILTERS.map(([value, label]) => (
        <Link key={value} role="tab" aria-selected={filters.estado === value} className={filters.estado === value ? styles.tabActive : styles.tab} href={hrefWith(filters, { estado: value, pagina: 1 })}>{label}</Link>
      ))}
    </div>

    <details className={styles.filtersBox} open={activeFilters > 0}>
      <summary>Filtros{activeFilters ? ` · ${activeFilters} activo${activeFilters === 1 ? '' : 's'}` : ''}</summary>
      <form className={styles.filterForm} action={INBOX_PATH}>
        <input type="hidden" name="estado" value={filters.estado} />
        <label className={styles.filterField}><span>Buscar</span><input type="search" name="q" defaultValue={filters.q} placeholder="Banda, Hermandad, disco…" /></label>
        <SelectFilter name="hermandad" label="Hermandad" value={filters.hermandad} options={facets.brotherhoods} all="Todas" />
        <SelectFilter name="municipio" label="Municipio" value={filters.municipio} options={facets.municipalities} all="Todos" />
        <SelectFilter name="tipo" label="Tipo de contenido" value={filters.tipo} options={facets.kinds} all="Todos" />
        <SelectFilter name="fuente" label="Fuente" value={filters.fuente} options={facets.sources} all="Todas" />
        <SelectFilter name="lote" label="Lote" value={filters.lote} options={facets.batches} all="Todos" />
        <label className={styles.filterField}><span>Detectada</span>
          <select name="desde" defaultValue={filters.desde}>{DATE_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
        <div className={styles.filterActions}>
          <button type="submit" className={styles.primaryButton}>Aplicar filtros</button>
          {activeFilters ? <Link href={hrefWith({}, { estado: filters.estado })}>Quitar filtros</Link> : null}
        </div>
      </form>
    </details>

    {queue ? <BatchQueue queue={queue} canDecide={isAdmin} listHref={hrefWith(filters, { vista: 'lista', pagina: 1 })} /> : <>
    {filters.lote && lotQueue ? <div className={styles.lotBar}>
      <Link href={INBOX_PATH}>← Todos los lotes</Link>
      <span>{lotQueue.pending} pendientes · {lotQueue.ready} sin conflictos{lotQueue.conflicts ? ` · ${lotQueue.conflicts} con conflictos (aparecen primero)` : ''}</span>
      {isAdmin && lotQueue.ready ? <ApproveReadyButton batchId={lotQueue.id} ready={lotQueue.ready} conflicts={lotQueue.conflicts} label={lotQueue.label} /> : null}
    </div> : null}
    {!filters.lote && filters.vista === 'lista' && filters.estado === 'pendientes' ? <p className={styles.summaryNote}><Link href={INBOX_PATH}>← Ver por lotes</Link></p> : null}
    <EditorialInbox
      canDecide={isAdmin}
      canSimulate={canEdit}
      proposals={slice.map((proposal) => clientProposal(proposal, history))}
      total={filtered.length}
      batches={inbox.batches}
      state={filters.estado}
    />
    </>}

    {pages > 1 ? <nav className={styles.pager} aria-label="Páginas">
      {page > 1 ? <Link href={hrefWith(filters, { pagina: page - 1 })}>← Anteriores</Link> : <span />}
      <span>Página {page} de {pages}</span>
      {page < pages ? <Link href={hrefWith(filters, { pagina: page + 1 })}>Siguientes →</Link> : <span />}
    </nav> : null}
  </div>
}
