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
import styles from '../agenda-cofrade.module.css'

const path = '/agenda-cofrade/via-crucis'
const title = 'Vía Crucis de la provincia de Sevilla'
const description = 'Consulta los próximos vía crucis de las hermandades y consejos de la provincia de Sevilla, con fechas, lugares y horarios publicados.'
const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone: 'Europe/Madrid' })
const getMoreViaCrucis = unstable_cache(
  async (today) => Promise.all([
    getGeneralPublicOutings({ onlyViaCrucisFrom: today, throwOnError: true }),
    getKissingDevotions({ onlyViaCrucisFrom: today, throwOnError: true }),
  ]),
  ['hilo-cofrade-provincial-outings-and-devotions-v1'],
  { revalidate: 300, tags: ['public-agenda'] },
)

export const metadata = { title, description, ...socialMetadata({ title, description, path, images: null }) }

function EventList({ entries }) {
  return <ul className={styles.cards} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
    {entries.map((event) => (
      <li key={event.key} className={styles.filters}>
        <article className={styles.cardBody}>
          <div className={styles.cardTopline}>
            <span>{event.municipality}</span>
            {event.classification && <b>{event.classification}</b>}
          </div>
          <h3>{event.title}</h3>
          {event.confirmed
            ? <time dateTime={event.date}>{dateFormat.format(new Date(event.date + 'T12:00:00Z'))}</time>
            : <p>{event.datePrecision === 'day'
              ? 'Fecha de referencia: ' + dateFormat.format(new Date(event.date + 'T12:00:00Z'))
              : 'Fecha por confirmar'}</p>}
          {event.place && <p>{event.place}</p>}
          {event.confirmed && <p>{event.time ? 'Horario: ' + event.time : 'Horario pendiente de publicar'}</p>}
          {event.confirmed && !event.isCult && <p>{event.route ? 'Recorrido: ' + event.route : 'Recorrido pendiente de publicar'}</p>}
          <div className={styles.cardActions}>
            {event.detailHref && event.detailHref !== event.brotherhoodHref && <Link href={event.detailHref}>Ver acto</Link>}
            {event.brotherhoodHref && <Link href={event.brotherhoodHref}>Ficha de {event.brotherhoodName || 'la hermandad'}</Link>}
          </div>
        </article>
      </li>
    ))}
  </ul>
}

export default async function ProvincialViaCrucisPage() {
  await connection()
  const { today } = madridNow()
  const [{ extraordinary }, [ordinary, devotions]] = await Promise.all([getAgendaCofradeSources(), getMoreViaCrucis(today)])
  const events = buildProvincialViaCrucis({ extraordinary, ordinary, devotions, today })
  const confirmed = events.filter((event) => event.confirmed)
  const pending = events.filter((event) => !event.confirmed)

  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <div className="shell">
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>Agenda cofrade · Cuaresma</span>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        </div>
      </section>
      <AgendaCofradeNav activeSection="via-crucis" />
      <div className={`shell ${styles.content}`}>
        <section aria-labelledby="via-crucis-confirmados">
          <div className={styles.sectionHead}><h2 id="via-crucis-confirmados">Próximas fechas confirmadas</h2></div>
          {confirmed.length ? <EventList entries={confirmed} /> : <p className={styles.empty}>No hay próximos vía crucis con fecha confirmada en la agenda.</p>}
        </section>
        {pending.length > 0 && <section className={styles.seoCopy} aria-labelledby="via-crucis-pendientes">
          <h2 id="via-crucis-pendientes">Por confirmar</h2>
          <p>Las fechas de referencia no son convocatorias confirmadas.</p>
          <EventList entries={pending} />
        </section>}
        <div className={styles.relatedLinks}>
          <Link href="/via-crucis-sevilla">Archivo histórico del Vía Crucis del Consejo de Sevilla capital</Link>
        </div>
      </div>
    </main>
  )
}
