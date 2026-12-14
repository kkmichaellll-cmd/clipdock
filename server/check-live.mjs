// Optional live test for public links the operator is authorized to download.
// Runs through the same authenticated API and verifies container bytes.
import { server } from './index.mjs'
import { randomBytes } from 'node:crypto'
import { kind, httpLink } from '../lib/clips.ts'

const urls = process.argv.slice(2)
if (!urls.length) {
  console.error('Supply a public YouTube or Facebook URL as an argument.')
  process.exit(2)
}
const password = randomBytes(24).toString('hex')
const app = server(password)
await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
const address = 'http://127.0.0.1:' + app.address().port
try {
  for (const url of urls) {
    const parsed = httpLink(url)
    const platform = parsed && kind(parsed)
    if (!['Facebook', 'YouTube'].includes(platform)) {
      console.error('Unsupported URL')
      process.exitCode = 1
      continue
    }
    const r = await fetch(address + '/api/video', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Basic ' + Buffer.from('kenny:' + password).toString('base64'),
      },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(520000),
    })
    if (!r.ok) {
      console.error(platform, 'failed.', (await r.json()).message)
      process.exitCode = 1
      continue
    }
    let bytes = 0,
      header = Buffer.alloc(0)
    for await (const chunk of r.body) {
      bytes += chunk.length
      if (header.length < 16) header = Buffer.concat([header, chunk.subarray(0, 16)])
    }
    if (bytes !== Number(r.headers.get('content-length')) || header.subarray(4, 8).toString() !== 'ftyp') {
      console.error(platform, 'failed. Invalid or incomplete media.')
      process.exitCode = 1
    } else console.log(platform, 'passed.', bytes, 'MP4 bytes received and discarded.')
  }
} finally {
  app.close()
}
