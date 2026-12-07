// Public accounts are a preview-only pilot. Production stays unchanged.
export function hiloAccountsEnabled(env = process.env) {
  return env.VERCEL_ENV === 'preview' && env.PUBLIC_HILO_ACCOUNTS_ENABLED === 'true'
}
