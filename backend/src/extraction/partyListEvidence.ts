import {
  citationAppearsOnPage,
  cleanWikipediaReferenceMarkers,
  normalizeCitationText,
  type ExtractedPage,
} from './pdfText.js'
import {
  verifyPartyProfileEvidence,
  type PartyProfileEvidence,
} from './partyProfileEvidence.js'

export type PartyIdeologyLabel = {
  etiqueta: PartyProfileEvidence
}

export type PartyDirectorEvidence = {
  cargo: PartyProfileEvidence
  nombre: PartyProfileEvidence
  orden: number | null
}

function isAdjacentText(value: string) {
  return /^[\s\p{P}]*$/u.test(value)
}

export function verifyPartyIdeologySequence(
  labels: readonly PartyIdeologyLabel[],
  pages: readonly ExtractedPage[],
) {
  if (labels.length !== 4) {
    return { valid: false, reason: 'Se requieren exactamente las primeras cuatro etiquetas ideológicas.' }
  }

  const firstEvidence = labels[0]!.etiqueta
  if (
    firstEvidence.valor === null ||
    firstEvidence.cita === null ||
    firstEvidence.pagina === null
  ) {
    return { valid: false, reason: 'La primera etiqueta no incluye valor, página y cita.' }
  }
  const page = pages.find((candidate) => candidate.page === firstEvidence.pagina)
  const cleanedCitation = cleanWikipediaReferenceMarkers(firstEvidence.cita)
  if (!page || page.possibleScan ||
      !citationAppearsOnPage(cleanedCitation, cleanWikipediaReferenceMarkers(page.text))) {
    return { valid: false, reason: 'La cita de las etiquetas no aparece en una página verificable.' }
  }
  if (labels.some(({ etiqueta }) =>
    etiqueta.valor === null ||
    etiqueta.cita !== firstEvidence.cita ||
    etiqueta.pagina !== firstEvidence.pagina ||
    !cleanedCitation.includes(cleanWikipediaReferenceMarkers(etiqueta.valor))
  )) {
    return { valid: false, reason: 'Cada etiqueta debe aparecer literalmente en la misma cita y página.' }
  }

  const normalizedCitation = normalizeCitationText(cleanedCitation)
  const headingPosition = normalizedCitation.indexOf('ideologia')
  if (headingPosition < 0) {
    return { valid: false, reason: 'La cita no identifica el encabezado de la lista ideológica.' }
  }
  let cursor = headingPosition + 'ideologia'.length
  for (const { etiqueta } of labels) {
    const label = etiqueta.valor!
    const normalizedLabel = normalizeCitationText(cleanWikipediaReferenceMarkers(label))
    const start = normalizedCitation.indexOf(normalizedLabel, cursor)
    if (start < 0 || !isAdjacentText(normalizedCitation.slice(cursor, start))) {
      return {
        valid: false,
        reason: 'Las etiquetas no son consecutivas en la cita; hay contenido o una etiqueta omitida entre ellas.',
      }
    }
    const end = start + normalizedLabel.length
    const nextCharacter = normalizedCitation[end]
    if (nextCharacter && /[\p{L}\p{N}]/u.test(nextCharacter)) {
      return { valid: false, reason: `La etiqueta "${label}" no aparece como frase completa en la cita.` }
    }
    cursor = end
  }

  return { valid: true, reason: null }
}

export function verifyPartyDirector(
  director: PartyDirectorEvidence,
  pages: readonly ExtractedPage[],
) {
  const cargoReason = verifyPartyProfileEvidence('directivos.cargo', director.cargo, pages)
  if (cargoReason) return { valid: false, reason: `Cargo: ${cargoReason}` }
  const nameReason = verifyPartyProfileEvidence('directivos.nombre', director.nombre, pages)
  if (nameReason) return { valid: false, reason: `Nombre: ${nameReason}` }
  return { valid: true, reason: null }
}
