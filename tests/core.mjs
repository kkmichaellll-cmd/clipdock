import { parse, clean, uniqueNames } from '../lib/clips.ts'
import { archive, crc32 } from '../lib/files.ts'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
const first = 'https://x.com/name/status/320394858481'
const data = parse(
  'Introducing \uE0001\uE001\n[Opening clip](https://vt.tiktok.com/abc123/) ' +
    first +
    '?s=46\nhttps://example.org/article, (https://example.com/ocean.mp4).',
  new Map([['1', { label: 'Opening clip', url: first }]]),
)
assert.equal(data.entries.length, 3)
assert.equal(data.dupes, 1)
assert.equal(data.other, 1)
const labels = uniqueNames(data.entries.map((a) => a.label || a.base))
assert.deepEqual(labels, ['Opening clip', 'Opening clip (2)', 'ocean'])
assert.equal(clean('A: shot / 3?* .mp4'), 'A shot 3')
assert.equal(clean('CON'), '_CON')
assert.deepEqual(uniqueNames(['Èkó', 'èkó', 'Êkó']), ['Èkó', 'èkó (2)', 'Êkó'])
assert.equal(parse('nothing').entries.length, 0)
assert.equal(parse('http://127.0.0.1/test.mp4').entries.length, 0)
const files = [...labels, 'Été in Lagos'].map((name) => {
  const bytes = new TextEncoder().encode('data for ' + name)
  return { blob: new Blob([bytes]), name: name + '.mp4', crc: (crc32(bytes) ^ -1) >>> 0 }
})
const zip = archive(files)
assert.equal(crc32(new TextEncoder().encode('123456789')) ^ -1, 0xcbf43926 | 0)
if (process.argv[2]) writeFileSync(process.argv[2], new Uint8Array(await zip.arrayBuffer()))
console.log('Naming, URL detection, deduplication and ZIP checks passed.')

const { youtubeID, facebookLink, youtubeFile, facebookFile } = await import('../lib/platforms.ts')
const id = 'Aa1234567_-'
const forms = [
  'https://www.youtube.com/watch?v=' + id + '&list=99',
  'https://youtu.be/' + id + '?si=hello',
  'https://m.youtube.com/shorts/' + id,
  'https://youtube.com/embed/' + id,
  'https://www.youtube-nocookie.com/embed/' + id,
]
for (const link of forms) assert.equal(youtubeID(new URL(link)), id)
assert.equal(parse(forms.join(' ')).entries.length, 1)
assert.equal(youtubeID(new URL('https://youtube.com/playlist?list=abc')), null)
assert.equal(youtubeID(new URL('https://youtube.com.example.net/watch?v=' + id)), null)
assert.equal(
  facebookLink(new URL('https://m.facebook.com/reel/12345678/?mibextid=hi')),
  'https://www.facebook.com/reel/12345678',
)
assert.equal(facebookLink(new URL('https://fb.watch/abcde/?foo=bar')), 'https://fb.watch/abcde/')
assert.equal(
  facebookLink(new URL('https://www.facebook.com/share/v/AFSD5432/?p=foo')),
  'https://www.facebook.com/share/v/AFSD5432/',
)
assert.equal(
  facebookLink(new URL('https://www.facebook.com/watch/?v=12345678&fbclid=32')),
  'https://www.facebook.com/watch/?v=12345678',
)
assert.equal(facebookLink(new URL('https://facebook.com.invalid/reel/12345678')), null)
assert.equal(facebookLink(new URL('https://facebook.com/login.php')), null)
const fb = JSON.stringify({
  sd_src: 'https://video.fbcdn.net/a.mp4',
  hd_src: 'https://video.fbcdn.net/b.mp4',
})
assert.equal(facebookFile(fb), 'https://video.fbcdn.net/b.mp4')
const format = {
  mimeType: 'video/mp4',
  audioQuality: 'AUDIO_QUALITY_MEDIUM',
  url: 'https://rr.googlevideo.com/videoplayback?dummy=1',
}
const yt = (status, form) =>
  'var ytInitialPlayerResponse = ' +
  JSON.stringify({
    playabilityStatus: { status },
    videoDetails: { videoId: id },
    streamingData: { formats: [form] },
  }) +
  ';'
assert.equal(youtubeFile(yt('OK', format), id), format.url)
assert.equal(youtubeFile(yt('LOGIN_REQUIRED', format), id), null)
assert.equal(youtubeFile(yt('OK', { ...format, signatureCipher: 'protected' }), id), null)
assert.equal(youtubeFile(yt('OK', { ...format, url: 'https://example.org/not-a-video' }), id), null)
console.log('Facebook and YouTube link parsing and media checks passed.')

const {tikTokFile}=await import('../lib/clips.ts')
const wmplay='https://v16m.tiktokcdn-us.com/a.mp4', play='https://v16m.tiktokcdn-us.com/b.mp4'
const requested=[]
const videos=async url=>{
  requested.push(url)
  return url===wmplay ? new Response('missing',{status:404}):new Response(new Uint8Array(64),{headers:{'Content-Type':'video/mp4'}})
}
assert.ok((await tikTokFile({wmplay,play},videos)).ok)
assert.deepEqual(requested,[wmplay,play])
requested.length=0
assert.ok((await tikTokFile({wmplay,play,wm_size:0},videos)).ok)
assert.deepEqual(requested,[play])
await assert.rejects(tikTokFile({wmplay,play},async()=>new Response('',{status:403})),/denied/)
await assert.rejects(tikTokFile({play:'https://evil.example/a.mp4'},videos),/No usable/)
assert.equal(parse('https://vt.tiktok.com/ABC/ https://vt.tiktok.com/DEF/ https://vt.tiktok.com/ABC/').dupes,1)
console.log('TikTok missing file, empty variant, host validation and duplicate checks passed.')

const {retrieve,splitFiles}=await import('../lib/files.ts')
const originalFetch=globalThis.fetch
const requests=[]
try {
  globalThis.fetch=async (url,options)=>{
    if(url!=='/api/video') throw new Error('Network offline')
    requests.push(JSON.parse(options.body))
    if(requests.length===1)return new Response('Unavailable',{status:502})
    return new Response('0000ftypisom0000000000000000',{headers:{'content-type':'video/mp4'}})
  }
  const item={platform:'TikTok',url:'https://vt.tiktok.com/ABC/'}
  const media=await retrieve(item,'Opening clip',true,new AbortController().signal,()=>{},1024)
  assert.equal(media.name,'Opening clip.mp4')
  assert.deepEqual(requests.map(x=>x.refresh),[false,true])
  assert.deepEqual(splitFiles(Array(17).fill(media),true).map(g=>g.length),[16,1])
  const big={blob:{size:33*1048576}}
  assert.equal(splitFiles([big,big],true).length,2)
  assert.equal(splitFiles([big,big],false).length,1)
  console.log('TikTok retry, filename and mobile archive splitting passed.')
} finally { globalThis.fetch=originalFetch }

const repeatedUrl='https://vt.tiktok.com/ABCDE/'
const ranges=['Opening (0:14–0:26)','1:20 - 1:45','00:00:14—00:00:26','Full video','1:05:07 to 1:05:09']
const script=ranges.map(r=>'['+r+']('+repeatedUrl+')').join('\n')
const cuts=parse(script)
assert.equal(cuts.dupes,1)
assert.equal(new Set(cuts.entries.map(e=>e.id)).size,4)
assert.deepEqual(cuts.entries.map(e=>e.cut && [e.cut.start,e.cut.end]),[[14,26],[80,105],undefined,[3907,3909]])
assert.equal(parse(script,new Map(),false).entries.length,1)
for(const invalid of ['0:25-0:12','1:67–2:05','0:01–0:01']) assert.ok(parse('['+invalid+']('+repeatedUrl+')').entries[0].invalid)
console.log('Range parsing, repeated links, full video and invalid times passed.')

const {summarize}=await import('../lib/duration.ts')
const timed=parse(['0:14–0:26','1:20–1:45','2:05–3:10','0:14–0:26','Full'].map(r=>'['+r+']('+repeatedUrl+')').join(' ')).entries
assert.equal(timed.length,4)
assert.deepEqual(summarize(timed,{}),{time:'00:01:42',unknown:1,invalid:0})
assert.equal(summarize(timed.slice(1),{}).time,'00:01:30')
assert.equal(summarize(timed,{[timed[3].id]:{seconds:3600.25}}).time,'01:01:42.25')
assert.equal(summarize(timed.slice(3),{}).time,'—')
console.log('Clip duration, removal, deduplication and partial totals passed.')

const report='[Intro 0:11–0:17](https://www.bbc.com/news/videos/abc) [Report](https://edition.cnn.com/videos/news/abc) https://www.aljazeera.com/news/2025/3/3/report https://example.org/article'
assert.deepEqual(parse(report).entries.map(i=>i.platform),['BBC','CNN','Al Jazeera'])
const allPages=parse(report,new Map(),true,true)
assert.equal(allPages.entries.at(-1).platform,'Webpage')
assert.equal(summarize(allPages.entries,{}).time,'00:00:06')
assert.equal(parse('https://bbc.com.evil.test/story').entries.length,0)
assert.equal(parse('https://www.bbc.co.uk/news/test').entries[0].platform,'BBC')
assert.equal(parse('https://example.org/test.pdf',new Map(),true,true).entries.length,0)

const {sourceKey,localSource,pause}=await import('../lib/recovery.ts')
const pair=parse('[0:00-0:55](https://youtu.be/Aa1234567_-) [0:55-0:57](https://www.youtube.com/watch?v=Aa1234567_-)').entries
assert.equal(pair.length,2)
assert.equal(sourceKey(pair[0]),sourceKey(pair[1]))
const stop=new AbortController()
const testFile=new File(['0000ftypisom',new Uint8Array(64)],'test.mp4')
const local=await localSource(testFile,true,stop.signal)
assert.equal(local.crc,(crc32(new Uint8Array(await testFile.arrayBuffer()))^-1)>>>0)
await assert.rejects(localSource(new File(['text'],'bad.mp4'),true,stop.signal))
const waitingForVideo=pause(6000,stop.signal)
stop.abort()
await assert.rejects(waitingForVideo)
console.log('YouTube source matching, local media and cancellation passed.')

try {
  globalThis.fetch=async (url,options)=>{
    assert.equal(JSON.parse(options.body).compact,undefined)
    return new Response('0000ftypisom0000000000000000',{headers:{'content-type':'video/mp4'}})
  }
  await retrieve(pair[0],'Test',true,new AbortController().signal,()=>{},1024,true)
} finally {globalThis.fetch=originalFetch}
const {bySize}=await import('../lib/clips.ts')
const choices=[250,145,95,60].map((mb,i)=>({bytes:mb*1000000,quality:[1080,720,480,360][i]}))
assert.equal(bySize(choices)[0].quality,480)
assert.equal(bySize(choices.slice(0,2))[0].quality,720)
assert.equal(bySize([...choices,{bytes:120000000,quality:1080}])[0].quality,1080)
requested.length=0
await tikTokFile({wmplay,play,wm_size:245000000,size:130000000},videos)
assert.deepEqual(requested,[play])
