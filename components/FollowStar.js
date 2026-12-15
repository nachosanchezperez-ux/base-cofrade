'use client'

import useFollowedBands from '@/components/useFollowedBands'
import useFollowedBrotherhoods from '@/components/useFollowedBrotherhoods'
import useFollowedMunicipalities from '@/components/useFollowedMunicipalities'
import styles from './FollowStar.module.css'

// Estrella de seguir en los directorios (Mi Hilo, HC-ESTABILIDAD-RECURRENCIA-02).
// Va fuera del enlace de la tarjeta y comparte almacén y eventos con los botones
// de las fichas: el estado es el mismo en el directorio, la ficha y Mi Hilo.
function Star({ filled }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path
        d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function StarButton({ active, name, onToggle, variant = 'corner', children }) {
  return (
    <button
      type="button"
      className={variant === 'pill' ? styles.pill : variant === 'inline' ? styles.inline : styles.corner}
      aria-pressed={active}
      aria-label={children ? undefined : `${active ? 'Dejar de seguir' : 'Seguir'} ${name}`}
      title={children ? undefined : (active ? 'Siguiendo · en Mi Hilo' : 'Seguir en Mi Hilo')}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onToggle()
      }}
    >
      <Star filled={active} />
      {children}
    </button>
  )
}

// variant 'inline': junto al nombre, dentro del flujo (rutas de besamanos).
export function FollowBrotherhoodStar({ slug, name, municipality = '', placement = 'directorio_hermandades', variant = 'corner' }) {
  const { followed, toggle } = useFollowedBrotherhoods()
  if (!slug) return null
  const active = followed.some((item) => item.slug === slug)
  return <StarButton active={active} name={name} variant={variant} onToggle={() => toggle({ slug, name, municipality }, placement)} />
}

export function FollowBandStar({ slug, name, municipality = '', placement = 'directorio_bandas' }) {
  const { followed, toggle } = useFollowedBands()
  if (!slug) return null
  const active = followed.some((item) => item.slug === slug)
  return <StarButton active={active} name={name} onToggle={() => toggle({ slug, name, municipality }, placement)} />
}

export function FollowMunicipalityPill({ slug, name, placement = 'directorio_localidad' }) {
  const { followed, toggle } = useFollowedMunicipalities()
  if (!slug) return null
  const active = followed.some((item) => item.slug === slug)
  return (
    <StarButton active={active} name={name} variant="pill" onToggle={() => toggle({ slug, name }, placement)}>
      <span>{active ? `Siguiendo ${name}` : `Seguir ${name}`}</span>
    </StarButton>
  )
}
