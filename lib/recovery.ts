import {youtubeID} from './platforms.ts'
import {crc32,type Media} from './files.ts'
import type {Item} from './clips.ts'

export function sourceKey(item:Item){
  const id=item.platform==='YouTube' && youtubeID(new URL(item.url))
  return id ? 'youtube:'+id : item.url
}

export function pause(ms:number,signal:AbortSignal){
  signal.throwIfAborted()
  return new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve()},ms)
    function stop(){clearTimeout(timer);reject(signal.reason)}
    signal.addEventListener('abort',stop,{once:true})
  })
}

export async function localSource(file:File,full:boolean,signal:AbortSignal):Promise<Media>{
  const bytes=new Uint8Array(await file.slice(0,32).arrayBuffer())
  const header=String.fromCharCode(...bytes)
  const ext=header.startsWith('\x1a\x45\xdf\xa3')?'webm':
    ['ftyp','moov','mdat','wide','free'].includes(header.slice(4,8))?
      (header.slice(8,12)==='qt  '?'mov':'mp4'):''
  if(!ext || file.size<32 || !/\.(mp4|mov|webm|m4v)$/i.test(file.name))
    throw Error('Select the original MP4, MOV, M4V or WebM video.')
  let crc=-1
  if(full){
    if(file.size>450*1048576) throw Error('Full video exceeds 450 MB. Use a timestamp range.')
    for(let pos=0;pos<file.size;pos+=1048576){
      signal.throwIfAborted()
      crc=crc32(new Uint8Array(await file.slice(pos,pos+1048576).arrayBuffer()),crc)
    }
  }
  signal.throwIfAborted()
  return {blob:file,name:'source.'+ext,crc:(crc^-1)>>>0}
}
