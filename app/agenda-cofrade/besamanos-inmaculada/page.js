import { connection } from 'next/server'
import Link from 'next/link'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import InmaculadaRoute from '@/components/InmaculadaRoute'
import { absoluteUrl, breadcrumbJsonLd, socialMetadata } from '@/lib/seo'
import { agendaEventListJsonLd } from '@/lib/agenda-event-jsonld'
import JsonLd from '@/components/JsonLd'
import { buildInmaculadaRoute, inmaculadaRouteEventItems, INMACULADA_ROUTE_PATH } from '@/lib/inmaculada-route'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import styles from './besamanos-inmaculada.module.css'

// Ruta de besamanos de la Inmaculada (29/11/2026): página anual y permanente.
// Lee la Agenda ya cacheada (sin consultas nuevas) y se queda con los
// besamanos y besapiés del 4 al 13 de diciembre, día a día y por localidad.
export const revalidate = 300

const TITLE = 'Ruta de besamanos de la Inmaculada en Sevilla'
const DESCRIPTION = 'Todos los besamanos y besapiés del puente de la Inmaculada en Sevilla y su provincia, día a día: horarios, templos y tu propia ruta en Google Maps.'

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: INMACULADA_ROUTE_PATH },
  ...socialMetadata({ title: TITLE, description: DESCRIPTION, path: INMACULADA_ROUTE_PATH, images: null }),
}

export default async function InmaculadaRoutePage() {
  await connection()
  const agendaData = await getAgendaCofrade()
  const route = buildInmaculadaRoute(agendaData.items, agendaData.today)
  const year = route?.window.year || ''
  const eventList = agendaEventListJsonLd(inmaculadaRouteEventItems(agendaData.items, agendaData.today), { name: TITLE, url: absoluteUrl(INMACULADA_ROUTE_PATH), limit: 60 })
  const crumbs = [
    { label: 'Inicio', href: '/' },
    { label: 'Agenda cofrade', href: '/agenda-cofrade' },
    { label: 'Ruta de besamanos de la Inmaculada', href: INMACULADA_ROUTE_PATH },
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
          <p className={styles.eyebrow}>Puente de la Inmaculada {year}</p>
          <h1 className={styles.title}>Ruta de besamanos de la Inmaculada</h1>
          <p className={styles.lead}>
            {route?.total
              ? <>Del 4 al 13 de diciembre, <strong>{route.total} besamanos y besapiés</strong> en Sevilla y su provincia{route.feastCount ? <>, {route.feastCount} el mismo día 8</> : null}. Elige tus paradas y ábrelas en Google Maps.</>
              : <>Aquí aparecerán los besamanos y besapiés del 4 al 13 de diciembre en cuanto las hermandades los anuncien.</>}
          </p>
        </div>
      </header>

      {route?.days.length ? <InmaculadaRoute route={route} today={agendaData.today} /> : (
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
