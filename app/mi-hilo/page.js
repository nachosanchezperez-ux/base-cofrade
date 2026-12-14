import Link from 'next/link'
import { hiloAccountsEnabled } from '@/lib/hilo-account'
import HiloAccount from './HiloAccount'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Mi Hilo Cofrade', robots: { index: false, follow: false } }

export default async function MiHiloPage({ searchParams }) {
  const params = await searchParams
  return <section className="shell" style={{ maxWidth: 680, paddingBlock: '2rem 6rem' }}>
    <Link href="/juegos/el-hilo-escondido">← El hilo escondido</Link>
    <h1>Mi Hilo Cofrade</h1>
    <p>Guarda tus partidas y continúa desde otro dispositivo. Jugar seguirá siendo gratuito y no necesitas registrarte.</p>
    {params?.error === 'enlace' ? <p role="alert">El enlace ya no es válido. Solicita uno nuevo.</p> : null}
    {hiloAccountsEnabled() ? <HiloAccount /> : <p role="status">Las cuentas todavía no están abiertas al público.</p>}
  </section>
}
