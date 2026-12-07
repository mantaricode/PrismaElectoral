import type { PropsWithChildren } from 'react'

export function ComparisonAvailability({
  loadedPlanCount,
  children,
}: PropsWithChildren<{ loadedPlanCount: number }>) {
  if (loadedPlanCount < 2) {
    return <p className="inline-notice" role="status">
      El comparador necesita al menos 2 partidos con plan cargado
    </p>
  }
  return children
}
