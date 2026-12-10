import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CandidatePhoto } from './atoms/CandidatePhoto'
import { CandidateStatusLabel } from './atoms/CandidateStatusLabel'
import { trajectoryEndLabel } from '../utils/candidateHistory'

describe('candidate display components', () => {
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
})
