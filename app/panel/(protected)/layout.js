import { Suspense } from 'react'
import MediaRightsGovernance from '@/components/panel/MediaRightsGovernance'
import PanelCommandPalette from '@/components/panel/PanelCommandPalette'
import PanelEditState from '@/components/panel/PanelEditState'
import PanelMetricNavigation from '@/components/panel/PanelMetricNavigation'
import PanelNav from '@/components/panel/PanelNav'
import PanelSaveToast from '@/components/panel/PanelSaveToast'
import { requirePanelUser } from '@/lib/panel/auth'
import { getEditorialPendingCount } from '@/lib/editorial/inbox-data'
import { INBOX_PATH } from '@/lib/editorial/inbox-labels'
import { createClient } from '@/lib/supabase/server'
import styles from '@/app/panel/panel.module.css'
import '@/app/panel/panel-ux.css'
import '@/app/panel/panel-mobile.css'

export const dynamic = 'force-dynamic'

export default async function ProtectedPanelLayout({ children }) {
  const user = await requirePanelUser()
  const canEdit = ['admin', 'editor'].includes(user.role)
  // HC-EDITORIAL-INBOX-01: contador de novedades pendientes. Lee solo los lotes
  // abiertos (y su resumen guardado); si falla, el Panel sigue sin contador.
  const editorial = canEdit
    ? await getEditorialPendingCount(await createClient()).catch(() => null)
    : null

  return (
    <div className={styles.panelShell} data-panel-shell>
      <PanelNav user={user} badges={editorial?.pending ? { [INBOX_PATH]: editorial.pending } : {}} />
      <div className={styles.panelMain} data-panel-main>
        <MediaRightsGovernance canEdit={canEdit} />
        {children}
      </div>
      <Suspense fallback={null}>
        <PanelCommandPalette canEdit={canEdit} role={user.role} />
        <PanelSaveToast />
        <PanelEditState />
        <PanelMetricNavigation />
      </Suspense>
    </div>
  )
}
