import express, { type Express } from 'express'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'

// One owner per loopback installation. No auth or credentials are shipped with the static tour.
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  )
}
const details = z.object({
  name: z.string().trim().min(2).max(40),
  password: z.string().min(12).max(180),
})
const ttl = 12 * 60 * 60
export function accounts(app: Express, folder: string, demo: () => boolean) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const owner = join(folder, 'owner.json')
  const data = () => join(folder, demo() ? 'samples.json' : 'live.json')
  const sessions = new Map<string, number>()
  let attempts: number[] = []
  app.use('/api', (req, res, next) => {
    const token =
      req.headers.cookie?.match(/(?:^|;\s*)forma_session=([a-f0-9]{64})(?:;|$)/)?.[1] || ''
    const valid = (sessions.get(token) || 0) > Date.now()
    res.locals.token = token
    res.locals.signedIn = valid
    if (req.path === '/config' || req.path.startsWith('/account/')) return next()
    if (!valid && (!demo() || req.path === '/connection' || req.path === '/workspace'))
      return res
        .status(401)
        .json({ error: 'Sign in to the local studio before connecting to fal.' })
    next()
  })
  app.get('/api/account/status', (_req, res) => {
    const registered = existsSync(owner)
    const name =
      res.locals.signedIn && registered ? JSON.parse(readFileSync(owner, 'utf8')).name : undefined
    res.json({ registered, name })
  })
  app.post('/api/account/:action', express.json({ limit: '2kb' }), async (req, res) => {
    const action = req.params.action
    if (action === 'logout') {
      sessions.delete(res.locals.token)
      res.clearCookie('forma_session', { path: '/api' })
      return res.json({ ok: true })
    }
    if (!['register', 'login'].includes(action)) return res.sendStatus(404)
    const registration = action === 'register'
    const parsed = details.safeParse(req.body)
    if (!parsed.success)
      return res
        .status(400)
        .json({ error: 'Use a 2–40 character name and a password of 12–180 characters.' })
    if (registration === existsSync(owner))
      return res.status(409).json({ error: 'Account status changed. Refresh and try again.' })
    attempts = attempts.filter((t) => Date.now() - t < 60000)
    if (attempts.length >= 8)
      return res.status(429).json({ error: 'Please wait one minute before trying again.' })
    attempts.push(Date.now())
    const { name, password } = parsed.data
    const record = registration
      ? { name, salt: randomBytes(16).toString('hex') }
      : JSON.parse(readFileSync(owner, 'utf8'))
    const key = await derive(password, record.salt)
    if (registration) {
      if (existsSync(owner)) return res.status(409).json({ error: 'An owner already exists.' })
      writeFileSync(owner, JSON.stringify({ ...record, hash: key.toString('hex') }), {
        flag: 'wx',
        mode: 0o600,
      })
    } else if (!timingSafeEqual(key, Buffer.from(record.hash, 'hex')) || record.name !== name)
      return res.status(401).json({ error: 'Check the username and password.' })
    attempts = []
    for (const [k, expires] of sessions) if (expires < Date.now()) sessions.delete(k)
    sessions.delete(res.locals.token)
    const token = randomBytes(32).toString('hex')
    sessions.set(token, Date.now() + ttl * 1000)
    res.cookie('forma_session', token, {
      path: '/api',
      httpOnly: true,
      sameSite: 'strict',
      maxAge: ttl * 1000,
    })
    res.json({ ok: true })
  })
  app.get('/api/workspace', (req, res) => {
    if (req.get('x-forma') !== (demo() ? 'demo' : 'live')) return res.sendStatus(409)
    res.json(existsSync(data()) ? JSON.parse(readFileSync(data(), 'utf8')) : {})
  })
  app.post('/api/workspace', express.json({ limit: '5mb' }), (req, res) => {
    if (req.get('x-forma') !== (demo() ? 'demo' : 'live')) return res.sendStatus(409)
    const saved = z
      .object({ chats: z.string().optional(), skills: z.string().optional() })
      .strict()
      .safeParse(req.body)
    if (!saved.success) return res.sendStatus(400)
    const file = data()
    const previous = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
    writeFileSync(file + '.tmp', JSON.stringify({ ...previous, ...saved.data }), { mode: 0o600 })
    renameSync(file + '.tmp', file)
    res.json({ ok: true })
  })
}
