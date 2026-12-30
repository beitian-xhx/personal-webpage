// High-Precision Aerospace Metal Orbital Museum Architecture (v5).
// Eliminates sharp 90-degree primitive boxes with true 3D beveled ExtrudeGeometry
// aerospace armor cladding, 45-degree octagonal beveled bulkhead portals,
// chamfered panoramic space-station viewport corners, sculpted hull ribs with
// wide shoes & upper corbels, grounded wall/column AO shadows, and cast shadows.
//
// Layer discipline (coordinated with render.ts):
// - Layer 0: primary interior aerospace solids (reflected in deck mirror & casts shadows)
// - Layer 1: floor & coplanar floor inlays / AO shadows (excluded from mirror)
// - Layer 2: sunlit exterior orbital vista, high ceiling ribs/coffers, Bay 01
//            volumetric shafts & motes, Bay 06 floor caustics (excluded from mirror).

import { createArchitecturalMaterials, type ArchitecturalMaterials } from './materials'
import { monumentIds, library, stations } from './plan'

export type Box2Tuple = [x: number, z: number, width: number, depth: number]

export interface EnvironmentContext {
    T: any
    scene: any
    renderer?: any
    materials?: ArchitecturalMaterials
    rooms?: Array<{ id: string; accent?: string; number?: string; title?: string }>
    hallWidth?: number
}

export interface EnvironmentStats {
    drawCalls: number
    mirrorDrawCalls: number
    instances: number
    meshes: number
    buildMs: number
}

export interface EnvironmentHandle {
    group: any
    materials: ArchitecturalMaterials
    colliders: Box2Tuple[]
    stats: EnvironmentStats
    tick: (elapsed: number, dt: number, opening?: boolean, camera?: any) => void
    dispose: () => void
}

type GeomKey = 'bevel' | 'gusset' | 'cyl' | 'plane' | 'shaft'

const noopRaycast = () => {}

// True 3D 12-edge beveled prism (bevelEnabled: true on ExtrudeGeometry) so EVERY
// aerospace hull plate, beam, rib, jamb, and lintel catches sharp 45° metallic rim specular!
function createBeveledPrismGeometry(T: any) {
    const h = 0.46 // + 0.04 bevelSize = exact [-0.5, +0.5] X/Y bounds
    const c = 0.06
    const shape = new T.Shape()
    shape.moveTo(-h + c, -h)
    shape.lineTo(h - c, -h)
    shape.lineTo(h, -h + c)
    shape.lineTo(h, h - c)
    shape.lineTo(h - c, h)
    shape.lineTo(-h + c, h)
    shape.lineTo(-h, h - c)
    shape.lineTo(-h, -h + c)
    shape.closePath()
    const geom = new T.ExtrudeGeometry(shape, {
        depth: 0.92, // + 2 * 0.04 bevelThickness = exact [-0.5, +0.5] Z bounds
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
        curveSegments: 1
    })
    geom.translate(0, 0, -0.46)
    geom.computeVertexNormals()
    return geom
}

// 45° beveled triangular aerospace corner gusset for octagonal bulkhead portals & viewport corners!
// Right-angle corner at (-0.5, +0.5) in XY, hypotenuse sloping from (-0.5, -0.5) to (+0.5, +0.5).
function createBeveledGussetGeometry(T: any) {
    const shape = new T.Shape()
    shape.moveTo(-0.46, 0.46)
    shape.lineTo(0.46, 0.46)
    shape.lineTo(-0.46, -0.46)
    shape.closePath()
    const geom = new T.ExtrudeGeometry(shape, {
        depth: 0.92,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
        curveSegments: 1
    })
    geom.translate(0, 0, -0.46)
    geom.computeVertexNormals()
    return geom
}

function createHexPlateGeometry(T: any, radius: number) {
    const shape = new T.Shape()
    for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6
        const x = Math.cos(a) * radius
        const y = Math.sin(a) * radius
        if (i === 0) shape.moveTo(x, y)
        else shape.lineTo(x, y)
    }
    shape.closePath()
    const geom = new T.ShapeGeometry(shape)
    const pos = geom.attributes.position
    const uv = new Float32Array(pos.count * 2)
    for (let i = 0; i < pos.count; i++) {
        uv[i * 2] = pos.getX(i) / (radius * 2) + 0.5
        uv[i * 2 + 1] = pos.getY(i) / (radius * 2) + 0.5
    }
    geom.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geom.rotateX(Math.PI / 2)
    return geom
}

function mergeStaticGeometries(T: any, geometries: any[]) {
    let totalVerts = 0
    let totalIdx = 0
    for (const g of geometries) {
        totalVerts += g.attributes.position.count
        totalIdx += g.index ? g.index.count : g.attributes.position.count
    }
    const pos = new Float32Array(totalVerts * 3)
    const norm = new Float32Array(totalVerts * 3)
    const uv = new Float32Array(totalVerts * 2)
    const idx = new Uint32Array(totalIdx)
    let vOff = 0
    let iOff = 0
    for (const g of geometries) {
        const p = g.attributes.position
        const n = g.attributes.normal
        const u = g.attributes.uv
        pos.set(p.array, vOff * 3)
        if (n) norm.set(n.array, vOff * 3)
        if (u) uv.set(u.array, vOff * 2)
        if (g.index) {
            const arr = g.index.array
            for (let k = 0; k < arr.length; k++) idx[iOff + k] = arr[k] + vOff
            iOff += arr.length
        } else {
            for (let k = 0; k < p.count; k++) idx[iOff + k] = vOff + k
            iOff += p.count
        }
        vOff += p.count
        g.dispose()
    }
    const merged = new T.BufferGeometry()
    merged.setAttribute('position', new T.BufferAttribute(pos, 3))
    merged.setAttribute('normal', new T.BufferAttribute(norm, 3))
    merged.setAttribute('uv', new T.BufferAttribute(uv, 2))
    merged.setIndex(new T.BufferAttribute(idx, 1))
    merged.computeBoundingSphere()
    return merged
}

function mulberry32(seed: number) {
    let a = seed >>> 0
    return () => {
        a |= 0
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

// Luxury ArchViz Obsidian-Titanium & Champagne-Gold Material Palette (v6)
const COL = {
    pearlHull: '#495568',   // Deep obsidian titanium-gray bulkhead armor cladding
    satinTi: '#364254',     // Dark satin brushed titanium-steel ribs & pilasters
    gunmetal: '#242d3b',    // Anodized obsidian gunmetal structural frames & rebates
    deepRebate: '#181f2a',  // Recessed shadow-gap inner bevels & kickplate bases
    machinedAl: '#d2dce8',  // Precision mirror-brushed platinum aluminum 45° bevel edge trims
    aeroGold: '#f0cb8c',    // High-polish champagne titanium-gold luxury accents
    warmWhite: '#fff2dc',   // Clean recessed architectural warm light strips
    dockCyan: '#8cd8f6',    // Restrained orbital dock telemetry accent
    orbitalSilver: '#b8c6d8',
    orbitalFrame: '#6a7a90',
    orbitalWarm: '#faecc8'
} as const

export function buildEnvironment(ctx: EnvironmentContext): EnvironmentHandle {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const { T, scene, renderer } = ctx
    const ownsMaterials = !ctx.materials
    const matLib = ctx.materials ?? createArchitecturalMaterials(T, renderer)
    const M = matLib.materials

    const group = new T.Group()
    group.name = 'orbital-hall-environment'
    scene.add(group)

    type ZoneKey = 'central' | 'northSides' | 'southBays' | 'wingSE' | 'wingSW' | 'exterior' | 'anime12'
    const zoneGroups: Record<ZoneKey, any> = {
        central: new T.Group(),
        northSides: new T.Group(),
        southBays: new T.Group(),
        wingSE: new T.Group(),
        wingSW: new T.Group(),
        exterior: new T.Group(),
        anime12: new T.Group()
    }
    for (const [k, g] of Object.entries(zoneGroups)) {
        g.name = 'env-' + k
        group.add(g)
    }

    function classifyZone(x: number, z: number, mat?: any): ZoneKey {
        if (
            mat === M.orbitalMetalInstanced ||
            mat === M.orbitalEmissiveInstanced ||
            mat === M.orbitalSolarInstanced ||
            z < -24.5 || x < -42.5 || x > 38.5 || z > 32.5
        ) {
            return 'exterior'
        }
        if (x < -29.05 && x > -41.9 && z > 2.05 && z < 16.95) return 'anime12'
        if (x > 16.1 && z > 1.8) return 'wingSE'
        if (x < -16.1 && z > 1.8) return 'wingSW'
        if (x >= -16.1 && x <= 16.1 && z > 14.2) return 'southBays'
        if ((x < -16.1 || x > 16.1) && z <= 1.8) return 'northSides'
        return 'central'
    }

    const colliders: Box2Tuple[] = []
    const ownedGeometries: any[] = []
    const bespokeMeshes: any[] = []

    const trackGeo = <G>(g: G): G => {
        ownedGeometries.push(g)
        return g
    }

    const geoms: Record<GeomKey, any> = {
        bevel: trackGeo(createBeveledPrismGeometry(T)),
        gusset: trackGeo(createBeveledGussetGeometry(T)),
        cyl: trackGeo(new T.CylinderGeometry(0.5, 0.5, 1, 14)),
        plane: trackGeo(new T.PlaneGeometry(1, 1)),
        shaft: trackGeo(new T.CylinderGeometry(0.42, 1.0, 1, 20, 1, true))
    }

    type Bucket = {
        zone: ZoneKey
        geom: any
        mat: any
        layer: number
        renderOrder: number
        noRaycast: boolean
        castShadow: boolean
        matrices: any[]
        colors: any[] | null
    }
    const buckets = new Map<string, Bucket>()
    const matIds = new Map<any, number>()
    let nextMatId = 1
    const dummy = new T.Object3D()
    const tmpDir = new T.Vector3()
    const tmpUp = new T.Vector3(0, 1, 0)
    const tmpQuat = new T.Quaternion()
    const colorCache = new Map<string, any>()

    const getColor = (hex: string) => {
        let c = colorCache.get(hex)
        if (!c) {
            c = new T.Color(hex)
            colorCache.set(hex, c)
        }
        return c
    }

    function pushMatrix(
        geomKey: GeomKey,
        mat: any,
        matrix: any,
        opts: { color?: string; layer?: number; renderOrder?: number; noRaycast?: boolean; castShadow?: boolean; zone?: ZoneKey } = {}
    ) {
        let mid = matIds.get(mat)
        if (!mid) {
            mid = nextMatId++
            matIds.set(mat, mid)
        }
        const zone = opts.zone ?? classifyZone(matrix.elements[12], matrix.elements[14], mat)
        const layer = opts.layer ?? 0
        const renderOrder = opts.renderOrder ?? 0
        const castShadow = !!opts.castShadow && layer === 0
        const key = `${zone}:${geomKey}:${mid}:${layer}:${renderOrder}:${castShadow ? 1 : 0}`
        let bucket = buckets.get(key)
        if (!bucket) {
            bucket = {
                zone,
                geom: geoms[geomKey],
                mat,
                layer,
                renderOrder,
                noRaycast: !!opts.noRaycast,
                castShadow,
                matrices: [],
                colors: opts.color ? [] : null
            }
            buckets.set(key, bucket)
        }
        bucket.matrices.push(matrix)
        if (opts.color) {
            if (!bucket.colors) {
                bucket.colors = new Array(bucket.matrices.length - 1).fill(getColor('#ffffff'))
            }
            bucket.colors.push(getColor(opts.color))
        } else if (bucket.colors) {
            bucket.colors.push(getColor('#ffffff'))
        }
    }

    function addInst(
        geomKey: GeomKey,
        mat: any,
        x: number, y: number, z: number,
        sx: number, sy: number, sz: number,
        yaw = 0, pitch = 0, roll = 0,
        color?: string,
        layer = 0,
        renderOrder = 0,
        noRaycast = false,
        castShadow = false
    ) {
        dummy.position.set(x, y, z)
        dummy.scale.set(sx, sy, sz)
        dummy.rotation.set(pitch, yaw, roll, 'YXZ')
        dummy.updateMatrix()
        pushMatrix(geomKey, mat, dummy.matrix.clone(), { color, layer, renderOrder, noRaycast, castShadow })
    }

    function addBarBetween(
        geomKey: GeomKey,
        mat: any,
        ax: number, ay: number, az: number,
        bx: number, by: number, bz: number,
        radiusX: number,
        radiusZ = radiusX,
        color?: string,
        layer = 0,
        castShadow = false
    ) {
        tmpDir.set(bx - ax, by - ay, bz - az)
        const len = tmpDir.length()
        if (len < 1e-4) return
        tmpDir.multiplyScalar(1 / len)
        tmpQuat.setFromUnitVectors(tmpUp, tmpDir)
        dummy.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5)
        dummy.quaternion.copy(tmpQuat)
        dummy.scale.set(radiusX, len, radiusZ)
        dummy.updateMatrix()
        pushMatrix(geomKey, mat, dummy.matrix.clone(), { color, layer, noRaycast: layer !== 0, castShadow })
    }

    // Coplanar floor AO decals live on Layer 1 (excluded from mirror pass)
    function addFloorAO(x: number, z: number, w: number, d: number, yaw = 0, y = 0.008) {
        dummy.position.set(x, y, z)
        dummy.scale.set(w, d, 1)
        dummy.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ')
        dummy.updateMatrix()
        pushMatrix('plane', M.contactShadowRect, dummy.matrix.clone(), { layer: 1, noRaycast: true })
    }

    function addBespoke(mesh: any, parent: any = group, layer = 0, noRaycast = false) {
        if (layer !== 0) mesh.layers.set(layer)
        if (noRaycast) mesh.raycast = noopRaycast
        parent.add(mesh)
        bespokeMeshes.push(mesh)
        return mesh
    }

    const floorGoldByZone = new Map<ZoneKey, any[]>()
    const haloMetalByZone = new Map<ZoneKey, any[]>()

    function pushFloorRing(x: number, z: number, innerR: number, outerR: number, y = 0.014, segs = 72) {
        const g = new T.RingGeometry(innerR, outerR, segs)
        g.rotateX(-Math.PI / 2)
        g.translate(x, y, z)
        const zKey = classifyZone(x, z)
        let list = floorGoldByZone.get(zKey)
        if (!list) { list = []; floorGoldByZone.set(zKey, list) }
        list.push(g)
    }

    function pushHaloGeo(x: number, z: number, g: any) {
        const zKey = classifyZone(x, z)
        let list = haloMetalByZone.get(zKey)
        if (!list) { list = []; haloMetalByZone.set(zKey, list) }
        list.push(g)
    }

    // =========================================================================
    // REUSABLE AEROSPACE ARCHITECTURAL ASSEMBLIES (ALL 45° BEVELED GEOMETRY!)
    // =========================================================================

    // 1. Sculpted Aerospace Structural Hull Rib / Pilaster:
    //    Wide beveled base shoe -> recessed gunmetal channel -> satin titanium shaft
    //    -> machined aluminum center spine -> 45° upper corbel gusset + grounded floor AO!
    function addHullRib(x: number, z: number, yaw: number, height: number, withCorbel = true) {
        const s = Math.sin(yaw)
        const c = Math.cos(yaw)
        const put = (b: number, y: number, w: number, h: number, d: number, mat: any, col: string, cast = false) => {
            addInst('bevel', mat, x + s * b, y, z + c * b, w, h, d, yaw, 0, 0, col, 0, 0, false, cast)
        }
        // Wide beveled gunmetal mounting shoe & stepped collar
        put(0.06, 0.28, 0.72, 0.56, 0.42, M.darkMetalInstanced, COL.gunmetal, true)
        put(0.09, 0.62, 0.58, 0.14, 0.34, M.brightMetalInstanced, COL.machinedAl)
        // Sculpted satin titanium-silver main column shaft
        put(0.02, height * 0.5, 0.50, height - 0.6, 0.28, M.hullMetalInstanced, COL.satinTi, true)
        // Recessed precision vertical machined-aluminum & aerospace-gold center fin
        put(0.15, height * 0.5, 0.08, height - 1.2, 0.07, M.brightMetalInstanced, COL.machinedAl)
        put(0.18, height * 0.5, 0.028, height - 1.5, 0.03, M.brightMetalInstanced, COL.aeroGold)
        // Upper crown header collar
        put(0.06, height - 0.32, 0.68, 0.56, 0.38, M.darkMetalInstanced, COL.gunmetal)
        // 45° upper structural corbel bracket bracing into the ceiling deck
        if (withCorbel && height >= 8.0) {
            const corbelY = height - 1.25
            addInst('gusset', M.darkMetalInstanced, x + s * 0.52, corbelY, z + c * 0.52, 0.92, 0.92, 0.32, yaw - half, 0, 0, COL.gunmetal, 2, 0, true)
            addBarBetween(
                'bevel', M.brightMetalInstanced,
                x + s * 0.14, corbelY - 0.44, z + c * 0.14,
                x + s * 0.96, corbelY + 0.40, z + c * 0.96,
                0.08, 0.10, COL.machinedAl, 2
            )
        }
        // Grounded floor contact AO shadow pad under every column shoe (eliminates floating!)
        addFloorAO(x + s * 0.16, z + c * 0.16, 1.35, 1.15, yaw, 0.008)
    }

    // 2. Modular Projecting Beveled Aerospace Wall Armor Cladding Bay:
    //    Multi-tier 45° beveled pearl-silver titanium plates separated by dark gunmetal
    //    shadow-gap seams, sloped chamfered kickplate baseboard, and continuous wall-floor AO!
    function addWallArmorRun(
        ax: number, az: number,
        bx: number, bz: number,
        normalYaw: number,
        yBottom = 0.42,
        yTop = 2.55,
        panelWidth = 3.2
    ) {
        const len = Math.hypot(bx - ax, bz - az)
        const s = Math.sin(normalYaw)
        const c = Math.cos(normalYaw)
        const tx = Math.cos(normalYaw)
        const tz = -Math.sin(normalYaw)
        const count = Math.max(1, Math.round(len / panelWidth))
        const step = len / count
        const h = yTop - yBottom
        const cy = (yBottom + yTop) * 0.5

        for (let i = 0; i < count; i++) {
            const u = (i + 0.5) * step - len * 0.5
            const mx = (ax + bx) * 0.5 + tx * u
            const mz = (az + bz) * 0.5 + tz * u
            // Recessed dark gunmetal shadow-gap backplate
            addInst('bevel', M.darkMetalInstanced, mx - s * 0.01, cy, mz - c * 0.01, step - 0.06, h, 0.08, normalYaw, 0, 0, COL.deepRebate)
            // Projecting beveled pearl-silver aerospace armor cladding panel (catches sharp 45° rim light!)
            addInst('bevel', M.hullMetalInstanced, mx + s * 0.055, cy, mz + c * 0.055, step - 0.18, h - 0.14, 0.10, normalYaw, 0, 0, COL.pearlHull)
            // Precision machined-aluminum top horizontal reveal lip
            addInst('bevel', M.brightMetalInstanced, mx + s * 0.085, yTop - 0.05, mz + c * 0.085, step - 0.24, 0.045, 0.055, normalYaw, 0, 0, COL.machinedAl)
        }
    }

    // 3. Sloped Chamfered Aerospace Kickplate Baseboard + Continuous Wall-Floor Contact AO
    function addAerospaceBaseboard(ax: number, az: number, bx: number, bz: number, normalYaw: number) {
        const mx = (ax + bx) * 0.5
        const mz = (az + bz) * 0.5
        const len = Math.hypot(bx - ax, bz - az)
        const s = Math.sin(normalYaw)
        const c = Math.cos(normalYaw)
        // Stepped beveled gunmetal kickplate skirt
        addInst('bevel', M.darkMetalInstanced, mx + s * 0.04, 0.14, mz + c * 0.04, len, 0.28, 0.18, normalYaw, 0, 0, COL.gunmetal)
        // Machined satin aluminum upper chamfer edge trim
        addInst('bevel', M.brightMetalInstanced, mx + s * 0.11, 0.295, mz + c * 0.11, len, 0.036, 0.06, normalYaw, 0, 0, COL.machinedAl)
        // Subtle aerospace champagne-gold recessed datum line
        addInst('bevel', M.brightMetalInstanced, mx + s * 0.135, 0.14, mz + c * 0.135, len * 0.98, 0.022, 0.025, normalYaw, 0, 0, COL.aeroGold)
        // Continuous soft wall-to-floor contact AO shadow band (Layer 1)
        addFloorAO(mx + s * 0.34, mz + c * 0.34, len, 0.78, normalYaw, 0.007)
    }

    // 4. Heavy Stepped 45° Octagonal Beveled Aerospace Bulkhead Portal Archway:
    //    Outer beveled titanium frame + inner recessed gunmetal rebate + dual 45° top
    //    corner octagonal gussets + machined satin aluminum chamfered edge strips!
    function addOctagonalPortal(x: number, z: number, yaw: number, clearW: number, clearH: number, gussetSize = 1.25) {
        const c = Math.cos(yaw)
        const s = Math.sin(yaw)
        const put = (
            a: number, y: number, b: number,
            sx: number, sy: number, sz: number,
            mat: any, col: string,
            geom: GeomKey = 'bevel', roll = 0, cast = false
        ) => {
            addInst(geom, mat, x + c * a + s * b, y, z - s * a + c * b, sx, sy, sz, yaw, 0, roll, col, 0, 0, false, cast)
        }
        // Twin stepped heavy beveled bulkhead jamb piers + grounded AO shoes
        for (const side of [-1, 1]) {
            const ax = side * (clearW * 0.5 + 0.24)
            // Outer beveled titanium-silver jamb pier
            put(ax, clearH * 0.5, 0, 0.46, clearH + 0.1, 0.62, M.hullMetalInstanced, COL.satinTi, 'bevel', 0, true)
            // Recessed inner anodized gunmetal door-rebate frame
            put(ax - side * 0.22, clearH * 0.5, 0, 0.16, clearH, 0.44, M.darkMetalInstanced, COL.gunmetal)
            // Precision machined aluminum inner bevel highlight strip
            put(ax - side * 0.29, clearH * 0.5, 0.18, 0.04, clearH - gussetSize * 0.7, 0.06, M.brightMetalInstanced, COL.machinedAl)
            put(ax - side * 0.29, clearH * 0.5, -0.18, 0.04, clearH - gussetSize * 0.7, 0.06, M.brightMetalInstanced, COL.machinedAl)
            // Wide beveled gunmetal base bumper shoe + grounded AO shadow
            put(ax, 0.32, 0, 0.60, 0.64, 0.76, M.darkMetalInstanced, COL.gunmetal)
            put(ax - side * 0.25, 0.66, 0, 0.14, 0.06, 0.72, M.brightMetalInstanced, COL.aeroGold)
            addFloorAO(x + c * ax, z - s * ax, 1.35, 1.45, yaw, 0.008)

            // 45° Octagonal Top Corner Beveled Gusset Plate (eliminates 90° rectangular doorway!)
            const gx = side * (clearW * 0.5 - gussetSize * 0.42)
            const gy = clearH - gussetSize * 0.42
            // Gusset local right-angle is at (-0.5, +0.5); for right side (+1), rotate roll = -PI/2 puts right angle at (+0.5, +0.5)!
            const gRoll = side < 0 ? 0 : -Math.PI * 0.5
            put(gx, gy, 0, gussetSize, gussetSize, 0.50, M.darkMetalInstanced, COL.gunmetal, 'gusset', gRoll, true)
            // Machined satin aluminum 45° chamfer highlight bar along the diagonal hypotenuse edge
            const diagLen = gussetSize * 1.32
            put(
                side * (clearW * 0.5 - gussetSize * 0.46),
                clearH - gussetSize * 0.46,
                0.24,
                diagLen, 0.065, 0.08,
                M.brightMetalInstanced, COL.machinedAl,
                'bevel', side * Math.PI * 0.25
            )
            put(
                side * (clearW * 0.5 - gussetSize * 0.46),
                clearH - gussetSize * 0.46,
                -0.24,
                diagLen, 0.065, 0.08,
                M.brightMetalInstanced, COL.machinedAl,
                'bevel', side * Math.PI * 0.25
            )
        }
        // Heavy stepped beveled bulkhead lintel beam + champagne-gold & aluminum edge reveals
        put(0, clearH + 0.24, 0, clearW + 0.96, 0.48, 0.68, M.hullMetalInstanced, COL.satinTi, 'bevel', 0, true)
        put(0, clearH - 0.02, 0, clearW + 0.12, 0.14, 0.48, M.darkMetalInstanced, COL.gunmetal)
        put(0, clearH - 0.06, 0.22, clearW - gussetSize * 1.4, 0.05, 0.06, M.brightMetalInstanced, COL.machinedAl)
        put(0, clearH - 0.06, -0.22, clearW - gussetSize * 1.4, 0.05, 0.06, M.brightMetalInstanced, COL.machinedAl)
        put(0, clearH + 0.48, 0.30, clearW + 0.6, 0.05, 0.06, M.brightMetalInstanced, COL.aeroGold)
    }

    // 5. 45° Chamfered Aerospace Panoramic Viewport Framing (Bay Corners + Sloped Sill)
    //    Adds iconic spacecraft 45° octagonal window corner gussets & dual-beveled window sill!
    function addViewportChamferFrame(
        x: number, z: number,
        yaw: number,
        bayWidth: number,
        ySill: number,
        yTop: number,
        gusset = 0.85
    ) {
        const c = Math.cos(yaw)
        const s = Math.sin(yaw)
        const put = (a: number, y: number, b: number, sx: number, sy: number, sz: number, mat: any, col: string, geom: GeomKey = 'bevel', roll = 0) => {
            addInst(geom, mat, x + c * a + s * b, y, z - s * a + c * b, sx, sy, sz, yaw, 0, roll, col, 2, 0, true)
        }
        // Dual-layer beveled sloped aerospace viewport sill ledge
        put(0, ySill + 0.08, 0.14, bayWidth - 0.2, 0.16, 0.46, M.hullMetalInstanced, COL.satinTi)
        put(0, ySill + 0.17, 0.30, bayWidth - 0.3, 0.045, 0.10, M.brightMetalInstanced, COL.machinedAl)
        // Upper 45° octagonal corner gussets framing each panoramic viewport bay
        for (const side of [-1, 1]) {
            const gx = side * (bayWidth * 0.5 - gusset * 0.45)
            const gTopY = yTop - gusset * 0.45
            const gBotY = ySill + 0.16 + gusset * 0.42
            put(gx, gTopY, 0.06, gusset, gusset, 0.34, M.darkMetalInstanced, COL.gunmetal, 'gusset', side < 0 ? 0 : -Math.PI * 0.5)
            put(gx, gBotY, 0.06, gusset * 0.72, gusset * 0.72, 0.32, M.darkMetalInstanced, COL.gunmetal, 'gusset', side < 0 ? Math.PI * 0.5 : Math.PI)
        }
    }

    // 6. Sculpted Aerospace Museum Viewing Bench (beveled titanium plinths + oiled walnut seat + gold caps)
    function addBench(x: number, z: number, yaw: number, length = 2.45, depth = 0.62) {
        const c = Math.cos(yaw)
        const s = Math.sin(yaw)
        const put = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, mat: any, col?: string, cast = false) => {
            addInst('bevel', mat, x + c * lx + s * lz, ly, z - s * lx + c * lz, sx, sy, sz, yaw, 0, 0, col, 0, 0, false, cast)
        }
        const legX = length * 0.34
        put(-legX, 0.19, 0, 0.30, 0.38, depth * 0.84, M.hullMetalInstanced, COL.satinTi, false)
        put(legX, 0.19, 0, 0.30, 0.38, depth * 0.84, M.hullMetalInstanced, COL.satinTi, false)
        put(-legX, 0.04, 0, 0.36, 0.08, depth * 0.92, M.darkMetalInstanced, COL.gunmetal)
        put(legX, 0.04, 0, 0.36, 0.08, depth * 0.92, M.darkMetalInstanced, COL.gunmetal)
        put(0, 0.28, 0, length * 0.64, 0.06, depth * 0.36, M.darkMetalInstanced, COL.gunmetal)
        put(0, 0.42, 0, length, 0.095, depth, M.flutedWood, undefined, false)
        put(-length * 0.5 - 0.02, 0.42, 0, 0.04, 0.088, depth * 0.96, M.brightMetalInstanced, COL.aeroGold)
        put(length * 0.5 + 0.02, 0.42, 0, 0.04, 0.088, depth * 0.96, M.brightMetalInstanced, COL.aeroGold)
        addFloorAO(x, z, length + 0.72, depth + 0.64, yaw)
        const absC = Math.abs(c)
        const absS = Math.abs(s)
        colliders.push([x, z, +(length * absC + depth * absS).toFixed(2), +(length * absS + depth * absC).toFixed(2)])
    }

    const half = Math.PI * 0.5

    // =========================================================================
    // 1. BAY 01 — CENTRAL ORBITAL ATRIUM & FREEDOM GUNDAM HANGAR
    // Strict clearance: 12.8m west balcony occupies X ∈ [-15.8, -6.5], Z ∈ [-17.0, 0.0],
    // Y ∈ [10.0, 19.5]. All vaulted ribs sit strictly Y >= 19.8m (Layer 2).
    // =========================================================================

    // 1A. Vaulted beveled aerospace ceiling ribs & chamfered skylight gussets (Layer 2)
    for (const z of [-21.8, -16.6, -11.4, -6.2, -1.0]) {
        addInst('bevel', M.darkMetalInstanced, 0, 21.85, z, 31.2, 0.58, 0.50, 0, 0, 0, COL.gunmetal, 2, 0, true)
        addInst('bevel', M.brightMetalInstanced, 0, 21.50, z, 30.2, 0.075, 0.26, 0, 0, 0, COL.machinedAl, 2, 0, true)
        addInst('bevel', M.trimInstanced, 0, 21.44, z, 21.6, 0.035, 0.07, 0, 0, 0, COL.warmWhite, 2, 0, true)
        for (const side of [-1, 1]) {
            addBarBetween(
                'bevel', M.darkMetalInstanced,
                side * 15.45, 19.8, z,
                side * 13.15, 21.75, z,
                0.34, 0.38, COL.gunmetal, 2
            )
            addInst('bevel', M.brightMetalInstanced, side * 15.32, 20.1, z, 0.14, 0.58, 0.44, 0, 0, 0, COL.aeroGold, 2, 0, true)
        }
    }
    // Clerestory transition beveled aerospace fascia at Z = +1 (dark brushed gunmetal so 12.8m balcony view has zero pale beam)
    addInst('bevel', M.darkMetalInstanced, 0, 13.05, 1.0, 31.6, 0.64, 0.88, 0, 0, 0, COL.gunmetal, 2, 0, true)
    addInst('bevel', M.brightMetalInstanced, 0, 12.69, 1.42, 31.2, 0.065, 0.06, 0, 0, 0, COL.machinedAl, 2, 0, true)

    // 1B. North Panoramic Space-Station Viewport Wall:
    //     Beveled titanium mullion ribs + 45° octagonal window bay corner gussets +
    //     modular beveled lower armor cladding panels + sloped kickplate + floor AO!
    for (const x of [-11.85, -7.85, -3.85, 0.15, 4.15, 8.15, 12.15]) {
        addInst('bevel', M.hullMetalInstanced, x, 11.4, -23.48, 0.42, 21.2, 0.26, 0, 0, 0, COL.satinTi, 0, 0, false, true)
        addInst('bevel', M.brightMetalInstanced, x, 11.4, -23.33, 0.06, 20.6, 0.04, 0, 0, 0, COL.machinedAl)
        addInst('bevel', M.darkMetalInstanced, x, 0.32, -23.40, 0.62, 0.64, 0.42, 0, 0, 0, COL.gunmetal)
        addFloorAO(x, -23.22, 1.2, 1.0, 0, 0.008)
    }
    // 45° Chamfered Octagonal Viewport Bays across North panoramic glass (y = 2.82..20.9)
    for (const bx of [-13.85, -9.85, -5.85, -1.85, 2.15, 6.15, 10.15, 14.15]) {
        addViewportChamferFrame(bx, -23.52, 0, 3.85, 2.74, 21.0, 0.78)
    }
    addWallArmorRun(-15.2, -23.54, 15.2, -23.54, 0, 0.42, 2.66, 3.8)
    addAerospaceBaseboard(-15.4, -23.56, 15.4, -23.56, 0)

    // Atrium solid corner aerospace hull ribs & armor cladding (framing side posters cleanly)
    addHullRib(-15.48, -23.35, half, 21.2, false)
    addHullRib(-15.48, -17.45, half, 21.2, false)
    addHullRib(15.48, -23.35, -half, 21.2, false)
    addHullRib(15.48, -17.45, -half, 21.2, false)
    addAerospaceBaseboard(-15.52, -23.4, -15.52, -17.3, half)
    addAerospaceBaseboard(15.52, -23.4, 15.52, -17.3, -half)

    // 1C. Octagonal 45° Beveled Aerospace Bulkhead Portals on ALL Major Cross-Zone Doorways!
    // Nestled cleanly flush with existing gate jambs so beveled piers & 45° gussets read from both sides.
    addOctagonalPortal(-16.0, -10.0, half, 12.2, 7.05, 1.50)
    addOctagonalPortal(16.0, -10.0, -half, 12.2, 7.05, 1.50)
    addOctagonalPortal(-8.25, 14.0, Math.PI, 8.0, 7.0, 1.30)
    addOctagonalPortal(8.25, 14.0, Math.PI, 8.0, 7.0, 1.30)

    // 1D. Ultra-restrained etched concentric floor markings + flush architectural bronze ring (Layer 1)
    // Replaces earlier scattered dark floor blocks (v5-01 polish) with a clean flush architectural inlay.
    const padDecal = new T.Mesh(trackGeo(new T.PlaneGeometry(18.6, 18.6)), M.hangarDeckDecal)
    padDecal.rotation.x = -Math.PI / 2
    padDecal.position.set(stations.freedom.x, 0.014, stations.freedom.z)
    padDecal.renderOrder = 1
    addBespoke(padDecal, zoneGroups.central, 1, true)

    pushFloorRing(stations.freedom.x, stations.freedom.z, 8.08, 8.18, 0.014, 96)
    for (let q = 0; q < 4; q++) {
        const a = q * half + Math.PI * 0.25
        const r = 8.13
        const cx = stations.freedom.x + Math.sin(a) * r
        const cz = stations.freedom.z + Math.cos(a) * r
        addInst('bevel', M.trimInstanced, cx, 0.017, cz, 0.48, 0.008, 0.04, a, 0, 0, COL.warmWhite, 1, 0, true)
    }

    // 1E. Grounded AO Contact Shadows under permanent fixtures (NO ghost cargo/server stains!)
    addFloorAO(-9.9, -17.0, 4.2, 5.0)
    addFloorAO(9.9, -17.0, 4.2, 5.0)
    addFloorAO(library.x, library.z, 7.6, 2.8)
    addFloorAO(-8.0, 30.93, 14.0, 2.7)

    // 1F. South "Orbital Library" Archive Forecourt (strictly clear of render-hero's desk x∈[-4.4,4.4], z∈[12.3,14.2])
    // Refined matte woven slate-stone welcome carpet (x∈[-4.55, 4.55], z∈[9.25, 12.10], Layer 1)
    const rugX = 0
    const rugZ = 10.68
    const rugW = 9.0
    const rugD = 2.84
    const rugMesh = new T.Mesh(trackGeo(new T.PlaneGeometry(rugW, rugD)), M.archiveCarpet)
    rugMesh.rotation.x = -Math.PI / 2
    rugMesh.position.set(rugX, 0.012, rugZ)
    rugMesh.receiveShadow = true
    addBespoke(rugMesh, zoneGroups.central, 1, true)
    // Recessed champagne-bronze perimeter border & corner miter brackets around welcome carpet (Layer 1)
    for (const side of [-1, 1]) {
        addInst('bevel', M.brightMetalInstanced, rugX, 0.015, rugZ + side * (rugD * 0.5 + 0.03), rugW + 0.14, 0.012, 0.06, 0, 0, 0, COL.aeroGold, 1, 0, true)
        addInst('bevel', M.brightMetalInstanced, rugX + side * (rugW * 0.5 + 0.03), 0.015, rugZ, 0.06, 0.012, rugD + 0.14, 0, 0, 0, COL.aeroGold, 1, 0, true)
        for (const sz of [-1, 1]) {
            addInst('bevel', M.brightMetalInstanced, rugX + side * (rugW * 0.5 - 0.06), 0.017, rugZ + sz * (rugD * 0.5 - 0.06), 0.24, 0.014, 0.24, 0, 0, 0, COL.aeroGold, 1, 0, true)
        }
    }
    // 45° beveled titanium-silver pier cladding + subtle vertical warm architectural light slot
    // on the front north face of the two existing archive-flanking piers (x = ±3.88, z = 13.16)
    for (const side of [-1, 1]) {
        const px = side * 3.88
        const pz = 13.16
        addInst('bevel', M.hullMetalInstanced, px, 3.6, pz, 0.64, 6.9, 0.16, Math.PI, 0, 0, COL.satinTi, 0, 0, false, true)
        addInst('bevel', M.darkMetalInstanced, px, 0.28, pz - 0.04, 0.72, 0.56, 0.24, Math.PI, 0, 0, COL.gunmetal)
        addInst('bevel', M.brightMetalInstanced, px - side * 0.28, 3.6, pz - 0.07, 0.045, 6.4, 0.05, Math.PI, 0, 0, COL.aeroGold)
        // Subtle vertical warm-ivory architectural light slot framing the library sanctuary
        addInst('bevel', M.trimInstanced, px - side * 0.18, 3.5, pz - 0.085, 0.035, 5.2, 0.025, Math.PI, 0, 0, COL.warmWhite)
    }
    // 2 compact symmetrical beveled titanium + warm walnut reading stools flanking the library rug
    // (clear of library.arrival [0, 8.05]/[0, 9.38], models.arrival [5.15, 10.2], and archive desk z >= 12.3)
    addBench(-3.82, 11.45, half, 1.12, 0.46)
    addBench(3.82, 11.45, -half, 1.12, 0.46)

    // Curated Museum Benches #1 & #2: North Atrium Window Overlook
    addBench(-5.6, -23.02, 0, 2.4, 0.62)
    addBench(5.6, -23.02, 0, 2.4, 0.62)

    // Subtle architectural promenade wayfinding inlays guiding sightlines through central lobby & portals (Layer 1)
    for (let z = 1.2; z <= 11.4; z += 1.7) {
        for (const side of [-1, 1]) {
            addInst('bevel', M.trimInstanced, side * 2.52, 0.014, z, 0.032, 0.008, 0.68, 0, 0, 0, COL.aeroGold, 1, 0, true)
        }
    }
    for (const [px, pz, yaw, col] of [
        [-16.0, -10.0, half, COL.dockCyan],
        [16.0, -10.0, -half, COL.aeroGold],
        [-8.25, 14.0, Math.PI, '#cfb6ff'],
        [8.25, 14.0, Math.PI, '#6ad2ff']
    ] as const) {
        const s = Math.sin(yaw), c = Math.cos(yaw)
        addInst('bevel', M.trimInstanced, px + s * 0.92, 0.015, pz + c * 0.92, 4.4, 0.008, 0.042, yaw, 0, 0, col, 1, 0, true)
        addInst('bevel', M.trimInstanced, px - s * 0.92, 0.015, pz - c * 0.92, 4.4, 0.008, 0.042, yaw, 0, 0, col, 1, 0, true)
    }

    // =========================================================================
    // 2. VOLUMETRIC SKYLIGHT / PELAGIC SHAFTS + SUSPENDED ORBITAL DUST MOTES (Layer 2)
    // =========================================================================
    function addLightShaft(
        topX: number, topY: number, topZ: number,
        botX: number, botY: number, botZ: number,
        radiusBottom: number,
        color = '#eef4ff'
    ) {
        tmpDir.set(topX - botX, topY - botY, topZ - botZ)
        const len = tmpDir.length()
        tmpDir.multiplyScalar(1 / len)
        tmpQuat.setFromUnitVectors(tmpUp, tmpDir)
        dummy.position.set((topX + botX) * 0.5, (topY + botY) * 0.5, (topZ + botZ) * 0.5)
        dummy.quaternion.copy(tmpQuat)
        dummy.scale.set(radiusBottom, len, radiusBottom)
        dummy.updateMatrix()
        pushMatrix('shaft', M.volumetricDaylight, dummy.matrix.clone(), {
            color,
            layer: 2,
            renderOrder: 6,
            noRaycast: true
        })
    }

    // Bay 01 Freedom Hangar: dual warm orbital skylight beams + soft north-Earth rim shaft behind wings
    addLightShaft(-6.4, 21.8, -17.6, -2.0, 2.4, -13.0, 3.6, '#fff0dc')
    addLightShaft(6.0, 21.8, -18.0, 9.8, 2.4, -12.4, 3.7, '#fff0dc')
    addLightShaft(0.0, 21.9, -20.8, 0.0, 2.0, -14.6, 4.5, '#cfe8ff')
    // Subtle overhead hangar spotlight pods mounted strictly above Y = 20.6m (clear of lift terrace)
    for (const sx of [-6.4, 6.0]) {
        addInst('bevel', M.darkMetalInstanced, sx, 21.35, -17.6, 1.35, 0.36, 0.92, 0, 0.28, 0, COL.gunmetal, 2, 0, true)
        addInst('bevel', M.trimInstanced, sx, 21.15, -17.52, 1.05, 0.06, 0.58, 0, 0.28, 0, COL.warmWhite, 2, 0, true)
    }

    const moteCount = 260
    const rng = mulberry32(909)
    const motePos = new Float32Array(moteCount * 3)
    for (let i = 0; i < 180; i++) {
        motePos[i * 3] = (rng() - 0.5) * 24
        motePos[i * 3 + 1] = 2.0 + rng() * 17.5
        motePos[i * 3 + 2] = -21.5 + rng() * 20.5
    }
    // Additional 80 gentle deep-sea bioluminescent light motes floating softly inside Bay 06 Blue Whale Sanctuary
    for (let i = 180; i < moteCount; i++) {
        motePos[i * 3] = 2.2 + rng() * 11.6
        motePos[i * 3 + 1] = 1.1 + rng() * 8.4
        motePos[i * 3 + 2] = 16.5 + rng() * 13.8
    }
    const moteGeom = trackGeo(new T.BufferGeometry())
    moteGeom.setAttribute('position', new T.BufferAttribute(motePos, 3))
    const motesMesh = new T.Points(moteGeom, M.orbitalMotes)
    motesMesh.renderOrder = 7
    addBespoke(motesMesh, group, 2, true)

    // =========================================================================
    // 3. SUNLIT EXTERIOR ORBITAL VISTA (Layer 2 + fog: false + sun bounce glow!)
    // =========================================================================
    const orbitalRingGroup = new T.Group()
    orbitalRingGroup.position.set(18, -16, -178)
    orbitalRingGroup.rotation.set(0.32, -0.16, -0.24)
    zoneGroups.exterior.add(orbitalRingGroup)

    const ringSpin = new T.Group()
    orbitalRingGroup.add(ringSpin)

    const segCount = 32
    const ringR = 98
    const ringHullInst = new T.InstancedMesh(geoms.bevel, M.orbitalMetalInstanced, segCount * 3)
    const ringGlowInst = new T.InstancedMesh(geoms.bevel, M.orbitalEmissiveInstanced, segCount)
    let hi = 0
    for (let i = 0; i < segCount; i++) {
        const a = (i / segCount) * Math.PI * 2
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        dummy.rotation.set(0, 0, a)

        dummy.position.set(ca * ringR, sa * ringR, 0)
        dummy.scale.set(4.6, 17.6, 5.2)
        dummy.updateMatrix()
        ringHullInst.setMatrixAt(hi, dummy.matrix)
        ringHullInst.setColorAt(hi++, getColor(COL.orbitalSilver))

        dummy.position.set(ca * (ringR - 8.4), sa * (ringR - 8.4), 0)
        dummy.scale.set(2.2, 16.0, 3.0)
        dummy.updateMatrix()
        ringHullInst.setMatrixAt(hi, dummy.matrix)
        ringHullInst.setColorAt(hi++, getColor(COL.orbitalFrame))

        dummy.position.set(ca * (ringR - 4.2), sa * (ringR - 4.2), 0)
        dummy.scale.set(6.4, i % 4 === 0 ? 2.8 : 1.0, 2.0)
        dummy.updateMatrix()
        ringHullInst.setMatrixAt(hi, dummy.matrix)
        ringHullInst.setColorAt(hi++, getColor(COL.orbitalFrame))

        dummy.position.set(ca * (ringR - 2.0), sa * (ringR - 2.0), 2.75)
        dummy.scale.set(0.30, 9.2, 0.24)
        dummy.updateMatrix()
        ringGlowInst.setMatrixAt(i, dummy.matrix)
        ringGlowInst.setColorAt(i, getColor(COL.orbitalWarm))
    }
    for (const im of [ringHullInst, ringGlowInst]) {
        im.instanceMatrix.needsUpdate = true
        if (im.instanceColor) im.instanceColor.needsUpdate = true
        im.frustumCulled = false
        addBespoke(im, ringSpin, 2, true)
    }

    const solarSpecs = [
        { x: -132, y: 26, z: -158, yaw: 0.44, pitch: -0.14, count: 6 },
        { x: 126, y: 24, z: -162, yaw: -0.46, pitch: -0.12, count: 6 }
    ]
    for (const spec of solarSpecs) {
        const len = spec.count * 15.0
        const cy = Math.cos(spec.yaw)
        const sy = Math.sin(spec.yaw)
        addInst('bevel', M.orbitalMetalInstanced, spec.x, spec.y, spec.z, len, 1.8, 1.8, spec.yaw, spec.pitch, 0, COL.orbitalSilver, 2, 0, true)
        addInst('bevel', M.orbitalMetalInstanced, spec.x, spec.y - 18, spec.z, 2.2, 36, 2.2, spec.yaw, 0, 0, COL.orbitalFrame, 2, 0, true)
        for (let i = 0; i < spec.count; i++) {
            const offset = (i - (spec.count - 1) * 0.5) * 14.4
            const bx = spec.x + cy * offset
            const bz = spec.z - sy * offset
            for (const side of [-1, 1]) {
                addInst('bevel', M.orbitalMetalInstanced, bx, spec.y + side * 14.2, bz, 10.2, 23.0, 0.28, spec.yaw, spec.pitch + 0.30, 0, '#2c68b8', 2, 0, true)
            }
        }
    }

    for (let x = -36; x <= 32; x += 10) {
        addInst('bevel', M.orbitalMetalInstanced, x, -0.25, -27.2, 0.9, 4.6, 4.8, 0, 0, 0, COL.orbitalFrame, 2, 0, true)
        addInst('bevel', M.orbitalMetalInstanced, x, 1.88, -26.8, 1.1, 0.38, 4.4, 0, 0, 0, COL.orbitalSilver, 2, 0, true)
    }
    addInst('bevel', M.orbitalMetalInstanced, -2, 1.5, -28.6, 80, 0.52, 0.85, 0, 0, 0, COL.orbitalSilver, 2, 0, true)
    addInst('bevel', M.orbitalMetalInstanced, -46.6, 1.6, -11, 0.82, 0.48, 26, 0, 0, 0, COL.orbitalSilver, 2, 0, true)

    // =========================================================================
    // 4. BAY 02 — NATURAL SELECTION STARSHIP ORBITAL DOCK
    // =========================================================================
    const bpX = -28.8
    const bpY = 4.6
    const bpZ = 1.44
    const bpW = 10.6
    const bpH = 4.6
    addInst('bevel', M.darkMetalInstanced, bpX, bpY, bpZ + 0.14, bpW + 0.92, bpH + 0.92, 0.28, 0, 0, 0, COL.gunmetal)
    addInst('bevel', M.brightMetalInstanced, bpX, bpY + bpH * 0.5 + 0.34, bpZ + 0.04, bpW + 0.68, 0.09, 0.18, 0, 0, 0, COL.machinedAl)
    addInst('bevel', M.brightMetalInstanced, bpX, bpY - bpH * 0.5 - 0.34, bpZ + 0.04, bpW + 0.68, 0.09, 0.18, 0, 0, 0, COL.aeroGold)

    const bpMesh = new T.Mesh(trackGeo(new T.PlaneGeometry(bpW, bpH)), M.starshipBlueprint)
    bpMesh.position.set(bpX, bpY, bpZ - 0.02)
    bpMesh.rotation.y = Math.PI
    addBespoke(bpMesh, zoneGroups.northSides, 0, true)

    for (const x of [-35.2, -22.4]) addHullRib(x, 1.5, Math.PI, 13.4, true)
    addWallArmorRun(-41.0, -23.54, -17.0, -23.54, 0, 0.42, 2.66, 4.0)
    addAerospaceBaseboard(-37.0, 1.56, -21.8, 1.56, Math.PI)
    addAerospaceBaseboard(-41.55, -23.56, -16.6, -23.56, 0)

    // 45° chamfered panoramic viewports along Bay 02 North & West space windows
    for (const bx of [-38.5, -33.5, -28.5, -23.5, -18.5]) {
        addViewportChamferFrame(bx, -23.52, 0, 4.6, 2.74, 12.1, 0.72)
    }
    for (const bz of [-20.5, -15.5, -10.5, -5.5, -0.5]) {
        addViewportChamferFrame(-41.52, bz, half, 4.6, 2.74, 12.1, 0.72)
    }

    for (const z of [-20.2, -15.6, -11.0, -6.4, -1.8]) {
        addInst('bevel', M.darkMetalInstanced, -29.0, 12.58, z, 25.2, 0.42, 0.40, 0, 0, 0, COL.gunmetal, 2, 0, true)
    }
    // Overhead tactical alignment laser emitter pods on drydock ceiling beams (Layer 2)
    for (const side of [-1, 1]) {
        for (const ez of [-15.6, -6.4]) {
            addInst('bevel', M.darkMetalInstanced, stations.starship.x + side * 4.9, 12.22, ez, 0.46, 0.32, 0.72, 0, 0, 0, COL.gunmetal, 2, 0, true)
            addInst('bevel', M.trimInstanced, stations.starship.x + side * 4.78, 12.06, ez, 0.14, 0.04, 0.48, 0, 0, 0, COL.dockCyan, 2, 0, true)
        }
    }
    for (const side of [-1, 1]) {
        const ux = stations.starship.x + side * 3.22
        addInst('bevel', M.darkMetalInstanced, ux, 0.035, stations.starship.z, 0.24, 0.07, 18.6, 0, 0, 0, COL.gunmetal)
        addInst('bevel', M.trimInstanced, ux, 0.076, stations.starship.z, 0.045, 0.016, 17.6, 0, 0, 0, COL.dockCyan)
        // Longitudinal tactical berth scale ticks flanking the slipway (Layer 1, flush with deck)
        for (let i = -4; i <= 4; i++) {
            const tz = stations.starship.z + i * 2.04
            const major = i % 2 === 0
            addInst('bevel', M.brightMetalInstanced, stations.starship.x + side * 3.72, 0.014, tz, major ? 0.56 : 0.30, 0.008, 0.045, 0, 0, 0, major ? COL.machinedAl : COL.satinTi, 1, 0, true)
            if (major) {
                addInst('bevel', M.trimInstanced, stations.starship.x + side * 4.12, 0.015, tz, 0.14, 0.008, 0.055, 0, 0, 0, COL.dockCyan, 1, 0, true)
            }
        }
    }
    // Aft propulsion blast-zone tactical warning chevrons behind Natural Selection's stern (Layer 1, flush)
    for (let row = 0; row < 3; row++) {
        const cz = -1.05 + row * 0.54
        const col = row === 0 ? COL.dockCyan : '#e8b972'
        for (const side of [-1, 1]) {
            addInst('bevel', M.trimInstanced, stations.starship.x + side * 1.38, 0.015, cz, 2.35, 0.008, 0.065, side * 0.16, 0, 0, col, 1, 0, true)
        }
    }
    // Vertical tactical elevation scale flanking the south starship blueprint display
    for (const side of [-1, 1]) {
        const sx = bpX + side * (bpW * 0.5 + 0.68)
        addInst('bevel', M.trimInstanced, sx, bpY, bpZ + 0.02, 0.032, bpH + 0.36, 0.028, 0, 0, 0, COL.dockCyan)
    }

    // Curated Museum Bench #3: Bay 02 Starship South Viewing Wall
    addBench(-28.8, 1.12, Math.PI, 2.5, 0.62)

    // =========================================================================
    // 5. BAY 03 — ARMS ROBOTICS RESEARCH WING
    // =========================================================================
    const armX = stations.arms.x
    const armZ = stations.arms.z
    for (const side of [-1, 1]) {
        addInst('bevel', M.darkMetalInstanced, armX + side * 5.2, 9.08, armZ, 0.26, 0.34, 12.4, 0, 0, 0, COL.gunmetal, 2, 0, true)
        addInst('bevel', M.darkMetalInstanced, armX, 9.08, armZ + side * 6.2, 10.6, 0.34, 0.26, 0, 0, 0, COL.gunmetal, 2, 0, true)
        addInst('bevel', M.trimInstanced, armX + side * 2.5, 8.95, armZ, 0.22, 0.04, 11.2, 0, 0, 0, COL.warmWhite, 2, 0, true)
    }
    for (let i = 0; i < 10; i++) {
        const bz = armZ - 5.4 + i * (10.8 / 9)
        addInst('bevel', M.hullMetalInstanced, armX, 9.16, bz, 9.8, 0.24, 0.09, 0, 0, 0, COL.satinTi, 2, 0, true)
    }
    for (const z of [-22.6, -19.5, -13.0, -7.0, -0.8, 1.35]) addHullRib(37.52, z, -half, 10.4, true)
    addWallArmorRun(17.0, -23.54, 37.0, -23.54, 0, 0.42, 2.66, 4.0)
    for (const bx of [19.5, 24.5, 29.5, 34.5]) {
        addViewportChamferFrame(bx, -23.52, 0, 4.6, 2.74, 9.2, 0.65)
    }
    addAerospaceBaseboard(16.6, -23.56, 37.4, -23.56, 0)
    addAerospaceBaseboard(37.54, -23.4, 37.54, 1.4, -half)
    pushFloorRing(armX, armZ, 3.04, 3.11)

    // =========================================================================
    // 6. BAY 04 — MIMIR RESEARCH ARCHIVE WING
    // =========================================================================
    const mimX = stations.mimir.x
    const mimZ = stations.mimir.z
    for (let i = 0; i < 5; i++) {
        addHullRib(-0.42, 16.0 + i * 3.5, -half, 11.4, true)
    }
    // Modular beveled aerospace titanium armor plates along East dividing wall
    addWallArmorRun(-0.42, 15.6, -0.42, 30.8, -half, 0.42, 3.1, 3.5)
    addWallArmorRun(-0.42, 15.6, -0.42, 30.8, -half, 3.3, 6.2, 3.5)
    addWallArmorRun(-0.42, 15.6, -0.42, 30.8, -half, 6.4, 9.2, 3.5)
    addAerospaceBaseboard(-0.46, 14.8, -0.46, 31.2, -half)

    const mimRingBot = new T.RingGeometry(3.25, 4.45, 48)
    mimRingBot.rotateX(Math.PI / 2)
    mimRingBot.translate(mimX, 9.92, mimZ)
    pushHaloGeo(mimX, mimZ, mimRingBot)
    const mimRingCyl = new T.CylinderGeometry(4.46, 4.46, 0.32, 48, 1, true)
    mimRingCyl.translate(mimX, 10.08, mimZ)
    pushHaloGeo(mimX, mimZ, mimRingCyl)
    pushFloorRing(mimX, mimZ, 3.85, 3.91)

    // Curated Museum Bench #4: Bay 04 Mimir Reading Lounge
    addBench(-1.12, 22.8, -half, 2.4, 0.6)

    // =========================================================================
    // 7. BAY 05 — APOLLO IE SUPERCAR FLAGSHIP STUDIO
    // Hexagonal softbox canopy tightened to r = 2.85m & raised to Y = 9.45m so
    // ZERO edge peeks behind the 0/16 HUD button in Central Lobby (v4-01)!
    // East wall acoustic louvers upgraded to anodized gunmetal titanium +
    // champagne aerospace gold edge trim + inset warm walnut slats (#84).
    // =========================================================================
    const carX = stations.models.x
    const carZ = stations.models.z
    const carYaw = 0.41

    const hexY = 9.45
    for (let i = 0; i < 6; i++) {
        const a0 = (i * Math.PI) / 3 + Math.PI / 6 - carYaw
        const a1 = ((i + 1) * Math.PI) / 3 + Math.PI / 6 - carYaw
        const midA = (a0 + a1) * 0.5
        const edgeYaw = -midA
        const ca = Math.cos(midA)
        const sa = Math.sin(midA)
        addInst('bevel', M.darkMetalInstanced, carX + ca * 2.32, hexY, carZ + sa * 2.32, 0.42, 0.26, 2.92, edgeYaw, 0, 0, COL.gunmetal, 2, 0, true)
        addInst('bevel', M.brightMetalInstanced, carX + ca * 2.08, hexY - 0.10, carZ + sa * 2.08, 0.09, 0.09, 2.48, edgeYaw, 0, 0, COL.aeroGold, 2, 0, true)
        const rx = carX + Math.cos(a0) * 2.68
        const rz = carZ + Math.sin(a0) * 2.68
        addInst('cyl', M.brightMetalInstanced, rx, 11.2, rz, 0.025, 3.3, 0.025, 0, 0, 0, COL.machinedAl, 2, 0, true)
    }
    const hexDiffuser = new T.Mesh(trackGeo(createHexPlateGeometry(T, 2.36)), M.softboxDiffuser)
    hexDiffuser.position.set(carX, hexY - 0.06, carZ)
    hexDiffuser.rotation.y = carYaw
    addBespoke(hexDiffuser, zoneGroups.central, 2, true)

    // Aerospace Acoustic Louvers on East backdrop wall (satin titanium-silver + gold trim + inset walnut)
    // Brightened metal bevel edges so the Lava Red Apollo IE silhouette reads cleanly against a luminous studio wall.
    const louverCount = 20
    for (let i = 0; i < louverCount; i++) {
        const lz = -2.10 + (i / (louverCount - 1)) * 6.2
        const isWalnut = i % 4 === 1 || i % 4 === 2
        addInst(
            'bevel',
            isWalnut ? M.flutedWood : M.hullMetalInstanced,
            15.44, 2.62, lz,
            0.14, 4.22, 0.12,
            -0.28, 0, 0,
            isWalnut ? undefined : COL.satinTi,
            0, 0, false, false
        )
        if (!isWalnut) {
            addInst('bevel', M.brightMetalInstanced, 15.35, 2.62, lz, 0.025, 4.14, 0.03, -0.28, 0, 0, COL.machinedAl)
        }
    }
    addInst('bevel', M.hullMetalInstanced, 15.46, 4.80, 1.0, 0.28, 0.16, 6.62, 0, 0, 0, COL.satinTi)
    addInst('bevel', M.darkMetalInstanced, 15.46, 0.44, 1.0, 0.28, 0.16, 6.62, 0, 0, 0, COL.gunmetal)
    addInst('bevel', M.brightMetalInstanced, 15.30, 4.80, 1.0, 0.03, 0.04, 6.54, 0, 0, 0, COL.aeroGold)
    addInst('bevel', M.brightMetalInstanced, 15.30, 0.54, 1.0, 0.03, 0.035, 6.54, 0, 0, 0, COL.machinedAl)

    pushFloorRing(carX, carZ, 3.66, 3.72, 0.014, 84)
    addFloorAO(carX, carZ, 8.8, 8.8, 0, 0.009)

    // 5 low-glare brushed titanium & matte-cord museum stanchions along non-walkway rear-east arc
    // Uses matteCord (roughness 0.92, metalness 0.04) to eliminate the harsh white specular cord highlight in v5-03!
    const stanchionPts: Array<[number, number]> = []
    for (let i = 0; i < 5; i++) {
        const a = (-28 + i * 23) * (Math.PI / 180)
        const sx = carX + Math.cos(a) * 3.86
        const sz = carZ - Math.sin(a) * 3.86
        stanchionPts.push([sx, sz])
        addInst('cyl', M.darkMetalInstanced, sx, 0.025, sz, 0.26, 0.05, 0.26, 0, 0, 0, COL.gunmetal)
        addInst('cyl', M.hullMetalInstanced, sx, 0.40, sz, 0.042, 0.72, 0.042, 0, 0, 0, COL.satinTi, 0, 0, false, false)
        addInst('cyl', M.darkMetalInstanced, sx, 0.77, sz, 0.060, 0.036, 0.060, 0, 0, 0, COL.aeroGold)
        addFloorAO(sx, sz, 0.56, 0.56)
    }
    for (let i = 0; i < stanchionPts.length - 1; i++) {
        const [ax, az] = stanchionPts[i]
        const [bx, bz] = stanchionPts[i + 1]
        addBarBetween('cyl', M.matteCord, ax, 0.69, az, bx, 0.69, bz, 0.013, 0.013)
    }

    // =========================================================================
    // 8. BAY 06 — BLUE WHALE DEEP-SEA GALLERY
    // Respects West panels (x ∈ [0.38, 0.65], z ∈ [16.3, 30.7]) & South mural (z = 31.30).
    // =========================================================================
    const whX = stations.whale.x
    const whZ = stations.whale.z

    for (let i = 0; i < 10; i++) {
        const t = i / 9
        const fz = 15.8 + t * 14.4
        const ribY = 10.68 + Math.sin(t * Math.PI * 2) * 0.2
        addInst('bevel', M.darkMetalInstanced, 8.0, ribY, fz, 14.2, 0.24, 0.16, 0, 0, 0, COL.gunmetal, 2, 0, true)
    }
    addHullRib(0.48, 15.2, half, 11.4, true)
    addHullRib(15.52, 15.2, -half, 11.4, true)
    addAerospaceBaseboard(0.48, 14.8, 0.48, 31.1, half)
    // Modular lower armor cladding below East window sill (clear of East upper light ribs)
    addWallArmorRun(15.52, 15.6, 15.52, 30.8, -half, 0.42, 2.66, 3.8)
    addAerospaceBaseboard(15.54, 14.8, 15.54, 31.1, -half)

    const causticsFloorMesh = new T.Mesh(trackGeo(new T.PlaneGeometry(13.4, 14.4)), M.causticsFloor)
    causticsFloorMesh.rotation.x = -Math.PI / 2
    causticsFloorMesh.position.set(whX, 0.022, whZ)
    causticsFloorMesh.renderOrder = 2
    addBespoke(causticsFloorMesh, zoneGroups.southBays, 2, true)

    const whaleRing = new T.TorusGeometry(3.4, 0.1, 12, 64)
    whaleRing.rotateX(Math.PI / 2)
    whaleRing.translate(whX, 9.85, whZ)
    pushHaloGeo(whX, whZ, whaleRing)

    // Illuminated inner pelagic ocean-cyan museum luminaire ring & 4 machined-aluminum suspension rods (Layer 2)
    const whaleGlowRing = new T.Mesh(
        trackGeo(new T.TorusGeometry(3.16, 0.042, 10, 64)),
        M.trimCyan
    )
    whaleGlowRing.rotation.x = Math.PI / 2
    whaleGlowRing.position.set(whX, 9.76, whZ)
    addBespoke(whaleGlowRing, zoneGroups.southBays, 2, true)
    for (let i = 0; i < 4; i++) {
        const a = i * half + Math.PI * 0.25
        const rx = whX + Math.cos(a) * 3.38
        const rz = whZ + Math.sin(a) * 3.38
        addInst('cyl', M.brightMetalInstanced, rx, 10.32, rz, 0.028, 0.92, 0.028, 0, 0, 0, COL.machinedAl, 2, 0, true)
    }
    // Three descending pelagic underwater volumetric light curtains framing the Blue Whale sculpture (Layer 2)
    addLightShaft(whX - 1.6, 9.8, whZ - 0.6, whX - 0.4, 0.3, whZ + 0.4, 2.65, '#4fc8ff')
    addLightShaft(whX + 1.8, 9.8, whZ - 0.4, whX + 0.5, 0.3, whZ + 0.8, 2.55, '#45b8f5')
    addLightShaft(whX, 9.9, whZ + 2.4, whX, 0.4, whZ + 1.4, 3.1, '#70dcff')

    // Subtle concentric ocean-blue floor landmark ticks ringing the Blue Whale sanctuary turntable (Layer 1)
    for (let i = 0; i < 8; i++) {
        const a = i * (Math.PI / 4)
        const r = 3.55
        addInst('bevel', M.trimInstanced, whX + Math.sin(a) * r, 0.015, whZ + Math.cos(a) * r, 0.34, 0.008, 0.032, a, 0, 0, '#6ed8ff', 1, 0, true)
    }

    // Curated Museum Bench #5: Bay 06 Blue Whale Deep-Sea Gallery
    addBench(1.45, 24.0, half, 2.4, 0.6)

    // =========================================================================
    // 9. BAY 07 — MYTIME LAKESIDE OBSERVATORY ALCOVE
    // =========================================================================
    const mtX = stations.mytime.x
    const mtZ = stations.mytime.z
    const mtW = 6.4
    const mtD = 6.0

    for (const side of [-1, 1]) {
        addInst('bevel', M.darkMetalInstanced, mtX + side * (mtW * 0.5), 7.98, mtZ, 0.22, 0.28, mtD + 0.20, 0, 0, 0, COL.gunmetal, 2, 0, true)
        addInst('bevel', M.darkMetalInstanced, mtX, 7.98, mtZ + side * (mtD * 0.5), mtW + 0.20, 0.28, 0.22, 0, 0, 0, COL.gunmetal, 2, 0, true)
        addInst('bevel', M.brightMetalInstanced, mtX + side * (mtW * 0.5 - 0.11), 7.83, mtZ, 0.045, 0.045, mtD - 0.1, 0, 0, 0, COL.aeroGold, 2, 0, true)
        addInst('bevel', M.brightMetalInstanced, mtX, 7.83, mtZ + side * (mtD * 0.5 - 0.11), mtW - 0.1, 0.045, 0.045, 0, 0, 0, COL.aeroGold, 2, 0, true)
        for (const sz of [-1, 1]) {
            const cx = mtX + side * (mtW * 0.45)
            const cz = mtZ + sz * (mtD * 0.45)
            addInst('cyl', M.brightMetalInstanced, cx, 10.42, cz, 0.028, 4.72, 0.028, 0, 0, 0, COL.aeroGold, 2, 0, true)
        }
    }
    for (let i = 0; i < 10; i++) {
        const sx = mtX - mtW * 0.43 + i * ((mtW * 0.86) / 9)
        addInst('bevel', M.flutedWood, sx, 8.02, mtZ, 0.24, 0.20, mtD - 0.34, 0, 0, 0, undefined, 2, 0, true)
    }
    pushFloorRing(mtX, mtZ, 3.38, 3.45)

    // =========================================================================
    // 10. SE WING (08–11) & SW WING (12–14) — 7 INDEPENDENT GRAND EXHIBITION HALLS
    // Every project owns its own walled architectural gallery, ceiling luminaire halo,
    // focused museum spotlights, octagonal portals, and curated seating — while
    // Hall 12 (photo · 次元画廊) breaks out into a dreamy pastel ACG anime sanctuary!
    // =========================================================================
    function addHallSpotlights(cx: number, cz: number, offset = 2.45, y = 8.45) {
        const ring = new T.TorusGeometry(offset, 0.065, 10, 48)
        ring.rotateX(Math.PI / 2)
        ring.translate(cx, y + 0.14, cz)
        pushHaloGeo(cx, cz, ring)
        for (let i = 0; i < 4; i++) {
            const a = i * half + Math.PI * 0.25
            const lx = cx + Math.cos(a) * offset
            const lz = cz + Math.sin(a) * offset
            addInst('cyl', M.brightMetalInstanced, lx, y + 0.96, lz, 0.025, 1.48, 0.025, 0, 0, 0, COL.machinedAl, 2, 0, true)
            tmpDir.set(cx - lx, 1.6 - y, cz - lz).normalize()
            tmpQuat.setFromUnitVectors(tmpUp, tmpDir)
            dummy.position.set(lx, y, lz)
            dummy.quaternion.copy(tmpQuat)
            dummy.scale.set(0.15, 0.30, 0.15)
            dummy.updateMatrix()
            pushMatrix('cyl', M.brightMetalInstanced, dummy.matrix.clone(), { color: COL.machinedAl, layer: 2, noRaycast: true })
            dummy.position.set(lx - tmpDir.x * 0.13, y - tmpDir.y * 0.13, lz - tmpDir.z * 0.13)
            dummy.scale.set(0.165, 0.05, 0.165)
            dummy.updateMatrix()
            pushMatrix('cyl', M.brightMetalInstanced, dummy.matrix.clone(), { color: COL.aeroGold, layer: 2, noRaycast: true })
            dummy.position.set(lx + tmpDir.x * 0.155, y + tmpDir.y * 0.155, lz + tmpDir.z * 0.155)
            dummy.scale.set(0.105, 0.02, 0.105)
            dummy.updateMatrix()
            pushMatrix('bevel', M.trimInstanced, dummy.matrix.clone(), { color: COL.warmWhite, layer: 2, noRaycast: true })
        }
    }

    // 10A. SE Wing (08 news, 09 tracking, 10 paper, 11 ledger): Ceiling ribs, walnut baffles & hall halos
    for (let z = 3.2; z <= 30.8; z += 1.65) {
        if (Math.abs(z - 17.0) < 0.75) continue
        const idx = Math.round(z / 1.65)
        if (idx % 3 === 0) {
            addInst('bevel', M.hullMetalInstanced, 27.0, 9.86, z, 20.6, 0.32, 0.22, 0, 0, 0, COL.satinTi, 2, 0, true)
            addInst('bevel', M.brightMetalInstanced, 27.0, 9.68, z, 19.6, 0.04, 0.08, 0, 0, 0, COL.machinedAl, 2, 0, true)
        } else {
            addInst('bevel', M.flutedWood, 27.0, 10.02, z, 19.6, 0.20, 0.13, 0, 0, 0, undefined, 2, 0, true)
        }
    }
    for (const id of ['news', 'tracking', 'paper', 'ledger'] as const) {
        const st = stations[id]
        if (st) addHallSpotlights(st.x, st.z, 2.35, 8.45)
    }
    // Hall 08 (news): recessed brushed-brass compass ring around the global signal astrolabe
    pushFloorRing(stations.news.x, stations.news.z, 3.16, 3.23, 0.014, 84)
    // Hall 09 (tracking): suspended cinema studio softbox light frame above optical mocap stage (Layer 2)
    const trX = stations.tracking.x, trZ = stations.tracking.z
    for (const side of [-1, 1]) {
        addInst('bevel', M.darkMetalInstanced, trX + side * 1.92, 8.56, trZ, 0.22, 0.22, 3.96, 0, 0, 0, COL.gunmetal, 2, 0, true)
        addInst('bevel', M.darkMetalInstanced, trX, 8.56, trZ + side * 1.92, 3.96, 0.22, 0.22, 0, 0, 0, COL.gunmetal, 2, 0, true)
    }
    const trDiffuser = new T.Mesh(trackGeo(new T.PlaneGeometry(3.45, 3.45)), M.softboxDiffuser)
    trDiffuser.rotation.x = Math.PI / 2
    trDiffuser.position.set(trX, 8.46, trZ)
    addBespoke(trDiffuser, zoneGroups.wingSE, 2, true)

    // 10B. SW Wing Aerospace Halls (13 essay + 14 homepage — skipping Hall 12 photo twilight ceiling!)
    for (let z = 3.4; z <= 15.6; z += 1.75) {
        const idx = Math.round(z / 1.75)
        if (idx % 2 === 0) {
            addInst('bevel', M.hullMetalInstanced, -22.5, 9.86, z, 12.0, 0.30, 0.20, 0, 0, 0, COL.satinTi, 2, 0, true)
        } else {
            addInst('bevel', M.flutedWood, -22.5, 10.02, z, 11.4, 0.18, 0.12, 0, 0, 0, undefined, 2, 0, true)
        }
    }
    for (let z = 18.4; z <= 30.6; z += 1.75) {
        const idx = Math.round(z / 1.75)
        if (idx % 3 === 0) {
            addInst('bevel', M.hullMetalInstanced, -29.0, 9.86, z, 24.8, 0.34, 0.22, 0, 0, 0, COL.satinTi, 2, 0, true)
            addInst('bevel', M.brightMetalInstanced, -29.0, 9.67, z, 23.8, 0.04, 0.08, 0, 0, 0, COL.machinedAl, 2, 0, true)
        } else {
            addInst('bevel', M.flutedWood, -29.0, 10.02, z, 23.8, 0.20, 0.13, 0, 0, 0, undefined, 2, 0, true)
        }
    }
    addHallSpotlights(stations.essay.x, stations.essay.z, 2.35, 8.45)
    addHallSpotlights(stations.homepage.x, stations.homepage.z, 3.05, 8.65)
    // Hall 13 (essay · 水与陆地): expansive luminous animated floor water caustics + descending zen skylight veil (Layer 2)
    const essayCaustics = new T.Mesh(trackGeo(new T.PlaneGeometry(12.2, 14.2)), M.causticsFloor)
    essayCaustics.rotation.x = -Math.PI / 2
    essayCaustics.position.set(stations.essay.x, 0.020, stations.essay.z)
    essayCaustics.renderOrder = 2
    addBespoke(essayCaustics, zoneGroups.wingSW, 2, true)
    addLightShaft(stations.essay.x, 9.8, stations.essay.z, stations.essay.x, 0.4, stations.essay.z, 3.55, '#cfe4ff')

    // Hall 14 (homepage · 压轴大殿): monumental celestial champagne-gold halo + ceremonial promenade floor uplights
    pushFloorRing(stations.homepage.x, stations.homepage.z, 3.85, 3.93, 0.014, 96)
    const hpOuterRing = new T.Mesh(trackGeo(new T.TorusGeometry(4.45, 0.055, 10, 72)), M.trimAmber)
    hpOuterRing.rotation.x = Math.PI / 2
    hpOuterRing.position.set(stations.homepage.x, 8.78, stations.homepage.z)
    addBespoke(hpOuterRing, zoneGroups.wingSW, 2, true)
    for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
            addInst('bevel', M.trimInstanced, stations.homepage.x + side * (5.2 + i * 1.9), 0.015, stations.homepage.z + 1.85, 0.95, 0.008, 0.045, 0, 0, 0, COL.aeroGold, 1, 0, true)
            addInst('bevel', M.trimInstanced, stations.homepage.x + side * (5.2 + i * 1.9), 0.015, stations.homepage.z - 1.85, 0.95, 0.008, 0.045, 0, 0, 0, COL.aeroGold, 1, 0, true)
        }
    }

    // 10C. 45° Octagonal Beveled Aerospace Portal Archways across SE & SW Wings
    addOctagonalPortal(16.0, 9.0, half, 6.5, 6.95, 1.15)
    addOctagonalPortal(32.5, 2.0, 0, 4.6, 6.95, 0.95)
    addOctagonalPortal(27.0, 9.5, half, 4.2, 6.95, 0.85)
    addOctagonalPortal(21.5, 17.0, 0, 4.2, 6.95, 0.85)
    addOctagonalPortal(32.5, 17.0, 0, 4.2, 6.95, 0.85)
    addOctagonalPortal(27.0, 24.5, half, 4.2, 6.95, 0.85)
    addOctagonalPortal(-19.25, 2.0, 0, 3.8, 6.95, 0.82)
    addOctagonalPortal(-16.0, 19.8, half, 3.9, 6.95, 0.82)
    addOctagonalPortal(-22.5, 17.0, 0, 4.5, 6.95, 0.88)

    // 10D. SE Wing Perimeter Ribs, Modular Cladding & 45° Viewports
    for (const pz of [3.0, 11.88, 21.44, 30.8]) addHullRib(37.52, pz, -half, 10.4, true)
    addWallArmorRun(37.54, 3.4, 37.54, 30.4, -half, 0.42, 2.66, 4.5)
    addAerospaceBaseboard(37.56, 2.8, 37.56, 31.2, -half)
    for (const bz of [7.4, 16.66, 26.1]) {
        addViewportChamferFrame(37.52, bz, -half, 8.2, 2.74, 9.2, 0.72)
    }
    for (const pz of [13.8, 21.44, 30.8]) addHullRib(16.48, pz, half, 10.4, true)
    addWallArmorRun(16.46, 14.2, 16.46, 30.4, half, 0.42, 2.66, 4.0)
    addAerospaceBaseboard(16.46, 13.6, 16.46, 31.2, half)
    for (const px of [17.4, 23.65, 30.35, 36.6]) addHullRib(px, 31.52, Math.PI, 10.4, true)
    addWallArmorRun(17.8, 31.54, 36.2, 31.54, Math.PI, 0.42, 2.66, 4.6)
    addAerospaceBaseboard(16.8, 31.56, 37.2, 31.56, Math.PI)
    for (const bx of [20.5, 27.0, 33.5]) {
        addViewportChamferFrame(bx, 31.52, Math.PI, 5.8, 2.74, 9.2, 0.68)
    }

    // 10E. SW Wing Perimeter Ribs & Panoramic Space Viewports for 14 homepage (Hall 12 photo stays pure twilight ACG!)
    for (const pz of [18.0, 24.5, 31.0]) addHullRib(-41.52, pz, half, 10.4, true)
    addWallArmorRun(-41.54, 17.8, -41.54, 31.2, half, 0.42, 2.66, 4.4)
    addAerospaceBaseboard(-41.56, 17.4, -41.56, 31.4, half)
    for (const bz of [21.2, 27.8]) {
        addViewportChamferFrame(-41.52, bz, half, 6.0, 2.74, 9.2, 0.68)
    }
    for (const px of [-40.6, -34.8, -29.0, -23.2, -17.4]) addHullRib(px, 31.52, Math.PI, 10.4, true)
    addWallArmorRun(-41.0, 31.54, -17.0, 31.54, Math.PI, 0.42, 2.66, 4.8)
    addAerospaceBaseboard(-41.4, 31.56, -16.6, 31.56, Math.PI)
    for (const bx of [-37.7, -31.9, -26.1, -20.3]) {
        addViewportChamferFrame(bx, 31.52, Math.PI, 5.4, 2.74, 9.2, 0.66)
    }
    // 13 essay east wall clean baseboard
    addAerospaceBaseboard(-16.46, 2.6, -16.46, 16.4, -half)

    // 10F. Curated Museum Benches across SE & SW Wings (zero particles in sealed Hall 12!)
    addBench(37.05, 14.4, -half, 2.1, 0.54)
    addBench(-17.45, 9.5, -half, 2.3, 0.56)   // Hall 13 Zen viewing bench facing the tidal island pool
    addBench(-29.0, 30.55, Math.PI, 2.8, 0.62) // Hall 14 grand viewing bench
    addBench(-35.5, 15.65, Math.PI, 2.4, 0.56) // Hall 12 warm oak bench along closed South gallery wall

    // =========================================================================
    // 11. BAKE MERGED STATIC RINGS/HALOS & ALL INSTANCEDMESH BUCKETS BY ZONE
    // =========================================================================
    for (const [zKey, geos] of floorGoldByZone) {
        if (!geos.length) continue
        const m = new T.Mesh(trackGeo(mergeStaticGeometries(T, geos)), M.brushedBrass)
        m.receiveShadow = true
        addBespoke(m, zoneGroups[zKey], 1, true)
    }
    for (const [zKey, geos] of haloMetalByZone) {
        if (!geos.length) continue
        const m = new T.Mesh(trackGeo(mergeStaticGeometries(T, geos)), M.wallDarkTrim)
        addBespoke(m, zoneGroups[zKey], 2, true)
    }

    let totalInstances = 0
    let instancedMeshes = 0
    let mirrorDrawCalls = 0
    for (const m of bespokeMeshes) {
        if ((m.layers.mask & 1) !== 0) mirrorDrawCalls++
    }
    for (const { zone, geom, mat, layer, renderOrder, noRaycast, castShadow, matrices, colors } of buckets.values()) {
        if (!matrices.length) continue
        const im = new T.InstancedMesh(geom, mat, matrices.length)
        for (let i = 0; i < matrices.length; i++) {
            im.setMatrixAt(i, matrices[i])
            if (colors) im.setColorAt(i, colors[i])
        }
        im.instanceMatrix.needsUpdate = true
        if (im.instanceColor) im.instanceColor.needsUpdate = true
        im.castShadow = castShadow
        im.receiveShadow = layer === 0 && mat.isMeshStandardMaterial === true
        im.computeBoundingSphere()
        if (layer !== 0) im.layers.set(layer)
        else mirrorDrawCalls++
        if (renderOrder !== 0) im.renderOrder = renderOrder
        if (noRaycast) im.raycast = noopRaycast
        zoneGroups[zone].add(im)
        instancedMeshes++
        totalInstances += matrices.length
    }

    const buildMs = +((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1)
    const stats: EnvironmentStats = {
        drawCalls: instancedMeshes + bespokeMeshes.length,
        mirrorDrawCalls,
        instances: totalInstances + segCount * 4,
        meshes: bespokeMeshes.length,
        buildMs
    }

    // =========================================================================
    // 12. PER-FRAME ANIMATION TICK, 6-ZONE VISIBILITY CULLING & CLEAN DISPOSAL
    // =========================================================================
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

    function tick(elapsed: number, dt: number, opening = false, camera?: any) {
        if (camera) {
            const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z
            const inSealedPhoto = !opening && cx < -29.4 && cx > -41.8 && cz > 2.4 && cz < 16.6 && cy < 4.95
            const deepSealedPhoto = inSealedPhoto && cx < -31.5
            const animeVisible = !opening && cx < -16.2 && cz > 1.2 && cz < 17.8

            zoneGroups.anime12.visible = animeVisible
            if (inSealedPhoto) {
                zoneGroups.central.visible = false
                zoneGroups.northSides.visible = false
                zoneGroups.southBays.visible = false
                zoneGroups.wingSE.visible = false
                zoneGroups.wingSW.visible = !deepSealedPhoto
                zoneGroups.exterior.visible = false
                motesMesh.visible = false
            } else {
                zoneGroups.central.visible = true
                zoneGroups.northSides.visible = true
                zoneGroups.exterior.visible = true
                zoneGroups.wingSE.visible = !opening && (cx > 6.0 || (cx > -2 && cz > -2))
                zoneGroups.wingSW.visible = !opening && ((cx < -6.0 && cz > -12.0) || cx < -15.8)
                zoneGroups.southBays.visible = !opening && !(cx > 16.4 && cz > 16.5)
                motesMesh.visible = true
            }
            causticsFloorMesh.visible = zoneGroups.southBays.visible
            essayCaustics.visible = zoneGroups.wingSW.visible
        }
        if (!reduced) {
            matLib.tick(elapsed)
            if (zoneGroups.exterior.visible) ringSpin.rotation.z += dt * 0.009
            if (motesMesh.visible) motesMesh.position.y = Math.sin(elapsed * 0.35) * 0.22
        }
    }

    function dispose() {
        scene.remove(group)
        group.traverse((obj: any) => {
            if (obj.isInstancedMesh) obj.dispose?.()
        })
        for (const g of ownedGeometries) g?.dispose?.()
        ownedGeometries.length = 0
        if (ownsMaterials) matLib.dispose()
    }

    return {
        group,
        materials: matLib,
        colliders,
        stats,
        tick,
        dispose
    }
}
