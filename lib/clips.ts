import { youtubeID, facebookLink } from './platforms.ts'
export const families: Record<string, string[]> = {
  TikTok: ['tiktok.com'],
  X: ['x.com', 'twitter.com'],
  Instagram: ['instagram.com'],
  Facebook: ['facebook.com', 'fb.watch', 'fb.com'],
  Vimeo: ['vimeo.com'],
  Reddit: ['reddit.com', 'redd.it'],
  Pinterest: ['pinterest.com', 'pin.it'],
  YouTube: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'],
}
export const cdns = [
  'mdn.github.io',
  'twimg.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'tiktokv.com',
  'tikwm.com',
  'byteoversea.com',
  'cdninstagram.com',
  'fbcdn.net',
  'vimeocdn.com',
  'vod-progressive.akamaized.net',
  'v.redd.it',
  'pinimg.com',
  'interactive-examples.mdn.mozilla.net',
  'media.w3.org',
  'upload.wikimedia.org',
  'commondatastorage.googleapis.com',
  'storage.googleapis.com',
  'download.blender.org',
  'videos.pexels.com',
  'cdn.pixabay.com',
  'assets.mixkit.co',
  'archive.org',
  'file-examples.com',
  'video.twimg.com',
]
export function matches(host: string, list: string[]) {
  return list.some((s) => host === s || host.endsWith('.' + s))
}
export function httpLink(s: string): URL | null {
  try {
    s = s.trim().replace(/^www\./i, 'https://www.')
    let u = new URL(s)
    if (!/^https?:$/.test(u.protocol) || u.password || u.username || u.port || s.length > 6000) return null
    if (matches(u.hostname, ['google.com']) && u.pathname === '/url') {
      const target = u.searchParams.get('q') || u.searchParams.get('url')
      if (target && /^https?:\/\//i.test(target)) u = new URL(target)
    }
    if (
      u.username ||
      u.password ||
      u.port ||
      !u.hostname.includes('.') ||
      /^(?:[0-9.]+|.*\.(?:localhost|local|internal|lan))$/i.test(u.hostname)
    )
      return null
    u.hash = ''
    return u
  } catch {
    return null
  }
}
const publishers = new Map([
  ['bbc.com','BBC'], ['bbc.co.uk','BBC'], ['cnn.com','CNN'],
  ['edition.cnn.com','CNN'], ['aljazeera.com','Al Jazeera'],
])
export const newsSites = ['BBC','CNN','Al Jazeera']
export function webPage(u: URL) {
  return u.protocol==='https:' && !kind(u) && !/\.(pdf|zip|png|jpg|jpeg|gif|svg|mp3|docx?|xlsx?)$/i.test(u.pathname)
}
export function kind(u: URL) {
  if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(u.pathname)) return 'Video'
  const publisher=publishers.get(u.hostname.replace(/^www\./,''))
  if (publisher && u.pathname.length>1) return publisher
  for (const [name, domains] of Object.entries(families)) if (matches(u.hostname, domains)) return name
  return matches(u.hostname, cdns) ? 'Video' : ''
}
export function clean(s: string) {
  s = s
    .normalize('NFC')
    .replace(/[\x00-\x1F\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.(mp4|mov|webm|m4v|ogv)$/i, '')
    .replace(/^[. ]+|[. ]+$/g, '')
  if (/^(?:con|aux|prn|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)) s = '_' + s
  const enc = new TextEncoder()
  if (s.length > 180) s = Array.from(s).slice(0, 180).join('')
  while (enc.encode(s).length > 185) s = Array.from(s).slice(0, -1).join('')
  return s.trim()
}
export type Cut = { start:number; end:number; text:string }
function timestamps(label:string):{cut?:Cut;invalid?:string} {
  const matches=[...label.matchAll(/(?<![\d:])(\d{1,4}(?::\d{1,2}){1,2}(?:\.\d{1,3})?)\s*(?:[-–—−]|to|→)\s*(\d{1,4}(?::\d{1,2}){1,2}(?:\.\d{1,3})?)(?![\d:])/gi)]
  if(!matches.length) return {}
  const seconds=(s:string)=>s.split(':').map(Number).reduce((n,v,i)=>i && v>=60?NaN:n*60+v,0)
  const [text,a,b]=matches[0]
  const start=seconds(a),end=seconds(b)
  if(matches.length>1 || !(end>start)) return {invalid:'Use one valid range per hyperlink, with the end after the start.'}
  return {cut:{start,end,text}}
}
export type Item = { id:string; cut?:Cut; invalid?:string; url: string; label: string; platform: string; base: string }
export function parse(text: string, anchors: Map<string, { label: string; url: string }> = new Map(), autoTrim=true, includePages=false) {
  const entries = new Map<string, Item>()
  let dupes = 0,
    other = 0
  function add(raw: string, label: string) {
    const u = httpLink(raw)
    if (!u) return
    const platform = kind(u) || (includePages && webPage(u) ? 'Webpage' : '')
    if (!platform) {
      other++
      return
    }
    if (httpLink(label) || /^(?:https?:\/\/|www\.)/i.test(label.trim())) label = ''
    const vid = platform === 'YouTube' ? youtubeID(u) : null
    const fb = platform === 'Facebook' ? facebookLink(u) : null
    const key = new URL(vid ? 'https://www.youtube.com/watch?v=' + vid : fb || u.href)
    if (platform !== 'Video') {
      for (const x of [
        'utm_source',
        'utm_medium',
        'utm_campaign',
        'fbclid',
        'igsh',
        'igshid',
        'si',
        '_t',
        '_r',
        'is_from_webapp',
        'share_app_id',
      ])
        key.searchParams.delete(x)
      if (platform === 'X') {
        key.hostname = 'x.com'
        key.search = ''
        key.pathname = key.pathname.replace(/\/video\/1\/?$/, '')
      }
      key.pathname = key.pathname.replace(/\/$/, '')
    }
    const range=autoTrim?timestamps(label):{}
    const suffix=range.cut?'|'+range.cut.start+'-'+range.cut.end:range.invalid?'|bad:'+label:''
    const identity=key.href+suffix
    const existing = entries.get(identity)
    let base = ''
    if (platform === 'Video')
      try {
        base = clean(decodeURIComponent(u.pathname.split('/').pop() || ''))
      } catch {}
    base ||= platform + ' clip ' + String(entries.size + 1).padStart(2, '0')
    label = clean(range.cut?label.replace(/:/g,"-"):label)
    if (existing) {
      dupes++
      existing.label ||= label
      return
    }
    entries.set(identity, { ...range,id:u.href+suffix,url: u.href, label, platform, base })
  }
  const pattern =
    /\uE000(\d+)\uE001|\[([^\]\n]{1,500})\]\((https?:\/\/[^\s<>]+?)\)(?=[\s.,!;:]|$)|(?:https?:\/\/|www\.)[^\s<>"\uE000\uE001]+/gi
  for (const m of text.matchAll(pattern)) {
    if (m[1]) {
      const a = anchors.get(m[1])
      if (a) add(a.url, a.label)
    } else if (m[3]) add(m[3], m[2])
    else {
      let raw = m[0].replace(/[.,!;:'”’\]}…]+$/g, '')
      while (raw.endsWith(')') && raw.split(')').length > raw.split('(').length) raw = raw.slice(0, -1)
      add(raw, '')
    }
  }
  return { entries: [...entries.values()], dupes, other }
}
export function uniqueNames(input: string[]) {
  const used = new Set<string>()
  return input.map((x, i) => {
    const base = clean(x) || 'Video ' + (i + 1)
    let value = base,
      n = 2
    while (used.has(value.toLowerCase())) value = base + ' (' + n++ + ')'
    used.add(value.toLowerCase())
    return value
  })
}
// Read inert clipboard HTML. Never insert copied markup, styles or scripts into the document.
export function fromHTML(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  return parts(template.content)
}
export function parts(node: Node) {
  const result: { label: string; url?: string }[] = []
  function visit(n: Node) {
    if (n.nodeType === 3) {
      result.push({ label: n.textContent || '' })
      return
    }
    const el = n as HTMLElement
    if (['STYLE', 'SCRIPT', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'SVG', 'OBJECT'].includes(el.tagName)) return
    if (el.tagName === 'A' || el.dataset?.clip) {
      const u = httpLink(el.dataset?.clip || el.getAttribute('href') || '')
      if (u) {
        result.push({ label: (el.textContent || '').trim() || u.href, url: u.href })
        return
      }
    }
    const block = [
      'BR',
      'DIV',
      'P',
      'LI',
      'TR',
      'TD',
      'H1',
      'H2',
      'H3',
      'H4',
      'H5',
      'H6',
      'BLOCKQUOTE',
    ].includes(el.tagName)
    if (block && result.length && !result.at(-1)?.label.endsWith('\n')) result.push({ label: '\n' })
    n.childNodes.forEach(visit)
    if (block && el.tagName !== 'BR' && !result.at(-1)?.label.endsWith('\n')) result.push({ label: '\n' })
  }
  visit(node)
  return result
}
export function scan(editor: HTMLElement, autoTrim=true, includePages=false) {
  const links = new Map<string, { label: string; url: string }>()
  const text = parts(editor)
    .map(({ label, url }) => {
      if (!url) return label.replace(/[\uE000\uE001]/g, '')
      const id = String(links.size + 1)
      links.set(id, { url, label })
      return '\uE000' + id + '\uE001'
    })
    .join('')
  return parse(text, links,autoTrim,includePages)
}

// A populated TikWM field can point to a missing rendition (HTTP 404).
// Keep the original preference unless TikWM reports that file as empty.
export async function tikTokFile(
  info: {wmplay?: string; play?: string; wm_size?: number; size?:number; hdplay?:string; hd_size?:number},
  request: (url: string) => Promise<Response>,
  signal?: AbortSignal,
) {
  const list = bySize([
    {url:info?.wmplay, bytes:Number(info?.wm_size), quality:info?.wm_size===0?0:2},
    {url:info?.play, bytes:Number(info?.size), quality:2},
    {url:info?.hdplay, bytes:Number(info?.hd_size), quality:3},
  ].filter(v=>v.url)).map(v=>v.url)
  let reason = 'No usable TikTok video file was found. Try the full post link.'
  for (const raw of new Set(list)) {
    signal?.throwIfAborted()
    const url = typeof raw === 'string' && httpLink(raw)
    if (!url || url.protocol !== 'https:' || !matches(url.hostname, cdns)) continue
    let response: Response
    try {
      response = await request(url.href)
    } catch (err) {
      signal?.throwIfAborted()
      if (err instanceof Error && err.name === 'AccessDenied') throw err
      reason = 'Could not reach the TikTok file. Retry in a minute.'
      continue
    }
    const type = response.headers.get('content-type') || ''
    const size = response.headers.get('content-length')
    if (response.ok && response.body && (!size || Number(size) > 16) &&
        /^(video\/(mp4|webm|quicktime|ogg|x-m4v)|application\/octet-stream)(;|$)/i.test(type)) return response
    await response.body?.cancel().catch(() => {})
    if ([401,403,429].includes(response.status)) {
      const e = new Error(response.status === 429 ? 'TikTok is busy. Wait a minute and retry.' : 'TikTok denied access to the video.')
      e.name = 'AccessDenied'
      throw e
    }
    reason = 'TikTok returned no usable video. Retry to refresh the file links.'
  }
  throw new Error(reason)
}

// Size is in bytes. Keep each source's original quality order for ties.
export function bySize<T extends {bytes:number;quality:number}>(variants:T[]) {
  const target=120_000_000
  const known=(v:T)=>Number.isFinite(v.bytes)&&v.bytes>0
  const group=(v:T)=>!known(v)?2:v.bytes<=target?0:1
  return [...variants].sort((a,b)=>group(a)-group(b) ||
    (group(a)===1 ? a.bytes-b.bytes : 0) || b.quality-a.quality)
}
