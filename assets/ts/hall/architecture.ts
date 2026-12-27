import { canvasMap } from './render'
import { file } from './resources'
import { cargo, stations, lift, library, galleryIds } from './plan'

export type Room = {
    id:string; title:string; number:string; name:string; accent:string; code:string
    model?:string; variant?:string; article?:string; images?:string[]; demo?:string; action:string; caption:string
}
export type Post = { id:string; title:string; summary:string; url:string; date:string }

export function stationInterior(T:any, scene:any, rooms:Room[], posts:Post[], base:URL, archMats?:any) {
    // All static panels, gantries, handrails and deck markings share instanced geometry.
    const sections = new Map<string,{root:any, batches:Map<any,any[]>}>()
    function section(id:string) {
        if(!sections.has(id)){
            const root=new T.Group()
            sections.set(id,{root,batches:new Map()})
            scene.add(root)
        }
        return sections.get(id)!
    }
    let scope=section('hull')
    const metal=(color:string,roughness=.36,metalness=.66)=>new T.MeshStandardMaterial({color,roughness,metalness})
    const solid=(color:string)=>new T.MeshBasicMaterial({color,toneMapped:true})
    const shared=archMats?.materials
    // v5 High-precision aerospace titanium-aluminum museum palette: pearl-silver bulkhead plates,
    // satin titanium pilasters, anodized gunmetal beams, machined aluminum bevel trims, and champagne gold.
    const plate=shared?.wallCladding || metal('#bcc7d6',.36,.62)
    const pilaster=shared?.pilasterCladding || metal('#93a2b5',.32,.72)
    const beam=shared?.structuralBeam || metal('#525f70',.3,.78)
    const frame=shared?.wallDarkTrim || metal('#445061',.32,.76)
    const dark=metal('#283240',.44,.52)
    const light=shared?.brushedSteel || metal('#d4dde8',.24,.84)
    const brass=shared?.brushedBrass || metal('#d8b784',.25,.86)
    const wood=shared?.flutedWood || metal('#b5906e',.5,.08)
    // Matte refined charcoal architectural stone turntable for 05 Apollo IE (zero harsh glare, grounds tire AO).
    const studioDeck=new T.MeshStandardMaterial({color:'#2c333e',roughness:.84,metalness:.1})
    const marine=metal('#24384e',.46,.42)
    // Standard transparent glass (zero MeshPhysicalMaterial uber-shader overhead on ANGLE D3D11).
    const glassMat=new T.MeshStandardMaterial({
        color:'#dce9f5',transparent:true,opacity:.14,roughness:.08,metalness:.2,
        depthWrite:false,side:T.DoubleSide
    })
    const white=new T.MeshStandardMaterial({color:'#fff6ea',emissive:'#f6e5cc',emissiveIntensity:.65,roughness:.32,metalness:.06})
    const gaugeGlow=new T.MeshStandardMaterial({color:'#ffe5be',emissive:'#f0be7a',emissiveIntensity:.72,roughness:.35,metalness:.1})
    const archiveMatte=new T.MeshStandardMaterial({color:'#2c3543',roughness:.84,metalness:.12})
    const deepGlow=new T.MeshStandardMaterial({color:'#5fb8e2',emissive:'#3b96c8',emissiveIntensity:.58,roughness:.38,metalness:.14})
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
        scope.root.add(m)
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
        scope.root.add(m)
        return m
    }
    const pos=new T.Object3D()
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,mat:any,yaw=0,roll=0,pitch=0)=>{
        pos.position.set(x,y,z);pos.scale.set(w,h,d);pos.rotation.set(pitch,yaw,roll,'YXZ');pos.updateMatrix()
        const { batches }=scope
        if(!batches.has(mat)) batches.set(mat,[])
        batches.get(mat)!.push(pos.matrix.clone())
    }
    const colors=Object.fromEntries(rooms.map(r=>[r.id,brass]))
    const plane=new T.PlaneGeometry()
    function face(map:any,x:number,y:number,z:number,w:number,h:number,yaw=0,horizontal=false,opaque=false,toneMapped=false) {
        const mat=new T.MeshBasicMaterial({map,transparent:!opaque,depthWrite:opaque,toneMapped})
        const m=new T.Mesh(plane,mat)
        m.position.set(x,y,z);m.scale.set(w,h,1)
        m.rotation.set(horizontal?-Math.PI/2:0,yaw,0,'YXZ')
        if(horizontal)m.layers.set(1)
        scope.root.add(m)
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
    // Precision-machined aerospace museum plaque: beveled 45-deg anodized gunmetal ExtrudeGeometry bezel,
    // champagne aerospace gold hairline border, and matte dark-titanium etched nameplate.
    const plaqueMaps=new Map<string,any>()
    function museumPlaque(eyebrow:string,title:string,x:number,y:number,z:number,w:number,h:number,yaw=0,tilt=0,withBacking=true){
        const key=eyebrow+'|'+title+'|'+w.toFixed(2)+'|'+h.toFixed(2)
        if(!plaqueMaps.has(key)){
            const cw=1024,ch=Math.max(256,Math.round(cw*h/w))
            plaqueMaps.set(key,canvasMap(T,cw,ch,c=>{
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
            }))
        }
        const s=Math.sin(yaw),c=Math.cos(yaw)
        if(withBacking){
            const cut=Math.min(.09,h*.14), bv=Math.min(.028,h*.045)
            beveledSlab(w+.18,h+.18,.11,cut,bv,frame,x,y,z,yaw,tilt,false)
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
        scope.root.add(m)
        return m
    }
    const shade=canvasMap(T,256,256,c=>{
        const g=c.createRadialGradient(128,128,0,128,128,128)
        g.addColorStop(0,'white');g.addColorStop(.18,'#ffffffba');g.addColorStop(.52,'#ffffff45');g.addColorStop(1,'#ffffff00')
        c.fillStyle=g;c.fillRect(0,0,256,256)
    })
    const pool=(x:number,y:number,z:number,w:number,d:number,color:string,opacity:number)=>{
        const m=face(shade,x,y,z,w,d,0,true)
        m.material.color.set(color);m.material.opacity=opacity
        if(color!=='#000000')m.material.blending=T.AdditiveBlending
        return m
    }
    function halo(x:number,y:number,z:number,w:number,h:number,color:string){
        const sprite=new T.Sprite(new T.SpriteMaterial({map:shade,color,opacity:.38,transparent:true,blending:T.AdditiveBlending,depthWrite:false}))
        sprite.position.set(x,y,z);sprite.scale.set(w,h,1);scope.root.add(sprite);return sprite
    }
    const circle=(x:number,z:number,r:number,width:number,y:number,mat:any,from=0,length=2*Math.PI)=>{
        const ring=new T.Mesh(new T.RingGeometry(r-width,r,128,1,from,length),mat)
        ring.position.set(x,y,z);ring.rotation.x=-Math.PI/2;ring.layers.set(1);scene.add(ring)
    }
    // Precision-turned multi-step 45-deg beveled LatheGeometry aerospace plinths (eliminates sharp cylinders).
    function lathePlinth(x:number,z:number,r:number,y:number,studio=false) {
        // Outer chamfered titanium-silver skirt + recessed dark shadow groove + beveled upper collar
        const pts=[
            new T.Vector2(r+.04,0),
            new T.Vector2(r,y*.22),
            new T.Vector2(r-.06,y*.42),
            new T.Vector2(r-.11,y*.46),
            new T.Vector2(r-.11,y*.64),
            new T.Vector2(r-.04,y*.70),
            new T.Vector2(r-.08,y*.92),
            new T.Vector2(r-.16,y),
            new T.Vector2(0,y)
        ]
        const body=new T.Mesh(new T.LatheGeometry(pts,72),pilaster)
        body.position.set(x,0,z);body.castShadow=true;body.receiveShadow=true
        scope.root.add(body)
        // Recessed champagne aerospace gold accent ring seated cleanly inside the bevel groove
        const ringGeo=new T.CylinderGeometry(r-.085,r-.085,y*.15,72,1,true)
        const ringMesh=new T.Mesh(ringGeo,brass)
        ringMesh.position.set(x,y*.55,z);ringMesh.receiveShadow=true
        scope.root.add(ringMesh)
        // Flush top deck surface (matte dark charcoal stone for 05 Apollo IE, satin gunmetal for others)
        const cap=new T.Mesh(new T.CircleGeometry(r-.155,72),studio?studioDeck:beam)
        cap.rotation.x=-Math.PI/2;cap.position.set(x,y+.002,z);cap.receiveShadow=true
        scope.root.add(cap)
        // Precision machined champagne-gold inlay ring + subtle deck AO grounding
        circle(x,z,r-.27,.03,y+.005,brass)
        circle(x,z,r+.26,.022,.012,light)
        pool(x,.008,z,r*2.42,r*2.42,'#000000',.44)
        if(!studio)pool(x,y+.008,z,r*1.9,r*1.68,'#000000',.62)
        for(let i=0;i<4;i++) circle(x,z,r+.84,.036,.014,brass,i*Math.PI/2+.36,.84)
    }
    function plinth(x:number,z:number,r:number,y:number,_accent:any,studio=false) {
        lathePlinth(x,z,r,y,studio)
    }
    // Monolithic aerospace titanium-aluminum bulkheads with crisp shadow-gap reveals and champagne gold skirting
    // (placed in 'shell' so outer enclosure receives shadows without blocking overhead skylight sun into interior bays).
    function bulkhead(x:number,z:number,length:number,yaw:number,height:number,window:boolean,_accent:any){
        const prev=scope; scope=section('shell')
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
        scope=prev
    }
    const half=Math.PI*.5
    bulkhead(0,-24,32,0,23,true,brass)
    bulkhead(-29,-24,26,0,14,true,brass)
    bulkhead(27,-24,22,0,11,true,brass)
    bulkhead(-42,-11,26,half,14,true,brass)
    bulkhead(38,-11,26,-half,11,false,brass)
    bulkhead(-29,2,26,Math.PI,14,false,brass)
    for(const x of [19,35])bulkhead(x,2,6,Math.PI,11,false,brass)
    bulkhead(38,17,30,-half,11,true,brass)
    bulkhead(27,32,22,Math.PI,11,true,brass)
    bulkhead(-16,14.5,35,half,13,true,brass)
    bulkhead(16,1,8,-half,13,true,brass)
    bulkhead(16,22.5,19,-half,13,true,brass)
    bulkhead(0,32,32,Math.PI,12,true,brass)
    for(const side of [-1,1]){
        bulkhead(16*side,-20.5,7,-side*half,22,false,brass)
        bulkhead(16*side,-20.5,7,side*half,13,false,brass)
        bulkhead(0,23,18,side*half,12,false,brass)
        bulkhead(0,14,7,side===1?0:Math.PI,13,false,brass)
        for(const x of [-14.5,14.5])bulkhead(x,14,3,side===1?0:Math.PI,13,false,brass)
    }
    function gate(x:number,z:number,yaw:number,width:number,room:Pick<Room,'id'|'title'|'accent'|'number'|'code'>,backTitle='中央大厅',backEye='00  ·  CENTRAL DECK',backY=8.95) {
        const c=Math.cos(yaw),s=Math.sin(yaw)
        const part=(a:number,y:number,b:number,w:number,h:number,d:number,mat:any,roll=0)=>
            box(x+c*a+s*b,y,z-s*a+c*b,w,h,d,mat,yaw,roll)
        // Architectural concrete & brushed-titanium portal lintel with slender champagne-bronze trim.
        part(0,9,0,width+1,4,1.24,plate)
        part(0,10.94,0,width+1.1,.2,1.44,beam)
        for(const sign of [-1,1]) {
            const a=sign*width/2
            part(a,3.65,0,1.0,7.3,1.2,beam)
            part(a,1.65,0,1.22,3.3,1.42,plate)
            part(a-sign*.54,3.65,0,.04,7.1,.94,brass)
            part(a-sign*.82,6.35,0,.46,2.2,1.08,beam,-sign*Math.PI/4)
            part(a,2.68,0,1.26,.16,1.48,brass)
            part(0,7.26,sign*.63,width,.08,.08,brass)
            // Compact museum plaque centered cleanly on the architectural lintel with generous concrete margin.
            const pw=Math.min(width*.56,5.2), ph=1.22
            const eye=sign>0?(room.number+'  ·  '+(room.code||'GALLERY')):backEye
            const ttl=sign>0?room.title:backTitle
            const ty=sign>0?8.95:backY
            museumPlaque(eye,ttl,x+s*sign*.64,ty,z+c*sign*.64,pw,ph,yaw+(sign<0?Math.PI:0))
            part(0,.012,sign*.82,width-1.2,.007,.05,brass)
        }
    }
    gate(-16,-10,half,14,rooms[1]);gate(16,-10,-half,14,rooms[2])
    gate(-8.25,14,Math.PI,9.5,rooms[3]);gate(8.25,14,Math.PI,9.5,rooms[5])

    const east={id:'news',title:'作品长廊',number:'08 – 16',accent:'#d8b684',code:'PROJECTS WING'}
    gate(16,9,-half,8,east,'赛车影棚','05  ·  MOTOR GALLERY')
    // North corridor portal: clean high museum plaque well clear of all low floor-pedestal plaques.
    gate(27,2,Math.PI,10,east,'智能制造工坊','03  ·  ROBOTICS',9.28)
    box(16,12,9,.81,2,8,plate)

    // Overhead structural steel trusses & clean recessed warm architectural light strips
    // (skip white slabs in the east corridor [27,17] so walnut wood baffles stay 100% pure).
    function truss(x:number,z:number,y:number,length:number,yaw:number) {
        const c=Math.cos(yaw),s=Math.sin(yaw)
        for(const h of [y,y+1.24])box(x,h,z,length,.22,.4,beam,yaw)
        const count=Math.ceil(length/2.2),step=length/count
        for(let i=0;i<count;i++){
            const offset=-length/2+(i+.5)*step
            box(x+c*offset,y+.61,z-s*offset,Math.hypot(step,1.2),.12,.18,light,yaw,(i%2?1:-1)*Math.atan2(1.2,step))
        }
    }
    for(const [x,z,w,d,h] of [[0,-11.5,32,25,23],[-29,-11,26,26,14],[27,-11,22,26,11],[0,7.5,32,13,13],[0,23,32,18,12],[27,17,22,30,11]]){
        for(const t of [-.46,0,.46])truss(x,z+d*t,h-1.35,w,0)
        // Outer roof deck sits in 'shell' (castShadow=false) so skylight sun streams through trusses cleanly.
        scope=section('shell')
        for(let a=-w/2+1;a<w/2;a+=2.4){
            box(x+a,h+.35,z,2.32,.26,d,beam)
        }
        scope=section('hull')
        // Clean slim linear skylight coffers in main bays; omit in east wing (x=27,z=17) where walnut baffles live.
        if(!(x===27 && z===17)){
            for(const sign of [-1,1]){
                const xx=x+w*.32*sign
                box(xx,h-1.56,z,.42,.26,d,beam)
                box(xx,h-1.71,z,.14,.05,d*.84,white)
            }
        }
    }
    for(const side of [-1,1]){
        // The stepped roof above the two side doors has tall architectural clerestory mullions
        // unified in brushed gunmetal & satin titanium (no pale flat eave strip or matte blue girder).
        const edge=side*16
        box(edge,11.5,-10,1.0,1,14,frame)
        box(edge,12.04,-10,.92,.07,14,brass)
        box(edge,22.24,-8,1.1,1.9,18,frame)
        for(const z of [-17,-13.45,-10,-6.55,-3,1]){
            box(edge,16.65,z,.58,10.2,.34,frame)
            box(edge-side*.32,16.65,z,.08,10.2,.12,pilaster)
        }
        box(edge,12.03,-5,.74,.25,12,frame)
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
        scope=section('tower'+side)
        const a=side*9.9
        // Heavy 45-deg chamfered armor base plinth + soft grounded deck AO contact disc
        beveledColumn(3.3,3.95,1.05,.46,.045,beam,a,.525,-17,true)
        beveledColumn(2.85,3.5,.28,.4,.03,brass,a,1.16,-17,false)
        pool(a,.01,-17,5.4,6.2,'#000000',.56)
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
        }
        for(let y=1.3;y<19.4;y+=.52)box(a-side*1.2,y,-17,.07,.038,.96,light)
        // Three cantilevered beveled service decks with 45-deg structural corbel gussets underneath
        for(const y of [3.8,8.8,15.5]){
            const recessed=side<0 && y>12
            const px=recessed?a-.32:a, pw=recessed?2.9:3.5
            beveledColumn(pw,4.36,.24,.24,.03,beam,px,y,-17,true)
            box(px,y-.11,-14.8,pw-.3,.07,.08,brass)
            // 45-deg underside structural corbel brackets connecting platform smoothly into tower body
            for(const k of [-1,1])box(px+k*(pw*.32),y-.44,-15.18,.16,.72,.68,beam,0,0,.68)
            box(px,y+.98,-14.86,pw-.36,.032,.038,light)
            for(let i=-2;i<=2;i++)box(px+i*(pw*.22),y+.49,-14.86,.036,.94,.036,light)
        }
        scope=section('hull')
    }
    box(0,22.35,1,32,1.5,1,frame)
    // Brushed titanium & gunmetal lobby transition girder (eliminates matte blue flat beam on balcony right).
    box(0,13.5,1,32,.92,.8,frame)
    box(0,13.06,1,32,.08,.86,pilaster)
    box(0,13.94,1,32,.05,.86,brass)
    for(let x=-16;x<=16;x+=4)box(x,17.8,1,.34,8.7,.56,frame)
    // Wide architectural soffit beam closing the transition to the south galleries.
    box(0,12,14,32,1.88,.62,pilaster)

    // Panoramic west-side frameless glass lift and 12.8m cantilevered observation terrace.
    // Guide rails live ONLY on the west wall side (x = lx - 1.38) so the east/Gundam viewing side
    // has ZERO foreground columns or rails obstructing Freedom Gundam.
    function glassPane(x:number,y:number,z:number,w:number,h:number,yaw=0){
        const pane=new T.Mesh(plane,glassMat)
        pane.position.set(x,y,z);pane.scale.set(w,h,1);pane.rotation.y=yaw
        pane.renderOrder=4
        scope.root.add(pane)
        return pane
    }
    scope=section('tower-1')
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
    // Refined architectural glass-and-bronze lift stele at ground entry (zero giant floating yellow "12.8 M" above).
    box(lx,1.0,shaftBack+.04,.07,2.0,.07,beam)
    museumPlaque('OBSERVATION LIFT  ·  +12.8 M','观景升降梯',lx,1.88,shaftBack+.08,1.76,.62,0)
    const landing=lz+1.42,length=Math.max(.8,end-landing),middle=(end+landing)/2
    box(deckX,top-.13,middle,deckW,.24,length,plate)
    box(deckX,top-.28,middle,deckW-.14,.07,length,beam)
    for(const railX of [westRail,eastRail]){
        box(railX,top-.13,middle,.08,.28,length,beam)
        box(railX,top+.04,middle,.055,.08,length,beam)
        box(railX,top+.04,middle,.062,.02,length,brass)
        // Frameless laminated glass balustrade + slender brushed silver-titanium cap handrail at +1.02m.
        box(railX,top+1.02,middle,.028,.028,length,light)
        glassPane(railX,top+.545,middle,length-.04,.91,half)
    }
    // South overlook frameless glass balustrade.
    box(deckX,top+.04,end,deckW,.08,.055,beam)
    box(deckX,top+1.02,end,deckW-.06,.028,.028,light)
    glassPane(deckX,top+.545,end,deckW-.08,.91,0)
    // Single slender brushed-steel tension rod on the west outer corner only (keeps east Gundam panorama 100% open).
    box(westRail,top+3.65,end-.06,.028,7.15,.028,light)
    box(westRail,top+7.1,end-.06,.1,.18,.12,brass)

    scope=section('lift')
    const car=scope.root
    box(deckX,-.09,lz,deckW,.22,2.84,plate)
    box(deckX,.035,lz,deckW-.2,.014,2.64,wood)
    for(const railX of [westRail,eastRail]){
        box(railX,.05,lz,.06,.1,2.8,beam)
        box(railX,.09,lz,.066,.02,2.78,brass)
        box(railX,1.02,lz,.028,.028,2.78,light)
        glassPane(railX,.555,lz,2.72,.9,half)
    }
    box(deckX,.05,lz-1.36,deckW-.06,.1,.06,beam)
    box(deckX,1.02,lz-1.36,deckW-.06,.028,.028,light)
    glassPane(deckX,.555,lz-1.36,deckW-.1,.9,0)
    // Subtle recessed brass threshold bars on lift deck.
    for(const sign of [-1,1])box(deckX,.048,lz+sign*1.33,deckW-.24,.014,.055,brass)
    scope=section('hull')
    for(let i=0;i<3;i++)box(lx,.012,lz+1.72+i*.46,1.3,.008,.05,brass)
    // =========================================================================
    // ORBITAL ARCHIVE STATION ("作品档案") — x ∈ [-3.15, 3.15], z ∈ [12.55, 13.85]
    // Sculpted beveled reception console, 3 aerospace touch terminals, turned brass reading lamp,
    // hardcover archival volumes, and recessed tri-bay matte gallery alcove wall (zero specular glare).
    // =========================================================================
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
    pool(ax,.009,deskZ-.08,7.1,2.35,'#000000',.54)
    // Refined champagne-bronze crest plaque mounted flush on the desk front fascia (never blocks the center terminal)
    museumPlaque('ARCHIVE  ·  14 WORKS','作品档案',ax,.74,deskZ-.65,.98,.26,Math.PI,0)

    // 2) Three tilted embedded aerospace touch retrieval terminals (main center + angled wing consoles)
    function archiveTerminal(tx:number,tz:number,w:number,h:number,yaw:number,mode:'index'|'map'|'stats'){
        const tilt=-.56
        // Beveled gunmetal wedge stand + beveled screen bezel
        beveledSlab(w+.14,h+.12,.07,.04,.018,frame,tx,1.29,tz,yaw,tilt,false)
        box(tx,1.16,tz+.06,w*.56,.11,.14,beam,yaw)
        const scrMap=canvasMap(T,512,320,c=>{
            const bg=c.createLinearGradient(0,0,0,320)
            bg.addColorStop(0,'#131c28');bg.addColorStop(1,'#0d141e')
            c.fillStyle=bg;c.fillRect(0,0,512,320)
            c.strokeStyle='rgba(216,184,132,.48)';c.lineWidth=2
            c.strokeRect(10,10,492,300)
            c.fillStyle='rgba(216,184,132,.14)';c.fillRect(10,10,492,38)
            c.fillStyle='#dfc292';c.font='600 15px monospace';c.textAlign='left';c.textBaseline='middle'
            const header=mode==='index'?'ORBITAL ARCHIVE  //  14 WORKS INDEX':mode==='map'?'SECTOR GRAPH  //  01–16 CONSTELLATION':'ARCHIVE TELEMETRY  //  CATALOG'
            c.fillText(header,24,29)
            if(mode==='index'){
                const items=[['01','自由高达 · 机甲工坊'],['02','自然选择号 · 深空船坞'],['04','Mimir · 研究中枢'],['05','Apollo IE · 赛车影棚'],['07','Mytime · 专注工作台'],['14','时光相册 · 光影暗房']]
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
        scope.root.add(sm)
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
    lampBase.position.set(lampX,1.12,lampZ);lampBase.castShadow=true;lampBase.receiveShadow=true
    scope.root.add(lampBase)
    box(lampX,1.38,lampZ+.03,.032,.5,.032,beam,0,0,-.14)
    box(lampX+.09,1.67,lampZ-.05,.028,.34,.028,light,0,-.42,.38)
    beveledSlab(.56,.075,.16,.02,.015,frame,lampX+.22,1.76,lampZ-.12,Math.PI-.18,0,true)
    box(lampX+.22,1.718,lampZ-.12,.48,.018,.1,white,Math.PI-.18)

    // 4) Standing hardcover archival volumes, bronze bookends, and index card tray on the right side
    const bookColors=[metal('#2d3e52',.64,.14),metal('#5c636c',.68,.1),metal('#523c2f',.66,.08),metal('#3a4859',.62,.16),metal('#583539',.64,.1)]
    const bookSpecs=[
        {x:2.12,h:.34,w:.058,d:.24,c:0},{x:2.19,h:.38,w:.062,d:.25,c:1},{x:2.26,h:.31,w:.052,d:.23,c:2},
        {x:2.33,h:.36,w:.064,d:.25,c:3},{x:2.40,h:.33,w:.056,d:.24,c:4},{x:2.47,h:.37,w:.06,d:.25,c:0},{x:2.55,h:.30,w:.054,d:.23,c:1}
    ]
    for(const bk of bookSpecs){
        box(ax+bk.x,1.12+bk.h*.5,deskZ+.08,bk.w,bk.h,bk.d,bookColors[bk.c])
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
    museumPlaque('BEITIAN  ·  ARCHIVE  ·  '+String(posts.length).padStart(2,'0')+' WORKS','作品档案',ax,4.12,13.42,3.45,.88,Math.PI)

    // Center bay: 14-Works Orbital Star-Chart Index Wall Plate (low-glare toneMapped:true)
    const matrixMap=canvasMap(T,1024,640,c=>{
        const bg=c.createLinearGradient(0,0,0,640)
        bg.addColorStop(0,'#1b2330');bg.addColorStop(1,'#141b25')
        c.fillStyle=bg;c.fillRect(0,0,1024,640)
        c.strokeStyle='rgba(216,184,132,.42)';c.lineWidth=2
        c.strokeRect(18,18,988,604)
        // Subtle orbital meridian lines behind the 14-work index cards
        c.strokeStyle='rgba(130,178,220,.14)';c.lineWidth=1.2
        c.beginPath();c.ellipse(512,328,420,210,0,0,Math.PI*2);c.stroke()
        c.beginPath();c.ellipse(512,328,280,140,0,0,Math.PI*2);c.stroke()
        c.fillStyle='#dfc292';c.font='600 20px monospace';c.textAlign='left';c.textBaseline='middle'
        c.fillText('CATALOG MATRIX  //  14 ARCHIVED WORKS  ·  01 — 16',42,54)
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
    scope.root.add(matrixMesh)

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
                box(bx+ox,sy+.022+bh*.5,13.45,.12,bh,.2,bookColors[(j+tier+(side>0?2:0))%bookColors.length])
                box(bx+ox,sy+.022+bh*.72,13.345,.095,.018,.01,brass)
            }
        }
    }
    // Sculpted beveled aerospace titanium + champagne gold + walnut low piers (matching plan.ts cargo footprints).
    for(const [x,z,w,d] of cargo){
        beveledColumn(w*.94,d*.94,.54,.2,.032,pilaster,x,.27,z,true)
        beveledColumn(w*.98,d*.98,.06,.22,.016,brass,x,.56,z,false)
        beveledColumn(w*.9,d*.9,.09,.18,.02,wood,x,.63,z,false)
        pool(x,.009,z,w*1.85,d*1.85,'#000000',.56)
    }

    const plinthHeights={freedom:.29,models:.085,mimir:.47,arms:.15,whale:.26,mytime:.26}
    for(const [id,h] of Object.entries(plinthHeights)){
        const p=stations[id];plinth(p.x,p.z,p.radius,h,colors[id],id==='models')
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
    // Refined architectural wall plaques for side bays (replaces floating raw lettering).
    museumPlaque('05  ·  MOTOR GALLERY','赛车影棚',15.32,5.3,1,3.4,.96,-half)
    museumPlaque('07  ·  FOCUS LAB','专注工作台',-15.32,5.3,6.5,3.4,.96,half)
    // Walk-through project wing: open walnut ceiling (ZERO hanging subway signs, ZERO white ceiling boxes).
    // Each exhibit receives an angled museum-grade architectural floor plaque right on its plinth perimeter.
    scope=section('east')
    for(const x of [23.65,30.35])for(const side of [-1,1]){
        box(x+side*.77,.009,17,.026,.006,28.4,brass)
    }
    const eastRooms=rooms.filter(r=>galleryIds.includes(r.id))
    const eastPlinthGeo=new T.LatheGeometry([
        new T.Vector2(1.76,0),new T.Vector2(1.73,.06),new T.Vector2(1.68,.11),
        new T.Vector2(1.64,.14),new T.Vector2(1.64,.19),new T.Vector2(1.70,.22),
        new T.Vector2(1.65,.25),new T.Vector2(0,.25)
    ],56)
    const flangeGeo=new T.LatheGeometry([
        new T.Vector2(.105,0),new T.Vector2(.10,.018),new T.Vector2(.072,.04),new T.Vector2(.042,.068),new T.Vector2(0,.068)
    ],32)
    for(const r of eastRooms){
        const {x,z,radius}=stations[r.id]
        const rim=new T.Mesh(eastPlinthGeo,pilaster)
        rim.position.set(x,0,z);rim.castShadow=true;rim.receiveShadow=true;scope.root.add(rim)
        circle(x,z,radius-.12,.028,.254,brass)
        circle(x,z,radius+.14,.018,.012,light)
        pool(x,.008,z,radius*2.4,radius*2.4,'#000000',.44)
        pool(x,.255,z,3.25,3.0,'#000000',.55)
        // Sleek aerospace museum pedestal plaque with turned champagne-gold flange collar echoing the plinth ring
        const px=x-1.26, pz=z+1.26
        beveledColumn(.34,.24,.042,.05,.012,beam,px,.021,pz,false)
        const collar=new T.Mesh(flangeGeo,brass)
        collar.position.set(px,.04,pz);collar.receiveShadow=true;scope.root.add(collar)
        box(px,.5,pz,.044,.88,.038,light)
        museumPlaque(r.number+'  ·  '+r.code,r.title,px,.98,pz,.88,.44,.28,-.52)
    }
    museumPlaque('08 – 16  ·  CURATED EXHIBITS','作品长廊',27,7.2,31.38,5.6,1.3,Math.PI)
    scope=section('hull')
    // Slipway below the suspended starship (clean architectural titanium & warm bronze drydock cradles).
    const dock=stations.starship
    const {x:dx,z:dz}=dock
    box(dx,.36,dz,6.2,.72,19,beam)
    for(const side of [-1,1]){
        box(dx+3*side,.75,dz,.16,.12,19,brass)
        box(dx+2.62*side,.75,dz,.12,.09,18.7,plate)
        for(let i=-4;i<=4;i++) {
            const z=dz+i*2.04
            box(dx+2.3*side,1.13,z,.96,1.42,.44,plate,0,side*.55)
            box(dx+2*side,1.8,z,.62,.08,.42,brass)
        }
        // Parked overhead gantry clamps raised cleanly to y=9.95 so they never occlude the 02 wall plaque.
        for(const i of [-1,1]){
            const z=dz+i*7.8
            box(dx+5*side,11.72,z,.34,3.56,.44,beam,0,-side*.18)
            box(dx+4.6*side,9.95,z,.94,.34,.66,beam)
            box(dx+4.6*side,9.76,z,.76,.06,.52,brass)
        }
        box(dx+5*side,13,dz,.52,.44,19,beam)
    }
    museumPlaque('02  ·  ORBITAL DOCK','深空船坞',-41.24,8.55,-11,5.8,1.36,half)
    museumPlaque('03  ·  ROBOTICS','智能制造工坊',37.28,7.95,-10,5.2,1.28,-half)
    // Clean-room architectural concrete + walnut instrumentation credenza in Bay 03 (matches service [34.6,-9.8,2,10]).
    box(34.6,.56,-9.8,1.94,1.12,9.8,plate)
    box(34.6,1.15,-9.8,2.0,.06,9.88,brass)
    box(34.6,1.21,-9.8,1.9,.08,9.76,wood)
    // Exhibition prints use tone-mapped low-glare museum materials inside recessed dark mats.
    function galleryBoard(map:any,x:number,y:number,z:number,w:number,h:number,yaw:number,tint='#d0dae4'){
        const mat=new T.MeshBasicMaterial({map,color:tint,toneMapped:true})
        const m=new T.Mesh(plane,mat)
        m.position.set(x,y,z);m.scale.set(w,h,1);m.rotation.set(0,yaw,0,'YXZ')
        scope.root.add(m)
        return m
    }
    function print(url:string,x:number,y:number,z:number,w:number,h:number,yaw:number,tint='#d2dce6',sill:any=plate){
        const s=Math.sin(yaw),c=Math.cos(yaw)
        box(x,y,z,w+.34,h+.36,.16,frame,yaw)
        box(x+s*.05,y,z+c*.05,w+.1,h+.1,.07,dark,yaw)
        box(x,y-h/2-.14,z,w+.3,.028,.21,sill,yaw)
        new T.TextureLoader().load(file(base,url),(map:any)=>{
            const ratio=map.image.width/map.image.height
            map.colorSpace=T.SRGBColorSpace; map.anisotropy=4
            galleryBoard(map,x+s*.105,y,z+c*.105,Math.min(w,h*ratio),Math.min(h,w/ratio),yaw,tint)
        },undefined,()=>text('IMAGE  /  OFFLINE',x+s*.105,y,z+c*.105,w*.7,.3,'#ffb767',yaw))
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
                print(url+f,fp.x,fp.y,fp.z,fp.w,fp.h,fp.yaw,'#d6dfe8',brass)
            }
            if(r.id==='mytime'&&mytimePanels[i]){
                const mp=mytimePanels[i]
                print(url+f,-15.25,mp.y,mp.z,mp.w,mp.h,half,'#cad6e4',colors.mytime)
            }
            if(r.id==='arms'&&armsPanels[i]){
                const ap=armsPanels[i]
                print(url+f,37.3,ap.y,ap.z,ap.w,ap.h,-half,'#cfd9e3',brass)
            }
            if(r.id==='mimir')print(url+f,-13.2+i*5.17,3.1,31.24,4.56,2.86,Math.PI,'#7e8a98',colors.mimir)
        })
    }
    // Bay 06 Blue Whale Deep-Sea Sanctuary: stepped architectural light ribs, bathymetric backdrop,
    // framed pelagic study anchors, and layered indirect ocean-blue wall-wash lighting.
    const whaleBackdrop=canvasMap(T,1024,512,c=>{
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
    box(8,1.22,31.32,11.6,.04,.16,deepGlow)
    box(8,6.88,31.32,11.6,.04,.16,deepGlow)
    galleryBoard(whaleBackdrop,8,4.05,31.3,11.2,5.3,Math.PI,'#c8d8e8')
    for(const rx of [1.45,2.55,13.45,14.55]){
        box(rx,4.05,31.36,.24,6.9,.34,marine)
        box(rx+(rx<8?.13:-.13),4.05,31.26,.032,6.4,.05,deepGlow)
    }
    for(const x of [3.8,8,12.2])pool(x,.016,30.65,4.2,2.6,'#2ca8ff',.24)
    // West dividing wall (x = 0.48, facing +X): 3 curated pelagic study plates + vertical architectural light ribs.
    const studyTitles=['SILHOUETTE  /  01','ACOUSTIC WAVE  /  02','DEPTH STRATA  /  03']
    studyTitles.forEach((caption,idx)=>{
        const pz=18.8+idx*4.8
        const studyMap=canvasMap(T,512,360,c=>{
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
        pool(1.25,.016,pz,2.2,3.4,'#2aa4ff',.22)
    })
    for(const rz of [16.3,21.2,26.0,30.7]){
        box(.48,3.95,rz,.26,6.8,.22,marine)
        box(.62,3.95,rz,.035,6.2,.045,deepGlow)
    }
    // East wall matching architectural ribs and cool pelagic floor-grazing wash (x = 15.52, facing -X).
    for(const rz of [17.2,21.4,25.6,29.8]){
        box(15.52,3.95,rz,.26,6.8,.22,marine)
        box(15.38,3.95,rz,.035,6.2,.045,deepGlow)
        pool(14.7,.016,rz,2.2,3.4,'#2aa4ff',.2)
    }
    box(15.48,2.48,23.5,.09,.042,14.6,deepGlow)
    // Refined fair-faced concrete & warm walnut architectural archive consoles in Bay 04 (Mimir)
    // (replaces legacy black server racks while matching service footprints [-8,30.9,13,1.7] & [-14.65,24,2,9]).
    box(-8,.54,30.9,12.8,1.08,1.56,plate)
    box(-8,1.11,30.9,12.92,.05,1.64,brass)
    box(-8,1.17,30.9,12.76,.08,1.52,wood)
    box(-14.65,.58,24,1.86,1.16,8.8,plate)
    box(-14.65,1.19,24,1.92,.05,8.88,brass)
    box(-14.65,1.25,24,1.82,.08,8.74,wood)
    museumPlaque('04  ·  RESEARCH ARCHIVE','研究中枢',-8,8.6,31.32,4.8,1.24,Math.PI)
    museumPlaque('06  ·  DEEP GALLERY','蓝鲸展厅',8,8.6,31.32,4.8,1.24,Math.PI)

    const cube=new T.BoxGeometry()
    const shadowCasters=new Set<any>([plate,pilaster,beam,frame,wood])
    for(const [secId,{root,batches}] of sections.entries())for(const [mat,matrices] of batches){
        const group=new T.InstancedMesh(cube,mat,matrices.length)
        matrices.forEach((m,i)=>group.setMatrixAt(i,m))
        group.receiveShadow=mat.isMeshStandardMaterial===true
        group.castShadow=secId!=='lift' && secId!=='shell' && shadowCasters.has(mat)
        group.computeBoundingSphere()
        root.add(group)
    }
    function sightline(id:string,camera:any) {
        // Only remove the near service tower / panoramic lift if it would occlude Freedom in orbit mode.
        for(const side of [-1,1]){
            const dx=camera.position.x*side,dz=camera.position.z-stations.freedom.z
            const lateral=Math.abs(dx*5.6+dz*9.9)
            const inFront=dx*9.9-dz*5.6>0
            const hideTower=id==='freedom' && inFront && lateral<Math.hypot(dx,dz)*9.7
            const hideLift=id==='freedom' && side<0 && camera.position.x<-8.5 && camera.position.z>-15.5 && camera.position.z<3.5
            const hide=hideTower || hideLift
            section('tower'+side).root.visible=!hide
            if(side<0)car.visible=!hide
        }
    }
    return {pool,halo,text,metal,solid,sightline,car}
}
