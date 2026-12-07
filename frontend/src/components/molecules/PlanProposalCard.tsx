import type { PlanProposal } from '../../types'
import { VerificationLabel } from '../atoms/VerificationLabel'
import { PlanPdfLink } from './PlanPdfLink'

export function PlanProposalCard({
  proposal,
  planId,
}: {
  proposal: PlanProposal
  planId: number
}) {
  return <article className="proposal-card">
    <header className="proposal-card__header">
      <div>
        <p className="eyebrow">{proposal.topics.map((topic) => topic.name).join(' · ') || 'Tema no registrado'}</p>
        <h3>{proposal.title}</h3>
      </div>
      <VerificationLabel method={proposal.verificacion} />
    </header>
    <p>{proposal.summary}</p>
    {proposal.metaText && <p><strong>Meta:</strong> {proposal.metaText}</p>}
    {proposal.actions.length > 0 && <div>
      <h4>Acciones</h4>
      <ul>{proposal.actions.map((action) => <li key={action.id}>{action.description}</li>)}</ul>
    </div>}
    {proposal.indicators.length > 0 && <div>
      <h4>Indicadores</h4>
      <ul>{proposal.indicators.map((indicator) => <li key={indicator.id}>
        {indicator.name}{indicator.target ? `: ${indicator.target}` : ''}{indicator.targetYear ? ` (${indicator.targetYear})` : ''}
      </li>)}</ul>
    </div>}
    <details className="proposal-citation">
      <summary>Ver cita del plan</summary>
      <blockquote>{proposal.citation}</blockquote>
    </details>
    <PlanPdfLink planId={planId} page={proposal.pdfStartPage} />
  </article>
}
