import Link from 'next/link'
import { unstable_cache } from 'next/cache'
import { connection } from 'next/server'
import AgendaCofradeNav from '@/components/AgendaCofradeNav'
import { madridNow } from '@/lib/agenda-clock'
import { socialMetadata } from '@/lib/seo'
import { getAgendaCofradeSources } from '@/lib/supabase/agenda-cofrade'
import { getKissingDevotions } from '@/lib/supabase/kissing-devotions'
import { getGeneralPublicOutings } from '@/lib/supabase/general-public-outings'
import { buildProvincialViaCrucis } from '@/lib/via-crucis-province'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import AgendaTemporalNav from '@/components/AgendaTemporalNav'
import boardStyles from '@/components/AgendaDayBoard.module.css'
import styles from './via-crucis.module.css'

const path = '/agenda-cofrade/via-crucis'
const title = 'Vía Crucis de la provincia de Sevilla'
const description = 'Consulta los próximos vía crucis de las hermandades y consejos de la provincia de Sevilla, con fechas, lugares y horarios publicados.'
const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone: 'Europe/Madrid' })
const dayFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', timeZone: 'Europe/Madrid' })
const monthFormat = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'Europe/Madrid' })
const getMoreViaCrucis = unstable_cache(
  async (today) => Promise.all([
    getGeneralPublicOutings({ onlyViaCrucisFrom: today, throwOnError: true }),
    getKissingDevotions({ onlyViaCrucisFrom: today, throwOnError: true }),
  ]),
  ['hilo-cofrade-provincial-outings-and-devotions-v1'],
  { revalidate: 300, tags: ['public-agenda'] },
)

export const metadata = { title, description, ...socialMetadata({ title, description, path, images: null }) }

// Filas como las del tablero del día de la Agenda (HC-AGENDA-DIA-06): fecha a
// la izquierda, vía crucis, lugar y horario, y los enlaces a su acto y Hermandad.
function EventList({ entries }) {
  return (
    <ul className={styles.rows}>
      {entries.map((event) => {
        const date = event.date ? new Date(event.date + 'T12:00:00Z') : null
        return (
          <li key={event.key}>
            <time dateTime={event.date || undefined} data-pending={event.confirmed ? undefined : 'true'}>
              <strong>{date ? dayFormat.format(date) : '—'}</strong>
              <span>{date ? monthFormat.format(date).replace('.', '') : ''}</span>
            </time>
            <article>
              <small>{[event.municipality, event.classification].filter(Boolean).join(' · ')}</small>
              <h3>{event.detailHref && event.detailHref !== event.brotherhoodHref ? <Link href={event.detailHref}>{event.title}</Link> : event.title}</h3>
              <p>
                {event.confirmed
                  ? dateFormat.format(date)
                  : event.datePrecision === 'day' ? 'Fecha de referencia: ' + dateFormat.format(date) : 'Fecha por confirmar'}
                {event.place ? ' · ' + event.place : ''}
              </p>
              {event.confirmed ? <p>{event.time ? 'Horario: ' + event.time : 'Horario pendiente de publicar'}</p> : null}
              {event.confirmed && !event.isCult ? <p>{event.route ? 'Recorrido: ' + event.route : 'Recorrido pendiente de publicar'}</p> : null}
              {event.brotherhoodHref ? <Link className={styles.brotherhood} href={event.brotherhoodHref}>Ficha de {event.brotherhoodName || 'la hermandad'} →</Link> : null}
            </article>
          </li>
        )
      })}
    </ul>
  )
}

export default async function ProvincialViaCrucisPage() {
  await connection()
  const { today } = madridNow()
  const [{ extraordinary }, [ordinary, devotions]] = await Promise.all([getAgendaCofradeSources(), getMoreViaCrucis(today)])
  const events = buildProvincialViaCrucis({ extraordinary, ordinary, devotions, today })
  const confirmed = events.filter((event) => event.confirmed)
  const pending = events.filter((event) => !event.confirmed)

  return (
    <div className={styles.page}>
      <div className={`shell ${styles.top}`}>
        <SiteBreadcrumb items={[{ label: 'Inicio', href: '/' }, { label: 'Agenda Cofrade', href: '/agenda-cofrade' }, { label: 'Vía Crucis' }]} showAccent={false} />
        <header className={`${boardStyles.header} ${boardStyles.periodHeader}`}>
          <p className={boardStyles.kicker}>Agenda cofrade · Cuaresma</p>
          <h1 className={boardStyles.headerTitle}>{title}</h1>
          <p className={boardStyles.periodSummary}>{description}</p>
          <AgendaTemporalNav variant="pills" className={boardStyles.periodLinks} />
        </header>
      </div>
      <AgendaCofradeNav activeSection="via-crucis" />
      <div className={`shell ${styles.content}`}>
        <section aria-labelledby="via-crucis-confirmados">
          <h2 className={styles.heading} id="via-crucis-confirmados">Próximas fechas confirmadas</h2>
          {confirmed.length ? <EventList entries={confirmed} /> : <p className={styles.empty}>No hay próximos vía crucis con fecha confirmada en la agenda.</p>}
        </section>
        {pending.length > 0 && <section className={styles.pending} aria-labelledby="via-crucis-pendientes">
          <h2 className={styles.heading} id="via-crucis-pendientes">Por confirmar</h2>
          <p className={styles.note}>Las fechas de referencia no son convocatorias confirmadas.</p>
          <EventList entries={pending} />
        </section>}
        <div className={styles.related}>
          <Link href="/via-crucis-sevilla">Archivo histórico del Vía Crucis del Consejo de Sevilla capital</Link>
        </div>
      </div>
    </div>
  )
}
