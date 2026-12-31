import express from 'express'
import { resolve } from 'node:path'
import { createApp } from './api.ts'
import { localSettings } from './connection.ts'

const forcedDemo = process.argv.includes('--demo')
const { key, uploadKey, port } = forcedDemo
  ? { key: undefined, uploadKey: undefined, port: Number(process.env.PORT || 4242) }
  : localSettings()
const app = createApp(
  key,
  uploadKey,
  undefined,
  forcedDemo ? undefined : localSettings,
  undefined,
  resolve('.data'),
)
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    server: {
      middlewareMode: true,
      hmr: false,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.data/**'] },
    },
    appType: 'spa',
  })
  app.use(vite.middlewares)
} else {
  app.use(express.static(resolve('dist')))
}
app.listen(port, '127.0.0.1', () => {
  console.log(
    'Forma · ' + (key ? 'fal key configured' : 'free demo') + ' · http://127.0.0.1:' + port,
  )
})
