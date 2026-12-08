import Link from 'next/link'
import { contributionReadiness } from '@/lib/contributions/security'
import { contributeHref } from '@/lib/contributions/prefill'
import styles from './ContributeToEntity.module.css'

const DEFAULT_ACTIONS = [
  { label: 'Aportar información', type: 'new_record' },
  { label: 'Corregir un dato', category: 'correccion' },
  { label: 'Enviar fotos', category: 'documentos' },
]

// «Aporta información»: cierre de ficha, Agenda, Igualás o Música. Lleva a
// /colabora con la ficha ya elegida y, si se indica, la categoría abierta.
// Todo pasa por revisión en el Panel; nada cambia solo.
// rel=nofollow: las variantes con parámetros de /colabora no deben rastrearse.
export default function ContributeToEntity({
  path = '',
  name = '',
  entityLabel = 'esta entidad',
  lead = '',
  actions = DEFAULT_ACTIONS,
  className = 'shell',
}) {
  // En previews se enseña siempre (como el formulario) para poder revisarlo;
  // en producción, solo con el canal abierto.
  if (!contributionReadiness().enabled && process.env.VERCEL_ENV !== 'preview') return null
  return (
    <aside className={`${className} ${styles.contribute}`} aria-label="Aportar o corregir información" data-hilo-section="contribute">
      <p>
        {lead || (
          <>
            <strong>¿Eres de {entityLabel} o tienes un dato?</strong>{' '}
            Cultos, igualás, música, estrenos o fotos: lo revisamos antes de publicarlo.
          </>
        )}
      </p>
      <span className={styles.actions}>
        {actions.map((action) => (
          <Link
            key={action.label}
            href={contributeHref({ path, name, type: action.type, category: action.category })}
            rel="nofollow"
            prefetch={false}
            data-hilo-event="contribute_open"
            data-hilo-scope={action.category || action.type || 'general'}
          >
            {action.label}
          </Link>
        ))}
      </span>
    </aside>
  )
}
