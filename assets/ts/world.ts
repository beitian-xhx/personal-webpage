import { renderPost } from './hall/reader'
import { photography } from './hall/photography'
import { albumViewer } from './hall/album'
import { file } from './hall/resources'
import { T, GLTFLoader, MeshoptDecoder } from './hall/three-bundle'
import { configureAssetDelivery, prefetchBuffer, isConstrainedNetwork } from './hall/cache'
import { navigatorGrid,deckGuide,distance } from './hall/navigation'
import { frameExhibit } from './hall/framing'
import { createRenderer } from './hall/render'
import { createArchitecturalMaterials } from './hall/materials'
import { buildEnvironment } from './hall/environment'
import { stationInterior, type Room, type Post } from './hall/architecture'
import { createExhibits } from './hall/exhibits'
import { controls, footsteps } from './hall/controls'
import { drawMap, mapTarget, eye, lobby, locationOf, nearExhibit, stations, makeLift, lift, atLift, deckHeight, atLibrary, library, clearPose, canStand, type Point } from './hall/plan'

const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
const button=(id:string)=>el<HTMLButtonElement>(id)
const input=(id:string)=>el<HTMLInputElement>(id)
const canvas=el<HTMLCanvasElement>('viewport')
const world=el('world')
const clamp=(v:number,low:number,high:number)=>Math.max(low,Math.min(high,v))
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const base=new URL(world.dataset.base!,location.href)
const menu=el<HTMLDialogElement>('menu')
const enter=button('enter')
const retry=button('retry')
const interact=button('interact')
const action=button('demonstrate')
const quality=el<HTMLSelectElement>('quality')
const savedKey='beitian-hall-v1'
const compactMedia=matchMedia('(pointer: coarse), (max-width: 720px)')
const isCompact=()=>compactMedia.matches
const bootProgress=document.getElementById('boot-progress')
const bootBar=document.getElementById('boot-bar')
const bootText=document.getElementById('boot-text')
const bootRetry=document.getElementById('boot-retry') as HTMLButtonElement | null
let bootPercent=0
function setBoot(percent:number,text?:string,options?:{done?:boolean;failed?:boolean}){
    bootPercent=clamp(percent,0,100)
    const rounded=Math.round(bootPercent)
    if(bootBar)bootBar.style.width=rounded+'%'
    if(bootProgress){
        bootProgress.setAttribute('aria-valuenow',String(rounded))
        if(options?.done!==undefined)bootProgress.hidden=options.done
    }
    if(bootText&&text!==undefined)bootText.textContent=text
    if(bootRetry&&options?.failed!==undefined)bootRetry.hidden=!options.failed
}
let contextLost=false
let savedMode:'start'|'walk'|'inspect'='start'
let rafId=0
let onContextRestored:(()=>void)|null=null
function fatal(message:string){
    world.dataset.mode='error'
    el('reason').textContent=message
    el('fatal').hidden=false
    if(menu.open)menu.close()
    if(document.pointerLockElement===canvas)document.exitPointerLock()
}
retry.onclick=()=>location.reload()
canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    if(contextLost)return
    contextLost=true
    const current=world.dataset.mode
    if(current==='start'||current==='walk'||current==='inspect')savedMode=current
    if(rafId){cancelAnimationFrame(rafId);rafId=0}
    fatal('图形设备连接中断，正在等待恢复；若长时间未恢复请重新载入。')
})
canvas.addEventListener('webglcontextrestored',()=>{
    if(!contextLost)return
    contextLost=false
    el('fatal').hidden=true
    world.dataset.mode=savedMode
    onContextRestored?.()
})

async function start(){
    const worldData=JSON.parse(el('world-data').textContent!)
    const {rooms,posts}:{rooms:Room[];posts:Post[]}=worldData
    const modelBytes:Record<string,number>=worldData.modelBytes||{}
    if (!Array.isArray(rooms)||!rooms.every(room=>room.id in stations))throw Error('展厅配置无效')
    const byId:Record<string,Room>=Object.fromEntries(rooms.map(r=>[r.id,r]))
    const modelToRoom:Record<string,string>={}
    for(const r of rooms){
        if(r.model)modelToRoom[r.model]=r.id
        if(r.variant)modelToRoom[r.variant]=r.id
    }
    configureAssetDelivery({ cdnSha: world.dataset.cdnSha || '', basePath: base.pathname })

    // Register scoped Service Worker for 0-RTT repeat visits (skipped in offline portable build or ?nosw=1).
    const searchParams=new URLSearchParams(location.search)
    if('serviceWorker' in navigator && !window.hallFile && /^https?:$/i.test(location.protocol)){
        const swPath=world.dataset.sw
        if(searchParams.get('nosw')==='1'){
            navigator.serviceWorker.getRegistrations().then(regs=>Promise.all(regs.map(r=>r.unregister()))).catch(()=>{})
        }else if(swPath){
            const swUrl=new URL(swPath,location.href)
            const swScope=new URL('hall/',base).pathname
            void navigator.serviceWorker.register(swUrl.href,{scope:swScope,updateViaCache:'none'}).catch(()=>{})
        }
    }

    const initial=searchParams.get('exhibit')||''
    const initialModel=Object.hasOwn(byId,initial)?byId[initial].model||'':''
    const earlyHero=initialModel||'freedom'
    prefetchBuffer(
        file(base,'models/hall/'+earlyHero+'.glb'+(earlyHero==='apollo'?'?v=golden-dragon-2':'')),
        'high',
        modelBytes[earlyHero]
    )

    const nextPaint=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
    setBoot(18,'正在初始化三维渲染引擎…',{done:false,failed:false})
    if(!MeshoptDecoder.supported){fatal('模型解码需要 WebAssembly，请换用支持它的浏览器。');return}
    if(!canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance',alpha:false})){
        fatal('请在浏览器中开启 WebGL 2 和硬件加速，再重新载入。');return
    }
    setBoot(32,'正在初始化渲染管线…')
    await nextPaint()
    const view=createRenderer(T,canvas)
    const {scene,camera,needShadow,needSpotShadow}=view
    setBoot(44,'正在构建展馆空间…')
    await nextPaint()
    const archMats=createArchitecturalMaterials(T,view.renderer,base)
    if(view.deck)archMats.applyFloorPBR(view.deck,20,14)
    const kit=stationInterior(T,scene,rooms,posts,base,archMats)
    const occluders:any[]=[]
    const isDescendant=(node:any,ancestor:any)=>{
        for(let cur=node;cur;cur=cur.parent)if(cur===ancestor)return true
        return false
    }
    scene.traverse((obj:any)=>{
        if(!obj.isInstancedMesh||obj.material?.transparent)return
        if((obj.layers.mask&1)===0)return
        if(kit.car&&isDescendant(obj,kit.car))return
        occluders.push(obj)
    })
    const env=buildEnvironment({T,scene,renderer:view.renderer,materials:archMats,rooms})
    const baseChildren=new Set<any>(scene.children)
    const collection=createExhibits(T,scene,kit,new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),rooms,base,needShadow,notify,needSpotShadow)
    const burstPose=()=>collection.isBurst()
    const pageAbort=new AbortController()
    const pageSig={signal:pageAbort.signal}
    const sound=footsteps(input('sound'))
    const seen=new Set<string>()
    const readPosts=new Set<string>()
    const postIds=new Set(posts.map(p=>p.id))
    input('bob').checked=!reduced
    try {
        const saved=JSON.parse(localStorage.getItem(savedKey)||'{}')
        for(const id of saved.seen||[]) if(byId[id])seen.add(id)
        for(const id of saved.read||[]) if(postIds.has(id))readPosts.add(id)
        if(typeof saved.sound==='boolean')input('sound').checked=saved.sound
        if(!reduced && typeof saved.bob==='boolean')input('bob').checked=saved.bob
        if(saved.sense)input('sense').value=saved.sense
        if(['low','high','auto'].includes(saved.quality))quality.value=saved.quality
    }catch{ /* Private browsing can disable local storage. */ }
    view.quality(quality.value)
    const save=()=>{
        try{
            localStorage.setItem(savedKey,JSON.stringify({seen:[...seen],read:[...readPosts],quality:quality.value,sense:input('sense').value,
                bob:input('bob').checked,sound:input('sound').checked}))
        }catch{ /* The current visit stays usable without persistence. */ }
    }
    function progress(){
        el('count').textContent=seen.size+' / '+rooms.length
        el('count').title='已观察 '+seen.size+' 件展品'
        menu.querySelectorAll<HTMLButtonElement>('#routes [data-id]').forEach(b=>{
            b.querySelector('b')!.textContent=seen.has(b.dataset.id!)?'✓':'→'
        })
    }
    progress()
    let notice=0
    function notify(text:string) {
        clearTimeout(notice)
        el('toast').textContent=text
        el('toast').hidden=false
        notice=window.setTimeout(()=>{el('toast').hidden=true},2350)
    }
    const player={...lobby}
    const elevator=makeLift()
    let readingDesk=false,fromArchive=false,archivePosition=0
    const benchRadius=.36
    const hitsBench=(x:number,z:number)=>
        !!env.colliders?.some(([bx,bz,bw,bd])=>
            Math.abs(x-bx)<=bw*.5+benchRadius && Math.abs(z-bz)<=bd*.5+benchRadius
        )
    const nav=navigatorGrid((x,z,burst)=>canStand(x,z,burst)&&!hitsBench(x,z))
    const guide=deckGuide(T,scene,deckHeight)
    const destinations:Record<string,{arrival:number[];title:string;accent:string}>={
        ...Object.fromEntries(rooms.map(r=>[r.id,{...stations[r.id],title:r.title,accent:r.accent}])),
        lift:{...lift,title:'观景升降梯',accent:'#ffca71'},
        library:{...library,title:'作品档案',accent:'#8aeaff'},
        lobby:{arrival:[lobby.x,lobby.z],title:'中央大厅',accent:'#ffffff'}
    }
    let walking=false,tracked='',path:Point[]=[],pathStamp=''
    function routeStyle(walk:boolean) {
        walking=walk
        button('instant').setAttribute('aria-pressed',String(!walk))
        button('walking').setAttribute('aria-pressed',String(walk))
        el('mapHelp').textContent=walk?'选择目的地，跟随地面箭头步行。':'白色箭头是你的位置，选择目的地即可快速前往。'
    }
    function track(id:string) {
        tracked=id
        button('tracking').hidden=!id
        button('stopGuide').hidden=!id
        path=[];pathStamp=''
        guide.arrows.count=0
        if(menu.open)drawMap(el('map'),player,player.yaw,rooms,true,path)
    }
    button('instant').onclick=()=>routeStyle(false)
    button('walking').onclick=()=>routeStyle(true)
    button('stopGuide').onclick=button('tracking').onclick=()=>track('')
    function updateGuide(nearby:string){
        if(!tracked||elevator.moving)return
        const upstairs=elevator.upper
        const dest=destinations[tracked]
        const [x,z]=dest.arrival
        const goal=upstairs?lift:{x,z}
        const gap=distance(player,goal)
        const arrived=!upstairs && ((gap<1.55 && (nearby===tracked||tracked==='lobby')) ||
            (tracked===nearby && (tracked==='lift'||tracked==='library')))
        if(arrived) {
            if(!nearby)notify('已到达 · '+dest.title)
            track('');return
        }
        const stamp=tracked+String(burstPose())+String(upstairs)
        if(!path.length||pathStamp!==stamp||distance(path[0],player)>1){
            pathStamp=stamp
            path=upstairs?[{...player},goal]:nav.route(player,goal,burstPose())
            if(!path.length){
                track('');notify('请先走到开阔处，再开启导航');return
            }
            guide.trace(path,upstairs,dest.accent)
        }
        const ahead=path[1]
        let left=distance(player,ahead)
        for(let i=2;i<path.length;i++)left+=distance(path[i-1],path[i])
        const face=!upstairs&&gap<1.55&&(stations[tracked]||(tracked==='library'?library:null))
        const toward=face||ahead
        const label=upstairs?'回到升降梯':dest.title
        const heading=Math.atan2(toward.x-player.x,player.z-toward.z)+player.yaw
        el('bearing').style.transform='rotate('+heading+'rad)'
        const status=face?'转向展品':upstairs&&nearby==='lift'?'乘梯下行':Math.ceil(left)+' m'
        const next=label+' · '+status
        if(el('distance').textContent!==next)el('distance').textContent=next
    }
    let mode:'start'|'walk'|'inspect'='start'
    let locationId='', near='', lastGuide=0, foot=0, gait=0, sway=0
    let target:Room, orbitYaw=0, orbitPitch=0, zoom=1, zoomGoal=1
    let opened='', changing=false, interacted=false, snapFocus=true
    let elevation=0,verticalSpeed=0,panX=0,panY=0
    let centerX=.071,centerY=.053
    const album=albumViewer(base,leaveInspect,()=>canvas.focus({preventScroll:true}))
    const photos=photography(world,canvas,collection.picture,()=>{
        if(menu.open)menu.close()
        if(mode==='inspect')leaveInspect()
        setHover(false)
        inputControl.clear()
    },()=>jump('photo'),notify)
    const state=()=>menu.open?'menu':album.open?'album':photos.preview?'proof':mode

    // Cache hot DOM references & viewport rect to eliminate per-frame DOM queries and forced reflows.
    const bobInput=input('bob')
    const fpsInput=input('fps')
    const senseInput=input('sense')
    const locationEl=el('location')
    const sectorEl=el('sector')
    const loadingEl=el('loading')
    const interactSpan=interact.querySelector('span')!
    const rateEl=el('rate')
    const miniCanvas=el<HTMLCanvasElement>('mini')
    const guideEl=el('guide')
    let canvasRect=canvas.getBoundingClientRect()
    const refreshCanvasRect=()=>{ canvasRect=canvas.getBoundingClientRect() }
    window.addEventListener('resize',refreshCanvasRect,{passive:true,signal:pageAbort.signal})

    // 3D raycast picking for walk mode (supports userData.exhibitId + registered exhibit roots, with Box3 broadphase).
    const raycaster=new T.Raycaster()
    const ndc=new T.Vector2()
    const invMatrix=new T.Matrix4()
    const localRay=new T.Ray()
    const hitPoint=new T.Vector3()
    const scratchHits:any[]=[]
    const pickStack:any[]=[]
    let pickables:Array<{root:any;id:string;box:any;childCount:number}>=[]
    let pickChildCount=-1,pickLoadedSize=-1,lastHoverCheck=0,hovered=false
    function setHover(next:boolean){
        if(hovered===next)return
        hovered=next
        canvas.classList.toggle('canvas-hover',next)
    }
    function taggedExhibitId(obj:any):string{
        for(let cur=obj;cur;cur=cur.parent){
            const id=cur.userData?.exhibitId
            if(typeof id==='string'&&Object.hasOwn(byId,id))return id
        }
        return ''
    }
    function refreshPickables(){
        if(scene.children.length===pickChildCount&&collection.loaded.size===pickLoadedSize)return
        pickChildCount=scene.children.length
        pickLoadedSize=collection.loaded.size
        const loadedMap=new Map<any,string>()
        for(const [key,root] of collection.loaded){
            const id=modelToRoom[key]
            if(id&&root)loadedMap.set(root,id)
        }
        const found:Array<{root:any;id:string;box:any;childCount:number}>=[]
        const seenRoots=new Set<any>()
        for(const child of scene.children){
            if(!child||child===kit.car)continue
            let id=taggedExhibitId(child)||loadedMap.get(child)||''
            if(!id&&child.isGroup&&!baseChildren.has(child)){
                let best='',bestDist=.25
                for(const r of rooms){
                    const s=stations[r.id]
                    const d=Math.hypot(child.position.x-s.x,child.position.z-s.z)
                    if(d<bestDist){bestDist=d;best=r.id}
                }
                id=best
            }
            if(id&&!seenRoots.has(child)){
                seenRoots.add(child)
                found.push({root:child,id,box:new T.Box3(),childCount:-1})
            }
        }
        for(const [root,id] of loadedMap){
            if(!seenRoots.has(root)){
                seenRoots.add(root)
                found.push({root,id,box:new T.Box3(),childCount:-1})
            }
        }
        pickables=found
    }
    function meshHitDistance(mesh:any,maxDist:number):number{
        if(!mesh.isMesh||!mesh.visible||!mesh.geometry)return Infinity
        if((mesh.layers.mask&1)===0||mesh.renderOrder===2)return Infinity
        const geo=mesh.geometry
        const triCount=geo.index?geo.index.count/3:(geo.attributes.position?.count||0)/3
        if(!mesh.isInstancedMesh&&triCount>6000){
            if(!geo.boundingBox)geo.computeBoundingBox()
            if(!geo.boundingBox)return Infinity
            invMatrix.copy(mesh.matrixWorld).invert()
            localRay.copy(raycaster.ray).applyMatrix4(invMatrix)
            if(geo.boundingBox.containsPoint(localRay.origin))return Infinity
            if(!localRay.intersectBox(geo.boundingBox,hitPoint))return Infinity
            hitPoint.applyMatrix4(mesh.matrixWorld)
            const d=raycaster.ray.origin.distanceTo(hitPoint)
            return d<=maxDist?d:Infinity
        }
        scratchHits.length=0
        raycaster.far=maxDist
        raycaster.intersectObject(mesh,false,scratchHits)
        raycaster.far=Infinity
        return scratchHits.length?scratchHits[0].distance:Infinity
    }
    function pickExhibitAt(clientX:number,clientY:number):string{
        if(mode!=='walk'||menu.open||album.open||photos.active||photos.preview||elevator.moving)return ''
        if(document.pointerLockElement===canvas)return ''
        const rect=canvasRect.width>0?canvasRect:(canvasRect=canvas.getBoundingClientRect())
        if(rect.width<=0||rect.height<=0)return ''
        ndc.set(((clientX-rect.left)/rect.width)*2-1,-((clientY-rect.top)/rect.height)*2+1)
        raycaster.setFromCamera(ndc,camera)
        refreshPickables()
        let bestId='',bestDist=34
        for(const item of pickables){
            if(!item.root.visible)continue
            // Broadphase world Box3 rejection skips ~90%+ non-intersecting exhibits without traversing child meshes.
            // Recompute automatically whenever a lazy bay builds or a prop GLB attaches (children.length changes).
            const cLen=item.root.children?item.root.children.length:0
            if(item.childCount!==cLen){
                item.box.setFromObject(item.root)
                if(!item.box.isEmpty()){
                    item.box.expandByScalar(.6)
                    item.childCount=cLen
                }
            }
            if(item.childCount>=0 && !raycaster.ray.intersectsBox(item.box))continue
            pickStack.length=0
            pickStack.push(item.root)
            while(pickStack.length){
                const node=pickStack.pop()
                if(!node||!node.visible)continue
                if(node.isMesh){
                    const d=meshHitDistance(node,bestDist)
                    if(d<bestDist){
                        bestDist=d
                        bestId=taggedExhibitId(node)||item.id
                    }
                }
                if(node.children?.length){
                    for(let i=0;i<node.children.length;i++)pickStack.push(node.children[i])
                }
            }
        }
        if(!bestId)return ''
        // Reject exhibits occluded by solid interior architecture walls/towers.
        raycaster.far=Math.max(.05,bestDist-.15)
        for(let i=0;i<occluders.length;i++){
            const wall=occluders[i]
            if(!wall.visible||wall.parent&&!wall.parent.visible)continue
            scratchHits.length=0
            raycaster.intersectObject(wall,false,scratchHits)
            if(scratchHits.length){
                raycaster.far=Infinity
                return ''
            }
        }
        raycaster.far=Infinity
        return bestId
    }
    function handleHover(x:number,y:number){
        if(x<0||y<0||mode!=='walk'||menu.open||album.open||photos.active||photos.preview||elevator.moving){
            setHover(false);return
        }
        const now=performance.now()
        if(now-lastHoverCheck<65)return
        lastHoverCheck=now
        setHover(Boolean(pickExhibitAt(x,y)))
    }
    function handlePick(x:number,y:number){
        const id=pickExhibitAt(x,y)
        if(!id)return
        setHover(false)
        inspectRoom(id)
    }

    const inputControl=controls(canvas,el('joystick'),state,rotate,resizeOrbit,shortcut,pan,{
        pick:handlePick,hover:handleHover
    })
    function setMode(next:typeof mode) {
        if(album.open)album.close()
        if(photos.active||photos.preview)photos.close()
        mode=next
        world.dataset.mode=next
        world.classList.remove('clean')
        setHover(false)
        inputControl.clear()
        if(next!=='walk')inputControl.unlock()
        canvas.focus({preventScroll:true})
    }
    function rotate(dx:number,dy:number){
        const factor=senseInput.valueAsNumber
        if(mode==='inspect'){
            orbitYaw-=dx*.006*factor
            orbitPitch=clamp(orbitPitch+dy*.005*factor,-.45,1.37)
        }else if(mode==='walk'){
            player.yaw-=dx*(document.pointerLockElement===canvas?.00245:.0043)*factor
            player.pitch=clamp(player.pitch-dy*.00355*factor,-1.38,1.47)
        }
    }
    function pan(dx:number,dy:number) {
        if(mode!=='inspect')return
        const w=canvasRect.width||canvas.clientWidth||1, h=canvasRect.height||canvas.clientHeight||1
        panX=clamp(panX+dx*zoomGoal/w,-.55,.55)
        panY=clamp(panY-dy*zoomGoal/h,-.55,.55)
    }
    function resizeOrbit(factor:number,x?:number,y?:number) {
        const next=clamp(zoomGoal*factor,.115,1.4)
        if(x!==undefined&&y!==undefined && next<zoomGoal) {
            const w=canvasRect.width||canvas.clientWidth||1, h=canvasRect.height||canvas.clientHeight||1
            panX=clamp(panX+(x/w-.5-centerX)*(next-zoomGoal),-.55,.55)
            panY=clamp(panY+(.5-y/h-centerY)*(next-zoomGoal),-.55,.55)
        }else if(next>zoomGoal) {
            const k=Math.max(0,1-next)/Math.max(.001,1-zoomGoal)
            panX*=k;panY*=k
        }
        zoomGoal=next
    }
    function resetOrbit(){
        const s=stations[target.id]
        orbitYaw=Math.atan2(player.x-s.x,player.z-s.z)
        orbitPitch=target.id==='freedom'?-.09:target.id==='starship'?.31:.21
        zoomGoal=1;panX=panY=0
    }
    button('recenter').onclick=resetOrbit
    function shortcut(code:string){
        if(code==='enter'){if(!enter.disabled)enter.click();return}
        if(code==='drag'){notify('按住鼠标拖动即可环顾');return}
        if(menu.open){
            if(code==='Escape'){
                if(opened==='archive'&&archiveSearch&&document.activeElement===archiveSearch&&archiveSearch.value){
                    archiveSearch.value=''
                    filterArchive()
                    return
                }
                back()
            }
            else if(code==='KeyM'||code==='KeyP')menu.close()
            return
        }
        if(photos.preview){
            if(code==='Escape'||code==='KeyC'||code==='KeyE')photos.close()
            else if(code==='Space')photos.open()
            return
        }
        if(mode==='walk' && code==='KeyC'){
            if(photos.active)photos.close()
            else photos.open()
            return
        }
        if(photos.active){
            if(code==='Space'){photos.shutter();return}
            if(code==='Escape'){photos.close();return}
            if(code==='KeyE'||code==='KeyH')return
        }
        if(album.open && code!=='KeyM'){album.shortcut(code);return}
        if(code==='KeyH' && !isCompact()) {world.classList.toggle('clean');return}
        if(code==='KeyV' && ((mode==='walk' && locationId==='photo') || (mode==='inspect' && target?.id==='photo'))){
            cycleAnimeWall()
            return
        }
        if(code==='KeyM'){if(menu.open)menu.close();else openMenu('mapPage');return}
        if(code==='Escape'||code==='KeyP'){
            if(mode==='inspect')leaveInspect()
            else openMenu('settings')
        }
        if(mode==='walk'&&code==='Space'&&!elevator.moving&&elevation===0&&verticalSpeed===0){
            verticalSpeed=4.7
        }
        if(code==='KeyE')mode==='inspect'?leaveInspect():observe()
        if(mode==='inspect'){
            if(code==='KeyR')resetOrbit()
            if(code==='Equal')resizeOrbit(.8)
            if(code==='Minus')resizeOrbit(1.25)
            if(code==='Space')action.click()
        }
    }
    // Archive filter, search, card state & reader sticky progress controls (all optional DOM guarded).
    type ArchiveCategory='hardware'|'ai'|'design'
    const archiveCategoryByPost:Record<string,ArchiveCategory>={
        'freedom-gundam-dev-process':'hardware',
        'natural-selection-starship-dev-process':'hardware',
        'arms-dev-process':'hardware',
        'mimir-dev-process':'ai',
        'mytime-dev-process':'ai',
        'hot-hits-dev-process':'ai',
        'obs-character-snap-demo':'ai',
        'https-beitian-xhx.github.io-personal-webpage-p-paper-format-tool':'ai',
        'ledger-app':'ai',
        'photo-journal-web':'design',
        'none':'design',
        'why-i-maintain-a-personal-website':'design'
    }
    const categoryKeywords:Record<ArchiveCategory,string>={
        hardware:'3d 硬件 机械 模型 高达 星舰 机械臂',
        ai:'ai 工程 工具 软件 研究 效率 自动化',
        design:'视觉 随笔 摄影 设计 建站 动画'
    }
    const roomByArticle=new Map<string,Room>()
    for(const r of rooms)if(r.article)roomByArticle.set(r.article,r)
    function resolveArchiveCategory(post:Post,room?:Room):ArchiveCategory{
        if(Object.hasOwn(archiveCategoryByPost,post.id))return archiveCategoryByPost[post.id]
        if(room&&['freedom','starship','arms','models','whale'].includes(room.id))return 'hardware'
        if(room&&['photo','essay','homepage'].includes(room.id))return 'design'
        return 'ai'
    }
    const archiveFilters=document.getElementById('archive-filters')
    const archiveSearch=document.getElementById('archive-search') as HTMLInputElement | null
    const archiveCount=document.getElementById('archive-count')
    const archiveList=document.getElementById('archive-list')||el('archive')
    const readerEl=document.getElementById('reader')
    const readerBack=document.getElementById('reader-back') as HTMLButtonElement | null
    const readerExhibit=document.getElementById('reader-exhibit') as HTMLButtonElement | null
    const readerProgressBar=document.getElementById('reader-progress-bar')
    let archiveEmpty=document.getElementById('archive-empty')
    let archiveFilter:'all'|ArchiveCategory='all'
    menu.tabIndex=-1
    type ArchiveItem={entry:HTMLElement;post:Post;room?:Room;cat:ArchiveCategory;search:string}
    const archiveItems:ArchiveItem[]=[]
    for(const entry of archiveList.querySelectorAll<HTMLElement>('.archive-entry,.archive-card')){
        const readBtns=[...entry.querySelectorAll<HTMLElement>('[data-post]')]
        const postId=entry.dataset.postCard||entry.dataset.post||readBtns[0]?.dataset.post||''
        const post=posts.find(p=>p.id===postId)
        if(!post)continue
        const room=roomByArticle.get(post.id)
        const cat=resolveArchiveCategory(post,room)
        entry.dataset.category=cat
        if(room?.accent&&!entry.style.getPropertyValue('--accent'))entry.style.setProperty('--accent',room.accent)
        for(const btn of readBtns){
            btn.onclick=event=>{
                event.stopPropagation()
                read(post)
            }
        }
        entry.addEventListener('click',event=>{
            const hit=event.target instanceof Element?event.target.closest('button,a'):null
            if(hit)return
            read(post)
        },pageSig)
        for(const jumpBtn of entry.querySelectorAll<HTMLButtonElement>('[data-id]')){
            const dest=jumpBtn.dataset.id
            if(!dest)continue
            jumpBtn.onclick=event=>{
                event.stopPropagation()
                routeTo(dest)
            }
        }
        const search=[
            post.title,post.summary,post.date,post.id,
            room?.number,room?.title,room?.name,room?.code,
            categoryKeywords[cat]
        ].filter(Boolean).join(' ').toLowerCase()
        archiveItems.push({entry,post,room,cat,search})
    }
    function syncArchiveCards(){
        for(const item of archiveItems){
            const isRead=readPosts.has(item.post.id)
            const isVisited=!!(item.room&&seen.has(item.room.id))
            item.entry.classList.toggle('is-read',isRead)
            item.entry.classList.toggle('is-visited',isVisited)
            item.entry.dataset.read=String(isRead)
            item.entry.dataset.visited=String(isVisited)
            const statusEl=item.entry.querySelector<HTMLElement>('[data-archive-status],.archive-status')
            if(statusEl){
                const text=isRead?'已阅':isVisited?'已到访':''
                statusEl.textContent=text
                statusEl.hidden=!text
            }
        }
    }
    function filterArchive(){
        const query=(archiveSearch?.value||'').trim().toLowerCase()
        const terms=query?query.split(/\s+/).filter(Boolean):[]
        let shown=0
        for(const item of archiveItems){
            const matchCat=archiveFilter==='all'||item.cat===archiveFilter
            const matchQuery=!terms.length||terms.every(term=>item.search.includes(term))
            const visible=matchCat&&matchQuery
            item.entry.hidden=!visible
            if(visible)shown++
        }
        if(archiveFilters){
            for(const chip of archiveFilters.querySelectorAll<HTMLButtonElement>('[data-filter]')){
                const active=chip.dataset.filter===archiveFilter
                chip.classList.toggle('is-active',active)
                chip.setAttribute('aria-pressed',String(active))
            }
        }
        if(archiveCount){
            const readSuffix=readPosts.size?` · 已阅 ${readPosts.size} 篇`:''
            archiveCount.textContent=(archiveFilter==='all'&&!terms.length
                ?`共 ${posts.length} 篇`
                :`匹配 ${shown} / ${posts.length} 篇`)+readSuffix
        }
        if(!archiveEmpty&&shown===0){
            archiveEmpty=document.createElement('p')
            archiveEmpty.id='archive-empty'
            archiveEmpty.className='archive-empty'
            archiveEmpty.setAttribute('role','status')
            archiveEmpty.textContent='未找到匹配的作品，可切换分类或按 Esc 清空关键词。'
            archiveList.append(archiveEmpty)
        }
        if(archiveEmpty)archiveEmpty.hidden=shown>0
    }
    if(archiveFilters){
        archiveFilters.addEventListener('click',event=>{
            const chip=event.target instanceof Element?event.target.closest<HTMLButtonElement>('[data-filter]'):null
            const next=chip?.dataset.filter
            if(next==='all'||next==='hardware'||next==='ai'||next==='design'){
                archiveFilter=next
                filterArchive()
            }
        },pageSig)
    }
    if(archiveSearch){
        archiveSearch.addEventListener('input',filterArchive,pageSig)
        archiveSearch.addEventListener('search',filterArchive,pageSig)
    }
    syncArchiveCards()
    filterArchive()
    function updateReaderProgress(){
        if(!readerProgressBar)return
        if(!menu.open||opened!=='reader'){
            readerProgressBar.style.width='0%'
            return
        }
        const scroller=readerEl&&readerEl.scrollHeight>readerEl.clientHeight+2?readerEl:menu
        const max=scroller.scrollHeight-scroller.clientHeight
        const ratio=max>0?clamp(scroller.scrollTop/max,0,1):0
        readerProgressBar.style.width=(ratio*100).toFixed(2)+'%'
    }
    menu.addEventListener('scroll',updateReaderProgress,{passive:true,signal:pageAbort.signal})
    if(readerEl)readerEl.addEventListener('scroll',updateReaderProgress,{passive:true,signal:pageAbort.signal})
    if(readerBack)readerBack.onclick=back
    function openMenu(page:string){
        if(album.open)album.pause()
        setHover(false)
        inputControl.unlock()
        inputControl.clear()
        world.classList.remove('clean')
        opened=page
        menu.dataset.page=page
        el('menuTitle').textContent=page==='mapPage'?'展馆地图':page==='settings'?'暂停游览':page==='reader'?'馆内阅读':archiveCount?'作品档案':'作品档案 · '+posts.length
        for(const id of ['mapPage','settings','archive','reader'])el(id).hidden=id!==page
        if(page==='mapPage'){
            drawMap(el('map'),player,player.yaw,rooms,true,path,seen)
            el('routes').scrollTop=0
        }else if(page==='archive'){
            if(!menu.open&&archiveSearch&&archiveSearch.value)archiveSearch.value=''
            syncArchiveCards()
            filterArchive()
        }
        if(!menu.open)menu.showModal()
        button('close').setAttribute('aria-label',page==='reader'?(fromArchive?'返回作品档案':'返回展台'):'关闭')
        menu.scrollTop=0
        if(readerEl)readerEl.scrollTop=0
        updateReaderProgress()
        // Move initial dialog focus off the top-right close button to avoid a harsh yellow box.
        // Defer search focus one frame so opening via KeyE never types "e" into #archive-search.
        menu.focus({preventScroll:true})
        if(page==='archive'&&archiveSearch&&!isCompact()){
            requestAnimationFrame(()=>{
                if(menu.open&&opened==='archive'&&archiveSearch&&!isCompact()){
                    archiveSearch.focus({preventScroll:true})
                }
            })
        }
    }
    function read(post:Post){
        fromArchive=menu.open&&opened==='archive'
        if(fromArchive)archivePosition=menu.scrollTop
        if(!readPosts.has(post.id)){
            readPosts.add(post.id)
            save()
            syncArchiveCards()
            filterArchive()
        }
        renderPost(post,base,id=>jump(Object.hasOwn(destinations,id)?id:'lobby'))
        const backText=fromArchive?'返回作品档案':'返回展台'
        button('storyEnd').textContent=backText
        if(readerBack)readerBack.textContent='← '+backText
        if(readerExhibit){
            const room=roomByArticle.get(post.id)
            readerExhibit.hidden=!room
            if(room){
                readerExhibit.textContent='去 '+room.number+' '+room.title+' ↗'
                readerExhibit.style.setProperty('--accent',room.accent)
                readerExhibit.onclick=()=>jump(room.id)
            }else{
                readerExhibit.onclick=null
            }
        }
        openMenu('reader')
        requestAnimationFrame(updateReaderProgress)
    }
    button('storyEnd').onclick=back
    function back(){
        if(opened==='reader'&&fromArchive){
            openMenu('archive')
            menu.scrollTop=archivePosition
            return
        }
        if(opened==='archive'&&mode==='walk'&&!readingDesk)openMenu('settings')
        else menu.close()
        readingDesk=false
    }
    button('mapButton').onclick=button('radar').onclick=()=>openMenu('mapPage')
    button('pauseButton').onclick=()=>openMenu('settings')
    button('library').onclick=button('openArchive').onclick=()=>openMenu('archive')
    button('close').onclick=back
    button('resume').onclick=()=>menu.close()
    menu.oncancel=e=>{e.preventDefault();back()}
    menu.onclose=()=>{readingDesk=false;inputControl.clear();canvas.focus({preventScroll:true})}
    quality.onchange=()=>{view.quality(quality.value);save()}
    input('bob').onchange=input('sense').onchange=save
    input('sound').onchange=()=>{sound.enable();sound.hit(true);save()}
    button('fullscreen').hidden=!document.fullscreenEnabled
    button('fullscreen').onclick=async()=>{
        try{
            if(document.fullscreenElement)await document.exitFullscreen()
            else await document.documentElement.requestFullscreen()
        }catch{button('fullscreen').textContent='全屏不可用'}
    }
    document.addEventListener('fullscreenchange',()=>{
        button('fullscreen').textContent=document.fullscreenElement?'退出全屏':'全屏'
    },pageSig)
    compactMedia.addEventListener('change',()=>{
        if(isCompact()){
            world.classList.remove('clean')
            setHover(false)
        }
    },pageSig)
    function fade(){
        if(!reduced)el('cut').animate([{opacity:.84},{opacity:0}],{duration:370,easing:'ease-out'})
    }
    // Background preloader pause gate: yields 100% of HTTP/2 bandwidth and main-thread decode
    // whenever the visitor jumps to a hall or actively requests an exhibit.
    let highPriorityCount=0
    let preloadHoldUntil=0
    function holdBackgroundPreload(ms=2800){
        preloadHoldUntil=Math.max(preloadHoldUntil,performance.now()+ms)
    }
    function trackHighPriority<X>(p:Promise<X>|undefined):Promise<X|undefined>{
        if(!p)return Promise.resolve(undefined)
        highPriorityCount++
        return p.finally(()=>{ highPriorityCount=Math.max(0,highPriorityCount-1) })
    }
    function waitPreloadIdle(signal:AbortSignal){
        return new Promise<void>(resolve=>{
            if(signal.aborted){resolve();return}
            let tid=0
            const done=()=>{
                clearTimeout(tid)
                signal.removeEventListener('abort',done)
                resolve()
            }
            const check=()=>{
                if(signal.aborted){done();return}
                const waitMs=preloadHoldUntil-performance.now()
                if(highPriorityCount===0 && waitMs<=0){done();return}
                tid=window.setTimeout(check,Math.max(180,Math.min(600,waitMs>0?waitMs:220)))
            }
            signal.addEventListener('abort',done,{once:true})
            check()
        })
    }

    function jump(id:string) {
        if(menu.open)menu.close()
        setMode('walk')
        track('')
        holdBackgroundPreload(3000)
        elevator.reset();kit.car.position.y=0
        const s=stations[id]
        if(id==='lift'||id==='library'){
            const [x,z]=(id==='lift'?lift:library).arrival
            Object.assign(player,{x,z,yaw:id==='lift'?0:Math.PI,pitch:id==='lift'?.045:.105})
        }else if(s){
            Object.assign(player,{x:s.arrival[0],z:s.arrival[1],yaw:s.yaw,pitch:s.pitch})
            if(id==='photo')archMats.initGalleryTextures?.()
            kit.warmupZone?.(id)
            collection.ensureProcedural?.(id)
            void trackHighPriority(collection.ensureProp?.(id,'high'))
            const name=byId[id].model
            if(name)void trackHighPriority(collection.ensure(name,{priority:'high',expectedBytes:modelBytes[name]}))
        }else Object.assign(player,lobby)
        locationId='';near='';foot=gait=sway=elevation=verticalSpeed=0
        snapFocus=true
        sound.hit(true); fade()
        updateHUD()
    }
    const map=el<HTMLCanvasElement>('map')
    map.onpointermove=e=>{map.style.cursor=mapTarget(map,e)?'pointer':''}
    map.onclick=e=>{
        const id=mapTarget(map,e)
        if(id)routeTo(id)
    }
    for(const b of menu.querySelectorAll<HTMLButtonElement>('#mapPage [data-id]'))b.onclick=()=>routeTo(b.dataset.id!)
    function routeTo(id:string){
        if(!walking||opened==='archive'){
            const photographing=photos.active
            jump(id)
            if(photographing)photos.open()
            return
        }
        if(mode==='inspect')leaveInspect()
        menu.close()
        holdBackgroundPreload(2400)
        kit.warmupZone?.(id)
        void trackHighPriority(collection.ensureProp?.(id,'high'))
        const destModel=byId[id]?.model
        if(destModel)void trackHighPriority(collection.ensure(destModel,{priority:'high',expectedBytes:modelBytes[destModel]}))
        track(id)
        updateHUD()
    }
    const switchWallBtn=document.getElementById('switchWall') as HTMLButtonElement | null
    function syncSwitchWallLabel(info?:{index:number;total:number;name:string}){
        if(!switchWallBtn||!info)return
        switchWallBtn.textContent=`切换画展 · ${info.name} (${info.index+1}/${info.total})`
    }
    function cycleAnimeWall(){
        if(typeof kit.switchAnimeSet!=='function')return
        const res=kit.switchAnimeSet()
        syncSwitchWallLabel(res)
        sound.hit(true)
        notify(`照片墙已切换：${res.name} (${res.index+1}/${res.total})`)
    }
    if(switchWallBtn)switchWallBtn.onclick=cycleAnimeWall
    function inspectRoom(id:string){
        const room=byId[id]
        if(!room)return
        if(room.model&&!collection.loaded.has(room.model)){
            void collection.ensure(room.model,{priority:'high',expectedBytes:modelBytes[room.model]})
            notify('正在载入 '+room.name)
            return
        }
        target=room
        if(tracked===id)track('')
        setMode('inspect')
        resetOrbit();zoom=1
        world.style.setProperty('--accent',target.accent)
        el('inspectTitle').textContent=target.name
        el('inspectCode').textContent=target.number+'  /  '+target.code
        el('caption').textContent=target.caption
        action.textContent=collection.label(target)
        const post=posts.find(p=>p.id===target.article)
        album.prepare(target,post)
        button('viewShot').hidden=target.id!=='photo'||!photos.available
        if(switchWallBtn){
            switchWallBtn.hidden=target.id!=='photo'
            if(target.id==='photo'&&typeof kit.animeSetInfo==='function')syncSwitchWallLabel(kit.animeSetInfo())
        }
        el('article').hidden=!post
        button('article').onclick=post?()=>read(post):null
        el('demo').hidden=!target.demo
        if(target.demo)el<HTMLAnchorElement>('demo').href=target.demo
        button('openArchive').hidden=target.id!=='mimir'
        if(!seen.has(id)){
            seen.add(id); save(); progress()
            if(seen.size===rooms.length)notify('已集齐 '+rooms.length+' 件展品'+(isCompact()?'':' · 按 H 隐藏界面取景'))
        }
        sound.hit(true);fade()
    }
    function observe(){
        if(!near||mode!=='walk')return
        if(near==='lift'){
            if(elevator.request(player,reduced)){
                inputControl.clear()
                elevation=verticalSpeed=0
                interact.hidden=true
                sound.hit(true)
                if(reduced)fade()
                canvas.focus({preventScroll:true})
            }
            return
        }
        if(near==='library'){
            readingDesk=true
            openMenu('archive')
            return
        }
        inspectRoom(near)
    }
    function leaveInspect(){
        setMode('walk');locationId='';updateHUD();sound.hit(true);fade()
    }
    button('return').onclick=leaveInspect
    button('hop').onclick=()=>{shortcut('Space');canvas.focus({preventScroll:true})}
    button('out').onclick=()=>resizeOrbit(1.25)
    button('in').onclick=()=>resizeOrbit(.8)
    interact.onclick=observe
    action.onclick=async()=>{
        if(changing)return
        if(target.id==='photo'){photos.open();return}
        changing=true;action.disabled=true
        const room=target
        action.textContent='切换中…'
        try{
            sound.hit(true)
            await collection.activate(room)
            if(room.id==='freedom'&&!elevator.upper&&!elevator.moving)clearPose(player,burstPose())
        }finally{
            changing=false;action.disabled=false
            action.textContent=collection.label(target)
            canvas.focus({preventScroll:true})
        }
    }
    function updateHUD(){
        const current=locationOf(player)
        const ride=atLift(player) && (!elevator.upper || player.z<=lift.z+1.42)
        const id=elevator.moving?'':ride?'lift':atLibrary(player,player.yaw)?'library':nearExhibit(player,player.yaw)
        if(locationId!==current){
            locationId=current
            const r=byId[current]
            locationEl.textContent=r?r.title:'中央大厅'
            sectorEl.textContent=r?r.number+' / '+r.code:'00 / CENTRAL DECK'
            world.style.setProperty('--accent',r?.accent||'#ffae47')
            kit.warmupZone?.(current)
            if(current==='photo')archMats.initGalleryTextures?.()
            collection.ensureProcedural?.(current)
            if(current){
                holdBackgroundPreload(1800)
                void trackHighPriority(collection.ensureProp?.(current,'high'))
            }
            const model=r?.model
            if(model&&!collection.failed.has(model))void trackHighPriority(collection.ensure(model,{priority:'high',expectedBytes:modelBytes[model]}))
        }
        // Anticipatory proximity warm-up so adjacent wings/models are ready before the visitor crosses doorways.
        if(player.x<-14 && player.z>-2){
            archMats.initGalleryTextures?.()
            kit.warmupZone?.('photo')
        }
        if(player.x>1.5 && player.z>-2 && !collection.loaded.has('apollo') && !collection.failed.has('apollo')){
            void collection.ensure('apollo',{priority:'high',expectedBytes:modelBytes.apollo})
        }
        const display=elevator.moving?'升降梯 · '+elevator.height.toFixed(1)+' m':elevator.upper?'高架步道 · 12.8 m':byId[current]?.title||'中央大厅'
        if(locationEl.textContent!==display)locationEl.textContent=display
        near=id
        interact.hidden=!id
        const active=byId[id]
        const file=active?.model
        const failed=file&&collection.failed.has(file)
        if(id==='lift'||id==='library'){
            const label=id==='library'?'查阅作品档案 · '+posts.length:elevator.upper?'乘梯回到地面':'乘梯升至 12.8 米'
            if(interactSpan.textContent!==label)interactSpan.textContent=label
        }else if(active) {
            const label=(failed?'重新载入 ':file&&!collection.loaded.has(file)?'载入中 · ':'观察 ')+active.name
            if(interactSpan.textContent!==label)interactSpan.textContent=label
        }
        const local=byId[current]?.model
        const message=local&&collection.failed.has(local)&&!id?'展品载入失败，靠近展台按 E 重试':''
        if(loadingEl.textContent!==message)loadingEl.textContent=message
        loadingEl.hidden=!message
        updateGuide(id)
        drawMap(miniCanvas,player,player.yaw,rooms,false,path,seen)
    }
    enter.onclick=()=>{
        if(enter.disabled)return
        sound.enable()
        jump('lobby')
        lastGuide=performance.now()
        if(!isCompact())notify('鼠标拖动环顾 · F 锁定视角')
    }

    const toTarget=new T.Vector3()
    let hasViewOffset=false, lastCamFov=-1, lastCamAspect=-1
    function placeCamera(dt:number,t:number) {
        const portrait=camera.aspect<.88
        if(mode==='start'){
            if(hasViewOffset){camera.clearViewOffset();hasViewOffset=false}
            const nextFov=portrait?78:64
            if(camera.fov!==nextFov||camera.aspect!==lastCamAspect){
                camera.fov=nextFov;lastCamFov=nextFov;lastCamAspect=camera.aspect
                camera.updateProjectionMatrix()
            }
            const pan=reduced?0:Math.sin(t*.12)*.5
            if(portrait){
                camera.position.set(-2+pan,1.33,12.29)
                camera.rotation.set(.045,-.082,0)
            }else{
                camera.position.set(-7.6+pan,1.44,8.8)
                camera.rotation.set(.263,-.36+Math.atan(.235*camera.aspect),0)
            }
        }else if(mode==='walk'){
            if(hasViewOffset){camera.clearViewOffset();hasViewOffset=false}
            const nextFov=portrait?78:64
            if(camera.fov!==nextFov||camera.aspect!==lastCamAspect){
                camera.fov=nextFov;lastCamFov=nextFov;lastCamAspect=camera.aspect
                camera.updateProjectionMatrix()
            }
            const prevX=player.x, prevZ=player.z
            let dist=inputControl.tick(player,dt,elevator.upper,elevator.moving,burstPose())
            if(!elevator.upper&&!elevator.moving&&env.colliders?.length&&hitsBench(player.x,player.z)){
                if(!hitsBench(player.x,prevZ))player.z=prevZ
                else if(!hitsBench(prevX,player.z))player.x=prevX
                else if(!hitsBench(prevX,prevZ)){player.x=prevX;player.z=prevZ}
                dist=Math.hypot(player.x-prevX,player.z-prevZ)
            }
            if(elevator.advance(player,dt)){
                inputControl.clear()
                sound.hit(true)
                notify(elevator.upper?'往右走上步道，回到黄线内乘梯下行':'已回到地面')
            }
            kit.car.position.y=elevator.height
            if(elevation>0 || verticalSpeed>0) {
                verticalSpeed-=14*dt
                elevation=Math.max(0,elevation+verticalSpeed*dt)
                if(!elevation){verticalSpeed=0;foot=0;sound.hit()}
            }else {foot+=dist;gait+=dist*3.7}
            if(foot>.89) {sound.hit();foot%=.89}
            sway=T.MathUtils.damp(sway,dist>0&&bobInput.checked?1:0,14,dt)
            const level=elevator.height+(elevator.upper||elevator.moving?0:deckHeight(player.x,player.z))
            camera.position.set(player.x,eye+level+elevation+Math.sin(gait*2)*.025*sway,player.z)
            camera.rotation.set(player.pitch,player.yaw,Math.sin(gait)*.003*sway)
            if(!interacted && t*1000-lastGuide>10500) {interacted=true;guideEl.style.opacity='.68'}
        }else{
            inputControl.tick(player,dt)
            const s=stations[target.id]
            zoom=T.MathUtils.damp(zoom,zoomGoal,16,dt)
            const burst=target.id==='freedom'&&burstPose()
            const f=frameExhibit(target.id,s,orbitYaw,orbitPitch,camera.aspect,zoom,burst)
            camera.position.set(f.x,f.y,f.z)
            toTarget.set(s.x,s.y,s.z)
            camera.lookAt(toTarget)
            camera.fov=f.fov;lastCamFov=f.fov;lastCamAspect=camera.aspect
            centerX=f.shiftX;centerY=f.shiftY
            const w=canvasRect.width||canvas.clientWidth||1, hPx=canvasRect.height||canvas.clientHeight||1
            camera.setViewOffset(w,hPx,-w*(centerX+panX/zoom),hPx*(centerY+panY/zoom),w,hPx)
            hasViewOffset=true
        }
        kit.sightline(mode==='inspect'?target.id:'',camera)
    }
    let last=performance.now(), lastHud=0, drawn=false, sampleTime=0, sampleCount=0, mainLoading=false
    let baseFocusIntensity:number|null=null
    let baseSpotIntensity:number|null=null
    let spotDirtyTime=0
    const focusPosTarget=new T.Vector3()
    const focusColorTarget=new T.Color()
    const focusAccentScratch=new T.Color()
    const spotPosTarget=new T.Vector3()
    const spotAimTarget=new T.Vector3()
    const lastSpotBakedPos=new T.Vector3(1e9,1e9,1e9)
    const lastSpotBakedAim=new T.Vector3(1e9,1e9,1e9)
    type FocusPreset={
        pos:[number,number,number]; color:string; scale:number
        spotPos:[number,number,number]; targetPos:[number,number,number]; spotScale:number; angle:number
    }
    const focusPresets:Record<string,FocusPreset>={
        freedom:{pos:[0,11.5,-5.5],color:'#ffe4be',scale:.92,spotPos:[6.5,16.5,-5.5],targetPos:[0,7.2,-16.5],spotScale:1.05,angle:.52},
        starship:{pos:[-25.5,8.2,-7.5],color:'#cfe6ff',scale:.76,spotPos:[-21.2,11.4,-4.2],targetPos:[-29.0,4.2,-10.5],spotScale:.76,angle:.50},
        arms:{pos:[25.2,5.2,-9.2],color:'#ffe6c6',scale:.86,spotPos:[22.5,8.8,-6.2],targetPos:[27.0,1.6,-10.0],spotScale:.94,angle:.48},
        mimir:{pos:[-8,6.2,22.5],color:'#e6daff',scale:.84,spotPos:[-4.2,9.2,20.2],targetPos:[-8.0,2.2,23.2],spotScale:.92,angle:.50},
        models:{pos:[6.8,4.4,6.6],color:'#f4f7fb',scale:.92,spotPos:[3.8,7.8,9.0],targetPos:[6.8,.95,6.8],spotScale:1.04,angle:.48},
        whale:{pos:[10.5,6.4,22.2],color:'#b8e6ff',scale:.58,spotPos:[12.6,9.5,22.4],targetPos:[8.0,2.2,23.2],spotScale:.64,angle:.50},
        mytime:{pos:[-9.5,4.6,6.6],color:'#ffd6a4',scale:.88,spotPos:[-6.2,7.8,9.0],targetPos:[-9.8,1.6,6.8],spotScale:.94,angle:.48},
        news:{pos:[21.5,5.8,11.5],color:'#d4f4ff',scale:.88,spotPos:[18.8,8.6,12.2],targetPos:[21.5,1.6,9.5],spotScale:.88,angle:.50},
        tracking:{pos:[32.5,5.8,7.6],color:'#ffe4be',scale:.88,spotPos:[29.6,8.6,12.2],targetPos:[32.5,1.5,9.5],spotScale:.88,angle:.50},
        paper:{pos:[21.5,5.8,22.5],color:'#e0efff',scale:.88,spotPos:[18.8,8.6,27.0],targetPos:[21.5,1.5,24.5],spotScale:.86,angle:.50},
        ledger:{pos:[32.5,5.8,22.5],color:'#ffedc6',scale:.88,spotPos:[29.8,8.6,27.0],targetPos:[32.5,1.5,24.5],spotScale:.90,angle:.50},
        photo:{pos:[-35.5,5.4,10.2],color:'#fff1d8',scale:.92,spotPos:[-35.5,4.72,11.8],targetPos:[-35.5,1.3,9.5],spotScale:.60,angle:.68},
        essay:{pos:[-22.5,5.6,7.8],color:'#e2dcff',scale:.86,spotPos:[-19.8,8.6,12.0],targetPos:[-22.5,1.4,9.5],spotScale:.90,angle:.52},
        homepage:{pos:[-29,6.6,22.0],color:'#d8e8ff',scale:.66,spotPos:[-25.4,8.8,27.4],targetPos:[-29.0,1.7,24.5],spotScale:.60,angle:.52},
        lobby:{pos:[0,6.5,7.5],color:'#ffe8c8',scale:.86,spotPos:[4.5,12.5,4.0],targetPos:[0,1.4,9.5],spotScale:.90,angle:.58}
    }
    function updateFocusLight(dt:number){
        const hallLights=scene.userData?.hallLights
        const light=hallLights?.focusLight
        const spot=hallLights?.heroSpot
        const spotTarget=hallLights?.heroSpotTarget
        if(!light||hallLights?.managedByRenderer)return
        if(baseFocusIntensity===null){
            const raw=typeof light.userData?.baseIntensity==='number'?light.userData.baseIntensity:light.intensity
            baseFocusIntensity=raw>0?raw:1
        }
        if(spot && baseSpotIntensity===null){
            baseSpotIntensity=spot.intensity>0?spot.intensity:62
        }
        const zone=mode==='inspect'&&target?target.id:mode==='start'?'freedom':(locationId||'lobby')
        const preset=focusPresets[zone]
        let scale=.88, spotScale=.96, angle=.50
        if(preset){
            focusPosTarget.set(preset.pos[0],preset.pos[1],preset.pos[2])
            focusColorTarget.set(preset.color)
            scale=preset.scale
            spotPosTarget.set(preset.spotPos[0],preset.spotPos[1],preset.spotPos[2])
            spotAimTarget.set(preset.targetPos[0],preset.targetPos[1],preset.targetPos[2])
            spotScale=preset.spotScale
            angle=preset.angle
        }else if(zone in stations){
            const s=stations[zone]
            focusPosTarget.set(s.x,4.8,s.z+1.4)
            focusColorTarget.set('#ffebd0')
            const room=byId[zone]
            if(room?.accent)focusColorTarget.lerp(focusAccentScratch.set(room.accent),.18)
            spotPosTarget.set(s.x+3.2,8.4,s.z+2.8)
            spotAimTarget.set(s.x,1.5,s.z)
        }else{
            focusPosTarget.set(0,6.5,7.5)
            focusColorTarget.set('#ffe8c8')
            spotPosTarget.set(4.5,12.5,4.0)
            spotAimTarget.set(0,1.4,9.5)
        }
        const goalIntensity=baseFocusIntensity*scale
        const goalSpot=spot?(baseSpotIntensity!*spotScale):0
        if(snapFocus||reduced||dt<=0){
            snapFocus=false
            light.position.copy(focusPosTarget)
            light.color.copy(focusColorTarget)
            light.intensity=goalIntensity
            if(spot&&spotTarget){
                spot.position.copy(spotPosTarget)
                spotTarget.position.copy(spotAimTarget)
                spot.color.copy(focusColorTarget)
                spot.intensity=goalSpot
                spot.angle=angle
                lastSpotBakedPos.copy(spot.position)
                lastSpotBakedAim.copy(spotTarget.position)
                hallLights.needSpotShadow?.()
            }
            return
        }
        const k=1-Math.exp(-3.6*dt)
        light.position.lerp(focusPosTarget,k)
        light.color.lerp(focusColorTarget,k)
        light.intensity+=(goalIntensity-light.intensity)*k
        if(spot&&spotTarget){
            spot.position.lerp(spotPosTarget,k)
            spotTarget.position.lerp(spotAimTarget,k)
            spot.color.lerp(focusColorTarget,k)
            spot.intensity+=(goalSpot-spot.intensity)*k
            spot.angle+=(angle-spot.angle)*k
            spotDirtyTime+=dt
            const moved=spot.position.distanceTo(lastSpotBakedPos)>.22||spotTarget.position.distanceTo(lastSpotBakedAim)>.22
            if(moved && spotDirtyTime>=.14){
                spotDirtyTime=0
                lastSpotBakedPos.copy(spot.position)
                lastSpotBakedAim.copy(spotTarget.position)
                hallLights.needSpotShadow?.()
            }
        }
    }
    input('fps').onchange=()=>{
        el('rate').hidden=!input('fps').checked
        sampleTime=sampleCount=0
    }
    function frame(t:number){
        rafId=0
        if(world.dataset.mode==='error'||contextLost)return
        const elapsed=(t-last)*.001
        last=t
        if(mainLoading&&bootPercent<88){
            setBoot(bootPercent+Math.min(.08,Math.max(0,elapsed))*18)
        }
        if(menu.open||document.hidden||album.open||photos.preview){
            if(menu.open&&view.invalidated&&!album.open&&!photos.preview&&!document.hidden){
                placeCamera(0,t*.001)
                view.render(0,false)
            }
            rafId=requestAnimationFrame(frame)
            return
        }
        const dt=clamp(elapsed,0,.095)
        placeCamera(dt,t*.001)
        if(mode==='walk'&&t-lastHud>60){
            updateHUD()
            lastHud=t
        }
        if(mode==='inspect'&&!changing&&target.id==='mytime'){
            const label=collection.label(target)
            if(action.textContent!==label)action.textContent=label
        }
        const opening=mode==='start'
        const inSealedPhoto=kit.updateVisibility?kit.updateVisibility(camera,opening):false
        view.setSkyVisible?.(!inSealedPhoto)
        guide.arrows.visible=mode==='walk'&&!photos.active&&!elevator.moving&&!world.classList.contains('clean')
        collection.tick(dt,camera,opening)
        env.tick(t*.001,dt,opening,camera)
        updateFocusLight(dt)
        if(fpsInput.checked&&elapsed>0&&elapsed<.5) {
            sampleTime+=elapsed;sampleCount++
            if(sampleTime>=1) {
                rateEl.textContent=Math.round(sampleCount/sampleTime)+' FPS · '+canvas.width+' × '+canvas.height
                sampleTime=sampleCount=0
            }
        }
        const mirrorAnimated=collection.hasActiveMirrorAnim?collection.hasActiveMirrorAnim():false
        view.render(elapsed,!opening&&!collection.pending.size&&elapsed<.4,mirrorAnimated)
        photos.expose()
        if(!drawn && collection.loaded.has('freedom')) {
            drawn=true
            enter.disabled=false
            enter.querySelector('span')!.textContent='开始游览'
            setBoot(100,'展馆已就绪',{done:true,failed:false})
            resolveFirstPaint()
        }
        rafId=requestAnimationFrame(frame)
    }
    onContextRestored=()=>{
        inputControl.clear()
        view.quality(quality.value)
        view.needShadow()
        last=performance.now()
        if(!rafId)rafId=requestAnimationFrame(frame)
        notify('图形设备已恢复')
    }
    window.addEventListener('pagehide',event=>{
        if(rafId){cancelAnimationFrame(rafId);rafId=0}
        clearTimeout(notice)
        album.pause()
        setHover(false)
        if(event.persisted){
            inputControl.clear();inputControl.unlock()
        }else{
            onContextRestored=null
            inputControl.dispose()
            sound.dispose()
            photos.dispose()
            env.dispose()
            archMats.dispose()
            pageAbort.abort()
        }
    },pageSig)
    window.addEventListener('pageshow',event=>{
        if(!event.persisted||contextLost||world.dataset.mode==='error')return
        last=performance.now()
        if(!rafId)rafId=requestAnimationFrame(frame)
    },pageSig)
    if(Object.hasOwn(destinations,initial)){
        jump(initial)
        lastGuide=performance.now()
        window.addEventListener('pointerdown',sound.enable,{once:true,signal:pageAbort.signal})
        window.addEventListener('keydown',sound.enable,{once:true,signal:pageAbort.signal})
    }
    function waitFrames(frames:number,minMs:number,signal:AbortSignal){
        return new Promise<void>(resolve=>{
            if(signal.aborted){resolve();return}
            let left=frames,timerDone=false,rafDone=false,tid=0,rid=0
            const finish=()=>{
                if(signal.aborted||(timerDone&&rafDone)){
                    clearTimeout(tid);cancelAnimationFrame(rid)
                    signal.removeEventListener('abort',finish)
                    resolve()
                }
            }
            signal.addEventListener('abort',finish,{once:true})
            tid=window.setTimeout(()=>{timerDone=true;finish()},minMs)
            const step=()=>{
                if(signal.aborted){finish();return}
                if(--left<=0){rafDone=true;finish()}
                else rid=requestAnimationFrame(step)
            }
            rid=requestAnimationFrame(step)
        })
    }
    let resolveFirstPaint=()=>{};
    const firstPaintDone=new Promise<void>(resolve=>{resolveFirstPaint=resolve})
    let loopStarted=false
    const ensureLoopStarted=()=>{
        if(loopStarted||pageAbort.signal.aborted)return
        loopStarted=true
        last=performance.now()
        rafId=requestAnimationFrame(frame)
    }

    // Start loading freedom.glb BEFORE firing Frame 1 so cached/fast visits mount Freedom in Frame 1
    // (zero wasted empty-hall render and zero double 4096x4096 sun shadow bake!).
    setBoot(56,'正在载入主展品 · 自由高达…',{done:false,failed:false})
    let earlyUnlockTimer=0
    let previewTimer=window.setTimeout(ensureLoopStarted,220)
    let shadowFallbackTimer=window.setTimeout(()=>view.armShadows?.(),1500)
    async function loadMain(){
        if(mainLoading)return
        mainLoading=true
        if(bootRetry)bootRetry.disabled=true
        setBoot(Math.max(56,bootPercent),'正在载入主展品 · 自由高达…',{done:false,failed:false})
        // Never trap visitors on slow networks: allow entering the hall early after 2.4s while Freedom finishes streaming.
        clearTimeout(earlyUnlockTimer)
        earlyUnlockTimer=window.setTimeout(()=>{
            if(!drawn && enter.disabled && !pageAbort.signal.aborted){
                enter.disabled=false
                enter.querySelector('span')!.textContent='先行入馆'
            }
        },2400)
        const root=await collection.ensure('freedom',{
            priority:'high',
            expectedBytes:modelBytes.freedom,
            onProgress(loaded,total){
                if(!mainLoading)return
                if(total>0){
                    const ratio=clamp(loaded/total,0,1)
                    const pct=56+ratio*38
                    setBoot(pct,`正在载入主展品 · 自由高达 ${Math.round(ratio*100)}%`)
                }
            }
        })
        clearTimeout(earlyUnlockTimer)
        clearTimeout(previewTimer)
        clearTimeout(shadowFallbackTimer)
        mainLoading=false
        if(bootRetry)bootRetry.disabled=false
        view.armShadows?.()
        ensureLoopStarted()
        if(root&&collection.loaded.has('freedom')){
            setBoot(96,'正在渲染首帧…',{failed:false})
            if(mode!=='start'){
                drawn=true
                enter.disabled=false
                enter.querySelector('span')!.textContent='开始游览'
                setBoot(100,'展馆已就绪',{done:true,failed:false})
                resolveFirstPaint()
            }
        }else{
            setBoot(58,'主展品载入失败，可重试或直接入馆',{done:false,failed:true})
            enter.disabled=false
            enter.querySelector('span')!.textContent='进入展馆'
            resolveFirstPaint()
        }
    }
    if(bootRetry)bootRetry.onclick=()=>{void loadMain()}
    // Prioritize the deep-linked exhibit if any, otherwise load freedom.glb alone first.
    if(initialModel&&initialModel!=='freedom'){
        ensureLoopStarted()
        view.armShadows?.()
        await trackHighPriority(collection.ensure(initialModel,{priority:'high',expectedBytes:modelBytes[initialModel]}))
        await waitFrames(3,120,pageAbort.signal)
    }
    await loadMain()
    // Strictly wait until Frame 1 with Freedom Gundam has actually painted and unlocked #enter
    // before requesting off-screen PBR textures (concrete/walnut/ship-blueprint) or background exhibits!
    await firstPaintDone
    await waitFrames(3,140,pageAbort.signal)
    if(pageAbort.signal.aborted)return
    kit.warmupZone?.('freedom')
    archMats.loadDeferredTextures?.()
    if(!isConstrainedNetwork()){
        // Idle background preloader: yields immediately whenever the visitor jumps to or loads any exhibit.
        // Prioritize adjacent high-traffic exhibits (Apollo IE + Hall 12 prop) ahead of far corner wings.
        await waitPreloadIdle(pageAbort.signal)
        await waitFrames(5,320,pageAbort.signal)
        if(!pageAbort.signal.aborted && !collection.loaded.has('apollo') && !collection.failed.has('apollo')){
            await waitPreloadIdle(pageAbort.signal)
            await collection.ensure('apollo',{priority:'low',expectedBytes:modelBytes.apollo})
            await waitFrames(4,200,pageAbort.signal)
        }
        if(!pageAbort.signal.aborted){
            await waitPreloadIdle(pageAbort.signal)
            await collection.ensureProp?.('photo','low')
            await waitFrames(4,160,pageAbort.signal)
        }
        for(const key of ['ship','whale']){
            if(pageAbort.signal.aborted)break
            if(collection.loaded.has(key)||collection.failed.has(key))continue
            await waitPreloadIdle(pageAbort.signal)
            await collection.ensure(key,{priority:'low',expectedBytes:modelBytes[key]})
            await waitFrames(4,200,pageAbort.signal)
        }
        if(!pageAbort.signal.aborted){
            await waitPreloadIdle(pageAbort.signal)
            collection.ensureProcedural?.('arms')
            await waitFrames(3,120,pageAbort.signal)
        }
        if(!pageAbort.signal.aborted){
            await waitPreloadIdle(pageAbort.signal)
            collection.ensureProcedural?.('mimir')
            await waitFrames(3,120,pageAbort.signal)
        }
        for(const z of ['mytime','arms','mimir']){
            if(pageAbort.signal.aborted)break
            await waitPreloadIdle(pageAbort.signal)
            kit.warmupZone?.(z)
            await waitFrames(4,160,pageAbort.signal)
        }
        while(!pageAbort.signal.aborted){
            await waitPreloadIdle(pageAbort.signal)
            const more=await collection.preloadNextProp?.()
            if(!more)break
            await waitFrames(5,200,pageAbort.signal)
        }
        if(!pageAbort.signal.aborted){
            await waitPreloadIdle(pageAbort.signal)
            archMats.initGalleryTextures?.()
            kit.warmupZone?.('photo')
        }
    }
}

void start().catch(error=>{
    console.error('轨道展馆启动失败',error)
    fatal(error instanceof TypeError&&/fetch|import|network/i.test(error.message)
        ?'没有下载完整的展馆资源。请检查网络后重新载入。'
        :'场景初始化失败，请重新载入或从文章归档浏览作品。')
})
