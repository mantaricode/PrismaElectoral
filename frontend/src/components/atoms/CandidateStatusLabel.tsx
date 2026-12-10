import type { InscriptionStatus } from '../../types'

const labels: Record<InscriptionStatus, string> = {
  INSCRITA: 'Inscrita',
  EN_TRAMITE: 'En trámite',
  EXCLUIDA: 'Excluida',
  RETIRADA: 'Retirada',
  NO_VERIFICADA: 'No verificada',
}

export function CandidateStatusLabel({ status }: { status: InscriptionStatus }) {
  const label = labels[status]
  return <span className="candidate-status" aria-label={`Estado de inscripción: ${label}`}>{label}</span>
}
