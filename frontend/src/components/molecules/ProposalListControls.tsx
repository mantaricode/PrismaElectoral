export function ProposalListControls({
  visibleCount,
  totalCount,
  availableCount = totalCount,
  label = 'propuestas',
  onShowMore,
}: {
  visibleCount: number
  totalCount: number
  availableCount?: number
  label?: string
  onShowMore: () => void
}) {
  const shown = Math.min(visibleCount, availableCount)

  return <div className="phase-proposal-controls">
    <p className="phase-count" aria-live="polite">
      Mostrando {shown} de {totalCount} {label}
    </p>
    {shown < availableCount && <button
      className="phase-button phase-button--outline"
      type="button"
      onClick={onShowMore}
    >Mostrar más</button>}
  </div>
}
