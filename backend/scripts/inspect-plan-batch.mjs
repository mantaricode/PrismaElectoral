import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractPdfPages } from '../src/extraction/pdfText.js'
import { groupPages, planPreflight } from '../src/extraction/extractionSupport.js'
import { MAX_BLOCK_REQUESTS } from '../src/extraction/aiJson.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const planDirectory = resolve(root, 'corpus/documents/planes')
const parties = JSON.parse(await readFile(resolve(root, 'corpus/partidos.json'), 'utf8'))
const normalize = (value) => value
  .normalize('NFD')
  .replace(/\p{Diacritic}/gu, '')
  .toLocaleLowerCase('es')
  .replace(/plan\s+de\s+gobierno/gu, ' ')
  .replace(/\bpartido\b/gu, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim()
  .split(/\s+/u)
  .filter((word) => !['de', 'del', 'la', 'el', 'al', 'y', 'politico', 'nacional'].includes(word))
const tokenKey = (value) => normalize(value).join(' ')
const compactKey = (value) => normalize(value).join('')
const pdfs = (await readdir(planDirectory, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && /\.pdf$/iu.test(entry.name))
  .map(({ name }) => name)
  .sort((left, right) => left.localeCompare(right, 'es'))
const results = []

for (const fileName of pdfs) {
  const fileTokens = normalize(fileName.replace(/\.pdf$/iu, ''))
  const fileStem = fileName.replace(/\.pdf$/iu, '')
  const matches = parties.flatMap((party) => {
    const partyTokens = normalize(party.nombre_oficial)
    const isSubset = (small, large) => small.length > 0 && small.every((token) => large.includes(token))
    const related = compactKey(fileStem) === compactKey(party.nombre_oficial) ||
      tokenKey(fileStem) === tokenKey(party.nombre_oficial) ||
      isSubset(fileTokens, partyTokens) || isSubset(partyTokens, fileTokens)
    return related ? [{
      partyId: party.externalId,
      name: party.nombre_oficial,
      reason: compactKey(fileStem) === compactKey(party.nombre_oficial) ||
        tokenKey(fileStem) === tokenKey(party.nombre_oficial)
        ? 'Nombre normalizado coincidente'
        : `Coincidencia por tokens: ${fileTokens.filter((token) => partyTokens.includes(token)).join(', ')}`,
    }] : []
  })

  try {
    const pages = await extractPdfPages(resolve(planDirectory, fileName))
    const preflight = planPreflight(pages, fileName, MAX_BLOCK_REQUESTS)
    results.push({
      fileName,
      pageCount: pages.length,
      lowTextPages: preflight.possibleScanCount,
      blocks: preflight.bloques,
      maxCalls: preflight.llamadasMaximas,
      partyMatches: matches,
      scanStop: preflight.stopped,
    })
  } catch (error) {
    results.push({
      fileName,
      corruptOrProtected: error instanceof Error ? error.message : String(error),
      partyMatches: matches,
    })
  }
}

console.log(JSON.stringify({ pdfCount: pdfs.length, results }, null, 2))
