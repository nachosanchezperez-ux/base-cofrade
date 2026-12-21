'use client'

import { useEffect, useState } from 'react'
import FrontPhotoEdit from '@/components/FrontPhotoEdit'
import { hasPanelSessionCookie } from '@/lib/panel-session-cookie'
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client'
import { listHabitPhotoTargetsAction } from '@/app/panel/(protected)/hermandades/foto-habito-actions'
import styles from './FrontPendingHabitEdits.module.css'

const STATUS = { draft: 'Borrador', review: 'En revisión', published: 'Publicado' }

// Los hábitos no publicados se cargan exclusivamente tras comprobar la sesión.
// El público sigue recibiendo la ficha cacheada sin borradores ni huecos.
export default function FrontPendingHabitEdits({ brotherhoodId, renderedHabitIds = [] }) {
  const [targets, setTargets] = useState(null)
  const renderedKey = renderedHabitIds.join(',')
  useEffect(() => {
    if (!brotherhoodId || !hasPanelSessionCookie(document.cookie)) return
    let alive = true
    Promise.resolve()
      .then(() => createBrowserSupabaseClient().auth.getSession())
      .catch(() => null)
      .then(() => listHabitPhotoTargetsAction(brotherhoodId))
      .then((result) => {
        if (!alive || result?.error || !Array.isArray(result?.habits)) return
        const rendered = new Set(renderedKey.split(',').filter(Boolean))
        setTargets(result.habits.filter((habit) => !rendered.has(habit.id)))
      })
      .catch(() => null)
    return () => { alive = false }
  }, [brotherhoodId, renderedKey])
  if (!targets || (!targets.length && renderedKey)) return null

  const panelHref = `/panel/hermandades/${brotherhoodId}/habito`
  return (
    <section id={renderedKey ? 'tunica-pendiente' : 'tunica'} className={`shell ${styles.section}`} aria-labelledby="habit-private-title">
      <header className={styles.head}>
        <div><small>Solo edición</small><h2 id="habit-private-title">Hábitos pendientes de ilustración o publicación</h2></div>
        <a href={panelHref} rel="nofollow" data-analytics-skip-entity="true">Abrir panel →</a>
      </header>
      <p>Las imágenes se guardan en el hábito existente. Los borradores no se publican automáticamente.</p>
      {targets.length ? <div className={styles.cards}>
        {targets.map((habit) => (
          <article key={habit.id} className={styles.card}>
            <header><strong>{habit.name}</strong><small>{STATUS[habit.status] || 'Pendiente'}</small></header>
            {habit.image ? <figure className={styles.figure}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={habit.image} alt={habit.alt || habit.name} />
              <FrontPhotoEdit kind="habit" targetId={habit.id} targetName={habit.name} hasPhoto />
            </figure> : <FrontPhotoEdit kind="habit" targetId={habit.id} targetName={habit.name} placement="empty" />}
            <a className={styles.edit} href={`${panelHref}#habit-${habit.id}`} rel="nofollow" data-analytics-skip-entity="true">Editar descripción y estado →</a>
          </article>
        ))}
      </div> : <p>No hay un hábito registrado todavía. Puedes añadirlo desde el panel.</p>}
    </section>
  )
}
