import type { PartySummary } from '../../types'

export function PartyDetailHeading({ party }: { party: PartySummary }) {
  return <header className="profile-header phase-profile-header">
    <div className="phase-card__portrait">
      {party.logoUrl ? <img src={party.logoUrl} alt={`Logo de ${party.name}`} /> : <span aria-hidden="true">Sin logo</span>}
    </div>
    <div>
      {party.acronym && <p className="eyebrow">{party.acronym}</p>}
      <h1>{party.name}</h1>
    </div>
  </header>
}
