import type { PartyDetail } from '../../types'

const noInformation = 'Sin información registrada'

function InfoField({ label, value }: { label: string; value: string | number | null }) {
  return <div className="party-field">
    <dt>{label}</dt>
    <dd>{value ?? noInformation}</dd>
  </div>
}

export function PartyHistorySection({ party }: { party: PartyDetail }) {
  return <div className="party-history-content">
    <section className="party-history-block" aria-labelledby="party-general-heading">
      <h3 id="party-general-heading">Datos generales</h3>
      <dl className="party-fields">
        <InfoField label="Liderazgo registrado" value={party.presidentLeader} />
        <InfoField label="Fecha de fundación" value={party.foundingDate} />
        <InfoField label="Sede principal" value={party.headquarters} />
        <InfoField label="Posición registrada" value={party.ideology.position} />
      </dl>
    </section>

    <section className="party-history-block" aria-labelledby="party-description-heading">
      <h3 id="party-description-heading">Descripción e Ideología</h3>
      <dl className="party-fields">
        <InfoField label="Descripción corta" value={party.shortDescription} />
        <InfoField label="Síntesis ideológica" value={party.ideology.summary} />
      </dl>
      <h4>Etiquetas ideológicas</h4>
      {party.ideology.labels.length === 0
        ? <p>Sin etiquetas registradas</p>
        : <div className="party-ideology-badges" aria-label="Etiquetas ideológicas">
          {party.ideology.labels.map((item) => <span className="party-ideology-badge" key={item.order}>
            {item.label}
          </span>)}
        </div>}
    </section>

    <section className="party-history-block" aria-labelledby="party-history-heading">
      <h3 id="party-history-heading">Historia del partido</h3>
      <dl className="party-fields">
        <InfoField label="Origen" value={party.history.origin} />
        <InfoField label="Trayectoria" value={party.history.trajectory} />
        <InfoField label="Escenario 2026" value={party.history.scenario2026} />
      </dl>
    </section>
  </div>
}
