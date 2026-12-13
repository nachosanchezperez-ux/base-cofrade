'use client';

import Image from 'next/image';
import HiloInstagramLink from './HiloInstagramLink';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ANALYTICS_PREFERENCES_EVENT } from '@/lib/analytics/client';
import styles from './HiloFooter.module.css';

export default function HiloFooter() {
  const pathname = usePathname();
  if (pathname.startsWith('/panel')) return null;

  return (
    <footer className={styles.footer}>
      <div className={`shell ${styles.inner}`}>
        <div className={styles.brand}>
          <Image
            src="/brand/logo.svg"
            alt="Hilo Cofrade"
            width={680}
            height={270}
            className={styles.brandLogo}
          />
        </div>
        <HiloInstagramLink />
        <div className={styles.meta}>
          <nav aria-label="Información legal">
            <Link href="/colabora">Colabora</Link>
            <Link href="/aviso-legal">Aviso legal</Link>
            <Link href="/privacidad">Privacidad</Link>
            <Link href="/cookies">Cookies</Link>
            <button type="button" onClick={() => window.dispatchEvent(new Event(ANALYTICS_PREFERENCES_EVENT))}>Preferencias de cookies</button>
          </nav>
          <small>Proyecto creado por Nacho Sánchez · @desdeelarenal</small>
        </div>
      </div>
    </footer>
  );
}
