'use client'
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  Download,
  History,
  CircleHelp,
  Settings2,
  Link2,
  Clipboard,
  Trash2,
  X,
  RotateCw,
  Check,
  Info,
  LoaderCircle,
  ExternalLink,
  FileArchive,
  Square,
  Video,
} from 'lucide-react'
import { scan, fromHTML, uniqueNames, clean, type Item } from '../lib/clips'
import { archive, retrieve, save, type Media } from '../lib/files'
import { Artwork, Brand } from './art'
type Result = { progress?: string; error?: string; file?: Media }
type RecordItem = { url: string; name: string; platform: string; time: number }
const empty = { entries: [] as Item[], other: 0, dupes: 0 }
const example =
  '<p>Opening shot — <a href="https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4">Wildflowers</a></p><p>Cut to <a href="https://mdn.github.io/learning-area/html/multimedia-and-embedding/video-and-audio-content/rabbit320.mp4">Rabbit close-up</a> for the next scene.</p>'
function Switch({
  value,
  change,
  title,
  disabled = false,
}: {
  value: boolean
  change: (value: boolean) => void
  title: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-label={title}
      aria-checked={value}
      disabled={disabled}
      onClick={() => change(!value)}
    >
      <span />
    </button>
  )
}
export default function Page() {
  const [tab, setTab] = useState('Downloader')
  const [modal, setModal] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const ed = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState(empty),
    [hasText, setHasText] = useState(false)
  const [fx, setFx] = useState(true)
  const [named, setNamed] = useState(true),
    [third, setThird] = useState(true)
  const [removed, setRemoved] = useState<string[]>([]),
    [custom, setCustom] = useState<Record<string, string>>({})
  const [results, setResults] = useState<Record<string, Result>>({})
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('')
  const [log, setLog] = useState<RecordItem[]>([])
  const [feedback, setFeedback] = useState('')
  const [bundle, setBundle] = useState<{ name: string; blob: Blob } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const timer = useRef<number>(0)
  useEffect(() => {
    try {
      setFx(localStorage.getItem('fx') !== 'false')
      setLog(JSON.parse(localStorage.getItem('clip-history') || '[]'))
      setThird(localStorage.getItem('tikwm') !== 'false')
      setNamed(localStorage.getItem('linkname') !== 'false')
    } catch {}
  }, [])
  useEffect(() => {
    if (modal) dialog.current?.showModal()
    else dialog.current?.close()
  }, [modal])
  function persist(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v))
    } catch {}
  }
  function flash(s: string) {
    setFeedback(s)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setFeedback(''), 4300)
  }
  const items = useMemo(() => value.entries.filter((v) => !removed.includes(v.url)), [value, removed])
  const names = uniqueNames(items.map((x) => custom[x.url]?.trim() || (named && x.label) || x.base))
  const isTik = items.some((x) => x.platform === 'TikTok'),
    isReddit = items.some((x) => x.platform === 'Reddit')
  function invalidate() {
    setBundle(null)
    setNotice('')
    setResults({})
  }
  function read() {
    const editor = ed.current!
    const after = scan(editor)
    setValue(after)
    setHasText(!!editor.textContent?.trim())
    invalidate()
    setRemoved((old) => old.filter((url) => after.entries.some((v) => v.url === url)))
    setCustom((old) =>
      Object.fromEntries(Object.entries(old).filter(([url]) => after.entries.some((v) => v.url === url))),
    )
  }
  function clear() {
    if (busy) return
    ed.current?.replaceChildren()
    setCustom({})
    setRemoved([])
    setHasText(false)
    setValue(empty)
    invalidate()
  }
  function insert(html: string, plain: string, append = false) {
    const area = ed.current!
    if (!html && !plain) {
      flash('Your clipboard has no text.')
      return
    }
    const rich = html ? fromHTML(html) : []
    const pieces = rich.some((p) => p.url) || !plain ? rich : [{ label: plain, url: undefined }]
    const temp = document.createElement('div')
    if (append && hasText) temp.appendChild(document.createTextNode('\n'))
    for (const p of pieces) {
      if (p.url) {
        const el = document.createElement('span')
        el.dataset.clip = p.url
        el.title = p.url
        el.textContent = p.label
        el.contentEditable = 'false'
        temp.appendChild(el)
      } else temp.appendChild(document.createTextNode(p.label))
    }
    area.focus()
    const s = window.getSelection()
    if (!s) return
    if (append || !s.rangeCount || !area.contains(s.anchorNode) || !area.contains(s.focusNode)) {
      const r = document.createRange()
      r.selectNodeContents(area)
      r.collapse(false)
      s.removeAllRanges()
      s.addRange(r)
    }
    const r = s.getRangeAt(0)
    r.deleteContents()
    const fragment = document.createDocumentFragment()
    while (temp.firstChild) fragment.appendChild(temp.firstChild)
    const last = fragment.lastChild
    r.insertNode(fragment)
    if (last) {
      r.setStartAfter(last)
      r.collapse(true)
      s.removeAllRanges()
      s.addRange(r)
    }
    read()
  }
  async function paste() {
    try {
      if (navigator.clipboard?.read) {
        const copied = await navigator.clipboard.read()
        let html = '',
          plain = ''
        for (const p of copied) {
          if (p.types.includes('text/html')) html += await (await p.getType('text/html')).text()
          if (p.types.includes('text/plain')) plain += await (await p.getType('text/plain')).text()
        }
        insert(html, plain, true)
      } else insert('', await navigator.clipboard.readText(), true)
    } catch {
      ed.current?.focus()
      flash('Paste in the text box with Ctrl + V or touch and hold, then choose Paste.')
    }
  }
  function history(a: RecordItem[]) {
    setLog(a)
    persist('clip-history', a)
  }
  async function run(queue: Item[]) {
    if (busy) return
    if (!queue.length) {
      flash('Paste a video link or text containing hyperlinks first.')
      ed.current?.focus()
      return
    }
    setBusy(true)
    setNotice('')
    setBundle(null)
    const controller = new AbortController()
    abort.current = controller
    const batch: Media[] = []
    let recent = log
    const starting = { ...results }
    for (const item of queue) starting[item.url] = { progress: 'Waiting' }
    setResults(starting)
    const update = (url: string, v: Result) => setResults((r) => ({ ...r, [url]: v }))
    let left = 450 * 1024 * 1024
    let lastTik = 0
    for (const item of queue) {
      const { url } = item
      if (controller.signal.aborted) {
        update(url, {})
        continue
      }
      const name = names[items.indexOf(item)]
      update(url, { progress: 'Connecting…' })
      if (item.platform === 'TikTok') {
        const delay = 1400 - (Date.now() - lastTik)
        if (delay > 0) await new Promise((r) => setTimeout(r, delay))
        lastTik = Date.now()
      }
      try {
        const file = await retrieve(
          item,
          name,
          third,
          controller.signal,
          (v) => update(url, { progress: v }),
          left,
          fx,
        )
        left -= file.blob.size
        batch.push(file)
        update(url, { file })
        recent = [
          { url, platform: item.platform, name: file.name, time: Date.now() },
          ...recent.filter((x) => x.url !== url),
        ].slice(0, 50)
        history(recent)
      } catch (e) {
        const message =
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : 'Unable to load this file. The host may block downloads.'
        update(url, controller.signal.aborted ? {} : { error: message })
      }
    }
    setBusy(false)
    const stopped = controller.signal.aborted
    if (batch.length) {
      const result =
        batch.length > 1 ? { name: 'ClipDock-' + Date.now() + '.zip', blob: archive(batch) } : batch[0]
      setBundle(result)
      if (!stopped) save(result.blob, result.name)
    }
    setNotice(
      (stopped ? 'Stopped. ' : '') +
        batch.length +
        ' of ' +
        queue.length +
        ' ready' +
        (batch.length > 1 ? ' in one ZIP.' : '.') +
        (!stopped && batch.length < queue.length ? ' Check the links below.' : ''),
    )
  }
  const waiting = items.filter((x) => !results[x.url]?.file)
  const failed = items.filter((x) => results[x.url]?.error)
  const total = items.length
  function edit(url: string, name: string) {
    invalidate()
    setCustom((c) => ({ ...c, [url]: name }))
  }
  const finished = total > 0 && !waiting.length && bundle
  return (
    <>
      <header>
        <div className="bar">
          <button className="brand" onClick={() => setTab('Downloader')}>
            <img src="/favicon.svg" alt="" width="36" height="36" />
            ClipDock
          </button>
          <nav>
            {['Downloader', 'History'].map((s, i) => (
              <button key={s} aria-current={tab === s ? 'page' : undefined} onClick={() => setTab(s)}>
                {i ? <History /> : <Download />}
                {s}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button className="icon" title="Help" aria-label="Help" onClick={() => setModal('Help')}>
              <CircleHelp />
            </button>
            <button
              className="icon"
              title="Settings"
              aria-label="Settings"
              onClick={() => setModal('Settings')}
            >
              <Settings2 />
            </button>
            <span className="avatar">KM</span>
          </div>
        </div>
      </header>
      <main>
        <section hidden={tab !== 'Downloader'}>
          <div className="hero">
            <div>
              <h1>Video downloader</h1>
              <p>Paste video links or a full script. We’ll find the clips for you.</p>
            </div>
            <Artwork />
          </div>
          <div className="card">
            <div className="cardtop">
              <h2>
                <Link2 />
                Links or text
              </h2>
              <div className="row">
                {hasText ? (
                  <button className="muted" onClick={clear} disabled={busy}>
                    <Trash2 />
                    Clear
                  </button>
                ) : (
                  <button className="example" onClick={() => insert(example, '', true)}>
                    Try example
                  </button>
                )}
                <button className="paste" onClick={paste} disabled={busy}>
                  <Clipboard />
                  Paste
                </button>
              </div>
            </div>
            <div className="field">
              <div
                className="editor"
                role="textbox"
                aria-label="Video links or text"
                aria-multiline="true"
                ref={ed}
                contentEditable={!busy}
                suppressContentEditableWarning
                spellCheck={false}
                onDrop={(e) => {
                  e.preventDefault()
                  if (!busy)
                    insert(e.dataTransfer.getData('text/html'), e.dataTransfer.getData('text/plain'), true)
                }}
                onPaste={(e) => {
                  e.preventDefault()
                  if (!busy)
                    insert(e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain'))
                }}
                onInput={read}
              />
              {!hasText && (
                <div className="placeholder">Paste a video URL or text with embedded links here…</div>
              )}
              <div className="footnote">
                {hasText ? (
                  <span aria-live="polite">
                    {value.entries.length} video link{value.entries.length !== 1 ? 's' : ''} detected
                    {value.dupes ? ' · ' + value.dupes + ' repeated' : ''}
                    {value.other ? ' · ' + value.other + ' other links skipped' : ''}
                  </span>
                ) : (
                  <>
                    <span className="key">Ctrl</span>
                    <span className="plus">+</span>
                    <span className="key">V</span>
                    <span className="desktop">to paste</span>
                    <span className="phone">Touch and hold to paste</span>
                  </>
                )}
              </div>
            </div>
            <div className="actions">
              <div className="label">
                <Switch
                  title="Use hyperlink text as filename"
                  value={named}
                  disabled={busy}
                  change={(v) => {
                    setNamed(v)
                    persist('linkname', v)
                    invalidate()
                  }}
                />
                <span>Use hyperlink text as filename</span>
                <button
                  className="tiny"
                  aria-label="How filenames work"
                  onClick={() => setModal('File naming')}
                >
                  <Info />
                </button>
              </div>
              {busy ? (
                <button className="primary" onClick={() => abort.current?.abort()}>
                  <Square />
                  Stop downloads
                </button>
              ) : finished ? (
                <button
                  className="primary"
                  onClick={() => {
                    if (total > 1)
                      save(archive(items.map((x) => results[x.url].file!)), 'ClipDock-' + Date.now() + '.zip')
                    else save(finished.blob, finished.name)
                  }}
                >
                  <Download />
                  {total > 1 ? 'Save ZIP again' : 'Save again'}
                </button>
              ) : (
                <button className="primary" onClick={() => run(waiting)}>
                  <Download />
                  {failed.length && failed.length === waiting.length
                    ? 'Retry failed'
                    : total === 1
                      ? 'Download video'
                      : 'Download all'}
                  {waiting.length > 1 ? ' (' + waiting.length + ')' : ''}
                </button>
              )}
            </div>
          </div>
          {isTik && (
            <p className="disclose">
              {third
                ? 'Public TikTok links are processed by TikWM.'
                : 'TikWM is off. Only direct TikTok downloads will work.'}{' '}
              <button onClick={() => setModal('Settings')}>Settings</button>
            </p>
          )}
          {fx && items.some((v) => v.platform === 'X') && (
            <p className="disclose">
              If X can’t supply a file, ClipDock checks the post ID with FxTwitter.{' '}
              <button onClick={() => setModal('Settings')}>Settings</button>
            </p>
          )}
          {isReddit && (
            <p className="disclose">Reddit sometimes serves separate audio. These clips may be silent.</p>
          )}
          <div className="qtitle">
            <h2>
              Download queue <span>{total}</span>
            </h2>
            {total > 0 && (
              <button disabled={busy} className="muted" onClick={clear}>
                <Trash2 />
                Clear all
              </button>
            )}
          </div>
          {notice && (
            <div className="banner" role="status">
              <span>{notice}</span>
              {bundle && (
                <button onClick={() => save(bundle.blob, bundle.name)}>
                  {bundle.name.endsWith('.zip') ? <FileArchive /> : <Download />}Save{' '}
                  {bundle.name.endsWith('.zip') ? 'ZIP' : 'file'}
                </button>
              )}
            </div>
          )}
          {!total ? (
            <div className="empty">
              <div className="videoIcon">
                <span />
                <i>
                  <Video size={23} />
                </i>
              </div>
              <h3>
                {removed.length ? 'Queue cleared' : hasText ? 'No video links found' : 'Your queue is empty'}
              </h3>
              <p>
                {removed.length ? (
                  <button onClick={() => setRemoved([])}>Restore removed links</button>
                ) : hasText ? (
                  'Try copying the original hyperlink or pasting the full video URL.'
                ) : (
                  'Videos will appear here as you paste links.'
                )}
              </p>
            </div>
          ) : (
            <div className="list">
              {items.map((item, i) => {
                const { url, platform } = item,
                  res = results[url]
                const ext =
                  res?.file?.name.split('.').pop() || /\.(mov|webm|ogv)(?:\?|$)/i.exec(url)?.[1] || 'mp4'
                return (
                  <div className="record" key={url}>
                    <div className="logo">
                      <Brand name={platform} />
                    </div>
                    <div className="detail">
                      <div className="name">
                        <input
                          disabled={busy}
                          aria-label={'Filename ' + (i + 1)}
                          value={custom[url] ?? names[i]}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => edit(url, e.target.value)}
                          maxLength={190}
                          onBlur={() => {
                            if (custom[url] !== undefined) setCustom((c) => ({ ...c, [url]: names[i] }))
                          }}
                        />
                        <span>.{ext}</span>
                      </div>
                      <div className="source">
                        <a title={url} target="_blank" rel="noreferrer" href={url}>
                          {platform === 'Video' ? new URL(url).hostname : platform} <ExternalLink />
                        </a>
                        <span className={res?.file ? 'ok' : res?.error ? 'error' : ''}>
                          {res?.progress ? (
                            <>
                              <LoaderCircle className="spin" />
                              {res.progress}
                            </>
                          ) : res?.file ? (
                            <>
                              <Check />
                              Ready
                            </>
                          ) : res?.error ? (
                            'Failed'
                          ) : named && item.label && !custom[url] ? (
                            'Hyperlink name'
                          ) : (
                            'Edit filename above'
                          )}
                        </span>
                      </div>
                      {res?.error && <div className="err">{res.error}</div>}
                    </div>
                    <div className="buttons">
                      <button
                        className="icon"
                        disabled={busy}
                        aria-label={'Download ' + names[i]}
                        title={res?.error ? 'Retry' : 'Download'}
                        onClick={() => (res?.file ? save(res.file.blob, res.file.name) : run([item]))}
                      >
                        {res?.error ? <RotateCw /> : <Download />}
                      </button>
                      <button
                        className="icon"
                        disabled={busy}
                        aria-label={'Remove ' + names[i]}
                        onClick={() => {
                          setRemoved((r) => [...r, url])
                          invalidate()
                        }}
                      >
                        <X />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
        <section hidden={tab !== 'History'}>
          <div className="hero">
            <div>
              <h1>Download history</h1>
              <p>Your last 50 prepared files on this device.</p>
            </div>
          </div>
          <div className="qtitle">
            <h2>
              Recent videos <span>{log.length}</span>
            </h2>
            {log.length > 0 && (
              <button className="muted" onClick={() => setModal('Clear history')}>
                <Trash2 />
                Clear history
              </button>
            )}
          </div>
          {!log.length ? (
            <div className="empty">
              <History size={35} />
              <h3>No recent videos</h3>
              <p>Files you prepare on this device will appear here.</p>
            </div>
          ) : (
            <div className="list">
              {log.map((x) => (
                <div key={x.url} className="record">
                  <div className="logo">
                    <Brand name={x.platform} />
                  </div>
                  <div className="detail">
                    <h3>{x.name}</h3>
                    <div className="source">
                      <a href={x.url} target="_blank" rel="noreferrer">
                        {x.platform}
                        <ExternalLink />
                      </a>
                      {new Date(x.time).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    className="paste"
                    disabled={busy}
                    onClick={() => {
                      setTab('Downloader')
                      const tmp = document.createElement('a')
                      tmp.href = x.url
                      tmp.textContent = clean(x.name)
                      insert(tmp.outerHTML, '', true)
                      setRemoved((a) => a.filter((y) => y !== x.url))
                      setCustom((c) => ({ ...c, [x.url]: clean(x.name) }))
                      flash('Added to queue.')
                    }}
                  >
                    Queue again
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
        <footer>Only download content you own or have permission to save.</footer>
      </main>
      <dialog
        ref={dialog}
        onCancel={() => setModal('')}
        onClick={(e) => {
          if (e.target === dialog.current) setModal('')
        }}
      >
        <div className="inside">
          <div className="cardtop">
            <h2>{modal}</h2>
            <button aria-label="Close" className="icon" onClick={() => setModal('')}>
              <X />
            </button>
          </div>
          {modal === 'Help' && (
            <>
              <h3>Paste a link or script</h3>
              <p>
                Copy formatted text from a document or webpage and paste normally. Links appear in the queue
                automatically. Tap a filename to edit it.
              </p>
              <h3>Which links work?</h3>
              <p>
                Paste a public Facebook video or Reel, YouTube watch link or Short, X post, TikTok link or
                direct video URL. Facebook and YouTube clips are processed on your server. YouTube video and
                audio tracks are combined when available. Private videos, live streams, protected media and
                sign-in checks can prevent a download. Instagram, Pinterest, Reddit and Vimeo support varies
                by post.
              </p>
              <h3>Save your clips</h3>
              <p>
                Choose Download all to save multiple videos as one ZIP, up to 450 MB per batch. Keep this tab
                open. If the download doesn’t start, tap Save file or Save ZIP. On iPhone, look in Files →
                Downloads and tap the ZIP to unpack it.
              </p>
            </>
          )}
          {modal === 'Settings' && (
            <>
              <div className="setting">
                <h3>Use TikWM for TikTok</h3>
                <Switch
                  title="Use TikWM"
                  value={third}
                  disabled={busy}
                  change={(v) => {
                    setThird(v)
                    persist('tikwm', v)
                  }}
                />
              </div>
              <p>
                When enabled, the public TikTok post URL goes to TikWM when you download. Your script and
                chosen filename stay on this device. Disable this to use only the download file TikTok
                directly provides.
              </p>
              <div className="setting">
                <h3>Use FxTwitter as a backup</h3>
                <Switch
                  title="Use FxTwitter"
                  value={fx}
                  disabled={busy}
                  change={(v) => {
                    setFx(v)
                    persist('fx', v)
                  }}
                />
              </div>
              <p>
                If X cannot return a video, share the public post ID with FxTwitter to look for an MP4 file.
              </p>
              <h3>Private workspace</h3>
              <p>
                History stores filenames and links in this browser. Video files are prepared temporarily in
                this tab. Clearing history leaves your saved files intact.
              </p>
            </>
          )}
          {modal === 'File naming' && (
            <>
              <p>
                If <strong>Opening shot</strong> is the clickable text, the file becomes{' '}
                <strong>Opening shot.mp4</strong>. Repeated names get a number, like{' '}
                <strong>Opening shot (2).mp4</strong>.
              </p>
              <p>
                Paste normally to keep the hidden URL. Plain text also supports Markdown links. Bare URLs get
                an editable fallback name. Characters that cannot be used in filenames are cleaned up.
              </p>
            </>
          )}
          {modal === 'Clear history' && (
            <>
              <p>
                Remove the links and filenames stored in this browser? Downloaded files will stay on your
                device.
              </p>
              <button
                className="primary"
                onClick={() => {
                  history([])
                  setModal('')
                }}
              >
                Clear history
              </button>
            </>
          )}
        </div>
      </dialog>
      {feedback && (
        <div className="toast" role="status">
          {feedback}
        </div>
      )}
    </>
  )
}
