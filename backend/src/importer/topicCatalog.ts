export type TopicDimension = 'SOCIAL' | 'ECONOMICA' | 'INSTITUCIONAL' | 'AMBIENTAL'

export const topicCatalog = [
  { externalId: 'tema:catalogo:salud', dimension: 'SOCIAL', nombre: 'Salud' },
  { externalId: 'tema:catalogo:educacion', dimension: 'SOCIAL', nombre: 'Educación' },
  {
    externalId: 'tema:catalogo:seguridad-ciudadana',
    dimension: 'SOCIAL',
    nombre: 'Seguridad ciudadana',
  },
  {
    externalId: 'tema:catalogo:vivienda-agua-saneamiento',
    dimension: 'SOCIAL',
    nombre: 'Vivienda, agua y saneamiento',
  },
  {
    externalId: 'tema:catalogo:proteccion-social-inclusion',
    dimension: 'SOCIAL',
    nombre: 'Protección social e inclusión',
  },
  {
    externalId: 'tema:catalogo:economia-empleo',
    dimension: 'ECONOMICA',
    nombre: 'Economía y empleo',
  },
  {
    externalId: 'tema:catalogo:agricultura-desarrollo-rural',
    dimension: 'ECONOMICA',
    nombre: 'Agricultura y desarrollo rural',
  },
  {
    externalId: 'tema:catalogo:infraestructura-transporte',
    dimension: 'ECONOMICA',
    nombre: 'Infraestructura y transporte',
  },
  {
    externalId: 'tema:catalogo:energia-mineria',
    dimension: 'ECONOMICA',
    nombre: 'Energía y minería',
  },
  {
    externalId: 'tema:catalogo:reforma-estado-justicia',
    dimension: 'INSTITUCIONAL',
    nombre: 'Reforma del Estado y justicia',
  },
  {
    externalId: 'tema:catalogo:lucha-corrupcion',
    dimension: 'INSTITUCIONAL',
    nombre: 'Lucha contra la corrupción',
  },
  {
    externalId: 'tema:catalogo:defensa-relaciones-exteriores',
    dimension: 'INSTITUCIONAL',
    nombre: 'Defensa y relaciones exteriores',
  },
  {
    externalId: 'tema:catalogo:medio-ambiente-cambio-climatico',
    dimension: 'AMBIENTAL',
    nombre: 'Medio ambiente y cambio climático',
  },
  {
    externalId: 'tema:catalogo:otros',
    dimension: 'INSTITUCIONAL',
    nombre: 'Otros',
  },
] as const

export type CatalogTopic = typeof topicCatalog[number]
export const topicCatalogIds = topicCatalog.map(({ externalId }) => externalId) as [
  string,
  ...string[],
]

export function normalizeTopicName(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const aliasEntries: ReadonlyArray<readonly [string, CatalogTopic['externalId']]> = [
  ['Pobreza', 'tema:catalogo:proteccion-social-inclusion'],
  ['INSEGURIDAD', 'tema:catalogo:seguridad-ciudadana'],
  ['Seguridad y Lucha contra el Narcotráfico', 'tema:catalogo:seguridad-ciudadana'],
  ['Seguridad y narcotráfico', 'tema:catalogo:seguridad-ciudadana'],
  ['Seguridad', 'tema:catalogo:seguridad-ciudadana'],
  ['Narcotráfico y cultivos ilegales', 'tema:catalogo:seguridad-ciudadana'],
  ['SALUD', 'tema:catalogo:salud'],
  ['Educación Cívica', 'tema:catalogo:educacion'],
  ['Impuestos', 'tema:catalogo:economia-empleo'],
  ['Empleo', 'tema:catalogo:economia-empleo'],
  ['Laboral', 'tema:catalogo:economia-empleo'],
  ['Comercio', 'tema:catalogo:economia-empleo'],
  ['Empresas Públicas', 'tema:catalogo:economia-empleo'],
  ['Tributación y Zonas Económicas Especiales', 'tema:catalogo:economia-empleo'],
  ['Formalización', 'tema:catalogo:economia-empleo'],
  ['Burocracia', 'tema:catalogo:reforma-estado-justicia'],
  ['Gobierno digital', 'tema:catalogo:reforma-estado-justicia'],
  ['Transformación digital', 'tema:catalogo:reforma-estado-justicia'],
  ['Reforma del Estado', 'tema:catalogo:reforma-estado-justicia'],
  ['Meritocracia', 'tema:catalogo:reforma-estado-justicia'],
  ['Lucha contra la Corrupción', 'tema:catalogo:lucha-corrupcion'],
  ['Corrupción', 'tema:catalogo:lucha-corrupcion'],
  ['Control gubernamental', 'tema:catalogo:lucha-corrupcion'],
  ['Contrataciones estatales', 'tema:catalogo:lucha-corrupcion'],
  ['Extinción de dominio', 'tema:catalogo:reforma-estado-justicia'],
  ['Infraestructura', 'tema:catalogo:infraestructura-transporte'],
  ['Conectividad', 'tema:catalogo:infraestructura-transporte'],
  ['Transporte', 'tema:catalogo:infraestructura-transporte'],
  ['Agricultura', 'tema:catalogo:agricultura-desarrollo-rural'],
  ['Energía y Gas Natural', 'tema:catalogo:energia-mineria'],
  ['Minería ilegal', 'tema:catalogo:energia-mineria'],
  [
    'Protección marítima y recursos hidrobiológicos',
    'tema:catalogo:medio-ambiente-cambio-climatico',
  ],
  ['Vivienda y Desarrollo Urbano', 'tema:catalogo:vivienda-agua-saneamiento'],
  ['Catastro y Propiedad', 'tema:catalogo:vivienda-agua-saneamiento'],
  ['Vivienda y Alquileres', 'tema:catalogo:vivienda-agua-saneamiento'],
]

const aliasToTopicId = new Map(
  aliasEntries.map(([alias, topicId]) => [normalizeTopicName(alias), topicId]),
)

const canonicalById = new Map(
  topicCatalog.map((topic) => [topic.externalId, topic]),
)

export function resolveCatalogTopic(name: string) {
  const normalized = normalizeTopicName(name)
  const exact = topicCatalog.find((topic) => normalizeTopicName(topic.nombre) === normalized)
  if (exact) return exact

  const topicId = aliasToTopicId.get(normalized)
  return topicId ? canonicalById.get(topicId) ?? null : null
}

export function catalogTopicById(externalId: string) {
  return canonicalById.get(externalId as CatalogTopic['externalId']) ?? null
}

export function catalogTopicByName(dimension: string, name: string) {
  return topicCatalog.find((topic) =>
    topic.dimension === dimension && topic.nombre === name) ?? null
}
