import { file } from './resources'
import { canvasMap } from './render'

// RGB comes from the Cycles studio. The alpha channel holds camera depth,
// so projecting a wheel never stamps it onto the far side of the paintwork.
const projection=`
varying vec3 studioPoint;
uniform sampler2D viewA,viewB,viewC,viewD;
uniform mat3 camA,camB,camC,camD;
uniform vec4 weights,aspects;
uniform vec3 repaint;
void sampleStudio(sampler2D photo,mat3 basis,float weight,float aspect,inout vec4 result){
    if(weight<.001)return;
    vec3 q=basis*studioPoint;
    vec2 uv=vec2(.5)+q.xy*vec2(1.,aspect)*(9./6.18)/(9.-q.z);
    vec4 pixel=texture2D(photo,uv);
    float error=abs((pixel.a*255.-160.)/32.-q.z);
    float visible=1.-smoothstep(.044,.137,error);
    result+=vec4(pixel.rgb,1.)*(visible*weight);
}
`
const applyStudio=`
    vec4 sum=vec4(0.);
    sampleStudio(viewA,camA,weights.x,aspects.x,sum);
    sampleStudio(viewB,camB,weights.y,aspects.y,sum);
    sampleStudio(viewC,camC,weights.z,aspects.z,sum);
    sampleStudio(viewD,camD,weights.w,aspects.w,sum);
    vec3 studio=sum.rgb/max(.0001,sum.a);
    if(repaint.r>=0.){
        float lum=dot(studio,vec3(.2126,.7152,.0722));
        float hi=max(studio.r,max(studio.g,studio.b));
        float lo=min(studio.r,min(studio.g,studio.b));
        float sat=(hi-lo)/max(.001,hi);
        float paintLum=dot(repaint,vec3(.2126,.7152,.0722));
        float normLum=mix(max(.28,paintLum),1.,.32);
        vec3 pigment=min(repaint*(.92/normLum),vec3(1.85));
        float clearcoat=clamp(smoothstep(.26,.86,lum)*(1.-.48*sat)+smoothstep(.66,.96,lum)*.65,0.,1.);
        float lightLift=smoothstep(.58,.92,paintLum)*.48;
        float darkFlop=mix(pow(max(lum,.0001),1.14),lum,smoothstep(.04,.34,lum));
        float shade=mix(darkFlop,pow(max(lum,.0001),.82),lightLift);
        vec3 coat=mix(pigment*1.2,vec3(1.04),clearcoat);
        studio=clamp(coat*shade,0.,1.25);
    }
    gl_FragColor.rgb=mix(gl_FragColor.rgb,studio,smoothstep(.004,.18,sum.a));
`

function buildContactShadow(T:any, center:any) {
    const W=5.88, D=3.12
    const tex=canvasMap(T,512,512,c=>{
        c.clearRect(0,0,512,512)
        const toX=(x:number)=>(.5+x/W)*512
        const toY=(z:number)=>(.5+z/D)*512
        const ellipse=(x:number,z:number,rx:number,rz:number,inner:string,mid:string,outer='rgba(2,6,14,0)')=>{
            c.save()
            c.translate(toX(x),toY(z))
            c.scale(rx/W*512,rz/D*512)
            const g=c.createRadialGradient(0,0,0,0,0,1)
            g.addColorStop(0,inner);g.addColorStop(.56,mid);g.addColorStop(1,outer)
            c.fillStyle=g
            c.beginPath();c.arc(0,0,1,0,Math.PI*2);c.fill()
            c.restore()
        }
        // Broad soft studio turntable ambient occlusion penumbra (stays cleanly inside the r=2.96m ring).
        ellipse(0,0,2.86,1.5,'rgba(1,4,9,.68)','rgba(2,5,11,.3)')
        // Deep sculpted underbody monocoque, front splitter (+X), and rear diffuser (-X) occlusion.
        ellipse(0,0,2.48,1.15,'rgba(0,2,6,.94)','rgba(1,3,8,.62)')
        ellipse(1.66,0,1.12,1.08,'rgba(0,2,6,.86)','rgba(1,3,8,.44)')
        ellipse(-1.62,0,1.08,1.04,'rgba(0,2,6,.84)','rgba(1,3,8,.42)')
        // Four heavy grounded tire contact shadows at the exact IE-Rubber ground contact coordinates.
        for(const [tx,tz] of [[1.36,-.82],[1.36,.82],[-1.34,-.84],[-1.34,.84]]){
            ellipse(tx,tz,.66,.4,'rgba(0,1,4,.9)','rgba(1,3,7,.42)')
            ellipse(tx,tz,.38,.23,'rgba(0,0,1,.98)','rgba(0,1,4,.82)')
        }
    })
    const mat=new T.MeshBasicMaterial({
        map:tex,transparent:true,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
    })
    const mesh=new T.Mesh(new T.PlaneGeometry(W,D),mat)
    mesh.rotation.x=-Math.PI/2
    mesh.position.set(0,-center.y+.011,0)
    mesh.renderOrder=3
    mesh.raycast=()=>{}
    return mesh
}

type Plate={key:string; map:any; matrix:any; aspect:number; ready:boolean; used:number}
const turns=Math.PI*2
const sharedProgramKey=()=>'apollo-studio-projection-v2'

// Preload the 4 Cycles projection plates facing the Bay 05 arrival viewpoint in parallel with apollo.glb
// so the Golden Dragon paintwork renders immediately on mount without waiting for a second serial round-trip.
const prefetchedApolloImgs=new Map<string,{img:HTMLImageElement;loaded:boolean;failed:boolean;cbs:Array<()=>void>}>()
const APOLLO_ARRIVAL_PLATES=['v10-20','v10-21','v10-19','v10-22'] as const

export function prefetchApolloArrival(base:URL){
    if(typeof Image==='undefined')return
    for(const key of APOLLO_ARRIVAL_PLATES){
        if(prefetchedApolloImgs.has(key))continue
        const img=new Image()
        img.decoding='async'
        ;(img as any).fetchPriority='high'
        const rec={img,loaded:false,failed:false,cbs:[] as Array<()=>void>}
        img.onload=()=>{
            rec.loaded=true
            const list=rec.cbs.splice(0)
            for(const cb of list)cb()
        }
        img.onerror=()=>{
            rec.failed=true
            rec.cbs.length=0
        }
        img.src=file(base,'models/hall/apollo/'+key+'.webp')
        prefetchedApolloImgs.set(key,rec)
    }
}

export function studioCar(T:any, root:any, center:any, base:URL) {
    root.userData.exhibitId='models'
    const loader=new T.TextureLoader()
    const cache=new Map<string,Plate>()
    const origin=new T.Vector3()
    const inverse=new T.Matrix4()
    const weights=new T.Vector4(),aspects=new T.Vector4()
    const tint=new T.Vector3(-1,-1,-1)
    const accentTint=new T.Vector3(-1,-1,-1)
    const noRepaint=new T.Vector3(-1,-1,-1)
    const tempColor=new T.Color()
    const uniforms:Record<string,{value:any}>={toStudio:{value:inverse},weights:{value:weights},aspects:{value:aspects}}
    for(const id of 'ABCD'){
        uniforms['view'+id]={value:null}
        uniforms['cam'+id]={value:new T.Matrix3()}
    }
    const names=['金龙原漆','熔岩红','深海蓝','珍珠白']
    const colors=['#dfa052','#ff2442','#0098cc','#edf5ff']
    const accentColors=['#4d1c2e','#5e0a1b','#072a47','#2f435a']
    let paint=0,body:any,accentMat:any,stamp=0
    let readyCount=0,lastReadyCount=-1
    let lastCamX=1e9,lastCamY=1e9,lastCamZ=1e9,wasOpening=true
    root.updateMatrixWorld(true)
    inverse.makeTranslation(center.x,center.y-.56,center.z).multiply(root.matrixWorld.clone().invert())
    root.traverse((m:any)=>{
        if(!m.isMesh||!m.material)return
        m.userData.exhibitId='models'
        const mat=m.material,name=mat.name||''
        const coated=name==='IE-Paint'
        const chameleon=name==='IE-DarkChameleon'
        if(coated)body=mat
        if(chameleon)accentMat=mat
        mat.color?.set(coated?colors[0]:chameleon?accentColors[0]:/Glass/.test(name)?'#1d2936':/Gold/.test(name)?'#c48745':
            /Red/.test(name)?'#ed1b32':/Metal|Titanium|Chrome|LEDWhite/.test(name)?'#8999aa':'#17161c')
        mat.metalness=coated?.58:chameleon?.56:.52
        mat.roughness=coated?.24:chameleon?.28:name==='IE-Rubber'?.89:.34
        const repaintTarget=coated?tint:chameleon?accentTint:noRepaint
        mat.customProgramCacheKey=sharedProgramKey
        mat.onBeforeCompile=(shader:any)=>{
            Object.assign(shader.uniforms,uniforms,{repaint:{value:repaintTarget}})
            shader.vertexShader='uniform mat4 toStudio; varying vec3 studioPoint;\n'+shader.vertexShader.replace(
                '#include <project_vertex>', 'studioPoint=(toStudio*modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>')
            shader.fragmentShader=projection+shader.fragmentShader.replace('#include <tonemapping_fragment>',
                '#include <tonemapping_fragment>\n'+applyStudio)
        }
    })
    root.add(buildContactShadow(T,center))
    function change(){
        paint=(paint+1)%colors.length
        const primary=colors[paint]
        const secondary=accentColors[paint]
        if(body?.color)body.color.set(primary)
        if(accentMat?.color)accentMat.color.set(secondary)
        if(!paint){
            tint.set(-1,-1,-1)
            accentTint.set(-1,-1,-1)
        }else {
            if(body?.color){
                tint.set(body.color.r,body.color.g,body.color.b)
            }else {
                tempColor.set(primary)
                tint.set(tempColor.r,tempColor.g,tempColor.b)
            }
            if(accentMat?.color){
                accentTint.set(accentMat.color.r,accentMat.color.g,accentMat.color.b)
            }else {
                tempColor.set(secondary)
                accentTint.set(tempColor.r,tempColor.g,tempColor.b)
            }
        }
        return names[paint]
    }
    function get(e:number,index:number,n:number){
        const i=index%n, key='v'+e+'-'+String(i).padStart(2,'0')
        let item=cache.get(key)
        if(!item){
            const yaw=i*turns/n,pitch=e*Math.PI/180
            const s=Math.sin(yaw),c=Math.cos(yaw),sb=Math.sin(pitch),cb=Math.cos(pitch)
            const matrix=new T.Matrix3().set(c,0,-s,-s*sb,cb,-c*sb,s*cb,sb,c*cb)
            let map:any
            const pre=prefetchedApolloImgs.get(key)
            if(pre && !pre.failed){
                map=new T.Texture(pre.img)
                map.colorSpace=T.SRGBColorSpace
                map.generateMipmaps=false;map.minFilter=T.LinearFilter
                const entry:Plate={key,map,matrix,aspect:e===10?16/9:e===39?896/832:1,ready:pre.loaded,used:stamp}
                if(pre.loaded){
                    map.needsUpdate=true
                    readyCount++
                }else {
                    pre.cbs.push(()=>{
                        entry.ready=true
                        map.needsUpdate=true
                        readyCount++
                    })
                }
                item=entry
                cache.set(key,item)
            }else {
                const entry:Plate={key,map:null,matrix,aspect:e===10?16/9:e===39?896/832:1,ready:false,used:stamp}
                map=loader.load(file(base,'models/hall/apollo/'+key+'.webp'),()=>{entry.ready=true;readyCount++},
                    undefined,()=>console.warn('赛车视角载入失败，使用车身材质',key))
                map.colorSpace=T.SRGBColorSpace
                map.generateMipmaps=false;map.minFilter=T.LinearFilter
                entry.map=map
                item=entry
                cache.set(key,item)
            }
        }
        item.used=stamp
        return item
    }
    function tick(camera:any, opening=false){
        if(opening){
            wasOpening=true
            return
        }
        const px=camera.position.x,py=camera.position.y,pz=camera.position.z
        const dx=px-lastCamX,dy=py-lastCamY,dz=pz-lastCamZ
        const d2=dx*dx+dy*dy+dz*dz
        if(!wasOpening && d2<1e-4 && readyCount===lastReadyCount)return
        wasOpening=false
        lastCamX=px;lastCamY=py;lastCamZ=pz
        lastReadyCount=readyCount
        stamp++
        origin.copy(camera.position).applyMatrix4(inverse)
        const distSq=origin.lengthSq()
        // Avoid pulling 37 Cycles projection plates during the opening screen or from far-away wings (> 22m).
        if(distSq>484)return
        const angle=(Math.atan2(origin.x,origin.z)/turns+1)%1
        const pitch=Math.atan2(origin.y,Math.hypot(origin.x,origin.z))*360/turns
        weights.set(0,0,0,0)
        let count=0
        function select(p:Plate,w:number){
            if(!p.ready||w<.001)return
            const slot='ABCD'[count]
            uniforms['cam'+slot].value=p.matrix
            uniforms['view'+slot].value=p.map
            aspects.setComponent(count,p.aspect)
            weights.setComponent(count++,w)
        }
        function ring(e:number,n:number,w:number){
            if(w<.001)return
            const index=Math.floor(angle*n),fraction=angle*n-index
            select(get(e,index,n),w*(1-fraction))
            select(get(e,index+1,n),w*fraction)
            if(w>.55 && distSq<144){
                get(e,index+n-1,n);get(e,index+2,n)
            }
        }
        const mid=T.MathUtils.smoothstep(pitch,10,39),top=T.MathUtils.smoothstep(pitch,39,83)
        ring(10,24,1-mid)
        ring(39,12,mid*(1-top))
        if(top>.001)select(get(83,0,1),top)
        if(cache.size>12){
            const oldest=[...cache.values()].sort((a,b)=>a.used-b.used)
            for(const p of oldest){
                if(cache.size<=12||p.used===stamp)break
                cache.delete(p.key)
                p.map.dispose()
            }
        }
    }
    return {tick,change}
}
