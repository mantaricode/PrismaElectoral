import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Header } from '../components/organisms/Header'
import { HomePage } from './HomePage'

describe('pantalla de inicio', () => {
  it('presenta accesos principales, neutralidad y pasos para usar la plataforma', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <Header />
        <HomePage />
      </MemoryRouter>,
    )

    expect(markup).toContain('Información electoral para una ciudadanía')
    expect(markup).toContain('Comparar candidatos')
    expect(markup).toContain('Prisma Electoral es una plataforma educativa y neutral.')
    expect(markup).toContain('No recomienda por quién votar')
    expect(markup).toContain('Verifica las fuentes')
    expect(markup).toContain('href="/como-funciona"')
    expect(markup).toContain('href="/fuentes"')
  })

  it('muestra en la navegación de inicio el enlace para explorar candidatos', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <Header />
      </MemoryRouter>,
    )

    expect(markup).toContain('Explorar candidatos')
    expect(markup).toContain('¿Cómo funciona?')
    expect(markup).not.toContain('Chat con IA')
  })

  it('conserva los enlaces de navegación en las demás páginas', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/partidos']}>
        <Header />
      </MemoryRouter>,
    )

    expect(markup).toContain('Partidos')
    expect(markup).toContain('Chat con IA')
    expect(markup).not.toContain('Explorar candidatos')
  })
})
