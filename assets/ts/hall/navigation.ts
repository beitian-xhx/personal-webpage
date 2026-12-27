import type {Point} from './plan'

// A small uniform floor grid; each edge and shortcut must be clear for a player of the same radius.
type Passable=(x:number,z:number,burst:boolean)=>boolean
export const distance=(a:Point,b:Point)=>Math.hypot(b.x-a.x,b.z-a.z)
export function navigatorGrid(canStand:Passable){
    const width=79,height=55,count=width*height
    const nodes=Array.from({length:count},(_,i)=>({x:i%width-41,z:Math.floor(i/width)-23}))
    const links=new Map<boolean,number[][]>()
    function open(a:Point,b:Point,burst:boolean,pad=0){
        const n=Math.ceil(distance(a,b)*6)
        for(let i=1;i<n;i++){
            const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n
            if(!canStand(x,z,burst))return false
            if(pad && i>2 && i<n-2 && (!canStand(x-pad,z-pad,burst)||!canStand(x+pad,z+pad,burst)||
               !canStand(x-pad,z+pad,burst)||!canStand(x+pad,z-pad,burst)))return false
        }
        return true
    }
    function prepare(burst:boolean){
        const graph=nodes.map(()=>[] as number[])
        const valid=nodes.map(p=>canStand(p.x,p.z,burst))
        for(let i=0;i<count;i++)if(valid[i]) {
            for(const d of [1,width]) {
                const j=i+d
                if(!valid[j]||(d===1&&j%width===0)||!open(nodes[i],nodes[j],burst))continue
                graph[i].push(j);graph[j].push(i)
            }
        }
        links.set(burst,graph)
        return graph
    }
    function route(from:Point,to:Point,burst:boolean) {
        if(!canStand(from.x,from.z,burst)||!canStand(to.x,to.z,burst))return []
        if(open(from,to,burst,.18))return [{...from},to]
        const graph=links.get(burst)??prepare(burst)
        const previous=new Int32Array(count).fill(-1), queue=new Int32Array(count)
        let front=0,tail=0
        // Use several line-of-sight entry nodes so the route also works from a narrow alcove.
        for(let i=0;i<count;i++) {
            const p=nodes[i]
            if(!graph[i].length || Math.abs(p.x-from.x)>3.5 || Math.abs(p.z-from.z)>3.5)continue
            if(open(from,p,burst)){queue[tail++]=i;previous[i]=i}
        }
        while(front<tail){
            let i=queue[front++]
            const p=nodes[i]
            if(distance(p,to)<2 && open(p,to,burst)){
                const raw:Point[]=[to]
                while(previous[i]!==i){raw.push(nodes[i]);i=previous[i]}
                raw.push(nodes[i],{...from});raw.reverse()
                const smooth=[raw[0]]
                for(let k=0;k<raw.length-1;){
                    let next=raw.length-1
                    while(next>k+1&&!open(raw[k],raw[next],burst,.16))next--
                    smooth.push(raw[next]);k=next
                }
                return smooth
            }
            for(const j of graph[i])if(previous[j]<0){
                previous[j]=i;queue[tail++]=j
            }
        }
        return []
    }
    return {route,open}
}

// Render the guide marks on the deck itself. A single draw call covers the entire route.
export function deckGuide(T:any,scene:any,level:(x:number,z:number)=>number){
    const form=new T.Shape()
    form.moveTo(0,.26)
    for(const [x,y] of [[.34,-.06],[.34,-.24],[0,.04],[-.34,-.24],[-.34,-.06],[0,.26]])form.lineTo(x,y)
    const material=new T.MeshBasicMaterial({color:0x8affea,toneMapped:false,side:T.DoubleSide})
    const geometry=new T.ShapeGeometry(form)
    geometry.rotateX(-Math.PI/2)
    const arrows=new T.InstancedMesh(geometry,material,128)
    arrows.layers.set(1)
    arrows.frustumCulled=false
    arrows.count=0
    scene.add(arrows)
    const arrow=new T.Object3D()
    function trace(path:Point[],upper:boolean,accent:string) {
        let n=0,travel=0,next=.6
        material.color.set(accent)
        for(let i=1;i<path.length;i++){
            const a=path[i-1],b=path[i],length=distance(a,b)
            arrow.rotation.y=Math.atan2(a.x-b.x,a.z-b.z)
            while(next<travel+length && n<128){
                const t=(next-travel)/length
                const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t
                arrow.position.set(x,(upper?12.87:level(x,z))+.062,z)
                arrow.updateMatrix();arrows.setMatrixAt(n++,arrow.matrix)
                next+=1.15
            }
            travel+=length
        }
        arrows.count=n
        arrows.instanceMatrix.needsUpdate=true
    }
    return {trace,arrows}
}
