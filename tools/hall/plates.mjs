// Project the final compressed car mesh into each Cycles camera. RGB is the
// original studio render. Lossless alpha stores the frontmost depth in 1/32 m.
// This lets the walking camera reject hidden paint, tires and far-side windows.
import { readFileSync, mkdirSync, statSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { GLTFLoader } from '../../static/vendor/three/GLTFLoader.js'
import { MeshoptDecoder } from '../../static/vendor/three/meshopt_decoder.module.js'
import { Vector3 } from '../../static/vendor/three/three.module.js'

const source=resolve(process.argv[2])
const output=resolve('static/models/hall/apollo')
const metadata=JSON.parse(readFileSync(join(source,'views.json'),'utf8'))
if (metadata.distance!==9 || metadata.width!==6.18 || metadata.views.length!==37 ||
    Math.abs(metadata.target[2]-.56)>1e-6) throw Error('Unexpected camera calibration')
mkdirSync(output,{recursive:true})
const bytes=readFileSync(resolve(output+'.glb'))
const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer,'')
scene.updateMatrixWorld()
const positions=[], indices=[], point=new Vector3()
scene.traverse(m=>{
  if(!m.isMesh) return
  const offset=positions.length/3
  const g=m.geometry, p=g.attributes.position
  for(let i=0;i<p.count;i++){
    point.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld)
    positions.push(point.x,point.y-metadata.target[2],point.z)
  }
  for(let j=0;j<(g.index||p).count;j++) indices.push((offset+(g.index?g.index.getX(j):j))*3)
})
const xyz=Float32Array.from(positions), faces=Uint32Array.from(indices), screen=new Float32Array(xyz.length)
function rasterize({size:[w,h],yaw,pitch}){
  const c=Math.cos(yaw), s=Math.sin(yaw), cb=Math.cos(pitch), sb=Math.sin(pitch)
  const scale=w*metadata.distance/metadata.width, buffer=new Float32Array(w*h)
  for(let i=0;i<xyz.length;i+=3){
    const x=xyz[i], y=xyz[i+1], z=xyz[i+2], t=x*s+z*c
    const inv=1/(metadata.distance-t*cb-y*sb)
    screen[i]=w*.5+(x*c-z*s)*scale*inv-.5
    screen[i+1]=h*.5-(y*cb-t*sb)*scale*inv-.5
    screen[i+2]=inv
  }
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i], b=faces[i+1], d=faces[i+2]
    const ax=screen[a], ay=screen[a+1], bx=screen[b], by=screen[b+1], cx=screen[d], cy=screen[d+1]
    const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),right=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)))
    const top=Math.max(0,Math.ceil(Math.min(ay,by,cy))),bottom=Math.min(h-1,Math.floor(Math.max(ay,by,cy)))
    if(left>right || top>bottom) continue
    const ux=bx-ax, uy=by-ay, vx=cx-ax, vy=cy-ay
    const denom=ux*vy-uy*vx
    if (Math.abs(denom)<1e-8) continue
    const za=screen[a+2], zb=screen[b+2]-za, zc=screen[d+2]-za
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const v=((x-ax)*vy-(y-ay)*vx)/denom
      const u=((y-ay)*ux-(x-ax)*uy)/denom
      if(v<0 || u<0 || v+u>1)continue
      const depth=za+v*zb+u*zc
      const j=y*w+x
      if(depth>buffer[j])buffer[j]=depth
    }
  }
  const alpha=Buffer.alloc(w*h)
  for(let i=0;i<buffer.length;i++)if(buffer[i])alpha[i]=Math.round(160+(metadata.distance-1/buffer[i])*32)
  return alpha
}

function ff(args, input) {
  return execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{input,maxBuffer:16*1024**2})
}
const extract=file=>ff(['-i',file,'-vf','alphaextract','-pix_fmt','gray','-f','rawvideo','pipe:1'])
let total=0, worst=1
for(const view of metadata.views) {
  const src=join(source,view.image), dest=join(output,view.image.replace('.png','.webp'))
  const alpha=rasterize(view), original=extract(src)
  let hits=0, union=0
  for(let p=0;p<alpha.length;p++){
    if(original[p]>110 && alpha[p])hits++
    if(original[p]>110 || alpha[p])union++
  }
  const iou=hits/union
  if(!(iou>.94)) throw Error('Camera mismatch: '+view.image+' overlap '+iou.toFixed(3))
  worst=Math.min(worst,iou)
  ff(['-i',src,'-f','rawvideo','-pixel_format','gray','-video_size',view.size.join('x'),'-i','pipe:0',
    '-filter_complex','[0:v]format=rgb24[rgb];[rgb][1:v]alphamerge,format=yuva420p',
    '-frames:v','1','-c:v','libwebp','-quality','90','-compression_level','5',dest],alpha)
  if(!extract(dest).equals(alpha))throw Error('Damaged depth: '+dest)
  total+=statSync(dest).size
  console.log(view.image, iou.toFixed(4),statSync(dest).size)
}
console.log('TOTAL',total,'bytes; minimum silhouette overlap',worst)
