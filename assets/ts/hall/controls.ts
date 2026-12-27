import { lobby, walk } from './plan'

type PickHooks = {
    pick?: (x:number,y:number)=>void
    hover?: (x:number,y:number)=>void
}

// Mouse capture is optional: dragging and touch-look work in embedded browsers too.
export function controls(canvas:HTMLCanvasElement, stick:HTMLElement, mode:()=>string,
                         rotate:(x:number,y:number)=>void, zoom:(scale:number,x?:number,y?:number)=>void,
                         act:(code:string)=>void,pan:(x:number,y:number)=>void, hooks?:PickHooks) {
    const lifecycle=new AbortController()
    const sig={signal:lifecycle.signal}
    const keys=new Set<string>()
    const joy={x:0,y:0,id:-1}
    const contacts=new Map<number,{x:number;y:number}>()
    const stickKnob=stick.querySelector('i')!
    let vx=0,vz=0
    let tap:{id:number;x:number;y:number;moved:number;multi:boolean}|null=null
    function resetStick() {
        joy.x=joy.y=0;joy.id=-1
        stickKnob.style.transform=''
    }
    function clear() {
        keys.clear();contacts.clear();tap=null;resetStick();vx=vz=0
        hooks?.hover?.(-1,-1)
    }
    function unlock(){
        if(document.pointerLockElement===canvas)document.exitPointerLock()
    }
    async function lock() {
        if (mode()!=='walk'||document.pointerLockElement===canvas)return
        if(!canvas.requestPointerLock){act('drag');return}
        try { await canvas.requestPointerLock() }
        catch { act('drag') }
    }
    document.addEventListener('pointerlockchange',()=>{
        contacts.clear();tap=null
        hooks?.hover?.(-1,-1)
        const state=mode()
        if(document.pointerLockElement===canvas && state!=='walk')unlock()
        // Keep held walk keys and momentum intact when toggling F in walk mode.
        if(state!=='walk')clear()
    },sig)
    const keyboard=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','PageUp','PageDown']
    window.addEventListener('keydown', e=>{
        if(e.ctrlKey||e.metaKey||e.altKey)return
        const state=mode()
        const isEsc=e.code==='Escape'||e.key==='Escape'
        if(state==='menu') {
            if(isEsc){
                // Intercept Escape before Chromium's CloseWatcher fires dialog cancel.
                e.preventDefault();e.stopPropagation()
                if(!e.repeat)act('Escape')
                return
            }
            const target=e.target
            const typing=target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement||
                (target instanceof HTMLElement&&target.isContentEditable)
            if(!typing&&(e.code==='KeyM'||e.code==='KeyP')){
                e.preventDefault()
                if(!e.repeat)act('KeyM')
            }
            return
        }
        if(state==='start'){
            if((e.code==='Enter'||e.code==='NumpadEnter')&&!e.repeat){
                const target=e.target
                const interactive=target instanceof HTMLElement&&!!target.closest('a,button,input,select,textarea')
                if(!interactive){e.preventDefault();act('enter')}
            }
            return
        }
        if(isEsc) e.preventDefault()
        if(e.code==='Space'){
            if(e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement)return
            e.preventDefault()
        }
        if(keyboard.includes(e.code)){
            keys.add(e.code);e.preventDefault()
        }
        if(!e.repeat){
            if(e.code==='KeyE'||e.code==='KeyM'||e.code==='KeyP')e.preventDefault()
            if(e.code==='KeyF')document.pointerLockElement===canvas?unlock():lock()
            else act(isEsc?'Escape':e.code)
        }
    },{capture:true,signal:lifecycle.signal})
    window.addEventListener('keyup',e=>keys.delete(e.code),sig)
    window.addEventListener('blur',clear,sig)
    document.addEventListener('visibilitychange',clear,sig)
    document.addEventListener('mousemove',e=>{
        if(document.pointerLockElement===canvas && mode()==='walk')rotate(e.movementX,e.movementY)
    },sig)
    canvas.addEventListener('pointerdown',e=>{
        if(document.pointerLockElement===canvas)return
        if(e.pointerType==='mouse'&&e.button!==0&&e.button!==2)return
        contacts.set(e.pointerId,{x:e.clientX,y:e.clientY})
        canvas.setPointerCapture(e.pointerId)
        hooks?.hover?.(-1,-1)
        if(contacts.size===1&&(e.pointerType!=='mouse'||e.button===0)){
            tap={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0,multi:false}
        }else if(tap){
            tap.multi=true
        }
    },sig)
    canvas.addEventListener('pointermove',e=>{
        if(document.pointerLockElement===canvas)return
        const prev=contacts.get(e.pointerId)
        if(!prev){
            if(e.pointerType!=='touch'&&contacts.size===0&&mode()==='walk'){
                hooks?.hover?.(e.clientX,e.clientY)
            }
            return
        }
        if(tap&&tap.id===e.pointerId){
            const dist=Math.hypot(e.clientX-tap.x,e.clientY-tap.y)
            if(dist>tap.moved)tap.moved=dist
        }
        const state=mode()
        if(contacts.size>=2){
            const entries=[...contacts.entries()]
            const [idA,a]=entries[0]
            const [idB,b]=entries[1]
            if(e.pointerId!==idA&&e.pointerId!==idB){
                prev.x=e.clientX;prev.y=e.clientY
                return
            }
            const prevMidX=(a.x+b.x)*.5,prevMidY=(a.y+b.y)*.5
            const prevDist=Math.hypot(a.x-b.x,a.y-b.y)
            prev.x=e.clientX;prev.y=e.clientY
            const nextMidX=(a.x+b.x)*.5,nextMidY=(a.y+b.y)*.5
            const nextDist=Math.hypot(a.x-b.x,a.y-b.y)
            if(state==='inspect'){
                const mdx=nextMidX-prevMidX,mdy=nextMidY-prevMidY
                if(mdx||mdy)pan(mdx,mdy)
                if(prevDist>8&&nextDist>8){
                    const scale=Math.max(.75,Math.min(1.35,prevDist/nextDist))
                    if(Math.abs(scale-1)>.004)zoom(scale,nextMidX,nextMidY)
                }
            }
            return
        }
        const dx=e.clientX-prev.x,dy=e.clientY-prev.y
        prev.x=e.clientX;prev.y=e.clientY
        if(state==='inspect'&&(e.shiftKey||e.buttons===2))pan(dx,dy)
        else rotate(dx*(e.pointerType==='touch'?1.55:1),dy*(e.pointerType==='touch'?1.55:1))
    },sig)
    canvas.addEventListener('pointerup',e=>{
        const clicked=!!tap&&tap.id===e.pointerId&&!tap.multi&&tap.moved<6
        if(tap&&tap.id===e.pointerId)tap=null
        contacts.delete(e.pointerId)
        if(clicked&&document.pointerLockElement!==canvas&&mode()==='walk'){
            hooks?.pick?.(e.clientX,e.clientY)
        }
    },sig)
    for(const event of ['lostpointercapture','pointercancel']){
        canvas.addEventListener(event,e=>{
            const pe=e as PointerEvent
            if(tap&&tap.id===pe.pointerId)tap=null
            contacts.delete(pe.pointerId)
        },sig)
    }
    canvas.addEventListener('pointerleave',()=>hooks?.hover?.(-1,-1),sig)
    for(const event of ['lostpointercapture','pointercancel','pointerup']){
        stick.addEventListener(event,e=>{if((e as PointerEvent).pointerId===joy.id)resetStick()},sig)
    }
    canvas.addEventListener('contextmenu',e=>{if(mode()==='inspect')e.preventDefault()},sig)
    canvas.addEventListener('dblclick',()=>{if(mode()==='inspect')act('KeyR');else void lock()},sig)
    canvas.addEventListener('wheel',e=>{
        if(mode()==='inspect') { e.preventDefault();zoom(Math.exp(Math.max(-.26,Math.min(.26,e.deltaY*.0016))),e.clientX,e.clientY) }
    },{passive:false,signal:lifecycle.signal})
    function updateStick(e:PointerEvent) {
        if(joy.id!==e.pointerId)return
        const rect=stick.getBoundingClientRect()
        const x=(e.clientX-rect.left-rect.width/2)/34,y=(e.clientY-rect.top-rect.height/2)/34
        const length=Math.max(1,Math.hypot(x,y))
        joy.x=x/length;joy.y=y/length
        stickKnob.style.transform='translate('+joy.x*32+'px,'+joy.y*32+'px)'
    }
    stick.addEventListener('pointerdown',e=>{
        if(joy.id!==-1)return
        joy.id=e.pointerId;stick.setPointerCapture(e.pointerId);updateStick(e)
    },sig)
    stick.addEventListener('pointermove',updateStick,sig)
    const down=(k:string)=>Number(keys.has(k))
    function tick(p:typeof lobby,dt:number,upper=false,transit=false,burst=false) {
        const turn=down('ArrowRight')-down('ArrowLeft')
        const vertical=down('PageDown')-down('PageUp')
        if(turn||vertical)rotate(440*dt*turn,330*dt*vertical)
        if(mode()!=='walk'||transit)return 0
        const forward=down('KeyW')+down('ArrowUp')-down('KeyS')-down('ArrowDown')-joy.y
        const strafe=down('KeyD')-down('KeyA')+joy.x
        const damping=1-Math.exp(-16*dt)
        vx+=(strafe-vx)*damping;vz+=(forward-vz)*damping
        if(Math.hypot(vx,vz)<.01)return 0
        const x=p.x,z=p.z
        const fast=down('ShiftLeft')||down('ShiftRight')||Math.hypot(joy.x,joy.y)>.94
        walk(p,p.yaw,vz,vx,(upper?2.45:fast?7.5:3.85)*dt,upper,burst)
        return Math.hypot(x-p.x,z-p.z)
    }
    function dispose(){
        clear();unlock();lifecycle.abort()
    }
    return {clear,tick,lock,unlock,dispose}
}

// Short filtered impacts only. The gallery does not import the site's music player.
export function footsteps(enabled: HTMLInputElement) {
    let ac:AudioContext|undefined, buffer:AudioBuffer
    function enable(){
        if(!enabled.checked||!window.AudioContext)return
        if(!ac) {
            ac=new AudioContext()
            buffer=ac.createBuffer(1,Math.floor(ac.sampleRate*.22),ac.sampleRate)
            const data=buffer.getChannelData(0)
            for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
        }
        if(ac.state==='suspended')void ac.resume()
    }
    function hit(light=false) {
        if(!ac||ac.state!=='running'||!enabled.checked)return
        const now=ac.currentTime
        const source=ac.createBufferSource(), gain=ac.createGain(), filter=ac.createBiquadFilter()
        source.buffer=buffer
        filter.type=light?'bandpass':'lowpass'
        filter.frequency.setValueAtTime(light?2600:520+Math.random()*140,now)
        filter.frequency.exponentialRampToValueAtTime(light?830:95,now+.064)
        gain.gain.setValueAtTime(.001,now)
        gain.gain.exponentialRampToValueAtTime(light?.065:.29,now+.005)
        gain.gain.exponentialRampToValueAtTime(.0001,now+(light?.058:.2))
        source.connect(filter).connect(gain).connect(ac.destination)
        source.start(now)
    }
    function dispose(){
        if(ac){void ac.close().catch(()=>undefined);ac=undefined}
    }
    return {enable,hit,dispose}
}
