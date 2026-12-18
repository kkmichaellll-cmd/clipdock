import { FFmpeg } from '@ffmpeg/ffmpeg'
import core from '@ffmpeg/core?url'
import wasm from '@ffmpeg/core/wasm?url'
import { crc32, type Media } from './files'
import type { Cut } from './clips'

export async function trim(source:Media, name:string, cut:Cut, signal:AbortSignal, report:(s:string)=>void):Promise<Media> {
  const engine = new FFmpeg()
  const stop = ()=>engine.terminate()
  signal.throwIfAborted()
  signal.addEventListener('abort',stop,{once:true})
  let timeout = window.setTimeout(stop,120000)
  try {
    report('Loading trimmer…')
    await engine.load({coreURL:new URL(core,location.href).href, wasmURL:new URL(wasm,location.href).href})
    clearTimeout(timeout)
    timeout=window.setTimeout(stop,900000)
    report('Checking duration…')
    await engine.createDir('/media')
    await engine.mount('WORKERFS' as any,{files:[new File([source.blob],'source')]},'/media')
    const input='/media/source'
    await engine.ffprobe(['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1','-o','duration',input])
    const length=Number(await engine.readFile('duration','utf8'))
    if(Number.isFinite(length) && length>0 && (cut.start>=length || cut.end>length+0.05))
      throw new Error('Range exceeds the video length ('+length.toFixed(2)+' s). Edit the timestamps.')
    const duration=cut.end-cut.start
    report('Trimming…')
    engine.on('progress',({time})=>report('Trimming '+Math.min(99,Math.max(0,Math.floor(time/10000/duration)))+'%'))
    const code=await engine.exec(['-ss',String(cut.start),'-i',input,'-t',String(duration),
      '-map','0:v:0','-map','0:a:0?','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264',
      '-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','clip.mp4'])
    if(code) throw new Error('Could not trim this video. Try a shorter range or another source.')
    const bytes=await engine.readFile('clip.mp4') as Uint8Array<ArrayBuffer>
    if(bytes.length<512) throw new Error('Empty clip. Check the timestamp range.')
    return {blob:new Blob([bytes],{type:'video/mp4'}),crc:(crc32(bytes)^-1)>>>0,name:name+'.mp4'}
  } catch(e) {
    signal.throwIfAborted()
    if(e instanceof Error && /^(Range exceeds|Could not trim|Empty clip)/.test(e.message)) throw e
    throw new Error('Trimming failed on this device. Try a shorter video or use a desktop browser.')
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort',stop)
    stop()
  }
}
