import { canvasMap } from './render'
import { file } from './resources'
import { cargo, stations, lift, library, monumentIds } from './plan'
import { animePhotoSets } from './animeSets'

export type Room = {
    id:string; title:string; number:string; name:string; accent:string; code:string
    model?:string; variant?:string; article?:string; images?:string[]; demo?:string; action:string; caption:string
}
export type Post = { id:string; title:string; summary:string; url:string; date:string }

export function stationInterior(T:any, scene:any, rooms:Room[], posts:Post[], base:URL, archMats?:any) {
    // All static panels, gantries, handrails and deck markings share instanced geometry routed by 6 spatial zones.
    const noopRaycast=()=>{}
    type SectionData={
        root:any
        batches:Map<any,any[]>
        coloredBatches:Map<any,{matrices:any[];colors:any[]}>
        ringBatches:Map<any,any[]>
        tickBatches:Map<any,any[]>
        poolAdd:{matrices:any[];colors:any[]}
        poolDark:Map<number,{opacity:number;matrices:any[]}>
    }
    const sections = new Map<string,SectionData>()
    function section(id:string) {
        if(!sections.has(id)){
            const root=new T.Group()
            root.name='arch-'+id
            sections.set(id,{
                root,
                batches:new Map(),
                coloredBatches:new Map(),
                ringBatches:new Map(),
                tickBatches:new Map(),
                poolAdd:{matrices:[],colors:[]},
                poolDark:new Map()
            })
            scene.add(root)
        }
        return sections.get(id)!
    }
    const pinnedScopes=new Set(['shell','anime12','tower-1','tower1','lift','archiveDesk'])
    let scopeId='hull'
    function zoneFor(x:number,z:number):string{
        if(x<-29.05 && x>-41.9 && z>2.05 && z<16.95)return 'anime12'
        if(x>16.1 && z>1.8)return 'wingSE'
        if(x<-16.1 && z>1.8)return 'wingSW'
        if(x>=-16.1 && x<=16.1 && z>14.2)return 'southBays'
        if((x<-16.1 || x>16.1) && z<=1.8)return 'northSides'
        return 'central'
    }
    function resolveScope(x:number,z:number){
        return section(pinnedScopes.has(scopeId)?scopeId:zoneFor(x,z))
    }
    function mergeGeos(geometries:any[]){
        let totalVerts=0, totalIdx=0
        for(const g of geometries){
            totalVerts+=g.attributes.position.count
            totalIdx+=g.index?g.index.count:g.attributes.position.count
        }
        const positions=new Float32Array(totalVerts*3)
        const normals=new Float32Array(totalVerts*3)
        const uvs=new Float32Array(totalVerts*2)
        const indices=new Uint32Array(totalIdx)
        let vOff=0, iOff=0
        for(const g of geometries){
            const p=g.attributes.position, n=g.attributes.normal, u=g.attributes.uv
            positions.set(p.array,vOff*3)
            if(n)normals.set(n.array,vOff*3)
            if(u)uvs.set(u.array,vOff*2)
            if(g.index){
                const arr=g.index.array
                for(let k=0;k<arr.length;k++)indices[iOff+k]=arr[k]+vOff
                iOff+=arr.length
            }else {
                for(let k=0;k<p.count;k++)indices[iOff+k]=vOff+k
                iOff+=p.count
            }
            vOff+=p.count
            g.dispose()
        }
        const merged=new T.BufferGeometry()
        merged.setAttribute('position',new T.BufferAttribute(positions,3))
        merged.setAttribute('normal',new T.BufferAttribute(normals,3))
        merged.setAttribute('uv',new T.BufferAttribute(uvs,2))
        merged.setIndex(new T.BufferAttribute(indices,1))
        merged.computeBoundingSphere()
        return merged
    }
    const metal=(color:string,roughness=.36,metalness=.66)=>new T.MeshStandardMaterial({color,roughness,metalness})
    const solid=(color:string)=>new T.MeshBasicMaterial({color,toneMapped:true})
    const shared=archMats?.materials
    const tex=archMats?.textures
    const PhysMat=T.MeshPhysicalMaterial||T.MeshStandardMaterial
    // v6 Luxury ArchViz obsidian-titanium & champagne-gold museum palette
    const plate=shared?.wallCladding || metal('#455164',.32,.74)
    const pilaster=shared?.pilasterCladding || metal('#343f50',.26,.82)
    const beam=shared?.structuralBeam || metal('#232c39',.26,.85)
    const frame=shared?.wallDarkTrim || metal('#232c39',.26,.85)
    const dark=metal('#19202b',.38,.62)
    const light=shared?.brushedSteel || metal('#cdd7e4',.16,.94)
    const brass=shared?.brushedBrass || metal('#ecc788',.14,.96)
    const wood=shared?.flutedWood || metal('#966d4a',.38,.04)
    // Polished dark obsidian-marble turntable for 05 Apollo IE (clearcoat reflections anchor tires luxuriously).
    const studioDeck=new PhysMat({
        color:'#1b222d',roughness:.30,metalness:.26,
        map:tex?.floorAlbedo,normalMap:tex?.floorNormal,roughnessMap:tex?.floorRoughness,
        normalScale:new T.Vector2(.42,.42),clearcoat:.62,clearcoatRoughness:.14,envMapIntensity:1.35
    })
    // Deep abyssal sapphire-obsidian sculpture turntable top for 06 Blue Whale (wet gallery reflection).
    const whaleDeck=new PhysMat({
        color:'#0d1c2e',roughness:.24,metalness:.30,
        map:tex?.floorAlbedo,normalMap:tex?.floorNormal,roughnessMap:tex?.floorRoughness,
        normalScale:new T.Vector2(.45,.45),clearcoat:.74,clearcoatRoughness:.10,envMapIntensity:1.45
    })
    const marine=new PhysMat({
        color:'#16283d',roughness:.32,metalness:.68,
        map:tex?.metalAlbedo,normalMap:tex?.metalNormal,roughnessMap:tex?.metalRoughness,
        normalScale:new T.Vector2(.75,.75),clearcoat:.34,clearcoatRoughness:.20,envMapIntensity:1.25
    })
    // Architectural ultra-clear laminated glass with crisp Fresnel clearcoat highlights.
    const glassMat=new PhysMat({
        color:'#c8e8ff',emissive:'#4696d8',emissiveIntensity:.08,transparent:true,opacity:.14,
        roughness:.04,metalness:.18,clearcoat:1.0,clearcoatRoughness:.04,reflectivity:1.0,envMapIntensity:1.8,
        depthWrite:false,side:T.DoubleSide
    })
    const white=solid('#fff6ea')
    const gaugeGlow=solid('#ffe4b8')
    const hangarBeacon=solid('#ffdca4')
    const dockBeacon=solid('#86eeff')
    const archiveMatte=new T.MeshStandardMaterial({
        color:'#1c2432',roughness:.76,metalness:.18,
        map:tex?.wallAlbedo,normalMap:tex?.wallNormal,roughnessMap:tex?.wallRoughness,
        normalScale:new T.Vector2(.45,.45),envMapIntensity:.75
    })
    const deepGlow=solid('#6cc8f2')
    // Tokyo twilight-indigo & warm-oak ACG gallery PBR materials exclusively for Hall 12 (ZERO pink!)
    const galleryIndigo=shared?.galleryIndigo || new T.MeshStandardMaterial({color:'#212e47',roughness:.84,metalness:.05})
    const galleryMat=shared?.galleryMat || new T.MeshStandardMaterial({color:'#151c29',roughness:.90,metalness:.03})
    const galleryOak=shared?.galleryOak || new T.MeshStandardMaterial({color:'#a97d56',roughness:.42,metalness:.05})
    const galleryWalnut=shared?.galleryWalnut || new T.MeshStandardMaterial({color:'#5a3c27',roughness:.34,metalness:.06})
    const galleryDeck=shared?.galleryDeck || new T.MeshStandardMaterial({color:'#6c4d34',roughness:.34,metalness:.06})
    const galleryBrass=shared?.galleryBrass || new T.MeshStandardMaterial({color:'#edd092',roughness:.14,metalness:.96})
    const galleryShoji=solid('#fff3de')
    const galleryAccentGlow=solid('#7cd8ff')
    const galleryWarmWash=solid('#fff2da')
    const bookBaseMat=metal('#ffffff',.66,.11)
    // Thematic luxury architectural PBR materials for Halls 08–14
    const zenBasalt=new T.MeshStandardMaterial({
        color:'#1e323f',roughness:.66,metalness:.14,
        map:tex?.floorAlbedo,normalMap:tex?.floorNormal,roughnessMap:tex?.floorRoughness,
        normalScale:new T.Vector2(.84,.84),envMapIntensity:.88
    })
    const vaultBronze=new PhysMat({
        color:'#dfb472',roughness:.17,metalness:.94,
        map:tex?.metalAlbedo,normalMap:tex?.metalNormal,roughnessMap:tex?.metalRoughness,
        normalScale:new T.Vector2(.55,.55),clearcoat:.48,clearcoatRoughness:.14,envMapIntensity:1.52
    })
    const byId:Record<string,Room>=Object.fromEntries(rooms.map(r=>[r.id,r]))
    const ink=metal('#8d99a8',.42,.56)
    // True beveled ExtrudeGeometry & LatheGeometry helpers for sculpted aerospace silhouettes.
    function chamferShape(w:number,h:number,cut:number){
        const hw=w*.5, hh=h*.5, c=Math.min(cut,hw*.45,hh*.45)
        const s=new T.Shape()
        s.moveTo(-hw+c,-hh);s.lineTo(hw-c,-hh);s.lineTo(hw,-hh+c);s.lineTo(hw,hh-c)
        s.lineTo(hw-c,hh);s.lineTo(-hw+c,hh);s.lineTo(-hw,hh-c);s.lineTo(-hw,-hh+c);s.closePath()
        return s
    }
    const bevelCache=new Map<string,any>()
    function beveledSlab(w:number,h:number,d:number,cut:number,bevel:number,mat:any,x:number,y:number,z:number,yaw=0,pitch=0,cast=true){
        const key=`${w.toFixed(2)}_${h.toFixed(2)}_${d.toFixed(2)}_${cut.toFixed(2)}_${bevel.toFixed(3)}`
        let geo=bevelCache.get(key)
        if(!geo){
            const depth=Math.max(.02,d-bevel*2)
            geo=new T.ExtrudeGeometry(chamferShape(Math.max(.04,w-bevel*2),Math.max(.04,h-bevel*2),cut),{
                depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2
            })
            geo.translate(0,0,-depth*.5)
            geo.computeVertexNormals()
            bevelCache.set(key,geo)
        }
        const m=new T.Mesh(geo,mat)
        m.position.set(x,y,z);m.rotation.set(pitch,yaw,0,'YXZ')
        m.castShadow=cast;m.receiveShadow=true
        resolveScope(x,z).root.add(m)
        return m
    }
    function beveledColumn(w:number,d:number,h:number,cut:number,bevel:number,mat:any,x:number,y:number,z:number,cast=true){
        const key=`col_${w.toFixed(2)}_${d.toFixed(2)}_${h.toFixed(2)}_${cut.toFixed(2)}_${bevel.toFixed(3)}`
        let geo=bevelCache.get(key)
        if(!geo){
            const depth=Math.max(.04,h-bevel*2)
            geo=new T.ExtrudeGeometry(chamferShape(Math.max(.06,w-bevel*2),Math.max(.06,d-bevel*2),cut),{
                depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2
            })
            geo.translate(0,0,-depth*.5)
            geo.rotateX(Math.PI*.5)
            geo.computeVertexNormals()
            bevelCache.set(key,geo)
        }
        const m=new T.Mesh(geo,mat)
        m.position.set(x,y,z)
        m.castShadow=cast;m.receiveShadow=true
        resolveScope(x,z).root.add(m)
        return m
    }
    const pos=new T.Object3D()
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,mat:any,yaw=0,roll=0,pitch=0)=>{
        pos.position.set(x,y,z);pos.scale.set(w,h,d);pos.rotation.set(pitch,yaw,roll,'YXZ');pos.updateMatrix()
        const { batches }=resolveScope(x,z)
        if(!batches.has(mat)) batches.set(mat,[])
        batches.get(mat)!.push(pos.matrix.clone())
    }
    const colorScratch=new Map<string,any>()
    const getTint=(hex:string)=>{
        let c=colorScratch.get(hex)
        if(!c){c=new T.Color(hex);colorScratch.set(hex,c)}
        return c
    }
    const boxColor=(x:number,y:number,z:number,w:number,h:number,d:number,mat:any,hex:string,yaw=0,roll=0,pitch=0)=>{
        pos.position.set(x,y,z);pos.scale.set(w,h,d);pos.rotation.set(pitch,yaw,roll,'YXZ');pos.updateMatrix()
        const { coloredBatches }=resolveScope(x,z)
        let b=coloredBatches.get(mat)
        if(!b){b={matrices:[],colors:[]};coloredBatches.set(mat,b)}
        b.matrices.push(pos.matrix.clone())
        b.colors.push(getTint(hex))
    }
    const colors=Object.fromEntries(rooms.map(r=>[r.id,brass]))
    const plane=new T.PlaneGeometry()
    const tickPlane=new T.PlaneGeometry(.055,.32)
    function face(map:any,x:number,y:number,z:number,w:number,h:number,yaw=0,horizontal=false,opaque=false,toneMapped=false) {
        const mat=new T.MeshBasicMaterial({map,transparent:!opaque,depthWrite:opaque,toneMapped})
        const m=new T.Mesh(plane,mat)
        m.position.set(x,y,z);m.scale.set(w,h,1)
        m.rotation.set(horizontal?-Math.PI/2:0,yaw,0,'YXZ')
        if(horizontal)m.layers.set(1)
        resolveScope(x,z).root.add(m)
        return m
    }
    const textMaps=new Map<string,any>()
    function text(label:string,x:number,y:number,z:number,w:number,h:number,color='#e6ecf2',yaw=0,ground=false){
        const key=label+color+w/h
        if(!textMaps.has(key)) {
            const width=Math.min(1024,Math.ceil(220*w/h)),height=Math.round(width*h/w)
            textMaps.set(key,canvasMap(T,width,height,c=>{
                c.font='500 '+Math.floor(height*.7)+'px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif'
                c.fillStyle=color;c.textAlign='center';c.textBaseline='middle'
                c.fillText(label,width/2,height*.53,width*.95)
            }))
        }
        return face(textMaps.get(key),x,y,z,w,h,yaw,ground,false,true)
    }
    const darkPlaceholder=document.createElement('canvas')
    darkPlaceholder.width=1;darkPlaceholder.height=1
    const dpCtx=darkPlaceholder.getContext('2d')!
    dpCtx.fillStyle='#0e1622';dpCtx.fillRect(0,0,1,1)
    const clearPlaceholder=document.createElement('canvas')
    clearPlaceholder.width=1;clearPlaceholder.height=1
    const lazyBoards=new Map<string,Array<()=>void>>()
    function lazyCanvasMap(zone:string,w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void,transparent=false){
        const tex=new T.CanvasTexture(transparent?clearPlaceholder:darkPlaceholder)
        tex.colorSpace=T.SRGBColorSpace
        tex.anisotropy=8
        let drawn=false
        const materialize=()=>{
            if(drawn)return
            drawn=true
            const cv=document.createElement('canvas')
            cv.width=w;cv.height=h
            draw(cv.getContext('2d')!)
            tex.image=cv
            tex.needsUpdate=true
        }
        ;(tex as any).__materialize=materialize
        const list=lazyBoards.get(zone)
        if(list)list.push(materialize)
        else lazyBoards.set(zone,[materialize])
        return tex
    }
    const deferredPlaqueZones=new Set(['wingSE','wingSW','southBays','anime12'])
    // Precision-machined aerospace museum plaque: beveled 45-deg anodized gunmetal ExtrudeGeometry bezel,
    // champagne aerospace gold hairline border, and matte dark-titanium etched nameplate.
    const plaqueMaps=new Map<string,any>()
    function museumPlaque(eyebrow:string,title:string,x:number,y:number,z:number,w:number,h:number,yaw=0,tilt=0,withBacking=true){
        const key=eyebrow+'|'+title+'|'+Math.round((w/h)*2)
        const secId=pinnedScopes.has(scopeId)?scopeId:zoneFor(x,z)
        const defer=deferredPlaqueZones.has(secId)
        if(!plaqueMaps.has(key)){
            const cw=1024,ch=Math.max(256,Math.round(cw*h/w))
            const draw=(c:CanvasRenderingContext2D)=>{
                const bg=c.createLinearGradient(0,0,0,ch)
                bg.addColorStop(0,'#242c38');bg.addColorStop(1,'#1b222c')
                c.fillStyle=bg;c.fillRect(0,0,cw,ch)
                const pad=Math.round(Math.min(cw,ch)*.075)
                c.strokeStyle='#d6b684';c.lineWidth=Math.max(2,Math.round(ch*.011))
                c.strokeRect(pad,pad,cw-pad*2,ch-pad*2)
                // Machined aerospace corner registration ticks
                const tick=Math.round(pad*.65)
                c.strokeStyle='#e5caa0';c.lineWidth=Math.max(2.5,Math.round(ch*.014))
                for(const [cx,sx] of [[pad,1],[cw-pad,-1]])for(const [cy,sy] of [[pad,1],[ch-pad,-1]]){
                    c.beginPath();c.moveTo(cx+sx*tick,cy);c.lineTo(cx,cy);c.lineTo(cx,cy+sy*tick);c.stroke()
                }
                c.fillStyle='#d6b684'
                c.fillRect(cw*.5-38,ch*.42,76,Math.max(1.5,ch*.007))
                c.textAlign='center';c.textBaseline='middle'
                c.fillStyle='#dfc396'
                const eyeSize=Math.round(ch*.165)
                c.font=`600 ${eyeSize}px "Bahnschrift","Segoe UI",sans-serif`
                c.fillText(eyebrow.split('').join(' '),cw*.5,ch*.27,cw*.82)
                c.fillStyle='#f4f1ea'
                const titleSize=Math.round(ch*.31)
                c.font=`400 ${titleSize}px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`
                c.fillText(title,cw*.5,ch*.69,cw*.84)
            }
            plaqueMaps.set(key,defer?lazyCanvasMap(secId,cw,ch,draw):canvasMap(T,cw,ch,draw))
        }else if(!defer){
            plaqueMaps.get(key)?.__materialize?.()
        }
        const s=Math.sin(yaw),c=Math.cos(yaw)
        const highPlaque=y>=4.0
        if(withBacking){
            const cut=Math.min(.09,h*.14), bv=Math.min(.028,h*.045)
            const slab=beveledSlab(w+.18,h+.18,.11,cut,bv,frame,x,y,z,yaw,tilt,false)
            if(highPlaque)slab.layers.set(2)
            const dy=-(h*.5+.075), dz=dy*Math.sin(tilt), oy=dy*Math.cos(tilt)
            box(x+s*dz,y+oy,z+c*dz,w+.12,.02,.125,brass,yaw,0,tilt)
        }
        const mat=new T.MeshBasicMaterial({map:plaqueMaps.get(key),toneMapped:true})
        const m=new T.Mesh(plane,mat)
        const off=withBacking?.06:.02
        const ny=Math.sin(-tilt)*off, nz=Math.cos(tilt)*off
        m.position.set(x+s*nz,y+ny,z+c*nz)
        m.scale.set(w,h,1)
        m.rotation.set(tilt,yaw,0,'YXZ')
        if(highPlaque)m.layers.set(2)
        section(secId).root.add(m)
        return m
    }
    // Refined Tokyo twilight-indigo & warm-brass gallery plaque for Hall 12 (ZERO pink, cached by aspect bucket)
    const galleryPlaqueMaps=new Map<string,any>()
    function galleryPlaque(eyebrow:string,title:string,x:number,y:number,z:number,w:number,h:number,yaw=0){
        const key=eyebrow+'|'+title+'|'+Math.round((w/h)*2)
        const secId=pinnedScopes.has(scopeId)?scopeId:zoneFor(x,z)
        const defer=deferredPlaqueZones.has(secId)
        if(!galleryPlaqueMaps.has(key)){
            const cw=1024, ch=Math.max(256,Math.round(cw*h/w))
            const draw=(c:CanvasRenderingContext2D)=>{
                const bg=c.createLinearGradient(0,0,cw,ch)
                bg.addColorStop(0,'#172236');bg.addColorStop(.55,'#1e2c44');bg.addColorStop(1,'#182438')
                c.fillStyle=bg;c.fillRect(0,0,cw,ch)
                const pad=Math.round(Math.min(cw,ch)*.08)
                const border=c.createLinearGradient(pad,pad,cw-pad,ch-pad)
                border.addColorStop(0,'#dcb87a');border.addColorStop(.5,'#7cd8ff');border.addColorStop(1,'#dcb87a')
                c.strokeStyle=border;c.lineWidth=Math.max(3,Math.round(ch*.015))
                c.strokeRect(pad,pad,cw-pad*2,ch-pad*2)
                c.fillStyle='#dcb87a'
                c.fillRect(cw*.5-42,ch*.43,84,Math.max(1.5,ch*.008))
                c.textAlign='center';c.textBaseline='middle'
                c.fillStyle='#9adfff'
                c.font=`600 ${Math.round(ch*.16)}px "Bahnschrift","Segoe UI",sans-serif`
                c.fillText(eyebrow.split('').join(' '),cw*.5,ch*.27,cw*.82)
                c.fillStyle='#f6f2e8'
                c.font=`400 ${Math.round(ch*.31)}px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`
                c.fillText(title,cw*.5,ch*.69,cw*.84)
            }
            galleryPlaqueMaps.set(key,defer?lazyCanvasMap(secId,cw,ch,draw):canvasMap(T,cw,ch,draw))
        }else if(!defer){
            galleryPlaqueMaps.get(key)?.__materialize?.()
        }
        const s=Math.sin(yaw),co=Math.cos(yaw)
        const highPlaque=y>=4.0
        const slab=beveledSlab(w+.18,h+.18,.11,Math.min(.08,h*.14),Math.min(.025,h*.045),galleryWalnut,x,y,z,yaw,0,false)
        if(highPlaque)slab.layers.set(2)
        box(x,y-h*.5-.075,z,w+.1,.022,.12,galleryBrass,yaw)
        const m=new T.Mesh(plane,new T.MeshBasicMaterial({map:galleryPlaqueMaps.get(key),toneMapped:true}))
        m.position.set(x+s*.062,y,z+co*.062)
        m.scale.set(w,h,1);m.rotation.set(0,yaw,0,'YXZ')
        if(highPlaque)m.layers.set(2)
        section(secId).root.add(m)
        return m
    }
    const shade=canvasMap(T,256,256,c=>{
        const g=c.createRadialGradient(128,128,0,128,128,128)
        g.addColorStop(0,'white');g.addColorStop(.18,'#ffffffba');g.addColorStop(.52,'#ffffff45');g.addColorStop(1,'#ffffff00')
        c.fillStyle=g;c.fillRect(0,0,256,256)
    })
    // Dynamic standalone pool kept for exhibits.ts (attachable to exhibit roots & animatable opacity)
    const pool=(x:number,y:number,z:number,w:number,d:number,color:string,opacity:number)=>{
        const m=face(shade,x,y,z,w,d,0,true)
        m.material.color.set(color);m.material.opacity=opacity
        if(color!=='#000000')m.material.blending=T.AdditiveBlending
        return m
    }
    // Batched static floor pools collected per spatial section (replaces 53 standalone Mesh+Material draw calls!)
    const staticPool=(x:number,y:number,z:number,w:number,d:number,color:string,opacity:number)=>{
        pos.position.set(x,y,z);pos.scale.set(w,d,1);pos.rotation.set(-Math.PI/2,0,0,'YXZ');pos.updateMatrix()
        const sec=resolveScope(x,z)
        if(color!=='#000000'){
            sec.poolAdd.matrices.push(pos.matrix.clone())
            sec.poolAdd.colors.push(new T.Color(color).multiplyScalar(opacity))
        }else {
            const bKey=Math.round(opacity*20)
            let b=sec.poolDark.get(bKey)
            if(!b){b={opacity,matrices:[]};sec.poolDark.set(bKey,b)}
            b.matrices.push(pos.matrix.clone())
        }
    }
    function halo(x:number,y:number,z:number,w:number,h:number,color:string){
        const sprite=new T.Sprite(new T.SpriteMaterial({map:shade,color,opacity:.38,transparent:true,blending:T.AdditiveBlending,depthWrite:false}))
        sprite.position.set(x,y,z);sprite.scale.set(w,h,1);resolveScope(x,z).root.add(sprite);return sprite
    }
    const circle=(x:number,z:number,r:number,width:number,y:number,mat:any,from=0,length=2*Math.PI)=>{
        const segs=length<Math.PI?32:96
        const geo=new T.RingGeometry(r-width,r,segs,1,from,length)
        geo.rotateX(-Math.PI/2)
        geo.translate(x,y,z)
        const sec=resolveScope(x,z)
        let list=sec.ringBatches.get(mat)
        if(!list){list=[];sec.ringBatches.set(mat,list)}
        list.push(geo)
    }
    const plinthBodyCache=new Map<string,any>()
    const plinthRingCache=new Map<string,any>()
    const plinthCoveCache=new Map<string,any>()
    const plinthCapCache=new Map<string,any>()
    // Precision-turned multi-step 45-deg beveled LatheGeometry aerospace plinths (shared geometries, no redundant castShadow).
    function lathePlinth(x:number,z:number,r:number,y:number,style:'standard'|'studio'|'pelagic'|'gallery'='standard') {
        const isStudio=style==='studio', isPelagic=style==='pelagic', isGallery=style==='gallery'
        const sec=resolveScope(x,z)
        const key=`${r.toFixed(3)}_${y.toFixed(3)}`
        let bodyGeo=plinthBodyCache.get(key)
        if(!bodyGeo){
            const pts=[
                new T.Vector2(r+.05,0),
                new T.Vector2(r+.01,y*.18),
                new T.Vector2(r-.055,y*.38),
                new T.Vector2(r-.115,y*.44),
                new T.Vector2(r-.115,y*.66),
                new T.Vector2(r-.04,y*.72),
                new T.Vector2(r-.075,y*.92),
                new T.Vector2(r-.155,y),
                new T.Vector2(0,y)
            ]
            bodyGeo=new T.LatheGeometry(pts,72)
            plinthBodyCache.set(key,bodyGeo)
        }
        const body=new T.Mesh(bodyGeo,isGallery?galleryWalnut:pilaster)
        body.position.set(x,0,z);body.castShadow=false;body.receiveShadow=true
        sec.root.add(body)
        // Recessed ambient cove accent ring seated cleanly inside the bevel groove
        const grooveMat=isPelagic?deepGlow:isGallery?galleryBrass:brass
        let ringGeo=plinthRingCache.get(key)
        if(!ringGeo){
            ringGeo=new T.CylinderGeometry(r-.086,r-.086,y*.17,72,1,true)
            plinthRingCache.set(key,ringGeo)
        }
        const ringMesh=new T.Mesh(ringGeo,grooveMat)
        ringMesh.position.set(x,y*.55,z);ringMesh.receiveShadow=grooveMat.isMeshStandardMaterial===true
        sec.root.add(ringMesh)
        // Secondary subtle luminous toe-kick cove hairline
        if(!isStudio){
            let coveGeo=plinthCoveCache.get(key)
            if(!coveGeo){
                coveGeo=new T.CylinderGeometry(r-.008,r-.008,Math.max(.016,y*.065),72,1,true)
                plinthCoveCache.set(key,coveGeo)
            }
            const coveMesh=new T.Mesh(coveGeo,isPelagic?dockBeacon:isGallery?galleryAccentGlow:gaugeGlow)
            coveMesh.position.set(x,y*.16,z)
            sec.root.add(coveMesh)
        }
        // Flush top deck surface
        const capMat=isStudio?studioDeck:isPelagic?whaleDeck:isGallery?galleryDeck:beam
        const rKey=r.toFixed(3)
        let capGeo=plinthCapCache.get(rKey)
        if(!capGeo){
            capGeo=new T.CircleGeometry(r-.152,72)
            plinthCapCache.set(rKey,capGeo)
        }
        const cap=new T.Mesh(capGeo,capMat)
        cap.rotation.x=-Math.PI/2;cap.position.set(x,y+.002,z);cap.receiveShadow=true
        sec.root.add(cap)
        // Precision machined top bezel inlay ring + subtle deck AO grounding
        circle(x,z,r-.25,.032,y+.005,isPelagic?light:isGallery?galleryBrass:brass)
        if(isPelagic){
            circle(x,z,r-.34,.022,y+.0055,deepGlow)
            circle(x,z,r+.24,.028,.013,light)
            circle(x,z,r+.42,.024,.014,deepGlow)
            staticPool(x,.011,z,r*3.15,r*3.15,'#209cff',.24)
        }else if(isGallery){
            circle(x,z,r-.33,.018,y+.0055,galleryAccentGlow)
            circle(x,z,r+.24,.026,.014,galleryBrass)
            staticPool(x,.012,z,r*2.45,r*2.45,'#000000',.52)
        }else {
            circle(x,z,r+.26,.024,.012,light)
        }
        if(!isGallery)staticPool(x,.008,z,r*2.42,r*2.42,'#000000',.44)
        if(!isStudio)staticPool(x,y+.008,z,r*1.9,r*1.68,'#000000',isPelagic?.54:.62)
        const arcMat=isPelagic?deepGlow:isGallery?galleryBrass:brass
        const tickMat=isPelagic?light:isGallery?galleryBrass:brass
        for(let i=0;i<4;i++){
            circle(x,z,r+.84,.038,isGallery?.015:.014,arcMat,i*Math.PI/2+.36,.84)
            // Precision radial compass datum ticks on floor around plinth perimeter (Layer 1 InstancedMesh per zone)
            const ang=i*Math.PI/2
            const tx=x+Math.sin(ang)*(r+.56), tz=z+Math.cos(ang)*(r+.56)
            pos.position.set(tx,isGallery?.015:.014,tz)
            pos.rotation.set(-Math.PI/2,ang,0,'YXZ')
            pos.scale.set(1,1,1)
            pos.updateMatrix()
            const tSec=resolveScope(tx,tz)
            let tList=tSec.tickBatches.get(tickMat)
            if(!tList){tList=[];tSec.tickBatches.set(tickMat,tList)}
            tList.push(pos.matrix.clone())
        }
    }
    function plinth(x:number,z:number,r:number,y:number,_accent:any,style:'standard'|'studio'|'pelagic'|'gallery'='standard') {
        lathePlinth(x,z,r,y,style)
    }
    // Monolithic aerospace titanium-aluminum bulkheads with crisp shadow-gap reveals and champagne gold skirting
    // (placed in 'shell' so outer enclosure receives shadows without blocking overhead skylight sun into interior bays).
    function bulkhead(x:number,z:number,length:number,yaw:number,height:number,window:boolean,_accent:any){
        const prev=scopeId; scopeId='shell'
        const c=Math.cos(yaw),s=Math.sin(yaw)
        const block=(a:number,y:number,b:number,w:number,h:number,d:number,mat:any,roll=0)=>
            box(x+c*a+s*b,y,z-s*a+c*b,w,h,d,mat,yaw,roll)
        const count=Math.ceil(length/4.4)
        const size=length/count
        const base=window?2.65:height
        block(0,base/2,0,length,base,.42,plate)
        // Architectural shadow-gap baseboard + slim brushed champagne-gold reveal.
        block(0,.13,.21,length,.26,.14,dark)
        block(0,.28,.24,length,.028,.05,brass)
        if(window){
            block(0,height-.89,0,length,1.8,.52,beam)
            block(0,2.72,0,length,.18,.68,light)
            block(0,height-1.95,0,length,.26,.6,plate)
        }
        for(let i=0;i<count;i++) {
            const a=(i+.5)*size-length/2
            // Clean aerospace metallic cladding slab with crisp recessed shadow joint.
            block(a,1.42,.18,size-.12,2.14,.12,plate)
            block(a-size/2+.14,height/2,.12,.34,height,.58,pilaster)
            block(a-size/2+.14,height/2,.42,.05,height,.05,brass)
            if(window) {
                block(a-size/2+.14,3.45,.18,.5,1.25,.72,beam)
                if(i%3===0)block(a-size/2+.14,height-3.8,.16,.64,3.6,.68,beam)
            } else {
                for(let y=2.58;y<height-.4;y+=3.4){
                    const h=Math.min(3.32,height-y)
                    block(a,y+h/2,.18,size-.12,h,.11,plate)
                    block(a,y+.02,.22,size-.16,.045,.06,dark)
                }
                block(a,height-.55,.22,size-.18,.5,.38,beam)
            }
        }
        scopeId=prev
    }
    const half=Math.PI*.5
    // Outer perimeter bulkheads (80m x 56m symmetrical orbital station)
    bulkhead(0,-24,32,0,23,true,brass)
    bulkhead(-29,-24,26,0,14,true,brass)
    bulkhead(27,-24,22,0,11,true,brass)
    bulkhead(-42,-11,26,half,14,true,brass)
    // Hall 12 (photo) exterior west shell backing (NO inward-facing metal pilasters so paintings stay 100% clean!)
    scopeId='shell'; box(-42.1,5.5,9.5,.42,11,15,beam); scopeId='hull'
    bulkhead(-42,24.5,15,half,11,true,brass)   // Hall 14 (homepage) panoramic west space window
    bulkhead(38,-11,26,-half,11,false,brass)
    bulkhead(38,17,30,-half,11,true,brass)
    bulkhead(-29,32,26,Math.PI,11,true,brass)  // Hall 14 (homepage) panoramic south space window
    bulkhead(0,32,32,Math.PI,12,true,brass)
    bulkhead(27,32,22,Math.PI,11,true,brass)
    // North border of SW wing (Z = 2, doorway at X in [-21.5, -17.0] between 02 starship & 13 essay)
    // Only face Bay 02 (Math.PI) & Hall 13 (0, X in [-29,-21.5]); Hall 12 north wall uses pure twilight museum cladding!
    bulkhead(-31.75,2,20.5,Math.PI,14,false,brass)
    bulkhead(-25.25,2,7.5,0,11,false,brass)
    bulkhead(-16.5,2,1,Math.PI,14,false,brass)
    // North border of SE wing (Z = 2, doorway at X in [29.7, 35.3] between 03 arms & 09 tracking)
    bulkhead(22.85,2,13.7,Math.PI,11,false,brass)
    bulkhead(22.85,2,13.7,0,11,false,brass)
    bulkhead(36.65,2,2.7,Math.PI,11,false,brass)
    bulkhead(36.65,2,2.7,0,11,false,brass)
    // West central spine (X = -16, doorway at Z in [17.5, 22.1] between 04 mimir & 14 homepage)
    bulkhead(-16,7.25,20.5,half,13,false,brass)
    bulkhead(-16,7.25,20.5,-half,11,false,brass)
    bulkhead(-16,27.05,9.9,half,12,false,brass)
    bulkhead(-16,27.05,9.9,-half,11,false,brass)
    // East central spine (X = +16)
    bulkhead(16,1,8,-half,13,false,brass)
    bulkhead(16,1,8,half,11,false,brass)
    bulkhead(16,22.5,19,-half,13,false,brass)
    bulkhead(16,22.5,19,half,11,false,brass)
    for(const side of [-1,1]){
        bulkhead(16*side,-20.5,7,-side*half,22,false,brass)
        bulkhead(16*side,-20.5,7,side*half,13,false,brass)
        bulkhead(0,23,18,side*half,12,false,brass)
        bulkhead(0,14,7,side===1?0:Math.PI,13,false,brass)
        for(const x of [-14.5,14.5])bulkhead(x,14,3,side===1?0:Math.PI,13,false,brass)
    }
    // SE Wing internal partitions (4 independent 11x15m halls: 08 news, 09 tracking, 10 paper, 11 ledger)
    for(const dir of [-half,half]){
        bulkhead(27,4.5,5,dir,11,false,brass)
        bulkhead(27,17,10,dir,11,false,brass)
        bulkhead(27,29.5,5,dir,11,false,brass)
    }
    for(const dir of [0,Math.PI]){
        bulkhead(17.5,17,3,dir,11,false,brass)
        bulkhead(27,17,6,dir,11,false,brass)
        bulkhead(36.5,17,3,dir,11,false,brass)
    }
    // SW Wing internal partitions:
    // - Hall 12 (photo) East wall X = -29 faces ONLY East (+half into Hall 13), doorway at Z in [7.4, 11.0] (width 3.6m)
    // - Hall 12 South wall Z = 17 is SOLID (X in [-42, -25.2]) and faces ONLY South (0 into Hall 14), zero ribs into Hall 12!
    bulkhead(-29,4.7,5.4,half,11,false,brass)
    bulkhead(-29,14.0,6.0,half,11,false,brass)
    bulkhead(-33.6,17,16.8,0,11,false,brass)
    bulkhead(-27.1,17,3.8,Math.PI,11,false,brass)
    for(const dir of [0,Math.PI]){
        bulkhead(-17.9,17,3.8,dir,11,false,brass)
    }
    function gate(x:number,z:number,yaw:number,width:number,room:Pick<Room,'id'|'title'|'accent'|'number'|'code'>,backTitle='中央大厅',backEye='00  ·  CENTRAL DECK',backY=8.95,backId='') {
        const c=Math.cos(yaw),s=Math.sin(yaw)
        const part=(a:number,y:number,b:number,w:number,h:number,d:number,mat:any,roll=0)=>
            box(x+c*a+s*b,y,z-s*a+c*b,w,h,d,mat,yaw,roll)
        // Architectural concrete & brushed-titanium portal lintel with slender champagne-bronze trim.
        const jambW=width>=7?1.0:.72
        part(0,9,0,width+jambW,4,1.16,plate)
        part(0,10.94,0,width+jambW+.1,.2,1.34,beam)
        for(const sign of [-1,1]) {
            const a=sign*width/2
            part(a,3.65,0,jambW,7.3,1.12,beam)
            part(a,1.65,0,jambW+.18,3.3,1.3,plate)
            part(a-sign*(jambW*.5+.04),3.65,0,.04,7.1,.88,brass)
            part(a-sign*(jambW*.72),6.35,0,.4,2.0,1.0,beam,-sign*Math.PI/4)
            part(a,2.68,0,jambW+.22,.16,1.34,brass)
            part(0,7.26,sign*.58,width,.08,.08,brass)
            // Compact museum plaque centered cleanly on the architectural lintel.
            const pw=Math.min(width*.62,4.8), ph=1.16
            const eye=sign>0?(room.number+'  ·  '+(room.code||'GALLERY')):backEye
            const ttl=sign>0?room.title:backTitle
            const ty=sign>0?8.95:backY
            const isGallerySide=(sign>0&&room.id==='photo')||(sign<0&&backId==='photo')
            if(isGallerySide)galleryPlaque(eye,ttl,x+s*sign*.60,ty,z+c*sign*.60,pw,ph,yaw+(sign<0?Math.PI:0))
            else museumPlaque(eye,ttl,x+s*sign*.60,ty,z+c*sign*.60,pw,ph,yaw+(sign<0?Math.PI:0))
            part(0,.012,sign*.78,width-1.1,.007,.05,isGallerySide?galleryBrass:brass)
        }
    }
    gate(-16,-10,half,14,byId.starship);gate(16,-10,-half,14,byId.arms)
    gate(-8.25,14,Math.PI,9.5,byId.mimir);gate(8.25,14,Math.PI,9.5,byId.whale)
    // SE Wing portals (05->08, 03->09, and 2x2 internal grid)
    gate(16,9,-half,8,byId.news,'赛车影棚','05  ·  MOTOR GALLERY')
    gate(32.5,2,Math.PI,5.6,byId.tracking,'智能制造工坊','03  ·  ROBOTICS')
    gate(27,9.5,-half,5.0,byId.tracking,byId.news.title,'08  ·  '+byId.news.code)
    gate(21.5,17,Math.PI,5.0,byId.paper,byId.news.title,'08  ·  '+byId.news.code)
    gate(32.5,17,Math.PI,5.0,byId.ledger,byId.tracking.title,'09  ·  '+byId.tracking.code)
    gate(27,24.5,-half,5.0,byId.ledger,byId.paper.title,'10  ·  '+byId.paper.code)
    // SW Wing portals (02->13, 04->14, 13->14; Hall 12 uses a bespoke warm-wood transition foyer portal at X=-29, Z=9.2!)
    gate(-19.25,2,Math.PI,4.5,byId.essay,'深空船坞','02  ·  ORBITAL DOCK')
    gate(-16,19.8,half,4.6,byId.homepage,'研究中枢','04  ·  RESEARCH ARCHIVE')
    gate(-22.5,17,Math.PI,5.4,byId.homepage,byId.essay.title,'13  ·  '+byId.essay.code)
    // Bespoke Transition Portal into Hall 12 (X = -29, Z = 9.2, width = 3.6m):
    // Built in 'wingSW' (galleryWalnut/Brass/Oak/Shoji are NOT in shadowCasters -> castShadow=false, AND visible from Hall 13!).
    scopeId='hull'
    box(-28.72,7.35,9.2,.64,7.3,4.2,galleryWalnut)
    box(-28.38,5.10,9.2,.08,.12,4.24,galleryBrass)
    box(-29.0,3.7,7.32,.96,7.4,.36,galleryWalnut)
    box(-29.0,3.7,11.08,.96,7.4,.36,galleryWalnut)
    box(-28.56,3.7,7.32,.14,7.4,.42,galleryBrass)
    box(-28.56,3.7,11.08,.14,7.4,.42,galleryBrass)
    box(-28.56,7.36,9.2,.16,.18,4.1,galleryBrass)
    box(-29.0,4.88,9.2,.96,.18,3.6,galleryOak)
    box(-29.0,4.76,9.2,.44,.04,3.2,galleryShoji)
    galleryPlaque('12  ·  '+byId.photo.code,byId.photo.title,-28.36,6.35,9.2,3.45,1.02,half)
    box(-29.0,.012,9.2,1.1,.008,3.5,galleryBrass)
    // Flush dark-gunmetal parapet seal over East Wing doorway (eliminates pale floating slab opposite 12.8m terrace)
    box(16,11.75,9,.96,1.5,8.2,frame)

    // Overhead structural steel trusses & clean recessed warm architectural light strips
    function truss(x:number,z:number,y:number,length:number,yaw:number) {
        const c=Math.cos(yaw),s=Math.sin(yaw)
        for(const h of [y,y+1.24])box(x,h,z,length,.22,.4,beam,yaw)
        const count=Math.ceil(length/2.2),step=length/count
        for(let i=0;i<count;i++){
            const offset=-length/2+(i+.5)*step
            box(x+c*offset,y+.61,z-s*offset,Math.hypot(step,1.2),.12,.18,light,yaw,(i%2?1:-1)*Math.atan2(1.2,step))
        }
    }
    for(const [x,z,w,d,h] of [
        [0,-11.5,32,25,23],[-29,-11,26,26,14],[27,-11,22,26,11],
        [0,7.5,32,13,13],[0,23,32,18,12],
        [27,17,22,30,11],[-29,17,26,30,11]
    ]){
        const isWing=(x===27&&z===17)||(x===-29&&z===17)
        if(!isWing){
            for(const t of [-.46,0,.46])truss(x,z+d*t,h-1.35,w,0)
        }else if(x===27){
            for(const t of [-.46,0,.46])truss(x,z+d*t,h-1.35,w,0)
        }else {
            // SW Wing: skip heavy steel trusses over Hall 12 (X in [-42,-29], Z in [2,17]) so sunny sky ceiling stays pure!
            truss(-22.5,9.5,h-1.35,13,0)
            for(const tz of [18.5,24.5,30.5])truss(-29,tz,h-1.35,26,0)
        }
        // Outer roof deck sits in 'shell' (castShadow=false) so skylight sun streams through trusses cleanly.
        scopeId='shell'
        for(let a=-w/2+1;a<w/2;a+=2.4){
            box(x+a,h+.35,z,2.32,.26,d,beam)
        }
        scopeId='hull'
        // Clean slim linear skylight coffers in main bays; omit in SE/SW wings where bespoke ceilings live.
        if(!isWing){
            for(const sign of [-1,1]){
                const xx=x+w*.32*sign
                box(xx,h-1.56,z,.42,.26,d,beam)
                box(xx,h-1.71,z,.14,.05,d*.84,white)
            }
        }
    }
    for(const side of [-1,1]){
        // Sealed stepped clerestory roof parapet along X = ±16 across the full Z ∈ [-24, +1] atrium span
        // (eliminates roof gaps and floating eave artifacts seen from the 12.8m observation terrace).
        const edge=side*16
        box(edge,11.75,-11.5,1.06,1.5,25.2,frame)
        box(edge,12.52,-11.5,.96,.07,25.0,brass)
        box(edge,22.24,-11.5,1.1,1.9,25.2,frame)
        for(const z of [-21,-17,-13.45,-10,-6.55,-3,1]){
            box(edge,16.8,z,.58,10.2,.34,frame)
            box(edge-side*.32,16.8,z,.08,10.2,.12,pilaster)
        }
        for(const z of [-3,1])box(edge,6.14,z,.76,12.28,.74,pilaster)
        const x=side*11.3
        truss(x,-11,19.6,25,half)
        box(x,19.53,-11,.66,.26,25,brass)
        for(const z of side<0?[-18]:[-18,-4.8]) {
            box(x,18.8,z,1.1,1.0,1.4,beam)
            for(const k of [-1,1])box(x+k*.22,16.2,z,.035,4.1,.035,light)
            box(x,14.1,z,.7,.42,.54,brass)
        }
        // Sculpted 45-deg chamfered octagonal aerospace servicing towers flanking Freedom Gundam
        // (wide beveled armor plinth + chamfered titanium core + elevation gauge light slots + corbel-braced decks).
        scopeId='tower'+side
        const a=side*9.9
        // Heavy 45-deg chamfered armor base plinth + soft grounded deck AO contact disc
        beveledColumn(3.3,3.95,1.05,.46,.045,beam,a,.525,-17,true)
        beveledColumn(2.85,3.5,.28,.4,.03,brass,a,1.16,-17,false)
        staticPool(a,.01,-17,5.4,6.2,'#000000',.56)
        // Main sculpted octagonal beveled titanium-silver servicing tower shaft
        beveledColumn(2.38,3.12,18.7,.38,.05,pilaster,a,10.65,-17,true)
        // Recessed anodized vertical shadow channel + twin vertical warm elevation calibration light slots
        box(a,10.6,-15.42,1.1,18.2,.14,beam)
        for(const k of [-1,1]){
            box(a+k*.74,10.6,-15.36,.07,18.4,.09,brass)
            box(a+k*1.04,10.6,-15.56,.09,18.5,.12,light)
            box(a-side*1.16,10.4,-17+k*.48,.11,18.4,.09,beam)
            // Fine segmented vertical elevation gauge micro-slots illuminating the mid-tower dark face
            for(let gy=4.6;gy<=14.6;gy+=1.65){
                box(a+k*.34,gy,-15.33,.024,1.05,.028,gaugeGlow)
            }
            // Inner-facing warm hangar calibration strip pointing toward Freedom Gundam's silhouette
            box(a-side*1.21,10.2,-17+k*.88,.026,16.2,.038,hangarBeacon)
        }
        // Crown gantry status beacon light bar
        box(a,19.72,-15.48,1.9,.06,.12,white)
        for(let y=1.3;y<19.4;y+=.52)box(a-side*1.2,y,-17,.07,.038,.96,light)
        // Three cantilevered beveled service decks with 45-deg structural corbel gussets underneath
        for(const y of [3.8,8.8,15.5]){
            const recessed=side<0 && y>12
            const px=recessed?a-.32:a, pw=recessed?2.9:3.5
            beveledColumn(pw,4.36,.24,.24,.03,beam,px,y,-17,true)
            box(px,y-.11,-14.8,pw-.3,.07,.08,brass)
            box(px,y-.03,-14.77,pw-.52,.022,.03,hangarBeacon)
            // 45-deg underside structural corbel brackets connecting platform smoothly into tower body
            for(const k of [-1,1])box(px+k*(pw*.32),y-.44,-15.18,.16,.72,.68,beam,0,0,.68)
            box(px,y+.98,-14.86,pw-.36,.032,.038,light)
            for(let i=-2;i<=2;i++)box(px+i*(pw*.22),y+.49,-14.86,.036,.94,.036,light)
        }
        scopeId='hull'
    }
    box(0,22.35,1,32,1.5,1,frame)
    // Dark brushed gunmetal lobby transition girder (eliminates pale blue flat beam on 12.8m balcony right).
    box(0,13.5,1,32,.92,.8,frame)
    box(0,13.06,1,32,.08,.86,beam)
    box(0,13.94,1,32,.05,.86,brass)
    for(let x=-16;x<=16;x+=4)box(x,17.8,1,.34,8.7,.56,frame)
    // Wide architectural soffit beam closing the transition to the south galleries.
    box(0,12,14,32,1.88,.62,frame)

    // Panoramic west-side frameless glass lift and 12.8m cantilevered observation terrace.
    // Guide rails live ONLY on the west wall side (x = lx - 1.38) so the east/Gundam viewing side
    // has ZERO foreground columns or rails obstructing Freedom Gundam.
    function glassPane(x:number,y:number,z:number,w:number,h:number,yaw=0){
        const pane=new T.Mesh(plane,glassMat)
        pane.position.set(x,y,z);pane.scale.set(w,h,1);pane.rotation.y=yaw
        pane.renderOrder=4
        resolveScope(x,z).root.add(pane)
        return pane
    }
    scopeId='tower-1'
    const {x:lx,z:lz,top,end}=lift
    const eastRail=lx+1.35, westRail=lx-1.35
    const deckX=lx, deckW=eastRail-westRail+.06
    const shaftBack=lz-1.48
    // Brushed titanium vertical guide rails tucked strictly on the west side (never blocking the east Gundam view).
    for(const zOff of [-1.1,1.1]){
        box(westRail-.08,top*.5+1.1,lz+zOff,.16,top+2.6,.18,beam)
        box(westRail+.01,top*.5+1.1,lz+zOff,.035,top+2.6,.045,brass)
    }
    // Cantilevered structural tie-beams anchoring the 12.8m terrace into the west clerestory wall (x = -16).
    if(lx<-11.5){
        const span=Math.max(.6,(westRail-(-15.7)))
        const midX=(westRail+(-15.7))*.5
        for(const bz of [shaftBack,end-.15]){
            box(midX,top-.15,bz,span,.24,.22,beam)
            box(midX,top-.28,bz,span,.04,.16,brass)
        }
    }
    // Refined architectural glass-and-bronze lift stele tucked beside the left entry column (never blocks lift doorway!).
    const steleX=westRail-.52, steleZ=lz+1.52
    box(steleX,1.0,steleZ,.07,2.0,.07,beam)
    museumPlaque('OBSERVATION LIFT  ·  +12.8 M','观景升降梯',steleX,1.88,steleZ+.06,1.72,.60,.26)
    const landing=lz+1.42,length=Math.max(.8,end-landing),middle=(end+landing)/2
    box(deckX,top-.13,middle,deckW,.24,length,plate)
    box(deckX,top-.28,middle,deckW-.14,.07,length,beam)
    for(const railX of [westRail,eastRail]){
        box(railX,top-.13,middle,.08,.28,length,beam)
        box(railX,top+.04,middle,.055,.08,length,beam)
        box(railX,top+.04,middle,.062,.02,length,brass)
        // Frameless laminated glass balustrade + crisp ice-blue edge trim + brushed titanium handrail at +1.02m.
        box(railX,top+1.02,middle,.028,.028,length,light)
        box(railX,top+.995,middle,.016,.012,length,dockBeacon)
        glassPane(railX,top+.545,middle,length-.04,.91,half)
    }
    // South overlook frameless glass balustrade.
    box(deckX,top+.04,end,deckW,.08,.055,beam)
    box(deckX,top+1.02,end,deckW-.06,.028,.028,light)
    box(deckX,top+.995,end,deckW-.08,.012,.016,dockBeacon)
    glassPane(deckX,top+.545,end,deckW-.08,.91,0)
    // Single slender brushed-steel tension rod on the west outer corner only (keeps east Gundam panorama 100% open).
    box(westRail,top+3.65,end-.06,.028,7.15,.028,light)
    box(westRail,top+7.1,end-.06,.1,.18,.12,brass)

    scopeId='lift'
    const car=section('lift').root
    box(deckX,-.09,lz,deckW,.22,2.84,plate)
    box(deckX,.035,lz,deckW-.2,.014,2.64,wood)
    // High-contrast yellow-and-black perimeter safety border ("黄线") on lift car floor matching HUD prompt!
    const liftSafetyTex=canvasMap(T,512,512,c=>{
        c.clearRect(0,0,512,512)
        const bw=26
        c.fillStyle='#f6c23e'
        c.fillRect(0,0,512,bw);c.fillRect(0,512-bw,512,bw)
        c.fillRect(0,0,bw,512);c.fillRect(512-bw,0,bw,512)
        // Crisp diagonal black hazard chevrons along the yellow border
        c.fillStyle='#191e26'
        for(let i=-512;i<1024;i+=44){
            c.beginPath();c.moveTo(i,0);c.lineTo(i+18,0);c.lineTo(i+18-bw,bw);c.lineTo(i-bw,bw);c.closePath();c.fill()
            c.beginPath();c.moveTo(i,512-bw);c.lineTo(i+18,512-bw);c.lineTo(i+18-bw,512);c.lineTo(i-bw,512);c.closePath();c.fill()
            c.beginPath();c.moveTo(0,i);c.lineTo(0,i+18);c.lineTo(bw,i+18-bw);c.lineTo(bw,i-bw);c.closePath();c.fill()
            c.beginPath();c.moveTo(512-bw,i);c.lineTo(512-bw,i+18);c.lineTo(512,i+18-bw);c.lineTo(512,i-bw);c.closePath();c.fill()
        }
        c.strokeStyle='#ffd966';c.lineWidth=4
        c.strokeRect(bw+3,bw+3,512-(bw+3)*2,512-(bw+3)*2)
    })
    const liftSafetyMesh=new T.Mesh(
        new T.PlaneGeometry(deckW-.24,2.56),
        new T.MeshBasicMaterial({map:liftSafetyTex,transparent:true,depthWrite:false,toneMapped:true})
    )
    liftSafetyMesh.rotation.x=-Math.PI/2
    liftSafetyMesh.position.set(deckX,.046,lz)
    car.add(liftSafetyMesh)
    for(const railX of [westRail,eastRail]){
        box(railX,.05,lz,.06,.1,2.8,beam)
        box(railX,.09,lz,.066,.02,2.78,brass)
        box(railX,1.02,lz,.028,.028,2.78,light)
        box(railX,.995,lz,.016,.012,2.74,dockBeacon)
        glassPane(railX,.555,lz,2.72,.9,half)
    }
    box(deckX,.05,lz-1.36,deckW-.06,.1,.06,beam)
    box(deckX,1.02,lz-1.36,deckW-.06,.028,.028,light)
    box(deckX,.995,lz-1.36,deckW-.08,.012,.016,dockBeacon)
    glassPane(deckX,.555,lz-1.36,deckW-.1,.9,0)
    // Subtle recessed brass threshold bars on lift deck.
    for(const sign of [-1,1])box(deckX,.048,lz+sign*1.33,deckW-.24,.014,.055,brass)
    scopeId='hull'
    for(let i=0;i<3;i++)box(lx,.012,lz+1.72+i*.46,1.3,.008,.05,brass)
    // =========================================================================
    // ORBITAL ARCHIVE STATION ("作品档案") — x ∈ [-3.15, 3.15], z ∈ [12.55, 13.85]
    // Sculpted beveled reception console, 3 aerospace touch terminals, turned brass reading lamp,
    // hardcover archival volumes, and recessed tri-bay matte gallery alcove wall (zero specular glare).
    // Pinned to 'archiveDesk' so it stays hidden behind the fixed opening camera (zero Frame-1 shader/shadow tax!).
    // =========================================================================
    scopeId='archiveDesk'
    const {x:ax,z:az}=library
    const deskZ=az-.28 // z = 13.24, stays inside service [0, 13.52, 6.3, 1.45] & clears environment rug (z <= 12.15)
    // 1) Multi-step 45-deg beveled titanium + champagne gold + oiled walnut archive desk
    beveledColumn(5.94,1.12,.16,.18,.025,beam,ax,.08,deskZ,true)
    box(ax,.05,deskZ-.57,5.4,.032,.04,white) // Subtle warm toe-kick indirect glow
    beveledColumn(6.12,1.22,.82,.22,.035,pilaster,ax,.57,deskZ,true)
    for(const rx of [-1.85,0,1.85])box(ax+rx,.57,deskZ-.62,.055,.78,.04,dark)
    beveledColumn(6.18,1.28,.055,.22,.015,brass,ax,1.0,deskZ,false)
    beveledColumn(6.24,1.38,.09,.24,.022,wood,ax,1.075,deskZ-.02,true)
    box(ax,1.03,deskZ-.7,5.88,.025,.035,brass)
    staticPool(ax,.009,deskZ-.08,7.1,2.35,'#000000',.54)
    // Refined champagne-bronze crest plaque mounted flush on the desk front fascia (never blocks the center terminal)
    museumPlaque('ARCHIVE  ·  '+String(posts.length).padStart(2,'0')+' ARTICLES','作品档案',ax,.74,deskZ-.65,.98,.26,Math.PI,0)

    // 2) Three tilted embedded aerospace touch retrieval terminals (main center + angled wing consoles)
    function archiveTerminal(tx:number,tz:number,w:number,h:number,yaw:number,mode:'index'|'map'|'stats'){
        const tilt=-.56
        // Beveled gunmetal wedge stand + beveled screen bezel
        beveledSlab(w+.14,h+.12,.07,.04,.018,frame,tx,1.29,tz,yaw,tilt,false)
        box(tx,1.16,tz+.06,w*.56,.11,.14,beam,yaw)
        const scrMap=lazyCanvasMap('archiveDesk',512,320,c=>{
            const bg=c.createLinearGradient(0,0,0,320)
            bg.addColorStop(0,'#131c28');bg.addColorStop(1,'#0d141e')
            c.fillStyle=bg;c.fillRect(0,0,512,320)
            c.strokeStyle='rgba(216,184,132,.48)';c.lineWidth=2
            c.strokeRect(10,10,492,300)
            c.fillStyle='rgba(216,184,132,.14)';c.fillRect(10,10,492,38)
            c.fillStyle='#dfc292';c.font='600 15px monospace';c.textAlign='left';c.textBaseline='middle'
            const header=mode==='index'?`ORBITAL ARCHIVE  //  ${posts.length} ARTICLES INDEX`:mode==='map'?`SECTOR GRAPH  //  01–${String(rooms.length).padStart(2,'0')} HALLS`:'ARCHIVE TELEMETRY  //  CATALOG'
            c.fillText(header,24,29)
            if(mode==='index'){
                const items=[['01','自由高达 · 机甲工坊'],['02','自然选择号 · 深空船坞'],['04','Mimir · 研究中枢'],['05','Apollo IE · 赛车影棚'],['07','Mytime · 专注工作台'],['12','时光相册 · 次元画廊']]
                items.forEach(([num,lbl],idx)=>{
                    const col=idx%2, row=Math.floor(idx/2)
                    const rx=24+col*236, ry=64+row*76
                    c.fillStyle=idx===0?'rgba(216,184,132,.18)':'rgba(148,176,204,.08)'
                    c.fillRect(rx,ry,224,62)
                    c.strokeStyle=idx===0?'rgba(216,184,132,.65)':'rgba(148,176,204,.24)'
                    c.lineWidth=1.2;c.strokeRect(rx,ry,224,62)
                    c.fillStyle='#dfc292';c.font='700 16px monospace';c.fillText(num,rx+12,ry+22)
                    c.fillStyle='#e6edf5';c.font='500 15px "Microsoft YaHei",sans-serif';c.fillText(lbl,rx+42,ry+22)
                    c.fillStyle='rgba(156,182,208,.55)';c.fillRect(rx+12,ry+42,146,5)
                })
            }else if(mode==='map'){
                c.strokeStyle='rgba(128,196,240,.28)';c.lineWidth=1.2
                for(let r=42;r<=112;r+=35){c.beginPath();c.arc(256,182,r,0,Math.PI*2);c.stroke()}
                const pts=[[120,120],[256,96],[390,128],[172,226],[344,232],[256,182],[196,154],[318,162]]
                c.strokeStyle='rgba(216,184,132,.42)';c.beginPath()
                for(let i=0;i<pts.length;i++){c.moveTo(256,182);c.lineTo(pts[i][0],pts[i][1])}
                c.stroke()
                pts.forEach(([px,py],i)=>{
                    c.fillStyle=i%2?'#dfc292':'#82d4ff'
                    c.beginPath();c.arc(px,py,i===5?7:4.5,0,Math.PI*2);c.fill()
                })
            }else {
                const cats=[['3D / HARDWARE',.86,'#dfc292'],['AI / SYSTEMS',.74,'#82d4ff'],['VISUAL / ESSAYS',.62,'#a7e6cf']]
                cats.forEach(([lbl,ratio,col],i)=>{
                    const y=84+i*72
                    c.fillStyle='#d8e4f0';c.font='600 14px monospace';c.fillText(lbl as string,28,y)
                    c.fillStyle='rgba(140,168,196,.14)';c.fillRect(28,y+16,456,16)
                    c.fillStyle=col as string;c.fillRect(28,y+16,456*(ratio as number),16)
                })
            }
        })
        const sm=new T.Mesh(plane,new T.MeshBasicMaterial({map:scrMap,toneMapped:true}))
        const s=Math.sin(yaw),co=Math.cos(yaw), off=.041
        sm.position.set(tx+s*Math.cos(tilt)*off,1.29+Math.sin(-tilt)*off,tz+co*Math.cos(tilt)*off)
        sm.scale.set(w,h,1);sm.rotation.set(tilt,yaw,0,'YXZ')
        resolveScope(tx,tz).root.add(sm)
    }
    archiveTerminal(ax,deskZ+.06,1.08,.54,Math.PI,'index')
    archiveTerminal(ax-1.22,deskZ+.14,.76,.44,Math.PI-.24,'map')
    archiveTerminal(ax+1.22,deskZ+.14,.76,.44,Math.PI+.24,'stats')

    // 3) Sculptural architectural champagne-bronze & titanium desk lamp on the left side (zero extra PointLight)
    const lampX=ax-2.46, lampZ=deskZ+.02
    const lampBaseGeo=new T.LatheGeometry([
        new T.Vector2(.18,0),new T.Vector2(.17,.025),new T.Vector2(.14,.055),new T.Vector2(.05,.075),new T.Vector2(0,.075)
    ],36)
    const lampBase=new T.Mesh(lampBaseGeo,brass)
    lampBase.position.set(lampX,1.12,lampZ);lampBase.castShadow=false;lampBase.receiveShadow=true
    resolveScope(lampX,lampZ).root.add(lampBase)
    box(lampX,1.38,lampZ+.03,.032,.5,.032,beam,0,0,-.14)
    box(lampX+.09,1.67,lampZ-.05,.028,.34,.028,light,0,-.42,.38)
    beveledSlab(.56,.075,.16,.02,.015,frame,lampX+.22,1.76,lampZ-.12,Math.PI-.18,0,false)
    box(lampX+.22,1.718,lampZ-.12,.48,.018,.1,white,Math.PI-.18)

    // 4) Standing hardcover archival volumes, bronze bookends, and index card tray on the right side (batched with instanceColor!)
    const bookPalette=['#2d3e52','#5c636c','#523c2f','#3a4859','#583539']
    const bookSpecs=[
        {x:2.12,h:.34,w:.058,d:.24,c:0},{x:2.19,h:.38,w:.062,d:.25,c:1},{x:2.26,h:.31,w:.052,d:.23,c:2},
        {x:2.33,h:.36,w:.064,d:.25,c:3},{x:2.40,h:.33,w:.056,d:.24,c:4},{x:2.47,h:.37,w:.06,d:.25,c:0},{x:2.55,h:.30,w:.054,d:.23,c:1}
    ]
    for(const bk of bookSpecs){
        boxColor(ax+bk.x,1.12+bk.h*.5,deskZ+.08,bk.w,bk.h,bk.d,bookBaseMat,bookPalette[bk.c])
        box(ax+bk.x,1.12+bk.h*.76,deskZ+.08-bk.d*.5-.004,bk.w*.82,.018,.008,brass)
        box(ax+bk.x,1.12+bk.h*.24,deskZ+.08-bk.d*.5-.004,bk.w*.82,.012,.008,brass)
    }
    for(const bex of [2.04,2.63]){
        box(ax+bex,1.24,deskZ+.08,.02,.24,.22,brass)
        box(ax+bex+(bex<2.3?-.05:.05),1.13,deskZ+.08,.12,.02,.22,brass)
    }
    // Beveled archival index card tray beside the books
    beveledColumn(.34,.22,.075,.03,.012,frame,ax+1.82,1.158,deskZ-.22,false)
    for(let t=0;t<4;t++)box(ax+1.82,1.205,deskZ-.28+t*.04,.27,.04,.008,t===1?brass:light)

    // 5) Recessed Tri-Bay Orbital Archive Alcove Back Wall (proud of bulkhead center pilaster at z=13.58)
    // Matte architectural slate backing at z=13.54 completely conceals the rear wall rib & eliminates glare.
    box(ax,2.94,13.54,5.58,3.66,.08,archiveMatte)
    box(ax,4.78,13.46,5.66,.12,.22,pilaster)
    box(ax,4.71,13.42,5.6,.032,.18,brass)
    // Outer two full-height pilasters (y=1.12..4.76); inner two dividers stop cleanly at y=3.50 below the header plaque.
    for(const px of [-2.74,2.74]){
        beveledColumn(.16,.24,3.66,.03,.018,pilaster,ax+px,2.94,13.46,false)
        box(ax+px,2.94,13.34,.03,3.54,.03,brass)
    }
    for(const px of [-1.08,1.08]){
        beveledColumn(.14,.22,2.38,.03,.016,pilaster,ax+px,2.31,13.46,false)
        box(ax+px,2.31,13.35,.026,2.28,.028,brass)
    }
    // Horizontal divider transom separating the 3 lower bays from the upper header zone (y=3.50)
    box(ax,3.5,13.46,5.42,.08,.18,pilaster)
    box(ax,3.45,13.38,5.38,.022,.04,brass)
    // Upper architectural header plaque sits cleanly above y=3.50 & proud of z=13.54 (ZERO rib clipping!)
    museumPlaque('BEITIAN  ·  ARCHIVE  ·  '+String(posts.length).padStart(2,'0')+' ARTICLES','作品档案',ax,4.12,13.42,3.45,.88,Math.PI)

    // Center bay: 14-Halls Orbital Star-Chart Index Wall Plate (low-glare toneMapped:true)
    const matrixMap=lazyCanvasMap('archiveDesk',1024,640,c=>{
        const bg=c.createLinearGradient(0,0,0,640)
        bg.addColorStop(0,'#1b2330');bg.addColorStop(1,'#141b25')
        c.fillStyle=bg;c.fillRect(0,0,1024,640)
        c.strokeStyle='rgba(216,184,132,.42)';c.lineWidth=2
        c.strokeRect(18,18,988,604)
        // Subtle orbital meridian lines behind the 14-hall index cards
        c.strokeStyle='rgba(130,178,220,.14)';c.lineWidth=1.2
        c.beginPath();c.ellipse(512,328,420,210,0,0,Math.PI*2);c.stroke()
        c.beginPath();c.ellipse(512,328,280,140,0,0,Math.PI*2);c.stroke()
        c.fillStyle='#dfc292';c.font='600 20px monospace';c.textAlign='left';c.textBaseline='middle'
        c.fillText(`CATALOG MATRIX  //  ${rooms.length} EXHIBITS · ${posts.length} ARTICLES · 01 — ${String(rooms.length).padStart(2,'0')}`,42,54)
        const cols=4, rows=4
        for(let i=0;i<Math.min(16,rooms.length);i++){
            const r=rooms[i]
            const col=i%cols, row=Math.floor(i/cols)
            const cx=42+col*240, cy=92+row*126
            const hasArticle=!!r.article && r.article!=='none'
            c.fillStyle=hasArticle?'rgba(216,184,132,.09)':'rgba(120,146,174,.05)'
            c.fillRect(cx,cy,222,106)
            c.strokeStyle=hasArticle?'rgba(216,184,132,.36)':'rgba(120,146,174,.18)'
            c.lineWidth=1.2;c.strokeRect(cx,cy,222,106)
            c.fillStyle=r.accent||'#dfc292';c.fillRect(cx,cy,5,106)
            c.fillStyle='#dfc292';c.font='700 20px monospace';c.fillText(r.number,cx+18,cy+30)
            c.fillStyle='#dce6f2';c.font='500 18px "Microsoft YaHei",sans-serif';c.fillText(r.title,cx+56,cy+30,152)
            c.fillStyle='rgba(176,196,216,.7)';c.font='500 13px monospace';c.fillText(r.code,cx+18,cy+66,188)
            c.fillStyle='rgba(216,184,132,.35)';c.fillRect(cx+18,cy+86,120,3)
        }
    })
    box(ax,3.34,13.45,1.94,.026,.08,white) // Soft concealed top gallery cove strip
    box(ax,2.34,13.49,1.98,1.3,.06,frame)
    const matrixMesh=new T.Mesh(plane,new T.MeshBasicMaterial({map:matrixMap,toneMapped:true}))
    matrixMesh.position.set(ax,2.34,13.45);matrixMesh.scale.set(1.9,1.22,1);matrixMesh.rotation.y=Math.PI
    resolveScope(ax,13.45).root.add(matrixMesh)

    // Left & right alcove bays: 3 tiers of recessed oiled-walnut library shelves with curated archival slipcases
    for(const side of [-1,1]){
        const bx=ax+side*1.91
        for(let tier=0;tier<3;tier++){
            const sy=1.62+tier*.64
            box(bx,sy,13.43,1.5,.044,.26,wood)
            box(bx,sy-.008,13.3,1.5,.018,.022,brass)
            box(bx,sy-.026,13.39,1.34,.014,.03,white) // Concealed warm shelf under-glow
            // Curated groups of vertical hardcover archival boxes & horizontal folio cases
            for(let j=0;j<5;j++){
                const ox=(j-2)*.26+(tier%2?.04:-.04)
                const bh=.28+((j*3+tier)%3)*.06
                boxColor(bx+ox,sy+.022+bh*.5,13.45,.12,bh,.2,bookBaseMat,bookPalette[(j+tier+(side>0?2:0))%bookPalette.length])
                box(bx+ox,sy+.022+bh*.72,13.345,.095,.018,.01,brass)
            }
        }
    }
    scopeId='hull'
    // Sculpted beveled aerospace titanium + champagne gold + walnut low piers (matching plan.ts cargo footprints).
    for(const [x,z,w,d] of cargo){
        beveledColumn(w*.94,d*.94,.54,.2,.032,pilaster,x,.27,z,true)
        beveledColumn(w*.98,d*.98,.06,.22,.016,brass,x,.56,z,false)
        beveledColumn(w*.9,d*.9,.09,.18,.02,wood,x,.63,z,false)
        staticPool(x,.009,z,w*1.85,d*1.85,'#000000',.56)
    }

    const plinthHeights:Record<string,number>={
        freedom:.29,models:.085,mimir:.47,arms:.15,whale:.26,mytime:.26,
        news:.26,tracking:.26,paper:.26,ledger:.26,photo:.26,essay:.26,homepage:.26
    }
    for(const [id,h] of Object.entries(plinthHeights)){
        const p=stations[id]
        if(!p)continue
        const style=id==='models'?'studio':id==='whale'?'pelagic':id==='photo'?'gallery':'standard'
        const prevScope=scopeId
        if(id==='photo')scopeId='anime12'
        plinth(p.x,p.z,p.radius,h,colors[id],style)
        scopeId=prevScope
    }
    // Minimal champagne-bronze architectural floor inlays (letting honed granite breathe cleanly).
    for(const side of [-1,1]) {
        const x=side*2.32
        box(x,.009,6.5,.045,.006,13.6,brass)
        // Refined low architectural perimeter plinth lamps.
        for(const z of [10,2,-6,-14]){
            box(side*14.7,.06,z,.38,.12,1.0,beam)
            box(side*14.7,.126,z,.12,.024,.82,white)
        }
    }
    // Refined architectural wall & suspended arrival-sightline plaques for independent halls.
    museumPlaque('05  ·  MOTOR GALLERY','赛车影棚',15.32,5.3,1,3.4,.96,-half)
    museumPlaque('07  ·  FOCUS LAB','专注工作台',-15.32,5.3,6.5,3.4,.96,half)
    museumPlaque('08  ·  '+byId.news.code,byId.news.title,21.5,6.4,2.48,3.6,1.0,0)
    // 09 tracking & 13 essay: suspended ceiling-hung hall plaques directly in the arrival sightline!
    for(const [sx,id] of [[32.5,'tracking'],[-22.5,'essay']] as const){
        const rm=byId[id]
        museumPlaque(rm.number+'  ·  '+rm.code,rm.title,sx,6.15,14.55,3.4,.92,Math.PI)
        for(const rx of [-1.25,1.25])box(sx+rx,8.25,14.55,.035,3.2,.035,light)
    }
    museumPlaque('09  ·  '+byId.tracking.code,byId.tracking.title,37.28,6.2,9.5,3.6,1.0,-half)
    museumPlaque('10  ·  '+byId.paper.code,byId.paper.title,21.5,6.2,31.38,3.6,1.0,Math.PI)
    museumPlaque('11  ·  '+byId.ledger.code,byId.ledger.title,32.5,6.2,31.38,3.6,1.0,Math.PI)
    museumPlaque('13  ·  '+byId.essay.code,byId.essay.title,-16.48,6.4,9.5,3.6,1.0,-half)
    museumPlaque('14  ·  '+byId.homepage.code,byId.homepage.title,-29.0,6.6,31.38,4.6,1.16,Math.PI)

    // =========================================================================
    // HALL 12 (photo · 次元画廊 · 时光相册) — SEALED COFFERED TOKYO TWILIGHT-INDIGO ACG MUSEUM
    // Sealed opaque coffered ceiling at y = 4.95m (ZERO starfield leak, ZERO top-right white gap!),
    // narrowed 4.6m Japanese oak & shoji foyer screen sealed to ceiling, ZERO pink, ZERO Z-fighting!
    // =========================================================================
    scopeId='anime12'
    const animeRoot=section('anime12').root
    // 1) Seamless matte twilight-indigo interior gallery walls (sealed cleanly to y = 5.05m ceiling!)
    // North Main Curated Wall (front face Z = 2.52, X ∈ [-41.54, -29.46])
    box(-35.5,2.52,2.46,12.24,5.08,.12,galleryIndigo)
    box(-35.5,.59,2.54,12.24,1.18,.06,galleryOak)
    box(-35.5,1.20,2.56,12.16,.045,.06,galleryBrass)
    box(-35.5,4.90,2.54,12.24,.18,.12,galleryWalnut)
    box(-35.5,4.78,2.56,12.16,.028,.04,galleryAccentGlow)
    // West Promenade Curated Wall (front face X = -41.48, Z ∈ [2.46, 16.54])
    box(-41.54,2.52,9.5,.12,5.08,14.24,galleryIndigo)
    box(-41.46,.59,9.5,.06,1.18,14.24,galleryOak)
    box(-41.44,1.20,9.5,.06,.045,14.16,galleryBrass)
    box(-41.46,4.90,9.5,.12,.18,14.24,galleryWalnut)
    box(-41.43,4.78,9.5,.04,.028,14.16,galleryAccentGlow)
    // South Closed Feature Wall (front face Z = 16.48, X ∈ [-41.54, -29.46]) — calm warm-oak louvers (no clipped plaque!)
    box(-35.5,2.52,16.54,12.24,5.08,.12,galleryIndigo)
    box(-35.5,.59,16.46,12.24,1.18,.06,galleryOak)
    box(-35.5,1.20,16.44,12.16,.045,.06,galleryBrass)
    box(-35.5,4.90,16.46,12.24,.18,.12,galleryWalnut)
    box(-35.5,4.78,16.43,12.16,.028,.04,galleryAccentGlow)
    for(let i=-5;i<=5;i++){
        box(-35.5+i*.96,3.04,16.43,.14,3.55,.10,galleryOak)
        box(-35.5+i*.96,3.04,16.37,.022,3.45,.02,galleryBrass)
    }
    // East Wall (front face X = -29.52, single transition portal at Z ∈ [7.4, 11.0], width 3.6m)
    for(const [ez,el] of [[4.93,4.94],[13.77,5.54]] as const){
        box(-29.46,2.52,ez,.12,5.08,el,galleryIndigo)
        box(-29.54,.59,ez,.06,1.18,el,galleryOak)
        box(-29.56,1.20,ez,.06,.045,el-.06,galleryBrass)
        box(-29.54,4.90,ez,.12,.18,el,galleryWalnut)
    }
    // Warm oak wainscoting vertical rib rhythm along all lower walls (y = 0..1.18m)
    for(let x=-41.0;x<=-30.0;x+=.55){
        box(x,.59,2.58,.045,1.14,.04,galleryWalnut)
        box(x,.59,16.42,.045,1.14,.04,galleryWalnut)
    }
    for(let z=3.0;z<=16.0;z+=.55){
        box(-41.42,.59,z,.04,1.14,.045,galleryWalnut)
        if(z<7.1||z>11.3)box(-29.58,.59,z,.04,1.14,.045,galleryWalnut)
    }
    // Warm oak architectural corner pilasters (sealed to y = 4.96m ceiling)
    for(const [lx,lz] of [[-41.40,2.60],[-29.60,2.60],[-41.40,16.40],[-29.60,16.40]] as const){
        box(lx,2.48,lz,.26,4.96,.26,galleryWalnut)
        box(lx+(lx<-35?.14:-.14),2.48,lz+(lz<9?.14:-.14),.03,4.86,.03,galleryBrass)
    }

    // 2) Japanese Warm-Oak & Frosted Warm-Washi Shoji Foyer Screen (X = -31.45, Z ∈ [7.2, 11.8], width 4.6m)
    // Narrowed to 4.6m for generous north/south bypass walkways & sealed flush to y = 4.96m ceiling (ZERO top gaps!).
    beveledColumn(.40,4.56,.22,.05,.02,galleryWalnut,-31.45,.11,9.5,false)
    box(-31.45,.25,9.5,.42,.03,4.52,galleryBrass)
    // Solid twilight-indigo & warm-oak acoustic baffle core sealed right up to y = 4.96m
    box(-31.45,2.59,9.5,.24,4.74,4.48,galleryWalnut)
    box(-31.45,4.88,9.5,.38,.18,4.62,galleryOak)
    box(-31.45,4.76,9.5,.40,.03,4.58,galleryBrass)
    for(let sz=7.38;sz<=11.62;sz+=.30){
        box(-31.59,2.58,sz,.04,4.52,.052,galleryOak)
        box(-31.31,2.58,sz,.04,4.52,.052,galleryOak)
    }
    // Recessed frosted warm-washi shoji illuminated panels on both faces of the screen (center 3.1m)
    box(-31.58,2.55,9.5,.03,3.1,3.1,galleryShoji)
    box(-31.32,2.55,9.5,.03,3.1,3.1,galleryShoji)
    for(const ky of [1.45,2.20,2.95,3.70]){
        box(-31.60,ky,9.5,.045,.045,3.16,galleryWalnut)
        box(-31.30,ky,9.5,.045,.045,3.16,galleryWalnut)
    }
    // East vestibule welcome plaque facing visitors stepping in from Hall 13!
    galleryPlaque('WELCOME  ·  12 ACG GALLERY','次元画廊 · 请绕行入内',-31.26,2.55,9.5,2.35,.68,half)
    // Flush vestibule warm shoji ceiling diffuser sealed at y = 4.92m
    box(-30.48,4.90,9.5,1.94,.16,4.68,galleryWalnut)
    box(-30.48,4.80,9.5,1.42,.03,3.8,galleryShoji)

    // 3) Real PBR Satin-Varnished Walnut Parquet Gallery Floor (y = 0.009, Layer 1) + Celestial Compass Ring
    const galleryFloorMesh=new T.Mesh(
        new T.PlaneGeometry(12.2,14.2),
        galleryDeck
    )
    galleryFloorMesh.rotation.x=-Math.PI/2
    galleryFloorMesh.position.set(-35.5,.009,9.5)
    galleryFloorMesh.receiveShadow=true
    galleryFloorMesh.layers.set(1)
    animeRoot.add(galleryFloorMesh)

    const galleryFloorCompass=lazyCanvasMap('photo',512,512,c=>{
        c.clearRect(0,0,512,512)
        c.strokeStyle='rgba(220,184,122,0.42)';c.lineWidth=2
        c.beginPath();c.arc(256,256,210,0,Math.PI*2);c.stroke()
        c.strokeStyle='rgba(124,216,255,0.28)';c.lineWidth=1.5
        c.setLineDash([14,12])
        c.beginPath();c.arc(256,256,232,0,Math.PI*2);c.stroke()
        c.setLineDash([])
        for(let i=0;i<12;i++){
            const a=i*Math.PI/6
            c.strokeStyle=i%3===0?'rgba(220,184,122,0.65)':'rgba(220,184,122,0.32)'
            c.lineWidth=i%3===0?2.2:1.2
            c.beginPath()
            c.moveTo(256+Math.cos(a)*200,256+Math.sin(a)*200)
            c.lineTo(256+Math.cos(a)*222,256+Math.sin(a)*222)
            c.stroke()
        }
    },true)
    const galleryCompassMesh=new T.Mesh(
        new T.PlaneGeometry(6.8,6.8),
        new T.MeshBasicMaterial({map:galleryFloorCompass,transparent:true,depthWrite:false,toneMapped:true})
    )
    galleryCompassMesh.rotation.x=-Math.PI/2
    galleryCompassMesh.position.set(-35.5,.013,9.5)
    galleryCompassMesh.layers.set(1)
    animeRoot.add(galleryCompassMesh)

    // 4) Sealed Opaque Warm-Oak Coffered Gallery Ceiling at y = 4.95m (ZERO starfield leak, ZERO blue seam!)
    box(-35.5,5.08,9.5,13.1,0.24,15.1,galleryIndigo)
    // Architectural 3x3 warm-oak coffer grid beams + recessed warm-white museum light coves
    for(const cx of [-39.5,-35.5,-31.5]){
        box(cx,4.90,9.5,.24,.18,14.2,galleryWalnut)
        box(cx,4.80,9.5,.06,.025,13.8,galleryBrass)
    }
    for(const cz of [4.8,9.5,14.2]){
        box(-35.5,4.90,cz,12.2,.18,.24,galleryWalnut)
        box(-35.5,4.80,cz,11.8,.025,.06,galleryBrass)
    }
    // Recessed indirect warm-white coffer light strips illuminating the gallery evenly without glare
    for(const cx of [-37.5,-33.5])for(const cz of [7.15,11.85]){
        box(cx,4.94,cz,2.4,.03,2.4,galleryWarmWash)
    }
    // Suspended ultra-slim warm-brass & accent-synced central museum luminaire halo at y = 4.74m
    const galleryOuterHalo=new T.Mesh(new T.TorusGeometry(2.85,.04,10,64),galleryBrass)
    galleryOuterHalo.rotation.x=Math.PI/2;galleryOuterHalo.position.set(-35.5,4.74,9.5)
    animeRoot.add(galleryOuterHalo)
    const galleryInnerHalo=new T.Mesh(new T.TorusGeometry(2.42,.028,10,64),galleryAccentGlow)
    galleryInnerHalo.rotation.x=Math.PI/2;galleryInnerHalo.position.set(-35.5,4.77,9.5)
    animeRoot.add(galleryInnerHalo)
    // Sleek architectural North frieze plaque centered right above the hero landscape frame!
    galleryPlaque('12  ·  ACG GALLERY  ·  按 V 切换 3 套画展','次元画廊 · 时光相册',-35.5,4.58,2.54,3.1,.44,0)

    // 5) Curated Museum-Grade 12-Frame Layout (Elevated North Row, Clean Single-Plane Mat, +0.025m Anti-Z-Fighting!)
    const pictureWashTex=lazyCanvasMap('photo',128,128,c=>{
        const g=c.createRadialGradient(64,26,6,64,58,64)
        g.addColorStop(0,'rgba(255,240,210,0.44)')
        g.addColorStop(.45,'rgba(255,232,196,0.18)')
        g.addColorStop(1,'rgba(255,224,180,0)')
        c.fillStyle=g;c.fillRect(0,0,128,128)
    },true)
    type AnimeFrameSlot={
        kind:'portrait'|'landscape'
        slotIndex:number
        x:number; y:number; z:number
        maxW:number; maxH:number
        yaw:number
        mesh?:any
    }
    const animeSlots:AnimeFrameSlot[]=[
        // North Main Curated Wall (Z = 2.54, facing +Z): elevated hero landscape + 4 strictly aligned portraits
        {kind:'landscape',slotIndex:0,x:-35.50,y:3.36,z:2.54,maxW:3.45,maxH:1.72,yaw:0},
        {kind:'portrait', slotIndex:0,x:-40.15,y:3.12,z:2.54,maxW:1.48,maxH:2.22,yaw:0},
        {kind:'portrait', slotIndex:1,x:-38.30,y:3.12,z:2.54,maxW:1.48,maxH:2.22,yaw:0},
        {kind:'portrait', slotIndex:2,x:-32.70,y:3.12,z:2.54,maxW:1.48,maxH:2.22,yaw:0},
        {kind:'portrait', slotIndex:3,x:-30.85,y:3.12,z:2.54,maxW:1.48,maxH:2.22,yaw:0},
        // West Promenade Curated Wall (X = -41.46, facing +X): 1 hero landscape + 4 strictly aligned portraits
        {kind:'landscape',slotIndex:1,x:-41.46,y:3.25,z:9.50,maxW:3.55,maxH:1.86,yaw:half},
        {kind:'portrait', slotIndex:4,x:-41.46,y:3.12,z:4.15,maxW:1.50,maxH:2.22,yaw:half},
        {kind:'portrait', slotIndex:5,x:-41.46,y:3.12,z:6.15,maxW:1.50,maxH:2.22,yaw:half},
        {kind:'portrait', slotIndex:6,x:-41.46,y:3.12,z:12.85,maxW:1.50,maxH:2.22,yaw:half},
        {kind:'portrait', slotIndex:7,x:-41.46,y:3.12,z:14.85,maxW:1.50,maxH:2.22,yaw:half},
        // East Flanking Warm-Oak Display Niches (X = -29.54, facing -X, strictly clear of Z ∈ [7.4, 11.0] foyer entry!)
        {kind:'portrait', slotIndex:8,x:-29.54,y:3.12,z:4.75,maxW:1.60,maxH:2.28,yaw:-half},
        {kind:'portrait', slotIndex:9,x:-29.54,y:3.12,z:14.15,maxW:1.60,maxH:2.28,yaw:-half}
    ]
    const animeTexCache=new Map<string,any>()
    function loadAnimeTex(rel:string, highPriority=false){
        let tex=animeTexCache.get(rel)
        if(!tex){
            const img=new Image()
            img.decoding='async'
            if(highPriority)(img as any).fetchPriority='high'
            tex=new T.Texture(img)
            tex.colorSpace=T.SRGBColorSpace
            tex.anisotropy=12
            img.onload=()=>{ tex.needsUpdate=true }
            img.onerror=()=>{
                if(animeTexCache.get(rel)===tex){
                    animeTexCache.delete(rel)
                    tex.dispose()
                }
            }
            img.src=file(base,rel)
            animeTexCache.set(rel,tex)
        }
        return tex
    }
    const pictureWashMat=new T.MeshBasicMaterial({
        map:pictureWashTex,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:true
    })
    const washInst=new T.InstancedMesh(plane,pictureWashMat,animeSlots.length)
    const matInst=new T.InstancedMesh(plane,galleryMat,animeSlots.length)
    animeSlots.forEach((slot,idx)=>{
        const s=Math.sin(slot.yaw), co=Math.cos(slot.yaw)
        const fw=slot.maxW+.22, fh=slot.maxH+.22
        // Soft downward warm picture-light wall-wash halo batched into 1 InstancedMesh (12 -> 1 DC)
        pos.position.set(slot.x+s*.006,slot.y+.22,slot.z+co*.006)
        pos.scale.set(fw*1.42,fh*1.38,1)
        pos.rotation.set(0,slot.yaw,0,'YXZ')
        pos.updateMatrix()
        washInst.setMatrixAt(idx,pos.matrix)
        // East niches get warm-oak recessed niche surrounds
        if(slot.slotIndex>=8){
            box(slot.x+s*.015,slot.y,slot.z+co*.015,fw+.38,fh+.38,.03,galleryOak,slot.yaw)
        }
        // Single matte dark-charcoal matboard plane batched into 1 InstancedMesh (12 -> 1 DC)
        pos.position.set(slot.x+s*.055,slot.y,slot.z+co*.055)
        pos.scale.set(fw,fh,1)
        pos.rotation.set(0,slot.yaw,0,'YXZ')
        pos.updateMatrix()
        matInst.setMatrixAt(idx,pos.matrix)
        // 4 outer slim walnut & brass frame rails surrounding the matboard
        box(slot.x+s*.058,slot.y+fh*.5+.025,slot.z+co*.058,fw+.10,.05,.045,galleryWalnut,slot.yaw)
        box(slot.x+s*.058,slot.y-fh*.5-.025,slot.z+co*.058,fw+.10,.05,.045,galleryWalnut,slot.yaw)
        box(slot.x+co*(-fw*.5-.025)+s*.058,slot.y,slot.z-s*(-fw*.5-.025)+co*.058,.05,fh+.10,.045,galleryWalnut,slot.yaw)
        box(slot.x+co*(fw*.5+.025)+s*.058,slot.y,slot.z-s*(fw*.5+.025)+co*.058,.05,fh+.10,.045,galleryWalnut,slot.yaw)
        box(slot.x+s*.082,slot.y+fh*.5+.025,slot.z+co*.082,fw+.08,.018,.016,galleryBrass,slot.yaw)
        box(slot.x+s*.082,slot.y-fh*.5-.025,slot.z+co*.082,fw+.08,.018,.016,galleryBrass,slot.yaw)
        // Dedicated museum picture-light sconce mounted cleanly above each frame (skip on elevated north center below frieze)
        if(!(slot.kind==='landscape'&&slot.slotIndex===0)){
            box(slot.x+s*.13,slot.y+fh*.5+.15,slot.z+co*.13,fw*.46,.035,.055,galleryBrass,slot.yaw)
            box(slot.x+s*.13,slot.y+fh*.5+.128,slot.z+co*.13,fw*.42,.018,.038,galleryWarmWash,slot.yaw)
        }
        // Minimal museum bottom caption plaque tag
        box(slot.x+s*.04,slot.y-fh*.5-.14,slot.z+co*.04,.36,.08,.014,galleryBrass,slot.yaw)
        // Artwork plane proud by +0.025m relative to matMesh + polygonOffset -> 100% immune to Z-fighting!
        const artMat=new T.MeshBasicMaterial({
            color:'#ffffff',toneMapped:true,
            polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
        })
        const artMesh=new T.Mesh(plane,artMat)
        artMesh.position.set(slot.x+s*.080,slot.y,slot.z+co*.080)
        artMesh.rotation.set(0,slot.yaw,0,'YXZ')
        animeRoot.add(artMesh)
        slot.mesh=artMesh
    })
    washInst.instanceMatrix.needsUpdate=true;washInst.computeBoundingSphere();washInst.raycast=noopRaycast
    matInst.instanceMatrix.needsUpdate=true;matInst.computeBoundingSphere();matInst.raycast=noopRaycast
    animeRoot.add(washInst,matInst)
    let animeSetIdx=0
    let animeLoaded=false
    function applyAnimeSet(idx:number){
        archMats?.initGalleryTextures?.()
        animeLoaded=true
        animeSetIdx=((idx%animePhotoSets.length)+animePhotoSets.length)%animePhotoSets.length
        const set=animePhotoSets[animeSetIdx]
        galleryAccentGlow.color.set(set.accent)
        if((galleryAccentGlow as any).emissive)(galleryAccentGlow as any).emissive.set(set.accent)
        animeSlots.forEach((slot,idx)=>{
            const list=slot.kind==='landscape'?set.landscapes:set.portraits
            const item=list[slot.slotIndex%list.length]
            if(!item||!slot.mesh)return
            const ratio=item.ratio||1
            const fitW=Math.min(slot.maxW,slot.maxH*ratio)
            const fitH=Math.min(slot.maxH,slot.maxW/ratio)
            slot.mesh.scale.set(fitW,fitH,1)
            slot.mesh.visible=true
            const hadMap=!!slot.mesh.material.map
            // Prioritize the 6 immediate arrival-view frames (North main wall + West hero landscape) ahead of side/back niches.
            slot.mesh.material.map=loadAnimeTex(item.file, idx<6)
            if(!hadMap)slot.mesh.material.needsUpdate=true
        })
        return {index:animeSetIdx,total:animePhotoSets.length,name:set.name,accent:set.accent}
    }
    // Defer downloading the 12 Hall 12 anime gallery artworks until the visitor approaches West Wing or enters Hall 12.
    for(const slot of animeSlots){
        if(slot.mesh)slot.mesh.visible=false
    }
    const switchAnimeSet=(next?:number)=>applyAnimeSet(next===undefined?animeSetIdx+1:next)
    const animeSetInfo=()=>{
        const set=animePhotoSets[animeSetIdx]
        return {index:animeSetIdx,total:animePhotoSets.length,name:set.name,accent:set.accent}
    }

    // =========================================================================
    // BESPOKE THEMATIC INTERIOR ARCHITECTURE FOR HALLS 08, 09, 10, 11, 13, 14
    // (Remote procedural boards use 1x1 placeholders and draw lazily on warmupZone/first visibility!)
    // =========================================================================
    scopeId='hull'

    // --- HALL 08 (news · 热点瞭望): Global News Intelligence Wall Screen + Editorial Rail + Brass Floor Compass ---
    const newsWallMap=lazyCanvasMap('news',1024,440,c=>{
        const bg=c.createLinearGradient(0,0,0,440)
        bg.addColorStop(0,'#0e1826');bg.addColorStop(1,'#09101a')
        c.fillStyle=bg;c.fillRect(0,0,1024,440)
        c.strokeStyle='rgba(111,231,247,.32)';c.lineWidth=2;c.strokeRect(14,14,996,412)
        // World meridian grid & live editorial signal wave
        c.strokeStyle='rgba(111,231,247,.12)';c.lineWidth=1
        for(let x=64;x<980;x+=64){c.beginPath();c.moveTo(x,58);c.lineTo(x,380);c.stroke()}
        for(let y=90;y<380;y+=56){c.beginPath();c.moveTo(28,y);c.lineTo(996,y);c.stroke()}
        c.strokeStyle='#6fe7f7';c.lineWidth=2.4;c.beginPath()
        for(let x=36;x<=988;x+=8){
            const y=210+Math.sin(x*.018)*52*Math.cos(x*.006)+Math.sin(x*.052)*18
            if(x===36)c.moveTo(x,y);else c.lineTo(x,y)
        }
        c.stroke()
        c.strokeStyle='rgba(220,184,122,.68)';c.lineWidth=1.8;c.beginPath()
        for(let x=36;x<=988;x+=10){
            const y=275+Math.cos(x*.014+1.2)*34+Math.sin(x*.038)*12
            if(x===36)c.moveTo(x,y);else c.lineTo(x,y)
        }
        c.stroke()
        const nodes=[[180,170,'GLOBAL FEED'],[420,148,'FACT CHECK'],[660,185,'CN BRIEF'],[860,152,'HUMAN REVIEW']] as const
        for(const [nx,ny,lbl] of nodes){
            c.fillStyle='rgba(111,231,247,.18)';c.beginPath();c.arc(nx,ny,22,0,Math.PI*2);c.fill()
            c.fillStyle='#6fe7f7';c.beginPath();c.arc(nx,ny,6,0,Math.PI*2);c.fill()
            c.fillStyle='#dcebf8';c.font='600 15px monospace';c.fillText(lbl,nx-44,ny-30)
        }
        c.fillStyle='#6fe7f7';c.font='700 20px monospace';c.fillText('HOT HITS  //  GLOBAL SIGNAL TELEMETRY & EDITORIAL PIPELINE',34,42)
        c.fillStyle='rgba(220,184,122,.82)';c.font='500 14px monospace';c.fillText('01 INGEST   →   02 DEDUPE   →   03 VERIFY   →   04 HUMAN JUDGMENT',34,408)
    })
    box(21.5,3.45,2.46,6.4,2.85,.14,frame)
    box(21.5,4.90,2.48,6.2,.04,.1,dockBeacon)
    galleryBoard(newsWallMap,21.5,3.45,2.55,6.1,2.6,0,'#dbeaf6')
    // Low architectural walnut & gunmetal editorial counter tucked flush along North wall (Z = 2.75)
    beveledColumn(4.8,.52,.86,.08,.02,beam,21.5,.43,2.72,true)
    beveledColumn(4.92,.58,.06,.08,.012,wood,21.5,.89,2.72,false)
    box(21.5,.85,3.0,.46,.02,.03,dockBeacon)

    // --- HALL 09 (tracking · 追踪实验): Optical Calibration Targets & Curve Telemetry Monitors ---
    const trackBoard=(mode:'target'|'curve')=>lazyCanvasMap('tracking',512,380,c=>{
        c.fillStyle='#101824';c.fillRect(0,0,512,380)
        c.strokeStyle='rgba(255,188,104,.38)';c.lineWidth=2;c.strokeRect(14,14,484,352)
        if(mode==='target'){
            for(let r=34;r<=134;r+=25){
                c.strokeStyle=r===84?'rgba(255,188,104,.7)':'rgba(156,192,224,.32)';c.lineWidth=1.8
                c.beginPath();c.arc(256,196,r,0,Math.PI*2);c.stroke()
            }
            c.strokeStyle='rgba(255,188,104,.45)';c.beginPath()
            c.moveTo(86,196);c.lineTo(426,196);c.moveTo(256,48);c.lineTo(256,342);c.stroke()
            // Corner optical fiducial squares
            for(const [fx,fy] of [[44,64],[444,64],[44,324],[444,324]]){
                c.fillStyle='#ffbc68';c.fillRect(fx,fy,20,20)
                c.fillStyle='#101824';c.fillRect(fx+5,fy+5,10,10)
            }
            c.fillStyle='#ffbc68';c.font='700 17px monospace';c.fillText('OPTICAL CALIBRATION  //  MOCAP RETICLE',32,42)
        }else {
            c.strokeStyle='rgba(150,184,218,.18)';c.lineWidth=1
            for(let y=80;y<=320;y+=40){c.beginPath();c.moveTo(34,y);c.lineTo(478,y);c.stroke()}
            c.strokeStyle='#ffbc68';c.lineWidth=2.6;c.beginPath()
            for(let x=40;x<=472;x+=6){
                const y=200+Math.sin(x*.028)*78
                if(x===40)c.moveTo(x,y);else c.lineTo(x,y)
            }
            c.stroke()
            c.strokeStyle='#7ce8cf';c.lineWidth=2.6;c.beginPath()
            for(let x=40;x<=472;x+=6){
                const y=200+Math.sin((x-22)*.028)*66
                if(x===40)c.moveTo(x,y);else c.lineTo(x,y)
            }
            c.stroke()
            c.fillStyle='#7ce8cf';c.font='700 17px monospace';c.fillText('SMOOTH FOLLOW  //  DAMPING RESPONSE',32,42)
        }
    })
    for(const [tz,mode] of [[4.55,'target'],[14.45,'curve']] as const){
        box(27.46,3.4,tz,.14,2.65,3.55,frame)
        box(27.50,4.76,tz,.08,.035,3.4,hangarBeacon)
        galleryBoard(trackBoard(mode),27.55,3.4,tz,3.3,2.42,half,'#dce6f2')
    }
    // High-precision optical mocap floor calibration grid around (32.5, 9.5) (Layer 1, lazily painted)
    const mocapFloorTex=lazyCanvasMap('tracking',512,512,c=>{
        c.clearRect(0,0,512,512)
        c.strokeStyle='rgba(255,188,104,0.22)';c.lineWidth=1.4
        for(let i=32;i<512;i+=48){
            c.beginPath();c.moveTo(i,24);c.lineTo(i,488);c.moveTo(24,i);c.lineTo(488,i);c.stroke()
        }
        c.strokeStyle='rgba(255,188,104,0.48)';c.lineWidth=2
        c.beginPath();c.arc(256,256,190,0,Math.PI*2);c.stroke()
        c.strokeStyle='rgba(124,232,207,0.42)';c.lineWidth=1.8
        c.beginPath();c.arc(256,256,225,0,Math.PI*2);c.stroke()
    },true)
    const mocapFloorMesh=new T.Mesh(new T.PlaneGeometry(7.6,7.6),new T.MeshBasicMaterial({map:mocapFloorTex,transparent:true,depthWrite:false,toneMapped:true}))
    mocapFloorMesh.rotation.x=-Math.PI/2;mocapFloorMesh.position.set(32.5,.014,9.5);mocapFloorMesh.layers.set(1)
    resolveScope(32.5,9.5).root.add(mocapFloorMesh)

    // --- HALL 10 (paper · 排版工坊): Warm Walnut Architectural Bookshelves + Academic Golden-Ratio Typography Plate ---
    const paperShelfPalette=['#2d3e52','#5c4033','#3e4c5e','#634d3b','#4c3238']
    for(const sz of [19.4,29.6]){
        // Flanking full-height walnut bookshelves along West wall X = 16.58 (clearing center typography plate at Z = 24.5)
        box(16.52,2.8,sz,.42,5.0,3.2,beam)
        for(let tier=0;tier<6;tier++){
            const ty=.72+tier*.78
            box(16.64,ty,sz,.36,.05,3.05,wood)
            box(16.82,ty,sz,.025,.02,3.02,brass)
            if(tier%2===0)box(16.72,ty-.035,sz,.04,.016,2.8,white)
            for(let b=0;b<10;b++){
                const bz=sz-1.3+b*.28, bh=.36+((b*3+tier)%3)*.08
                boxColor(16.62,ty+.025+bh*.5,bz,.22,bh,.14,bookBaseMat,paperShelfPalette[(b+tier)%paperShelfPalette.length])
            }
        }
    }
    // East flanking shelves in Hall 10 (X = 26.44, north & south of portal Z ∈ [22, 27])
    for(const sz of [19.5,29.5]){
        box(26.48,2.6,sz,.38,4.6,3.0,beam)
        for(let tier=0;tier<5;tier++){
            const ty=.74+tier*.82
            box(26.36,ty,sz,.34,.05,2.86,wood)
            box(26.19,ty,sz,.022,.02,2.82,brass)
            for(let b=0;b<9;b++){
                const bz=sz-1.2+b*.30, bh=.38+((b+tier*2)%3)*.07
                boxColor(26.38,ty+.025+bh*.5,bz,.2,bh,.14,bookBaseMat,paperShelfPalette[(b+tier+2)%paperShelfPalette.length])
            }
        }
    }
    const typoPlateMap=lazyCanvasMap('paper',768,540,c=>{
        c.fillStyle='#19212e';c.fillRect(0,0,768,540)
        c.strokeStyle='rgba(220,184,122,.5)';c.lineWidth=2;c.strokeRect(20,20,728,500)
        // Golden-ratio thesis page spread diagram
        c.fillStyle='#f3efe6';c.fillRect(80,95,280,370);c.fillRect(408,95,280,370)
        c.strokeStyle='rgba(157,208,255,.55)';c.lineWidth=1.2;c.setLineDash([6,5])
        c.strokeRect(112,135,216,290);c.strokeRect(440,135,216,290);c.setLineDash([])
        // Simulated title, rules, double-column academic body & three-line table
        c.fillStyle='#1d2636'
        c.fillRect(136,155,168,14);c.fillRect(156,178,128,7)
        for(let row=0;row<12;row++){
            c.fillStyle='rgba(40,52,72,.55)'
            c.fillRect(118,205+row*16,96,5);c.fillRect(226,205+row*16,96,5)
            c.fillRect(446,155+row*14,204,5)
        }
        // Academic three-line table
        c.fillStyle='#1d2636'
        c.fillRect(454,340,188,3);c.fillRect(454,362,188,1.5);c.fillRect(454,412,188,3)
        c.fillStyle='#dfc292';c.font='700 20px monospace';c.fillText('TYPESET CANON  //  GOLDEN RATIO & THREE-LINE SPEC',36,56)
        c.fillStyle='#9dd0ff';c.font='500 14px monospace';c.fillText('MARGINS · HEADINGS · CAPTIONS · ZERO-DIFF VERIFICATION',36,502)
    })
    // Raised +0.85m (y = 4.25m, bottom = 2.70m) so TYPESET CANON clears the 2.66m lower wall rail with ZERO clipping!
    box(16.46,4.25,24.5,.14,3.1,4.35,wood)
    box(16.50,5.83,24.5,.09,.035,4.2,brass)
    galleryBoard(typoPlateMap,16.55,4.25,24.5,4.05,2.85,half,'#e2e8f0')

    // --- HALL 11 (ledger · 月度账本): Champagne-Gold Fluted Vault Paneling + Financial Flow Light Screen ---
    for(const sz of [19.4,29.6]){
        box(27.46,3.2,sz,.14,5.4,3.4,dark)
        for(let i=-4;i<=4;i++){
            box(27.54,3.2,sz+i*.36,.08,5.1,.12,i%2===0?vaultBronze:pilaster)
        }
        box(27.56,5.92,sz,.16,.06,3.45,brass)
    }
    const ledgerWallMap=lazyCanvasMap('ledger',768,460,c=>{
        c.fillStyle='#121822';c.fillRect(0,0,768,460)
        c.strokeStyle='rgba(255,224,154,.44)';c.lineWidth=2;c.strokeRect(18,18,732,424)
        c.fillStyle='#ffe09a';c.font='700 20px monospace';c.fillText('MONTHLY LEDGER  //  LOCAL PRIVACY BREAKDOWN',38,54)
        const bars=[['餐饮 · DINING',.44,'#f0c478'],['其他 · OTHER',.33,'#88d4ff'],['交通 · TRANSIT',.23,'#88efcc']] as const
        bars.forEach(([lbl,pct,col],i)=>{
            const y=118+i*98
            c.fillStyle='#e2eaf4';c.font='600 18px "Microsoft YaHei",sans-serif';c.fillText(lbl,42,y)
            c.fillStyle=col;c.font='700 20px monospace';c.fillText(Math.round(pct*100)+'%',672,y)
            c.fillStyle='rgba(150,174,200,.14)';c.fillRect(42,y+18,684,24)
            c.fillStyle=col;c.fillRect(42,y+18,684*pct,24)
        })
        c.fillStyle='rgba(216,184,132,.7)';c.font='500 14px monospace';c.fillText('WECHAT PAY  +  ALIPAY CSV  →  ON-DEVICE CLASSIFICATION',42,414)
    })
    // Mounted cleanly on Hall 11 solid East wall (x = 37.38) — completely clears the (32.5, 17) portal from Hall 09!
    box(37.42,3.75,24.5,.14,2.65,4.4,frame)
    box(37.40,5.10,24.5,.08,.04,4.25,brass)
    galleryBoard(ledgerWallMap,37.33,3.75,24.5,4.15,2.42,-half,'#e6edf5')

    // --- HALL 13 (essay · 水与陆地): Deep Teal-Basalt Zen Stone Wall & Angled Poetic Horizon Exhibition Plate ---
    box(-16.46,3.5,9.5,.16,5.8,9.8,zenBasalt)
    for(const rz of [4.8,7.0,12.0,14.2]){
        box(-16.56,3.5,rz,.08,5.6,.14,pilaster)
        box(-16.61,3.5,rz,.025,5.3,.03,brass)
    }
    staticPool(-22.5,.015,9.5,11.6,13.6,'#1a88c8',.14)
    const essayWallMap=lazyCanvasMap('essay',840,520,c=>{
        const g=c.createLinearGradient(0,0,0,520)
        g.addColorStop(0,'#12202c');g.addColorStop(.58,'#182c3a');g.addColorStop(1,'#0d1924')
        c.fillStyle=g;c.fillRect(0,0,840,520)
        c.strokeStyle='rgba(203,173,255,.38)';c.lineWidth=1.8;c.strokeRect(26,26,788,468)
        c.fillStyle='rgba(128,196,232,.16)'
        c.beginPath();c.moveTo(80,350);c.quadraticCurveTo(280,260,420,278);c.quadraticCurveTo(560,296,760,350);c.closePath();c.fill()
        c.strokeStyle='rgba(176,226,255,.42)';c.lineWidth=1.5
        c.beginPath();c.moveTo(64,350);c.lineTo(776,350);c.stroke()
        c.textAlign='center';c.textBaseline='middle'
        c.fillStyle='rgba(203,173,255,.88)';c.font='600 17px monospace'
        c.fillText('HALL 13  ·  WATER & LAND  ·  REFLECTION',420,76)
        c.fillStyle='#f4f9ff';c.font='400 36px "PingFang SC","Microsoft YaHei",serif'
        c.fillText('水与陆地 · 关于烦恼的随笔',420,162)
        c.fillStyle='rgba(220,236,248,.88)';c.font='400 21px "PingFang SC","Microsoft YaHei",sans-serif'
        c.fillText('「 潮水涨落之间，露出与淹没的始终是同一座岛屿 」',420,230)
    })
    // Angled gently inward (+0.24 rad) toward the Hall 13 arrival viewpoint (-22.5, 5.0) for effortless first-glance reading!
    box(-17.05,3.45,9.5,.12,2.86,4.55,frame,-half+.24)
    galleryBoard(essayWallMap,-17.13,3.45,9.5,4.35,2.68,-half+.24,'#eff7ff')

    // --- HALL 14 (homepage · 建站手记): Symmetrical 18° Cant-Inward Illuminated Timeline Wings in Main Arrival View! ---
    const timelineBoard=(side:'left'|'right')=>lazyCanvasMap('homepage',840,520,c=>{
        const g=c.createLinearGradient(0,0,0,520)
        g.addColorStop(0,'#111c2c');g.addColorStop(1,'#0b1320')
        c.fillStyle=g;c.fillRect(0,0,840,520)
        c.strokeStyle='rgba(157,196,255,.46)';c.lineWidth=2;c.strokeRect(20,20,800,480)
        c.fillStyle='#9dc4ff';c.font='700 20px monospace'
        c.fillText(side==='left'?'SITE EVOLUTION  //  01 → 04 TIMELINE':'ARCHITECTURE STACK  //  STATIC TO 3D HALL',40,58)
        const rows=side==='left'
            ?[['2024','第一篇建站手记','留下一块属于自己的网络空间','#9dc4ff'],
              ['2025','Hugo + Stack 重构','结构化写作、图文归档与静态部署','#7ce8cf'],
              ['2026','照片墙与交互实验','引入沉浸式影像馆与工程工具集','#f0c478'],
              ['NOW','3D 轨道展馆落成','14 座独立大展厅与零依赖离线试玩','#7cd8ff']]
            :[['L1 · INFRA','Hugo + TypeScript + Sass','毫秒级静态构建与单文件离线打包','#9dc4ff'],
              ['L2 · CONTENT','12 篇深度开发手记','图文混排、馆内阅读器与检索归档','#7ce8cf'],
              ['L3 · GALLERY','次元画廊 · 35 幅精选画作','3 套主题画展一键切换 + 实拍显影','#f0c478'],
              ['L4 · 3D WORLD','WebGL 2 + Blender 精工模型','14 座独立大展厅与 60 FPS 漫游','#7cd8ff']]
        rows.forEach(([tag,ttl,desc,col],i)=>{
            const y=118+i*94
            c.fillStyle='rgba(157,196,255,.08)';c.fillRect(42,y-22,756,74)
            c.fillStyle=col;c.fillRect(42,y-22,6,74)
            c.font='700 18px monospace';c.fillText(tag,66,y+6)
            c.fillStyle='#eef5fc';c.font='600 20px "Microsoft YaHei",sans-serif';c.fillText(ttl,215,y+6)
            c.fillStyle='rgba(182,204,226,.78)';c.font='400 15px "Microsoft YaHei",sans-serif';c.fillText(desc,215,y+34)
        })
    })
    for(const [tx,yaw,side] of [[-36.8,Math.PI+.314,'left'],[-21.2,Math.PI-.314,'right']] as const){
        const tz=27.6, s=Math.sin(yaw), co=Math.cos(yaw)
        // Sculpted freestanding monolith base & vertical stanchions framing the 18° canted glass timeline wing
        beveledColumn(4.5,.62,.42,.08,.02,beam,tx,.21,tz,true)
        box(tx,.44,tz,4.55,.03,.66,brass,yaw)
        box(tx,3.25,tz,4.55,2.95,.16,frame,yaw)
        box(tx,4.76,tz,4.45,.04,.18,brass,yaw)
        box(tx,1.74,tz,4.45,.04,.18,dockBeacon,yaw)
        for(const sx of [-2.12,2.12])box(tx+co*sx,1.08,tz-s*sx,.14,1.35,.22,pilaster,yaw)
        galleryBoard(timelineBoard(side),tx+s*.10,3.25,tz+co*.10,4.35,2.75,yaw,'#e8f1fc')
    }

    // Slipway below the suspended starship (clean architectural titanium, bronze & cyan-guided orbital drydock cradles).
    const dock=stations.starship
    const {x:dx,z:dz}=dock
    box(dx,.36,dz,6.2,.72,19,beam)
    // Central keel optical alignment datum rail running down the drydock trough
    box(dx,.74,dz,.16,.04,17.8,frame)
    box(dx,.77,dz,.04,.02,17.4,dockBeacon)
    // Aft fusion exhaust blast deflector ramp inside south end of slipway (z = dz + 9.08 = -1.92, sleek & low clearance)
    box(dx,.86,dz+9.08,5.4,.42,.42,beam,0,0,-.48)
    box(dx,1.02,dz+9.2,5.1,.045,.07,hangarBeacon)
    for(const rx of [-2,-1,0,1,2])box(dx+rx*1.05,.86,dz+9.04,.1,.48,.46,pilaster,0,0,-.48)
    // Subtle orbital drydock deck-wash pools flanking the slipway cradle shoulders (brighter cool bounce on hull flanks)
    for(const side of [-1,1])for(const oz of [-6.5,0,6.5])staticPool(dx+side*4.1,.015,dz+oz,4.2,5.6,'#38c2ff',.22)
    for(const side of [-1,1]){
        box(dx+3*side,.75,dz,.16,.12,19,brass)
        box(dx+2.62*side,.75,dz,.12,.09,18.7,plate)
        // Inner cyan optical mooring laser guide rail along both drydock shoulders
        box(dx+2.42*side,.79,dz,.032,.024,18.2,dockBeacon)
        for(let i=-4;i<=4;i++) {
            const z=dz+i*2.04
            box(dx+2.3*side,1.13,z,.96,1.42,.44,plate,0,side*.55)
            box(dx+2*side,1.8,z,.62,.08,.42,brass)
            // Precision cradle sensor tip pip on alternating mooring ribs
            if(i%2===0)box(dx+1.84*side,1.85,z,.14,.03,.12,dockBeacon)
        }
        // Parked overhead gantry mooring clamps raised cleanly to y=9.95 so they never occlude the 02 wall plaque.
        for(const i of [-1,0,1]){
            const z=dz+i*7.6
            const armH=i===0?2.65:3.56, armY=i===0?11.98:11.72, jawY=i===0?10.62:9.95
            box(dx+5*side,armY,z,.34,armH,.44,beam,0,-side*.18)
            box(dx+4.6*side,jawY,z,.94,.34,.66,beam)
            box(dx+4.6*side,jawY-.19,z,.76,.06,.52,brass)
            box(dx+4.22*side,jawY-.22,z,.24,.028,.16,dockBeacon)
        }
        box(dx+5*side,13,dz,.52,.44,19,beam)
        box(dx+4.72*side,12.76,dz,.04,.04,18.4,dockBeacon)
    }
    museumPlaque('02  ·  ORBITAL DOCK','深空船坞',-41.24,9.45,-11,5.8,1.36,half)
    museumPlaque('03  ·  ROBOTICS','智能制造工坊',37.28,7.95,-10,5.2,1.28,-half)
    // Clean-room architectural concrete + walnut instrumentation credenza in Bay 03 (matches service [34.6,-9.8,2,10]).
    box(34.6,.56,-9.8,1.94,1.12,9.8,plate)
    box(34.6,1.15,-9.8,2.0,.06,9.88,brass)
    box(34.6,1.21,-9.8,1.9,.08,9.76,wood)
    // Exhibition prints use tone-mapped low-glare museum materials inside recessed dark mats (Layer 2 -> off mirror pass).
    function galleryBoard(map:any,x:number,y:number,z:number,w:number,h:number,yaw:number,tint='#d0dae4'){
        const mat=new T.MeshBasicMaterial({map,color:tint,toneMapped:true})
        const m=new T.Mesh(plane,mat)
        m.position.set(x,y,z);m.scale.set(w,h,1);m.rotation.set(0,yaw,0,'YXZ')
        m.layers.set(2)
        resolveScope(x,z).root.add(m)
        return m
    }
    const posterLoader=new T.TextureLoader()
    const lazyPrintZones=new Map<string,Array<()=>void>>()
    function print(zone:string,url:string,x:number,y:number,z:number,w:number,h:number,yaw:number,tint='#d2dce6',sill:any=plate){
        const s=Math.sin(yaw),c=Math.cos(yaw)
        const targetScopeId=pinnedScopes.has(scopeId)?scopeId:zoneFor(x,z)
        box(x,y,z,w+.34,h+.36,.16,frame,yaw)
        box(x+s*.05,y,z+c*.05,w+.1,h+.1,.07,dark,yaw)
        box(x,y-h/2-.14,z,w+.3,.028,.21,sill,yaw)
        const load=()=>{
            posterLoader.load(file(base,url),(map:any)=>{
                const ratio=map.image.width/map.image.height
                map.colorSpace=T.SRGBColorSpace; map.anisotropy=4
                const prev=scopeId; scopeId=targetScopeId
                galleryBoard(map,x+s*.105,y,z+c*.105,Math.min(w,h*ratio),Math.min(h,w/ratio),yaw,tint)
                scopeId=prev
            },undefined,()=>{
                const prev=scopeId; scopeId=targetScopeId
                text('IMAGE  /  OFFLINE',x+s*.105,y,z+c*.105,w*.7,.3,'#ffb767',yaw)
                scopeId=prev
            })
        }
        const list=lazyPrintZones.get(zone)
        if(list)list.push(load)
        else lazyPrintZones.set(zone,[load])
    }
    const armsPanels=[
        {z:-16.1,y:4.4,w:5.6,h:3.15},
        {z:-10.0,y:4.45,w:2.36,h:4.2},
        {z:-4.2,y:4.4,w:3.9,h:3.51}
    ]
    const freedomPanels=[
        {x:15.25,y:5.2,z:-20.5,w:4.8,h:3.1,yaw:-half},
        {x:-15.25,y:5.05,z:-22.1,w:2.9,h:2.1,yaw:half},
        {x:-15.25,y:5.05,z:-18.9,w:2.9,h:2.1,yaw:half}
    ]
    const mytimePanels=[
        {z:2.72,y:2.38,w:3.1,h:2.15},
        {z:6.5,y:2.38,w:3.1,h:2.15},
        {z:10.62,y:2.38,w:3.1,h:2.15}
    ]
    for(const r of rooms){
        const url=posts.find(p=>p.id===r.article)?.url
        if (!url) continue
        r.images?.forEach((f,i)=>{
            if(r.id==='freedom'&&freedomPanels[i]){
                const fp=freedomPanels[i]
                print('freedom',url+f,fp.x,fp.y,fp.z,fp.w,fp.h,fp.yaw,'#d6dfe8',brass)
            }
            if(r.id==='mytime'&&mytimePanels[i]){
                const mp=mytimePanels[i]
                print('mytime',url+f,-15.25,mp.y,mp.z,mp.w,mp.h,half,'#cad6e4',colors.mytime)
            }
            if(r.id==='arms'&&armsPanels[i]){
                const ap=armsPanels[i]
                print('arms',url+f,37.3,ap.y,ap.z,ap.w,ap.h,-half,'#cfd9e3',brass)
            }
            if(r.id==='mimir')print('mimir',url+f,-13.2+i*5.17,3.1,31.24,4.56,2.86,Math.PI,'#556272',colors.mimir)
        })
    }
    const zoneGroupMap:Record<string,string[]>={
        southBays:['whale','mimir'],
        wingSE:['news','tracking','paper','ledger'],
        wingSW:['essay','homepage'],
        anime12:['photo']
    }
    const roomToSection:Record<string,string>={
        whale:'southBays',mimir:'southBays',
        news:'wingSE',tracking:'wingSE',paper:'wingSE',ledger:'wingSE',
        essay:'wingSW',homepage:'wingSW',
        photo:'anime12'
    }
    function warmupZone(zone:string){
        const secBoards=lazyBoards.get(zone)
        if(secBoards){
            lazyBoards.delete(zone)
            for(const run of secBoards)run()
        }
        const mapped=zoneGroupMap[zone]
        if(mapped){
            for(const sub of mapped)warmupZone(sub)
            return
        }
        const parentSec=roomToSection[zone]
        if(parentSec){
            const pb=lazyBoards.get(parentSec)
            if(pb){
                lazyBoards.delete(parentSec)
                for(const run of pb)run()
            }
        }
        if(zone==='photo'){
            archMats?.initGalleryTextures?.()
            if(!animeLoaded)applyAnimeSet(animeSetIdx)
        }
        const jobs=lazyPrintZones.get(zone)
        if(jobs){
            lazyPrintZones.delete(zone)
            for(const run of jobs)run()
        }
    }
    // Bay 06 Blue Whale Deep-Sea Sanctuary: stepped architectural light ribs, bathymetric backdrop,
    // framed pelagic study anchors, and layered indirect ocean-blue wall-wash lighting.
    const whaleBackdrop=lazyCanvasMap('whale',1024,512,c=>{
        const bg=c.createLinearGradient(0,0,0,512)
        bg.addColorStop(0,'#0b2c4c');bg.addColorStop(.45,'#071c34');bg.addColorStop(1,'#040e1d')
        c.fillStyle=bg;c.fillRect(0,0,1024,512)
        // Soft descending deep-sea volumetric caustic light shafts.
        for(let i=0;i<7;i++){
            const sx=120+i*132
            const ray=c.createLinearGradient(sx,0,sx-70,420)
            ray.addColorStop(0,'rgba(116,220,255,.22)');ray.addColorStop(.55,'rgba(56,162,235,.07)');ray.addColorStop(1,'rgba(20,80,150,0)')
            c.fillStyle=ray
            c.beginPath();c.moveTo(sx-24,0);c.lineTo(sx+26,0);c.lineTo(sx-32,460);c.lineTo(sx-110,460);c.closePath();c.fill()
        }
        // Subtle bathymetric depth contour curves.
        c.strokeStyle='rgba(104,205,255,.16)';c.lineWidth=1.25
        for(let j=0;j<10;j++){
            c.beginPath()
            const baseY=66+j*44
            for(let x=0;x<=1024;x+=16){
                const y=baseY+Math.sin(x*.009+j*.8)*14+Math.cos(x*.022-j*.5)*6
                if(x===0)c.moveTo(x,y);else c.lineTo(x,y)
            }
            c.stroke()
        }
        // Subtle Swiss-museum typography and depth scale ticks.
        c.strokeStyle='rgba(128,220,255,.26)';c.lineWidth=1
        c.strokeRect(24,24,976,464)
        c.fillStyle='rgba(164,230,255,.62)';c.font='600 18px monospace'
        c.fillText('BAY 06  /  PELAGIC SCULPTURE SANCTUARY',46,56)
        c.fillText('4.3 M  ·  BALAENOPTERA  ·  DEPTH 000–1000 M',536,56)
        c.fillStyle='rgba(124,206,255,.45)';c.font='500 14px monospace'
        for(let k=0;k<5;k++)c.fillText(String(k*250).padStart(4,'0')+' M',46,120+k*84)
    })
    // South backdrop wall behind the Blue Whale (z = 31.36, facing north -Z).
    box(8,4.05,31.42,11.8,5.65,.18,marine)
    box(8,1.18,31.34,11.86,.055,.22,light)
    box(8,6.92,31.34,11.86,.055,.22,light)
    box(8,1.24,31.30,11.6,.038,.16,deepGlow)
    box(8,6.86,31.30,11.6,.038,.16,deepGlow)
    galleryBoard(whaleBackdrop,8,4.05,31.3,11.2,5.3,Math.PI,'#cfe2f2')
    for(const rx of [1.45,2.55,13.45,14.55]){
        box(rx,4.05,31.36,.24,6.9,.34,marine)
        box(rx+(rx<8?.13:-.13),4.05,31.26,.032,6.4,.05,deepGlow)
    }
    for(const x of [3.8,8,12.2])staticPool(x,.016,30.65,4.2,2.6,'#2ca8ff',.24)
    // West dividing wall (x = 0.48, facing +X): 3 curated pelagic study plates + vertical architectural light ribs.
    const studyTitles=['SILHOUETTE  /  01','ACOUSTIC WAVE  /  02','DEPTH STRATA  /  03']
    studyTitles.forEach((caption,idx)=>{
        const pz=18.8+idx*4.8
        const studyMap=lazyCanvasMap('whale',512,360,c=>{
            const g=c.createLinearGradient(0,0,0,360)
            g.addColorStop(0,'#0b2742');g.addColorStop(1,'#051120')
            c.fillStyle=g;c.fillRect(0,0,512,360)
            c.strokeStyle='rgba(104,205,255,.22)';c.lineWidth=1.2
            c.strokeRect(18,18,476,324)
            if(idx===0){
                // Geometric proportion elevation silhouette.
                c.strokeStyle='rgba(128,222,255,.55)';c.lineWidth=2
                c.beginPath();c.ellipse(246,188,154,58,-.08,0,Math.PI*2);c.stroke()
                c.beginPath();c.moveTo(390,174);c.quadraticCurveTo(445,126,466,112)
                c.quadraticCurveTo(442,174,462,226);c.quadraticCurveTo(426,204,390,194);c.stroke()
                c.strokeStyle='rgba(128,222,255,.24)';c.setLineDash([6,6])
                c.beginPath();c.moveTo(64,188);c.lineTo(474,188);c.moveTo(246,74);c.lineTo(246,296);c.stroke()
            }else if(idx===1){
                // Layered pelagic sonar waveform curves.
                for(let w=0;w<6;w++){
                    c.strokeStyle=`rgba(96,214,255,${.18+w*.11})`;c.lineWidth=1.5
                    c.beginPath()
                    for(let x=36;x<=476;x+=6){
                        const env=Math.sin((x-36)/440*Math.PI)
                        const y=184+Math.sin(x*.04+w*.85)*58*env*Math.cos(x*.013+w)
                        if(x===36)c.moveTo(x,y);else c.lineTo(x,y)
                    }
                    c.stroke()
                }
            }else {
                // Bathymetric concentric radar rings & vertical depth markers.
                for(let r=34;r<=136;r+=26){
                    c.strokeStyle='rgba(108,214,255,.3)';c.lineWidth=1.4
                    c.beginPath();c.arc(256,182,r,0,Math.PI*2);c.stroke()
                }
                c.fillStyle='rgba(118,226,255,.55)'
                for(let a=0;a<12;a++){
                    const ang=a*Math.PI/6
                    c.fillRect(255+Math.cos(ang)*110,181+Math.sin(ang)*110,4,4)
                }
            }
            c.setLineDash([])
            c.fillStyle='rgba(176,232,255,.72)';c.font='600 16px monospace'
            c.fillText(caption,32,48)
            c.fillStyle='rgba(116,204,255,.52)';c.font='500 13px monospace'
            c.fillText('ORBITAL GALLERY  ·  BAY 06  ·  DEEP SEA',32,324)
        })
        box(.46,3.6,pz,.16,2.78,3.82,frame)
        box(.5,2.14,pz,.2,.032,3.76,deepGlow)
        galleryBoard(studyMap,.55,3.6,pz,3.5,2.45,half,'#cad9e8')
        staticPool(1.25,.016,pz,2.2,3.4,'#2aa4ff',.22)
    })
    for(const rz of [16.3,21.2,26.0,30.7]){
        box(.48,3.95,rz,.26,6.8,.22,marine)
        box(.62,3.95,rz,.035,6.2,.045,deepGlow)
    }
    // East wall matching architectural ribs and cool pelagic floor-grazing wash (x = 15.52, facing -X).
    for(const rz of [17.2,21.4,25.6,29.8]){
        box(15.52,3.95,rz,.26,6.8,.22,marine)
        box(15.38,3.95,rz,.035,6.2,.045,deepGlow)
        staticPool(14.7,.016,rz,2.2,3.4,'#2aa4ff',.2)
    }
    box(15.48,2.48,23.5,.09,.042,14.6,deepGlow)
    // Refined fair-faced concrete & warm walnut architectural archive consoles in Bay 04 (Mimir)
    // (matches service footprints [-8,30.9,13,1.7] & [-14.65,26.2,2,6.2], clearing the 04 <-> 14 portal).
    box(-8,.54,30.9,12.8,1.08,1.56,plate)
    box(-8,1.11,30.9,12.92,.05,1.64,brass)
    box(-8,1.17,30.9,12.76,.08,1.52,wood)
    box(-14.65,.58,26.2,1.86,1.16,6.0,plate)
    box(-14.65,1.19,26.2,1.92,.05,6.08,brass)
    box(-14.65,1.25,26.2,1.82,.08,5.94,wood)
    museumPlaque('04  ·  RESEARCH ARCHIVE','研究中枢',-8,6.35,31.32,4.8,1.24,Math.PI)
    museumPlaque('06  ·  DEEP GALLERY','蓝鲸展厅',8,8.6,31.32,4.8,1.24,Math.PI)

    const cube=new T.BoxGeometry()
    const shadowCasters=new Set<any>([plate,pilaster,beam,frame,wood])
    const poolAddMat=new T.MeshBasicMaterial({
        map:shade,color:'#ffffff',transparent:true,opacity:1,
        blending:T.AdditiveBlending,depthWrite:false,toneMapped:false
    })
    const poolDarkMats=new Map<number,any>()
    const getPoolDarkMat=(bKey:number,opacity:number)=>{
        let m=poolDarkMats.get(bKey)
        if(!m){
            m=new T.MeshBasicMaterial({
                map:shade,color:'#000000',transparent:true,opacity,depthWrite:false,toneMapped:false
            })
            poolDarkMats.set(bKey,m)
        }
        return m
    }
    for(const [secId,{root,batches,coloredBatches,ringBatches,tickBatches,poolAdd,poolDark}] of sections.entries()){
        for(const [mat,matrices] of batches){
            const inst=new T.InstancedMesh(cube,mat,matrices.length)
            matrices.forEach((m,i)=>inst.setMatrixAt(i,m))
            inst.instanceMatrix.needsUpdate=true
            inst.receiveShadow=mat.isMeshStandardMaterial===true
            inst.castShadow=secId!=='lift' && secId!=='shell' && secId!=='anime12' && shadowCasters.has(mat)
            inst.computeBoundingSphere()
            root.add(inst)
        }
        for(const [mat,{matrices,colors:cols}] of coloredBatches){
            const inst=new T.InstancedMesh(cube,mat,matrices.length)
            for(let i=0;i<matrices.length;i++){
                inst.setMatrixAt(i,matrices[i])
                inst.setColorAt(i,cols[i])
            }
            inst.instanceMatrix.needsUpdate=true
            if(inst.instanceColor)inst.instanceColor.needsUpdate=true
            inst.receiveShadow=mat.isMeshStandardMaterial===true
            inst.castShadow=false
            inst.computeBoundingSphere()
            root.add(inst)
        }
        for(const [mat,geos] of ringBatches){
            if(!geos.length)continue
            const m=new T.Mesh(mergeGeos(geos),mat)
            m.layers.set(1)
            m.receiveShadow=mat.isMeshStandardMaterial===true
            m.raycast=noopRaycast
            root.add(m)
        }
        for(const [mat,matrices] of tickBatches){
            if(!matrices.length)continue
            const inst=new T.InstancedMesh(tickPlane,mat,matrices.length)
            matrices.forEach((m,i)=>inst.setMatrixAt(i,m))
            inst.instanceMatrix.needsUpdate=true
            inst.layers.set(1)
            inst.receiveShadow=mat.isMeshStandardMaterial===true
            inst.raycast=noopRaycast
            inst.computeBoundingSphere()
            root.add(inst)
        }
        if(poolAdd.matrices.length){
            const inst=new T.InstancedMesh(plane,poolAddMat,poolAdd.matrices.length)
            for(let i=0;i<poolAdd.matrices.length;i++){
                inst.setMatrixAt(i,poolAdd.matrices[i])
                inst.setColorAt(i,poolAdd.colors[i])
            }
            inst.instanceMatrix.needsUpdate=true
            if(inst.instanceColor)inst.instanceColor.needsUpdate=true
            inst.layers.set(1)
            inst.raycast=noopRaycast
            inst.computeBoundingSphere()
            root.add(inst)
        }
        for(const [bKey,{opacity,matrices}] of poolDark){
            if(!matrices.length)continue
            const inst=new T.InstancedMesh(plane,getPoolDarkMat(bKey,opacity),matrices.length)
            matrices.forEach((m,i)=>inst.setMatrixAt(i,m))
            inst.instanceMatrix.needsUpdate=true
            inst.layers.set(1)
            inst.raycast=noopRaycast
            inst.computeBoundingSphere()
            root.add(inst)
        }
    }
    section('anime12').root.visible=false

    const warmedSections=new Set<string>()
    function setSecVisible(id:string,visible:boolean){
        const sec=sections.get(id)
        if(sec)sec.root.visible=visible
    }
    function updateVisibility(camera:any,opening:boolean):boolean{
        const cx=camera.position.x, cy=camera.position.y, cz=camera.position.z
        const inSealedPhoto=!opening && cx<-29.4 && cx>-41.8 && cz>2.4 && cz<16.6 && cy<4.95
        const deepSealedPhoto=inSealedPhoto && cx<-31.5
        const animeVisible=!opening && cx<-16.2 && cz>1.2 && cz<17.8

        setSecVisible('anime12',animeVisible)
        if(animeVisible && !warmedSections.has('anime12') && cx<-26.5){
            warmedSections.add('anime12')
            warmupZone('anime12')
        }

        if(inSealedPhoto){
            setSecVisible('central',false)
            setSecVisible('archiveDesk',false)
            setSecVisible('northSides',false)
            setSecVisible('southBays',false)
            setSecVisible('wingSE',false)
            setSecVisible('tower-1',false)
            setSecVisible('tower1',false)
            setSecVisible('lift',false)
            setSecVisible('shell',!deepSealedPhoto)
            setSecVisible('wingSW',!deepSealedPhoto)
            return true
        }

        setSecVisible('central',true)
        setSecVisible('archiveDesk',!opening)
        if(!opening && !warmedSections.has('archiveDesk')){
            warmedSections.add('archiveDesk')
            warmupZone('archiveDesk')
        }
        setSecVisible('shell',true)
        setSecVisible('northSides',true)

        const wingSEVis=!opening && (cx>6.0 || (cx>-2 && cz>-2))
        const wingSWVis=!opening && ((cx<-6.0 && cz>-12.0) || cx<-15.8)
        const southBaysVis=!opening && !(cx>16.4 && cz>16.5)

        setSecVisible('wingSE',wingSEVis)
        setSecVisible('wingSW',wingSWVis)
        setSecVisible('southBays',southBaysVis)

        if(wingSEVis && !warmedSections.has('wingSE')){warmedSections.add('wingSE');warmupZone('wingSE')}
        if(wingSWVis && !warmedSections.has('wingSW')){warmedSections.add('wingSW');warmupZone('wingSW')}
        if(southBaysVis && !warmedSections.has('southBays')){warmedSections.add('southBays');warmupZone('southBays')}

        return false
    }
    function sightline(id:string,camera:any) {
        // Only remove the near service tower / panoramic lift if it would occlude Freedom in orbit mode (or inside sealed Hall 12).
        const inSealed=camera.position.x<-29.4 && camera.position.x>-41.8 && camera.position.z>2.4 && camera.position.z<16.6 && camera.position.y<4.95
        for(const side of [-1,1]){
            const dx=camera.position.x*side,dz=camera.position.z-stations.freedom.z
            const lateral=Math.abs(dx*5.6+dz*9.9)
            const inFront=dx*9.9-dz*5.6>0
            const hideTower=id==='freedom' && inFront && lateral<Math.hypot(dx,dz)*9.7
            const hideLift=id==='freedom' && side<0 && camera.position.x<-8.5 && camera.position.z>-15.5 && camera.position.z<3.5
            const hide=inSealed || hideTower || hideLift
            section('tower'+side).root.visible=!hide
            if(side<0)car.visible=!hide
        }
    }
    return {pool,halo,text,metal,solid,sightline,car,switchAnimeSet,animeSetInfo,warmupZone,updateVisibility}
}
