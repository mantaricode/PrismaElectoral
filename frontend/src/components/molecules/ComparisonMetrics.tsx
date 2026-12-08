import type { ComparisonParty } from '../../types'

export function ComparisonMetrics({ concretion }: { concretion: ComparisonParty['concretion'] }) {
  return <dl className="comparison-concretion">
    <dt>Propuestas con este tema principal<small>Cuenta las propuestas verificadas cuyo tema principal coincide.</small></dt>
    <dd>{concretion.proposalCount}</dd>
    <dt>Meta con cifra o fecha en la cita<small>La cita contiene una meta con cifra o fecha.</small></dt>
    <dd>{concretion.withMeta}</dd>
    <dt>Plazo en la cita<small>La cita contiene una referencia a plazo.</small></dt>
    <dd>{concretion.withDeadline}</dd>
    <dt>Presupuesto en la cita<small>La cita contiene una referencia a presupuesto.</small></dt>
    <dd>{concretion.withBudget}</dd>
    <dt>Con indicadores registrados<small>Cuenta los indicadores asociados a estas propuestas.</small></dt>
    <dd>{concretion.withIndicators}</dd>
  </dl>
}
