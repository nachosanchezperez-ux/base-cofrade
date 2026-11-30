'use client';

import { useState } from 'react';
import styles from './HomeMarchPlayer.module.css';

function spotifyTrackIdFromUrl(url = '') {
  const match = String(url).match(/open\.spotify\.com\/(?:intl-[^/]+\/)?track\/([A-Za-z0-9]+)/i);
  return match?.[1] || '';
}

export default function HomeMarchPlayer({ videoId, listenUrl, title, variant = 'default' }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const spotifyTrackId = spotifyTrackIdFromUrl(listenUrl);
  const canEmbed = Boolean(videoId || spotifyTrackId);
  const rootClass = `${styles.root} ${variant === 'inverse' || variant === 'hero' ? styles.inverse : ''} ${variant === 'hero' ? styles.hero : ''}`;

  if (!videoId && !listenUrl) return null;

  if (!canEmbed) {
    return (
      <div className={rootClass}>
        <a className={styles.listenButton} href={listenUrl} target="_blank" rel="noopener noreferrer">
          Escuchar en la plataforma ↗
        </a>
      </div>
    );
  }

  if (!isPlaying && variant === 'hero') {
    // Portada v2: botón grande de reproducir; el reproductor externo no se carga
    // hasta pulsarlo (fachada: nada de YouTube ni Spotify en la carga inicial).
    return (
      <button className={styles.heroButton} type="button" onClick={() => setIsPlaying(true)} aria-label={`Escuchar ${title}`}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
      </button>
    );
  }

  if (!isPlaying) {
    return (
      <div className={rootClass}>
        <button className={styles.listenButton} type="button" onClick={() => setIsPlaying(true)}>
          <span aria-hidden="true">▶</span>
          Escuchar aquí
        </button>
      </div>
    );
  }

  const embedUrl = videoId
    ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`
    : `https://open.spotify.com/embed/track/${encodeURIComponent(spotifyTrackId)}?utm_source=generator`;

  return (
    <div className={`${rootClass} ${styles.playing}`}>
      <div className={`${styles.playerFrame} ${spotifyTrackId && !videoId ? styles.spotifyFrame : ''}`}>
        <iframe
          src={embedUrl}
          title={`Escuchar ${title} en Hilo Cofrade`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <div className={styles.playerFooter}>
        <span>Reproductor en Hilo Cofrade</span>
        <button type="button" onClick={() => setIsPlaying(false)}>Cerrar</button>
      </div>
    </div>
  );
}
