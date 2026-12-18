import type { Item } from './clips.ts'

export function summarize(items:Item[], results:Record<string,{seconds?:number}>) {
  let ms=0, unknown=0, invalid=0
  for (const item of items) {
    if (item.invalid) { invalid++; continue }
    const seconds=item.cut ? item.cut.end-item.cut.start : results[item.id]?.seconds
    if (!seconds || !Number.isFinite(seconds) || seconds<0) unknown++
    else ms+=Math.round(seconds*1000)
  }
  const total=Math.floor(ms/1000)
  const clock=[Math.floor(total/3600),Math.floor(total/60)%60,total%60]
    .map(n=>String(n).padStart(2,'0')).join(':')
  const fraction=ms%1000 ? '.'+String(ms%1000).padStart(3,'0').replace(/0+$/,'') : ''
  return {time:items.length>unknown+invalid ? clock+fraction : '—', unknown, invalid}
}

// Read local metadata without uploading the file or holding up the queue.
export function measure(blob:Blob, done:(seconds:number)=>void) {
  const video=document.createElement('video')
  const url=URL.createObjectURL(blob)
  const timer=window.setTimeout(cleanup,8000)
  function cleanup() {
    clearTimeout(timer)
    video.onloadedmetadata=video.onerror=null
    video.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
  video.onloadedmetadata=()=>{
    const seconds=video.duration
    cleanup()
    if (Number.isFinite(seconds) && seconds>0) done(seconds)
  }
  video.onerror=cleanup
  video.preload='metadata'
  video.src=url
}
