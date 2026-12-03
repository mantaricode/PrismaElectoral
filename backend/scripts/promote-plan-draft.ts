import { randomUUID } from 'node:crypto'
import { readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  collectionFiles,
  type CollectionName,
} from '../src/importer/v2Schemas.js'
import {
  planDraftCollections,
  promoteApprovedPlanDraft,
} from '../src/extraction/planPromotion.js'
import { workDirectory } from '../src/extraction/extractionSupport.js'

const corpusDirectory = fileURLToPath(new URL('../../corpus/', import.meta.url))
const draftsDirectory = resolve(workDirectory, 'drafts')

function parseArgs(args: string[]) {
  if (args.length !== 2 || args[0] !== '--draft' || !args[1]) {
    throw new Error('Uso: npm run promote:plan -- --draft <directorio-de-borrador>')
  }
  return args[1]
}

async function readJson(path: string) {
  return JSON.parse(await readFile(path, 'utf8')) as unknown
}

async function resolveDraftDirectory(input: string) {
  const target = resolve(input)
  const relativePath = relative(draftsDirectory, target)
  if (
    relativePath === '' ||
    relativePath === '..' ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    throw new Error('El borrador debe estar dentro de backend/.work/pdf-extraction/drafts/.')
  }

  const [realDraftsDirectory, realTarget] = await Promise.all([
    realpath(draftsDirectory),
    realpath(target),
  ])
  const realRelative = relative(realDraftsDirectory, realTarget)
  if (realRelative === '..' || realRelative.startsWith(`..${sep}`) || isAbsolute(realRelative)) {
    throw new Error('El directorio del borrador resuelve fuera de backend/.work/pdf-extraction/drafts/.')
  }
  return realTarget
}

async function loadCorpus() {
  const data: Record<string, unknown> = {}
  for (const [name, file] of Object.entries(collectionFiles) as [CollectionName, string][]) {
    data[name] = await readJson(resolve(corpusDirectory, file))
  }
  return data
}

async function loadDraft(directory: string) {
  const data: Record<string, unknown> = {}
  for (const name of planDraftCollections) {
    data[name] = await readJson(resolve(directory, `${name}.json`))
  }
  return data
}

async function writePromotedCorpus(
  data: Awaited<ReturnType<typeof promoteApprovedPlanDraft>>['data'],
) {
  const staged = planDraftCollections.map((name) => {
    const target = resolve(corpusDirectory, collectionFiles[name])
    const suffix = randomUUID()
    return {
      target,
      temporary: `${target}.${suffix}.tmp`,
      backup: `${target}.${suffix}.bak`,
      content: `${JSON.stringify(data[name], null, 2)}\n`,
    }
  })

  try {
    for (const item of staged) {
      await writeFile(item.temporary, item.content, { encoding: 'utf8', flag: 'wx' })
    }

    const replaced: typeof staged = []
    try {
      for (const item of staged) {
        await rename(item.target, item.backup)
        try {
          await rename(item.temporary, item.target)
          replaced.push(item)
        } catch (error) {
          await rename(item.backup, item.target)
          throw error
        }
      }
    } catch (error) {
      const rollbackErrors: string[] = []
      for (const item of replaced.reverse()) {
        try {
          await rm(item.target, { force: true })
          await rename(item.backup, item.target)
        } catch (rollbackError) {
          rollbackErrors.push(`${basename(item.target)}: ${rollbackError instanceof Error ? rollbackError.message : 'error desconocido'}`)
        }
      }
      if (rollbackErrors.length > 0) {
        throw new Error(`Falló la escritura y la reversión de archivos: ${rollbackErrors.join('; ')}`)
      }
      throw error
    }

    for (const item of staged) await rm(item.backup, { force: true })
  } finally {
    for (const item of staged) await rm(item.temporary, { force: true })
  }
}

async function main() {
  const input = parseArgs(process.argv.slice(2))
  const draftDirectory = await resolveDraftDirectory(input)
  const result = promoteApprovedPlanDraft(
    await loadCorpus(),
    await loadDraft(draftDirectory),
  )
  await writePromotedCorpus(result.data)
  console.log(JSON.stringify({
    status: 'PROMOTED',
    draftDirectory,
    addedCounts: result.addedCounts,
    destination: corpusDirectory,
    databaseChanged: false,
  }, null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido al promover el borrador.')
  process.exitCode = 1
})
