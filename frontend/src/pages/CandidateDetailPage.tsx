import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Notice } from '../components/atoms/Notice'
import { CandidatePhoto } from '../components/atoms/CandidatePhoto'
import { SourceList } from '../components/molecules/SourceList'
import { api } from '../services/api'
import type { CandidateProfile } from '../types'
import { trajectoryEndLabel } from '../utils/candidateHistory'

type CandidateTab = 'resumen' | 'trayectoria' | 'antecedentes'
const noInformation = 'Sin información registrada'

const caseStatusLabels: Record<string, string> = {
  DENUNCIA: 'Denuncia',
  INVESTIGACION: 'Investigación',
  ACUSACION: 'Acusación',
  SENTENCIA: 'Sentencia',
  ARCHIVO: 'Archivo',
  OTRO: 'Otro',
}

const cargoLabels: Record<CandidateProfile['cargo'], string> = {
  PRESIDENTE: 'Presidente',
  VICEPRESIDENTE_1: 'Primera vicepresidencia',
  VICEPRESIDENTE_2: 'Segunda vicepresidencia',
}

function CandidateField({ label, value }: { label: string; value: string | number | null }) {
  return <div className="candidate-field">
    <dt>{label}</dt>
    <dd>{value ?? noInformation}</dd>
  </div>
}

export function CandidateDetailPage() {
  const { id } = useParams()
  const candidateId = id && /^\d+$/.test(id) && Number(id) > 0 ? Number(id) : undefined
  const [result, setResult] = useState<{
    id: number
    candidate?: CandidateProfile
    error?: string
  } | null>(null)
  const [activeTab, setActiveTab] = useState<CandidateTab>('resumen')
  const matchingResult = result?.id === candidateId ? result : null
  const candidate = matchingResult?.candidate ?? null
  const error = matchingResult?.error

  useEffect(() => {
    if (candidateId === undefined) return
    const controller = new AbortController()
    api.candidate(candidateId, { signal: controller.signal })
      .then((data) => setResult({ id: candidateId, candidate: data }))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            id: candidateId,
            error: cause instanceof Error ? cause.message : 'No fue posible cargar el perfil.',
          })
        }
      })
    return () => controller.abort()
  }, [candidateId])

  if (candidateId === undefined) return <main className="page-shell"><Notice tone="error">El identificador del candidato no es válido.</Notice><Link to="/candidatos">Volver a candidatos</Link></main>
  if (error) return <main className="page-shell"><Notice tone="error">{error}</Notice><Link to="/candidatos">Volver a candidatos</Link></main>
  if (!candidate) return <main className="page-shell"><p className="loading" role="status">Cargando perfil…</p></main>

  const cv = candidate.hojaVida
  const curriculumFields = [
    ['Fecha de nacimiento', cv?.fechaNacimiento ?? null],
    ['Lugar de nacimiento', cv?.lugarNacimiento ?? null],
    ['Grado académico máximo', cv?.gradoAcademicoMaximo ?? null],
    ['Educación técnica', cv?.educacionTecnica ?? null],
    ['Estudios de posgrado', cv?.estudiosPosgrado ?? null],
    ['Año de declaración', cv?.anioDeclaracion ?? null],
    ['Ingresos totales', cv?.ingresosTotales ?? null],
    ['Ingresos públicos', cv?.ingresosPublicos ?? null],
    ['Ingresos privados', cv?.ingresosPrivados ?? null],
    ['Valor de inmuebles', cv?.valorInmuebles ?? null],
    ['Cantidad de inmuebles', cv?.cantidadInmuebles ?? null],
    ['Valor de muebles', cv?.valorMuebles ?? null],
    ['Cantidad de vehículos', cv?.cantidadVehiculos ?? null],
    ['Acciones en empresas', cv?.accionesEmpresas ?? null],
  ] as const

  return <main className="page-shell phase-page">
    <Link className="back-link" to="/candidatos">← Volver a candidatos</Link>
    <header className="profile-header phase-profile-header candidate-profile-header">
      <CandidatePhoto
        name={candidate.name}
        photoUrl={candidate.photoUrl}
        className="candidate-profile-photo"
      />
      <div>
        <p className="candidate-profile-role">{candidate.party.name} · {cargoLabels[candidate.cargo]}</p>
        <h1>{candidate.name}</h1>
      </div>
    </header>
    <section className="candidate-profile-layout">
      <aside className="candidate-party-card">
        <div className="phase-card__portrait">
          {candidate.party.logoUrl
            ? <img src={candidate.party.logoUrl} alt={`Logo de ${candidate.party.name}`} />
            : <span aria-hidden="true">Sin logo</span>}
        </div>
        <p className="eyebrow">PARTIDO</p>
        <h2>{candidate.party.name}</h2>
        <p>{candidate.party.siglas ?? noInformation}</p>
        <p>{candidate.party.description ?? noInformation}</p>
        <Link className="phase-text-link" to={`/partidos/${candidate.party.id}`}>Consultar partido</Link>
      </aside>
      <div className="candidate-profile-content">
        <div className="phase-tabs candidate-profile-tabs" role="tablist" aria-label="Secciones del perfil del candidato">
          {([
            ['resumen', 'Resumen / Hoja de vida'],
            ['trayectoria', 'Trayectoria'],
            ['antecedentes', 'Antecedentes y declaraciones'],
          ] as const).map(([tab, label]) => <button
            key={tab}
            id={`candidate-tab-${tab}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            aria-controls="candidate-tab-panel"
            className={activeTab === tab ? 'is-active' : ''}
            onClick={() => setActiveTab(tab)}
          >{label}</button>)}
        </div>
        <section id="candidate-tab-panel" className="phase-panel candidate-profile-panel" role="tabpanel" aria-labelledby={`candidate-tab-${activeTab}`}>
          {activeTab === 'resumen' && <>
            <h2>Hoja de vida</h2>
            <dl className="candidate-fields">
              {curriculumFields.map(([label, value]) => <CandidateField key={label} label={label} value={value} />)}
            </dl>
            {cv?.source && <><h3>Fuente de la hoja de vida</h3><SourceList sources={[cv.source]} /></>}
          </>}
          {activeTab === 'trayectoria' && <>
            <h2>Trayectoria</h2>
            {candidate.trayectoria.length === 0
              ? <p>{noInformation}</p>
              : <div className="candidate-record-list">{candidate.trayectoria.map((entry) => <article className="candidate-record" key={entry.id}>
                <p className="eyebrow">{entry.categoria}</p>
                <h3>{entry.cargoOPuesto}</h3>
                <p>{entry.institucion}</p>
                <p className="candidate-record-period">{entry.anioInicio ?? noInformation} – {trajectoryEndLabel(entry.anioFin, entry.nota)}</p>
                <p>{entry.nota ?? noInformation}</p>
              </article>)}</div>}
          </>}
          {activeTab === 'antecedentes' && <>
            <h2>Declaraciones</h2>
            {candidate.declaraciones
              ? <dl className="candidate-fields">
                <CandidateField label="Sentencias penales" value={candidate.declaraciones.sentenciasPenales} />
                <CandidateField label="Detalle de sentencias" value={candidate.declaraciones.detalleSentencias} />
                <CandidateField label="Obligaciones familiares" value={candidate.declaraciones.obligacionesFamiliares} />
                <CandidateField label="Detalle de obligaciones" value={candidate.declaraciones.detalleObligaciones} />
                <CandidateField label="Anotaciones del JEE" value={candidate.declaraciones.anotacionesJee} />
                <CandidateField label="Observaciones de patrimonio" value={candidate.declaraciones.observacionesPatrimonio} />
                <CandidateField label="Fecha de verificación" value={candidate.declaraciones.verificadoEn} />
              </dl>
              : <p>{noInformation}</p>}
            {candidate.declaraciones && <p className="candidate-declaration-note">Declarado por el candidato en su hoja de vida</p>}
            {candidate.declaraciones?.source && <SourceList sources={[candidate.declaraciones.source]} />}
            <h2>Casos vinculados</h2>
            {candidate.casos.length === 0
              ? <p>No hay casos vinculados verificados cargados.</p>
              : <div className="candidate-record-list">{candidate.casos.map((item) => <article className="candidate-record" key={item.id}>
                <header className="record-heading">
                  <h3>{item.titulo}</h3>
                  <span className="case-status">{caseStatusLabels[item.estadoCaso] ?? item.estadoCaso}</span>
                </header>
                <p>{item.resumen}</p>
                <p>{item.origen} · {item.fechaPublicacion ?? noInformation} · Verificado: {item.verificadoEn ?? noInformation}</p>
                <p><strong>Fuente:</strong> {item.source.name}</p>
                <a href={item.source.url} target="_blank" rel="noopener noreferrer">Consultar fuente ↗</a>
              </article>)}</div>}
            <h2>Videos y cobertura</h2>
            {candidate.videos.length === 0
              ? <p>{noInformation}</p>
              : <div className="candidate-record-list">{candidate.videos.map((video) => <article className="candidate-record" key={video.id}>
                <h3>{video.titulo}</h3>
                <p>{video.resumenContexto}</p>
                <p>{video.fechaPublicacion ?? noInformation} · {video.source.name}</p>
                <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeId)}`} target="_blank" rel="noopener noreferrer">Ver video ↗</a>
              </article>)}</div>}
          </>}
        </section>
      </div>
    </section>
  </main>
}
