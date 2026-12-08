import { connection } from 'next/server'
import Link from 'next/link'
import Image from 'next/image'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import InmaculadaRoute from '@/components/InmaculadaRoute'
import { absoluteUrl, breadcrumbJsonLd, socialMetadata } from '@/lib/seo'
import { agendaEventListJsonLd } from '@/lib/agenda-event-jsonld'
import JsonLd from '@/components/JsonLd'
import { buildEsperanzaRoute, esperanzaRouteEventItems, ESPERANZA_ROUTE_PATH } from '@/lib/esperanza-route'
import { agendaItemSharePath } from '@/lib/share'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import styles from '../besamanos-inmaculada/besamanos-inmaculada.module.css'
import hero from './esperanza-hero.module.css'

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
  const stops = route?.days.flatMap(day => day.towns.flatMap(town => town.stops)) || []
  const photos = [...new Map(stops.filter(stop => stop.imagePath).map(stop => [stop.imagePath, stop])).values()].slice(0, 2)
  const relatedMusic = agendaData.items.filter(item => item.category === 'concerts' && !item.isCancelled && item.date >= route?.window.start && item.date <= route?.window.end && /candel[aá].*\bla o\b/i.test(item.title || ''))
  const eventList = agendaEventListJsonLd([...esperanzaRouteEventItems(agendaData.items, agendaData.today), ...relatedMusic], { name: TITLE, url: absoluteUrl(ESPERANZA_ROUTE_PATH), limit: 60 })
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
      <header className={hero.hero}>
        <div className="shell">
          <SiteBreadcrumb items={crumbs} tone="dark" />
          <div className={hero.layout}>
            <div className={hero.copy}>
              <p className={hero.eyebrow}>Especial · 14–21 diciembre {year}</p>
              <h1 className={hero.title}>Besamanos de la Esperanza</h1>
              <p className={hero.lead}>Sevilla se viste de Esperanza. Descubre los cultos, visita a las imágenes y diseña tu propia ruta.</p>
              {route?.total ? (
                <>
                  <div className={hero.stats}>
                    <span className={hero.stat}><strong>{route.total}</strong> jornadas de besamanos</span>
                    {route.feastCount ? <span className={hero.stat}><strong>{route.feastCount}</strong> el 18 de diciembre</span> : null}
                  </div>
                  <a className={hero.cta} href="#ruta-esperanza">Preparar mi ruta ↓</a>
                </>
              ) : null}
            </div>
            {photos.length ? <div className={hero.photos}>
              {photos.map(photo => <div className={hero.photo} key={photo.imagePath}>
                <Image src={photo.imagePath} alt={photo.imageAlt || photo.displayTitle || photo.title} fill sizes="(min-width: 720px) 25vw, 50vw" />
              </div>)}
            </div> : null}
          </div>
        </div>
      </header>

      <div id="ruta-esperanza">
      {route?.days.length ? <InmaculadaRoute route={route} today={agendaData.today} routeKey="esperanza" feastLabel="La Esperanza" /> : (
        <section className="shell">
          <p className={styles.empty}>
            Todavía no hay besamanos anunciados para estos días. Mientras, consulta la{' '}
            <Link href="/agenda-cofrade/adviento">agenda de Adviento y Navidad</Link>.
          </p>
        </section>
      )}

      </div>

      {relatedMusic.length ? (
        <section className="shell" aria-labelledby="esperanza-musica">
          <h2 id="esperanza-musica">Música y tradición</h2>
          {relatedMusic.map(item => (
            <article key={item.id} className={styles.note}>
              <time dateTime={item.date}>{Number(item.date.slice(-2))} de diciembre</time>
              <h3><Link href={agendaItemSharePath(item)}>{item.title}</Link></h3>
              <p>{[item.timeText || 'Hora por confirmar', item.place, item.municipality].filter(Boolean).join(' · ')}</p>
              {item.bands?.length ? <p>{item.bands.map(band => band.name).filter(Boolean).join(' · ')}</p> : null}
              {item.summary ? <p>{item.summary}</p> : null}
            </article>
          ))}
        </section>
      ) : null}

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
