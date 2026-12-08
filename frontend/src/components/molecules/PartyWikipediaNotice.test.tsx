import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PartyWikipediaNotice } from './PartyWikipediaNotice'

describe('nota de fuente de Wikipedia en fichas de partido', () => {
  it('muestra la advertencia de fuente terciaria', () => {
    expect(renderToStaticMarkup(<PartyWikipediaNotice />)).toContain(
      'Información tomada de Wikipedia, una fuente terciaria. Puede estar desactualizada.',
    )
  })
})
