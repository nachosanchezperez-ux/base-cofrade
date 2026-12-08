import Link from 'next/link'
import { requirePanelUser } from '@/lib/panel/auth'
import { getMediaCrewPlan } from '@/lib/panel/media-crew-plan'
import { assignProposedForemanAction, applyPhotoReuseAction } from './actions'
import styles from '@/app/panel/panel.module.css'
import local from './page.module.css'

// HC-MEDIA-AUTO-01 · Datos → Fotos y cuadrillas.
// Lista operativa para preparar la Semana Santa desde el móvil: capataces
// propuestos (a un toque), convocatorias que necesitan decisión, fotos ya
// subidas que pueden reutilizarse, Pasos sin foto por su igualá más próxima,
// escudos ausentes y calidad de las fotos en uso. Mismo cálculo que el
// certificador editorial diario (lib/integrity/certifier/media-crews.js).

export const metadata = { title: 'Fotos y cuadrillas · Datos · Panel' }

const LIMIT = 40
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const STAFF_STATUS = {
  'no-step': 'Sin Paso vinculado',
  ambiguous: 'Varios capataces vigentes',
  'agent-not-public': 'Capataz sin ficha publicada',
  doubtful: 'Periodo por confirmar',
  'step-mismatch': 'Paso de otra Hermandad',
}
const PHOTO_KIND = {
  none: 'Sin foto',
  gallery: 'Foto en galería sin portada',
  blocked: 'Portada sin derechos suficientes',
}

function DateChip({ date, days }) {
  if (!date) return <span className={local.date}><strong>—</strong><small>sin cita</small></span>
  const value = new Date(`${date}T12:00:00Z`)
  return (
    <span className={`${local.date} ${days != null && days <= 7 ? local.soon : ''}`}>
      <small>{WEEKDAYS[value.getUTCDay()]}</small>
      <strong>{value.getUTCDate()}</strong>
      <small>{value.toLocaleDateString('es-ES', { month: 'short', timeZone: 'UTC' }).replace('.', '')}</small>
    </span>
  )
}

function daysUntil(today, date) {
  if (!date) return null
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

function when(today, date) {
  const days = daysUntil(today, date)
  if (days == null) return ''
  if (days === 0) return 'hoy'
  if (days === 1) return 'mañana'
  return `en ${days} días`
}

function More({ list }) {
  return list.length > LIMIT ? <p className={local.more}>Se muestran {LIMIT} de {list.length}, por orden de fecha. El resto está en el informe diario del certificador.</p> : null
}

export default async function MediaCrewPage({ searchParams }) {
  // Primero la sesión: sin perfil del Panel no se lee nada.
  const [query, user] = await Promise.all([searchParams, requirePanelUser()])
  const plan = await getMediaCrewPlan()
  const canEdit = ['admin', 'editor'].includes(user.role)
  const { summary, today } = plan
  const applied = String(query?.aplicado || '')
  const error = String(query?.error || '')
  const withCall = plan.stepsPending.filter((step) => step.nextCallId)
  const crestsSoon = plan.crestsMissing.filter((row) => row.nextActDate)
  const reuse = [...plan.photoReuse, ...plan.relationHints]

  return (
    <div className={styles.pageWrap}>
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>Semana Santa 2027 · preparación</span>
          <h1>Fotos y cuadrillas</h1>
          <p>Capataces, Pasos, fotos y escudos de las igualás y ensayos, de la más próxima a la más lejana. Las propuestas salen de los datos ya publicados y se comprueban de nuevo antes de guardar.</p>
        </div>
      </header>

      {applied ? <div className={styles.savedNotice}>Aplicado: {applied}.</div> : null}
      {error ? <p className={styles.formError} role="alert">{error}</p> : null}

      <nav className={local.jump} aria-label="Secciones">
        <a href="#capataces">Capataces ({plan.staffProposals.length})</a>
        <a href="#decidir">Por decidir ({plan.staffPending.length})</a>
        <a href="#fotos">Reutilizar fotos ({reuse.length})</a>
        <a href="#pasos">Pasos sin foto ({withCall.length})</a>
        <a href="#escudos">Escudos ({crestsSoon.length})</a>
        <a href="#calidad">Calidad ({plan.quality.length + plan.duplicateUploads.length + plan.crestIssues.length})</a>
      </nav>

      <section className={styles.metricGrid} aria-label="Resumen">
        <article className={styles.metricCard}><span>Igualás y ensayos</span><strong>{summary.upcomingCalls}</strong><small>próximos, desde hoy</small></article>
        <article className={styles.metricCard}><span>Sin capataz</span><strong>{summary.callsWithoutForeman}</strong><small>{summary.callsWithProposal} con propuesta lista</small></article>
        <article className={styles.metricCard}><span>Solo escudo o nada</span><strong>{summary.callsWithoutPhoto}</strong><small>convocatorias sin foto</small></article>
        <article className={styles.metricCard}><span>Sin escudo</span><strong>{summary.crestsMissing}</strong><small>{summary.crestsMissingWithAct} con cita próxima</small></article>
      </section>

      <section className={styles.editorSection} id="capataces">
        <div className={styles.sectionHeading}>
          <div><span className={styles.eyebrow}>A un toque</span><h2>Capataces propuestos</h2></div>
          <p>Capataz vigente y único del Paso de la convocatoria. Si el Paso tiene varios, o el periodo no está claro, va a «Por decidir».</p>
        </div>
        {plan.staffProposals.length ? (
          <ul className={`${local.list} ${local.columns}`}>
            {plan.staffProposals.slice(0, LIMIT).map((item) => (
              <li className={local.row} key={`${item.eventId}-${item.agentId}`}>
                <DateChip date={item.date} days={item.daysToCall} />
                <div className={local.body}>
                  <h3>{item.eventName}</h3>
                  <p>{item.typeLabel} · {item.brotherhoodName}{item.startTime ? ` · ${item.startTime}` : ''} · {when(today, item.date)}</p>
                  <p className={local.proposal}>{item.agentName} · {item.role}</p>
                  <p>{item.evidence}</p>
                  <div className={local.actions}>
                    {canEdit ? (
                      <form action={assignProposedForemanAction}>
                        <input type="hidden" name="event_id" value={item.eventId} />
                        <input type="hidden" name="agent_id" value={item.agentId} />
                        <button className={styles.primaryButton} type="submit">Asignar</button>
                      </form>
                    ) : null}
                    <Link className={styles.secondaryButton} href={`/panel/igualas-y-ensayos/${item.eventId}`}>Editar</Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className={styles.emptyText}>No hay propuestas pendientes.</p>}
        <More list={plan.staffProposals} />
      </section>

      <section className={styles.editorSection} id="decidir">
        <div className={styles.sectionHeading}>
          <div><span className={styles.eyebrow}>Revisión manual</span><h2>Por decidir</h2></div>
          <p>Convocatorias sin capataz en las que no se asigna nada automáticamente.</p>
        </div>
        {plan.staffPending.length ? (
          <ul className={local.list}>
            {plan.staffPending.slice(0, LIMIT).map((call) => (
              <li className={local.row} key={call.id}>
                <DateChip date={call.date} days={call.daysToCall} />
                <div className={local.body}>
                  <h3>{call.name}</h3>
                  <p>{STAFF_STATUS[call.staff.status] || call.staff.status} · {call.brotherhoodName} · {when(today, call.date)}</p>
                  {call.stepSuggestion ? <p className={local.proposal}>Paso propuesto: {call.stepSuggestion.stepName} ({call.stepSuggestion.reason})</p> : null}
                  {call.staff.notes.map((note, index) => <p key={index}>{note}</p>)}
                  <div className={local.actions}>
                    <Link className={styles.secondaryButton} href={`/panel/igualas-y-ensayos/${call.id}`}>Editar convocatoria</Link>
                    {call.steps[0] ? <Link className={styles.secondaryButton} href={`/panel/pasos/${call.steps[0].id}`}>Ver Paso</Link> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className={styles.emptyText}>Nada pendiente de decisión.</p>}
        <More list={plan.staffPending} />
      </section>

      <section className={styles.editorSection} id="fotos">
        <div className={styles.sectionHeading}>
          <div><span className={styles.eyebrow}>Una sola subida</span><h2>Fotos que pueden reutilizarse</h2></div>
          <p>Fotos ya subidas, con derechos suficientes, que la web todavía no aprovecha. Se vincula el mismo archivo: no se sube ni se copia nada.</p>
        </div>
        {reuse.length ? (
          <ul className={local.list}>
            {reuse.slice(0, LIMIT).map((item) => (
              <li className={local.row} key={`${item.kind}-${item.stepId}`}>
                <DateChip date={item.nextCallDate} days={daysUntil(today, item.nextCallDate)} />
                <div className={local.body}>
                  <h3>{item.stepName}</h3>
                  <p>{item.text}</p>
                  <div className={local.actions}>
                    {canEdit && item.kind !== 'link-titular' ? (
                      <form action={applyPhotoReuseAction}>
                        <input type="hidden" name="step_id" value={item.stepId} />
                        <input type="hidden" name="asset_id" value={item.assetId} />
                        <input type="hidden" name="source_link_id" value={item.sourceLinkId} />
                        <button className={styles.primaryButton} type="submit">{item.kind === 'gallery-to-cover' ? 'Marcar como portada' : 'Usar como foto del Paso'}</button>
                      </form>
                    ) : null}
                    <Link className={styles.secondaryButton} href={`/panel/pasos/${item.stepId}`}>{item.kind === 'link-titular' ? 'Vincular imagen' : 'Ver Paso'}</Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className={styles.emptyText}>No hay fotos sin aprovechar.</p>}
      </section>

      <section className={styles.editorSection} id="pasos">
        <div className={styles.sectionHeading}>
          <div><span className={styles.eyebrow}>Por igualá más próxima</span><h2>Pasos sin foto propia ni heredada</h2></div>
          <p>{summary.stepsPending} Pasos publicados sin foto ({summary.stepsInherited} más heredan la de su imagen titular y no cuentan). Aquí, los que tienen convocatoria. La foto se sube una vez desde la igualá como «Foto del paso» y sirve para todas.</p>
        </div>
        {withCall.length ? (
          <ul className={`${local.list} ${local.columns}`}>
            {withCall.slice(0, LIMIT).map((step) => (
              <li className={local.row} key={step.stepId}>
                <DateChip date={step.nextCallDate} days={daysUntil(today, step.nextCallDate)} />
                <div className={local.body}>
                  <h3>{step.stepName}</h3>
                  <p>{PHOTO_KIND[step.kind] || step.kind}{step.rights ? ` (${step.rights})` : ''} · {step.brotherhoodName}</p>
                  <p>{step.nextCallName} · {when(today, step.nextCallDate)}</p>
                  <div className={local.actions}>
                    <Link className={styles.primaryButton} href={`/panel/igualas-y-ensayos/${step.nextCallId}`}>Subir foto</Link>
                    <Link className={styles.secondaryButton} href={`/panel/multimedia?entity=${step.stepId}`}>Multimedia</Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className={styles.emptyText}>Todos los Pasos con convocatoria tienen foto.</p>}
        <More list={withCall} />
      </section>

      <section className={styles.editorSection} id="escudos">
        <div className={styles.sectionHeading}>
          <div><span className={styles.eyebrow}>Identidad</span><h2>Hermandades sin escudo</h2></div>
          <p>{summary.crestsMissing} Hermandades publicadas sin escudo; primero las que tienen cita próxima, porque su tarjeta sale sin escudo en la Agenda, las igualás y el programa de mano.</p>
        </div>
        {crestsSoon.length ? (
          <ul className={`${local.list} ${local.columns}`}>
            {crestsSoon.slice(0, LIMIT).map((row) => (
              <li className={local.row} key={row.brotherhoodId}>
                <DateChip date={row.nextActDate} days={daysUntil(today, row.nextActDate)} />
                <div className={local.body}>
                  <h3>{row.name}</h3>
                  <p>Próxima cita {when(today, row.nextActDate)}</p>
                  <div className={local.actions}><Link className={styles.secondaryButton} href={`/panel/hermandades/${row.brotherhoodId}`}>Subir escudo</Link></div>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className={styles.emptyText}>Todas las Hermandades con cita próxima tienen escudo.</p>}
        <More list={crestsSoon} />
      </section>

      <section className={styles.editorSection} id="calidad">
        <div className={styles.sectionHeading}>
          <div><span className={styles.eyebrow}>Calidad</span><h2>Resolución, encuadre, fondos, créditos y duplicados</h2></div>
          <p>{summary.unknownDimensions} archivos no tienen medidas registradas: su resolución no se puede comprobar hasta que se vuelvan a guardar.</p>
        </div>
        <ul className={local.list}>
          {plan.crestIssues.map((item) => (
            <li className={local.row} key={`crest-${item.kind}-${item.brotherhoodId}`}>
              <DateChip date={item.nextActDate} days={daysUntil(today, item.nextActDate)} />
              <div className={local.body}>
                <h3>{item.name}</h3>
                <p>{item.text}</p>
                <div className={local.actions}><Link className={styles.secondaryButton} href={`/panel/hermandades/${item.brotherhoodId}`}>Revisar escudo</Link></div>
              </div>
            </li>
          ))}
          {plan.quality.slice(0, LIMIT).map((item) => (
            <li className={local.row} key={`quality-${item.linkId}`}>
              <DateChip date={item.nextCallDate} days={daysUntil(today, item.nextCallDate)} />
              <div className={local.body}>
                <h3>{item.entityName}</h3>
                <p>{item.problems.map((problem) => problem.text).join(' · ')}</p>
                <div className={local.actions}>
                  {item.nextCallId ? <Link className={styles.secondaryButton} href={`/panel/igualas-y-ensayos/${item.nextCallId}`}>Cambiar foto</Link> : null}
                  <Link className={styles.secondaryButton} href={`/panel/multimedia?entity=${item.entityId}`}>Multimedia</Link>
                </div>
              </div>
            </li>
          ))}
          {plan.duplicateUploads.slice(0, LIMIT).map((group) => (
            <li className={local.row} key={`dup-${group.assetIds[0]}`}>
              <DateChip date="" />
              <div className={local.body}>
                <h3>{group.entityName}</h3>
                <p>{group.text}</p>
                <div className={local.actions}><Link className={styles.secondaryButton} href={group.entityId ? `/panel/multimedia?entity=${group.entityId}` : '/panel/multimedia'}>Revisar en Multimedia</Link></div>
              </div>
            </li>
          ))}
        </ul>
        {!plan.crestIssues.length && !plan.quality.length && !plan.duplicateUploads.length ? <p className={styles.emptyText}>Sin problemas detectados.</p> : null}
        <More list={plan.quality} />
      </section>
    </div>
  )
}
