import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { requestFor } from '../server/agent.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createFalClient } from '@fal-ai/client'
import { createApp, matchesFormat } from '../server/api.ts'
import { settings } from '../server/connection.ts'

async function serve(app: ReturnType<typeof createApp>, work: (url: string) => Promise<void>) {
  const listener = app.listen(0, '127.0.0.1')
  try {
    await once(listener, 'listening')
    const addr = listener.address()
    assert.ok(addr && typeof addr === 'object')
    await work('http://127.0.0.1:' + addr.port + '/api/')
  } finally {
    listener.close()
  }
}
const payload = {
  action: 'create',
  key: crypto.randomUUID(),
  brief: { prompt: 'A silver sphere above a meadow', mode: 'Auto', ratio: 'Auto' },
}
function options(body: unknown, mode = 'demo') {
  return {
    method: 'POST',
    headers: { 'X-Forma': mode, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}
test('HTTP demo can return an image with no external credentials', async () => {
  await serve(createApp(), async (url) => {
    assert.deepEqual(await (await fetch(url + 'config')).json(), { demo: true })
    const response = await fetch(url + 'task', options(payload))
    const { id } = await response.json()
    assert.ok(id)
    for (let i = 0; i < 3; i++) {
      const r = await (await fetch(url + 'task', options({ action: 'read', id }))).json()
      assert.equal(r.sequence, 2 + i)
      if (i === 2) assert.equal(r.media[0].url, '/ideas/orbit.webp')
    }
  })
})
test('HTTP rejects mismatched mode, cross-origin posts, invalid commands and demo uploads', async () => {
  await serve(createApp(), async (url) => {
    const cross = options(payload)
    assert.equal(
      (
        await fetch(url + 'task', {
          ...cross,
          headers: { ...cross.headers, origin: 'https://example.org' },
        })
      ).status,
      403,
    )
    assert.equal((await fetch(url + 'task', options(payload, 'live'))).status, 403)
    assert.equal((await fetch(url + 'task', options({ action: 'read', id: '' }))).status, 400)
    assert.equal((await fetch(url + 'upload', options({}))).status, 403)
  })
})
test('live-mode transport with a stubbed 402 preserves the key on server and reports credits', async () => {
  const fakeKey = 'fake:local-only'
  let calls = 0
  const client = createFalClient({
    credentials: fakeKey,
    fetch: async (url, init) => {
      if (String(url).endsWith('/agent/models/agent'))
        return Response.json([{ id: 'agent', label: 'Agent' }])
      calls++
      assert.match(String(url), /\/responses$/)
      const headers = new Headers(init?.headers)
      assert.equal(headers.get('Authorization'), 'Key ' + fakeKey)
      assert.equal(headers.get('Idempotency-Key'), payload.key)
      return Response.json({ error: { message: 'private provider details' } }, { status: 402 })
    },
  })
  await serve(createApp(fakeKey, undefined, client), async (url) => {
    assert.deepEqual(await (await fetch(url + 'config')).json(), { demo: false })
    assert.equal((await fetch(url + 'task', options(payload, 'live'))).status, 403)
    assert.ok((await fetch(url + 'connection', options({}, 'live'))).ok)
    const res = await fetch(url + 'task', options(payload, 'live'))
    assert.equal(res.status, 402)
    const body = await res.text()
    assert.match(body, /credits/)
    assert.doesNotMatch(body, /private|local-only/)
    assert.equal(calls, 1)
  })
})
test('basic file signatures catch mislabeled uploads', () => {
  const webp = Buffer.from('RIFF0000WEBPdata')
  assert.ok(matchesFormat(webp, 'image/webp'))
  assert.equal(matchesFormat(webp, 'image/jpeg'), false)
  assert.equal(matchesFormat(Buffer.from('abc'), 'video/mp4'), false)
  assert.ok(matchesFormat(Buffer.from('0000ftypisom'), 'video/mp4'))
  assert.equal(matchesFormat(Buffer.from('0000ftypavif'), 'video/mp4'), false)
})

test('key lookup uses one source for a pair, and supports FAL_KEY and separate storage', () => {
  assert.equal(settings({ FAL_KEY_ID: 'abc' }, { FAL_KEY_SECRET: 'xyz' }).key, undefined)
  assert.equal(settings({ FAL_KEY: ' ' }, { FAL_KEY: ' file:value ' }).key, 'file:value')
  assert.deepEqual(
    settings(
      { FAL_KEY_ID: 'abc', FAL_KEY_SECRET: 'xyz' },
      { FAL_KEY: 'file:value', FAL_UPLOAD_KEY: 'up:key', PORT: '4444' },
    ),
    { key: 'abc:xyz', uploadKey: 'up:key', port: 4444 },
  )
})

test('forced demo cannot connect, request costs or accept a browser key', async () => {
  await serve(createApp(), async (url) => {
    assert.equal((await fetch(url + 'connection', options({ key: 'client:secret' }))).status, 403)
    assert.equal((await fetch(url + 'usage', options({ conversation: 'c' }))).status, 403)
    assert.deepEqual(await (await fetch(url + 'config')).json(), { demo: true })
  })
})

test('connecting checks a server key with a single model read, protects secrets and isolates modes', async () => {
  let key = ''
  const methods: string[] = []
  const connection = createApp(
    undefined,
    undefined,
    undefined,
    () => ({ key }),
    (config) =>
      createFalClient({
        ...config,
        fetch:
          config?.fetch ??
          (async (url, init) => {
            methods.push(String(init?.method))
            assert.match(String(url), /\/agent\/models\/agent$/)
            assert.equal(new Headers(init?.headers).get('authorization'), 'Key ' + key)
            if (key === 'bad:secret')
              return Response.json({ error: { message: key } }, { status: 401 })
            if (key === 'empty:secret') return Response.json([])
            return Response.json([{ id: 'model-one', label: 'Test model', hidden: key }])
          }),
      }),
  )
  await serve(connection, async (url) => {
    const check = () => fetch(url + 'connection', options({ key: 'other:key' }))
    assert.equal((await check()).status, 400)
    key = 'invalid'
    assert.equal((await check()).status, 400)
    assert.equal(methods.length, 0)
    key = 'bad:secret'
    const denied = await check()
    assert.equal(denied.status, 401)
    assert.doesNotMatch(await denied.text(), /secret/)
    key = 'empty:secret'
    assert.equal((await check()).status, 502)
    assert.deepEqual(await (await fetch(url + 'config')).json(), { demo: true })
    key = 'good:secret'
    assert.deepEqual(await (await check()).json(), {
      models: [{ id: 'model-one', label: 'Test model' }],
    })
    assert.deepEqual(await (await fetch(url + 'config')).json(), { demo: false })
    assert.equal((await fetch(url + 'task', options(payload))).status, 403)
    assert.deepEqual(methods, ['GET', 'GET', 'GET'])
  })
})

test('SDK conversation costs exclude unpriced requests and preserve sub-cent values', async () => {
  const key = 'test:costs'
  const client = createFalClient({
    credentials: key,
    fetch: async (path, init) => {
      assert.equal(init?.method, 'GET')
      assert.match(String(path), /\/conversations\/chat_123\/generation-summary$/)
      return Response.json({
        totalCostNanoUsd: 12_500_000,
        pricedRequestCount: 2,
        unpricedRequestCount: 1,
        models: [{ internal: true }],
      })
    },
  })
  await serve(createApp(key, undefined, client), async (url) => {
    const request = (conversation: string) =>
      fetch(url + 'usage', options({ conversation }, 'live'))
    assert.equal((await request('../other')).status, 400)
    assert.deepEqual(await (await request('chat_123')).json(), {
      totalUsd: 0.0125,
      priced: 2,
      unpriced: 1,
    })
  })
})

test('one local owner, session revocation, persistent storage and mode isolation', async () => {
  const path = await mkdtemp(join(tmpdir(), 'forma-test-'))
  try {
    const profile = { name: 'Demo', password: 'test-only-phrase' }
    await serve(
      createApp(undefined, undefined, undefined, undefined, undefined, path),
      async (url) => {
        const register = async (body: unknown) => fetch(url + 'account/register', options(body))
        assert.equal((await fetch(url + 'workspace')).status, 401)
        assert.equal((await fetch(url + 'connection', options({}))).status, 401)
        assert.equal((await register({ ...profile, password: 'too short' })).status, 400)
        const response = await register(profile)
        assert.equal(response.status, 200)
        const session = response.headers.get('set-cookie')!
        assert.match(session, /HttpOnly/i)
        assert.match(session, /SameSite=Strict/i)
        assert.equal(
          (await readFile(join(path, 'owner.json'), 'utf8')).includes(profile.password),
          false,
        )
        const cookie = session.split(';')[0]
        assert.equal((await register(profile)).status, 409)
        const post = async (action: string, body: unknown) => {
          const o = options(body)
          return fetch(url + action, { ...o, headers: { ...o.headers, cookie } })
        }
        assert.ok((await post('workspace', { chats: '[]' })).ok)
        assert.ok((await post('workspace', { skills: '["Portrait"]' })).ok)
        assert.equal((await post('workspace', { unknown: true })).status, 400)
        const get = (cookie: string, mode = 'demo') =>
          fetch(url + 'workspace', { headers: { cookie, 'X-Forma': mode } })
        assert.equal((await get(cookie, 'live')).status, 409)
        assert.ok((await post('account/logout', {})).ok)
        assert.equal((await get(cookie)).status, 401)
        assert.equal(
          (await post('account/login', { ...profile, password: 'not the password' })).status,
          401,
        )
        const login = await post('account/login', profile)
        const newCookie = login.headers.get('set-cookie')!.split(';')[0]
        assert.notEqual(newCookie, cookie)
        assert.deepEqual(await (await get(newCookie)).json(), {
          chats: '[]',
          skills: '["Portrait"]',
        })
      },
    )
    await serve(
      createApp('fake:local', undefined, undefined, undefined, undefined, path),
      async (url) => {
        assert.equal((await fetch(url + 'task', options(payload, 'live'))).status, 401)
        const login = await fetch(url + 'account/login', options(profile, 'live'))
        const cookie = login.headers.get('set-cookie')!.split(';')[0]
        assert.deepEqual(
          await (await fetch(url + 'workspace', { headers: { cookie, 'X-Forma': 'live' } })).json(),
          {},
        )
      },
    )
  } finally {
    await rm(path, { recursive: true, force: true })
  }
})
test('model preferences follow the output and reference type', () => {
  const endpoint = 'studio/model'
  for (const [mode, task] of [
    ['Audio', 'sound-effects'],
    ['3D', 'image-to-3d'],
    ['Video', 'text-to-video'],
    ['Image', 'text-to-image'],
  ] as const) {
    const q = requestFor({ prompt: 'test', mode, ratio: '4:3', endpoint, resolution: '720p' })
    const settings = q.fal?.generation_settings_overrides
    assert.deepEqual(settings?.preferredModels, { [task]: endpoint })
    if (mode === 'Audio' || mode === '3D') assert.equal(settings?.preferences, undefined)
  }
  const q = requestFor({
    prompt: 'animate',
    mode: 'Video',
    ratio: 'Auto',
    endpoint,
    reference: { kind: 'image', name: 'Draft', url: '', artifact: 'a' },
  })
  assert.deepEqual(q.fal?.generation_settings_overrides?.preferredModels, {
    'image-to-video': endpoint,
  })
})
test('sample sound and 3D results preserve their playable formats', async () => {
  await serve(createApp(), async (url) => {
    for (const [mode, path] of [
      ['Audio', 'shore.wav'],
      ['3D', 'flacon.glb'],
    ]) {
      const { id } = await (
        await fetch(
          url + 'task',
          options({ ...payload, key: crypto.randomUUID(), brief: { ...payload.brief, mode } }),
        )
      ).json()
      for (let i = 0; i < 3; i++) {
        const result = await (await fetch(url + 'task', options({ action: 'read', id }))).json()
        if (i === 2) {
          assert.equal(result.media[0].kind, mode.toLowerCase())
          assert.equal(result.media[0].url, '/ideas/' + path)
        }
      }
    }
  })
})
test('model search requires verification, filters category and returns only public fields', async () => {
  const fake = 'fake:sample'
  const client = createFalClient({
    credentials: fake,
    fetch: async (url) => {
      if (String(url).endsWith('/agent/models/agent'))
        return Response.json([{ id: 'a', label: 'Agent' }])
      return Response.json({
        items: [
          {
            model_id: 'studio/test',
            id: 'studio/test',
            title: 'Test',
            category: 'text-to-image',
            extra: 'secret',
          },
          { id: 'studio/other', title: 'Wrong kind', category: 'text-to-video' },
        ],
      })
    },
  })
  await serve(createApp(fake, undefined, client), async (url) => {
    const catalog = (category: string) => fetch(url + 'models', options({ category }, 'live'))
    assert.equal((await catalog('text-to-image')).status, 403)
    assert.ok((await fetch(url + 'connection', options({}, 'live'))).ok)
    assert.equal((await catalog('unknown')).status, 400)
    assert.deepEqual(await (await catalog('text-to-image')).json(), [
      { title: 'Test', id: 'studio/test' },
    ])
  })
})
