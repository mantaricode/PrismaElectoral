import { planDocumentUrl } from '../../services/api'

export function PlanPdfLink({ planId, page }: { planId: number; page: number }) {
  return <a
    className="phase-button phase-button--outline pdf-link"
    href={planDocumentUrl(planId, page)}
    target="_blank"
    rel="noopener noreferrer"
  >
    Ver en PDF (pág. {page})
  </a>
}
