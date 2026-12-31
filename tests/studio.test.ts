import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { createStudio, active } from '../src/studio.ts'
import type { Brief, Command, Snapshot } from '../shared/types.ts'

function memory() {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v)
    },
  }
}
const brief: Brief = { prompt: 'Photograph a gold watch', mode: 'Image', ratio: 'Auto' }
const done: Snapshot = {
  id: 'r',
  conversation: 'c',
  sequence: 4,
  status: 'completed',
  text: 'Ready',
  media: [],
  pending: [],
  activity: 'Finished',
  stopped: true,
  retryAnswer: false,
}
test('lost acknowledgement survives reload without a new key or changed payload', async () => {
  const cache = memory()
  const requests: Command[] = []
  const first = createStudio(
    true,
    async (c) => {
      requests.push(c)
      throw new Error('offline')
    },
    cache,
  )
  first.create('room', brief)
  first.create('room', brief)
  await setImmediate()
  assert.equal(requests.length, 1)
  const next = createStudio(
    true,
    async (c) => {
      requests.push(c)
      return done
    },
    cache,
  )
  next.resume('room')
  assert.equal(requests.length, 1)
  next.retry('room')
  await setImmediate()
  // Compare the HTTP bodies. JSON omits optional properties with undefined values.
  assert.equal(JSON.stringify(requests[0]), JSON.stringify(requests[1]))
  const turn = next.snapshot().chats[0].turns[0]
  assert.equal(active(turn), false)
  assert.equal(turn.result?.text, 'Ready')
  assert.equal(createStudio(false, undefined, cache).snapshot().chats.length, 0)
})
test('a pending saved answer retries the same decision and records it once', async () => {
  const cache = memory()
  const calls: Command[] = []
  const app = createStudio(
    true,
    async (c) => {
      calls.push(c)
      if (c.action === 'create')
        return {
          ...done,
          status: 'in_progress',
          pending: [
            {
              id: 'q',
              type: 'fal.input_request',
              status: 'pending',
              kind: 'approval',
              target: { item_id: 'a', revision: 1 },
              accepted_answers: ['approve'],
              prompt: 'Proceed?',
            },
          ],
        }
      if (calls.length === 2) return { ...done, status: 'in_progress', retryAnswer: true }
      return done
    },
    cache,
  )
  app.create('chat', brief)
  await setImmediate()
  app.answer('chat', 'q', { kind: 'approval', decision: 'approve' }, 'Approved')
  await setImmediate()
  assert.ok(app.snapshot().chats[0].turns[0].problem)
  app.retry('chat')
  await setImmediate()
  assert.deepEqual(calls[1], calls[2])
  assert.deepEqual(app.snapshot().chats[0].turns[0].answers, ['Approved'])
})
test('a late response cannot restore a removed chat', async () => {
  const app = createStudio(true, async () => done, memory())
  app.create('room', brief)
  app.remove('room')
  await setImmediate()
  assert.equal(app.snapshot().chats.length, 0)
})
test('cache quota failure surfaces a warning and retains the current result in memory', async () => {
  const app = createStudio(true, async () => done, {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota')
    },
  })
  app.create('room', brief)
  await setImmediate()
  assert.ok(app.snapshot().volatile)
  assert.equal(app.snapshot().chats[0].turns[0].result?.text, 'Ready')
})

test('an unsaved owner request waits for storage before dispatch and reuses its identity', async () => {
  let offline = true
  const sent: Command[] = []
  const cache = {
    ...memory(),
    flush: async () => {
      if (offline) throw Error('Save failed')
    },
  }
  const studio = createStudio(
    false,
    async (c) => {
      sent.push(c)
      return done
    },
    cache,
  )
  studio.create('room', brief)
  await setImmediate()
  const turn = studio.snapshot().chats[0].turns[0]
  assert.equal(turn.problem, 'Save failed')
  assert.equal(sent.length, 0)
  offline = false
  studio.retry('room')
  await setImmediate()
  assert.deepEqual(sent, [turn.unsent])
  assert.equal(studio.snapshot().chats[0].turns[0].result?.status, 'completed')
})
