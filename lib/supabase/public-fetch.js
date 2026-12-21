import 'server-only'

import { createPublicQueryFetch } from '@/lib/supabase/public-fetch-core'

const resilientPublicFetch = createPublicQueryFetch(globalThis.fetch.bind(globalThis), {
  onRetry: ({ attempt, method, reason, remainingMs }) => {
    console.warn('[Hilo Cofrade] Reintentando lectura pública de Supabase', {
      attempt,
      method,
      reason,
      remainingMs,
    })
  },
  onCircuitChange: ({ state, failures }) => {
    const log = state === 'open' ? console.error : console.warn
    log('[Hilo Cofrade] Cortacircuitos de lecturas públicas de Supabase', { state, failures })
  },
})

export function fetchWithPublicQueryTimeout(input, init = {}) {
  return resilientPublicFetch(input, init)
}
