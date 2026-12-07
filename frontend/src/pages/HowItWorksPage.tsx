import { Link } from 'react-router-dom'

export function HowItWorksPage() {
  return <main className="page-shell phase-page">
    <header className="page-heading">
      <p className="eyebrow">INFORMACIÓN Y MÉTODO</p>
      <h1>Cómo funciona</h1>
      <p>La plataforma organiza información pública sobre candidatos, organizaciones y planes de gobierno.</p>
    </header>
    <section className="phase-panel">
      <h2>Qué hace la IA</h2>
      <p>La IA apoya la extracción y explicación de información que aparece en las fuentes incorporadas. Las respuestas deben vincular sus afirmaciones con el documento y la página del plan, o con el medio y la fecha cuando se refieren a un caso.</p>
      <p>La herramienta no recomienda votos, no asigna puntajes y no ordena partidos.</p>
    </section>
    <section className="phase-panel">
      <h2>Cómo se verifican los datos</h2>
      <p>Las propuestas extraídas se contrastan automáticamente con el PDF mediante sus citas y páginas. Cada propuesta muestra el tipo de verificación registrado.</p>
      <p>La extracción puede no incluir todas las propuestas del plan; por eso se ofrece el documento para consulta directa.</p>
    </section>
    <section className="phase-panel">
      <h2>Límites de la información</h2>
      <p>La plataforma solo presenta datos incorporados al catálogo. Un campo vacío se muestra como información no registrada; no permite concluir que el dato o la propuesta no existan.</p>
      <p>Las fuentes pueden requerir lectura contextual y revisión adicional. La decisión de voto siempre corresponde a la persona usuaria.</p>
    </section>
    <Link className="phase-text-link" to="/fuentes">Consultar el directorio de fuentes</Link>
  </main>
}
