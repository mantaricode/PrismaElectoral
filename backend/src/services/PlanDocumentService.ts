import { lstat, realpath, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, resolve, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AppError } from '../errors.js'
import { PlanDocumentRepository } from '../repositories/PlanDocumentRepository.js'

const planDirectory = fileURLToPath(new URL('../../../corpus/documents/planes/', import.meta.url))
const missingDocument = () =>
  new AppError(404, 'PLAN_DOCUMENT_NOT_FOUND', 'No se encontró el PDF de plan solicitado.')

export function planPdfFilename(storedPath: string) {
  const normalized = storedPath.replace(/\\/gu, '/')
  const components = normalized.split('/')
  const fileName = components[2]
  if (
    normalized.includes('%') ||
    normalized.includes('\0') ||
    isAbsolute(storedPath) ||
    win32.isAbsolute(storedPath) ||
    components.length !== 3 ||
    components[0] !== 'documents' ||
    components[1] !== 'planes' ||
    !fileName ||
    fileName === '.' ||
    fileName === '..' ||
    fileName.includes('..') ||
    !/^[\p{L}\p{N}][\p{L}\p{N} _().-]*\.pdf$/iu.test(fileName) ||
    basename(fileName) !== fileName
  ) {
    throw missingDocument()
  }
  return fileName
}

function normalizePath(path: string) {
  return resolve(path).toLocaleLowerCase('en-US')
}

export class PlanDocumentService {
  constructor(
    private readonly repository = new PlanDocumentRepository(),
    private readonly rootDirectory = planDirectory,
  ) {}

  async getPdfFile(planId: number) {
    const storedPath = await this.repository.getStoredPdfPath(planId)
    if (!storedPath) throw missingDocument()
    const fileName = planPdfFilename(storedPath)
    const rootPath = resolve(this.rootDirectory)
    const filePath = resolve(rootPath, fileName)
    if (dirname(filePath) !== rootPath) throw missingDocument()

    try {
      const rootStat = await lstat(rootPath)
      if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw missingDocument()
      const canonicalRoot = await realpath(rootPath)
      if (normalizePath(canonicalRoot) !== normalizePath(rootPath)) throw missingDocument()

      const fileStat = await lstat(filePath)
      if (!fileStat.isFile() || fileStat.isSymbolicLink()) throw missingDocument()
      const canonicalFile = await realpath(filePath)
      if (
        normalizePath(dirname(canonicalFile)) !== normalizePath(canonicalRoot) ||
        normalizePath(canonicalFile) !== normalizePath(filePath)
      ) {
        throw missingDocument()
      }
      const details = await stat(canonicalFile)
      if (!details.isFile()) throw missingDocument()
      return { filePath: canonicalFile, fileName, size: details.size }
    } catch (error) {
      if (error instanceof AppError) throw error
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        throw missingDocument()
      }
      throw error
    }
  }
}
