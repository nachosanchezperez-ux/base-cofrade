import Link from 'next/link'
import { contributionReadiness } from '@/lib/contributions/security'
import { contributeHref } from '@/lib/contributions/prefill'
import styles from './ContributeToEntity.module.css'

// Cierre de ficha: invita a la propia entidad (o a quien tenga el dato) a
// corregir o completar. Todo pasa por revisión en el Panel; nada cambia solo.
// rel=nofollow: las variantes con parámetros de /colabora no deben rastrearse.
export default function ContributeToEntity({ path, name, entityLabel = 'esta entidad' }) {
  if (!contributionReadiness().enabled) return null
  return (
    <aside className={`shell ${styles.contribute}`} aria-label="Aportar o corregir información" data-hilo-section="contribute">
      <p>
        <strong>¿Eres de {entityLabel} o tienes un dato?</strong>{' '}
        Cultos, horarios, web y redes, estrenos o fotos: lo revisamos antes de publicarlo.
      </p>
      <span className={styles.actions}>
        <Link href={contributeHref({ path, name, type: 'new_record' })} rel="nofollow" prefetch={false} data-hilo-event="contribute_open" data-hilo-scope="new_record">Aportar información</Link>
        <Link href={contributeHref({ path, name })} rel="nofollow" prefetch={false} data-hilo-event="contribute_open" data-hilo-scope="correction">Corregir un dato</Link>
      </span>
    </aside>
  )
}
