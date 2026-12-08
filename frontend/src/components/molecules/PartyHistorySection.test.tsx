import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { PartyDetail } from '../../types'
import { PartyDetailHeading } from './PartyDetailHeading'
import { PartyHistorySection } from './PartyHistorySection'

const party: PartyDetail = {
  id: 1,
  name: 'Partido de prueba',
  acronym: null,
  presidentLeader: 'Líder de prueba',
  shortDescription: 'Descripción de prueba',
  logoUrl: null,
  foundingDate: '2022-06-08',
  headquarters: 'Lima',
  affiliateCount: 123,
  history: {
    origin: 'Origen de prueba',
    trajectory: 'Trayectoria de prueba',
    scenario2026: 'Escenario de prueba',
  },
  ideology: {
    summary: 'Síntesis de prueba',
    position: 'Centro',
    source: null,
    labels: [
      { order: 1, label: 'Etiqueta uno' },
      { order: 2, label: 'Etiqueta dos' },
    ],
  },
  directors: [],
  sources: [],
}

describe('sección de historia e ideología de partidos', () => {
  it('omite la sigla ausente en la cabecera en lugar de mostrar un error rojo', () => {
    const markup = renderToStaticMarkup(<PartyDetailHeading party={party} />)

    expect(markup).toContain('<h1>Partido de prueba</h1>')
    expect(markup).not.toContain('Sin información registrada')
    expect(markup).not.toContain('eyebrow')
  })

  it('ordena los datos generales, descripción e ideología, y los tres hitos', () => {
    const markup = renderToStaticMarkup(<PartyHistorySection party={party} />)

    const headings = [
      'Datos generales',
      'Descripción e Ideología',
      'Historia del partido',
    ]
    expect(headings.map((heading) => markup.indexOf(heading))).toEqual(
      [...headings.map((heading) => markup.indexOf(heading))].sort((a, b) => a - b),
    )
    expect(markup.indexOf('Liderazgo registrado')).toBeLessThan(markup.indexOf('Fecha de fundación'))
    expect(markup.indexOf('Fecha de fundación')).toBeLessThan(markup.indexOf('Sede principal'))
    expect(markup.indexOf('Sede principal')).toBeLessThan(markup.indexOf('Posición registrada'))
    expect(markup.indexOf('Origen')).toBeLessThan(markup.indexOf('Trayectoria'))
    expect(markup.indexOf('Trayectoria')).toBeLessThan(markup.indexOf('Escenario 2026'))
    expect(markup).not.toContain('Afiliación registrada')
  })

  it('muestra las etiquetas como badges compactas y un mensaje neutro si no existen', () => {
    const withLabels = renderToStaticMarkup(<PartyHistorySection party={party} />)
    expect(withLabels).toContain('class="party-ideology-badges"')
    expect(withLabels).toContain('class="party-ideology-badge"')
    expect(withLabels).toContain('Etiqueta uno')
    expect(withLabels).not.toContain('<ul')

    const withoutLabels = renderToStaticMarkup(<PartyHistorySection party={{
      ...party,
      ideology: { ...party.ideology, labels: [] },
    }} />)
    expect(withoutLabels).toContain('Sin etiquetas registradas')
  })
})
