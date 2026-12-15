'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { activeTab, showTabBar, TAB_ITEMS } from '@/lib/tab-bar'
import styles from './HiloTabBar.module.css'

// Barra inferior fija en móvil, como la de una aplicación. En las páginas que ya
// tienen su propia barra inferior (capítulos de la ficha de Hermandad) se aparta.
// El buscador global sigue en la lupa de la cabecera (components/GlobalHiloSearch.js).

const ICONS = {
  inicio: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1z" />,
  agenda: (
    <>
      <rect x="4" y="5.5" width="16" height="15" rx="2.5" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  // Cruz de guía: la Semana Santa y sus Hermandades.
  'semana-santa': <path d="M12 3v18M7.5 8.5h9M9 21h6" />,
  // Corchea: bandas, marchas y crucetas.
  musica: (
    <>
      <path d="M9.5 17.5V5.5l9-2v12" />
      <circle cx="7" cy="17.5" r="2.5" />
      <circle cx="16" cy="15.5" r="2.5" />
    </>
  ),
  // Estrella: lo que no pasa todos los años.
  // Mi Hilo: la estrella de seguir (antes, Extraordinarias).
  'mi-hilo': <path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" />,
}

function TabIcon({ name }) {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  )
}

export default function HiloTabBar() {
  const pathname = usePathname()
  if (!showTabBar(pathname)) return null
  const current = activeTab(pathname)

  return (
    <nav className={styles.bar} aria-label="Barra de navegación" data-hilo-tabbar>
      <ul className={styles.list}>
        {TAB_ITEMS.map((item) => (
          <li key={item.key}>
            <Link
              className={`${styles.tab} ${current === item.key ? styles.active : ''}`}
              href={item.href}
              aria-current={current === item.key ? 'page' : undefined}
            >
              <TabIcon name={item.key} />
              <span>{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
