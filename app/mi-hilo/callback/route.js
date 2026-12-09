import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { hiloAccountsEnabled } from '@/lib/hilo-account'

export async function GET(request) {
  const target = new URL('/mi-hilo', request.url)
  if (!hiloAccountsEnabled()) return NextResponse.redirect(target)
  const code = new URL(request.url).searchParams.get('code')
  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(target)
  }
  target.searchParams.set('error', 'enlace')
  return NextResponse.redirect(target)
}
