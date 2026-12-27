import { file } from './resources'
import type { Room,Post } from './architecture'

const labels:Record<string,string[]>={
    models:['前视 · 金龙漆','后视 · 尾翼','侧面轮廓','车头细节','车尾细节','侧面风道'],
    mytime:['启动专注','判例法庭','国策树','手牌库'],
    freedom:['站姿','步枪','侧面'],
    arms:['工位全景','目标卡','料盘分层'],
    mimir:['工作台','知识图谱','论文选择']
}

export function albumViewer(base:URL,leave:()=>void,focus:()=>void){
    const el=(id:string)=>document.getElementById(id)!
    const album=el('album'),status=el('mediaState'),play=el('playReel'),pager=el('pages')
    const still=el('still') as HTMLImageElement,reel=el('reel') as HTMLVideoElement
    const inspect=document.querySelector<HTMLElement>('.inspect')!
    const button=el('showPhotos')
    let names:string[]=[],paths:string[]=[],index=0,car=false
    const pad=(n:number)=>String(n).padStart(2,'0')
    function photo(i:number){
        reel.pause()
        reel.hidden=true
        pager.hidden=still.hidden=false
        play.textContent='▶　30 秒短片'
        index=(i+names.length)%names.length
        still.alt=names[index]
        const caption=pad(index+1)+' / '+pad(names.length)+'　'+names[index]
        el('stillTitle').textContent=caption
        status.textContent='正在载入…'
        still.src=file(base,paths[index])
        focus()
    }
    still.onload=()=>{status.textContent=''}
    still.onerror=()=>{status.textContent='图像载入失败，切换图片重试'}
    reel.onerror=()=>{status.textContent='短片暂时无法播放，可返回图集'}
    reel.onplaying=()=>{status.textContent=''}
    function film(){
        if(!reel.hidden){photo(index);return}
        still.hidden=pager.hidden=true
        reel.hidden=false
        play.textContent='返回图集'
        if(!reel.src||reel.error)reel.src=file(base,'models/hall/apollo/film.mp4')
        reel.currentTime=0
        status.textContent='正在载入短片…'
        void reel.play().catch(()=>{if(!reel.hidden)status.textContent='请点播放键开始观看'})
        focus()
    }
    function close(){
        reel.pause()
        album.hidden=true
        inspect.hidden=false
        focus()
    }
    function show(){
        album.hidden=false
        inspect.hidden=true
        photo(index)
    }
    function prepare(room:Room,post?:Post){
        reel.pause()
        album.hidden=true
        inspect.hidden=false
        car=room.id==='models'
        names=labels[room.id]||[]
        paths=car?names.map((_,i)=>'models/hall/apollo/'+pad(i+1)+'.webp'):(room.images||[]).map(name=>post?.url+name)
        button.hidden=!paths.length||names.length!==paths.length
        if(button.hidden)return
        index=0
        play.hidden=!car
        button.textContent=car?'Blender 成片 · 短片':'查看图集'
        el('albumSeries').textContent=car?'05　/　BLENDER　·　CYCLES':room.number+'　/　'+room.code
        el('albumTitle').textContent=room.name
    }
    function shortcut(code:string){
        if(code==='Escape'||code==='KeyR'){close();return}
        if(code==='KeyE'||code==='KeyP'){leave();return}
        if(code==='Space'&&car){
            if(reel.hidden)film()
            else if(reel.paused)void reel.play()
            else reel.pause()
        }
        if(!reel.hidden)return
        if(code==='ArrowRight'||code==='KeyD')photo(index+1)
        if(code==='ArrowLeft'||code==='KeyA')photo(index-1)
    }
    let start=0
    still.onpointerdown=e=>{still.setPointerCapture(e.pointerId);start=e.clientX}
    still.onpointerup=e=>{
        const dx=e.clientX-start
        if(Math.abs(dx)>35)photo(index-Math.sign(dx))
    }
    play.onclick=film
    el('previous').onclick=()=>photo(index-1)
    el('next').onclick=()=>photo(index+1)
    el('toOrbit').onclick=close
    el('albumLeave').onclick=leave
    button.onclick=show
    return {prepare,close,shortcut,get open(){return !album.hidden},pause:()=>reel.pause()}
}
