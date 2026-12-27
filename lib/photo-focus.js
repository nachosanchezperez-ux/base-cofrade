// Punto de encuadre de una foto recortada (#pasos-encuadre): el punto, en % de
// ancho y alto, que siempre debe quedar a la vista cuando el hueco recorta la
// foto (cortejo 4:5, tarjetas 4:3, ficha…). Se guarda en entity_media
// (focus_x/focus_y y su versión móvil) y lo leen serializeCoverMedia y
// photoPosition. Puro: sirve en la hoja (navegador) y en las acciones.

export const DEFAULT_FOCUS = Object.freeze({ x: 50, y: 50 })

function clamp(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.round(Math.min(100, Math.max(0, number)) * 10) / 10
}

// null si no llega un punto válido (no se toca el encuadre guardado).
export function parseFocus(x, y) {
  if (x === '' || x == null || y === '' || y == null) return null
  const fx = clamp(x)
  const fy = clamp(y)
  return fx == null || fy == null ? null : { x: fx, y: fy }
}

// El mismo punto en escritorio y en móvil: el hueco cambia de forma, el punto
// que debe verse no.
export function focusColumns(focus) {
  const point = focus || DEFAULT_FOCUS
  return { focus_x: point.x, focus_y: point.y, mobile_focus_x: point.x, mobile_focus_y: point.y }
}

// Punto guardado de un vínculo de entity_media (manda el móvil si existe).
export function linkFocus(link = {}) {
  const x = clamp(link?.mobile_focus_x ?? link?.focus_x)
  const y = clamp(link?.mobile_focus_y ?? link?.focus_y)
  return x == null || y == null ? { ...DEFAULT_FOCUS } : { x, y }
}

export function focusPosition(focus) {
  const point = focus || DEFAULT_FOCUS
  return `${point.x}% ${point.y}%`
}

export function sameFocus(a, b) {
  return Math.round((a?.x ?? 50) * 10) === Math.round((b?.x ?? 50) * 10)
    && Math.round((a?.y ?? 50) * 10) === Math.round((b?.y ?? 50) * 10)
}

// Punto desde un toque sobre la foto entera (rectángulo de la foto en pantalla).
export function focusFromPoint({ clientX, clientY }, rect) {
  if (!rect?.width || !rect?.height) return { ...DEFAULT_FOCUS }
  return {
    x: clamp(((clientX - rect.left) / rect.width) * 100),
    y: clamp(((clientY - rect.top) / rect.height) * 100),
  }
}

// Flechas del teclado: 2 % por pulsación (10 % con mayúsculas).
export function nudgeFocus(focus, key, big = false) {
  const step = big ? 10 : 2
  const point = { ...(focus || DEFAULT_FOCUS) }
  if (key === 'ArrowLeft') point.x = clamp(point.x - step)
  else if (key === 'ArrowRight') point.x = clamp(point.x + step)
  else if (key === 'ArrowUp') point.y = clamp(point.y - step)
  else if (key === 'ArrowDown') point.y = clamp(point.y + step)
  else return null
  return point
}
