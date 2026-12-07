import { Link } from 'react-router-dom'

const destinations = [
  { title: 'Candidatos', text: 'Consulta los perfiles de las fórmulas presidenciales.', href: '/candidatos' },
  { title: 'Partidos', text: 'Revisa organización, planes y listas parlamentarias.', href: '/partidos' },
  { title: 'Comparador', text: 'Consulta propuestas verificadas por tema.', href: '/comparar' },
  { title: 'Fuentes', text: 'Busca los documentos incorporados al directorio.', href: '/fuentes' },
]

export function HomePage() {
  return <main className="phase-home">
    <section className="phase-home-hero">
      <p className="eyebrow">SIMULACIÓN ACADÉMICA · ELECCIONES GENERALES DEL PERÚ 2026</p>
      <h1>Información sobre candidatos, partidos y planes de gobierno</h1>
      <p>Consulta datos asociados a sus fuentes. La IA ayuda a extraer y explicar información documentada; no recomienda votos.</p>
      <div className="phase-home-actions">
        <Link className="phase-button phase-button--primary" to="/candidatos">Consultar candidatos</Link>
        <Link className="phase-button phase-button--outline" to="/partidos">Consultar partidos</Link>
      </div>
    </section>
    <section className="phase-destination-grid" aria-label="Secciones de la plataforma">
      {destinations.map((item) => <Link className="phase-destination-card" to={item.href} key={item.title}>
        <h2>{item.title}</h2>
        <p>{item.text}</p>
        <span>Consultar</span>
      </Link>)}
      <Link className="phase-destination-card" to="/consultas">
        <h2>Chat con IA</h2>
        <p>Pregunta sobre información vinculada a las fuentes disponibles.</p>
        <span>Consultar</span>
      </Link>
    </section>
    <section className="phase-home-how">
      <h2>Cómo funciona</h2>
      <div className="phase-home-steps">
        <article><h3>1. Consulta</h3><p>Explora información sobre las fórmulas presidenciales y las organizaciones políticas.</p></article>
        <article><h3>2. Revisa</h3><p>Lee las propuestas por tema junto con su cita y página del plan.</p></article>
        <article><h3>3. Verifica</h3><p>Abre las fuentes para contrastar la información. La decisión de voto corresponde a cada persona.</p></article>
      </div>
      <Link className="phase-text-link" to="/como-funciona">Más sobre el funcionamiento</Link>
    </section>
  </main>
}
