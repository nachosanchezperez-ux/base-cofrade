import 'server-only'

import { getPanelUser } from '@/lib/panel/auth'

// Acciones del Panel que también se llaman desde la web pública
// (#igualas-foto-front, #igualas-edicion-rapida): sin sesión válida no se
// redirige a ninguna parte; se devuelve un aviso que la hoja enseña.
export const EDITOR_ROLES = new Set(['admin', 'editor'])

export async function panelEditor({ editing = true } = {}) {
  const user = await getPanelUser()
  if (!user) return { error: 'Tu sesión del Panel ha caducado. Vuelve a iniciarla y recarga la página.', needsLogin: true }
  if (editing && !EDITOR_ROLES.has(user.role)) return { error: 'Tu perfil del Panel puede consultar, pero no editar.' }
  return { user, canEdit: EDITOR_ROLES.has(user.role) }
}
