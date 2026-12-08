import type { PartySummary } from '../../types'

export function getPartyCardDescription(party: Pick<PartySummary, 'shortDescription' | 'presidentLeader'>) {
  if (party.shortDescription !== null) return party.shortDescription
  return party.presidentLeader
    ? `Partido político. Líder: ${party.presidentLeader}.`
    : 'Partido político.'
}

export function PartyCardDescription({
  party,
}: {
  party: Pick<PartySummary, 'shortDescription' | 'presidentLeader'>
}) {
  return <p>{getPartyCardDescription(party)}</p>
}
