import { connection } from 'next/server'
import Link from 'next/link'
import Image from 'next/image'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import InmaculadaRoute from '@/components/InmaculadaRoute'
import { absoluteUrl, breadcrumbJsonLd, socialMetadata } from '@/lib/seo'
import { agendaEventListJsonLd } from '@/lib/agenda-event-jsonld'
import JsonLd from '@/components/JsonLd'
import { buildEsperanzaRoute, esperanzaHeroSummary, esperanzaRouteEventItems, esperanzaSeoCopy, esperanzaWindow, ESPERANZA_ROUTE_PATH } from '@/lib/esperanza-route'
import { madridDateKey } from '@/lib/relative-day'
import { agendaItemSharePath } from '@/lib/share'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import styles from '../besamanos-inmaculada/besamanos-inmaculada.module.css'
import hero from './esperanza-hero.module.css'

// Besamanos de la Esperanza (29/11/2026): página anual y permanente.
// Lee la Agenda ya cacheada (sin consultas nuevas) y se queda con los
// besamanos del 14 al 21 de diciembre, día a día y por localidad.
export const revalidate = 300

// Un único H1 descriptivo; el año va en el title y en la cabecera visible.
const H1 = 'Besamanos de la Esperanza en Sevilla'

export async function generateMetadata() {
  const { title, description } = esperanzaSeoCopy(esperanzaWindow(madridDateKey())?.year)
  // La imagen al compartir es opengraph-image.js / twitter-image.js de esta
  // carpeta: por eso aquí no se pasa ninguna (socialMetadata la omite).
  return {
    title,
    description,
    alternates: { canonical: ESPERANZA_ROUTE_PATH },
    ...socialMetadata({ title, description, path: ESPERANZA_ROUTE_PATH, images: null }),
  }
}

function plural(count, one, many) {
  return count === 1 ? one : many
}

function creditName(credit = '') {
  return String(credit).replace(/^fotograf[ií]a\s*·\s*/i, '').trim()
}

export default async function EsperanzaRoutePage() {
  await connection()
  const agendaData = await getAgendaCofrade()
  const route = buildEsperanzaRoute(agendaData.items, agendaData.today)
  const year = route?.window.year || ''
  const summary = route?.total ? esperanzaHeroSummary(route) : null
  const photos = summary?.photos || []
  // Ancho de cada tesela en móvil (una fila con todas las fotos).
  const mobileTile = `${Math.ceil(100 / Math.max(photos.length, 1))}vw`
  const placeStat = summary?.municipalities > 1
    ? { value: summary.municipalities, label: plural(summary.municipalities, 'localidad', 'localidades') }
    : { value: summary?.temples || 0, label: plural(summary?.temples || 0, 'templo', 'templos') }
  const relatedMusic = agendaData.items.filter(item => item.category === 'concerts' && !item.isCancelled && item.date >= route?.window.start && item.date <= route?.window.end && /candel[aá].*\bla o\b/i.test(item.title || ''))
  const eventList = agendaEventListJsonLd([...esperanzaRouteEventItems(agendaData.items, agendaData.today), ...relatedMusic], { name: H1, url: absoluteUrl(ESPERANZA_ROUTE_PATH), limit: 60 })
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
          <div className={`${hero.layout} ${photos.length ? '' : hero.layoutSolo}`}>
            <div className={hero.copy}>
              <p className={hero.eyebrow}>Especial · Del 14 al 21 de diciembre{year ? ` de ${year}` : ''}</p>
              <h1 className={hero.title}>{H1}</h1>
              <p className={hero.lead}>
                Las Esperanzas, La O y el Sol en Sevilla y su provincia: horarios y templos día a día y una ruta a tu medida en Google Maps.
              </p>
              {summary ? (
                <>
                  <dl className={hero.stats}>
                    <div className={hero.stat}>
                      <dt>besamanos</dt>
                      <dd>{summary.besamanos}</dd>
                    </div>
                    <div className={hero.stat}>
                      <dt>{placeStat.label}</dt>
                      <dd>{placeStat.value}</dd>
                    </div>
                    {summary.feastCount ? (
                      <div className={hero.stat}>
                        <dt>el 18 de diciembre</dt>
                        <dd>{summary.feastCount}</dd>
                      </div>
                    ) : null}
                  </dl>
                  <a className={hero.cta} href="#ruta-esperanza">
                    Preparar mi ruta <span aria-hidden="true">↓</span>
                  </a>
                </>
              ) : null}
            </div>
            {photos.length ? (
              <figure className={hero.gallery} data-count={photos.length}>
                <div className={hero.photos}>
                  {photos.map((photo, index) => (
                    <div className={hero.photo} key={photo.src}>
                      <Image
                        src={photo.src}
                        alt={photo.alt}
                        fill
                        loading="eager"
                        fetchPriority={index === 0 ? 'high' : undefined}
                        sizes={index === 0 ? `(min-width: 1100px) 300px, (min-width: 720px) 26vw, ${mobileTile}` : `(min-width: 1100px) 230px, (min-width: 720px) 20vw, ${mobileTile}`}
                      />
                      {photo.caption ? <span className={hero.caption} aria-hidden="true">{photo.caption}</span> : null}
                    </div>
                  ))}
                </div>
                {summary.credits.length ? (
                  <figcaption className={hero.credit}>
                    {summary.credits.length === 1 ? 'Fotografía' : 'Fotografías'}: {summary.credits.map(creditName).join(' · ')}
                  </figcaption>
                ) : null}
              </figure>
            ) : null}
          </div>
        </div>
      </header>

      <div id="ruta-esperanza" className={hero.anchor}>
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
