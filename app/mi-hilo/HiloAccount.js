'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { ACCOUNT_STREAK_KEY, readAccountProgress, restoreAccountProgress, validAccountStreak } from '@/lib/hilo-account-progress'

export default function HiloAccount() {
  const [supabase] = useState(() => createClient())
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [alias, setAlias] = useState('')

  useEffect(() => {
    let active = true
    async function initialize() {
      const { data } = await supabase.auth.getUser()
      if (!active) return
      const current = data?.user || null
      setUser(current)
      if (current) {
        const { data: profile } = await supabase.from('hilo_player_profiles').select('alias').eq('user_id', current.id).maybeSingle()
        if (active) setAlias(profile?.alias || '')
      }
      if (active) setLoading(false)
    }
    initialize().catch(() => {
      if (active) { setMessage('No hemos podido comprobar tu sesión.'); setLoading(false) }
    })
    return () => { active = false }
  }, [supabase])

  async function login(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin + '/mi-hilo/callback' },
      })
      setMessage(error ? 'No hemos podido enviar el enlace. Inténtalo más tarde.' : 'Si el correo es válido, recibirás un enlace para acceder. Abre el enlace en este navegador.')
    } catch { setMessage('No hemos podido enviar el enlace.') }
    finally { setBusy(false) }
  }

  async function sync() {
    if (!user || busy) return
    setBusy(true)
    try {
      const { data: current } = await supabase.auth.getUser()
      if (current?.user?.id !== user.id) throw Error('session')
      const local = readAccountProgress(window.localStorage)
      // Preserve the first saved copy. Competitive scores will require a separate
      // server-authoritative game flow; these are personal backups only.
      if (local.length) {
        const { error } = await supabase.from('hilo_game_progress').upsert(local.map(row => ({ ...row, user_id: user.id })), { onConflict: 'user_id,challenge_id', ignoreDuplicates: true })
        if (error) throw error
      }
      const rows = []
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from('hilo_game_progress').select('challenge_id,day_key,mode,progress').eq('user_id', user.id).order('challenge_id').range(offset, offset + 499)
        if (error) throw error
        rows.push(...(data || []))
        if ((data || []).length < 500) break
      }
      const restored = restoreAccountProgress(window.localStorage, rows)
      const { data: profile, error: profileError } = await supabase.from('hilo_player_profiles').select('streak').eq('user_id', user.id).maybeSingle()
      if (profileError) throw profileError
      let localStreak = null
      try { localStreak = JSON.parse(window.localStorage.getItem(ACCOUNT_STREAK_KEY) || 'null') } catch {}
      const remoteStreak = profile?.streak
      const streaks = [localStreak, remoteStreak].filter(s => validAccountStreak(s))
      const newest = streaks.sort((a,b) => b.date.localeCompare(a.date))[0]
      // Archived games never fabricate new streak days. Keep the original
      // recorded streak, and do not infer a streak from archive completion.
      const streak = newest ? { ...newest, best: Math.max(...streaks.map(s => s.best)) } : null
      const { error: saveError } = await supabase.from('hilo_player_profiles').upsert({ user_id: user.id, alias: alias.trim() || null, streak }, { onConflict: 'user_id' })
      if (saveError) throw saveError
      if (streak) window.localStorage.setItem(ACCOUNT_STREAK_KEY, JSON.stringify(streak))
      setMessage('Sincronización completada. ' + restored + ' partidas recuperadas; las partidas locales se conservan.')
    } catch { setMessage('No se pudo completar la sincronización. Tus partidas locales siguen guardadas.') }
    finally { setBusy(false) }
  }

  async function logout() {
    await supabase.auth.signOut()
    setUser(null)
    setAlias('')
    setMessage('Sesión cerrada. Las partidas locales siguen en este navegador.')
  }

  if (loading) return <p role="status">Comprobando sesión…</p>
  return <section aria-label="Cuenta de Mi Hilo">
    {message && <p role="status" aria-live="polite">{message}</p>}
    {!user ? <form onSubmit={login}>
      <label>Correo electrónico <input type="email" name="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label>
      <button type="submit" disabled={busy}>Enviarme un enlace de acceso</button>
      <p>No necesitas una cuenta para jugar. <Link href="/privacidad">Política de privacidad</Link>.</p>
    </form> : <>
      <p>Tu cuenta está conectada.</p>
      <label>Alias privado (opcional) <input value={alias} maxLength={40} onChange={e => setAlias(e.target.value)} /></label>
      <p>Sincroniza exclusivamente las partidas de este navegador que te pertenecen. Si el dispositivo es compartido, no sincronices partidas de otras personas.</p>
      <button type="button" onClick={sync} disabled={busy}>{busy ? 'Sincronizando…' : 'Guardar y recuperar partidas'}</button>
      <p><button type="button" onClick={logout} disabled={busy}>Cerrar sesión</button></p>
      <p><Link href="/juegos/el-hilo-escondido">Volver a jugar</Link></p>
    </>}
  </section>
}
