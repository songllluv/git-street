import { useMemo } from 'react'
import { useStreet } from './store'
import { resolveDeveloper } from '../data/snapshot'
import type { Developer } from '../types'

/** Resolves any building id (curated or generated) to a Developer record. */
export function useResolvedDeveloper(id: number | null): Developer | null {
  const city = useStreet((s) => s.city)
  const curated = useStreet((s) => s.devs)
  return useMemo(() => resolveDeveloper(id, city, curated), [id, city, curated])
}
