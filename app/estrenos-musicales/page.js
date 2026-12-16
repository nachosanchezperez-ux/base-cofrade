import { connection } from 'next/server'
import { redirect } from 'next/navigation'
import { getPublicPremieres } from '@/lib/supabase/public-premieres'
import { premiereYears, PREMIERE_PATH } from '@/lib/music-premieres'

export default async function PremiereArchive() {
  await connection()
  const years = premiereYears(await getPublicPremieres())
  redirect(PREMIERE_PATH + '/' + (years[0] || new Date().getFullYear()))
}
