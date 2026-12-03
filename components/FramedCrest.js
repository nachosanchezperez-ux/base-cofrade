'use client'

// Escudo encuadrado por su silueta real.
//
// Los escudos llegan con proporciones (de 96×80 a 96×144) y márgenes
// transparentes o blancos muy distintos, así que con un simple «contain» unos
// se ven grandes y otros diminutos. Al cargar, se mide en un lienzo el recuadro
// que ocupa el dibujo (sin márgenes) y se escala para que ese recuadro encaje
// en la misma caja para todos: misma altura los verticales, misma anchura los
// horizontales, siempre centrados. Si no se puede medir (imagen de otro origen,
// error), se queda como estaba: contain en la caja.
import Image from 'next/image'
import { useState } from 'react'
import { frameFor, inkBox } from '@/lib/crest-frame'

const SAMPLE = 64 // lado máximo del lienzo de medida: rápido y suficiente

function measure(img) {
  const ratio = Math.min(1, SAMPLE / Math.max(img.naturalWidth, img.naturalHeight))
  const width = Math.max(1, Math.round(img.naturalWidth * ratio))
  const height = Math.max(1, Math.round(img.naturalHeight * ratio))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(img, 0, 0, width, height)
  return inkBox(context.getImageData(0, 0, width, height).data, width, height)
}

// `size`: caja exterior (px). `fill`: parte de la caja que ocupa el dibujo.
export default function FramedCrest({ src, size, fill = 0.94, className, style }) {
  const [frame, setFrame] = useState(null)
  const box = Math.round(size * fill)
  const svg = /\.svg(\?|$)/i.test(src)

  function onLoad(event) {
    const img = event.currentTarget
    try {
      const ink = measure(img)
      if (!ink) return
      // Coordenadas sobre la caja interior, centrada en la exterior.
      const next = frameFor({ naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, ink, box })
      const offset = (size - box) / 2
      setFrame({ ...next, left: next.left + offset, top: next.top + offset })
    } catch {
      // Lienzo bloqueado (otro origen): se queda en «contain».
    }
  }

  return <span
    className={className}
    style={{ position: 'relative', display: 'block', width: size, height: size, overflow: 'hidden', flex: 'none', ...style }}
    aria-hidden="true"
  >
    <Image
      src={src}
      alt=""
      // Un poco más de resolución: al quitar márgenes el dibujo se amplía.
      width={Math.round(size * 1.5)}
      height={Math.round(size * 1.5)}
      unoptimized={svg}
      onLoad={onLoad}
      style={frame
        ? { position: 'absolute', left: frame.left, top: frame.top, width: frame.width, height: frame.height, maxWidth: 'none' }
        : { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
    />
  </span>
}
