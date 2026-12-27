// The sky is fixed in direction, so the planet has no parallax over the length of the deck.
const skyFragment = `
uniform float uMirror;
varying vec3 ray;
float hash(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
}
float noise(vec2 p) {
    vec2 a=floor(p),t=fract(p);
    t=t*t*(3.-2.*t);
    return mix(mix(hash(a),hash(a+vec2(1,0)),t.x),
               mix(hash(a+vec2(0,1)),hash(a+1.),t.x),t.y);
}
float cloudFast(vec2 p) {
    float c=noise(p)*.62;
    p=mat2(1.68,1.21,-1.21,1.68)*p+3.4;
    return c+noise(p)*.38;
}
float cloud(vec2 p) {
    float c=0., k=.52;
    for(int i=0;i<6;i++) {
        c+=noise(p)*k;
        p=mat2(1.68,1.21,-1.21,1.68)*p+3.4;
        k*=.49;
    }
    return c;
}
void main() {
    vec3 r=normalize(ray);
    vec2 uv=vec2(atan(r.x,-r.z),asin(r.y));
    vec3 center=normalize(vec3(.32,-.52,-1.));
    float rad=.762;
    float hit=dot(r,center);
    float d=hit-sqrt(1.-rad*rad);
    float sun=clamp(.55-r.x*.66,.0,1.);
    vec3 limb=mix(vec3(.06,.37,1.),vec3(.45,.92,1.65),sun);
    if(uMirror>.5) {
        float neb=cloudFast(uv*3.);
        float band=exp(-abs(uv.y+.23*uv.x-.74+.36*neb)*5.5);
        vec3 color=vec3(.0025,.0065,.018)+vec3(.065,.155,.3)*band*neb*neb;
        color+=limb*(.15*exp(-abs(d)*15.)+.4*exp(-abs(d)*74.));
        if(d>0.) {
            float dist=hit-sqrt(max(0.,rad*rad-1.+hit*hit));
            vec3 normal=(dist*r-center)/rad;
            vec2 v=vec2(normal.x*5.+normal.z*.72,normal.z*11.-normal.x*1.3);
            float cont=cloudFast(v*.77);
            float fog=cloudFast(v*2.4+cont*2.2);
            float light=.12+.82*max(0.,dot(normal,normalize(vec3(-.68,1.,.28))));
            vec3 sea=mix(vec3(.006,.05,.16),vec3(.055,.225,.315),smoothstep(.42,.66,cont));
            color=mix(sea,vec3(.68,.82,.9),smoothstep(.42,.74,fog))*light;
            color+=limb*(.5*exp(-d*19.)+.16);
        }
        color+=vec3(1.25,1.6,1.9)*exp(-abs(d)*320.);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        return;
    }
    float nebula=cloud(uv*3.);
    float band=exp(-abs(uv.y+.23*uv.x-.74+.38*nebula)*5.6);
    vec3 color=vec3(.002,.0055,.016)+mix(vec3(.055,.14,.29),vec3(.13,.22,.42),nebula)*band*nebula*nebula;
    vec2 coord=uv*230.;
    float star=hash(floor(coord));
    float spark=(1.-smoothstep(.022,.3,length(fract(coord)-.5)))*step(.958,star);
    vec3 starTint=mix(vec3(.7,.86,1.),vec3(1.,.91,.78),hash(floor(coord)+17.3));
    color+=spark*(.24+3.2*pow(star,130.))*starTint;
    color+=limb*(.16*exp(-abs(d)*14.5)+.44*exp(-abs(d)*76.));
    if(d>0.) {
        float dist=hit-sqrt(max(0.,rad*rad-1.+hit*hit));
        vec3 normal=(dist*r-center)/rad;
        vec2 v=vec2(normal.x*5.+normal.z*.72,normal.z*11.-normal.x*1.3);
        float continental=cloud(v*.77);
        vec2 spin=vec2(cloud(v*.9+15.),continental);
        float fog=cloud(v*2.8+spin*3.6);
        float light=.1+.86*max(0.,dot(normal,normalize(vec3(-.68,1.,.28))));
        vec3 sea=mix(vec3(.005,.046,.155),vec3(.052,.23,.32),smoothstep(.42,.65,continental));
        color=mix(sea,vec3(.7,.83,.91),smoothstep(.4,.74,fog))*light;
        color+=limb*(.54*exp(-d*18.5)+.16);
    }
    color+=vec3(1.38,1.72,2.05)*exp(-abs(d)*365.);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`

export function canvasMap(T: any, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas=document.createElement('canvas')
    canvas.width=w;canvas.height=h
    draw(canvas.getContext('2d')!)
    const texture=new T.CanvasTexture(canvas)
    texture.colorSpace=T.SRGBColorSpace
    texture.anisotropy=4
    return texture
}

export function createRenderer(T: any, canvas: HTMLCanvasElement) {
    const scene=new T.Scene()
    const camera=new T.PerspectiveCamera(64,1,.045,390)
    camera.rotation.order='YXZ'
    const renderer=new T.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance', alpha:false})
    renderer.outputColorSpace=T.SRGBColorSpace
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.08
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    renderer.shadowMap.autoUpdate=false
    const needShadow=()=>{renderer.shadowMap.needsUpdate=true}

    const skyUniforms={uMirror:{value:0}}
    const sky=new T.Mesh(new T.SphereGeometry(305,48,28),new T.ShaderMaterial({
        side:T.BackSide, depthWrite:false, uniforms:skyUniforms, vertexShader:`
          varying vec3 ray;
          void main(){
              ray=position;
              gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }`,fragmentShader:skyFragment
    }))
    sky.renderOrder=20
    scene.add(sky)
    // High-contrast 512x256 aerospace specular PMREM: anodized steel-blue vault & deck,
    // crisp silver-slate horizon band, sharp warm-white skylight catchlight strips, and vivid orbital Earth-blue arc.
    const envRaw=canvasMap(T,512,256,c=>{
        const g=c.createLinearGradient(0,0,0,256)
        for(const [t,color] of [
            [0,'#1e2938'],[.22,'#263447'],[.42,'#5a687c'],[.495,'#3c495b'],
            [.51,'#202b3a'],[.78,'#283444'],[1,'#1e2938']
        ] as const) g.addColorStop(t,color)
        c.fillStyle=g;c.fillRect(0,0,512,256)
        // Vivid north-azimuth Earth atmospheric blue arc for crisp orbital reflections on 45-deg bevels.
        const earthGlow=c.createRadialGradient(256,114,10,256,114,142)
        earthGlow.addColorStop(0,'rgba(125,200,255,.95)')
        earthGlow.addColorStop(.45,'rgba(82,164,242,.52)')
        earthGlow.addColorStop(1,'rgba(64,136,216,0)')
        c.fillStyle=earthGlow;c.fillRect(96,20,320,164)
        // High-contrast razor-sharp linear skylight softboxes so beveled titanium & bronze edges flash cleanly.
        for(let i=0;i<6;i++){
            const x=18+i*84
            c.fillStyle=i%2===0?'#ffffff':'#fff5e4'
            c.fillRect(x,22,58,14)
            c.fillStyle='rgba(255,244,224,.78)'
            c.fillRect(x+4,44,50,5)
            c.fillStyle='rgba(220,236,255,.46)'
            c.fillRect(x+24,70,10,44)
        }
    })
    envRaw.mapping=T.EquirectangularReflectionMapping
    if(T.PMREMGenerator){
        const pmrem=new T.PMREMGenerator(renderer)
        pmrem.compileEquirectangularShader()
        scene.environment=pmrem.fromEquirectangular(envRaw).texture
        envRaw.dispose()
        pmrem.dispose()
    }else {
        scene.environment=envRaw
    }
    scene.environmentIntensity=1.38
    // Deep crisp aerospace atmosphere: preserves metallic contrast and depth across the 80m station.
    scene.fog=new T.FogExp2(0x131d2b,.0028)
    // 4:1 cinematic aerospace lighting rig: strong warm skylight key casting soft architectural shadows,
    // restrained steel-blue hemisphere bounce, orbital Earth-blue rim fill, and soft warm counter-rim.
    const sun=new T.DirectionalLight(0xfff1dc,3.45)
    sun.position.set(-18,36,16)
    sun.target.position.set(0,2,-6)
    sun.castShadow=true
    Object.assign(sun.shadow.camera,{left:-46,right:46,bottom:-42,top:42,near:1,far:105})
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=.035;sun.shadow.radius=2.6
    const fill=new T.DirectionalLight(0x7ec0ff,.88);fill.position.set(4,18,-32)
    const rim=new T.DirectionalLight(0xffdfb8,.65);rim.position.set(24,16,22)
    // Fixed constant 2-light pool (NUM_POINT_LIGHTS === 2 permanently) eliminates runtime shader recompile storms.
    const focusLight=new T.PointLight(0xfff1dc,8.5,22,1.6)
    focusLight.position.set(0,12.5,-6.5)
    const driveLight=new T.PointLight(0x42d6ff,0,27,1.45)
    driveLight.position.set(-30,4.35,-.5)
    scene.add(sun,sun.target,fill,rim,new T.HemisphereLight(0xdce8fa,0x3a475a,.8),focusLight,driveLight)
    scene.userData.hallLights={focusLight,driveLight}

    // The floor uses a soft, satin-blurred mirrored reflection modulated by real stone roughness & shadows.
    // Main camera sees layers 0+1+2; mirror camera sees ONLY layer 0 (skips floor/decals & exterior/FX).
    const mirror=new T.PerspectiveCamera()
    mirror.layers.set(0)
    const target=new T.WebGLRenderTarget(2,2,{depthBuffer:true,generateMipmaps:true,minFilter:T.LinearMipMapLinearFilter})
    const projected={value:new T.Vector2()}
    const gloss={value:0}
    // Instant refined titanium-gray stone deck base until archMats.applyFloorPBR mounts granite_tile WebP maps.
    const deck=new T.MeshStandardMaterial({color:0x606c7c,roughness:.46,metalness:.28})
    deck.customProgramCacheKey=()=>'hall-mirror-deck-v6'
    deck.onBeforeCompile=(shader: any)=>{
        Object.assign(shader.uniforms,{mirrorScene:{value:target.texture},screen:projected,gloss})
        shader.fragmentShader='uniform sampler2D mirrorScene; uniform vec2 screen; uniform float gloss;\n'+shader.fragmentShader
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
            vec2 uvScreen=gl_FragCoord.xy/screen;
            float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
            float fresnel=.04+.175*pow(max(1.-facing,.0001),2.5);
            float stoneGloss=1.-smoothstep(.32,.74,roughnessFactor);
            float litMask=smoothstep(.03,.28,dot(outgoingLight,vec3(.299,.587,.114)));
            float damp=gloss*fresnel*stoneGloss*mix(.44,1.,litMask);
            vec3 bounce=min(texture2D(mirrorScene,vec2(uvScreen.x,1.-uvScreen.y),2.35).rgb,vec3(1.2));
            outgoingLight=mix(outgoingLight,bounce,damp);
            #include <opaque_fragment>`)
    }
    const floor=new T.Mesh(new T.PlaneGeometry(80,56),deck)
    floor.position.set(-2,0,4); floor.rotation.x=-Math.PI/2; floor.receiveShadow=true
    floor.layers.set(1)
    camera.layers.enable(1); camera.layers.enable(2)
    scene.add(floor)
    const small=matchMedia('(pointer:coarse)').matches
    const maxBudget=small?1:2
    let preset='auto', budget=maxBudget, samples=0, elapsed=0, highStreak=0, frameCount=0
    let invalidated=true
    let baseCompile:Promise<void>|null=null
    let baseReady=typeof renderer.compileAsync!=='function'

    function precompile(targetObj:any, cam?:any):Promise<void> {
        if(!targetObj || typeof renderer.compileAsync!=='function') return Promise.resolve()
        try {
            const job=Promise.resolve(renderer.compileAsync(targetObj, cam || camera, scene)).then(()=>{},()=>{})
            const guard=new Promise<void>(resolve=>setTimeout(resolve,4500))
            const done=Promise.race([job,guard])
            if(targetObj!==scene && baseCompile && !baseReady) return Promise.all([done,baseCompile]).then(()=>{})
            return done
        }catch {
            return Promise.resolve()
        }
    }
    scene.userData.precompile=precompile

    function resize(){
        invalidated=true
        const w=canvas.clientWidth||1,h=canvas.clientHeight||1
        const dpr=Math.min(devicePixelRatio, [1,1.35,1.65][budget], Math.sqrt([1.05e6,2.2e6,3.5e6][budget]/(w*h)))
        renderer.setPixelRatio(dpr);renderer.setSize(w,h,false)
        renderer.getDrawingBufferSize(projected.value)
        const mirrorScale=budget===2?.38:budget===1?.28:.01
        target.setSize(Math.max(4,Math.floor(canvas.width*mirrorScale)),Math.max(4,Math.floor(canvas.height*mirrorScale)))
        camera.aspect=w/h;camera.updateProjectionMatrix()
        gloss.value=budget===0||frameCount<2||!baseReady?0:1
        needShadow()
    }
    function quality(value:string) {
        preset=value
        budget=value==='low'?0:value==='high'?2:maxBudget
        elapsed=samples=highStreak=0
        resize()
    }
    function render(dt:number, measure:boolean) {
        invalidated=false
        // Parallel background precompile of the full initial hall on first render tick so ANGLE D3D11
        // compiles HLSL shaders across worker threads via KHR_parallel_shader_compile without freezing the UI.
        if(!baseReady){
            if(!baseCompile){
                baseCompile=precompile(scene,camera).then(()=>{
                    baseReady=true
                    invalidated=true
                    needShadow()
                })
            }
            return
        }
        if(preset==='auto' && measure && dt>0){
            elapsed+=dt; samples++
            if(elapsed>2.5 && samples>=20) {
                const fps=samples/elapsed
                if(fps<28 && budget>0) {
                    budget--; highStreak=0; resize()
                }else if(fps>=54 && budget<maxBudget) {
                    highStreak++
                    if(highStreak>=2) {budget++; highStreak=0; resize()}
                }else {
                    highStreak=0
                }
                elapsed=samples=0
            }
        }
        sky.position.copy(camera.position)
        // Defer floor mirror pass until frame 3 so the very first frame paints immediately without double cost.
        const mirrorReady=frameCount>=2
        frameCount++
        const halfFovRad=camera.fov*Math.PI/360
        const floorVisible=camera.position.y<=.05 || camera.rotation.x<halfFovRad+.12
        if(mirrorReady && budget>0 && floorVisible) {
            gloss.value=1
            skyUniforms.uMirror.value=1
            mirror.position.copy(camera.position); mirror.position.y*=-1
            mirror.rotation.set(-camera.rotation.x,camera.rotation.y,-camera.rotation.z,'YXZ')
            mirror.projectionMatrix.copy(camera.projectionMatrix)
            mirror.projectionMatrix.elements[9]*=-1
            renderer.setRenderTarget(target)
            renderer.render(scene,mirror)
            renderer.setRenderTarget(null)
            skyUniforms.uMirror.value=0
        }else if(!mirrorReady || budget===0) {
            gloss.value=0
        }
        renderer.render(scene,camera)
    }
    resize()
    window.addEventListener('resize',resize)
    return {renderer,camera,scene,deck,precompile,needShadow,quality,render,get invalidated(){return invalidated}}
}
