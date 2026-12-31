import type { AgentAnswer } from '@fal-ai/client'
import type { Brief, Command, Mutation, Snapshot } from '../shared/types'

export type Turn = {
  key: string
  brief: Brief
  result?: Snapshot
  unsent?: Mutation
  problem?: string
  answers: string[]
}
export type Chat = { id: string; title: string; turns: Turn[]; updated: number }
type Data = { chats: Chat[]; volatile: boolean }
export const active = (t?: Turn) =>
  !!t && (!!t.unsent || !t.result?.stopped || !!t.result.pending.length || t.result.retryAnswer)

export async function post<T>(
  path: string,
  demo: boolean,
  body?: File | Command | { conversation: string } | { category: string; keywords?: string },
): Promise<T> {
  const file = body instanceof File
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: {
      'Content-Type': file ? body.type : 'application/json',
      'X-Forma': demo ? 'demo' : 'live',
    },
    body: file ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(file ? 120000 : 35000),
  })
  const data = await response.json().catch(() => {
    throw new Error('Cannot reach the studio. Check the local server and try again.')
  })
  if (!response.ok) throw new Error(data.error || 'Request failed. Please retry.')
  return data
}

// Persist the mutation before sending it. A lost acknowledgement can then be
// recovered with the original body and key. Reads never start another generation.
type Persistence = Pick<Storage, 'getItem' | 'setItem'> & { flush?: () => Promise<void> }
export function createStudio(
  demo: boolean,
  send = (c: Command) => post<Snapshot>('task', demo, c),
  cache?: Persistence,
  space = '',
) {
  const storageKey = 'forma:v1:' + space + (demo ? 'demo' : 'live')
  let data: Data = { chats: [], volatile: false }
  try {
    const cached = JSON.parse((cache ?? localStorage).getItem(storageKey) || '[]')
    if (Array.isArray(cached))
      data.chats = cached.filter((c) => c?.turns?.length && c.id && c.title)
  } catch {
    data.volatile = true
  }
  const subscribers = new Set<() => void>()
  const current = new Map<string, string>()
  const timers = new Map<string, number>()
  function save(chats: Chat[]) {
    data = { chats, volatile: false }
    try {
      ;(cache ?? localStorage).setItem(storageKey, JSON.stringify(chats))
    } catch {
      data.volatile = true
    }
    subscribers.forEach((fn) => fn())
  }
  const last = (id: string) => data.chats.find((c) => c.id === id)?.turns.at(-1)
  function patch(id: string, change: Partial<Turn>) {
    save(
      data.chats.map((c) =>
        c.id === id
          ? { ...c, turns: [...c.turns.slice(0, -1), { ...c.turns.at(-1)!, ...change }] }
          : c,
      ),
    )
  }
  function stopWatching(id: string) {
    clearTimeout(timers.get(id))
    timers.delete(id)
    current.delete(id)
  }
  async function run(id: string, c: Command, answerLabel?: string) {
    const turn = last(id)
    if (!turn) return
    stopWatching(id)
    const epoch = crypto.randomUUID()
    current.set(id, epoch)
    if (c.action !== 'read')
      patch(id, {
        unsent: c,
        problem: undefined,
        answers: answerLabel ? [...turn.answers, answerLabel] : turn.answers,
      })
    else if (turn.problem) patch(id, { problem: undefined })
    try {
      // Wait for owner storage before sending a potentially billable mutation.
      if (cache?.flush && c.action !== 'read' && c.action !== 'cancel') {
        await cache.flush()
        if (current.get(id) !== epoch) return
      }
      const result = await send(c)
      if (current.get(id) !== epoch) return
      patch(id, {
        result,
        unsent: result.retryAnswer ? last(id)?.unsent : undefined,
        problem: result.retryAnswer
          ? 'Your answer was saved but the agent could not resume. Retry the saved answer.'
          : undefined,
      })
      if (!result.stopped)
        timers.set(
          id,
          window.setTimeout(() => run(id, { action: 'read', id: result.id }), demo ? 700 : 1400),
        )
    } catch (e) {
      if (current.get(id) === epoch)
        patch(id, { problem: e instanceof Error ? e.message : 'Check your connection and retry.' })
    } finally {
      if (current.get(id) === epoch) current.delete(id)
    }
  }
  function resume(id: string) {
    const t = last(id)
    if (!t || current.has(id) || timers.has(id)) return
    if (t.unsent)
      patch(id, {
        problem:
          t.problem || 'The last request was interrupted. Retry with its original request ID.',
      })
    else if (t.result && !t.result.stopped) void run(id, { action: 'read', id: t.result.id })
  }
  return {
    demo,
    subscribe(fn: () => void) {
      subscribers.add(fn)
      return () => {
        subscribers.delete(fn)
      }
    },
    snapshot: () => data,
    resume,
    create(id: string, brief: Brief) {
      const old = data.chats.find((c) => c.id === id)
      if (active(last(id))) return
      const key = crypto.randomUUID()
      brief = { ...brief, conversation: old?.turns.at(-1)?.result?.conversation }
      const unsent: Mutation = { action: 'create', brief, key }
      const turn: Turn = { brief, key, unsent, answers: [] }
      save([
        {
          id,
          title:
            old?.title ||
            (brief.prompt.length > 57
              ? brief.prompt.slice(0, 57).replace(/\s+\S*$/, '') + '…'
              : brief.prompt),
          turns: [...(old?.turns ?? []), turn],
          updated: Date.now(),
        },
        ...data.chats.filter((c) => c.id !== id),
      ])
      void run(id, unsent)
    },
    retry(id: string) {
      const t = last(id)
      if (t?.unsent) void run(id, t.unsent)
      else if (t?.result) void run(id, { action: 'read', id: t.result.id })
    },
    refresh(id: string) {
      const t = last(id)
      if (t?.result) void run(id, { action: 'read', id: t.result.id })
    },
    cancel(id: string) {
      const t = last(id)
      if (t?.result) void run(id, { action: 'cancel', id: t.result.id, key: crypto.randomUUID() })
    },
    answer(id: string, request: string, answer: AgentAnswer, label: string) {
      const t = last(id)
      if (t?.result && !t.unsent)
        void run(
          id,
          { action: 'answer', id: t.result.id, key: crypto.randomUUID(), request, answer },
          label,
        )
    },
    remove(id: string) {
      stopWatching(id)
      save(data.chats.filter((c) => c.id !== id))
    },
  }
}
export type Studio = ReturnType<typeof createStudio>
