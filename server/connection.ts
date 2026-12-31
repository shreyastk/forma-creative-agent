import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import type { AgentClient } from '@fal-ai/client'
import { z } from 'zod'
import type { Connection, Usage } from '../shared/types.ts'

export type Credentials = { key?: string; uploadKey?: string }
export function settings(env: NodeJS.ProcessEnv, file: Record<string, string>) {
  const get = (name: string) => env[name]?.trim() || file[name]?.trim()
  const pair = (source: NodeJS.ProcessEnv) => {
    const id = source.FAL_KEY_ID?.trim()
    const secret = source.FAL_KEY_SECRET?.trim()
    return id && secret ? id + ':' + secret : undefined
  }
  return {
    key: env.FAL_KEY?.trim() || pair(env) || file.FAL_KEY?.trim() || pair(file),
    uploadKey: get('FAL_UPLOAD_KEY'),
    port: Number(get('PORT') || 4242),
  }
}

// Read the file on demand so a user can connect after starting the studio.
// Do not copy its contents into the Vite environment or the browser.
export function localSettings() {
  let file = {}
  try {
    file = parseEnv(readFileSync('.env', 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return settings(process.env, file)
}

const models = z.array(z.object({ id: z.string().min(1), label: z.string().min(1) })).min(1)

export async function verify(agent: AgentClient): Promise<Connection> {
  const list = await agent.models.listAgentModels({ timeoutMs: 10000 })
  return { models: models.parse(list) }
}

const summary = z.object({
  totalCostNanoUsd: z.number().nonnegative(),
  pricedRequestCount: z.number().int().nonnegative(),
  unpricedRequestCount: z.number().int().nonnegative(),
})
export async function usage(agent: AgentClient, conversation: string): Promise<Usage> {
  const result = summary.parse(
    await agent.conversations.generationSummary(conversation, { timeoutMs: 10000 }),
  )
  return {
    totalUsd: result.totalCostNanoUsd / 1_000_000_000,
    priced: result.pricedRequestCount,
    unpriced: result.unpricedRequestCount,
  }
}
