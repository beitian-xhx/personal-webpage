// Node 24, gltfpack 0.24.0. Run only on fresh Blender / ship outputs.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { GLTFLoader } from '../../static/vendor/three/GLTFLoader.js'
import { MeshoptDecoder } from '../../static/vendor/three/meshopt_decoder.module.js'
import { Box3, Vector3 } from '../../static/vendor/three/three.module.js'
const modules = createRequire(resolve(process.argv[2] || '.', 'package.json'))
const gltfpack = modules('gltfpack')
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
async function check(buffer) {
  const {scene} = await loader.parseAsync(new Uint8Array(buffer).buffer, '')
  scene.updateMatrixWorld()
  let triangles = 0, calls = 0
  scene.traverse(o => {
    if (!o.isMesh) return
    triangles += (o.geometry.index || o.geometry.attributes.position).count / 3
    calls++
  })
  const box = new Box3().setFromObject(scene,true)
  if (box.isEmpty() || !triangles) throw Error('Missing geometry')
  return { size: box.getSize(new Vector3()), calls, triangles }
}

const shell = process.argv[3]
for (const name of shell ? ['apollo'] : ['ship','freedom','burst','whale']) {
  const url = new URL('../../static/models/hall/'+name+'.glb', import.meta.url)
  const input = readFileSync(shell || url)
  const before = await check(input)
  const json = JSON.parse(input.subarray(20, 20+input.readUInt32LE(12)))
  if(json.extensionsUsed?.includes('EXT_meshopt_compression')) throw Error('Already packed '+name)
  let result
  await gltfpack.pack(['-i', name+'.glb', '-o', 'packed.glb', '-km', '-vp','16', '-vn','10', '-cc'], {
    read: () => input, write: (_, bytes) => { result = Buffer.from(bytes) }
  })
  const after = await check(result)
  if (before.size.distanceTo(after.size) > .0002 * before.size.length()) throw Error('Bounds changed '+name)
  console.log(name, result.byteLength, after.calls, after.triangles, after.size.toArray().map(x => x.toFixed(3)))
  writeFileSync(url, result)
}
