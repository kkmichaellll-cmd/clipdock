import { useState, useMemo, useEffect } from 'react'
import { Download, Share } from 'lucide-react'
import { archive, splitFiles, type Media } from '../lib/files'

export function isPhone() {
  return /iPad|iPhone|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel')
}

export function Prepared({files}: {files:Media[]}) {
  const [error,setError]=useState('')
  const [parts,setParts]=useState<{url:string; name:string; size:number; file?:File; items:Media[]}[]>([])
  const mobile=isPhone()
  const groups=useMemo(()=>splitFiles(files,mobile),[files,mobile])
  useEffect(()=>{
    setError('')
    const links:typeof parts=[]
    try {
      for (const group of groups) {
        const name=group.length===1?group[0].name:'ClipDock-'+Date.now()+'-'+(links.length+1)+'.zip'
        const blob=group.length===1?group[0].blob:archive(group)
        const file=mobile?new File([blob],name,{type:blob.type}):undefined
        links.push({url:URL.createObjectURL(file||blob),name,size:blob.size,file,items:group})
      }
    } catch { setError('Could not prepare a ZIP. Use the download icons beside the ready videos.') }
    setParts(links)
    return ()=>links.forEach(l=>URL.revokeObjectURL(l.url))
  },[groups,mobile])
  function canShare(list:File[]) {
    try { return !!(navigator.share && navigator.canShare?.({files:list})) } catch { return false }
  }
  async function share(list:File[]) {
    setError('')
    try {await navigator.share({files:list})}
    catch(err){if((err as Error).name!=='AbortError')setError('Sharing failed. Tap the download link or save each ready video separately.')}
  }
  return <div className="prepared">
    {parts.map(({url,name,size,file,items},i)=>{
      const zip=items.length>1
      const native=file&&canShare([file])
      const videos=mobile&&!native?items.map(v=>new File([v.blob],v.name,{type:v.name.endsWith('.mp4')?'video/mp4':v.blob.type})):[]
      return <div className="saveRow" key={url}>
        <span>{parts.length>1?'Part '+(i+1)+' · ':''}{items.length} {zip?'videos':'video'} · {(size/1048576).toFixed(1)} MB</span>
        <a href={url} download={name} className="downloadLink"><Download size={17}/>Save {zip?'ZIP':'video'}</a>
        {native?<button onClick={()=>share([file!])}><Share/>Share or save</button>:
          videos.length>0&&canShare(videos)?<button onClick={()=>share(videos)}><Share/>Share videos</button>:null}
      </div>
    })}
    {mobile&&<p>Tap Save for each part. If sharing is available, choose Save to Files. Keep this tab open until saving finishes.</p>}
    {error&&<p role="alert">{error}</p>}
  </div>
}
