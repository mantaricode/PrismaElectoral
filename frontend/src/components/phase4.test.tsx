import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EmptyState } from './atoms/EmptyState'
import { VerificationLabel } from './atoms/VerificationLabel'
import { ComparisonAvailability } from './molecules/ComparisonAvailability'
import { PlanPdfLink } from './molecules/PlanPdfLink'
import { resolveApiBaseUrl } from '../services/api'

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
