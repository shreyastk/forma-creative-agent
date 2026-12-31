// This module is included only in the static, network-free sample build.
import { createFalClient } from '@fal-ai/client'
import { command, execute, present } from '../server/agent'
import { demoTransport } from '../server/demo'
import type { Command } from '../shared/types'

let storage: Storage | undefined
try {
  storage = sessionStorage
} catch {
  /* Private mode */
}
const api = createFalClient({
  credentials: 'local:demo',
  suppressLocalCredentialsWarning: true,
  fetch: demoTransport(storage),
}).agent.responses
export async function sample(c: Command) {
  return present(await execute(api, command.parse(c)), true)
}
