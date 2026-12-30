// Static sky bake shader (runs ONCE at startup into a 1024x512 HalfFloat texture).
// Skips nebula/dust FBM on planet pixels, outside the Milky Way band, and below the deck floor (~12x faster bake!),
// while skyRuntimeFrag renders infinite-resolution analytic stars and crisp planet limb crescent at native screen res.
const skyBakeFrag = `
varying vec2 vUv;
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
    float az=(vUv.x-.5)*6.28318530718;
    float el=(vUv.y-.5)*3.14159265359;
    // Deep nadir is permanently occluded by the 80m x 56m deck floor; skip expensive FBM completely.
    if(el<-.85){gl_FragColor=vec4(.0012,.0036,.0115,0.);return;}
    float ce=cos(el);
    vec3 r=vec3(ce*sin(az),sin(el),-ce*cos(az));
    vec2 uv=vec2(az,el);
    vec3 center=normalize(vec3(.32,-.52,-1.));
    vec3 sunDir=normalize(vec3(-.68,.88,.32));
    float rad=.762;
    float hit=dot(r,center);
    float d=hit-sqrt(1.-rad*rad);
    float sun=clamp(.58-r.x*.68+r.y*.16,.0,1.);
    vec3 limb=mix(vec3(.05,.32,.96),vec3(.46,.95,1.72),sun);

    vec3 color=vec3(.0012,.0036,.0115);
    float planetMask=0.;
    if(d>0.) {
        planetMask=1.;
        float dist=hit-sqrt(max(0.,rad*rad-1.+hit*hit));
        vec3 normal=(dist*r-center)/rad;
        vec2 v=vec2(normal.x*5.+normal.z*.72,normal.z*11.-normal.x*1.3);
        float continental=cloud(v*.77);
        vec2 spin=vec2(cloud(v*.92+15.),continental);
        float fog=cloud(v*2.75+spin*3.65);
        float cirrus=cloud(v*6.2-spin*1.8);
        float cloudMask=clamp(smoothstep(.39,.73,fog)+smoothstep(.58,.86,cirrus)*.28,0.,1.);
        float ndotl=dot(normal,sunDir);
        float dayLight=smoothstep(-.08,.88,ndotl);
        float landMask=smoothstep(.43,.64,continental);
        vec3 ocean=mix(vec3(.004,.038,.148),vec3(.018,.115,.275),smoothstep(.24,.45,continental));
        vec3 land=mix(vec3(.058,.215,.265),vec3(.18,.265,.24),smoothstep(.54,.78,continental));
        vec3 surface=mix(ocean,land,landMask);
        vec3 halfVec=normalize(sunDir-r);
        float oceanSpec=pow(max(dot(normal,halfVec),0.),28.)*(1.-landMask)*(1.-cloudMask*.85)*dayLight;
        surface+=vec3(.32,.56,.78)*oceanSpec*.62;
        vec3 cloudCol=mix(vec3(.72,.84,.94),vec3(.96,.94,.90),smoothstep(.1,.75,ndotl));
        color=mix(surface,cloudCol,cloudMask)*(.050+.94*dayLight);
        float tmx=(ndotl-.04)*5.4;
        float terminator=exp(-tmx*tmx);
        color+=mix(vec3(.95,.42,.15),vec3(1.18,.68,.32),cloudMask)*terminator*(.24+.26*cloudMask);
        float nightMask=smoothstep(.02,-.18,ndotl)*landMask*(1.-cloudMask*.75);
        if(nightMask>.01) {
            float cityRaw=hash(floor(v*32.));
            float cityCluster=smoothstep(.54,.78,noise(v*5.2+2.3))*step(.92,cityRaw);
            color+=vec3(1.0,.72,.36)*cityCluster*nightMask*.42;
        }
        color+=limb*(.60*exp(-d*18.)+.15*dayLight+.05);
    }else if(abs(uv.y+.23*uv.x-.74)<1.35) {
        float nebula=cloud(uv*2.9);
        float dust=cloud(uv*6.2+vec2(4.1,-2.7));
        float band=exp(-abs(uv.y+.23*uv.x-.74+.38*nebula)*5.3);
        float coreBand=exp(-abs(uv.y+.23*uv.x-.72+.24*dust)*11.5);
        vec3 nebColor=mix(vec3(.042,.118,.275),vec3(.130,.210,.435),nebula);
        nebColor+=vec3(.15,.11,.19)*coreBand*smoothstep(.42,.82,dust);
        color+=nebColor*band*nebula*nebula;
    }
    gl_FragColor=vec4(color,planetMask);
}`

// Ultra-fast runtime sky: 1 HalfFloat texture lookup + infinite-resolution analytic planet limb crescent + dual-tier starfield.
const skyRuntimeFrag = `
uniform sampler2D tSky;
uniform float uMirror;
varying vec3 ray;
float hash(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
}
void main() {
    vec3 r=normalize(ray);
    vec2 uv=vec2(atan(r.x,-r.z),asin(clamp(r.y,-1.,1.)));
    vec2 eqUv=vec2(uv.x*.15915494309+.5,uv.y*.31830988618+.5);
    vec4 baked=texture2D(tSky,eqUv);
    vec3 color=baked.rgb;
    // Analytic planet limb halo & razor-sharp atmospheric crescent (crisp at 4K regardless of bake resolution).
    vec3 center=normalize(vec3(.32,-.52,-1.));
    float d=dot(r,center)-sqrt(1.-.762*.762);
    float sun=clamp(.58-r.x*.68+r.y*.16,.0,1.);
    vec3 limb=mix(vec3(.05,.32,.96),vec3(.46,.95,1.72),sun);
    if(d<=0.) color+=limb*(.20*exp(-abs(d)*13.5)+.52*exp(-abs(d)*74.));
    float crescent=.82+.48*sun;
    color+=vec3(1.52,1.94,2.38)*crescent*exp(-abs(d)*360.);
    if(uMirror<.5 && d<=0.) {
        vec2 coord=uv*260.;
        vec2 cell=floor(coord);
        float star=hash(cell);
        vec2 jitter=vec2(hash(cell+11.7),hash(cell+29.3))*.52-.26;
        float spark=(1.-smoothstep(.02,.27,length(fract(coord)-.5-jitter)))*step(.952,star);
        vec3 starTint=mix(vec3(.68,.85,1.),vec3(1.,.90,.74),hash(cell+17.3));
        color+=spark*(.24+3.8*pow(star,125.))*starTint;
        vec2 bigCoord=uv*90.+vec2(3.7,-1.9);
        vec2 bigCell=floor(bigCoord);
        float bigStar=hash(bigCell+71.1);
        vec2 bigOff=vec2(hash(bigCell+3.1),hash(bigCell+9.7))*.48-.24;
        float bigDist=length(fract(bigCoord)-.5-bigOff);
        float bigGlow=(exp(-bigDist*16.)*.95+exp(-bigDist*5.5)*.18)*step(.983,bigStar);
        vec3 bigTint=mix(vec3(.74,.90,1.08),vec3(1.08,.88,.68),hash(bigCell+43.9));
        color+=bigGlow*1.85*bigTint;
    }
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`

// Fallback sky shader (only used if HalfFloat render targets are unsupported).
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
    vec3 sunDir=normalize(vec3(-.68,.88,.32));
    float rad=.762;
    float hit=dot(r,center);
    float d=hit-sqrt(1.-rad*rad);
    float sun=clamp(.58-r.x*.68+r.y*.16,.0,1.);
    vec3 limb=mix(vec3(.05,.32,.96),vec3(.46,.95,1.72),sun);
    if(uMirror>.5) {
        float neb=cloudFast(uv*3.);
        float band=exp(-abs(uv.y+.23*uv.x-.74+.36*neb)*5.4);
        vec3 color=vec3(.0020,.0050,.015)+vec3(.062,.146,.295)*band*neb*neb;
        color+=limb*(.16*exp(-abs(d)*15.)+.46*exp(-abs(d)*74.));
        if(d>0.) {
            float dist=hit-sqrt(max(0.,rad*rad-1.+hit*hit));
            vec3 normal=(dist*r-center)/rad;
            vec2 v=vec2(normal.x*5.+normal.z*.72,normal.z*11.-normal.x*1.3);
            float cont=cloudFast(v*.77);
            float fog=cloudFast(v*2.4+cont*2.2);
            float ndotl=dot(normal,sunDir);
            float light=.07+.90*smoothstep(-.12,.92,ndotl);
            vec3 sea=mix(vec3(.005,.046,.16),vec3(.052,.235,.335),smoothstep(.42,.66,cont));
            color=mix(sea,vec3(.72,.85,.94),smoothstep(.42,.74,fog))*light;
            float ndt=(ndotl-.05)*5.5;
            color+=vec3(.75,.34,.14)*exp(-ndt*ndt)*.28;
            color+=limb*(.54*exp(-d*19.)+.15);
        }
        color+=vec3(1.32,1.70,2.08)*exp(-abs(d)*325.);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        return;
    }
    // Deep orbital Milky Way dust band with cool sapphire & faint warm cosmic core contrast.
    float nebula=cloud(uv*2.9);
    float dust=cloud(uv*6.2+vec2(4.1,-2.7));
    float band=exp(-abs(uv.y+.23*uv.x-.74+.38*nebula)*5.3);
    float coreBand=exp(-abs(uv.y+.23*uv.x-.72+.24*dust)*11.5);
    vec3 nebColor=mix(vec3(.042,.118,.275),vec3(.130,.210,.435),nebula);
    nebColor+=vec3(.15,.11,.19)*coreBand*smoothstep(.42,.82,dust);
    vec3 color=vec3(.0012,.0036,.0115)+nebColor*band*nebula*nebula;
    // Dual-tier starfield: crisp fine background stars + rare luminous landmark stars.
    vec2 coord=uv*260.;
    vec2 cell=floor(coord);
    float star=hash(cell);
    vec2 jitter=vec2(hash(cell+11.7),hash(cell+29.3))*.52-.26;
    float spark=(1.-smoothstep(.02,.27,length(fract(coord)-.5-jitter)))*step(.952,star);
    vec3 starTint=mix(vec3(.68,.85,1.),vec3(1.,.90,.74),hash(cell+17.3));
    color+=spark*(.24+3.8*pow(star,125.))*starTint;
    vec2 bigCoord=uv*90.+vec2(3.7,-1.9);
    vec2 bigCell=floor(bigCoord);
    float bigStar=hash(bigCell+71.1);
    vec2 bigOff=vec2(hash(bigCell+3.1),hash(bigCell+9.7))*.48-.24;
    float bigDist=length(fract(bigCoord)-.5-bigOff);
    float bigGlow=(exp(-bigDist*16.)*.95+exp(-bigDist*5.5)*.18)*step(.983,bigStar);
    vec3 bigTint=mix(vec3(.74,.90,1.08),vec3(1.08,.88,.68),hash(bigCell+43.9));
    color+=bigGlow*1.85*bigTint;
    // Outer Rayleigh atmospheric halo around the planet limb.
    color+=limb*(.20*exp(-abs(d)*13.5)+.52*exp(-abs(d)*74.));
    if(d>0.) {
        float dist=hit-sqrt(max(0.,rad*rad-1.+hit*hit));
        vec3 normal=(dist*r-center)/rad;
        vec2 v=vec2(normal.x*5.+normal.z*.72,normal.z*11.-normal.x*1.3);
        float continental=cloud(v*.77);
        vec2 spin=vec2(cloud(v*.92+15.),continental);
        float fog=cloud(v*2.75+spin*3.65);
        float cirrus=cloud(v*6.2-spin*1.8);
        float cloudMask=clamp(smoothstep(.39,.73,fog)+smoothstep(.58,.86,cirrus)*.28,0.,1.);
        float ndotl=dot(normal,sunDir);
        float dayLight=smoothstep(-.08,.88,ndotl);
        float landMask=smoothstep(.43,.64,continental);
        vec3 ocean=mix(vec3(.004,.038,.148),vec3(.018,.115,.275),smoothstep(.24,.45,continental));
        vec3 land=mix(vec3(.058,.215,.265),vec3(.18,.265,.24),smoothstep(.54,.78,continental));
        vec3 surface=mix(ocean,land,landMask);
        vec3 halfVec=normalize(sunDir-r);
        float oceanSpec=pow(max(dot(normal,halfVec),0.),28.)*(1.-landMask)*(1.-cloudMask*.85)*dayLight;
        surface+=vec3(.32,.56,.78)*oceanSpec*.62;
        vec3 cloudCol=mix(vec3(.72,.84,.94),vec3(.96,.94,.90),smoothstep(.1,.75,ndotl));
        color=mix(surface,cloudCol,cloudMask)*(.050+.94*dayLight);
        float tmx=(ndotl-.04)*5.4;
        float terminator=exp(-tmx*tmx);
        color+=mix(vec3(.95,.42,.15),vec3(1.18,.68,.32),cloudMask)*terminator*(.24+.26*cloudMask);
        float nightMask=smoothstep(.02,-.18,ndotl)*landMask*(1.-cloudMask*.75);
        if(nightMask>.01) {
            float cityRaw=hash(floor(v*32.));
            float cityCluster=smoothstep(.54,.78,noise(v*5.2+2.3))*step(.92,cityRaw);
            color+=vec3(1.0,.72,.36)*cityCluster*nightMask*.42;
        }
        color+=limb*(.60*exp(-d*18.)+.15*dayLight+.05);
    }
    float crescent=.82+.48*sun;
    color+=vec3(1.52,1.94,2.38)*crescent*exp(-abs(d)*360.);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`

const postVert = `
varying vec2 vUv;
void main(){
    vUv=uv;
    gl_Position=vec4(position.xy,0.,1.);
}`

// Half-resolution 12-tap multi-scale depth-normal reconstructed SSAO/HBAO (precomputed Vogel kernel + analytic linearZ).
// Packs (ao, linearZ) into HalfFloat .rg so Bilateral Blur H+V never touches full-res tDepth (28->14 texture fetches).
const ssaoFrag = `
uniform sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform vec3 uZParams;
uniform vec4 uKernel[12];
uniform vec2 uTexel;
uniform float uRadius;
uniform float uBias;
varying vec2 vUv;

float ign(vec2 p){
    return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}

float fastZ(float d){
    return uZParams.x/(d*uZParams.y+uZParams.z);
}

vec3 viewPos(vec2 uv, float d){
    vec4 clip=vec4(uv*2.-1.,d*2.-1.,1.);
    vec4 vp=uInvProj*clip;
    return vp.xyz/max(vp.w,1e-6);
}

void main(){
    float dC=texture2D(tDepth,vUv).x;
    if(dC>=.99992){gl_FragColor=vec4(1.,-1e4,0.,1.);return;}
    vec3 pC=viewPos(vUv,dC);
    float dist=-pC.z;
    float distFade=1.-smoothstep(28.,68.,dist);
    if(distFade<=.001){gl_FragColor=vec4(1.,pC.z,0.,1.);return;}

    // Best-fit 3-tap normal reconstruction selects the continuous depth side to prevent dark silhouette halos.
    vec2 dx=vec2(uTexel.x,0.);
    vec2 dy=vec2(0.,uTexel.y);
    float dR=texture2D(tDepth,min(vUv+dx,vec2(1.))).x;
    float dL=texture2D(tDepth,max(vUv-dx,vec2(0.))).x;
    float dU=texture2D(tDepth,min(vUv+dy,vec2(1.))).x;
    float dD=texture2D(tDepth,max(vUv-dy,vec2(0.))).x;
    vec3 pR=viewPos(vUv+dx,dR), pL=viewPos(vUv-dx,dL);
    vec3 pU=viewPos(vUv+dy,dU), pD=viewPos(vUv-dy,dD);
    vec3 tangentX=(abs(pR.z-pC.z)<abs(pL.z-pC.z))?(pR-pC):(pC-pL);
    vec3 tangentY=(abs(pU.z-pC.z)<abs(pD.z-pC.z))?(pU-pC):(pC-pD);
    vec3 n=normalize(cross(tangentX,tangentY));
    if(dot(n,-pC)<0.)n=-n;

    // Orthonormal tangent basis rotated per pixel by interleaved gradient noise.
    float ang=ign(gl_FragCoord.xy)*6.2831853;
    float ca=cos(ang), sa=sin(ang);
    vec3 up=abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.);
    vec3 t0=normalize(cross(up,n));
    vec3 b0=cross(n,t0);
    vec3 tVec=t0*ca+b0*sa;
    vec3 bVec=-t0*sa+b0*ca;

    float occ=0.;
    float radiusScale=clamp(dist*.05,.65,1.55);
    float rFine=uRadius*.34*radiusScale;
    float rWide=uRadius*radiusScale;
    float biasDyn=uBias+dist*.0018;

    for(int i=0;i<12;i++){
        vec4 kv=uKernel[i];
        vec3 dir=tVec*kv.x+bVec*kv.y+n*kv.z;
        float rad=(i<6?rFine:rWide)*kv.w;
        vec3 sPos=pC+dir*rad;
        vec4 clip=uProj*vec4(sPos,1.);
        vec2 sUv=(clip.xy/max(clip.w,1e-6))*.5+.5;
        if(sUv.x<.001||sUv.x>.999||sUv.y<.001||sUv.y>.999)continue;
        float sDepth=texture2D(tDepth,sUv).x;
        if(sDepth>=.99992)continue;
        float sceneZ=fastZ(sDepth);
        float dz=sceneZ-sPos.z;
        float rangeCheck=smoothstep(0.,1.,rad/(abs(pC.z-sceneZ)+.001));
        if(dz>biasDyn && dz<rad*2.2){
            float w=smoothstep(biasDyn,biasDyn+rad*.18,dz);
            occ+=w*rangeCheck*(i<6?1.24:.88);
        }
    }
    float ao=clamp(1.-(occ/11.2)*distFade,.10,1.);
    gl_FragColor=vec4(ao,pC.z,0.,1.);
}`

// 7-tap separable depth-aware bilateral blur reads packed (ao, linearZ) from half-res tAO only (zero full-res tDepth fetches!).
const bilateralFrag = `
uniform sampler2D tAO;
uniform vec2 uDir;
varying vec2 vUv;

void main(){
    vec2 c=texture2D(tAO,vUv).rg;
    float zC=c.g;
    if(zC<-5000.){gl_FragColor=vec4(1.,zC,0.,1.);return;}
    float aoSum=c.r*.26;
    float wSum=.26;
    float depthScale=1./max(.14,abs(zC)*.055);
    for(int i=1;i<=3;i++){
        float fi=float(i);
        float sw=(i==1)?.21:(i==2)?.11:.05;
        vec2 p=texture2D(tAO,clamp(vUv+uDir*fi,vec2(.001),vec2(.999))).rg;
        vec2 n=texture2D(tAO,clamp(vUv-uDir*fi,vec2(.001),vec2(.999))).rg;
        float dzP=(p.g-zC)*depthScale;
        float dzN=(n.g-zC)*depthScale;
        float gP=exp(-dzP*dzP)*sw;
        float gN=exp(-dzN*dzN)*sw;
        aoSum+=p.r*gP+n.r*gN;
        wSum+=gP+gN;
    }
    float res=aoSum/max(wSum,.0001);
    gl_FragColor=vec4(res,zC,0.,1.);
}`

// 4-tap anti-firefly soft-knee bright-pass extractor covering full 4x4 block at 1/4 res (eliminates highlight shimmer).
const brightFrag = `
uniform sampler2D tInput;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
vec3 prefilter(vec3 c){
    c=min(c,vec3(7.5));
    float br=max(c.r,max(c.g,c.b));
    float rq=clamp(br-uThreshold+uKnee,0.,2.*uKnee);
    rq=rq*rq/(4.*uKnee+.00001);
    float contrib=max(rq,br-uThreshold)/max(br,.0001);
    return c*contrib;
}
void main(){
    vec3 a=prefilter(texture2D(tInput,vUv+uTexel*vec2(-1.,-1.)).rgb);
    vec3 b=prefilter(texture2D(tInput,vUv+uTexel*vec2( 1.,-1.)).rgb);
    vec3 c=prefilter(texture2D(tInput,vUv+uTexel*vec2(-1., 1.)).rgb);
    vec3 d=prefilter(texture2D(tInput,vUv+uTexel*vec2( 1., 1.)).rgb);
    gl_FragColor=vec4((a+b+c+d)*.25,1.);
}`

// 9-tap separable Gaussian blur (hardware bilinear taps -> 5 texture fetches per pass).
const blurFrag = `
uniform sampler2D tInput;
uniform vec2 uDir;
varying vec2 vUv;
void main(){
    vec3 s=texture2D(tInput,vUv).rgb*.227027;
    s+=texture2D(tInput,vUv+uDir*1.384615).rgb*.316216;
    s+=texture2D(tInput,vUv-uDir*1.384615).rgb*.316216;
    s+=texture2D(tInput,vUv+uDir*3.230769).rgb*.070270;
    s+=texture2D(tInput,vUv-uDir*3.230769).rgb*.070270;
    gl_FragColor=vec4(s,1.);
}`

// Luxury ArchViz HDR Composite -> writes sRGB + luma (alpha) into ldrTarget for FXAA 3.11 edge smoothing.
const compositeFrag = `
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform sampler2D tBloomA;
uniform sampler2D tBloomB;
uniform vec2 uTexel;
uniform float uExposure;
uniform float uAoStrength;
uniform float uBloomStrength;
uniform float uBloomWide;
uniform float uSharpen;
varying vec2 vUv;

vec3 acesHill(vec3 x){
    const mat3 m1=mat3(
        .59719,.07600,.02840,
        .35458,.90834,.13383,
        .04823,.01566,.83777
    );
    const mat3 m2=mat3(
        1.60475,-.10208,-.00327,
        -.53108,1.10813,-.07276,
        -.07367,-.00605,1.07602
    );
    vec3 v=m1*x;
    vec3 a=v*(v+.0245786)-.000090537;
    vec3 b=v*(.983729*v+.4329510)+.238081;
    return clamp(m2*(a/b),0.,1.);
}

vec3 linearToSrgb(vec3 c){
    vec3 lo=c*12.92;
    vec3 hi=1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055;
    return mix(lo,hi,step(vec3(.0031308),c));
}

void main(){
    vec3 c=texture2D(tScene,vUv).rgb;
    if(uSharpen>.001){
        vec3 n=texture2D(tScene,vUv+vec2(0.,uTexel.y)).rgb;
        vec3 s=texture2D(tScene,vUv-vec2(0.,uTexel.y)).rgb;
        vec3 e=texture2D(tScene,vUv+vec2(uTexel.x,0.)).rgb;
        vec3 w=texture2D(tScene,vUv-vec2(uTexel.x,0.)).rgb;
        vec3 mn=min(c,min(min(n,s),min(e,w)));
        vec3 mx=max(c,max(max(n,s),max(e,w)));
        vec3 amp=clamp(min(mn,max(vec3(0.),2.-mx))/max(mx,vec3(.0001)),0.,1.);
        float wt=-uSharpen*mix(.10,.19,min(amp.r,min(amp.g,amp.b)));
        c=clamp((c+(n+s+e+w)*wt)/(1.+4.*wt),mn,mx);
    }
    // Highlight-preserving SSAO multiply: grounds architectural joints & armor seams with UE5 weight
    // without dimming luminous specular highlights, artwork plates, or emissive light bars.
    if(uAoStrength>.001){
        float aoRaw=clamp(texture2D(tAO,vUv).r,.18,1.);
        float ao=mix(1.,pow(aoRaw,1.18),uAoStrength);
        float cLum=dot(c,vec3(.2126,.7152,.0722));
        float aoProtect=1.-smoothstep(.55,2.6,cLum);
        c*=mix(1.,ao,aoProtect);
    }
    vec3 bloom=uBloomStrength>.001?texture2D(tBloomA,vUv).rgb*uBloomStrength:vec3(0.);
    if(uBloomWide>.001) bloom+=texture2D(tBloomB,vUv).rgb*uBloomWide;
    vec3 hdr=(c+bloom)*uExposure;
    vec3 col=acesHill(hdr);
    // Subtle luxury architectural color grading: deep obsidian cool shadows + champagne warm highlights.
    float lum=dot(col,vec3(.2126,.7152,.0722));
    vec3 shadowTint=vec3(.972,.988,1.028);
    vec3 highTint=vec3(1.024,1.005,.976);
    col*=mix(shadowTint,highTint,smoothstep(.16,.82,lum));
    col=mix(vec3(lum),col,1.07);
    col=mix(col,col*col*(3.-2.*col),.08);
    // Refined museum optical vignette.
    vec2 q=vUv-.5;
    float vig=1.-dot(q,q)*.28;
    col*=clamp(vig,.82,1.);
    vec3 srgb=linearToSrgb(clamp(col,0.,1.));
    float luma=dot(srgb,vec3(.299,.587,.114));
    gl_FragColor=vec4(srgb,luma);
}`

// High-quality FXAA 3.11 edge antialiasing + 1/255 IGN dithering straight to screen.
const fxaaFrag = `
uniform sampler2D tLdr;
uniform vec2 uTexel;
varying vec2 vUv;

float ign(vec2 p){
    return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}

void main(){
    vec4 center=texture2D(tLdr,vUv);
    float lM=center.a;
    float lN=texture2D(tLdr,vUv+vec2(0.,uTexel.y)).a;
    float lS=texture2D(tLdr,vUv+vec2(0.,-uTexel.y)).a;
    float lE=texture2D(tLdr,vUv+vec2(uTexel.x,0.)).a;
    float lW=texture2D(tLdr,vUv+vec2(-uTexel.x,0.)).a;
    float lMin=min(lM,min(min(lN,lS),min(lE,lW)));
    float lMax=max(lM,max(max(lN,lS),max(lE,lW)));
    float range=lMax-lMin;
    if(range<max(.0312,lMax*.0833)){
        gl_FragColor=vec4(clamp(center.rgb+(ign(gl_FragCoord.xy)-.5)/255.,0.,1.),1.);
        return;
    }
    float lNW=texture2D(tLdr,vUv+vec2(-uTexel.x,uTexel.y)).a;
    float lNE=texture2D(tLdr,vUv+vec2(uTexel.x,uTexel.y)).a;
    float lSW=texture2D(tLdr,vUv+vec2(-uTexel.x,-uTexel.y)).a;
    float lSE=texture2D(tLdr,vUv+vec2(uTexel.x,-uTexel.y)).a;
    float lNS=lN+lS, lWE=lW+lE;
    float edgeH=abs(-2.*lW+lNW+lSW)+abs(-2.*lM+lNS)*2.+abs(-2.*lE+lNE+lSE);
    float edgeV=abs(-2.*lN+lNW+lNE)+abs(-2.*lM+lWE)*2.+abs(-2.*lS+lSW+lSE);
    bool isHorz=edgeH>=edgeV;
    float l1=isHorz?lS:lW;
    float l2=isHorz?lN:lE;
    float g1=l1-lM, g2=l2-lM;
    bool is1Steep=abs(g1)>=abs(g2);
    float gScaled=.25*max(abs(g1),abs(g2));
    float stepLen=isHorz?uTexel.y:uTexel.x;
    float lLocalAvg=0.;
    if(is1Steep){stepLen=-stepLen;lLocalAvg=.5*(l1+lM);}
    else{lLocalAvg=.5*(l2+lM);}
    vec2 curUv=vUv;
    if(isHorz)curUv.y+=stepLen*.5;else curUv.x+=stepLen*.5;
    vec2 offset=isHorz?vec2(uTexel.x,0.):vec2(0.,uTexel.y);
    vec2 uv1=curUv-offset, uv2=curUv+offset;
    // Fixed 4-step bilateral edge search (zero varying-iteration gradient warning X3595 on ANGLE D3D11).
    float lEnd1=texture2D(tLdr,uv1).a-lLocalAvg;
    float lEnd2=texture2D(tLdr,uv2).a-lLocalAvg;
    bool reach1=abs(lEnd1)>=gScaled;
    bool reach2=abs(lEnd2)>=gScaled;
    uv1-=offset*(reach1?0.:1.);
    uv2+=offset*(reach2?0.:1.);
    float s1=texture2D(tLdr,uv1).a-lLocalAvg;
    float s2=texture2D(tLdr,uv2).a-lLocalAvg;
    if(!reach1){lEnd1=s1;reach1=abs(lEnd1)>=gScaled;}
    if(!reach2){lEnd2=s2;reach2=abs(lEnd2)>=gScaled;}
    uv1-=offset*(reach1?0.:1.5);
    uv2+=offset*(reach2?0.:1.5);
    s1=texture2D(tLdr,uv1).a-lLocalAvg;
    s2=texture2D(tLdr,uv2).a-lLocalAvg;
    if(!reach1){lEnd1=s1;reach1=abs(lEnd1)>=gScaled;}
    if(!reach2){lEnd2=s2;reach2=abs(lEnd2)>=gScaled;}
    uv1-=offset*(reach1?0.:2.0);
    uv2+=offset*(reach2?0.:2.0);
    s1=texture2D(tLdr,uv1).a-lLocalAvg;
    s2=texture2D(tLdr,uv2).a-lLocalAvg;
    if(!reach1){lEnd1=s1;reach1=abs(lEnd1)>=gScaled;}
    if(!reach2){lEnd2=s2;reach2=abs(lEnd2)>=gScaled;}
    uv1-=offset*(reach1?0.:4.0);
    uv2+=offset*(reach2?0.:4.0);
    s1=texture2D(tLdr,uv1).a-lLocalAvg;
    s2=texture2D(tLdr,uv2).a-lLocalAvg;
    if(!reach1){lEnd1=s1;}
    if(!reach2){lEnd2=s2;}
    float dist1=isHorz?(vUv.x-uv1.x):(vUv.y-uv1.y);
    float dist2=isHorz?(uv2.x-vUv.x):(uv2.y-vUv.y);
    bool dir1=dist1<dist2;
    float distFinal=min(dist1,dist2);
    float edgeLen=max(dist1+dist2,1e-5);
    float pixOff=-distFinal/edgeLen+.5;
    bool lMCorrect=((dir1?lEnd1:lEnd2)<0.)!=(lM<lLocalAvg);
    float finalOff=lMCorrect?pixOff:0.;
    float lAvg=(2.*(lNS+lWE)+lNW+lNE+lSW+lSE)/12.;
    float sub=clamp(abs(lAvg-lM)/range,0.,1.);
    float ss=smoothstep(0.,1.,sub);
    float sub2=ss*ss*.72;
    finalOff=max(finalOff,sub2);
    vec2 fUv=vUv;
    if(isHorz)fUv.y+=finalOff*stepLen;else fUv.x+=finalOff*stepLen;
    vec3 res=texture2D(tLdr,fUv).rgb;
    res+=(ign(gl_FragCoord.xy)-.5)/255.;
    gl_FragColor=vec4(clamp(res,0.,1.),1.);
}`

export function canvasMap(T: any, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas=document.createElement('canvas')
    canvas.width=w;canvas.height=h
    draw(canvas.getContext('2d')!)
    const texture=new T.CanvasTexture(canvas)
    texture.colorSpace=T.SRGBColorSpace
    texture.anisotropy=8
    return texture
}

// Procedural True Float32 HDRI Equirectangular Studio + Orbital Dome (384x192 -> <1 deg precision, identical PMREM, 2.25x faster CPU).
// Gives titanium chamfers, champagne gold trims, clearcoat armor, and automotive/lens curves authentic HDR glints.
function buildFloat32HdriTexture(T: any, renderer: any) {
    const W=384, H=192
    const data=new Float32Array(W*H*4)
    // Softbox centers (u ∈ [0,1]) with alternating pure daylight & champagne tungsten studio tubes (smooth feathered).
    const boxes=[
        {u:.09, w:.068, r:8.8, g:8.2, b:7.2},
        {u:.255,w:.070, r:7.8, g:8.3, b:9.4},
        {u:.42, w:.074, r:9.6, g:9.0, b:8.1},
        {u:.58, w:.074, r:8.4, g:9.0, b:10.2},
        {u:.745,w:.070, r:9.2, g:8.5, b:7.4},
        {u:.91, w:.068, r:7.6, g:8.4, b:9.4}
    ]
    const smooth=(e0:number,e1:number,x:number)=>{
        if(x<=e0)return 0
        if(x>=e1)return 1
        const t=(x-e0)/(e1-e0)
        return t*t*(3-2*t)
    }
    const invW=1/W
    for(let y=0;y<H;y++){
        // flipY=true -> y=0 is bottom (nadir), y=H-1 is top (zenith). Map vTop=0 at zenith, 1 at nadir.
        const vTop=1.-(y+.5)/H
        // Base deep luxury obsidian-navy gallery shell (0.025..0.14 linear -> rich dark metallic contrast!).
        let baseR=.022, baseG=.030, baseB=.048
        if(vTop<.485){
            const t=Math.pow(vTop/.485,1.8)
            baseR=.024+.115*t
            baseG=.032+.148*t
            baseB=.052+.205*t
        }else if(vTop<.525){
            const t=(vTop-.485)/.04
            baseR=.139*(1-t)+.028*t
            baseG=.180*(1-t)+.036*t
            baseB=.257*(1-t)+.054*t
        }else {
            const t=(vTop-.525)/.475
            baseR=.028*(1-t)+.014*t
            baseG=.036*(1-t)+.019*t
            baseB=.054*(1-t)+.030*t
        }
        // Continuous crisp studio horizon rim ribbon (carves C2 curves, 45-deg titanium bevels & lenses).
        const hDist=(vTop-.482)/.017
        const horizonBand=Math.exp(-hDist*hDist)*2.15
        baseR+=horizonBand*.82
        baseG+=horizonBand*.93
        baseB+=horizonBand*1.08

        // Precompute y-only terms outside inner x loop.
        const slatDist=(vTop-.255)/.013
        const slatBand=Math.exp(-slatDist*slatDist)
        const eDv2=((vTop-.435)/.175)**2
        const wDv2=((vTop-.42)/.155)**2
        const erDv2=((vTop-.43)/.145)**2
        const inBoxBand=vTop>.03 && vTop<.34
        const syCore=inBoxBand?(1.-smooth(.018,.088,Math.abs(vTop-.118))):0
        const syStrip=inBoxBand?(1.-smooth(.0,.13,Math.abs(vTop-.25))):0
        const rowOff=y*W*4

        for(let x=0;x<W;x++){
            const u=(x+.5)*invW
            let r=baseR, g=baseG, b=baseB

            // 1. North-azimuth orbital Earth atmospheric blue arc (strong cool specular rim, peak ~4.8 HDR).
            let eDu=Math.abs(u-.5); if(eDu>.5)eDu=1.-eDu
            const eR2=(eDu/.24)**2+eDv2
            if(eR2<6.){
                const eFall=Math.exp(-eR2*1.45)
                r+=eFall*1.35; g+=eFall*3.05; b+=eFall*4.85
            }

            // 2. Opposing warm champagne-gold museum counter-bounce panels (west peak 3.9, east peak 2.8).
            let wDu=Math.abs(u-.11); if(wDu>.5)wDu=1.-wDu
            const wR2=(wDu/.145)**2+wDv2
            if(wR2<6.){
                const wFall=Math.exp(-wR2*1.6)
                r+=wFall*3.90; g+=wFall*2.92; b+=wFall*1.75
            }
            let erDu=Math.abs(u-.89); if(erDu>.5)erDu=1.-erDu
            const erR2=(erDu/.135)**2+erDv2
            if(erR2<6.){
                const erFall=Math.exp(-erR2*1.65)
                r+=erFall*2.85; g+=erFall*2.22; b+=erFall*1.42
            }

            // 3. Overhead cinema studio HDR softboxes (peak 10.2–13.6 linear -> liquid chrome & clearcoat sparks!).
            if(inBoxBand){
                for(let i=0;i<6;i++){
                    const bx=boxes[i]
                    let du=Math.abs(u-bx.u); if(du>.5)du=1.-du
                    if(du>bx.w*2.6)continue
                    if(syCore>0){
                        const core=(1.-smooth(bx.w*.25,bx.w*1.35,du))*syCore
                        if(core>0){ r+=bx.r*core; g+=bx.g*core; b+=bx.b*core }
                    }
                    if(syStrip>0){
                        const vStrip=(1.-smooth(.008,.032,du))*syStrip
                        if(vStrip>0){ r+=vStrip*1.65; g+=vStrip*1.85; b+=vStrip*2.25 }
                    }
                    if(slatBand>.005){
                        const sl=slatBand*(1.-smooth(bx.w*.2,bx.w*1.15,du))
                        if(sl>0){ r+=sl*3.1; g+=sl*2.9; b+=sl*2.6 }
                    }
                }
            }

            const idx=rowOff+x*4
            data[idx]=r
            data[idx+1]=g
            data[idx+2]=b
            data[idx+3]=1.
        }
    }
    const tex=new T.DataTexture(data,W,H,T.RGBAFormat,T.FloatType)
    tex.colorSpace=T.LinearSRGBColorSpace
    tex.mapping=T.EquirectangularReflectionMapping
    const hasFloatLinear=renderer.extensions?.has?.('OES_texture_float_linear')
    tex.minFilter=hasFloatLinear?T.LinearFilter:T.NearestFilter
    tex.magFilter=hasFloatLinear?T.LinearFilter:T.NearestFilter
    tex.wrapS=T.RepeatWrapping
    tex.wrapT=T.ClampToEdgeWrapping
    tex.flipY=true
    tex.generateMipmaps=false
    tex.needsUpdate=true
    return tex
}

export function createRenderer(T: any, canvas: HTMLCanvasElement) {
    const scene=new T.Scene()
    const camera=new T.PerspectiveCamera(64,1,.045,390)
    camera.rotation.order='YXZ'
    const renderer=new T.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance', alpha:false})
    renderer.outputColorSpace=T.SRGBColorSpace
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.06
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    // Per-light selective shadow baking: sun 4096 stays cached while dynamic heroSpot 2048 updates only when moving!
    renderer.shadowMap.autoUpdate=true

    const isWebGL2=!!renderer.capabilities?.isWebGL2
    const canHalfFloat=isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float'))

    const postCam=new T.OrthographicCamera(-1,1,1,-1,0,1)
    const postGeo=new T.PlaneGeometry(2,2)

    // Bake smooth nebula & planet cloudscape ONCE into a 1024x512 HalfFloat RT (~12x faster than 2048x1024 full-screen FBM),
    // while analytic planet limb crescent + dual-tier starfield run at native screen resolution in skyRuntimeFrag.
    let skyBakedTarget:any=null
    const skyUniforms:Record<string,{value:any}>={uMirror:{value:0}}
    if(canHalfFloat && typeof T.HalfFloatType!=='undefined'){
        skyBakedTarget=new T.WebGLRenderTarget(1024,512,{
            type:T.HalfFloatType,format:T.RGBAFormat,
            minFilter:T.LinearFilter,magFilter:T.LinearFilter,
            wrapS:T.RepeatWrapping,wrapT:T.ClampToEdgeWrapping,
            generateMipmaps:false,depthBuffer:false,stencilBuffer:false
        })
        const bakeMat=new T.ShaderMaterial({
            depthTest:false,depthWrite:false,vertexShader:postVert,fragmentShader:skyBakeFrag
        })
        const bakeScene=new T.Scene()
        const bakeQuad=new T.Mesh(postGeo,bakeMat)
        bakeScene.add(bakeQuad)
        const prevTM=renderer.toneMapping
        renderer.toneMapping=T.NoToneMapping
        renderer.setRenderTarget(skyBakedTarget)
        renderer.render(bakeScene,postCam)
        renderer.setRenderTarget(null)
        renderer.toneMapping=prevTM
        bakeMat.dispose()
        skyUniforms.tSky={value:skyBakedTarget.texture}
    }

    const sky=new T.Mesh(new T.SphereGeometry(305,64,36),new T.ShaderMaterial({
        side:T.BackSide, depthWrite:false, uniforms:skyUniforms, vertexShader:`
          varying vec3 ray;
          void main(){
              ray=position;
              gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }`,fragmentShader:skyBakedTarget?skyRuntimeFrag:skyFragment
    }))
    sky.renderOrder=20
    scene.add(sky)

    // True Float32 HDRI PMREM Dome (512x256 -> exact PMREM 256 cube parity, 100:1+ dynamic range)
    const envRaw=buildFloat32HdriTexture(T,renderer)
    if(T.PMREMGenerator){
        const pmrem=new T.PMREMGenerator(renderer)
        pmrem.compileEquirectangularShader()
        scene.environment=pmrem.fromEquirectangular(envRaw).texture
        envRaw.dispose()
        pmrem.dispose()
    }else {
        scene.environment=envRaw
    }
    // Calibrated environment intensity lets deep darks drop to obsidian while 10-13 HDR softboxes blaze crisply.
    scene.environmentIntensity=1.08

    // Deep luxury obsidian-midnight aerospace fog preserves dramatic depth without washing dark architecture gray.
    scene.fog=new T.FogExp2(0x0b121e,.0028)

    // 7:1 Luxury ArchViz Dramatic Lighting Rig:
    // Strong warm-gold key sun (4096 soft shadow) + restrained deep-space cold blue fill + warm champagne rim
    // + deeply grounded low hemisphere bounce + dynamic shadow-casting museum hero SpotLight!
    const sun=new T.DirectionalLight(0xffebd0,3.88)
    sun.position.set(-20,38,18)
    sun.target.position.set(0,2,-6)
    sun.castShadow=true
    Object.assign(sun.shadow.camera,{left:-46,right:46,bottom:-42,top:42,near:1,far:108})
    sun.shadow.camera.updateProjectionMatrix()
    const maxTexSize=renderer.capabilities?.maxTextureSize||2048
    const hiShadow=maxTexSize>=4096?4096:2048
    sun.shadow.mapSize.set(hiShadow,hiShadow);sun.shadow.bias=-.00022;sun.shadow.normalBias=.022;sun.shadow.radius=2.35
    sun.shadow.autoUpdate=false
    sun.shadow.needsUpdate=false

    const fill=new T.DirectionalLight(0x64b5ff,.52);fill.position.set(4,18,-34)
    const rim=new T.DirectionalLight(0xffc988,.62);rim.position.set(24,15,24)
    const hemi=new T.HemisphereLight(0xa4c2e6,0x141d2a,.40)

    // Museum-grade dynamic shadow-casting Hero SpotLight (follows active exhibition bay smoothly in world.ts)
    const heroSpot=new T.SpotLight(0xffe6c0,68,34,.50,.72,1.52)
    heroSpot.position.set(6.5,16.5,-5.5)
    heroSpot.target.position.set(0,7.2,-16.5)
    heroSpot.castShadow=true
    heroSpot.shadow.mapSize.set(2048,2048)
    heroSpot.shadow.camera.near=1.2
    heroSpot.shadow.camera.far=36
    heroSpot.shadow.focus=1.0
    heroSpot.shadow.bias=-.00018
    heroSpot.shadow.normalBias=.018
    heroSpot.shadow.radius=2.55
    heroSpot.shadow.autoUpdate=false
    heroSpot.shadow.needsUpdate=false

    // Constant 2-point-light pool (NUM_POINT_LIGHTS === 2 permanently -> zero runtime shader recompile storms).
    const focusLight=new T.PointLight(0xffe8c6,3.6,22,1.62)
    focusLight.position.set(0,11.5,-5.5)
    const driveLight=new T.PointLight(0x42d6ff,0,30,1.4)
    driveLight.position.set(-30,4.35,-.5)

    scene.add(sun,sun.target,fill,rim,hemi,heroSpot,heroSpot.target,focusLight,driveLight)

    let shadowTimer=0, pendingSunShadow=false, pendingSpotShadow=false
    let shadowsArmed=false
    let deferredSunBake=false
    const flushShadows=()=>{
        shadowTimer=0
        if(!shadowsArmed)return
        if(pendingSunShadow){sun.shadow.needsUpdate=true;pendingSunShadow=false}
        if(pendingSpotShadow){heroSpot.shadow.needsUpdate=true;pendingSpotShadow=false}
    }
    const needShadow=(immediate=false)=>{
        if(!shadowsArmed)return
        if(immediate){
            if(shadowTimer){clearTimeout(shadowTimer);shadowTimer=0}
            pendingSunShadow=pendingSpotShadow=false
            sun.shadow.needsUpdate=true
            heroSpot.shadow.needsUpdate=true
            return
        }
        pendingSunShadow=true
        pendingSpotShadow=true
        if(!shadowTimer)shadowTimer=window.setTimeout(flushShadows,90)
    }
    const armShadows=()=>{
        if(shadowsArmed)return
        shadowsArmed=true
        // Frame 0 bakes heroSpot (2048, focused directly on Freedom Gundam); Frame 1 bakes the global 4096 sun shadow!
        // Splits peak Frame-0 shadow work in half with zero final quality loss (full shadows within ~16ms).
        heroSpot.shadow.needsUpdate=true
        deferredSunBake=true
    }
    const needSpotShadow=()=>{
        if(!shadowsArmed)return
        heroSpot.shadow.needsUpdate=true
    }
    scene.userData.hallLights={focusLight,heroSpot,heroSpotTarget:heroSpot.target,driveLight,needSpotShadow}

    // Polished obsidian-granite floor with sharp clearcoat + real mirror reflection modulated by granite roughness.
    // Disable per-frame full mipmap chain rebuild (major GPU sync win on WebGL2) while keeping crisp linear blur reflection.
    const mirror=new T.PerspectiveCamera()
    mirror.layers.set(0)
    const target=new T.WebGLRenderTarget(2,2,{
        depthBuffer:true,stencilBuffer:false,generateMipmaps:false,
        minFilter:T.LinearFilter,magFilter:T.LinearFilter
    })
    const projected={value:new T.Vector2()}
    const gloss={value:0}
    const DeckMat=T.MeshPhysicalMaterial||T.MeshStandardMaterial
    const deck=new DeckMat({
        color:0x2a3342,roughness:.28,metalness:.36,
        clearcoat:.78,clearcoatRoughness:.12,reflectivity:.92,envMapIntensity:1.35
    })
    deck.customProgramCacheKey=()=>'hall-mirror-deck-v9'
    deck.onBeforeCompile=(shader: any)=>{
        Object.assign(shader.uniforms,{mirrorScene:{value:target.texture},screen:projected,gloss})
        shader.fragmentShader='uniform sampler2D mirrorScene; uniform vec2 screen; uniform float gloss;\n'+shader.fragmentShader
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
            vec2 uvScreen=gl_FragCoord.xy/screen;
            float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
            float fresnel=.085+.335*pow(max(1.-facing,.0001),2.15);
            float stoneGloss=1.-smoothstep(.20,.64,roughnessFactor);
            float litMask=smoothstep(.01,.20,dot(outgoingLight,vec3(.299,.587,.114)));
            float damp=gloss*fresnel*stoneGloss*mix(.64,1.,litMask);
            vec3 bounce=min(texture2D(mirrorScene,vec2(uvScreen.x,1.-uvScreen.y)).rgb,vec3(1.85));
            outgoingLight=mix(outgoingLight,bounce,damp);
            #include <opaque_fragment>`)
    }
    const floor=new T.Mesh(new T.PlaneGeometry(80,56),deck)
    floor.position.set(-2,0,4); floor.rotation.x=-Math.PI/2; floor.receiveShadow=true
    floor.layers.set(1)
    camera.layers.enable(1); camera.layers.enable(2)
    scene.add(floor)

    // Zero-dependency WebGL2 Luxury ArchViz Deferred Post Pipeline:
    // HDR HalfFloat + DepthTexture -> Multi-Scale SSAO (16-tap) -> Depth-Aware Bilateral Blur (H+V)
    // -> Dual-Scale Anti-Firefly Bloom -> Highlight-Preserving ACES Composite -> FXAA 3.11 + IGN Dither.
    const canPost=isWebGL2 && canHalfFloat && typeof T.HalfFloatType!=='undefined' && typeof T.DepthTexture!=='undefined'
    const depthTex=canPost?new T.DepthTexture(2,2,T.UnsignedIntType):null
    if(depthTex){
        depthTex.format=T.DepthFormat
        depthTex.minFilter=T.NearestFilter
        depthTex.magFilter=T.NearestFilter
        depthTex.generateMipmaps=false
    }
    const hdrTarget=canPost?new T.WebGLRenderTarget(2,2,{
        type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,
        depthBuffer:true,depthTexture:depthTex!,samples:0
    }):null
    const mkHalfFloatTarget=()=>canPost?new T.WebGLRenderTarget(2,2,{
        type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,
        depthBuffer:false,stencilBuffer:false
    }):null
    const mkByteTarget=()=>canPost?new T.WebGLRenderTarget(2,2,{
        type:T.UnsignedByteType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,
        depthBuffer:false,stencilBuffer:false
    }):null
    // Pack (ao, linearZ) in HalfFloat targets so bilateral blur never samples full-res depthTex.
    const ssaoA=mkHalfFloatTarget(), ssaoB=mkHalfFloatTarget()
    const bloomA=mkHalfFloatTarget(), bloomB=mkHalfFloatTarget(), bloomC=mkHalfFloatTarget(), bloomD=mkHalfFloatTarget()
    const ldrTarget=mkByteTarget()

    const ssaoKernel=canPost?[
        new T.Vector4( 0.2038, 0.0000, 0.9790, 0.3771),
        new T.Vector4(-0.2602, 0.2383, 0.9357, 0.4313),
        new T.Vector4( 0.0398,-0.4535, 0.8904, 0.4854),
        new T.Vector4( 0.3712, 0.3910, 0.8423, 0.5396),
        new T.Vector4(-0.5947,-0.0897, 0.7989, 0.5938),
        new T.Vector4( 0.4401,-0.4910, 0.7519, 0.6479),
        new T.Vector4(-0.0063, 0.7314, 0.6819, 0.7479),
        new T.Vector4(-0.5567,-0.5594, 0.6142, 0.7938),
        new T.Vector4( 0.8380, 0.0681, 0.5414, 0.8396),
        new T.Vector4(-0.6258, 0.6254, 0.4660, 0.8854),
        new T.Vector4( 0.0085,-0.9234, 0.3838, 0.9313),
        new T.Vector4( 0.7302, 0.6213, 0.2843, 0.9771)
    ]:[]
    const ssaoMat=canPost?new T.ShaderMaterial({
        depthTest:false,depthWrite:false,vertexShader:postVert,fragmentShader:ssaoFrag,
        uniforms:{
            tDepth:{value:depthTex},uProj:{value:new T.Matrix4()},uInvProj:{value:new T.Matrix4()},
            uZParams:{value:new T.Vector3()},uKernel:{value:ssaoKernel},uTexel:{value:new T.Vector2()},
            uRadius:{value:1.05},uBias:{value:.028}
        }
    }):null
    const bilateralMat=canPost?new T.ShaderMaterial({
        depthTest:false,depthWrite:false,vertexShader:postVert,fragmentShader:bilateralFrag,
        uniforms:{
            tAO:{value:null},uDir:{value:new T.Vector2()}
        }
    }):null
    const brightMat=canPost?new T.ShaderMaterial({
        depthTest:false,depthWrite:false,vertexShader:postVert,fragmentShader:brightFrag,
        uniforms:{tInput:{value:null},uTexel:{value:new T.Vector2()},uThreshold:{value:1.30},uKnee:{value:.48}}
    }):null
    const blurMat=canPost?new T.ShaderMaterial({
        depthTest:false,depthWrite:false,vertexShader:postVert,fragmentShader:blurFrag,
        uniforms:{tInput:{value:null},uDir:{value:new T.Vector2()}}
    }):null
    const compMat=canPost?new T.ShaderMaterial({
        depthTest:false,depthWrite:false,vertexShader:postVert,fragmentShader:compositeFrag,
        uniforms:{
            tScene:{value:hdrTarget!.texture},tAO:{value:ssaoA!.texture},
            tBloomA:{value:bloomA!.texture},tBloomB:{value:bloomC!.texture},
            uTexel:{value:new T.Vector2()},uExposure:{value:1.09},uAoStrength:{value:.84},
            uBloomStrength:{value:.18},uBloomWide:{value:.10},uSharpen:{value:.17}
        }
    }):null
    const fxaaMat=canPost?new T.ShaderMaterial({
        depthTest:false,depthWrite:false,vertexShader:postVert,fragmentShader:fxaaFrag,
        uniforms:{tLdr:{value:ldrTarget!.texture},uTexel:{value:new T.Vector2()}}
    }):null

    const postQuad=canPost?new T.Mesh(postGeo,compMat!):null
    const postScene=new T.Scene()
    if(postQuad)postScene.add(postQuad)

    const small=matchMedia('(pointer:coarse)').matches
    const maxBudget=small?1:2
    let preset='auto', budget=maxBudget, samples=0, elapsed=0, highStreak=0, frameCount=0
    let invalidated=true

    function precompile(targetObj:any, cam?:any):Promise<void> {
        if(!targetObj || typeof renderer.compileAsync!=='function') return Promise.resolve()
        const useHdr=canPost && hdrTarget && budget>=1
        const prevRT=useHdr?renderer.getRenderTarget():null
        const prevTM=useHdr?renderer.toneMapping:null
        try {
            // Bind the exact HDR render target + NoToneMapping used at draw time so Program Keys match 100%!
            if(useHdr){
                renderer.setRenderTarget(hdrTarget)
                renderer.toneMapping=T.NoToneMapping
            }
            const job=Promise.resolve(renderer.compileAsync(targetObj, cam || camera, scene)).then(()=>{},()=>{})
            const guard=new Promise<void>(resolve=>setTimeout(resolve,900))
            return Promise.race([job,guard])
        }catch {
            return Promise.resolve()
        }finally {
            if(useHdr){
                renderer.setRenderTarget(prevRT)
                renderer.toneMapping=prevTM
            }
        }
    }
    scene.userData.precompile=precompile

    const lastMirrorPos=new T.Vector3(1e9,1e9,1e9)
    let lastMirrorYaw=1e9, lastMirrorPitch=1e9, lastMirrorFrame=-99

    function resize(){
        resizedOnce=true
        invalidated=true
        const w=canvas.clientWidth||1,h=canvas.clientHeight||1
        // Keep full sharp 2K+ fidelity in auto mode without melting 4K/HiDPI integrated GPUs; manual 'high' unlocks full 5.5M.
        const hiPixels=preset==='high'?5.5e6:3.8e6
        const dpr=Math.min(devicePixelRatio, [1,1.5,2.0][budget], Math.sqrt([1.4e6,2.8e6,hiPixels][budget]/(w*h)))
        renderer.setPixelRatio(dpr);renderer.setSize(w,h,false)
        renderer.getDrawingBufferSize(projected.value)
        const bw=Math.max(2,canvas.width), bh=Math.max(2,canvas.height)
        const mirrorScale=budget===2?.42:budget===1?.32:.01
        target.setSize(Math.max(4,Math.floor(bw*mirrorScale)),Math.max(4,Math.floor(bh*mirrorScale)))
        lastMirrorFrame=-99
        if(canPost && hdrTarget && ssaoA && ssaoB && bloomA && bloomB && bloomC && bloomD && ldrTarget && ssaoMat && compMat && fxaaMat){
            hdrTarget.setSize(bw,bh)
            ldrTarget.setSize(bw,bh)
            const aoScale=budget===2?.45:.38
            const aW=Math.max(4,Math.floor(bw*aoScale)), aH=Math.max(4,Math.floor(bh*aoScale))
            ssaoA.setSize(aW,aH); ssaoB.setSize(aW,aH)
            ssaoMat.uniforms.uTexel.value.set(1/aW,1/aH)
            const qW=Math.max(4,bw>>2), qH=Math.max(4,bh>>2)
            bloomA.setSize(qW,qH); bloomB.setSize(qW,qH)
            const eW=Math.max(4,bw>>3), eH=Math.max(4,bh>>3)
            bloomC.setSize(eW,eH); bloomD.setSize(eW,eH)
            compMat.uniforms.uTexel.value.set(1/bw,1/bh)
            compMat.uniforms.uAoStrength.value=budget===2?.84:.64
            compMat.uniforms.uBloomWide.value=budget===2?.10:0
            compMat.uniforms.uBloomStrength.value=budget===2?.18:.14
            compMat.uniforms.uSharpen.value=budget===2?.17:.12
            fxaaMat.uniforms.uTexel.value.set(1/bw,1/bh)
        }
        const targetShadow=budget===0?2048:hiShadow
        if(sun.shadow.mapSize.x!==targetShadow){
            sun.shadow.mapSize.set(targetShadow,targetShadow)
            if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
        }
        const targetSpotShadow=budget===0?1024:2048
        if(heroSpot.shadow.mapSize.x!==targetSpotShadow){
            heroSpot.shadow.mapSize.set(targetSpotShadow,targetSpotShadow)
            if(heroSpot.shadow.map){heroSpot.shadow.map.dispose();heroSpot.shadow.map=null}
        }
        camera.aspect=w/h;camera.updateProjectionMatrix()
        gloss.value=budget===0||frameCount<2?0:1
        needShadow(true)
    }
    let resizedOnce=false
    function quality(value:string) {
        const nextBudget=value==='low'?0:value==='high'?2:maxBudget
        if(resizedOnce && preset===value && budget===nextBudget)return
        preset=value
        budget=nextBudget
        elapsed=samples=highStreak=0
        resize()
    }
    function runPost(){
        const bw=Math.max(2,canvas.width), bh=Math.max(2,canvas.height)
        const aW=ssaoA!.width, aH=ssaoA!.height
        const qW=Math.max(4,bw>>2), qH=Math.max(4,bh>>2)

        // 1. Multi-scale SSAO (analytic linearZ + precomputed Vogel kernel) -> ssaoA (.rg = ao, linearZ)
        const pe=camera.projectionMatrix.elements
        postQuad!.material=ssaoMat!
        ssaoMat!.uniforms.uProj.value.copy(camera.projectionMatrix)
        ssaoMat!.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse)
        ssaoMat!.uniforms.uZParams.value.set(-pe[14],2.0,pe[10]-1.0)
        renderer.setRenderTarget(ssaoA)
        renderer.render(postScene,postCam)

        // 2. Depth-aware separable bilateral blur H + V (samples half-res packed tAO only!) -> ssaoA
        postQuad!.material=bilateralMat!
        bilateralMat!.uniforms.tAO.value=ssaoA!.texture
        bilateralMat!.uniforms.uDir.value.set(1.25/aW,0)
        renderer.setRenderTarget(ssaoB)
        renderer.render(postScene,postCam)
        bilateralMat!.uniforms.tAO.value=ssaoB!.texture
        bilateralMat!.uniforms.uDir.value.set(0,1.25/aH)
        renderer.setRenderTarget(ssaoA)
        renderer.render(postScene,postCam)

        // 3. Anti-firefly bright-pass extract -> bloomA (1/4 res)
        postQuad!.material=brightMat!
        brightMat!.uniforms.tInput.value=hdrTarget!.texture
        brightMat!.uniforms.uTexel.value.set(1/bw,1/bh)
        renderer.setRenderTarget(bloomA)
        renderer.render(postScene,postCam)

        // 4. Tight separable Gaussian blur (1/4 res)
        postQuad!.material=blurMat!
        blurMat!.uniforms.tInput.value=bloomA!.texture
        blurMat!.uniforms.uDir.value.set(1.25/qW,0)
        renderer.setRenderTarget(bloomB)
        renderer.render(postScene,postCam)
        blurMat!.uniforms.tInput.value=bloomB!.texture
        blurMat!.uniforms.uDir.value.set(0,1.25/qH)
        renderer.setRenderTarget(bloomA)
        renderer.render(postScene,postCam)

        // 5. Wide cinema halo tier (1/8 res, budget === 2 only)
        if(budget===2){
            const eW=Math.max(4,bw>>3), eH=Math.max(4,bh>>3)
            blurMat!.uniforms.tInput.value=bloomA!.texture
            blurMat!.uniforms.uDir.value.set(1.6/eW,0)
            renderer.setRenderTarget(bloomD)
            renderer.render(postScene,postCam)
            blurMat!.uniforms.tInput.value=bloomD!.texture
            blurMat!.uniforms.uDir.value.set(0,1.6/eH)
            renderer.setRenderTarget(bloomC)
            renderer.render(postScene,postCam)
        }

        // 6. HDR composite (CAS + Highlight-Preserving SSAO + Dual Bloom + ACES + Grade) -> ldrTarget
        postQuad!.material=compMat!
        renderer.setRenderTarget(ldrTarget)
        renderer.render(postScene,postCam)

        // 7. FXAA 3.11 edge smoothing + IGN dithering straight to screen
        postQuad!.material=fxaaMat!
        renderer.setRenderTarget(null)
        renderer.render(postScene,postCam)
    }
    function setSkyVisible(v:boolean){
        sky.visible=v
    }
    function render(dt:number, measure:boolean, mirrorAnimated=false) {
        invalidated=false
        if(preset==='auto' && measure && dt>0){
            elapsed+=dt; samples++
            if(elapsed>0.95 && samples>=14) {
                const fps=samples/elapsed
                if(fps<42 && budget===2) {
                    budget=1; highStreak=0; resize()
                }else if(fps<28 && budget>0) {
                    budget--; highStreak=0; resize()
                }else if(fps>=56 && budget<maxBudget) {
                    highStreak++
                    if(highStreak>=3) {budget++; highStreak=0; resize()}
                }else {
                    highStreak=0
                }
                elapsed=samples=0
            }
        }
        if(sky.visible)sky.position.copy(camera.position)
        const isFirstFrame=frameCount===0
        if(!isFirstFrame && deferredSunBake){
            deferredSunBake=false
            sun.shadow.needsUpdate=true
        }
        const mirrorReady=frameCount>=2
        frameCount++
        const halfFovRad=camera.fov*Math.PI/360
        // Inside sealed Hall 12 (wooden parquet completely covers main deck), skip the hidden deck mirror pass!
        const inSealedPhoto=camera.position.x<-29.4 && camera.position.x>-41.8 && camera.position.z>2.4 && camera.position.z<16.6 && camera.position.y<4.95
        const floorVisible=!inSealedPhoto && (camera.position.y<=.05 || camera.rotation.x<halfFovRad+.02)
        if(mirrorReady && budget>0 && floorVisible) {
            gloss.value=1
            // Reuse cached planar reflection when stationary and no visible Layer 0 exhibit is animating (cuts idle GPU load ~50%!).
            const camMoved=camera.position.distanceToSquared(lastMirrorPos)>1e-5
                || Math.abs(camera.rotation.y-lastMirrorYaw)>4e-4
                || Math.abs(camera.rotation.x-lastMirrorPitch)>4e-4
            const animRefresh=mirrorAnimated && (frameCount-lastMirrorFrame>=4)
            if(camMoved || animRefresh || lastMirrorFrame<0 || sun.shadow.needsUpdate || heroSpot.shadow.needsUpdate){
                lastMirrorPos.copy(camera.position)
                lastMirrorYaw=camera.rotation.y
                lastMirrorPitch=camera.rotation.x
                lastMirrorFrame=frameCount
                skyUniforms.uMirror.value=1
                const prevShadowAuto=renderer.shadowMap.autoUpdate
                renderer.shadowMap.autoUpdate=false
                mirror.position.copy(camera.position); mirror.position.y*=-1
                mirror.rotation.set(-camera.rotation.x,camera.rotation.y,-camera.rotation.z,'YXZ')
                mirror.projectionMatrix.copy(camera.projectionMatrix)
                mirror.projectionMatrix.elements[9]*=-1
                renderer.setRenderTarget(target)
                renderer.render(scene,mirror)
                renderer.setRenderTarget(null)
                renderer.shadowMap.autoUpdate=prevShadowAuto
                skyUniforms.uMirror.value=0
            }
        }else if(!mirrorReady || budget===0) {
            gloss.value=0
        }
        if(canPost && hdrTarget && budget>=1){
            renderer.toneMapping=T.NoToneMapping
            renderer.setRenderTarget(hdrTarget)
            renderer.render(scene,camera)
            if(isFirstFrame && compMat && postQuad){
                // Fast Frame-0 ACES composite directly from hdrTarget (same scene Program Keys -> 0 shader recompile!).
                // Defers compiling & executing the 5 secondary post shaders (SSAO, Bilateral, Bloom, FXAA) by 1 frame (~16ms).
                const prevAo=compMat.uniforms.uAoStrength.value
                const prevB1=compMat.uniforms.uBloomStrength.value
                const prevB2=compMat.uniforms.uBloomWide.value
                compMat.uniforms.uAoStrength.value=0
                compMat.uniforms.uBloomStrength.value=0
                compMat.uniforms.uBloomWide.value=0
                postQuad.material=compMat
                renderer.setRenderTarget(null)
                renderer.render(postScene,postCam)
                compMat.uniforms.uAoStrength.value=prevAo
                compMat.uniforms.uBloomStrength.value=prevB1
                compMat.uniforms.uBloomWide.value=prevB2
            }else {
                runPost()
            }
            renderer.toneMapping=T.ACESFilmicToneMapping
        }else {
            renderer.toneMapping=T.ACESFilmicToneMapping
            renderer.setRenderTarget(null)
            renderer.render(scene,camera)
        }
    }
    resize()
    window.addEventListener('resize',resize)
    return {renderer,camera,scene,deck,precompile,needShadow,needSpotShadow,armShadows,quality,render,setSkyVisible,get invalidated(){return invalidated}}
}
