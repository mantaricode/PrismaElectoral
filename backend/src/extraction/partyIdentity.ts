import type { ExtractedPage } from './pdfText.js'

export type KnownParty = {
  externalId: string
  nombre_oficial: string
}

export type PartyIdentityEvidence = {
  estado: 'identificado_textualmente' | 'identificado_por_el_usuario'
  partidoId: string
  menciones: Array<{ pagina: number; contexto: string }>
  nota: string | null
}

export type PartyIdentityInspection = {
  nombreObjetivo: string
  mencionesObjetivo: Array<{ pagina: number; contexto: string }>
  mencionesOtrosPartidos: Array<{
    externalId: string
    nombre: string
    pagina: number
    contexto: string
  }>
}

function normalizeIdentityText(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ')
}

function partyNameVariants(name: string) {
  const normalized = normalizeIdentityText(name)
  const core = normalized.replace(
    /^(?:(?:partido|movimiento)\s+)?(?:politico\s+)?(?:nacional\s+)?/u,
    '',
  ).trim()
  return [...new Set([normalized, core].filter((variant) => variant.length > 0))]
}

function findMentions(pages: readonly ExtractedPage[], variants: readonly string[]) {
  const mentions: Array<{ pagina: number; contexto: string }> = []
  for (const page of pages) {
    const text = normalizeIdentityText(page.text)
    for (const variant of variants) {
      const index = text.indexOf(variant)
      if (index >= 0) {
        mentions.push({
          pagina: page.page,
          contexto: text.slice(Math.max(0, index - 80), index + variant.length + 80),
        })
        break
      }
    }
  }
  return mentions
}

export function inspectPartyIdentity(
  pages: readonly ExtractedPage[],
  partyId: string,
  knownParties: readonly KnownParty[],
): PartyIdentityInspection {
  const targetParty = knownParties.find(({ externalId }) => externalId === partyId)
  const nombreObjetivo = targetParty?.nombre_oficial ??
    partyId.replace(/^partido:/u, '').replace(/[-_]+/gu, ' ')
  const mencionesObjetivo = findMentions(pages, partyNameVariants(nombreObjetivo))
  const mencionesOtrosPartidos = knownParties
    .filter(({ externalId }) => externalId !== partyId)
    .flatMap((party) => findMentions(pages, partyNameVariants(party.nombre_oficial))
      .map((mention) => ({
        ...mention,
        externalId: party.externalId,
        nombre: party.nombre_oficial,
      })))

  return { nombreObjetivo, mencionesObjetivo, mencionesOtrosPartidos }
}

export function validatePlanPartyIdentity(
  pages: readonly ExtractedPage[],
  partyId: string,
  knownParties: readonly KnownParty[],
  confirmParty: boolean,
): PartyIdentityEvidence {
  const inspection = inspectPartyIdentity(pages, partyId, knownParties)

  if (inspection.mencionesOtrosPartidos.length > 0) {
    const details = inspection.mencionesOtrosPartidos
      .map(({ nombre, pagina }) => `${nombre} en página ${pagina}`)
      .join(', ')
    throw new Error(`El documento menciona otro partido distinto: ${details}.`)
  }

  if (inspection.mencionesObjetivo.length > 0) {
    return {
      estado: 'identificado_textualmente',
      partidoId: partyId,
      menciones: inspection.mencionesObjetivo,
      nota: null,
    }
  }

  if (!confirmParty) {
    throw new Error(
      `No se encontró una mención textual de ${inspection.nombreObjetivo}; confirma la identidad con --confirm-party.`,
    )
  }

  return {
    estado: 'identificado_por_el_usuario',
    partidoId: partyId,
    menciones: [],
    nota: 'identificado por el usuario; sin mención textual del partido',
  }
}
