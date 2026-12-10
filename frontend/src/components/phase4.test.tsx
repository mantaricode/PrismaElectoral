import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EmptyState } from './atoms/EmptyState'
import { VerificationLabel } from './atoms/VerificationLabel'
import { ComparisonAvailability } from './molecules/ComparisonAvailability'
import { ComparisonMetrics } from './molecules/ComparisonMetrics'
import { ComparisonMethodNotes } from './molecules/ComparisonMethodNotes'
import { PlanPdfLink } from './molecules/PlanPdfLink'
import { PlanProposalCard } from './molecules/PlanProposalCard'
import { PlanCoverageNotice } from './molecules/PlanCoverageNotice'
import { ProposalListControls } from './molecules/ProposalListControls'
import { resolveApiBaseUrl } from '../services/api'
import {
  getProposalPageCount,
  getProposalsPage,
  nextProposalLimit,
  sortProposalsByPdfPage,
} from '../utils/proposals'
import type { PlanProposal } from '../types'

describe('componentes de la Fase 4', () => {
  it('muestra el estado vacío solicitado para candidatos', () => {
    const markup = renderToStaticMarkup(<EmptyState
      title="Aún no hay candidatos cargados"
      description="Los perfiles aparecerán aquí cuando se incorpore información al catálogo."
    />)

    expect(markup).toContain('Aún no hay candidatos cargados')
  })

  it('distingue la verificación automática de la revisión humana', () => {
    const automatic = renderToStaticMarkup(<VerificationLabel method="AUTOMATICA" />)
    const human = renderToStaticMarkup(<VerificationLabel method="HUMANA" />)

    expect(automatic).toContain('Verificada automáticamente contra el PDF')
    expect(human).toContain('Revisada por una persona')
  })

  it('indica que hace falta un segundo partido con plan cargado', () => {
    const markup = renderToStaticMarkup(
      <ComparisonAvailability loadedPlanCount={1}><button>Comparar</button></ComparisonAvailability>,
    )

    expect(markup).toContain('El comparador necesita al menos 2 partidos con plan cargado')
    expect(markup).not.toContain('Comparar')
  })

  it('muestra la cobertura de planes con los conteos recibidos', () => {
    const markup = renderToStaticMarkup(
      <PlanCoverageNotice loadedPlanCount={2} totalPartyCount={26} />,
    )

    expect(markup).toContain('Planes de gobierno cargados: 2 de 26 partidos')
  })

  it('muestra la propuesta sin la etiqueta de verificación automática', () => {
    const proposal: PlanProposal = {
      id: 1,
      title: 'Propuesta de prueba',
      summary: 'Resumen',
      citation: 'Cita, página 3',
      section: null,
      pdfStartPage: 3,
      metaText: null,
      hasMeta: false,
      hasDeadline: false,
      hasBudget: false,
      hasResponsible: false,
      verified: true,
      verificacion: 'AUTOMATICA',
      topics: [],
      actions: [],
      indicators: [],
    }
    const markup = renderToStaticMarkup(<PlanProposalCard proposal={proposal} planId={1} />)

    expect(markup).not.toContain('Verificada automáticamente contra el PDF')
  })

  it('muestra el total de propuestas y ofrece cargar más cuando quedan propuestas disponibles', () => {
    const markup = renderToStaticMarkup(
      <ProposalListControls
        visibleCount={10}
        totalCount={55}
        onShowMore={() => undefined}
      />,
    )

    expect(markup).toContain('Mostrando 10 de 55 propuestas')
    expect(markup).toContain('Mostrar más')
  })

  it('oculta Mostrar más cuando ya se muestran todas las propuestas disponibles', () => {
    const markup = renderToStaticMarkup(
      <ProposalListControls
        visibleCount={10}
        totalCount={12}
        availableCount={10}
        onShowMore={() => undefined}
      />,
    )

    expect(markup).toContain('Mostrando 10 de 12 propuestas')
    expect(markup).not.toContain('Mostrar más')
  })

  it('ordena propuestas por página PDF y avanza en lotes de diez', () => {
    const ordered = sortProposalsByPdfPage([
      { id: 3, pdfStartPage: 8 },
      { id: 2, pdfStartPage: 2 },
      { id: 1, pdfStartPage: 2 },
    ])

    expect(ordered.map(({ id }) => id)).toEqual([1, 2, 3])
    expect(nextProposalLimit(10, 55)).toBe(20)
    expect(nextProposalLimit(50, 55)).toBe(55)
  })

  it('divide las propuestas en páginas de diez y calcula el total de páginas', () => {
    const proposals = Array.from({ length: 495 }, (_, index) => index + 1)

    expect(getProposalPageCount(proposals.length)).toBe(50)
    expect(getProposalsPage(proposals, 1)).toEqual(proposals.slice(0, 10))
    expect(getProposalsPage(proposals, 2)).toEqual(proposals.slice(10, 20))
    expect(getProposalsPage(proposals, 50)).toEqual(proposals.slice(490))
  })

  it('explica qué miden las métricas de concreción', () => {
    const markup = renderToStaticMarkup(<ComparisonMetrics concretion={{
      proposalCount: 2,
      withMeta: 1,
      withDeadline: 1,
      withBudget: 0,
      withIndicators: 2,
    }} />)

    for (const text of [
      'Meta con cifra o fecha en la cita',
      'La cita contiene una meta con cifra o fecha.',
      'Plazo en la cita',
      'La cita contiene una referencia a plazo.',
      'Presupuesto en la cita',
      'La cita contiene una referencia a presupuesto.',
      'Con indicadores registrados',
      'Cuenta los indicadores asociados a estas propuestas.',
    ]) {
      expect(markup).toContain(text)
    }
  })

  it('muestra las dos notas fijas de alcance del comparador', () => {
    const markup = renderToStaticMarkup(<ComparisonMethodNotes />)

    expect(markup).toContain('El perfil cuenta lo que consta en la cita extraída automáticamente del PDF. No evalúa la calidad ni el cumplimiento de los planes, y en planes con tablas puede subestimar metas y plazos.')
    expect(markup).toContain('Propuestas extraídas automáticamente; puede haber propuestas del plan que no estén incluidas.')
  })

  it('abre el PDF del plan en otra pestaña en la página indicada', () => {
    const markup = renderToStaticMarkup(<PlanPdfLink planId={8} page={12} />)

    expect(markup).toContain('Ver en PDF (pág. 12)')
    expect(markup).toMatch(/href="[^"]*\/api\/documents\/planes\/8#page=12"/)
    expect(markup).toContain('target="_blank"')
    expect(markup).toContain('rel="noopener noreferrer"')
  })

  it('resuelve la base de API configurada o la ruta del proxy de Vite', () => {
    expect(resolveApiBaseUrl('https://api.example.test/')).toBe('https://api.example.test/api')
    expect(resolveApiBaseUrl(undefined)).toBe('/api')
  })
})
