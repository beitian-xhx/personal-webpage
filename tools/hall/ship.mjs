// Turn the existing Natural Selection geometry generators into a static berth model.
import { registerHooks, createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'

const src = process.argv[2]
const modules = createRequire(resolve(process.argv[3] || '.', 'package.json'))
const three = pathToFileURL(modules.resolve('three')).href.replace('three.cjs', 'three.module.js')
registerHooks({
  resolve(name, context, next) {
    if (name === 'three') return next(three, context)
    if (name.startsWith('three/addons/')) return next(new URL('../examples/jsm/' + name.slice(13), three).href, context)
    return next(name, context)
  }
})
const T = await import('three')
const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
const load = file => import(pathToFileURL(resolve(src, file)).href)
const { Bucket } = await load('lib/bucket.js')
const hull = await load('ship/hull.js')
const modulesA = await load('ship/modules.js')
const details = await load('ship/details.js')
const palette = {
  plate: 0xb5c2ce, plateB: 0x8492a2, plateC: 0x525e72, dark: 0x263443,
  gun: 0x546577, trim: 0x9babb2, pipe: 0x76828f, glass: 0x172630, deck: 0xd2d4d2,
  shelf: 0x56616d, belly: 0x4c5664, stripe: 0xff6f26, win: 0x15212c, strobeA: 0xfefefe,
  strobeB: 0xfefefe, navRed: 0xff360b, navGrn: 0x21ff98, dotRed: 0xff4e39, dotBlue: 0x0099ff,
  driveGlow: 0x51eaff, auxDriveGlow: 0x98f7ff, decal: 0x172630, decalStern: 0x172630
}
const mats = {}
for (const [name, color] of Object.entries(palette)) {
  const lit = /Glow|strobe|nav|dot/.test(name)
  mats[name] = new T.MeshStandardMaterial({ name, color, roughness: .55, metalness: .42, emissive: lit ? color : 0, emissiveIntensity: lit ? 3 : 0 })
}
const b = new Bucket(mats)
for (const fn of ['buildHull', 'buildPatchFields', 'buildDeck', 'buildBridge', 'buildSideArmor',
                  'buildBottom', 'buildStructures', 'buildSideThrusters', 'buildBow']) hull[fn](b)
for (let n=1; n<=7; n++) modulesA['buildA'+n](b)
details.buildDetails(b, mats)
const scene = b.build('自然选择号')
for (const child of scene.children) child.geometry.deleteAttribute('uv')
// Only binary buffers are exported. The Three.js exporter expects FileReader for Blob reads.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend() }
}
const data = await new GLTFExporter().parseAsync(scene, { binary: true })
const destination = new URL('../../static/models/hall/', import.meta.url)
mkdirSync(destination, { recursive: true })
writeFileSync(new URL('ship.glb', destination), new Uint8Array(data))
console.log(scene.children.length, 'materials,', data.byteLength, 'bytes')
