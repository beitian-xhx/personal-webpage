import { projectWing } from './projects'
import { studioCar } from './apollo'
import { file } from './resources'
import { canvasMap } from './render'
import { stations } from './plan'
import { robotics, knowledge } from './lab'
import type { Room } from './architecture'

export function createExhibits(T:any, scene:any, kit:any, loader:any, rooms:Room[],
                               base:URL, needShadow:()=>void, notify:(s:string)=>void) {
    const arm=robotics(T,scene,kit)
    const graph=knowledge(T,scene,kit)
    const wing=projectWing(T,scene,kit,rooms)
    const loaded=new Map<string,any>()
    const pending=new Map<string,Promise<any>>()
    const failed=new Set<string>()
    const controls: Record<string,boolean>={}
    let studio:ReturnType<typeof studioCar>|undefined, drive:any, auxDrive:any, flame:any, time=0
    let drivePower=0
    const getDriveLight=()=>scene.userData?.hallLights?.driveLight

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
            for(const k of [-1,1])shadow(k*1.04,.18,1.44,1.76,.016)
        }else if(id==='starship'){
            root.rotation.y=Math.PI/2; scale=18.4/size.x; baseY=p.y-size.y*scale/2
            const nozzles=new T.Group()
            const plume=canvasMap(T,64,256,c=>{
                const g=c.createLinearGradient(0,0,0,256)
                g.addColorStop(0,'rgba(42,132,255,0)')
                g.addColorStop(.32,'rgba(56,162,255,.32)')
                g.addColorStop(.68,'rgba(104,220,255,.78)')
                g.addColorStop(.9,'rgba(186,248,255,.95)')
                g.addColorStop(1,'#ffffff')
                c.fillStyle=g;c.fillRect(0,0,64,256)
                // Subtle Mach shock-diamond bands along the fusion jet.
                for(const y of [120,168,210]){
                    const d=c.createRadialGradient(32,y,2,32,y,26)
                    d.addColorStop(0,'rgba(225,253,255,.55)')
                    d.addColorStop(1,'rgba(120,220,255,0)')
                    c.fillStyle=d;c.fillRect(0,y-28,64,56)
                }
            })
            const corePlume=canvasMap(T,32,128,c=>{
                const g=c.createLinearGradient(0,0,0,128)
                g.addColorStop(0,'rgba(130,228,255,0)')
                g.addColorStop(.52,'rgba(205,248,255,.72)')
                g.addColorStop(.88,'rgba(245,255,255,.98)')
                g.addColorStop(1,'#ffffff')
                c.fillStyle=g;c.fillRect(0,0,32,128)
            })
            for(let i=-2;i<=2;i++) {
                const outer=new T.Mesh(new T.CylinderGeometry(4.2,21.5,335,20,1,true),
                    new T.MeshBasicMaterial({map:plume,transparent:true,opacity:.88,blending:T.AdditiveBlending,
                        side:T.DoubleSide,depthWrite:false,toneMapped:false}))
                outer.rotation.z=Math.PI/2
                outer.position.set(-1022-center.x,30-center.y,i*34)
                outer.userData.baseOpacity=.88
                outer.userData.phase=i*.9
                const core=new T.Mesh(new T.CylinderGeometry(1.4,11.2,216,16,1,true),
                    new T.MeshBasicMaterial({map:corePlume,transparent:true,opacity:.95,blending:T.AdditiveBlending,
                        side:T.DoubleSide,depthWrite:false,toneMapped:false}))
                core.rotation.z=Math.PI/2
                core.position.set(-962-center.x,30-center.y,i*34)
                core.userData.baseOpacity=.95
                core.userData.phase=i*1.3+.5
                const flare=kit.halo(-864-center.x,30-center.y,i*34,132,132,'#6ae8ff')
                flare.userData.baseOpacity=.76
                flare.userData.phase=i*1.1
                nozzles.add(outer,core,flare)
            }
            const wash=kit.halo(-882-center.x,30-center.y,0,340,210,'#2ebcff')
            wash.userData.baseOpacity=.48
            wash.userData.phase=0
            nozzles.add(wash)
            nozzles.traverse((o:any)=>{o.raycast=()=>{}})
            root.add(nozzles);flame=nozzles;flame.visible=false
            const pooledDrive=getDriveLight()
            if(pooledDrive)pooledDrive.position.set(p.x,4.35,p.z+10.5)
        }
        root.scale.setScalar(scale)
        root.position.y=baseY+size.y*scale*.5
        model.traverse((m:any)=>{
            if(!m.isMesh)return
            m.userData.exhibitId=id
            m.castShadow=id!=='whale';m.receiveShadow=true
            const mat=m.material
            if(!mat)return
            const name=mat.name||''
            if(name==='driveGlow'){
                drive=mat
                mat.emissiveIntensity=.65
            }else if(name==='auxDriveGlow'){
                auxDrive=mat
                mat.emissiveIntensity=.65
            }else if(id==='starship'){
                if(name==='plate'||name==='plateB'||name==='plateC'||name==='deck'||name==='belly'||name==='shelf'){
                    mat.metalness=name==='plateB'?.68:name==='deck'?.58:.64
                    mat.roughness=name==='plateC'?.34:name==='belly'?.44:.38
                }else if(name==='dark'||name==='gun'){
                    mat.metalness=.76;mat.roughness=.36
                }
            }else if(id==='whale'){
                if(name==='MAT-Cobalt-Blue'){mat.color?.set('#1f46c4');mat.roughness=.35;mat.metalness=.12}
                else if(name==='MAT-Warm-Pearl'){mat.roughness=.34;mat.metalness=.08}
                else if(name==='MAT-Deep-Burgundy'){mat.roughness=.38;mat.metalness=.1}
                else if(name==='MAT-Graphite-Sole'){mat.roughness=.8;mat.metalness=.05}
            }else if(name==='MAT-white'){
                mat.color?.set('#dbe4e9')
            }
        })
        if(id==='models')studio=studioCar(T,root,center,base)
        if(key==='burst')root.visible=false
        return root
    }
    function ensure(name:string) {
        if(loaded.has(name))return Promise.resolve(loaded.get(name))
        if(pending.has(name))return pending.get(name)!
        failed.delete(name)
        const job=loader.loadAsync(file(base,'models/hall/'+name+'.glb'+(name==='apollo'?'?v=golden-dragon-1':'')))
            .then(async ({scene:model}:any)=>{
                const root=install(name,model)
                // Compile shaders asynchronously off the main thread before adding to the active scene.
                const precompile=scene.userData?.precompile
                if(typeof precompile==='function') await precompile(root)
                scene.add(root)
                needShadow()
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
            if(drive)drive.emissiveIntensity=on?10.5:.65
            if(auxDrive)auxDrive.emissiveIntensity=on?4.8:.65
            if(flame)flame.visible=on
            if(disabled){
                drivePower=on?1:0
                const pooledDrive=getDriveLight()
                if(pooledDrive)pooledDrive.intensity=on?38:0
            }
        }else if(id==='models'){
            if(studio)notify(studio.change())
            on=false
        }else if(id==='arms')on=arm.toggle()
        else if(id==='mimir')on=graph.toggle()
        controls[id]=on
    }
    const disabled=matchMedia('(prefers-reduced-motion: reduce)').matches
    function tick(dt:number,camera:any,opening:boolean) {
        studio?.tick(camera)
        wing.tick(dt,camera,opening)
        time+=dt
        if(controls.arms)arm.tick(dt)
        if(!disabled||controls.mimir)graph.tick(dt)
        const whaleRoot=loaded.get('whale')
        if(controls.whale && whaleRoot)whaleRoot.rotation.y+=dt*.52
        const targetPower=controls.starship?1:0
        if(drivePower!==targetPower || controls.starship){
            drivePower=disabled?targetPower:T.MathUtils.damp(drivePower,targetPower,9,dt)
            if(Math.abs(drivePower-targetPower)<.002)drivePower=targetPower
            const pooledDrive=getDriveLight()
            if(pooledDrive){
                const pulse=controls.starship?Math.sin(time*11)*2.2:0
                pooledDrive.intensity=drivePower*(38+pulse)
            }
            if(flame){
                flame.visible=drivePower>.01
                const scaleX=.55+.45*drivePower
                flame.children.forEach((part:any,i:number)=>{
                    if(!part?.material)return
                    const baseOp=part.userData.baseOpacity ?? (part.isSprite?.7:.88)
                    const phase=part.userData.phase ?? i
                    const flicker=Math.sin(time*9.5+phase)*.09+Math.cos(time*17+phase*1.7)*.04
                    part.material.opacity=Math.max(0,Math.min(1,(baseOp+flicker)*drivePower))
                    if(!part.isSprite)part.scale.y=scaleX+Math.sin(time*12+phase)*.035*drivePower
                })
            }
        }
    }
    return {tick,activate,label,loaded,failed,ensure,pending,picture:wing.picture}
}
