import Link from 'next/link'
import EntityPicker from '@/components/panel/EntityPicker'
import CrewEventPhotoEditor from '@/components/panel/CrewEventPhotoEditor'
import photoStyles from '@/components/panel/CrewEventPhotoEditor.module.css'
import { CREW_EVENT_TYPES } from '@/lib/crew-events'
import { requirePanelUser } from '@/lib/panel/auth'
import { getCrewEventReferenceOptions, getPanelCrewEvents } from '@/lib/panel/crew-events'
import { getQuickActContribution } from '@/lib/panel/quick-act'
import { crewEventDefaults } from '@/lib/contributions/review'
import { createCrewEventAction } from './actions'
import styles from '@/app/panel/panel.module.css'
import { plural } from '@/lib/plural'

const STATUS_LABELS = { published: 'Publicado', review: 'En revisión', draft: 'Borrador', archived: 'Archivado' }
const SAVED_MESSAGES = { archived: 'La convocatoria se ha archivado sin borrar su histórico.' }

export const metadata = { title: 'Igualás y ensayos · Panel' }

export default async function PanelCrewEventsPage({ searchParams }) {
  const query = await searchParams
  const q = String(query?.q || '').trim()
  const status = ['published', 'review', 'draft', 'archived'].includes(query?.status) ? query.status : ''
  const [user, events, options, contribution] = await Promise.all([
    requirePanelUser(),
    getPanelCrewEvents({ query: q, status, withPhotos: true }),
    getCrewEventReferenceOptions(),
    getQuickActContribution(query?.aportacion),
  ])
  const canEdit = ['admin', 'editor'].includes(user.role)
  // Aportación de Colabora: «Crear igualá o ensayo» llega relleno y, al
  // crearla, la aportación queda incorporada y vinculada a la convocatoria.
  const defaults = contribution ? crewEventDefaults(contribution, { municipalities: options.municipalities }) : {}
  const knownBrotherhood = (options.brotherhoodOptions || []).some((item) => item.id === defaults.brotherhoodId)

  return (
    <div className={styles.pageWrap}>
      <header className={styles.pageHeader}><div><span className={styles.eyebrow}>Agenda de costaleros</span><h1>Igualás y ensayos</h1><p>Convocatorias relacionadas con su Hermandad, sus Pasos y el equipo de capataces.</p></div></header>
      {SAVED_MESSAGES[query?.saved] ? <div className={styles.savedNotice} role="status">{SAVED_MESSAGES[query.saved]}</div> : null}

      <form className={styles.filters}>
        <label><span className={styles.srOnly}>Buscar convocatoria</span><input type="search" name="q" defaultValue={q} placeholder="Buscar igualá, ensayo o Hermandad…" /></label>
        <label><span className={styles.srOnly}>Filtrar por estado</span><select name="status" defaultValue={status}><option value="">Todos los estados</option><option value="published">Publicadas</option><option value="review">En revisión</option><option value="draft">Borradores</option><option value="archived">Archivadas</option></select></label>
        <button className={styles.secondaryButton} type="submit">Filtrar</button>
      </form>

      <section className={styles.panelCard}>
        <div className={styles.listHeading}><strong>{plural(events.length, 'convocatoria', 'convocatorias')}</strong><small>Las publicadas alimentan el calendario y conservan su ficha en el histórico.</small></div>
        {events.length ? <div className={`${styles.brotherhoodList} ${photoStyles.list}`}>{events.map((item) => (
          <article key={item.id} className={photoStyles.row}>
            <CrewEventPhotoEditor eventId={item.id} eventName={item.name} photo={item.photo} crestPath={item.crestPath} canEdit={canEdit} />
            <div className={styles.listIdentity}><strong>{item.name}</strong><span>{item.event.eventTypeLabel} · {item.event.brotherhoodName}</span><small>{item.event.event_date || 'Fecha por documentar'}{item.event.municipalityName ? ` · ${item.event.municipalityName}` : ''}</small></div>
            <span className={`${styles.statusBadge} ${styles[item.status]}`}>{STATUS_LABELS[item.status]}</span>
            <Link className={styles.rowLink} href={`/panel/igualas-y-ensayos/${item.id}`}>Editar <span>→</span></Link>
          </article>
        ))}</div> : <p className={styles.emptyText}>No hay convocatorias que coincidan con este filtro.</p>}
      </section>

      {canEdit ? <section className={styles.editorSection} id="nueva-convocatoria">
        <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>Nueva convocatoria</span><h2>Crear igualá o ensayo</h2></div><p>Primero crea la cita; después podrás vincular todos sus Pasos, responsables y Fuentes.</p></div>
        {contribution ? <div className={styles.savedNotice} role="status">Partiendo de la aportación «{contribution.title}». Revisa cada dato; al crear la convocatoria, la aportación queda incorporada. <Link href={`/panel/aportaciones?id=${contribution.id}`}>Ver la aportación</Link>{defaults.brotherhoodId && !knownBrotherhood ? ' La Hermandad aportada no está disponible: elígela a mano.' : ''}</div> : null}
        <form action={createCrewEventAction} className={`${styles.panelCard} ${styles.editorForm}`}>
          {contribution ? <input type="hidden" name="contribution_id" value={contribution.id} /> : null}
          <div className={styles.formGrid}>
            <label className={styles.fieldWide}><span>Título</span><input name="name" required defaultValue={defaults.name || ''} placeholder="Igualá del paso de palio de…" /></label>
            <label><span>Tipo de cita</span><select name="event_type" defaultValue={defaults.eventType || 'iguala'}>{CREW_EVENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label><span>Fecha</span><input name="event_date" type="date" required defaultValue={defaults.date || ''} /></label>
            <label><span>Hora</span><input name="start_time" type="time" defaultValue={defaults.time || ''} /></label>
            <EntityPicker className={styles.fieldWide} name="brotherhood_entity_id" items={options.brotherhoodOptions} label="Hermandad" placeholder="Buscar Hermandad…" emptyLabel="Selecciona una Hermandad" defaultValue={knownBrotherhood ? defaults.brotherhoodId : ''} />
            <label><span>Localidad</span><select name="municipality_id" defaultValue={defaults.municipalityId || ''}><option value="">La de la Hermandad</option>{options.municipalities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label><span>Lugar vinculado</span><select name="place_id" defaultValue=""><option value="">Sin lugar vinculado</option>{options.places.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label><span>Estado de la cita</span><select name="event_status" defaultValue="announced"><option value="announced">Convocada</option><option value="postponed">Aplazada</option><option value="cancelled">Cancelada</option><option value="held">Celebrada</option></select></label>
            <label><span>Estado editorial</span><select name="status" defaultValue="draft"><option value="draft">Borrador</option><option value="review">En revisión</option><option value="published">Publicada</option></select></label>
            <label className={styles.fieldWide}><span>Resumen</span><textarea name="summary" rows="3" defaultValue={defaults.summary || ''} /></label>
            {defaults.locationText ? <label className={styles.fieldWide}><span>Lugar en texto</span><input name="location_text" defaultValue={defaults.locationText} maxLength={160} /></label> : null}
          </div>
          <div className={styles.formActions}><small>La publicación exige una Hermandad publicada y una fecha exacta.</small><button className={styles.primaryButton} type="submit">Crear convocatoria</button></div>
        </form>
      </section> : null}
    </div>
  )
}
