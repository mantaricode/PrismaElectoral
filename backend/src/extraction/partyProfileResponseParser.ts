import { parseJsonContent } from './planResponseParser.js'
import type { PartyProfileEvidence } from './partyProfileEvidence.js'

export const PARTY_PROFILE_FIELDS = [
  'siglas',
  'fecha_fundacion',
  'lider_presidente',
  'sede_principal',
  'descripcion_corta',
  'historia_origen',
  'historia_trayectoria',
  'historia_escenario',
  'posicion_espectro',
  'ideologia_sintesis',
  'anio_fundacion_detectado',
] as const

export type PartyProfileField = typeof PARTY_PROFILE_FIELDS[number]

export type ParsedPartyProfileResponse = {
  fields: Record<PartyProfileField, PartyProfileEvidence>
  ideologias: Array<{ etiqueta: PartyProfileEvidence }>
  directivos: Array<{
    cargo: PartyProfileEvidence
    nombre: PartyProfileEvidence
    orden: number | null
  }>
  ignoredKeys: string[]
  missingFields: string[]
  nullReasons: Record<string, string>
  wrapperUsed: string | null
}

const wrappers = ['formato', 'datos', 'partido', 'resultado', 'ficha'] as const
const evidenceKeys = ['valor', 'pagina', 'cita']
const partyFieldKeys = new Set<string>([
  ...PARTY_PROFILE_FIELDS,
  'ideologias',
  'directivos',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function emptyEvidence(): PartyProfileEvidence {
  return { valor: null, pagina: null, cita: null }
}

function normalizeEvidence(
  field: string,
  value: unknown,
  ignoredKeys: string[],
  nullReasons: Record<string, string>,
): PartyProfileEvidence {
  if (value === undefined) {
    nullReasons[field] = 'El modelo omitió el campo.'
    return emptyEvidence()
  }
  if (value === null) {
    nullReasons[field] = 'El modelo devolvió null para este campo.'
    return emptyEvidence()
  }
  if (!isRecord(value)) {
    nullReasons[field] = 'La evidencia no es un objeto con valor, página y cita.'
    return emptyEvidence()
  }

  for (const key of Object.keys(value)) {
    if (!evidenceKeys.includes(key)) ignoredKeys.push(`${field}.${key}`)
  }
  const rawValue = value.valor
  if (rawValue === null || rawValue === undefined) {
    nullReasons[field] = 'El modelo no aportó un valor para este campo.'
    return emptyEvidence()
  }
  const normalizedValue = typeof rawValue === 'string' || typeof rawValue === 'number'
    ? String(rawValue)
    : null
  if (normalizedValue === null) {
    nullReasons[field] = 'El valor no es texto ni una cifra.'
    return emptyEvidence()
  }
  if (typeof value.pagina !== 'number' || !Number.isInteger(value.pagina) || value.pagina < 1 ||
      typeof value.cita !== 'string' || value.cita.trim().length === 0) {
    nullReasons[field] = 'Falta una página válida o una cita textual.'
    return emptyEvidence()
  }

  return {
    valor: normalizedValue,
    pagina: value.pagina,
    cita: value.cita,
  }
}

function normalizeValueWithSharedEvidence(
  field: string,
  value: unknown,
  sharedEvidence: unknown,
  ignoredKeys: string[],
  nullReasons: Record<string, string>,
): PartyProfileEvidence {
  if (!isRecord(sharedEvidence)) {
    nullReasons[field] = 'Falta una cita compartida para este valor.'
    return emptyEvidence()
  }
  return normalizeEvidence(field, {
    valor: value,
    pagina: sharedEvidence.pagina,
    cita: sharedEvidence.cita,
  }, ignoredKeys, nullReasons)
}

export function parsePartyProfileResponse(content: string): ParsedPartyProfileResponse {
  const decoded = parseJsonContent(content)
  if (!isRecord(decoded)) {
    throw new Error('La raíz de la respuesta del partido debe ser un objeto JSON.')
  }

  const root = decoded
  let source = root
  let wrapperUsed: string | null = null
  for (const wrapper of wrappers) {
    if (isRecord(root[wrapper])) {
      source = root[wrapper]
      wrapperUsed = wrapper
      break
    }
  }

  const ignoredKeys = [
    ...Object.keys(root)
      .filter((key) => wrapperUsed ? key !== wrapperUsed : !partyFieldKeys.has(key)),
    ...Object.keys(source).filter((key) => !partyFieldKeys.has(key)),
  ]
  const missingFields: string[] = []
  const nullReasons: Record<string, string> = {}
  const fields = {} as Record<PartyProfileField, PartyProfileEvidence>

  for (const field of PARTY_PROFILE_FIELDS) {
    if (!Object.hasOwn(source, field)) missingFields.push(field)
    fields[field] = normalizeEvidence(field, source[field], ignoredKeys, nullReasons)
  }

  const ideologias: ParsedPartyProfileResponse['ideologias'] = []
  if (!Object.hasOwn(source, 'ideologias')) {
    missingFields.push('ideologias')
    nullReasons.ideologias = 'El modelo omitió la lista de ideologías.'
  } else if (Array.isArray(source.ideologias)) {
    source.ideologias.forEach((item, index) => {
      const evidence = isRecord(item) && Object.hasOwn(item, 'etiqueta')
        ? typeof item.etiqueta === 'string'
          ? normalizeValueWithSharedEvidence(
            `ideologias.${index}.etiqueta`,
            item.etiqueta,
            item.evidencia,
            ignoredKeys,
            nullReasons,
          )
          : item.etiqueta
        : item
      const etiqueta = normalizeEvidence(
        `ideologias.${index}.etiqueta`,
        evidence,
        ignoredKeys,
        nullReasons,
      )
      if (etiqueta.valor !== null) ideologias.push({ etiqueta })
    })
  } else {
    nullReasons.ideologias = 'La lista de ideologías no es un arreglo.'
  }

  const directivos: ParsedPartyProfileResponse['directivos'] = []
  if (!Object.hasOwn(source, 'directivos')) {
    missingFields.push('directivos')
    nullReasons.directivos = 'El modelo omitió la lista de directivos.'
  } else if (Array.isArray(source.directivos)) {
    source.directivos.forEach((item, index) => {
      if (!isRecord(item)) {
        nullReasons[`directivos.${index}`] = 'El registro de directivo no es un objeto.'
        return
      }
      for (const key of Object.keys(item)) {
        if (!['cargo', 'nombre', 'orden', 'evidencia'].includes(key)) {
          ignoredKeys.push(`directivos.${index}.${key}`)
        }
      }
      const normalizeDirectorField = (field: 'cargo' | 'nombre') =>
        typeof item[field] === 'string' && isRecord(item.evidencia)
          ? normalizeValueWithSharedEvidence(
            `directivos.${index}.${field}`,
            item[field],
            item.evidencia,
            ignoredKeys,
            nullReasons,
          )
          : normalizeEvidence(
            `directivos.${index}.${field}`,
            item[field],
            ignoredKeys,
            nullReasons,
          )
      const cargo = normalizeDirectorField('cargo')
      const nombre = normalizeDirectorField('nombre')
      const orden = typeof item.orden === 'number' && Number.isInteger(item.orden)
        ? item.orden
        : null
      if (cargo.valor !== null && nombre.valor !== null) {
        directivos.push({ cargo, nombre, orden })
      }
    })
  } else {
    nullReasons.directivos = 'La lista de directivos no es un arreglo.'
  }

  return {
    fields,
    ideologias,
    directivos,
    ignoredKeys: [...new Set(ignoredKeys)],
    missingFields,
    nullReasons,
    wrapperUsed,
  }
}
