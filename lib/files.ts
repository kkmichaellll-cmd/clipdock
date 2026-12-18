import { tikTokFile, matches, cdns, type Item } from './clips.ts'
export type Media = { name: string; blob: Blob; crc: number }
const table = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let j = 0; j < 8; j++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  table[i] = c
}
export function crc32(data: Uint8Array, crc = -1) {
  for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 255]
  return crc
}
class Denied extends Error {}
export async function retrieve(item:Item,name:string,thirdParty:boolean,signal:AbortSignal,report:(s:string)=>void,limit:number,allowFx=true,compact=false):Promise<Media>{
  try {
    return await attempt(item,name,thirdParty,signal,report,limit,allowFx,false,compact)
  } catch(err) {
    if (signal.aborted || item.platform!=='TikTok' || !thirdParty || err instanceof Denied ||
        /limit|photo post|sign.in|login|denied|busy|refused|private|verification/i.test(String(err))) throw err
    report('Refreshing TikTok link…')
    await new Promise(done=>setTimeout(done,2200))
    signal.throwIfAborted()
    return attempt(item,name,thirdParty,signal,report,limit,allowFx,true)
  }
}

async function attempt(
  item: Item,
  name: string,
  thirdParty: boolean,
  signal: AbortSignal,
  report: (s: string) => void,
  limit: number,
  allowFx = true,
  refresh = false,
  compact = false,
): Promise<Media> {
  const u = new URL(item.url)
  if (u.protocol !== 'https:') throw Error('Use a secure HTTPS link.')
  const browser = (url: string) => fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal })
  let r: Response | undefined
  if (item.platform === 'Video') {
    try {
      r = await browser(item.url)
    } catch {}
    if (!r?.ok && !matches(u.hostname, cdns))
      throw Error('The source does not allow a direct download in this browser.')
  }
  if (!r?.ok) {
    try {
      if (item.platform==='Webpage') report('Checking page…')
      r = await fetch('/api/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: item.url, thirdParty, refresh, ...(compact && item.platform==='YouTube'?{compact:true}:{}), ...(item.platform==='Webpage'?{webpage:true}:{}) }),
        signal,
      })
    } catch {}
  }
  if (r?.status===401) throw Error('Access was denied by the video source or hosting service. Check the original link.')
  let error = 'Couldn’t reach this video. Try again.'
  if (!r?.ok && !signal.aborted) {
    if (r)
      try {
        error = ((await r.json()) as { message: string }).message || error
      } catch {}
    // Some publishers support direct cross-origin delivery to the visitor.
    try {
      let source = ''
      if (item.platform === 'TikTok' && thirdParty && ![401,403,429].includes(r?.status || 0)) {
        report('Checking TikTok…')
        error = 'Couldn’t reach TikWM. Retry in a minute or use a direct video link.'
        const result: any = await (
          await browser('https://www.tikwm.com/api/?url=' + encodeURIComponent(u.origin + u.pathname))
        ).json()
        if (result.data?.images?.length) error = 'This TikTok is a photo post. Use a video link.'
        else {
          report('Fetching TikTok video…')
          try {
            r = await tikTokFile(result.data, browser, signal)
          } catch (err) {
            if (err instanceof Error) error = err.message
          }
        }
      } else if (item.platform === 'X' && allowFx) {
        report('Checking X…')
        const match = u.pathname.match(/\/status(?:es)?\/(\d+)(?:\/video\/(\d+))?/)
        if (match) {
          const result: any = await (await browser('https://api.fxtwitter.com/i/status/' + match[1])).json()
          error = 'No MP4 found for this X post. Check that it includes a public video.'
          source = result.tweet?.media?.videos?.[Number(match[2] || 1) - 1]?.url
        }
      }
      if (source?.startsWith('https://') && matches(new URL(source).hostname, cdns)) {
        report('Fetching video…')
        error = 'The video host declined the request. Retry or open the original post.'
        r = await browser(source)
      }
    } catch {}
  }
  if (!r?.ok || !r.body) {
    if (r && [403,429].includes(r.status)) throw new Denied(error)
    throw Error(error)
  }
  const size = Number(r.headers.get('content-length') || 0)
  const reader = r.body.getReader()
  let total = 0,
    crc = -1
  const parts: BlobPart[] = [],
    prefix = new Uint8Array(32)
  const limitMsg = 'Batch limit reached. Save fewer videos at a time (up to 450 MB).'
  try {
    if (size > limit) throw Error(limitMsg)
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (total < prefix.length) prefix.set(value.subarray(0, prefix.length - total), total)
      total += value.byteLength
      if (total > limit) throw Error(limitMsg)
      parts.push(value as Uint8Array<ArrayBuffer>)
      crc = crc32(value, crc)
      report(
        size ? Math.min(100, Math.floor((total * 100) / size)) + '%' : (total / 1048576).toFixed(1) + ' MB',
      )
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (total < 16 || (!r.headers.has('content-encoding') && size && total < size))
    throw Error('Incomplete download. Retry this video.')
  const blob = new Blob(parts, { type: r.headers.get('content-type') || 'video/mp4' })
  const magic = String.fromCharCode(...prefix)
  let ext = 'mp4'
  if (magic.startsWith('\x1a\x45\xdf\xa3')) ext = 'webm'
  else if (magic.startsWith('OggS')) ext = 'ogv'
  else if (['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(magic.slice(4, 8))) {
    if (magic.slice(8, 12) === 'qt  ' || blob.type.includes('quicktime')) ext = 'mov'
  } else throw Error('This host didn’t return a playable video file.')
  return { blob, name: name + '.' + ext, crc: (crc ^ -1) >>> 0 }
}
// ZIP store mode. Reuse the existing video Blobs so large batches need no second array buffer.
export function archive(files: Media[]) {
  const chunks: BlobPart[] = [],
    directory: BlobPart[] = []
  let pos = 0,
    dirSize = 0
  const now = new Date(),
    time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  for (const file of files) {
    const encoded = new TextEncoder().encode(file.name)
    for (const central of [false, true]) {
      const b = new ArrayBuffer((central ? 46 : 30) + encoded.length),
        h = new DataView(b)
      const w = (p: number, v: number) => h.setUint16(p, v, true),
        l = (p: number, v: number) => h.setUint32(p, v, true)
      l(0, central ? 0x02014b50 : 0x04034b50)
      const o = central ? 2 : 0
      if (central) {
        w(4, 20)
        l(42, pos)
      }
      w(o + 4, 20)
      w(o + 6, 0x800)
      w(o + 10, time)
      w(o + 12, date)
      l(o + 14, file.crc)
      l(o + 18, file.blob.size)
      l(o + 22, file.blob.size)
      w(o + 26, encoded.length)
      new Uint8Array(b, central ? 46 : 30).set(encoded)
      if (central) {
        directory.push(b)
        dirSize += b.byteLength
      } else chunks.push(b, file.blob)
    }
    pos += 30 + encoded.length + file.blob.size
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, dirSize, true)
  end.setUint32(16, pos, true)
  return new Blob([...chunks, ...directory, end.buffer], { type: 'application/zip' })
}
export function save(blob: Blob, name: string) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob)
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 120000)
}

export function splitFiles(files: Media[], mobile: boolean) {
  const groups: Media[][] = []
  let size = 0
  const cap = (mobile ? 64 : 450) * 1024 * 1024
  for (const f of files) {
    if (!groups.length || size + f.blob.size > cap || (mobile && groups.at(-1)!.length >= 16)) {
      groups.push([])
      size = 0
    }
    groups.at(-1)!.push(f)
    size += f.blob.size
  }
  return groups
}

