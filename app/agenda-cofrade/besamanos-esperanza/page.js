import { connection } from 'next/server'
import Link from 'next/link'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import InmaculadaRoute from '@/components/InmaculadaRoute'
import { absoluteUrl, breadcrumbJsonLd, socialMetadata } from '@/lib/seo'
import { agendaEventListJsonLd } from '@/lib/agenda-event-jsonld'
import JsonLd from '@/components/JsonLd'
import { buildEsperanzaRoute, esperanzaRouteEventItems, ESPERANZA_ROUTE_PATH } from '@/lib/esperanza-route'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import styles from '../besamanos-inmaculada/besamanos-inmaculada.module.css'

// Besamanos de la Esperanza (29/11/2026): página anual y permanente.
// Lee la Agenda ya cacheada (sin consultas nuevas) y se queda con los
// besamanos del 14 al 21 de diciembre, día a día y por localidad.
export const revalidate = 300

const TITLE = 'Besamanos de la Esperanza en Sevilla'
const DESCRIPTION = 'Besamanos de las Esperanzas, La O y el Sol en Sevilla y su provincia, día a día: horarios, templos y tu propia ruta en Google Maps.'

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: ESPERANZA_ROUTE_PATH },
  ...socialMetadata({ title: TITLE, description: DESCRIPTION, path: ESPERANZA_ROUTE_PATH, images: null }),
}

export default async function EsperanzaRoutePage() {
  await connection()
  const agendaData = await getAgendaCofrade()
  const route = buildEsperanzaRoute(agendaData.items, agendaData.today)
  const year = route?.window.year || ''
  const eventList = agendaEventListJsonLd(esperanzaRouteEventItems(agendaData.items, agendaData.today), { name: TITLE, url: absoluteUrl(ESPERANZA_ROUTE_PATH), limit: 60 })
  const crumbs = [
    { label: 'Inicio', href: '/' },
    { label: 'Agenda cofrade', href: '/agenda-cofrade' },
    { label: 'Besamanos de la Esperanza', href: ESPERANZA_ROUTE_PATH },
  ]

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd(crumbs.map((item) => ({ name: item.label, path: item.href })))) }}
      />
      {eventList ? <JsonLd data={eventList} /> : null}
      <header className={styles.hero}>
        <div className="shell">
          <SiteBreadcrumb items={crumbs} tone="dark" />
          <p className={styles.eyebrow}>Festividad de la Esperanza {year}</p>
          <h1 className={styles.title}>Besamanos de la Esperanza</h1>
          <p className={styles.lead}>
            {route?.total
              ? <>Del 14 al 21 de diciembre, <strong>{route.total} besamanos</strong> en Sevilla y su provincia{route.feastCount ? <>, {route.feastCount} el mismo día 18</> : null}. Elige tus paradas y ábrelas en Google Maps.</>
              : <>Aquí aparecerán los besamanos del 14 al 21 de diciembre en cuanto las hermandades los anuncien.</>}
          </p>
        </div>
      </header>

      {route?.days.length ? <InmaculadaRoute route={route} today={agendaData.today} routeKey="esperanza" feastLabel="La Esperanza" /> : (
        <section className="shell">
          <p className={styles.empty}>
            Todavía no hay besamanos anunciados para estos días. Mientras, consulta la{' '}
            <Link href="/agenda-cofrade/adviento">agenda de Adviento y Navidad</Link>.
          </p>
        </section>
      )}

      <section className="shell">
        <p className={styles.note}>
          Horarios según lo anunciado por cada Hermandad; los besamanos suelen interrumpirse durante las misas.
          Donde pone «Horario por confirmar», la Hermandad aún no lo ha publicado. ¿Falta alguno o ha cambiado? Escríbenos desde{' '}
          <Link href="/colabora">Colabora</Link>.
        </p>
      </section>
    </div>
  )
}
