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

    expect(markup).toContain('Candidatos, partidos y planes de gobierno')
    expect(markup).toContain('Partidos políticos')
    expect(markup).toContain('Planes de gobierno')
    expect(markup).toContain('exactamente dos partidos')
    expect(markup).toContain('documento y página, o al medio y fecha')
    expect(markup).toContain('Prisma Electoral es una plataforma educativa y neutral.')
    expect(markup).toContain('No recomienda por quién votar')
    expect(markup).toContain('Fuentes documentales')
    expect(markup).toContain('href="/como-funciona"')
    expect(markup).toContain('href="/fuentes"')
  })

  it('mantiene el logo y el contenido de navegación compartido en Inicio', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <Header />
      </MemoryRouter>,
    )

    expect(markup).toContain('<span class="brand-mark" aria-hidden="true">P</span>')
    expect(markup).toContain('Inicio')
    expect(markup).toContain('Candidatos')
    expect(markup).toContain('Comparador')
    expect(markup).toContain('Fuentes')
    expect(markup).toContain('Partidos')
    expect(markup).toContain('Chat con IA')
    expect(markup).not.toContain('¿Cómo funciona?')
  })

  it('usa la misma navegación dentro y fuera de Inicio', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/partidos']}>
        <Header />
      </MemoryRouter>,
    )

    expect(markup).toContain('<span class="brand-mark" aria-hidden="true">P</span>')
    expect(markup).toContain('Comparador')
    expect(markup).toContain('Fuentes')
    expect(markup).toContain('Partidos')
    expect(markup).toContain('Chat con IA')
    expect(markup).not.toContain('¿Cómo funciona?')
  })
})
