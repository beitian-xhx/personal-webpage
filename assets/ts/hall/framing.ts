// Inspection is an optical zoom on a safe orbit. Zooming in never moves through the exhibit.
type Station = {x:number; z:number; y:number; distance:number}
type Outline = [y:number, radiusX:number, radiusZ:number, offsetZ?:number][]
const monumentOutline:Outline=[[.26,1.85,1.85],[1.65,1.85,1.85],[3.1,1.45,1.45]]
const outlines:Record<string,Outline>={
    freedom:[[.3,3.65,2.85],[5.8,5.3,3.2],[10.4,5.6,4],[14.7,7,3.2],[18.3,6.7,1.3,-1.86]],
    burst:[[.9,4.5,3.8],[5.2,5.1,4.6],[11.4,7.1,5.7],[14.1,6.9,5.5,-1.2],[17.3,6.9,2.8,-3.1]],
    starship:[[4.3,1.05,.25,10.2],[4.3,1.4,1.6,8.2],[4.4,2.44,8],[3,1.9,6.8],[5.9,1.6,6.4],[4.48,.22,.15,-9.2]],
    models:[[.09,2.82,1.38],[.72,2.73,1.32],[1.33,2.52,1.11]],
    arms:[[.15,1.55,.95],[1.14,2.17,1.68],[1.7,1.75,1.21],[3,1.2,.9]],
    mimir:[[.57,.6,.6],[1.6,2.1,2.1],[3.2,2.64,2.64],[4.8,2.1,2.1],[5.84,.6,.6]],
    mytime:[[.24,1.75,1.2],[1.97,1.72,1.15],[3.59,1,.72]],
    whale:[[.26,1.12,1.32],[2,1.65,1.77],[3,1.62,1.62],[4.6,.64,.64]],
    news:monumentOutline,
    tracking:monumentOutline,
    paper:monumentOutline,
    ledger:monumentOutline,
    photo:[[.26,1.85,1.85],[1.65,1.9,1.8],[2.95,1.5,1.4]],
    essay:[[.26,2.0,2.0],[1.45,1.8,1.8],[2.65,1.3,1.3]],
    homepage:[[.26,2.15,2.15],[1.85,2.1,2.1],[3.45,1.75,1.75]]
}
const samples:Record<string,number[][]>={}
for(const [id,slices] of Object.entries(outlines)) {
    const pts=samples[id]=[] as number[][]
    for(const [y,rx,rz,offset=0] of slices)for(let i=0;i<20;i++){
        const a=i*Math.PI/10, x=Math.sin(a)*rx,z=Math.cos(a)*rz+offset
        pts.push(id==='models'?[.917*x+.399*z,y,.917*z-.399*x]:[x,y,z])
    }
}
// Horizontal clearance and overhead clearance for all 14 independent halls, in metres.
const limits:Record<string,number[]>={
    freedom:[-14.3,14.3,-22.65,10,19.05],
    starship:[-40.4,-17.25,-22.64,.95,10.56],
    arms:[18,32.9,-21,.6,8.5],
    mimir:[-13.04,-1,15,29.4,9.6],
    mytime:[-14.34,-4,1,12.61,7.5],
    whale:[1,15,15,30.2,9.6],
    models:[1,14,-1,12.1,6.5],
    news:[17.2,25.8,3.2,15.8,8.4],
    tracking:[28.2,36.8,3.2,15.8,8.4],
    paper:[17.2,25.8,18.2,30.8,8.4],
    ledger:[28.2,36.8,18.2,30.8,8.4],
    photo:[-40.5,-32.2,3.4,15.4,4.45],
    essay:[-27.8,-17.2,3.2,15.8,8.4],
    homepage:[-40.6,-17.2,18.2,30.8,8.6]
}
function edge(p:number,d:number,a:number,b:number){
    return Math.abs(d)<.0001?Infinity:((d<0?a:b)-p)/d
}
export function frameExhibit(id:string,p:Station,yaw:number,pitch:number,aspect:number,zoom:number,burst=false) {
    const [left,right,back,front,ceiling]=limits[id]||limits.news
    // Frame Natural Selection from a rear-starboard 3/4 hero angle so both the lofted hull and
    // the 5-nozzle fusion drive array remain clearly visible on initial inspection.
    const viewYaw=id==='starship'?yaw-.36:yaw
    const viewPitch=id==='starship'?Math.max(-.35,pitch-.13):pitch
    const sx=Math.sin(viewYaw),sz=Math.cos(viewYaw)
    const radius=p.distance*Math.cos(viewPitch)
    let y=Math.max(id==='starship'?2.38:.5,Math.min(ceiling,p.y+p.distance*Math.sin(viewPitch)))
    let d=Math.min(radius,edge(p.x,sx,left,right),edge(p.z,sz,back,front))
    // The ceiling steps down towards the lobby. Keep high views inside the tall bay.
    if(id==='freedom'){
        if(y>10.55&&sz>0)d=Math.min(d,11.5/sz)
        if(y<3.35)d=Math.min(d,11/Math.max(.01,Math.abs(sx)))
    }
    if(id==='starship' && y<3.45 && Math.abs(sx*d)>6.9)y=3.45
    const dist=Math.hypot(d,y-p.y)
    const cos=d/dist,sin=(y-p.y)/dist
    const portrait=aspect<.88
    const shiftX=portrait?0:.071,shiftY=portrait?.116:.053
    // Fit projected silhouettes, including the nose and tail in quarter views.
    let halfHeight=id==='starship'?.49:id==='models'?.53:id==='mytime'?.48:.55
    for(const [x,py,z] of samples[burst?'burst':id]||samples.news){
        const side=x*sz-z*sx, towards=x*sx+z*sz
        const v=py-p.y
        const depth=Math.max(.5,dist-towards*cos-v*sin)
        const up=v*cos-towards*sin
        halfHeight=Math.max(halfHeight,Math.abs(side)/(depth*aspect*(portrait?.89:.795)),
            Math.abs(up)/(depth*(up>0?(portrait?.65:.82):(portrait?.93:.94))))
    }
    return {
        x:p.x+sx*d,y,z:p.z+sz*d,
        fov:Math.min(132,Math.atan(halfHeight*zoom)*360/Math.PI),shiftX,shiftY
    }
}
