import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

const features = [
  {
    title: 'Conoce candidatos',
    description: 'Explora sus perfiles, trayectoria y propuestas.',
    href: '/candidatos',
    icon: 'people',
  },
  {
    title: 'Compara propuestas',
    description: 'Revisa propuestas de dos partidos por tema.',
    href: '/comparar',
    icon: 'document',
  },
  {
    title: 'Haz preguntas',
    description: 'Consulta con IA sobre la información disponible.',
    href: '/consultas',
    icon: 'chat',
  },
  {
    title: 'Revisa las fuentes',
    description: 'Accede a documentos y verifica la información.',
    href: '/fuentes',
    icon: 'source',
  },
] as const

const steps = [
  {
    title: 'Explora candidatos',
    description: 'Revisa perfiles y propuestas de las organizaciones políticas.',
    icon: 'people',
  },
  {
    title: 'Selecciona y compara',
    description: 'Elige dos partidos y uno o más temas de interés.',
    icon: 'search',
  },
  {
    title: 'Consulta información',
    description: 'La IA ayuda a encontrar y explicar datos documentados.',
    icon: 'spark',
  },
  {
    title: 'Verifica las fuentes',
    description: 'Consulta los documentos originales y sus citas.',
    icon: 'source',
  },
] as const

type HomeIconName = (typeof features)[number]['icon'] | (typeof steps)[number]['icon']

function HomeIcon({ name }: { name: HomeIconName }) {
  const iconPaths: Record<HomeIconName, ReactNode> = {
    people: <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="10" cy="7" r="4" />
      <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </>,
    document: <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M8 13h8M8 17h8" />
    </>,
    chat: <>
      <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" />
      <path d="M8 12h.01M12 12h.01M16 12h.01" />
    </>,
    source: <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      <path d="M8 7h8M8 11h8" />
    </>,
    search: <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>,
    spark: <>
      <path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3z" />
      <path d="m19 14 1.1 2.9L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.1L19 14z" />
    </>,
  }

  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {iconPaths[name]}
  </svg>
}

export function HomePage() {
  return <main className="home-page">
    <section className="home-hero" aria-labelledby="home-title">
      <div className="hero-copy">
        <p className="eyebrow">SIMULACIÓN ACADÉMICA · ELECCIONES GENERALES DEL PERÚ 2026</p>
        <h1 id="home-title">Información electoral para una ciudadanía <em>más informada</em></h1>
        <p className="hero-description">
          Prisma Electoral permite explorar candidatos, comparar propuestas y consultar planes de gobierno con apoyo de inteligencia artificial basada en fuentes.
        </p>
        <div className="hero-actions">
          <Link className="button button--primary" to="/candidatos">
            Explorar candidatos <span aria-hidden="true">→</span>
          </Link>
          <Link className="button button--secondary" to="/comparar">
            <span aria-hidden="true">⚖</span> Comparar candidatos
          </Link>
        </div>
      </div>
      <aside className="ai-support-card">
        <span className="ai-support-icon"><HomeIcon name="spark" /></span>
        <div>
          <h2>Con el apoyo de inteligencia artificial</h2>
          <p>Ayuda a consultar propuestas y comprender la información electoral de forma clara y neutral.</p>
        </div>
      </aside>
    </section>

    <section className="feature-strip" aria-label="Explora la plataforma">
      {features.map((feature) => <Link className="feature-card" to={feature.href} key={feature.title}>
        <span className="feature-icon"><HomeIcon name={feature.icon} /></span>
        <div>
          <h2>{feature.title}</h2>
          <p>{feature.description}</p>
        </div>
      </Link>)}
    </section>

    <aside className="trust-panel">
      <span className="trust-icon" aria-hidden="true">✓</span>
      <div>
        <h2>Prisma Electoral es una plataforma educativa y neutral.</h2>
        <p>No recomienda por quién votar, no calcula afinidades ni declara ganadores. Facilita el acceso a información pública documentada.</p>
      </div>
      <Link className="text-link" to="/como-funciona">Conoce más <span aria-hidden="true">→</span></Link>
    </aside>

    <section className="steps-section" aria-labelledby="how-it-works-title">
      <header className="section-heading">
        <h2 id="how-it-works-title">¿Cómo <em>funciona</em>?</h2>
        <p>En pocos pasos puedes explorar información, comparar propuestas y consultar sus fuentes.</p>
      </header>
      <div className="steps-grid">
        {steps.map((step, index) => <article className="step-card" key={step.title}>
          <span className="step-number">{index + 1}</span>
          <span className="step-icon"><HomeIcon name={step.icon} /></span>
          <div>
            <h3>{step.title}</h3>
            <p>{step.description}</p>
          </div>
        </article>)}
      </div>
    </section>

    <section className="values-banner">
      <div className="values-heading">
        <p className="eyebrow">INFORMACIÓN PARA TODAS LAS PERSONAS</p>
        <h2>Un espacio para fortalecer<br />la educación cívica</h2>
      </div>
      <p>Prisma Electoral promueve una ciudadanía informada y consciente mediante el acceso a información pública confiable y al análisis descriptivo de propuestas para los principales temas del país.</p>
    </section>
  </main>
}
