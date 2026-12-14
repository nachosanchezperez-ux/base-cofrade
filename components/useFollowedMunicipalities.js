'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { trackEvent } from '@/lib/analytics/client'
import {
  followedMunicipalitiesServerSnapshot,
  followedMunicipalitiesSnapshot,
  subscribeFollowedMunicipalities,
  toggleFollowedMunicipality,
  writeFollowedMunicipalities,
} from '@/lib/followed-municipalities'

// Lista de «Mis localidades» (Mi Hilo). En el servidor y en el primer render es
// vacía: nada depende de ella para el SEO ni para el contenido indexable.
export default function useFollowedMunicipalities() {
  const followed = useSyncExternalStore(subscribeFollowedMunicipalities, followedMunicipalitiesSnapshot, followedMunicipalitiesServerSnapshot)

  const toggle = useCallback((municipality, context = '') => {
    const before = followedMunicipalitiesSnapshot()
    const isFollowing = before.some((item) => item.slug === municipality?.slug)
    writeFollowedMunicipalities(toggleFollowedMunicipality(before, municipality))
    trackEvent(isFollowing ? 'unfollow_municipality' : 'follow_municipality', {
      municipality: municipality?.name,
      placement: context,
    })
  }, [])

  return { followed, toggle }
}
