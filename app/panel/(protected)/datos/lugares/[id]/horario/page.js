import Link from 'next/link'
import { notFound } from 'next/navigation'
import TempleHoursEditor from '@/components/panel/TempleHoursEditor'
import { requirePanelUser } from '@/lib/panel/auth'
import { loadTempleHoursRecord } from '@/lib/panel/temple-hours'
import styles from '@/app/panel/panel.module.css'

export const metadata = { title: 'Visita el templo · Lugares · Panel' }

export default async function TempleHoursPage({ params, searchParams }) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, requirePanelUser()])
  const record = await loadTempleHoursRecord(id)
  if (!record) notFound()
  const canEdit = ['admin', 'editor'].includes(user.role)
  const { place, brotherhoods, schemaReady, holidayYears } = record

  return (
    <div className={styles.pageWrap}>
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>Visita el templo</span>
          <h1>{place.name}</h1>
          <p>
            {place.municipality?.name ? `${place.municipality.name} · ` : ''}
            Un único horario para este templo: lo ven {brotherhoods.length === 1 ? 'la Hermandad' : `las ${brotherhoods.length} Hermandades`} que tienen aquí su sede.
          </p>
        </div>
        <Link className={styles.secondaryButton} href="/panel/datos/lugares/horarios">← Todos los templos</Link>
      </header>

      {query?.saved ? <div className={styles.savedNotice} role="status">Horario guardado. Las fichas se actualizan en unos minutos.</div> : null}
      {!canEdit ? <div className={styles.readOnlyNotice}>Tu perfil puede consultar este horario, pero no modificarlo.</div> : null}
      {!schemaReady ? (
        <div className={styles.readOnlyNotice}>
          El horario por franjas aún no está activado en la base de datos (migración HC-TEMPLOS-01 pendiente). Por ahora solo se puede editar el texto publicado y la fecha de comprobación.
        </div>
      ) : null}

      {brotherhoods.length ? (
        <p className={styles.emptyText} style={{ marginTop: 0, marginBottom: 18 }}>
          Sede de:{' '}
          {brotherhoods.map((item, index) => (
            <span key={item.id}>
              {index ? ', ' : ''}
              <Link href={`/hermandades/${item.slug}#visita-el-templo`} target="_blank">{item.name}</Link>
            </span>
          ))}
        </p>
      ) : null}

      <TempleHoursEditor
        placeId={place.id}
        initialHours={place.opening_hours}
        initialText={place.opening_hours_text || ''}
        initialVerifiedAt={place.opening_hours_verified_at || ''}
        schemaReady={schemaReady}
        canEdit={canEdit}
        holidayYears={holidayYears}
      />
    </div>
  )
}
