import { Link } from 'react-router-dom'

const highlights = [
  { icon: '♧', title: 'Conoce candidatos', text: 'Explora perfiles, propuestas y trayectoria.', href: '/candidatos' },
  { icon: '▤', title: 'Compara propuestas', text: 'Analiza coincidencias y diferencias por tema.', href: '/comparar' },
  { icon: '◌', title: 'Haz preguntas', text: 'Consulta información documentada con IA.', href: '/consultas' },
  { icon: '▣', title: 'Revisa las fuentes', text: 'Accede a documentos originales y verifica.', href: '/fuentes' },
]

const steps = [
  { title: 'Explora candidatos', text: 'Revisa perfiles, trayectoria y propuestas.' },
  { title: 'Selecciona y compara', text: 'Elige dos candidaturas y los temas que te interesan.' },
  { title: 'Obtén resultados', text: 'Consulta una comparación descriptiva y documentada.' },
  { title: 'Verifica las fuentes', text: 'Revisa los documentos originales.' },
]

export function HomePage() {
  return <main className="home-page">
    <section className="home-hero">
      <div className="hero-landmark" aria-hidden="true"><span className="peru-flag"><i /><b>✺</b><i /></span><div className="landmark-columns">PALACIO<br />DE GOBIERNO</div></div>
      <div className="hero-copy">
        <p className="eyebrow">INFORMACIÓN PÚBLICA PARA DECIDIR</p>
        <h1>Información electoral<br />para una ciudadanía<br /><em>más informada</em></h1>
        <p className="hero-description">Explora candidatos, compara propuestas y comprende sus planes de gobierno con el apoyo de inteligencia artificial, basada en fuentes verificables.</p>
        <div className="hero-actions">
          <Link className="button button--primary" to="/candidatos">Explorar candidatos <span aria-hidden="true">→</span></Link>
          <Link className="button button--secondary" to="/comparar"><span aria-hidden="true">⚖</span> Comparar candidatos</Link>
        </div>
      </div>
    </section>
    <section className="feature-strip" aria-label="Qué puedes hacer">
      {highlights.map((item) => <Link className="feature-card" to={item.href} key={item.title}><span className="feature-icon">{item.icon}</span><div><h2>{item.title}</h2><p>{item.text}</p></div></Link>)}
    </section>
    <section className="steps-section">
      <div className="section-heading"><h2>¿Cómo <em>funciona?</em></h2><p>En pocos pasos puedes explorar candidatos, comparar propuestas y obtener información con el apoyo de inteligencia artificial.</p></div>
      <div className="steps-grid">{steps.map((step, index) => <article className="step-card" key={step.title}><span className="step-number">{index + 1}</span><span className="step-icon">{['♧', '⌕', '▦', '▤'][index]}</span><div><h3>{step.title}</h3><p>{step.text}</p></div></article>)}</div>
    </section>
    <section className="values-banner"><div><p className="eyebrow">PRISMA ELECTORAL</p><h2>Una plataforma <em>educativa y neutral.</em></h2></div><div className="values-list"><span>♧ <b>Educación cívica</b></span><span>⬡ <b>Transparencia</b></span><span>◎ <b>Visión neutral</b></span></div></section>
  </main>
}
