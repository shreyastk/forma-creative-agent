import test from 'node:test'
import assert from 'node:assert/strict'
import { createFalClient, type AgentResponse } from '@fal-ai/client'
import { command, execute, present, requestFor } from '../server/agent.ts'
import { demoTransport } from '../server/demo.ts'
import { ideas } from '../src/ideas.ts'
import { validLink, type Brief } from '../shared/types.ts'

const brief: Brief = { prompt: 'Make a studio shot of amber perfume', mode: 'Image', ratio: '4:3' }
function setup() {
  const client = createFalClient({ fetch: demoTransport(), credentials: 'test:local' })
  return client.agent.responses
}
test('one create per key and one image after observation through the SDK', async () => {
  const api = setup()
  const c = { action: 'create', brief, key: crypto.randomUUID() } as const
  const start = await execute(api, c)
  assert.equal((await execute(api, c)).id, start.id)
  assert.equal(start.status, 'queued')
  const result = present(await api.wait(start.id, { pollIntervalMs: 1, timeoutMs: 3000 }), true)
  assert.equal(result.status, 'completed')
  assert.match(result.text, /sample/)
  assert.equal(result.media[0].url, '/ideas/amber.webp')
  const next = await api.create(requestFor({ ...brief, conversation: result.conversation }))
  assert.equal(next.fal.conversation_id, result.conversation)
  assert.notEqual(next.id, start.id)
})
test('each editable starter returns its own demo image', async () => {
  const api = setup()
  for (const { prompt, id } of ideas) {
    const accepted = await api.create(requestFor({ ...brief, prompt }))
    const result = await api.wait(accepted.id, { pollIntervalMs: 1, timeoutMs: 3000 })
    assert.equal(present(result, true).media[0].url, '/ideas/' + id + '.webp')
  }
})
test('clarification and approval resume their original tasks', async () => {
  const api = setup()
  for (const mode of ['Image', 'Video'] as const) {
    const initial = await api.wait(
      (await api.create(requestFor({ ...brief, prompt: 'Create', mode }))).id,
      { pollIntervalMs: 1, timeoutMs: 3000 },
    )
    const q = initial.pending_inputs[0]
    assert.equal(q.kind, mode === 'Video' ? 'approval' : 'clarification')
    await execute(api, {
      action: 'answer',
      id: initial.id,
      key: crypto.randomUUID(),
      request: q.id,
      answer:
        q.kind === 'approval'
          ? { kind: 'approval', decision: 'approve' }
          : {
              kind: 'answers',
              answers: [{ question_id: 'style', selected_option_ids: ['portrait'] }],
            },
    })
    const result = present(await api.wait(initial.id, { pollIntervalMs: 1, timeoutMs: 3000 }), true)
    assert.equal(result.id, initial.id)
    assert.equal(result.media[0].kind, mode.toLowerCase())
  }
})
test('cancel stops an accepted task', async () => {
  const api = setup()
  const { id } = await api.create(requestFor(brief))
  await execute(api, { action: 'cancel', key: crypto.randomUUID(), id })
  assert.equal((await api.retrieve(id)).status, 'cancelled')
})
test('prompt controls use per-response overrides and never weaken review', () => {
  const video: Brief = {
    ...brief,
    mode: 'Video',
    ratio: '21:9',
    resolution: '1080p',
    duration: 5,
    model: 'reasoning/test',
  }
  const input = requestFor(video)
  assert.equal(input.model, 'reasoning/test')
  assert.deepEqual(input.fal?.generation_settings_overrides, {
    reviewBeforeGenerating: true,
    preferences: { aspect_ratio: '21:9', resolution: '1080p', duration: 5 },
  })
  const image = requestFor({ ...video, mode: 'Image' })
  assert.equal(image.fal?.generation_settings_overrides?.preferences?.duration, undefined)
  for (const invalid of [
    { duration: 0 },
    { duration: 999 },
    { resolution: '8K' },
    { model: ' ' },
  ]) {
    assert.ok(
      !command.safeParse({
        action: 'create',
        key: crypto.randomUUID(),
        brief: { ...video, ...invalid },
      }).success,
    )
  }
})

test('actual SDK snapshots project progress and distinguish a zero settled cost from no price', async () => {
  const raw: AgentResponse = {
    id: 'r',
    status: 'in_progress',
    error: null,
    usage: { cost: { currency: 'USD', estimated: 0.08, settled: 0 } },
    fal: {
      conversation_id: 'c',
      phase: 'running',
      sequence_number: 5,
      pending_input_ids: [],
      final_artifact_ids: [],
    },
    output: [
      {
        id: 'o',
        type: 'fal.operation',
        kind: 'generation',
        name: 'Running',
        status: 'in_progress',
        artifact_ids: [],
        error: null,
        progress: { completed: 2, total: 7, message: 'Rendering' },
      },
    ],
  }
  const api = createFalClient({ credentials: 'test:local', fetch: async () => Response.json(raw) })
    .agent.responses
  const state = present(await api.retrieve('r'))
  assert.deepEqual(state.progress, { completed: 2, total: 7 })
  assert.equal(state.activity, 'Rendering')
  assert.deepEqual(state.cost, { estimated: 0.08, settled: 0 })
})
test('references use the right SDK part, ratios and review preferences', () => {
  for (const kind of ['image', 'video', 'artifact']) {
    const r = requestFor({
      ...brief,
      reference: {
        name: 'ref',
        kind: kind === 'video' ? 'video' : 'image',
        url: 'https://example.org/media',
        artifact: kind === 'artifact' ? 'a1' : undefined,
      },
    })
    assert.ok(typeof r.input !== 'string')
    assert.equal(
      r.input[0].content[1].type,
      kind === 'image' ? 'input_image' : kind === 'video' ? 'input_file' : 'fal.input_artifact',
    )
    assert.equal(r.fal?.generation_settings_overrides?.preferences?.aspect_ratio, '4:3')
    assert.equal(r.fal?.generation_settings_overrides?.reviewBeforeGenerating, true)
  }
})
test('validation rejects private links, empty prompts and malformed identifiers', () => {
  for (const url of [
    'javascript:alert(1)',
    'http://media.org',
    'https://127.0.0.1',
    'https://localhost',
    'https://user:pwd@site.com',
  ])
    assert.equal(validLink(url), false)
  assert.equal(
    command.safeParse({
      action: 'create',
      key: crypto.randomUUID(),
      brief: { ...brief, prompt: ' ' },
    }).success,
    false,
  )
  assert.equal(command.safeParse({ action: 'read', id: '../private' }).success, false)
})
test('partial failure retains the playable file, skips thumbnails and unsafe URLs', async () => {
  const raw: AgentResponse = {
    id: 'r',
    status: 'failed',
    usage: null,
    error: { code: 'limit', message: 'Stopped early' },
    fal: {
      phase: 'finished',
      sequence_number: 12,
      conversation_id: 'c',
      pending_input_ids: [],
      final_artifact_ids: [],
    },
    output: [
      {
        type: 'fal.artifact',
        kind: 'media',
        media_type: 'video',
        id: 'v',
        revision: 1,
        files: [
          { role: 'thumbnail', url: 'https://example.org/t.jpg', mime_type: 'image/jpeg' },
          { role: 'primary', url: 'javascript:alert(1)', mime_type: 'video/mp4' },
          { role: 'output', url: 'https://example.org/v.mp4', mime_type: 'video/mp4' },
        ],
      },
    ],
  }
  const api = createFalClient({ credentials: 'test:local', fetch: async () => Response.json(raw) })
    .agent.responses
  const snap = present(await api.retrieve('r'))
  assert.equal(snap.error, 'Stopped early')
  assert.equal(snap.media.length, 1)
  assert.equal(snap.media[0].url, 'https://example.org/v.mp4')
})
