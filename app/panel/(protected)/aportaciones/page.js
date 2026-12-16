import Link from 'next/link'
import EntitySearchField from '@/app/colabora/EntitySearchField'
import { contributionCategory } from '@/lib/contributions/categories'
import {
  acceptanceTarget,
  categoryLabel,
  contributionData,
  contributionDuplicateGroups,
  contributionFieldRows,
} from '@/lib/contributions/review'
import { requirePanelUser } from '@/lib/panel/auth'
import {
  CONTRIBUTION_CATEGORY_LABELS,
  CONTRIBUTION_STATUS_LABELS,
  CONTRIBUTION_TYPE_LABELS,
  getPanelContributions,
} from '@/lib/panel/contributions'
import {
  acceptContributionToEntityAction,
  rejectContributionAction,
  reviewContributionAction,
  updateContributionContentAction,
} from './actions'
import localStyles from './aportaciones.module.css'
import styles from '@/app/panel/panel.module.css'

export const metadata = { title: 'Aportaciones · Panel' }

const SAVED = {
  reviewed: 'La revisión se ha guardado y auditado.',
  corrected: 'Aportación corregida. Revisa los datos antes de aceptarla.',
  accepted: 'Aportación aceptada y vinculada a su ficha.',
  rejected: 'Aportación rechazada. Sus archivos quedan marcados para borrado.',
}
const ENTITY_PATHS = { brotherhood: 'hermandades', band: 'bandas', step: 'pasos', image: 'imagenes' }
const KIND_LABELS = { brotherhood: 'Hermandad', band: 'Banda', step: 'Paso', image: 'Imagen' }
const OPEN = new Set(['pending', 'in_review', 'needs_info'])

function formatDate(value) {
  if (!value) return 'Sin fecha'
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Madrid',
  }).format(new Date(value))
}

function safeExternalUrl(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : ''
  } catch {
    return ''
  }
}

function queryHref(query, id) {
  const params = new URLSearchParams()
  for (const key of ['status', 'type', 'categoria', 'search']) {
    if (query?.[key]) params.set(key, String(query[key]))
  }
  params.set('id', id)
  return `/panel/aportaciones?${params.toString()}`
}

// Campo de la categoría con el valor aportado, para corregirlo en la bandeja.
function EditField({ definition, value }) {
  const label = <span>{definition.label}{definition.required ? ' *' : ''}</span>
  if (definition.kind === 'select') {
    return (
      <label>{label}
        <select name={definition.name} defaultValue={value || ''} required={Boolean(definition.required)}>
          <option value="">Elige…</option>
          {definition.options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </label>
    )
  }
  if (definition.kind === 'textarea') {
    return <label className={localStyles.wide}>{label}<textarea name={definition.name} rows={3} maxLength={definition.max} defaultValue={value || ''} required={Boolean(definition.required)} /></label>
  }
  const type = { date: 'date', time: 'time' }[definition.kind] || 'text'
  return <label>{label}<input name={definition.name} type={type} maxLength={type === 'text' ? definition.max : undefined} defaultValue={value || ''} required={Boolean(definition.required)} /></label>
}

function chosenEntity(entity) {
  if (!entity?.id) return null
  return { id: entity.id, kind: entity.entity_type || entity.kind, name: entity.name, label: KIND_LABELS[entity.entity_type || entity.kind] || '', context: '' }
}

export default async function PanelContributionsPage({ searchParams }) {
  const query = await searchParams
  // El rol decide si se pide el correo (solo administración).
  const user = await requirePanelUser()
  const data = await getPanelContributions({
    status: query?.status,
    type: query?.type,
    category: query?.categoria,
    search: query?.search,
    focusedId: String(query?.id || ''),
    role: user.role,
  })
  const canEdit = ['admin', 'editor'].includes(user.role)
  const pendingCount = data.contributions.filter((item) => item.status === 'pending').length
  const duplicateGroups = contributionDuplicateGroups(data.contributions)
  const focused = data.focused
  const focusedData = focused ? contributionData(focused) : null
  const focusedCategory = focusedData ? contributionCategory(focusedData.category) : null
  const target = focused ? acceptanceTarget(focused) : null
  const entity = focused?.entity || null
  const fieldRows = focused ? contributionFieldRows(focused) : []
  const isOpen = focused ? OPEN.has(focused.status) : false

  return (
    <div className={styles.pageWrap}>
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>Colaboración pública</span>
          <h1>Aportaciones</h1>
          <p>Bandeja privada para contrastar propuestas. Aceptar una aportación nunca publica nada automáticamente: el alta se revisa en su formulario del Panel.</p>
        </div>
      </header>

      {SAVED[query?.saved] ? <div className={styles.savedNotice} role="status">{SAVED[query.saved]}</div> : null}
      {!canEdit ? <div className={styles.readOnlyNotice}>Tu perfil puede consultar la cola, pero no resolver aportaciones.</div> : null}
      {!data.categoriesAvailable ? <div className={styles.readOnlyNotice}>Las categorías de Colabora aún no están activas en la base de datos: la bandeja funciona sin ellas.</div> : null}

      <div className={styles.metricGrid}>
        <article className={styles.metricCard}><span>Pendientes visibles</span><strong>{pendingCount}</strong><small>Según el filtro actual</small></article>
        <article className={styles.metricCard}><span>Resultados</span><strong>{data.contributions.length}</strong><small>Máximo 100 recientes</small></article>
        <article className={styles.metricCard}><span>Posibles duplicados</span><strong>{duplicateGroups.size}</strong><small>Misma ficha, categoría y fecha</small></article>
      </div>

      <form className={styles.filters}>
        <label><span>Estado</span><select name="status" defaultValue={String(query?.status || '')}><option value="">Todos</option>{Object.entries(CONTRIBUTION_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {data.categoriesAvailable ? (
          <label><span>Categoría</span><select name="categoria" defaultValue={String(query?.categoria || '')}><option value="">Todas</option>{Object.entries(CONTRIBUTION_CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        ) : (
          <label><span>Tipo</span><select name="type" defaultValue={String(query?.type || '')}><option value="">Todos</option>{Object.entries(CONTRIBUTION_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        )}
        <label><span>Buscar título</span><input name="search" defaultValue={String(query?.search || '')} maxLength={100} /></label>
        <button className={styles.secondaryButton} type="submit">Filtrar</button>
      </form>

      {focused ? (
        <article className={localStyles.detail} aria-labelledby="aportacion-abierta">
          <header className={localStyles.detailHeader}>
            <div>
              <span className={styles.eyebrow}>{categoryLabel(focused) || CONTRIBUTION_TYPE_LABELS[focused.contribution_type]}</span>
              <h2 id="aportacion-abierta">{focused.title}</h2>
              <p>Recibida {formatDate(focused.created_at)} · Referencia HC-{focused.id.slice(0, 8).toUpperCase()}</p>
            </div>
            <span className={`${localStyles.badge} ${localStyles[focused.status] || ''}`}>{CONTRIBUTION_STATUS_LABELS[focused.status]}</span>
          </header>

          <div className={localStyles.detailGrid}>
            {fieldRows.length ? (
              <section className={`${localStyles.detailBlock} ${localStyles.wide}`}>
                <h3>Datos aportados</h3>
                <dl className={localStyles.fieldList}>
                  {fieldRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
              </section>
            ) : (
              <section className={`${localStyles.detailBlock} ${localStyles.wide}`}><h3>Explicación</h3><pre>{focused.description}</pre></section>
            )}
            <section className={localStyles.detailBlock}>
              <h3>Ficha vinculada</h3>
              {entity ? (
                <p>
                  <strong>{KIND_LABELS[entity.entity_type] || 'Ficha'} · {entity.name}</strong><br />
                  {entity.slug && ENTITY_PATHS[entity.entity_type] ? <><a href={`/${ENTITY_PATHS[entity.entity_type]}/${entity.slug}`} target="_blank" rel="noopener noreferrer">Ver en la web</a>{' · '}</> : null}
                  {ENTITY_PATHS[entity.entity_type] ? <Link href={`/panel/${ENTITY_PATHS[entity.entity_type]}/${entity.id}`}>Abrir en el Panel</Link> : null}
                </p>
              ) : <p>{focusedData?.entity?.name ? `«${focusedData.entity.name}» no está en Hilo Cofrade todavía.` : 'Sin ficha vinculada.'}</p>}
            </section>
            {focused.page_url && safeExternalUrl(focused.page_url) && !entity ? <section className={localStyles.detailBlock}><h3>Página relacionada</h3><p><a href={safeExternalUrl(focused.page_url)} target="_blank" rel="noopener noreferrer">Abrir URL sin previsualización</a></p></section> : null}
            <section className={localStyles.detailBlock}><h3>Contacto</h3><p>{focused.contact_name || 'Sin nombre'}{user.role === 'admin' ? (focused.contact_email ? ` · ${focused.contact_email}` : focused.contact_email_checked === false ? ' · No se pudo leer el correo' : ' · Sin correo') : ' · El correo solo lo ve la administración'}</p></section>
            {focused.source_urls?.length ? <section className={`${localStyles.detailBlock} ${localStyles.wide}`}><h3>Fuentes y documentos</h3><ul className={localStyles.sourceList}>{focused.source_urls.map((source) => safeExternalUrl(source) ? <li key={source}><a href={safeExternalUrl(source)} target="_blank" rel="noopener noreferrer">{source}</a></li> : null)}</ul></section> : null}
            {focused.contribution_attachments?.length ? <section className={`${localStyles.detailBlock} ${localStyles.wide}`}><h3>Archivos en cuarentena</h3><ul className={localStyles.attachmentList}>{focused.contribution_attachments.map((attachment) => <li key={attachment.id}>{attachment.signedUrl ? <a href={attachment.signedUrl} target="_blank" rel="noopener noreferrer">Descargar {attachment.original_name}</a> : <strong>Archivo temporalmente no disponible</strong>}<span>{attachment.verified_mime_type} · {(attachment.byte_size / 1024 / 1024).toFixed(2)} MB{attachment.width && attachment.height ? ` · ${attachment.width} × ${attachment.height} px` : ''} · {attachment.status}</span>{attachment.verified_mime_type.startsWith('image/') ? <span>Crédito: {attachment.credit || 'No indicado'} · Texto alternativo: {attachment.alt_text || 'No indicado'}{focused.rights_confirmed ? ' · Cesión de derechos confirmada' : ''}</span> : <span>Documento sin previsualización · descargar solo para la revisión necesaria.</span>}</li>)}</ul></section> : null}
            {data.duplicates.contributions.length || data.duplicates.records.length ? (
              <section className={`${localStyles.detailBlock} ${localStyles.wide} ${localStyles.duplicates}`}>
                <h3>Posibles duplicados</h3>
                <ul className={localStyles.sourceList}>
                  {data.duplicates.records.map((record) => (
                    <li key={`${record.kind}-${record.href}-${record.title}`}>
                      <strong>Ya existe · {record.kind}:</strong> {record.href ? <Link href={record.href}>{record.title}</Link> : record.title}{record.date ? ` · ${record.date}` : ''}{record.status ? ` · ${record.status}` : ''}
                    </li>
                  ))}
                  {data.duplicates.contributions.map((item) => (
                    <li key={item.id}><strong>Otra aportación:</strong> <Link href={queryHref(query, item.id)}>{item.title}</Link> · {CONTRIBUTION_STATUS_LABELS[item.status]} · {formatDate(item.created_at)}</li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          {canEdit && isOpen ? (
            <section className={localStyles.decision} aria-label="Decisión editorial">
              {target.kind === 'entity' ? (
                <form action={acceptContributionToEntityAction} className={localStyles.decisionForm}>
                  <input type="hidden" name="contribution_id" value={focused.id} />
                  <label className={localStyles.wide}><span>Qué se ha incorporado</span><input name="resolution_summary" maxLength={2000} placeholder="Ej. Añadida la saya al patrimonio de la Virgen" /></label>
                  <label className={localStyles.inlineCheck}><input type="checkbox" name="applied" /> Ya está incorporado en la ficha</label>
                  <button type="submit" className={styles.primaryButton} disabled={!focused.entity_id}>{target.label}</button>
                  {!focused.entity_id ? <small>Vincúlala primero a una ficha con «Corregir la aportación».</small> : null}
                </form>
              ) : (
                <p className={localStyles.decisionLead}>
                  <Link className={styles.primaryButton} href={target.href}>{target.label} →</Link>
                  <small>Abre el alta del Panel con los datos ya rellenos. Al crearla, la aportación queda incorporada y vinculada.</small>
                </p>
              )}
              <form action={rejectContributionAction} className={localStyles.decisionForm}>
                <input type="hidden" name="contribution_id" value={focused.id} />
                <label className={localStyles.wide}><span>Motivo del rechazo (interno)</span><input name="reason" maxLength={2000} placeholder="Ej. Sin fuente verificable; duplicada de HC-…" /></label>
                <button type="submit" className={styles.secondaryButton}>Rechazar</button>
              </form>
            </section>
          ) : null}

          {canEdit && focusedCategory ? (
            <details className={localStyles.editBox}>
              <summary>Corregir la aportación</summary>
              <form action={updateContributionContentAction} className={localStyles.reviewGrid}>
                <input type="hidden" name="contribution_id" value={focused.id} />
                <input type="hidden" name="category" value={focusedCategory.key} />
                {focusedCategory.entity ? (
                  <EntitySearchField
                    prefix="entity"
                    kinds={focusedCategory.entity.kinds}
                    label={focusedCategory.entity.label}
                    required={focusedCategory.entity.required}
                    allowNew={focusedCategory.entity.allowNew}
                    initial={chosenEntity(entity)}
                  />
                ) : null}
                {focusedCategory.band ? (
                  <EntitySearchField prefix="band" kinds={['band']} label="Banda" initial={focusedData.band?.id ? { ...focusedData.band, label: 'Banda', context: '' } : null} />
                ) : null}
                {!entity && focusedData.entity?.name ? <input type="hidden" name="entity_text" value={focusedData.entity.name} /> : null}
                {focusedCategory.band && !focusedData.band?.id && focusedData.band?.name ? <input type="hidden" name="band_text" value={focusedData.band.name} /> : null}
                {focusedCategory.fields.map((definition) => <EditField key={definition.name} definition={definition} value={focusedData.fields[definition.name]} />)}
                <div className={`${localStyles.reviewActions} ${localStyles.wide}`}><button type="submit">Guardar corrección</button></div>
              </form>
            </details>
          ) : null}

          <p className={localStyles.privacyNote}>Datos restringidos al equipo editorial. No copies el correo ni los archivos fuera del flujo necesario para revisar la aportación. Las aportaciones caducan a los 12 meses.</p>

          {canEdit ? (
            <form action={reviewContributionAction} className={localStyles.reviewForm}>
              <input type="hidden" name="contribution_id" value={focused.id} />
              <div className={localStyles.reviewGrid}>
                <label><span>Estado editorial</span><select name="status" defaultValue={focused.status}>{Object.entries(CONTRIBUTION_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label className={localStyles.wide}><span>Notas internas</span><textarea name="internal_notes" rows={4} maxLength={4000} defaultValue={focused.internal_notes || ''} /></label>
                <label className={localStyles.wide}><span>Resumen de resolución</span><textarea name="resolution_summary" rows={3} maxLength={2000} defaultValue={focused.resolution_summary || ''} placeholder="Qué se ha contrastado o incorporado manualmente" /></label>
              </div>
              <div className={localStyles.reviewChecks}>
                <label><input type="checkbox" name="assign_to_me" defaultChecked={focused.assigned_to === user.id} /> Asignarme esta revisión</label>
                {focused.assigned_to ? <label><input type="checkbox" name="unassign" /> Dejar sin asignar</label> : null}
              </div>
              <div className={localStyles.reviewActions}><button type="submit">Guardar revisión</button></div>
            </form>
          ) : null}
        </article>
      ) : null}

      <section className={localStyles.queue} aria-label="Cola de aportaciones">
        {data.contributions.length ? data.contributions.map((item) => (
          <Link key={item.id} href={queryHref(query, item.id)} className={localStyles.queueItem}>
            <div>
              <span className={styles.eyebrow}>{categoryLabel(item) || CONTRIBUTION_TYPE_LABELS[item.contribution_type]}</span>
              <h2>{item.title}</h2>
              <p>{item.entity?.name ? `${item.entity.name} · ` : ''}{item.contact_name || 'Remitente anónimo'} · {formatDate(item.created_at)}</p>
              <div className={localStyles.queueMeta}>
                <span className={`${localStyles.badge} ${localStyles[item.status] || ''}`}>{CONTRIBUTION_STATUS_LABELS[item.status]}</span>
                {duplicateGroups.has(item.id) ? <span className={`${localStyles.badge} ${localStyles.needs_info}`}>Posible duplicado</span> : null}
                {item.assigned_to ? <span className={localStyles.badge}>Asignada</span> : null}
                {item.contribution_attachments?.length ? <span className={localStyles.badge}>{item.contribution_attachments.length} archivo{item.contribution_attachments.length === 1 ? '' : 's'}</span> : null}
              </div>
            </div>
            <small>HC-{item.id.slice(0, 8).toUpperCase()} →</small>
          </Link>
        )) : <div className={styles.emptyPanel}>No hay aportaciones que coincidan con estos filtros.</div>}
      </section>
    </div>
  )
}
