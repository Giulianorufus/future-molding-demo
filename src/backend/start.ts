import { app } from './server'
import { computeCalcEngineHash } from '../engine/calcEngine'

const port = Number(process.env.PORT ?? 4000)
const host = process.env.BACKEND_HOST ?? process.env.HOST ?? '127.0.0.1'
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT non valida.')

async function start() {
  const expected = process.env.CALC_ENGINE_HASH
  if (expected && await computeCalcEngineHash() !== expected) {
    throw new Error('CALC_ENGINE_HASH non corrisponde al motore installato.')
  }
  app.listen(port, host, () => console.log(`Future Molding API: http://${host}:${port}`))
}

void start().catch(error => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
