import { spawn } from 'node:child_process'
import { mkdtemp, stat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { youtubeID, facebookLink } from '../lib/platforms.ts'
import { fileURLToPath } from 'node:url'
import { httpLink, kind, newsSites, webPage } from '../lib/clips.ts'

const maxBytes = 450 * 1024 * 1024
export class Problem extends Error {
  constructor(message, status = 422) {
    super(message)
    this.status = status
  }
}

export async function normalize(raw, signal, generic=false) {
  const u = typeof raw === 'string' ? httpLink(raw) : null
  if (!u || u.protocol !== 'https:') throw new Problem('Use a secure HTTPS link.', 400)
  const site = kind(u)
  if (generic && webPage(u)) return {site:'Webpage',url:u.href}
  if (newsSites.includes(site)) {
    if (!u.pathname.split('/').filter(Boolean).length || /^\/(?:iplayer|live|audio)(?:\/|$)/i.test(u.pathname))
      throw new Problem('Paste an individual public news article or recorded video.',400)
    if (u.hostname==='aljazeera.com') u.hostname='www.aljazeera.com'
    return { site, url:u.href }
  }
  if (site === 'YouTube') {
    const id = youtubeID(u)
    if (!id) throw new Problem('Paste one YouTube watch, Shorts, or youtu.be link.', 400)
    return { site, url: 'https://www.youtube.com/watch?v=' + id }
  }
  if (site !== 'Facebook') throw new Problem('Use an individual Facebook or YouTube video.', 400)
  let url = facebookLink(u)
  for (let step = 0; step < 6 && url; step++) {
    if (!url.startsWith('https://fb.watch/') && !url.startsWith('https://www.facebook.com/share/'))
      return { site, url }
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    })
    const loc = res.headers.get('location')
    await res.body?.cancel()
    if (!loc || res.status < 300 || res.status > 399) break
    const next = httpLink(new URL(loc, url).href)
    url = next?.protocol === 'https:' ? facebookLink(next) : null
  }
  throw new Problem('Use the full public Facebook video or Reel link. This share link could not be resolved.')
}

export function explain(log, site) {
  if (site==='Webpage' && !/too large/i.test(log))
    return 'No accessible MP4 found. Try the original video link instead of the article.'
  if (newsSites.includes(site)) {
    if (/geo.restricted|not available in your (country|region)|not available from your location/i.test(log))
      return site+' restricts this video by region.'
    if (/DRM|protected content/i.test(log)) return site+' protects this video from downloading.'
    if (/unsupported URL|no (?:video|media)|unable to extract|no suitable/i.test(log))
      return 'No downloadable video found on this '+site+' page. Try the individual video link.'
  }
  if (site === 'YouTube') {
    // Classify the actual error, excluding routine cookie advice and video titles.
    const errors = log.split('\n').filter(line => /^ERROR:/i.test(line))
    const reason = (errors.length ? errors.join(' ') : log).replace(/--cookies.*$/i, '')
    if (/not a bot|automated (?:traffic|requests)|unusual traffic|confirm you.re human/i.test(reason))
      return '[YT-CHECK] YouTube asked the server to verify that the request is human. Signing into ClipDock will not resolve it.'
    if (/HTTP Error 429|Too Many Requests|rate.limit/i.test(reason))
      return '[YT-RATE] YouTube temporarily limited requests. Pause downloads and retry later.'
    if (/private video|members.only|join this channel/i.test(reason))
      return '[YT-PRIVATE] YouTube restricts access to this video. Open the original post.'
    if (/age.restricted|confirm your age|verify your age/i.test(reason))
      return '[YT-AGE] YouTube requires age verification for this video.'
    if (/403|forbidden|access denied/i.test(reason))
      return '[YT-403] YouTube refused the media request from this server.'
    if (/sign.in|log.in|authentication required/i.test(reason))
      return '[YT-AUTH] YouTube requires authentication for this request. The reason was not specified.'
    if (/requested format is not available|no video formats/i.test(reason))
      return '[YT-FORMAT] No compatible video format was available to this server.'
    if (/javascript runtime|challenge solving failed/i.test(log))
      return '[YT-JS] The downloader could not complete YouTube JavaScript processing.'
    if (/no space left|ENOSPC|disk quota|disk space/i.test(reason))
      return '[YT-SPACE] The server ran out of temporary storage. Try Smaller YouTube files.'
    if (/postprocessing|conversion failed|error merging|unable to merge/i.test(reason))
      return '[YT-MERGE] The server could not merge audio and video. Try Smaller YouTube files.'
    if (/timed out|timeout|connection reset|incomplete read/i.test(reason))
      return '[YT-NET] Transfer interrupted. Try a smaller file or retry later.'
    log=reason
  }
  if (
    /login|sign in|registered users|members.only|private video|age.restricted|cookies|authentication/i.test(
      log,
    )
  )
    return site + ' requires sign-in or verification for this video. ClipDock only accesses public media.'
  if (/too large|larger than|maximum file size|max.filesize|aborting download/i.test(log))
    return 'This video exceeds the 450 MB limit.'
  if (/HTTP Error 429|Too Many Requests/i.test(log))
    return site + ' has temporarily limited requests. Wait and retry.'
  if (/403|access denied|forbidden/i.test(log))
    return site + ' refused the video download from this server. No file was saved.'
  if (/unavailable|not available|not found|removed/i.test(log))
    return 'This video is unavailable. Check the link or its visibility.'
  if (/live stream|is_live|does not pass filter/i.test(log))
    return 'Choose a completed, recorded video instead of a live stream.'
  if (/disk space/i.test(log)) return 'The server needs more temporary disk space.'
  return 'Could not download a public MP4 from ' + site + '. Check the link and try again.'
}

export function argumentsFor(site, url, compact=false) {
  const format =
    site === 'YouTube'
      ? compact
        ? 'b[ext=mp4][height<=720]/bv[height<=720][vcodec^=avc1][ext=mp4]+ba[ext=m4a]'
        : 'bv[height<=1080][vcodec^=avc1][ext=mp4]+ba[ext=m4a]/b[ext=mp4][height<=1080]/b[ext=mp4]'
      : 'b[ext=mp4]/bv[height<=1080][vcodec^=avc1]+ba[ext=m4a]/bv*[ext=mp4]'
  return [
    '--ignore-config',
    '--no-plugin-dirs',
    '--compat-options',
    'no-certifi',
    '--no-cache-dir',
    ...(newsSites.includes(site) ? ['--use-extractors','default,-generic','--playlist-items','1'] : []),
    '--no-playlist',
    ...(newsSites.includes(site) ? [] : ['--playlist-end','1']),
    '--no-progress',
    ...(site === 'YouTube' ? [] : ['--no-warnings']),
    '--no-continue',
    '--match-filter',
    '!is_live & !is_upcoming',
    '--max-filesize',
    '450M',
    '--retries',
    '1',
    '--fragment-retries',
    '1',
    '--extractor-retries',
    '1',
    '--socket-timeout',
    '25',
    '--js-runtimes',
    'node',
    '--format',
    format,
    '--merge-output-format',
    'mp4',
    '--output',
    'media.%(ext)s',
    '--',
    url,
  ]
}

function processIn(command, args, cwd, signal, site) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Problem('Download stopped.', 408))
    const env = { ...process.env, HOME: cwd, TMPDIR: cwd }
    delete env.CLIPDOCK_PASSWORD
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      detached: process.platform !== 'win32',
      windowsHide: true,
    })
    let log = ''
    const record = (data) => {
      log = (log + data.toString()).slice(-8192)
    }
    child.stdout.on('data', record)
    child.stderr.on('data', record)
    const stop = () => {
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL')
        else child.kill('SIGKILL')
      } catch {}
    }
    signal.addEventListener('abort', stop, { once: true })
    child.once('error', () => reject(new Problem('Server setup incomplete. Check yt-dlp and FFmpeg.', 503)))
    child.once('close', (code) => {
      signal.removeEventListener('abort', stop)
      if (signal.aborted) return reject(new Problem('Download timed out or was stopped.', 408))
      if (code !== 0)
        return reject(
          new Problem(
            command !== 'ffprobe' ? explain(log, site) : 'The downloaded file could not be verified.',
          ),
        )
      resolve(log)
    })
  })
}

let active = 0
export async function download(raw, clientSignal, res, generic=false, compact=false) {
  if (active >= 2) throw new Problem('Two downloads are running. Retry when one finishes.', 429)
  active++
  let folder
  try {
    const signal = AbortSignal.any([clientSignal, AbortSignal.timeout(8 * 60 * 1000)])
    const { site, url } = await normalize(raw, signal, generic)
    folder = await mkdtemp(join(tmpdir(), 'clipdock-'))
    const log = site==='Webpage'
      ? await processIn('python3',['-I',fileURLToPath(new URL('./webpage.py',import.meta.url)),url],folder,signal,site)
      : await processIn('yt-dlp', argumentsFor(site, url, compact), folder, signal, site)
    const file = join(folder, 'media.mp4')
    const info = await stat(file).catch(() => null)
    if (!info?.isFile() || !info.size) throw new Problem(explain(log, site))
    if (info.size > maxBytes) throw new Problem('This file exceeds the 450 MB limit.')
    const check = await processIn(
      'ffprobe',
      ['-v', 'error', '-protocol_whitelist','file','-f','mov','-show_entries', 'stream=codec_type', '-of', 'json', 'media.mp4'],
      folder,
      signal,
      site,
    )
    const streams = JSON.parse(check).streams
    if (!streams?.some((s) => s.codec_type === 'video')) throw new Problem('No video track was found.')
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Length': info.size,
      'Content-Disposition': 'attachment; filename="clip.mp4"',
      'Cache-Control': 'no-store',
    })
    await pipeline(createReadStream(file), res, { signal: clientSignal })
  } finally {
    active--
    if (folder)
      await rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {})
  }
}
