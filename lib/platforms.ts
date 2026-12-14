// Parse only individual public videos. Never send playlist parameters to the download engine.
export function youtubeID(u: URL): string | null {
  const parts = u.pathname.split('/').filter(Boolean)
  let id: string | null | undefined
  if (/^(?:www\.)?youtu\.be$/.test(u.hostname)) id = parts[0]
  else if (/^(?:(?:www|m|music)\.)?youtube(?:-nocookie)?\.com$/.test(u.hostname)) {
    if (parts[0] === 'watch') id = u.searchParams.get('v')
    else if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) id = parts[1]
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
}
export function facebookLink(u: URL): string | null {
  if (
    !/^(?:(?:www|m|web|mbasic|mobile|[a-z]{2}-[a-z]{2})\.)?(?:facebook\.com|fb\.com|fb\.watch)$/.test(
      u.hostname,
    )
  )
    return null
  const path = u.pathname.replace(/\/$/, '')
  const root = 'https://www.facebook.com'
  if (u.hostname.endsWith('fb.watch'))
    return /^\/[a-zA-Z0-9_-]+$/.test(path) ? 'https://fb.watch' + path + '/' : null
  if (/^\/share\/(?:[vpr]\/)?[a-zA-Z0-9_-]+$/.test(path)) return root + path + '/'
  if (/^\/(?:watch(?:\/live)?|video\.php|video\/video\.php|video\/embed)$/.test(path)) {
    const id = u.searchParams.get('v') || u.searchParams.get('video_id')
    return id && /^\d+$/.test(id) ? root + '/watch/?v=' + id : null
  }
  if (/^\/(?:story|permalink)\.php$/.test(path)) {
    const post = u.searchParams.get('story_fbid'),
      page = u.searchParams.get('id')
    return post && page && /^(?:[0-9]+|pfbid[A-Za-z0-9]+)$/.test(post) && /^\d+$/.test(page)
      ? root + '/' + page + '/posts/' + post + '/'
      : null
  }
  if (/^\/reels?\/\d+$/.test(path)) return root + path.replace('/reels/', '/reel/')
  if (/^\/[a-zA-Z0-9._-]+\/(?:videos\/(?:[^/?#]+\/)?\d+|posts\/(?:[0-9]+|pfbid[A-Za-z0-9]+))$/.test(path))
    return root + path + '/'
  if (/^\/videos\/\d+$/.test(path)) return root + '/watch/?v=' + path.split('/')[2]
  return null
}
export function youtubeFile(html: string, id: string) {
  const start = html.match(/(?:var\s+)?ytInitialPlayerResponse\s*=\s*(?=\{)/)
  if (!start) return null
  const body = html.slice(start.index! + start[0].length)
  let level = 0,
    quoted = false
  for (let i = 0; i < body.length; i++) {
    if (quoted && body[i] === '\\') {
      i++
      continue
    }
    if (body[i] === '"') quoted = !quoted
    if (quoted) continue
    if (body[i] === '{') level++
    if (body[i] === '}' && --level === 0) {
      const player = JSON.parse(body.slice(0, i + 1))
      if (
        player.playabilityStatus?.status !== 'OK' ||
        player.videoDetails?.videoId !== id ||
        player.videoDetails?.isLive
      )
        return null
      const formats = player.streamingData?.formats || []
      return (
        formats
          .filter(
            (f: any) =>
              f.url &&
              f.mimeType?.startsWith('video/mp4') &&
              f.audioQuality &&
              !f.drmFamilies &&
              !f.signatureCipher &&
              !f.cipher &&
              /^https:\/\/[a-z0-9.-]+\.googlevideo\.com\//i.test(f.url),
          )
          .sort((a: any, b: any) => b.height - a.height)[0]?.url || null
      )
    }
  }
  return null
}
export function facebookFile(html: string) {
  const candidates: Array<{ url: string; score: number }> = []
  const re =
    /"(hd_src(?:_no_ratelimit)?|sd_src(?:_no_ratelimit)?|browser_native_(?:hd|sd)_url|playable_url(?:_quality_hd)?|progressive_url|video_url)"\s*:\s*("(?:[^"\\]|\\.){1,16000}")/gi
  for (const found of html.matchAll(re)) {
    try {
      const url = JSON.parse(found[2]).replaceAll('&amp;', '&')
      const u = new URL(url)
      if (
        u.protocol === 'https:' &&
        u.hostname.endsWith('.fbcdn.net') &&
        !u.username &&
        !u.password &&
        !u.port &&
        !/\.(mpd|m3u8)$/i.test(u.pathname)
      ) {
        candidates.push({ url: u.href, score: found[1].includes('hd') ? 2 : 1 })
      }
    } catch {}
  }
  return candidates.sort((a, b) => b.score - a.score)[0]?.url
}
