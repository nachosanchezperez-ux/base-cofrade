// Public accounts are an isolated preview-only pilot. Production stays unchanged.
export function hiloAccountsEnabled(env = process.env) {
  if (env.VERCEL_ENV !== 'preview' || env.PUBLIC_HILO_ACCOUNTS_ENABLED !== 'true') return false
  const testRef = env.HILO_ACCOUNT_TEST_PROJECT_REF
  if (!testRef || testRef === 'kcevwkucqzcyrqaimyhl' || !/^[a-z0-9]{20}$/.test(testRef)) return false
  try {
    const api = new URL(env.NEXT_PUBLIC_SUPABASE_URL)
    return api.protocol === 'https:' && api.hostname === testRef + '.supabase.co' && !api.username && !api.password
  } catch { return false }
}
