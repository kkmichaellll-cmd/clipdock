import { youtubeID, facebookLink, facebookFile, youtubeFile } from '../../../lib/platforms.ts'
import { bySize, tikTokFile, httpLink, kind, matches, cdns, families } from '../../../lib/clips.ts'

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
class Notice extends Error {}
const unavailable = 'No public video file found. Check the post or try a direct video link.'
const failure = (message: string, status = 422) => Response.json({ message }, { status, headers })

async function get(url: string, domains: string[], timeout = 21000, returnMediaStatus = false) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    for (let i = 0; i < 6; i++) {
      const u = httpLink(url)
      if (!u || u.protocol !== 'https:' || !matches(u.hostname, domains))
        throw new Notice('This link points outside the supported video hosts.')
      const r = await fetch(u.href, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { Accept: '*/*' },
      })
      if (r.ok) return r
      if (returnMediaStatus && r.status >= 400) return r
      await r.body?.cancel()
      const location = r.headers.get('location')
      if (r.status >= 300 && r.status < 400 && location) {
        url = new URL(location, u).href
        continue
      }
      if (r.status === 429) throw new Notice('The platform is busy. Wait a minute and retry.')
      if (r.status === 403 || r.status === 401)
        throw new Notice('The platform denied access. Try a public video or a direct link.')
      throw new Notice(unavailable)
    }
    throw new Notice(unavailable)
  } finally {
    clearTimeout(timer)
  }
}
async function text(url: string, domains: string[]) {
  const response = await get(url, domains)
  const rd = response.body?.getReader()
  if (!rd) throw new Notice(unavailable)
  const decoder = new TextDecoder()
  let str = ''
  try {
    while (str.length < 4500000) {
      const { value, done } = await rd.read()
      if (done) break
      str += decoder.decode(value, { stream: true })
    }
  } finally {
    await rd.cancel()
  }
  return str + decoder.decode()
}
async function data(url: string, host: string) {
  return JSON.parse(await text(url, [host]))
}
function decode(s: string) {
  return s
    .replaceAll('\\/', '/')
    .replaceAll('\\u0025', '%')
    .replaceAll('\\u002F', '/')
    .replaceAll('\\u0026', '&')
    .replaceAll('&amp;', '&')
    .replaceAll('&#x26;', '&')
}
async function resolvePost(u: URL, platform: string, thirdParty: boolean) {
  const path = u.pathname
  if (platform === 'X') {
    const m = path.match(/\/status(?:es)?\/(\d+)(?:\/video\/(\d+))?/)
    if (!m) throw new Notice('Use the link to an individual X post.')
    const article = await data(
      'https://cdn.syndication.twimg.com/tweet-result?id=' + m[1] + '&lang=en&token=1',
      'cdn.syndication.twimg.com',
    )
    const index = Number(m[2] || 1) - 1
    const clip =
      article.mediaDetails?.[index]?.video_info ||
      (!index && article.mediaDetails?.find((v: any) => v.video_info)?.video_info)
    const candidates = clip?.variants || (!index && article.video?.variants) || []
    const duration = Number(clip?.duration_millis || article.video?.durationMs)
    return bySize(candidates.filter((v:any)=>(v.content_type||v.type)==='video/mp4')
      .map((v:any, i:number)=>({
        url:v.url||v.src, quality:Number(v.bitrate)||i,
        bytes:Number(v.filesize || v.size) || Number(v.bitrate)*duration/8000
      }))).at(0)?.url
  }
  if (platform === 'TikTok') {
    if (
      !/\/(video\/\d+|t\/[a-z\d]+|v\/\d+)/i.test(path) &&
      !['vt.tiktok.com', 'vm.tiktok.com'].includes(u.hostname)
    )
      throw new Notice('Paste the share link for an individual TikTok video.')
    const post = u.origin + path
    if (!thirdParty) {
      const page = await text(post, families.TikTok)
      const raw = page.match(
        /<script[^>]+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/,
      )?.[1]
      const video =
        raw && JSON.parse(raw)?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct?.video
      if (!video?.downloadAddr)
        throw new Notice('No direct download. You can enable TikWM in Settings for public TikTok posts.')
      return video.downloadAddr
    }
    const result = await data('https://www.tikwm.com/api/?url=' + encodeURIComponent(post), 'www.tikwm.com')
    if (result.code !== 0 || result.data?.images?.length)
      throw new Notice('TikTok video unavailable. Retry shortly or use the full post link.')
    try {
      return await tikTokFile(result.data, url => get(url, cdns, 24000, true))
    } catch (err) {
      if (err instanceof Error && err.name === 'AccessDenied') return failure(err.message, 403)
      throw new Notice('TikTok returned no usable video. Retry to refresh the file links.')
    }
  }
  if (platform === 'Vimeo') {
    const id = path.match(/\/(\d{5,})(?:\/|$)/)?.[1]
    if (!id) throw new Notice(unavailable)
    const result = await data('https://player.vimeo.com/video/' + id + '/config', 'player.vimeo.com')
    return bySize((result.request?.files?.progressive||[]).map((v:any)=>({
      url:v.url,quality:Number(v.height)||0,bytes:Number(v.filesize||v.size)
    }))).at(0)?.url
  }
  if (platform === 'Reddit') {
    const id = path.match(/\/comments\/([a-z\d]+)/i)?.[1] || (u.hostname === 'redd.it' ? path.slice(1) : '')
    if (!id || !/^[a-z\d]+$/i.test(id)) throw new Notice('Use the full Reddit comments link.')
    const result = await data('https://www.reddit.com/comments/' + id + '/.json?raw_json=1', 'reddit.com')
    const post = result?.[0]?.data?.children?.[0]?.data
    return post?.secure_media?.reddit_video?.fallback_url || post?.media?.reddit_video?.fallback_url
  }
  if (platform === 'YouTube') {
    const id = youtubeID(u)
    if (!id) throw new Notice('Paste an individual YouTube watch, Shorts or share link.')
    const page = await text('https://www.youtube.com/watch?v=' + id, families.YouTube)
    const file = youtubeFile(page, id)
    if (!file)
      throw new Notice(
        'YouTube did not offer a public MP4 with audio. Private, protected and sign-in-only videos cannot be downloaded.',
      )
    return file
  }
  if (platform === 'Facebook') {
    const post = facebookLink(u)
    if (!post) throw new Notice('Paste a Facebook video, Reel, watch or share link.')
    const id = post.match(/\/reel\/(\d+)/)?.[1]
    const fallback = id ? 'https://www.facebook.com/watch/?v=' + id : post
    const page = await text(post, families.Facebook)
    const direct = facebookFile(page)
    if (direct) return direct
    const fromPage = page.match(/<meta[^>]*property="og:url"[^>]*content="([^"]+)"/i)?.[1]
    const canonical = fromPage && httpLink(decode(fromPage))
    const embed = (canonical && facebookLink(canonical)) || fallback
    const player = await text(
      'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(embed),
      families.Facebook,
    )
    const file = facebookFile(player)
    if (!file) throw new Notice('Facebook did not expose a public video. Try the full video URL.')
    return file
  }
  if (['Instagram', 'Pinterest'].includes(platform)) {
    const page = await text(u.href, families[platform])
    const fields = [
      ...page.matchAll(
        /"(?:video_url|browser_native_hd_url|browser_native_sd_url|playable_url_quality_hd|playable_url)"\s*:\s*"([^"]+)"/gi,
      ),
    ].map((m) => m[1])
    for (const tag of page.match(/<meta\s[^>]{1,7000}>/gi) || []) {
      if (/(?:og:video(?::secure_url|:url)?|twitter:player:stream)["']/i.test(tag)) {
        const val = tag.match(/content=["']([^"']+)/i)?.[1]
        if (val) fields.push(val)
      }
    }
    if (platform === 'Pinterest')
      fields.push(
        ...(decode(page).match(/https:\/\/[^\s"']{1,130}\.pinimg\.com\/[^\s"']{1,700}\.mp4/g) || []),
      )
    return fields.map(decode).find((v) => matches(httpLink(v)?.hostname || '', cdns))
  }
  if (platform === 'Video') return u.href
  throw new Notice(unavailable)
}
export async function POST(req: Request) {
  const origin = req.headers.get('origin')
  if (
    req.headers.get('sec-fetch-site') === 'cross-site' ||
    (origin && new URL(origin).host !== new URL(req.url).host) ||
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return failure('Use the ClipDock page to download.', 403)
  try {
    const { url, thirdParty, refresh } = (await req.json()) as { url: string; thirdParty?: boolean; refresh?: boolean }
    const u = typeof url === 'string' ? httpLink(url) : null
    if (!u || u.protocol !== 'https:') return failure('Use a secure HTTPS link.')
    const platform = kind(u)
    let post=u
    if(platform==='TikTok' && thirdParty===true && refresh===true &&
       (['vt.tiktok.com','vm.tiktok.com'].includes(u.hostname)||u.pathname.startsWith('/t/'))){
      try {
        const redirect=await fetch(u.origin+u.pathname,{redirect:'manual',signal:AbortSignal.timeout(8000)})
        const location=redirect.headers.get('location')
        await redirect.body?.cancel()
        if(location && redirect.status>=300 && redirect.status<400){
          const next=httpLink(new URL(location,u).href)
          if(next?.protocol==='https:' && matches(next.hostname,families.TikTok) && /^\/@[^/]+\/video\/\d+/.test(next.pathname))
            post=new URL(next.origin+next.pathname)
        }
      } catch { /* Refresh the short URL if it did not expand. */ }
    }
    const file = await resolvePost(post, platform, thirdParty === true)
    if (file instanceof Response && !file.ok) return file
    if (!(file instanceof Response) && (!file || typeof file !== 'string')) return failure(unavailable)
    const r = file instanceof Response ? file : await get(
      file,
      platform === 'YouTube' ? ['googlevideo.com'] : platform === 'Facebook' ? ['fbcdn.net'] : cdns,
      35000,
    )
    if (!r.ok) return failure('The video host refused the request.', r.status)
    const mime = r.headers.get('content-type')?.split(';')[0].toLowerCase() || ''
    if (
      !r.body ||
      (!/^video\/(mp4|webm|quicktime|ogg|x-m4v)/.test(mime) && mime !== 'application/octet-stream')
    ) {
      await r.body?.cancel()
      return failure(unavailable)
    }
    const h = new Headers({
      ...headers,
      'Content-Type': mime,
      'Content-Disposition': 'attachment; filename="clip.mp4"',
    })
    const size = r.headers.get('content-length')
    if (size && !r.headers.get('content-encoding')) h.set('Content-Length', size)
    return new Response(r.body, { headers: h })
  } catch (e) {
    return failure(
      e instanceof Notice ? e.message : 'The host didn’t return a video. Retry or open the original link.',
    )
  }
}
