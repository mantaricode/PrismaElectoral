import { Link } from 'react-router-dom'

const steps = [
  { icon: '♧', title: 'Selecciona candidatos', text: 'Explora sus perfiles y elige hasta dos candidaturas para revisar su información.' },
  { icon: '⌕', title: 'Elige los temas', text: 'Selecciona los asuntos que te interesan, como educación, salud, economía o seguridad.' },
  { icon: '▦', title: 'Analiza la información', text: 'Consulta propuestas y comparaciones descriptivas vinculadas a documentos.' },
  { icon: '▤', title: 'Resuelve tus dudas', text: 'Haz preguntas sobre la información disponible y revisa las fuentes citadas.' },
]

export function HowItWorksPage() {
  return <main className="page-shell info-page">
    <section className="page-banner"><p className="eyebrow">CONOCE LA PLATAFORMA</p><h1>¿Cómo <em>funciona?</em></h1><p>Prisma Electoral te ayuda a informarte, comparar y analizar propuestas con fuentes oficiales.</p></section>
    <div className="section-heading"><h2>Sigue estos pasos</h2><p>Una guía sencilla para explorar información electoral documentada.</p></div>
    <section className="how-grid">{steps.map((step, index) => <article className="how-card" key={step.title}><span className="step-number">{index + 1}</span><span className="feature-icon">{step.icon}</span><h2>{step.title}</h2><p>{step.text}</p></article>)}</section>
    <section className="trust-panel"><span className="feature-icon">▤</span><div><h2>Información confiable y transparente</h2><p>El contenido se basa en fuentes públicas incorporadas al catálogo. Puedes revisar las referencias y consultar los documentos originales.</p></div><Link className="text-link" to="/fuentes">Conocer las fuentes →</Link></section>
    <div className="center-action"><Link className="button button--primary" to="/candidatos">Explorar candidatos →</Link><Link className="button button--secondary" to="/consultas">Hacer una consulta</Link></div>
  </main>
}
