import { connection } from 'next/server'
import Link from 'next/link'
import { cuaresmaSeason } from '@/lib/cuaresma-season'
import CrewEventDirectory from '@/components/CrewEventDirectory'
import { compactCrewEventForClient } from '@/lib/crew-event-client'
import { crewDirectoryInitialView, madridDateKey } from '@/lib/crew-directory-view'
import AgendaCofradeNav from '@/components/AgendaCofradeNav'
import ContributeToEntity from '@/components/ContributeToEntity'
import JsonLd from '@/components/JsonLd'
import { breadcrumbJsonLd, collectionPageJsonLd, pageTitle } from '@/lib/seo'
import { getCrewEventDirectoryWithPhotos } from '@/lib/supabase/public-directory-cache'
import styles from './crew-events-page.module.css'
import introStyles from '@/components/CalendarIntro.module.css'
import { pluralWord } from '@/lib/plural'

export const revalidate = 300

function calendarTitle() {
  const year = cuaresmaSeason(madridDateKey())?.year || new Date().getFullYear()
  return `Igualás y ensayos de costaleros en Sevilla ${year}`
}
const description = 'Próximas igualás, ensayos, mudás y convocatorias de costaleros de las hermandades de Sevilla y su provincia, relacionadas con sus pasos y capataces.'

export async function generateMetadata() {
  const title = calendarTitle()
  return {
    title,
    description,
    alternates: { canonical: '/igualas-y-ensayos' },
    openGraph: { title: pageTitle(title), description, url: '/igualas-y-ensayos' },
    twitter: { card: 'summary_large_image', title: pageTitle(title), description },
  }
}

export default async function CrewEventsPage() {
  await connection()
  const title = calendarTitle()
  const events = await getCrewEventDirectoryWithPhotos()
  const upcoming = events.filter((item) => item.isUpcoming)
  const today = madridDateKey()
  const initialView = crewDirectoryInitialView(events.map(compactCrewEventForClient), { today })
  const brotherhoodCount = new Set(events.map((item) => item.brotherhoodId)).size
  const stepCount = new Set(events.flatMap((item) => item.steps.map((step) => step.id))).size
  const directoryJsonLd = collectionPageJsonLd({
    path: '/igualas-y-ensayos',
    name: title,
    description,
    items: events.map((event) => ({ name: event.title, path: event.detailHref })),
  })

  return (
    <section className={`section page-top ${styles.page} ${introStyles.compactPage}`}>
      <JsonLd data={breadcrumbJsonLd([
        { name: 'Inicio', path: '/' },
        { name: title, path: '/igualas-y-ensayos' },
      ])} />
      <JsonLd data={directoryJsonLd} />
      <div className="shell">
        <header className={`${styles.intro} ${introStyles.compactIntro}`}>
          <div><span className="eyebrow">Costaleros · Sevilla y provincia</span><h1>{title}</h1></div>
          <div>
            <p>Consulta las próximas igualás, ensayos y convocatorias de costaleros de Sevilla capital y provincia, con fechas, horarios, lugares, pasos y capataces.</p>
            <p className={introStyles.introStats}>
              <strong>{upcoming.length}</strong> {pluralWord(upcoming.length, 'próxima', 'próximas')} · <strong>{events.length}</strong> {pluralWord(events.length, 'documentada', 'documentadas')} · <strong>{brotherhoodCount}</strong> {pluralWord(brotherhoodCount, 'Hermandad', 'Hermandades')} · <strong>{stepCount}</strong> {pluralWord(stepCount, 'Paso', 'Pasos')}
            </p>
          </div>
        </header>
      </div>

      <AgendaCofradeNav activeSection="crew" />

      <div className="shell">
        {/* Carga progresiva (HC-MOBILE-AGENDA-01): solo lo que se ve al abrir y
            un resumen; el resto lo pide el navegador al filtrar o abrir un mes. */}
        <CrewEventDirectory events={initialView.events} summary={initialView.summary} dataUrl="/api/igualas-y-ensayos" today={today} />
        <ContributeToEntity
          className=""
          lead={<><strong>¿Falta una igualá o ha cambiado un ensayo?</strong> Envíanosla con el cartel o el enlace al anuncio y la sumamos al calendario.</>}
          actions={[{ label: 'Enviar una igualá o ensayo', category: 'igualas' }]}
        />

        <p><Link href="/agenda-cofrade/cuaresma">Consulta también el calendario de cultos de Cuaresma →</Link></p>
        <section className={styles.scope} aria-labelledby="que-incluye-calendario-costaleros">
          <span className="eyebrow">Alcance</span>
          <h2 id="que-incluye-calendario-costaleros">Qué recoge este calendario</h2>
          <p>Igualás, ensayos, mudás, retranqueos, desarmás, reuniones de cuadrilla y otros actos costaleros comunicados por las corporaciones o sus equipos de capataces.</p>
          <p>Las citas futuras aparecen primero y, una vez celebradas, permanecen disponibles en el histórico.</p>
          <p>Cada convocatoria se conserva como una ficha propia, con sus relaciones y Fuentes, para que el paso del tiempo no convierta la agenda en información perdida.</p>
        </section>
      </div>
    </section>
  )
}
