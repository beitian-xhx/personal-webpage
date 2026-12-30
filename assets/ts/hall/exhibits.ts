import { projectWing } from './projects'
import { studioCar, prefetchApolloArrival } from './apollo'
import { file } from './resources'
import { fetchCachedBuffer } from './cache'
import { canvasMap } from './render'
import { stations } from './plan'
import { robotics, knowledge } from './lab'
import type { Room } from './architecture'

export function createExhibits(T:any, scene:any, kit:any, loader:any, rooms:Room[],
                               base:URL, needShadow:()=>void, notify:(s:string)=>void,
                               needSpotShadow?:()=>void) {
    // Defer off-screen wing procedural builds (ARMS robot arm & Mimir knowledge graph) until after first paint
    // or when the visitor approaches/enters those wings, eliminating startup geometry + shader compilation spikes.
    let arm:ReturnType<typeof robotics>|null=null
    let armRoot:any=null
    let armNeedsShadow=false
    let graph:ReturnType<typeof knowledge>|null=null
    let graphRoot:any=null
    let graphNeedsShadow=false
    let armVisible=false
    let graphVisible=false
    let whaleVisible=false
    let starshipVisible=false
    const ensureArm=()=>{
        if(!arm){
            const prevLen=scene.children.length
            arm=robotics(T,scene,kit)
            armRoot=(arm as any)?.root
                ?? scene.children.slice(prevLen).find((c:any)=>c?.userData?.exhibitId==='arms')
                ?? scene.children.find((c:any)=>c?.userData?.exhibitId==='arms')
                ?? null
            if(armVisible){
                needShadow()
            }else{
                if(armRoot)armRoot.visible=false
                armNeedsShadow=true
            }
        }
        return arm
    }
    const ensureGraph=()=>{
        if(!graph){
            const prevLen=scene.children.length
            graph=knowledge(T,scene,kit)
            graphRoot=(graph as any)?.root
                ?? scene.children.slice(prevLen).find((c:any)=>c?.userData?.exhibitId==='mimir')
                ?? scene.children.find((c:any)=>c?.userData?.exhibitId==='mimir')
                ?? null
            if(graphVisible){
                needShadow()
            }else{
                if(graphRoot)graphRoot.visible=false
                graphNeedsShadow=true
            }
        }
        return graph
    }
    const wing=projectWing(T,scene,kit,rooms,loader,base,needShadow,needSpotShadow)
    const loaded=new Map<string,any>()
    const pending=new Map<string,Promise<any>>()
    const highPriorityNames=new Set<string>()
    const failed=new Set<string>()
    const controls: Record<string,boolean>={}
    let studio:ReturnType<typeof studioCar>|undefined, flame:any, time=0
    const driveMats:any[]=[], auxDriveMats:any[]=[]
    let drivePower=0, dockSternWash:any=null
    let driveIdlePos:any=null, driveBurnPos:any=null
    const getDriveLight=()=>scene.userData?.hallLights?.driveLight

    type NozzleSpec={x:number;coreX:number;y:number;z:number;radius:number}
    // Calibrated in ship.glb v3 Y-up local coordinates (exact 5-nozzle minimalist concentric ring array).
    const STARSHIP_NOZZLES:NozzleSpec[]=[
        {x:-836.0,coreX:-814.5,y:4.0, z:-116.0,radius:15.5},
        {x:-844.0,coreX:-822.5,y:8.5, z:-59.0, radius:17.8},
        {x:-852.0,coreX:-830.5,y:11.5,z:0.0,   radius:20.5},
        {x:-844.0,coreX:-822.5,y:8.5, z:59.0,  radius:17.8},
        {x:-836.0,coreX:-814.5,y:4.0, z:116.0, radius:15.5}
    ]

    function install(key:string, model:any) {
        model.updateMatrixWorld(true)
        const bounds = new T.Box3().setFromObject(model,true)
        const size=bounds.getSize(new T.Vector3())
        if(bounds.isEmpty() || !Number.isFinite(size.length()))throw Error('模型为空')
        const center=bounds.getCenter(new T.Vector3())
        const root=new T.Group()
        const room=rooms.find(r=>r.model===key||r.variant===key)
        if(!room)throw Error('未知展品: '+key)
        const id=room.id
        root.userData.exhibitId=id
        model.userData.exhibitId=id
        const p=stations[id]
        root.position.set(p.x,0,p.z)
        root.add(model)
        model.position.sub(center)
        // Keep the penumbra in the original mesh coordinates as poses and turntables change.
        function shadow(x:number,z:number,width:number,depth:number,offset=.006,alpha=.91) {
            const m=kit.pool(x-center.x,bounds.min.y-center.y+offset,z-center.z,width,depth,'#000000',alpha)
            m.renderOrder=2
            m.raycast=()=>{}
            root.add(m)
        }
        // Preserve all transforms inside the asset, including meshopt's quantization scale.
        let scale=1, baseY=0
        if(id==='freedom'){
            scale=18/11.795
            baseY=.29
            root.rotation.y=-.055
            if(key==='freedom')for(const sign of [-1,1]){
                shadow(sign*.99,.38,1.52,3.03)
                shadow(sign*1.02,.76,1.28,1.88,.008,.77)
            }else {
                baseY+=.64
                shadow(-3.01,-.91,1.94,2.3,.005-.64/scale,.53)
            }
        }else if(id==='models'){
            root.rotation.y=.41
            baseY=.086
        }else if(id==='whale'){
            root.rotation.y=Math.PI; scale=4.3/size.y; baseY=.26
            for(const k of [-1,1])shadow(k*1.05,.25,1.38,1.62,.014)
        }else if(id==='starship'){
            // v3 sleek 9.74:1 blended-wing-body has ~1.46m natural clearance above cradles at golden hover height y = 4.4m.
            root.rotation.y=Math.PI/2; scale=18.4/size.x; baseY=p.y-size.y*scale/2
            const nozzles=new T.Group()
            const plume=canvasMap(T,64,256,c=>{
                const g=c.createLinearGradient(0,0,0,256)
                g.addColorStop(0,'rgba(18,86,255,0)')
                g.addColorStop(.28,'rgba(28,132,255,.26)')
                g.addColorStop(.60,'rgba(62,194,255,.66)')
                g.addColorStop(.88,'rgba(142,232,255,.86)')
                g.addColorStop(1,'rgba(216,248,255,.94)')
                c.fillStyle=g;c.fillRect(0,0,64,256)
                // Crisp Mach shock-diamond bands along the magnetic-confinement fusion jet.
                for(const y of [106,154,198,230]){
                    const d=c.createRadialGradient(32,y,2,32,y,22)
                    d.addColorStop(0,'rgba(210,250,255,.62)')
                    d.addColorStop(.52,'rgba(92,210,255,.22)')
                    d.addColorStop(1,'rgba(56,170,255,0)')
                    c.fillStyle=d;c.fillRect(0,y-24,64,48)
                }
            })
            const corePlume=canvasMap(T,32,128,c=>{
                const g=c.createLinearGradient(0,0,0,128)
                g.addColorStop(0,'rgba(86,204,255,0)')
                g.addColorStop(.48,'rgba(164,238,255,.68)')
                g.addColorStop(.86,'rgba(232,252,255,.94)')
                g.addColorStop(1,'#ffffff')
                c.fillStyle=g;c.fillRect(0,0,32,128)
            })
            const shockRingTex=canvasMap(T,128,128,c=>{
                const g=c.createRadialGradient(64,64,18,64,64,62)
                g.addColorStop(0,'rgba(180,246,255,.08)')
                g.addColorStop(.48,'rgba(128,232,255,.78)')
                g.addColorStop(.68,'rgba(54,174,255,.32)')
                g.addColorStop(1,'rgba(28,120,255,0)')
                c.fillStyle=g;c.fillRect(0,0,128,128)
            })
            let sumX=0, sumY=0, sumZ=0, minZ=Infinity, maxZ=-Infinity, avgR=0
            STARSHIP_NOZZLES.forEach((n,idx)=>{
                const nx=n.x-center.x, coreNx=n.coreX-center.x, ny=n.y-center.y, nz=n.z-center.z
                const r=n.radius
                sumX+=nx; sumY+=ny; sumZ+=nz; avgR+=r
                if(nz<minZ)minZ=nz
                if(nz>maxZ)maxZ=nz
                // Keep aft plumes crisp and tapered well clear of the south drydock blueprint wall (Z = +1.44m).
                const outerLen=r*13.0
                const coreLen=r*8.6
                const phase=(idx-2)*.95
                // Tightened outer ionized fusion sheath (toneMapped:true keeps 5 individual plumes crisp & unclipped).
                const outerGeo=new T.CylinderGeometry(r*.14,r*.78,outerLen,20,1,true)
                outerGeo.translate(0,outerLen*.5,0)
                const outer=new T.Mesh(outerGeo,
                    new T.MeshBasicMaterial({map:plume,transparent:true,opacity:.68,blending:T.AdditiveBlending,
                        side:T.DoubleSide,depthWrite:false,toneMapped:true}))
                outer.rotation.z=Math.PI/2
                outer.position.set(nx+r*.12,ny,nz)
                outer.userData.baseOpacity=.68
                outer.userData.phase=phase
                outer.userData.plumePart='jet'
                // Slender incandescent fusion core jet emerging smoothly from the magnetic chamber coreX.
                const coreGeo=new T.CylinderGeometry(r*.05,r*.38,coreLen,16,1,true)
                coreGeo.translate(0,coreLen*.5,0)
                const core=new T.Mesh(coreGeo,
                    new T.MeshBasicMaterial({map:corePlume,transparent:true,opacity:.76,blending:T.AdditiveBlending,
                        side:T.DoubleSide,depthWrite:false,toneMapped:true}))
                core.rotation.z=Math.PI/2
                core.position.set((nx+coreNx)*.5,ny,nz)
                core.userData.baseOpacity=.76
                core.userData.phase=phase*1.35+.5
                core.userData.plumePart='jet'
                // Distinct per-nozzle Mach shock-diamond halo rings along each exhaust axis.
                for(const [k,distFrac,ringScale] of [[0,.28,1.15],[1,.56,.88]] as const){
                    const ring=new T.Mesh(new T.PlaneGeometry(r*1.58*ringScale,r*1.58*ringScale),
                        new T.MeshBasicMaterial({map:shockRingTex,transparent:true,opacity:.42,blending:T.AdditiveBlending,
                            side:T.DoubleSide,depthWrite:false,toneMapped:true}))
                    ring.rotation.y=Math.PI/2
                    ring.position.set(nx-outerLen*distFrac,ny,nz)
                    ring.userData.baseOpacity=k===0?.44:.28
                    ring.userData.phase=phase+k*1.7
                    ring.userData.baseX=nx-outerLen*distFrac
                    ring.userData.driftAmp=r*.38
                    ring.userData.plumePart='shock'
                    nozzles.add(ring)
                }
                const flare=kit.halo(nx-r*.18,ny,nz,r*2.95,r*2.95,'#56dcff')
                flare.material.toneMapped=true
                flare.userData.baseOpacity=.36
                flare.userData.phase=phase*1.1
                nozzles.add(outer,core,flare)
            })
            const count=STARSHIP_NOZZLES.length||1
            const cx=sumX/count, cy=sumY/count, cz=sumZ/count, meanR=avgR/count
            const spanZ=Math.max(meanR*5.5,(maxZ-minZ)+meanR*6.8)
            const wash=kit.halo(cx-meanR*.95,cy,cz,spanZ,meanR*6.2,'#22a6ff')
            wash.material.toneMapped=true
            wash.userData.baseOpacity=.21
            wash.userData.phase=0
            nozzles.add(wash)
            nozzles.traverse((o:any)=>{o.raycast=()=>{}})
            root.add(nozzles);flame=nozzles;flame.visible=false
            // Place pooled drive light: gentle drydock flank bounce when idle, surging to blazing stern bloom on ignition!
            const worldSternZ=p.z-cx*scale+1.5
            const worldSternY=baseY+size.y*scale*.5+cy*scale
            driveIdlePos=new T.Vector3(p.x+4.2,3.7,p.z+1.2)
            driveBurnPos=new T.Vector3(p.x+cz*scale,worldSternY,worldSternZ)
            const pooledDrive=getDriveLight()
            if(pooledDrive){
                pooledDrive.position.copy(driveIdlePos)
                pooledDrive.color.set('#8fd4ff')
                pooledDrive.intensity=9.5
            }
            // Dynamic drydock stern deck glow wash synchronized with drivePower (Layer 1).
            dockSternWash=kit.pool(p.x,.018,p.z+10.2,9.5,8.2,'#34c4ff',.08)
        }
        root.scale.setScalar(scale)
        root.position.y=baseY+size.y*scale*.5
        const PhysMat=T.MeshPhysicalMaterial||T.MeshStandardMaterial
        const upgradeLiquidTitanium=(src:any)=>{
            if(!src||src.isMeshPhysicalMaterial||!src.isMeshStandardMaterial)return src
            const next=new PhysMat({
                name:src.name,
                color:src.color?src.color.clone():new T.Color('#aeb8c6'),
                map:src.map||null,
                normalMap:src.normalMap||null,
                normalScale:src.normalScale?src.normalScale.clone():new T.Vector2(1,1),
                roughnessMap:src.roughnessMap||null,
                metalnessMap:src.metalnessMap||null,
                emissive:src.emissive?src.emissive.clone():new T.Color(0x000000),
                emissiveMap:src.emissiveMap||null,
                emissiveIntensity:src.emissiveIntensity??1,
                transparent:src.transparent,opacity:src.opacity,
                side:src.side,flatShading:src.flatShading,
                metalness:Math.max(.78,src.metalness??.5),
                roughness:Math.min(.22,Math.max(.14,src.roughness??.24)),
                clearcoat:.66,clearcoatRoughness:.11,reflectivity:.96,envMapIntensity:1.68
            })
            return next
        }
        model.traverse((m:any)=>{
            if(!m.isMesh)return
            m.userData.exhibitId=id
            const isArray=Array.isArray(m.material)
            const mats=isArray?m.material:[m.material]
            const isTranslucent=mats.length>0 && mats.every((mat:any)=>mat && mat.transparent && mat.opacity<.5)
            m.castShadow=!isTranslucent;m.receiveShadow=true
            const updated=mats.map((mat:any)=>{
                if(!mat)return mat
                const name=mat.name||''
                if(name==='driveGlow'||name.startsWith('driveGlow.')){
                    if(!driveMats.includes(mat))driveMats.push(mat)
                    mat.emissiveIntensity=.85
                    return mat
                }
                if(name==='auxDriveGlow'||name.startsWith('auxDriveGlow.')){
                    if(!auxDriveMats.includes(mat))auxDriveMats.push(mat)
                    mat.emissiveIntensity=.65
                    return mat
                }
                if(id==='starship' && !mat.transparent){
                    const hasGlow=mat.emissiveIntensity>.5 && (mat.emissive?.r+mat.emissive?.g+mat.emissive?.b)>.2
                    if(!hasGlow){
                        const upgraded=upgradeLiquidTitanium(mat)
                        if(upgraded.color && upgraded.color.getHSL){
                            const hsl={h:0,s:0,l:0}; upgraded.color.getHSL(hsl)
                            if(hsl.l>.40 && hsl.s<.22){
                                // Rich deep liquid-titanium steel hull (prevents chalky/blown-out white highlight wash).
                                upgraded.color.multiplyScalar(.66)
                            }
                        }
                        if('clearcoat' in upgraded){
                            upgraded.clearcoat=.46
                            upgraded.clearcoatRoughness=.17
                            upgraded.metalness=Math.max(upgraded.metalness??.5,.82)
                            upgraded.roughness=.27
                        }
                        upgraded.envMapIntensity=1.18
                        return upgraded
                    }
                }
                if(id==='freedom'){
                    if('clearcoat' in mat){
                        mat.clearcoat=Math.max(mat.clearcoat||0,.48)
                        mat.clearcoatRoughness=Math.min(mat.clearcoatRoughness??.2,.14)
                    }
                    const isMetal=/gold|chrome|steel|frame|metal|gun|blade|rail|barrel|vent/i.test(name) || (mat.metalness||0)>.55
                    mat.envMapIntensity=Math.max(mat.envMapIntensity||1,isMetal?1.52:1.22)
                }else if(id==='whale'){
                    if('clearcoat' in mat){
                        mat.clearcoat=.62
                        mat.clearcoatRoughness=.12
                    }
                    mat.envMapIntensity=1.18
                }else if(id==='models'){
                    mat.envMapIntensity=Math.max(mat.envMapIntensity||1,1.42)
                }else if(typeof mat.envMapIntensity==='number'){
                    mat.envMapIntensity=Math.max(mat.envMapIntensity,1.28)
                }
                return mat
            })
            m.material=isArray?updated:updated[0]
        })
        if(id==='models')studio=studioCar(T,root,center,base)
        if(key==='burst')root.visible=false
        return root
    }
    function ensure(name:string, opts?:{priority?:'high'|'low'; expectedBytes?:number; onProgress?:(loaded:number,total:number)=>void}) {
        if(opts?.priority!=='low')highPriorityNames.add(name)
        if(loaded.has(name))return Promise.resolve(loaded.get(name))
        if(pending.has(name))return pending.get(name)!
        failed.delete(name)
        if(name==='apollo')prefetchApolloArrival(base)
        const url=file(base,'models/hall/'+name+'.glb'+(name==='apollo'?'?v=golden-dragon-2':''))
        const job=fetchCachedBuffer(url, opts)
            .then(buf=>loader.parseAsync(buf,''))
            .then(async ({scene:model}:any)=>{
                const root=install(name,model)
                // Precompile off-screen low-priority background models so walking never hitches;
                // high-priority boot/jump models (including upgraded in-flight loads) mount immediately!
                const precompile=scene.userData?.precompile
                if(!highPriorityNames.has(name) && typeof precompile==='function') await precompile(root)
                scene.add(root)
                if(name==='freedom')(needShadow as any)(true)
                else {
                    needSpotShadow?.()
                    needShadow()
                }
                loaded.set(name,root)
                return root
            }).catch((error:unknown)=>{
                console.error('无法加载展品',name,error)
                failed.add(name)
                return null
            }).finally(()=>pending.delete(name))
        pending.set(name,job)
        return job
    }
    const label=(room:Room)=>{
        if(wing.activities[room.id])return wing.activities[room.id].label()
        if(!controls[room.id])return room.action
        return ({ freedom:'恢复站姿',starship:'关闭推进阵',whale:'停止转台',arms:'重置工位',mimir:'收拢知识图谱' } as Record<string,string>)[room.id] || room.action
    }
    async function activate(room:Room) {
        const id=room.id
        if(room.model && !loaded.has(room.model))return
        if(wing.activities[id]){wing.activities[id].toggle();return}
        let on=!controls[id]
        if(id==='freedom') {
            const next=await ensure(room.variant!)
            if(!next) {notify('展开姿态载入失败，点击可重试');return}
            const baseModel=loaded.get(room.model!)
            if(baseModel)baseModel.visible=!on
            next.visible=on
            needShadow()
        }else if(id==='starship'){
            if(flame)flame.visible=on
            if(disabled){
                drivePower=on?1:0
                for(const m of driveMats)m.emissiveIntensity=on?6.2:.85
                for(const m of auxDriveMats)m.emissiveIntensity=on?3.2:.65
                const pooledDrive=getDriveLight()
                if(pooledDrive){
                    if(driveIdlePos&&driveBurnPos)pooledDrive.position.lerpVectors(driveIdlePos,driveBurnPos,drivePower)
                    pooledDrive.color.set(on?'#42d6ff':'#8fd4ff')
                    pooledDrive.intensity=on?42:9.5
                }
                if(dockSternWash?.material)dockSternWash.material.opacity=on?.48:.08
            }
        }else if(id==='models'){
            if(studio)notify(studio.change())
            on=false
        }else if(id==='arms')on=ensureArm().toggle()
        else if(id==='mimir')on=ensureGraph().toggle()
        controls[id]=on
    }
    const disabled=matchMedia('(prefers-reduced-motion: reduce)').matches
    function tick(dt:number,camera:any,opening:boolean) {
        const cx=camera.position.x, cz=camera.position.z, cy=camera.position.y
        const inSealedPhoto=!opening && cx<-29.4 && cx>-41.8 && cz>2.4 && cz<16.6 && cy<4.95
        const inSEDeep=!opening && cx>16.4 && cz>16.5
        const inSWDeep=!opening && cx<-16.4 && cz>2.5

        armVisible=!opening && !inSealedPhoto && !inSWDeep && (cx>4 && cz<18)
        graphVisible=!opening && !inSealedPhoto && !(cx>16.4 && cz>16.5) && (cz>2)

        if(!opening){
            if(!arm && cx>8 && cz<6)ensureArm()
            if(!graph && cx<6 && cz>8)ensureGraph()
        }

        // Conservative wall-occlusion culling for heavy hero GLBs (zero visual pop, big GPU/mirror savings!).
        const freedomRoot=loaded.get('freedom')
        const burstRoot=loaded.get('burst')
        const freedomVisible=!inSealedPhoto && !inSEDeep
        if(freedomRoot)freedomRoot.visible=freedomVisible && !controls.freedom
        if(burstRoot)burstRoot.visible=freedomVisible && !!controls.freedom

        const shipRoot=loaded.get('ship')
        starshipVisible=!opening && !inSealedPhoto && !inSEDeep && (cx<16.2 && cz<16.5)
        if(shipRoot)shipRoot.visible=starshipVisible

        const apolloRoot=loaded.get('apollo')
        if(apolloRoot)apolloRoot.visible=!inSealedPhoto && !inSWDeep && !(cx>27.2 && cz>17.2)

        const whaleRoot=loaded.get('whale')
        whaleVisible=!opening && !inSealedPhoto && !inSWDeep && !(cx>16.4 && cz<1.5)
        if(whaleRoot)whaleRoot.visible=whaleVisible

        if(armRoot){
            armRoot.visible=armVisible
            if(armVisible && armNeedsShadow){
                armNeedsShadow=false
                needShadow()
            }
        }
        if(graphRoot){
            graphRoot.visible=graphVisible
            if(graphVisible && graphNeedsShadow){
                graphNeedsShadow=false
                needShadow()
            }
        }

        if(apolloRoot?.visible)studio?.tick(camera,opening)
        wing.tick(dt,camera,opening)
        time+=dt
        if(controls.arms && arm && armVisible)arm.tick(dt)
        if(graph && graphVisible && (!disabled||controls.mimir))graph.tick(dt)
        if(controls.whale && whaleRoot?.visible)whaleRoot.rotation.y+=dt*.52
        const targetPower=controls.starship?1:0
        if(drivePower!==targetPower || controls.starship){
            drivePower=disabled?targetPower:T.MathUtils.damp(drivePower,targetPower,9,dt)
            if(Math.abs(drivePower-targetPower)<.002)drivePower=targetPower
            const pulse=controls.starship?Math.sin(time*11)*2.0+Math.cos(time*19)*.8:0
            for(const m of driveMats)m.emissiveIntensity=.85+drivePower*(5.35+pulse*.22)
            for(const m of auxDriveMats)m.emissiveIntensity=.65+drivePower*(2.55+pulse*.12)
            const pooledDrive=getDriveLight()
            if(pooledDrive){
                if(driveIdlePos&&driveBurnPos)pooledDrive.position.lerpVectors(driveIdlePos,driveBurnPos,drivePower)
                pooledDrive.color.set(drivePower>.2?'#42d6ff':'#8fd4ff')
                pooledDrive.intensity=9.5+drivePower*(34.5+pulse)
            }
            if(dockSternWash?.material){
                dockSternWash.material.opacity=.08+drivePower*(.42+pulse*.015)
            }
            if(flame){
                flame.visible=drivePower>.01
                const scaleLen=.55+.45*drivePower
                flame.children.forEach((part:any,i:number)=>{
                    if(!part?.material)return
                    const baseOp=part.userData.baseOpacity ?? (part.isSprite?.7:.88)
                    const phase=part.userData.phase ?? i
                    const flicker=Math.sin(time*9.5+phase)*.09+Math.cos(time*17+phase*1.7)*.04
                    part.material.opacity=Math.max(0,Math.min(1,(baseOp+flicker)*drivePower))
                    if(part.userData.plumePart==='jet'){
                        part.scale.y=scaleLen+Math.sin(time*12+phase)*.04*drivePower
                    }else if(part.userData.plumePart==='shock'){
                        const drift=Math.sin(time*10.5+phase)*part.userData.driftAmp*drivePower
                        part.position.x=part.userData.baseX+drift
                        const ringPulse=.88+.14*drivePower+Math.sin(time*14+phase)*.06*drivePower
                        part.scale.setScalar(ringPulse)
                    }
                })
            }
        }
    }
    function ensureProcedural(id:string){
        if(id==='arms')ensureArm()
        else if(id==='mimir')ensureGraph()
    }
    function hasActiveMirrorAnim():boolean{
        const starshipAnim=(!!controls.starship || drivePower>.001) && starshipVisible
        const armsAnim=!!controls.arms && armVisible
        const whaleAnim=!!controls.whale && whaleVisible
        const mimirAnim=graphVisible && !!graph && (!disabled || !!controls.mimir)
        return starshipAnim || armsAnim || whaleAnim || mimirAnim || !!wing.hasActiveAnim?.()
    }
    return {tick,activate,label,loaded,failed,ensure,pending,picture:wing.picture,ensureProp:wing.ensureProp,preloadNextProp:wing.preloadNextProp,ensureProcedural,isBurst:()=>!!controls.freedom,hasActiveMirrorAnim}
}
