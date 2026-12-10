import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CandidatePhoto } from './atoms/CandidatePhoto'
import { CandidateStatusLabel } from './atoms/CandidateStatusLabel'
import { OrganizationMemberCard } from '../pages/PartiesPage'
import { trajectoryEndLabel } from '../utils/candidateHistory'
import { filterCandidates, paginateItems } from '../utils/candidateCatalog'
import type { CandidateSummary, OrganizationMember } from '../types'

const organizationMember: OrganizationMember = {
  candidateId: 7,
  name: 'Persona de prueba',
  photoUrl: 'https://example.test/persona.jpg',
  cargo: 'SENADOR',
  estadoInscripcion: 'INSCRITA',
  listNumber: 1,
  externalBiographyUrl: 'https://example.test/hoja-de-vida',
  district: { id: 2, name: 'Amazonas' },
}

function candidate(
  id: number,
  name: string,
  partyId: number,
  partyName: string,
  cargo: CandidateSummary['cargo'],
): CandidateSummary {
  return {
    id,
    name,
    photoUrl: null,
    cargo,
    estadoInscripcion: 'INSCRITA',
    party: { id: partyId, name: partyName, siglas: null, logoUrl: null },
  }
}

describe('candidate display components', () => {
  it('shows only the photo, name, role, district, and external biography link on party organization cards', () => {
    const markup = renderToStaticMarkup(
      <OrganizationMemberCard member={organizationMember} cargoLabel="Senador" />,
    )

    expect(markup).toContain('Foto de Persona de prueba')
    expect(markup).toContain('>Persona de prueba</h3>')
    expect(markup).toContain('>Senador</p>')
    expect(markup).toContain('Distrito: Amazonas')
    expect(markup).toContain('href="https://example.test/hoja-de-vida"')
    expect(markup).toContain('Hoja de vida externa')
    expect(markup).not.toContain('Número de lista')
    expect(markup).not.toContain('Sin información registrada')
  })

  it('does not show a placeholder when no external biography URL is recorded', () => {
    const markup = renderToStaticMarkup(
      <OrganizationMemberCard
        member={{ ...organizationMember, externalBiographyUrl: null }}
        cargoLabel="Senador"
      />,
    )

    expect(markup).not.toContain('<a ')
    expect(markup).not.toContain('Sin información registrada')
  })

  it('uses a no-referrer policy for candidate photos and initials when no photo is available', () => {
    const withPhoto = renderToStaticMarkup(
      <CandidatePhoto name="César Arturo Fernández Bazán" photoUrl="https://mpesije.jne.gob.pe/foto.jpg" />,
    )
    const withoutPhoto = renderToStaticMarkup(
      <CandidatePhoto name="César Arturo Fernández Bazán" photoUrl={null} />,
    )

    expect(withPhoto).toContain('referrerPolicy="no-referrer"')
    expect(withoutPhoto).toContain('Foto no disponible de César Arturo Fernández Bazán')
    expect(withoutPhoto).toContain('>CB</span>')
  })

  it.each([
    ['INSCRITA', 'Inscrita'],
    ['EN_TRAMITE', 'En trámite'],
    ['EXCLUIDA', 'Excluida'],
    ['RETIRADA', 'Retirada'],
    ['NO_VERIFICADA', 'No verificada'],
  ] as const)('shows the %s inscription status as %s', (status, label) => {
    const markup = renderToStaticMarkup(<CandidateStatusLabel status={status} />)

    expect(markup).toContain(`Estado de inscripción: ${label}`)
    expect(markup).toContain(`>${label}</span>`)
  })

  it('uses current-status wording only when the trajectory note explicitly says so', () => {
    expect(trajectoryEndLabel(null, 'Hasta la actualidad')).toBe('Hasta la actualidad')
    expect(trajectoryEndLabel(null, 'Sin fecha informada')).toBe('Sin fecha de fin registrada')
    expect(trajectoryEndLabel(2025, 'Hasta la actualidad')).toBe(2025)
  })

  it('filters candidates by accent-insensitive name, party, and presidential role', () => {
    const candidates = [
      candidate(1, 'César Fernández', 10, 'Partido Norte', 'PRESIDENTE'),
      candidate(2, 'Ana Pérez', 10, 'Partido Norte', 'VICEPRESIDENTE_1'),
      candidate(3, 'Ana Pérez', 20, 'Partido Sur', 'VICEPRESIDENTE_2'),
    ]

    expect(filterCandidates(candidates, {
      search: 'cesar',
      partyId: 10,
      cargo: 'PRESIDENTE',
    }).map(({ id }) => id)).toEqual([1])
    expect(filterCandidates(candidates, {
      search: '',
      partyId: 10,
      cargo: 'VICEPRESIDENTE_1',
    }).map(({ id }) => id)).toEqual([2])
  })

  it('paginates candidate cards in fixed-size pages', () => {
    const items = Array.from({ length: 13 }, (_, index) => index)

    expect(paginateItems(items, 1, 12)).toHaveLength(12)
    expect(paginateItems(items, 2, 12)).toEqual([12])
  })
})
