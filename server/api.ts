import { accounts } from './account.ts'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { createFalClient, AgentRequestError, type FalClient } from '@fal-ai/client'
import { command, execute, id, present } from './agent.ts'
import { usage, verify, type Credentials } from './connection.ts'
import { demoTransport } from './demo.ts'
import { z } from 'zod'
import { tasks, limit, formats } from '../shared/types.ts'

export function matchesFormat(data: Buffer, type: string) {
  if (data.length < 12) return false
  const bytes = data.toString('hex', 0, 12)
  switch (type) {
    case 'image/png':
      return bytes.startsWith('89504e470d0a1a0a')
    case 'image/jpeg':
      return bytes.startsWith('ffd8ff')
    case 'image/webp':
      return bytes.startsWith('52494646') && bytes.endsWith('57454250')
    case 'video/mp4':
      return (
        data.toString('ascii', 4, 8) === 'ftyp' &&
        !['avif', 'heic', 'mif1'].includes(data.toString('ascii', 8, 12))
      )
    case 'video/webm':
      return bytes.startsWith('1a45dfa3')
    default:
      return false
  }
}

function describe(status: number, demo: boolean) {
  switch (status) {
    case 401:
    case 403:
      return 'Access denied. Check the server key and its fal permissions.'
    case 402:
      return 'There are no credits available for this request. Check your fal balance.'
    case 404:
      return demo
        ? 'This sample expired. Start a new chat to try again.'
        : 'The agent could not find this task.'
    case 409:
      return 'This task changed. Refresh its status before continuing.'
    case 413:
      return 'The file is too large. Choose a file up to 20 MB.'
    case 422:
    case 400:
      return 'The request was rejected. Check the prompt and any reference link.'
    case 429:
      return 'Too many requests. Wait a moment and try again.'
    default:
      return 'The connection was interrupted. Retry to check this request.'
  }
}

export function createApp(
  key?: string,
  uploadKey?: string,
  client?: FalClient,
  readSettings?: () => Credentials,
  makeClient = createFalClient,
  accountDirectory?: string,
) {
  const app = express()
  let demo = !key
  let verified = false
  let fal =
    client ??
    makeClient(demo ? { credentials: 'local:demo', fetch: demoTransport() } : { credentials: key })
  let storage = uploadKey && !demo ? makeClient({ credentials: uploadKey }).storage : fal.storage
  app.disable('x-powered-by')
  // Single-user workstation only. Reject other hosts, cross-origin and simple form writes.
  app.use((req, res, next) => {
    const host = req.get('host') || ''
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return res.sendStatus(403)
    res.set({
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    })
    next()
  })
  const guard: RequestHandler = (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (req.method === 'GET') return next()
    if (
      (req.get('origin') && req.get('origin') !== 'http://' + req.get('host')) ||
      req.get('x-forma') !== (demo ? 'demo' : 'live')
    ) {
      return res.status(403).json({ error: 'Studio mode or origin changed. Reload this page.' })
    }
    next()
  }
  app.use('/api', guard)
  if (accountDirectory) accounts(app, accountDirectory, () => demo)
  app.get('/api/config', (_, res) => {
    res.json({ demo })
  })
  app.post('/api/connection', async (_req, res) => {
    if (demo && !readSettings)
      return res
        .status(403)
        .json({ error: 'This server runs samples only. Start Forma with npm run dev to connect.' })
    verified = false
    const next = readSettings ? readSettings() : { key, uploadKey }
    if (!next.key)
      return res
        .status(400)
        .json({ error: 'No key found. Save FAL_KEY in the Forma .env file, then check again.' })
    if (!/^[^:\s]+:[^:\s]+$/.test(next.key))
      return res.status(400).json({
        error: 'Check the key format. Copy both parts of the fal key, including the colon.',
      })
    const candidate = next.key === key ? fal : makeClient({ credentials: next.key })
    const connection = await verify(candidate.agent)
    // Commit both clients together only after fal has authenticated the key.
    const nextStorage = next.uploadKey
      ? makeClient({ credentials: next.uploadKey }).storage
      : candidate.storage
    fal = candidate
    storage = nextStorage
    key = next.key
    demo = false
    verified = true
    res.json(connection)
  })
  // Check again after parsing. Another tab may have switched modes mid-upload.
  app.post('/api/models', express.json({ limit: '1kb' }), guard, async (req, res) => {
    if (demo || !verified)
      return res.status(403).json({ error: 'Verify fal access to browse generation models.' })
    const p = z
      .object({ category: z.enum(tasks), keywords: z.string().trim().max(70).optional() })
      .safeParse(req.body)
    if (!p.success) return res.status(400).json({ error: 'Select a supported output type.' })
    const { category, keywords } = p.data
    const result = await fal.agent.models.list(
      { categories: [category], limit: 60, ...(keywords ? { keywords } : {}) },
      { timeoutMs: 12000 },
    )
    const models = result.items
      .filter((m) => m.category === category)
      .map((m) => ({ id: m.modelId || m.id, title: m.title }))
      .filter((m) => typeof m.title === 'string' && /^[\w.-]+(?:\/[\w.-]+)+$/.test(m.id))
    res.json(models)
  })
  app.post('/api/usage', express.json({ limit: '1kb' }), guard, async (req, res) => {
    if (demo) return res.status(403).json({ error: 'Samples use no credits.' })
    const conversation = id.safeParse(req.body?.conversation)
    if (!conversation.success) return res.status(400).json({ error: 'Invalid conversation.' })
    res.json(await usage(fal.agent, conversation.data))
  })
  app.post('/api/task', express.json({ limit: '96kb' }), guard, async (req, res) => {
    const parsed = command.safeParse(req.body)
    if (!parsed.success)
      return res.status(400).json({ error: 'Check the prompt, reference and answers.' })
    const sample = demo
    if (!sample && !verified && ['create', 'answer'].includes(parsed.data.action))
      return res.status(403).json({ error: 'Verify fal access in the connection panel first.' })
    const r = await execute(fal.agent.responses, parsed.data)
    res.json(present(r, sample))
  })
  app.post('/api/upload', express.raw({ type: [...formats], limit }), guard, async (req, res) => {
    if (demo) return res.status(403).json({ error: 'File uploads require live mode.' })
    if (!verified) return res.status(403).json({ error: 'Verify fal access before uploading.' })
    const type = req.get('content-type') || ''
    if (!Buffer.isBuffer(req.body) || !matchesFormat(req.body, type))
      return res.status(400).json({ error: 'Choose a valid JPEG, PNG, WebP, MP4 or WebM.' })
    const url = await storage.upload(new Blob([new Uint8Array(req.body)], { type }))
    res.json({ url })
  })
  app.use('/api', (_, res) => {
    res.sendStatus(404)
  })
  const handler: ErrorRequestHandler = (e, _req, res, _next) => {
    const status = e instanceof AgentRequestError ? e.status : e?.status
    const code = typeof status === 'number' && status >= 400 && status <= 599 ? status : 502
    res.status(code).json({
      error:
        code === 403 && _req.path === '/connection'
          ? 'fal denied Agent access. An AGENT preset key is required. The standard API preset and Grants Create alone do not qualify.'
          : describe(code, demo),
    })
  }
  app.use('/api', handler)
  return app
}
