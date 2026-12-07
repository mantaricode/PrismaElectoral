import type { VerificationMethod } from '../../types'

export function VerificationLabel({ method }: { method: VerificationMethod }) {
  const label = method === 'AUTOMATICA'
    ? 'Verificada automáticamente contra el PDF'
    : method === 'HUMANA'
      ? 'Revisada por una persona'
      : 'Verificación no registrada'

  return <span className="verification-label">{label}</span>
}
