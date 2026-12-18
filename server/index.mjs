import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { extname } from 'node:path'
import { POST } from '../app/api/video/route.ts'
import { kind, httpLink } from '../lib/clips.ts'
import { download, Problem } from './media.mjs'

const digest = (v) => createHash('sha256').update(v).digest()
const types = {
  '.html': 'text/html; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
}
function fail(res, status, message) {
  if (res.destroyed) return
  if (res.headersSent) {
    res.destroy()
    return
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ message }))
}
export function server(password) {
  if (typeof password !== 'string' || password.length < 16 || !/^[\x21-\x7e]+$/.test(password))
    throw Error('Set CLIPDOCK_PASSWORD to at least 16 printable ASCII characters without spaces.')
  const expected = digest('Basic ' + Buffer.from('kenny:' + password).toString('base64'))
  return createServer(async (req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    )
    try {
      const path = req.url.split('?')[0]
      if (path === '/health' && req.method === 'GET') {
        res.end('ok')
        return
      }
      if (!timingSafeEqual(expected, digest(req.headers.authorization || ''))) {
        res.setHeader('WWW-Authenticate', 'Basic realm="ClipDock", charset="UTF-8"')
        return fail(res, 401, 'Sign in to ClipDock.')
      }
      if (path === '/api/video') {
        if (req.method !== 'POST') return fail(res, 405, 'Use POST.')
        if (
          !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '') ||
          req.headers['sec-fetch-site'] === 'cross-site' ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
        )
          return fail(res, 403, 'Open the ClipDock page to download.')
        const ctrl = new AbortController()
        res.on('close', () => {
          if (!res.writableFinished) ctrl.abort()
        })
        let text = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          text += chunk
          if (text.length > 12000) return fail(res, 413, 'Send one video link per request.')
        }
        let data
        try {
          data = JSON.parse(text)
        } catch {
          return fail(res, 400, 'Invalid JSON.')
        }
        const u = typeof data?.url === 'string' && httpLink(data.url)
        if (!u || u.protocol !== 'https:') return fail(res, 400, 'Paste a valid HTTPS video link.')
        if (['YouTube', 'Facebook'].includes(kind(u))) {
          try {
            return await download(data.url, ctrl.signal, res)
          } catch (err) {
            if (
              kind(u) !== 'Facebook' ||
              ctrl.signal.aborted ||
              res.headersSent ||
              !(err instanceof Problem) ||
              err.status !== 422 ||
              /sign-in|limit|refused/.test(err.message)
            )
              throw err
            // Some public videos are only advertised by the embedded player.
            const backup = await relay(text)
            if (!backup.ok) throw err
            return await stream(backup, res)
          }
        }
        return await stream(await relay(text), res)
      }
      if (!['GET', 'HEAD'].includes(req.method)) return fail(res, 405, 'Invalid method.')
      const file = path === '/' ? '/index.html' : path
      if (
        !/^\/(?:index\.html|favicon\.svg|OFL\.txt|dm\.woff2|assets\/[A-Za-z0-9_-]+\.(?:js|css|woff2|svg|wasm))$/.test(
          file,
        )
      )
        return fail(res, 404, 'Not found.')
      if(file.endsWith('.wasm')) res.setHeader('Cache-Control','private, max-age=604800, immutable')
      const bytes = await readFile(new URL('../dist' + file, import.meta.url))
      res.setHeader('Content-Type', types[extname(file)])
      res.end(req.method === 'HEAD' ? undefined : bytes)
    } catch (err) {
      if (err instanceof Problem) return fail(res, err.status, err.message)
      if (err.code === 'ENOENT') return fail(res, 404, 'Asset unavailable. Run npm run build.')
      fail(res, 502, 'The video service could not complete this request. Check the link or retry.')
    }
  })
}
function relay(body) {
  return POST(
    new Request('https://clipdock.invalid/api/video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    }),
  )
}
async function stream(response, res) {
  res.writeHead(response.status, Object.fromEntries(response.headers))
  if (!response.body) return res.end()
  await pipeline(Readable.fromWeb(response.body), res)
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 3000)
  server(process.env.CLIPDOCK_PASSWORD).listen(port, process.env.HOST || '127.0.0.1', () =>
    console.log('ClipDock is listening on port ' + port),
  )
}
