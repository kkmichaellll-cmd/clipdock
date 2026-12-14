import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { server } from '../server/index.mjs'
import { normalize, explain, argumentsFor } from '../server/media.mjs'

test('Individual videos only. No other hosts or cookie input.', async () => {
  const signal = new AbortController().signal
  const { site, url } = await normalize('https://youtu.be/Aa1234567_-?list=foo&t=23', signal)
  assert.equal(site, 'YouTube')
  assert.equal(url, 'https://www.youtube.com/watch?v=Aa1234567_-')
  for (const invalid of [
    'file:///etc/passwd',
    'https://youtube.com/playlist?list=foo',
    'https://notyoutube.com/watch?v=Aa1234567_-',
    'https://m.facebook.com/login',
    'https://youtube.com@127.0.0.1/video',
    'https://www.youtube.com/watch?v=foo',
    'https://www.youtube.com.evil.test/watch?v=Aa1234567_-',
  ]) {
    await assert.rejects(normalize(invalid, signal))
  }
  for (const service of ['YouTube', 'Facebook']) {
    const a = argumentsFor(service, url)
    assert.deepEqual(a.slice(-2), ['--', url])
    assert.ok(a.includes('--no-playlist'))
    assert.ok(!a.some((arg) => arg.includes('cookie')))
  }
  assert.match(explain('SERVER ERROR 403', 'YouTube'), /refused/)
  assert.match(explain('Sign in to continue', 'Facebook'), /sign-in/)
})
test('Private site, build output, and server endpoints', async (t) => {
  const password = randomBytes(20).toString('hex')
  const app = server(password)
  await new Promise((done) => app.listen(0, '127.0.0.1', done))
  t.after(() => app.close())
  const origin = 'http://127.0.0.1:' + app.address().port
  const headers = {
    authorization: 'Basic ' + Buffer.from('kenny:' + password).toString('base64'),
    'content-type': 'application/json',
  }
  const hit = (url, init) => fetch(origin + url, init)
  assert.equal((await hit('/')).status, 401)
  assert.equal((await hit('/health')).status, 200)
  assert.equal((await hit('/api/video', { method: 'POST' })).status, 401)
  assert.equal((await hit('/server/index.mjs', { headers })).status, 404)
  const html = await (await hit('/', { headers })).text()
  assert.ok(html.includes('ClipDock'))
  for (const file of html.match(/\/assets\/[\w-]+\.(?:css|js)/g))
    assert.equal((await hit(file, { headers })).status, 200)
  const body = JSON.stringify({ url: 'https://youtube.com/watch?v=bad' })
  assert.equal((await hit('/api/video', { headers, method: 'POST', body })).status, 400)
  assert.equal(
    (
      await hit('/api/video', {
        headers: { ...headers, origin: 'https://untrusted.example' },
        method: 'POST',
        body,
      })
    ).status,
    403,
  )
})
