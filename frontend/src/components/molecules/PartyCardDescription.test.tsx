import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { getPartyCardDescription, PartyCardDescription } from './PartyCardDescription'

describe('descripción de tarjeta de partido', () => {
  it('usa la descripción cuando está disponible', () => {
    expect(getPartyCardDescription({
      shortDescription: 'Descripción documentada.',
      presidentLeader: 'Líder registrado',
    })).toBe('Descripción documentada.')
  })

  it('usa el texto neutro con el líder cuando no hay descripción', () => {
    const markup = renderToStaticMarkup(<PartyCardDescription party={{
      shortDescription: null,
      presidentLeader: 'Líder registrado',
    }} />)
    expect(markup).toContain('Partido político. Líder: Líder registrado.')
  })

  it('no afirma un líder cuando su dato es NULL', () => {
    expect(getPartyCardDescription({
      shortDescription: null,
      presidentLeader: null,
    })).toBe('Partido político.')
  })
})
