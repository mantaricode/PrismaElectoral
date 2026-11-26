import { app } from './app.js'
import { config } from './config.js'
import { closePool } from './db/pool.js'

const server = app.listen(config.PORT, () => {
  console.log(`Prisma Electoral API escuchando en http://localhost:${config.PORT}`)
})

let closing = false
async function shutdown(signal: NodeJS.Signals) {
  if (closing) return
  closing = true
  console.log(`Cerrando servidor (${signal})...`)
  server.close(async (error) => {
    try {
      await closePool()
      if (error) {
        console.error('Error al cerrar el servidor HTTP:', error)
        process.exitCode = 1
      }
    } catch (poolError) {
      console.error('Error al cerrar el pool de base de datos:', poolError)
      process.exitCode = 1
    }
  })
}

process.on('SIGINT', () => { void shutdown('SIGINT') })
process.on('SIGTERM', () => { void shutdown('SIGTERM') })
