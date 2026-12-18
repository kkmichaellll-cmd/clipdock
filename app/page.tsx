'use client'
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  Clock3,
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
import { newsSites, scan, fromHTML, uniqueNames, clean, type Item } from '../lib/clips'
import { archive, retrieve, save, type Media } from '../lib/files'
import { sourceKey, pause, localSource } from '../lib/recovery'
import { Prepared,isPhone } from './Prepared'
import { Artwork, Brand } from './art'
import { summarize, measure } from "../lib/duration"
type Result = { seconds?:number; progress?: string; error?: string; recover?:boolean; file?: Media }
type RecordItem = { id?:string; range?:string; url: string; name: string; platform: string; time: number }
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
  const [includePages,setIncludePages]=useState(false)
  const [compact,setCompact]=useState(false)
  const [autoTrim,setAutoTrim]=useState(true)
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
  const [bundle, setBundle] = useState<Media[] | null>(null)
  const abort = useRef<AbortController | null>(null)
  const timer = useRef<number>(0)
  useEffect(() => {
    try {
      setAutoTrim(localStorage.getItem('autoTrim') !== 'false')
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
  const items = useMemo(() => value.entries.filter((v) => !removed.includes(v.id)), [value, removed])
  const names = uniqueNames(items.map((x) => custom[x.id]?.trim() || (named && x.label) || x.base))
  const isTik = items.some((x) => x.platform === 'TikTok'),
    isReddit = items.some((x) => x.platform === 'Reddit')
  function invalidate() {
    setBundle(null)
    setNotice('')
    setResults({})
  }
  function read() {
    const editor = ed.current!
    const after = scan(editor,autoTrim,includePages)
    setValue(after)
    setHasText(!!editor.textContent?.trim())
    invalidate()
    setRemoved((old) => old.filter((url) => after.entries.some((v) => v.id === url)))
    setCustom((old) =>
      Object.fromEntries(Object.entries(old).filter(([url]) => after.entries.some((v) => v.id === url))),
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
  const nextYouTube = useRef(0)
  async function run(queue: Item[], local?:File) {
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
    for (const item of queue) starting[item.id] = { progress: 'Waiting' }
    setResults({ ...starting })
    const update = (url: string, v: Result) => setResults((r) => ({ ...r, [url]: v }))
    let left = 450 * 1024 * 1024
    let cached:{url:string;media:Media}|undefined
    const blocked=new Map<string,string>()
    let selected:Media|undefined
    let lastTik = 0
    for (const item of queue) {
      const { url,id } = item
      if (controller.signal.aborted) {
        update(id, {})
        continue
      }
      const name = names[items.indexOf(item)]
      update(id, { progress: 'Connecting…' })
      if (item.platform === 'TikTok') {
        const delay = 1400 - (Date.now() - lastTik)
        if (delay > 0) await new Promise((r) => setTimeout(r, delay))
        lastTik = Date.now()
      }
      try {
        if(item.invalid) throw new Error(item.invalid)
        const report=(progress:string)=>update(id,{progress})
        const key=sourceKey(item)
        let source:Media
        if(local){
          report('Reading local video…')
          selected ??= await localSource(local,queue.some(x=>!x.cut),controller.signal)
          source=selected
        } else if(cached?.url===key) {
          source=cached.media
        } else {
          if(blocked.has(key)) throw Error(blocked.get(key))
          if(item.platform==='YouTube'){
            const wait=nextYouTube.current-Date.now()
            if(wait>0){
              report('Waiting for YouTube…')
              await pause(wait,controller.signal)
            }
          }
          try {
            source=await retrieve(item,name,third,controller.signal,report,item.cut?450*1048576:left,fx,compact)
          } finally {
            if(item.platform==='YouTube') nextYouTube.current=Date.now()+6000
          }
          if(item.platform==='YouTube'||item.cut) cached={url:key,media:source}
        }
        const file=item.cut?
          await (await import('../lib/trim')).trim(source,name,item.cut,controller.signal,report):
          {...source,name:name+source.name.slice(source.name.lastIndexOf('.'))}
        if(file.blob.size>left) throw new Error('Batch limit reached. Save fewer clips at a time.')
        left -= file.blob.size
        starting[id]={file}
        batch.push(file)
        update(id, { file })
        if (!item.cut) measure(file.blob,seconds=>{
          setResults(prev=>prev[id]?.file===file ? {...prev,[id]:{file,seconds}} : prev)
        })
        recent = [
          { url,id,range:item.cut?.text, platform: item.platform, name: file.name, time: Date.now() },
          ...recent.filter((x) => (x.id||x.url) !== id),
        ].slice(0, 50)
        history(recent)
      } catch (e) {
        const message =
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : 'Unable to load this file. The host may block downloads.'
        const challenge=item.platform==='YouTube' && /^\[YT-(CHECK|RATE|AUTH|403)\]/.test(message)
        if(challenge) blocked.set(sourceKey(item),message)
        update(id, controller.signal.aborted ? {} : { error: message, recover:item.platform==='YouTube'||!!local })
      }
    }
    setBusy(false)
    const stopped = controller.signal.aborted
    const ready = items.flatMap(x=>starting[x.id]?.file ? [starting[x.id].file!] : [])
    if (ready.length) setBundle(ready)
    setNotice((stopped?'Stopped. ':'')+ready.length+' of '+items.length+' ready.'+
      (ready.length<items.length?' Check the remaining links below.':''))
    if (!stopped && batch.length && !isPhone()) {
      try {
        if (ready.length===1) save(ready[0].blob,ready[0].name)
        else if(ready.reduce((n,f)=>n+f.blob.size,0)<=450*1048576) save(archive(ready),'ClipDock-'+Date.now()+'.zip')
      } catch {flash('Use the save options below.')}
    }
  }
  const waiting = items.filter((x) => !results[x.id]?.file)
  const failed = items.filter((x) => results[x.id]?.error)
  const total = items.length
  const duration = summarize(items,results)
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
                <div className="placeholder">Paste a video, news article or script with links…</div>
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
            <div className="trimControls">
              <div className="label">
                <Switch title="Auto-trim using timestamps" disabled={busy} value={autoTrim} change={(v)=>{
                  setAutoTrim(v)
                  persist('autoTrim',v)
                  if(ed.current) setValue(scan(ed.current,v,includePages))
                  setRemoved([])
                  invalidate()
                }}/>
                <span>Auto-trim using timestamps</span>
              </div>
              {autoTrim && <p>Link a range like 0:14–0:26 to a video. Links without a range save the full video.</p>}
            </div>
            {(includePages || value.other>0) && <div className="trimControls">
              <div className="label">
                <Switch title="Check other webpages" disabled={busy} value={includePages} change={(v)=>{
                  setIncludePages(v)
                  if(ed.current) setValue(scan(ed.current,autoTrim,v))
                  invalidate()
                }}/>
                <span>Check other webpages</span>
              </div>
              <p>Include unlisted HTTPS pages. Remove reference links before downloading. ClipDock checks for a public MP4 on each page.</p>
            </div>}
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
                <button className="primary" onClick={()=>document.getElementById('prepared-files')?.scrollIntoView({block:'center'})}>
                  <FileArchive />Save options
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
          {items.some(i=>newsSites.includes(i.platform)||i.platform==='Webpage') &&
            <p className="disclose">ClipDock looks for one video per page. If a page has several videos, paste the specific video link for the clip you want.</p>}
          {items.some(i=>i.platform==='YouTube') && <div className="trimControls">
            <div className="label">
              <Switch title="Smaller YouTube files" disabled={busy} value={compact} change={setCompact}/>
              <span>Smaller YouTube files</span>
            </div>
            <p>For long videos or failed downloads, enable this before retrying. Prefers a single MP4 with audio, up to 720p. Resolution may be lower. Ready clips are kept.</p>
          </div>}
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
          {total > 0 && (
            <section className="durationSummary" aria-label="Clip summary" role="status" aria-atomic="true">
              <div><span>Total clips</span><strong>{total}</strong></div>
              <div><span><Clock3 size={16} aria-hidden="true" />
                {duration.unknown || duration.invalid ? 'Known duration' : 'Total duration'}</span>
                <strong>{duration.time}</strong>
              </div>
              {duration.unknown > 0 && <p>Duration unknown for {duration.unknown} full {duration.unknown===1?'video':'videos'}. ClipDock checks each file after download.</p>}
              {duration.invalid > 0 && <p>{duration.invalid} invalid {duration.invalid===1?'range':'ranges'} excluded from duration.</p>}
            </section>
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
            </div>
          )}
          {bundle && <div id="prepared-files"><Prepared files={bundle}/></div>}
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
                const { url,id, platform } = item,
                  res = results[id]
                const ext =
                  res?.file?.name.split('.').pop() || /\.(mov|webm|ogv)(?:\?|$)/i.exec(url)?.[1] || 'mp4'
                return (
                  <div className="record" key={id}>
                    <div className="logo">
                      <Brand name={platform} />
                    </div>
                    <div className="detail">
                      <div className="name">
                        <input
                          disabled={busy}
                          aria-label={'Filename ' + (i + 1)}
                          value={custom[id] ?? names[i]}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => edit(id, e.target.value)}
                          maxLength={190}
                          onBlur={() => {
                            if (custom[id] !== undefined) setCustom((c) => ({ ...c, [id]: names[i] }))
                          }}
                        />
                        <span>.{ext}</span>
                      </div>
                      <div className="source">
                        <a title={url} target="_blank" rel="noreferrer" href={url}>
                          {platform === 'Video' || platform === 'Webpage' ? new URL(url).hostname : platform} <ExternalLink />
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
                          ) : named && item.label && !custom[id] ? (
                            'Hyperlink name'
                          ) : (
                            'Edit filename above'
                          )}
                        </span>
                      </div>
                      {item.cut && <div className="cutRange">{item.cut.text} · {Number((item.cut.end-item.cut.start).toFixed(3))} s</div>}
                      {item.invalid && !res?.error && <div className="err">{item.invalid}</div>}
                      {res?.error && <div className="err">{res.error}</div>}
                      {res?.recover && <div className="recoverVideo">
                        <label>
                          <Video size={16}/>Use local video
                          <input type="file" disabled={busy} accept=".mp4,.m4v,.mov,.webm"
                            aria-label={'Use local video for '+names[i]}
                            onChange={e=>{
                              const file=e.currentTarget.files?.[0]
                              e.currentTarget.value=''
                              if(file) run(items.filter(x=>sourceKey(x)===sourceKey(item) &&
                                !results[x.id]?.file && !x.invalid),file)
                            }}/>
                        </label>
                        <p>Choose the original video to finish all pending clips from this link. The file stays on this device.</p>
                      </div>}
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
                          setRemoved((r) => [...r, id])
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
                <div key={x.id||x.url} className="record">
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
                      tmp.textContent = x.range || clean(x.name)
                      insert(tmp.outerHTML, '', true)
                      setRemoved((a) => a.filter((y) => y !== (autoTrim && x.id || x.url)))
                      setCustom((c) => ({ ...c, [autoTrim && x.id || x.url]: clean(x.name) }))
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
              <h3>Trim a video</h3>
              <p>Make 0:14–0:26 the clickable text, or paste a Markdown link. Use one range per link. You can repeat a URL for different ranges. Times use minutes:seconds or hours:minutes:seconds. Turn off auto-trim to save full videos. Keep this tab open while your device trims the clips.</p>
              <h3>Which links work?</h3>
              <p>
                BBC, CNN and Al Jazeera articles are detected automatically. For other sites, enable Check other webpages after pasting. Pages requiring a login, protected players or JavaScript may not work. Paste a public Facebook video or Reel, YouTube watch link or Short, X post, TikTok link or
                direct video URL. Facebook and YouTube clips are processed on your server. YouTube video and
                audio tracks are combined when available. Private videos, live streams, protected media and
                sign-in checks can prevent a download. Instagram, Pinterest, Reddit and Vimeo support varies
                by post.
              </p>
              <h3>Save your clips</h3>
              <p>
                Choose Download all, then use the save links below the queue heading. Phones split batches into
                smaller groups of up to 64 MB or 16 clips. Larger single videos stay intact. On iPhone, tap
                the ZIP in Files to unpack it. Keep the page open until your files are saved.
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
              <h3>Storage on this device</h3>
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
