import test from 'node:test'
import assert from 'node:assert/strict'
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
test('Password-free site, build output, and server endpoints', async (t) => {
  const app = server()
  await new Promise((done) => app.listen(0, '127.0.0.1', done))
  t.after(() => app.close())
  const origin = 'http://127.0.0.1:' + app.address().port
  const headers = {
    'content-type': 'application/json',
  }
  const hit = (url, init) => fetch(origin + url, init)
  const home = await hit('/')
  assert.equal(home.status, 200)
  assert.equal(home.headers.has('www-authenticate'), false)
  assert.equal((await hit('/health')).status, 200)
  const invalid = await hit('/api/video', { method: 'POST' })
  assert.equal(invalid.status, 403)
  assert.equal(invalid.headers.has('www-authenticate'), false)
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

test('YouTube diagnostics distinguish verification from access and format errors', () => {
  for (const [reason, code] of [
    ["Sign in to confirm you’re not a bot. Use --cookies-from-browser", 'CHECK'],
    ['Sign in to confirm your age', 'AGE'],
    ['Private video. Sign in', 'PRIVATE'],
    ['HTTP Error 403: Forbidden', '403'],
    ['HTTP Error 429: Too Many Requests', 'RATE'],
    ['Requested format is not available', 'FORMAT'],
    ['Sign in to continue', 'AUTH'],
    ['No supported JavaScript runtime', 'JS']
  ]) {
    const message = explain('WARNING: cookies missing\nERROR: [youtube] video: '+reason, 'YouTube')
    assert.ok(message.startsWith('[YT-'+code+']'),message)
  }
})

test('News publisher dispatch and opt-in webpage processing',async()=>{
  const signal=new AbortController().signal
  for(const [host,site] of [['www.bbc.com','BBC'],['bbc.co.uk','BBC'],['edition.cnn.com','CNN'],['www.aljazeera.com','Al Jazeera']]){
    const target=await normalize('https://'+host+'/news/abc',signal)
    assert.equal(target.site,site)
    assert.ok(argumentsFor(site,target.url).includes('default,-generic'))
  }
  await assert.rejects(normalize('https://www.bbc.com.evil.example/news/a',signal))
  await assert.rejects(normalize('https://bbc.co.uk/iplayer/foo',signal))
  await assert.rejects(normalize('https://example.org/article',signal))
  assert.equal((await normalize('https://example.org/article',signal,true)).site,'Webpage')
  await assert.rejects(normalize('https://127.0.0.1/test',signal,true))
})

test('Smaller YouTube files prefer one MP4 and keep other publishers unchanged',()=>{
  const url='https://www.youtube.com/watch?v=1-DnHc8xszo'
  const smaller=argumentsFor('YouTube',url,true)
  assert.ok(smaller[smaller.indexOf('--format')+1].startsWith('b[ext=mp4][height<=720]/'))
  assert.ok(argumentsFor('YouTube',url).some(v=>v.includes('1080')))
  assert.deepEqual(argumentsFor('BBC',url,true),argumentsFor('BBC',url))
  assert.match(explain('ERROR: No space left on device','YouTube'),/YT-SPACE/)
  assert.match(explain('ERROR: Postprocessing: conversion failed','YouTube'),/YT-MERGE/)
})
