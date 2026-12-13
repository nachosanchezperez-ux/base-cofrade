import styles from './HiloInstagramLink.module.css';

export default function HiloInstagramLink({ placement = 'footer' }) {
  return (
    <a className={styles.profile} data-placement={placement} href="https://www.instagram.com/hilocofrade/" target="_blank" rel="noopener noreferrer" aria-label="Instagram de Hilo Cofrade (@hilocofrade, se abre en una pestaña nueva)">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" focusable="false">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.7" r="1" fill="currentColor" stroke="none" />
      </svg>
      <span>Instagram <span className={styles.handle}>@hilocofrade</span></span>
    </a>
  );
}
