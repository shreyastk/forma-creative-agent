import { appendFile, readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { createFalClient, AgentRequestError } from '@fal-ai/client'
import { localSettings, verify } from './connection.ts'

async function readHidden() {
  if (!process.stdin.isTTY) throw new Error('tty')
  console.log('Use a fal key with AGENT permission from https://fal.ai/dashboard/keys')
  console.log('After verification it will be saved in the local .env file. Press Ctrl+C to cancel.')
  process.stdout.write('Paste your key and press Enter (input hidden): ')
  // Keep the terminal in raw mode and discard the line editor echo.
  const sink = new Writable({
    write(_chunk, _encoding, done) {
      done()
    },
  })
  const reader = createInterface({
    input: process.stdin,
    output: sink,
    terminal: true,
    historySize: 0,
  })
  const controller = new AbortController()
  reader.once('SIGINT', () => controller.abort())
  try {
    return (await reader.question('', { signal: controller.signal })).trim()
  } finally {
    reader.close()
    process.stdout.write('\n')
  }
}

async function connect() {
  const existing = localSettings().key
  const key = existing || (await readHidden())
  if (!/^[^:\s"'#\\]+:[^:\s"'#\\]+$/.test(key)) {
    console.error('Expected a fal key with both parts joined by a colon. No changes made.')
    process.exitCode = 1
    return
  }
  const result = await verify(createFalClient({ credentials: key }).agent)
  if (!existing) {
    if (localSettings().key) throw new Error('changed')
    const file = await readFile('.env', 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return ''
      throw error
    })
    // An empty FAL_KEY placeholder is common. Node reads the last assignment.
    const newline = file.includes('\r\n') ? '\r\n' : '\n'
    await appendFile(
      '.env',
      (file && !file.endsWith('\n') ? newline : '') + 'FAL_KEY=' + key + newline,
      { mode: 0o600 },
    )
  }
  console.log(
    'Verified access to ' + result.models.length + ' fal agent model(s). No media requested.',
  )
  console.log(
    'In Forma choose Connect fal, then Check and connect. If it is stopped, run npm start.',
  )
}

connect().catch((error: unknown) => {
  if (error instanceof AgentRequestError)
    console.error('fal access check failed. Check AGENT permission, the key and your connection.')
  else if (error instanceof Error && error.name === 'AbortError') console.error('Setup cancelled.')
  else console.error('Could not finish setup. Check your terminal, network and local .env file.')
  process.exitCode = 1
})
