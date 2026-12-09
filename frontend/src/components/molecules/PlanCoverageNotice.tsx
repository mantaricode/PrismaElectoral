export function PlanCoverageNotice({
  loadedPlanCount,
  totalPartyCount,
}: {
  loadedPlanCount: number
  totalPartyCount: number
}) {
  return <p className="phase-plan-coverage" role="status">
    Planes de gobierno cargados: {loadedPlanCount} de {totalPartyCount} partidos
  </p>
}
