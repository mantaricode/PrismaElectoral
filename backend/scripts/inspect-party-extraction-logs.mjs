import { readFile } from 'node:fs/promises'

const paths = process.argv.slice(2)
if (paths.length !== 2) {
  throw new Error('Uso: node scripts/inspect-party-extraction-logs.mjs <log-intento-1> <log-intento-2>')
}

for (const [runIndex, path] of paths.entries()) {
  const lines = (await readFile(path, 'utf8')).split(/\r?\n/u).filter(Boolean)
  const responses = lines.map((line, responseIndex) => {
    const entry = JSON.parse(line)
    let envelope
    try {
      envelope = JSON.parse(entry.rawResponse)
    } catch {
      envelope = null
    }

    const choice = envelope?.choices?.[0]
    const content = typeof choice?.message?.content === 'string'
      ? choice.message.content
      : entry.rawResponse
    let parsedContent = null
    try {
      parsedContent = JSON.parse(content)
    } catch {
      parsedContent = null
    }
    return {
      respuesta: responseIndex + 1,
      status: entry.status,
      finish_reason: choice?.finish_reason ?? null,
      clavesEnvolturaProveedor: envelope && typeof envelope === 'object'
        ? Object.keys(envelope)
        : [],
      clavesNivelSuperior: parsedContent && typeof parsedContent === 'object' &&
          !Array.isArray(parsedContent)
        ? Object.keys(parsedContent)
        : [],
      primeros400Caracteres: content.slice(0, 400),
    }
  })

  console.log(JSON.stringify({
    intento: runIndex + 1,
    log: path,
    llamadas: lines.length,
    respuestas: responses,
  }, null, 2))
}
