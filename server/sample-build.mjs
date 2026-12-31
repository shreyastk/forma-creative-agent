import { readFileSync, writeFileSync } from 'node:fs'
const target = 'dist-sample/index.html'
const html = readFileSync(target, 'utf8')
// model-viewer compiles its bundled WebAssembly decoder. JavaScript evaluation stays disabled.
const policy =
  "default-src 'self'; connect-src 'self' blob: data:; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; media-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'"
if (!html.includes('<!-- SAMPLE_POLICY -->')) throw Error('Missing sample policy marker')
writeFileSync(
  target,
  html.replace(
    '<!-- SAMPLE_POLICY -->',
    '<meta http-equiv="Content-Security-Policy" content="' + policy + '">',
  ),
)
writeFileSync('dist-sample/.nojekyll', '')
