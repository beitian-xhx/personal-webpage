// Luxury ArchViz Obsidian-Titanium & Champagne-Gold PBR Material Library (v6)
// Reuses existing CC0 1.0 Poly Haven WebP PBR maps in static/textures/hall/ (zero new files)
// plus high-frequency procedural Venetian plaster & parquet micro-maps for Hall 12 ACG Gallery:
// - Primary hull bulkheads: deep obsidian titanium-gray (#455164, clearcoat 0.38)
// - Secondary pilasters/ribs: dark satin titanium-steel (#343f50, clearcoat 0.42)
// - Structural beams/frames: anodized obsidian gunmetal (#232c39)
// - Machined bevel trims: mirror-brushed platinum aluminum (#cdd7e4, clearcoat 0.48)
//   & high-polish champagne gold (#ecc788, metal 0.96, rough 0.14, clearcoat 0.62)
// - Deck floor: polished obsidian granite (#2b3443, clearcoat 0.78)
// - Warm accent timber: lacquered deep walnut (#966d4a, clearcoat 0.44)
// - Hall 12 (ZERO pink): Venetian indigo plaster walls + PBR walnut parquet & warm oak louvers.

import { file } from './resources'

export interface ArchitecturalTextures {
    floorAlbedo: any
    floorNormal: any
    floorRoughness: any
    wallAlbedo: any
    wallNormal: any
    wallRoughness: any
    woodAlbedo: any
    woodNormal: any
    woodRoughness: any
    metalAlbedo: any
    metalNormal: any
    metalRoughness: any
    hangarStencil: any
    starshipBlueprint: any
    contactShadow: any
    contactShadowRect: any
    softboxDiffuser: any
    moteSprite: any
}

export interface ArchitecturalMaterialSet {
    floor: any
    floorGranite: any
    wallCladding: any
    wallConcrete: any
    pilasterCladding: any
    wallDarkTrim: any
    structuralBeam: any
    brushedBrass: any
    brushedBronze: any
    brushedSteel: any
    brushedGunmetal: any
    carbonWeave: any
    flutedWood: any
    archiveCarpet: any
    matteCord: any
    galleryIndigo: any
    galleryMat: any
    galleryOak: any
    galleryWalnut: any
    galleryDeck: any
    galleryBrass: any
    hullMetalInstanced: any
    darkMetalInstanced: any
    brightMetalInstanced: any
    trimInstanced: any
    orbitalMetalInstanced: any
    orbitalSolarInstanced: any
    orbitalEmissiveInstanced: any
    hangarDeckDecal: any
    contactShadow: any
    contactShadowRect: any
    starshipBlueprint: any
    softboxDiffuser: any
    orbitalHull: any
    orbitalDarkHull: any
    orbitalWindowWarm: any
    orbitalBeaconAmber: any
    trimWarmWhite: any
    trimAmber: any
    trimCyan: any
    volumetricDaylight: any
    causticsFloor: any
    orbitalMotes: any
}

export interface ArchitecturalMaterials {
    textures: ArchitecturalTextures
    materials: ArchitecturalMaterialSet
    anisotropy: number
    createContactShadowMaterial: (opacity?: number, rect?: boolean) => any
    createVolumetricShaftMaterial: (options?: {
        color?: string | number
        opacity?: number
        edgePower?: number
        speed?: number
    }) => any
    createCausticsMaterial: (options?: {
        deepColor?: string | number
        brightColor?: string | number
        opacity?: number
        scale?: number
        speed?: number
    }) => any
    applyFloorPBR: (material: any, repeatX?: number, repeatY?: number) => void
    loadDeferredTextures: () => void
    initGalleryTextures: () => void
    tick: (elapsed: number) => void
    dispose: () => void
}

function resolveAssetUrl(base: URL | string | undefined, relPath: string): string {
    if (base instanceof URL) return file(base, relPath)
    if (typeof base === 'string' && base) {
        try {
            const origin = typeof location !== 'undefined' ? location.href : 'http://localhost/'
            return file(new URL(base, origin), relPath)
        } catch {
            return base.replace(/\/+$/, '') + '/' + relPath.replace(/^\/+/, '')
        }
    }
    return relPath
}

function tinyCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    draw(ctx, w, h)
    return canvas
}

function makeSolidCanvas(fillStyle: string) {
    return tinyCanvas(1, 1, c => {
        c.clearRect(0, 0, 1, 1)
        if (fillStyle) {
            c.fillStyle = fillStyle
            c.fillRect(0, 0, 1, 1)
        }
    })
}

// Fast deterministic tileable pseudo-random height field for Venetian art plaster & linen weave.
// Uses integer bit-mix hash (8x faster than Math.sin per pixel) while keeping full 256x256 micro-detail.
function buildVenetianPlasterMaps(T: any, size = 256) {
    const height = new Float32Array(size * size)
    const hash2 = (x: number, y: number, s: number) => {
        const ix = ((x % s) + s) % s
        const iy = ((y % s) + s) % s
        let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263)
        n = Math.imul(n ^ (n >>> 13), 1274126177)
        return ((n ^ (n >>> 16)) >>> 0) * 2.3283064365386963e-10
    }
    const tileNoise = (u: number, v: number, freq: number) => {
        const x = u * freq
        const y = v * freq
        const x0 = Math.floor(x)
        const y0 = Math.floor(y)
        const fx = x - x0
        const fy = y - y0
        const sx = fx * fx * (3 - 2 * fx)
        const sy = fy * fy * (3 - 2 * fy)
        const a = hash2(x0, y0, freq)
        const b = hash2(x0 + 1, y0, freq)
        const c = hash2(x0, y0 + 1, freq)
        const d = hash2(x0 + 1, y0 + 1, freq)
        return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy
    }
    for (let y = 0; y < size; y++) {
        const v = y / size
        for (let x = 0; x < size; x++) {
            const u = x / size
            // Broad Venetian trowel clouds + fine mineral linen micro-grain
            const broad = tileNoise(u, v, 4) * 0.45 + tileNoise(u + 0.37, v + 0.19, 8) * 0.25
            const fine = tileNoise(u, v, 24) * 0.16 + tileNoise(u, v, 64) * 0.08
            const weave = (Math.sin(u * Math.PI * 128) * 0.5 + 0.5) * 0.03 + (Math.sin(v * Math.PI * 128) * 0.5 + 0.5) * 0.03
            height[y * size + x] = broad + fine + weave
        }
    }
    const albC = document.createElement('canvas')
    const normC = document.createElement('canvas')
    const roughC = document.createElement('canvas')
    albC.width = normC.width = roughC.width = size
    albC.height = normC.height = roughC.height = size
    const aCtx = albC.getContext('2d')!
    const nCtx = normC.getContext('2d')!
    const rCtx = roughC.getContext('2d')!
    const aImg = aCtx.createImageData(size, size)
    const nImg = nCtx.createImageData(size, size)
    const rImg = rCtx.createImageData(size, size)
    const strength = 2.6
    for (let y = 0; y < size; y++) {
        const ym = (y - 1 + size) % size
        const yp = (y + 1) % size
        for (let x = 0; x < size; x++) {
            const xm = (x - 1 + size) % size
            const xp = (x + 1) % size
            const h = height[y * size + x]
            const dx = (height[y * size + xp] - height[y * size + xm]) * strength
            const dy = (height[yp * size + x] - height[ym * size + x]) * strength
            const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1)
            const idx = (y * size + x) * 4
            // Subtle lime-plaster luminance modulation around neutral light gray (tinted by material color).
            const lum = Math.max(176, Math.min(246, Math.round(188 + h * 54)))
            aImg.data[idx] = lum
            aImg.data[idx + 1] = lum + 2
            aImg.data[idx + 2] = Math.min(255, lum + 8)
            aImg.data[idx + 3] = 255
            nImg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255)
            nImg.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255)
            nImg.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255)
            nImg.data[idx + 3] = 255
            // Subtle velvet sheen variation: troweled peaks slightly satin (0.64), troughs matte (0.94).
            const rg = Math.max(150, Math.min(248, Math.round(244 - h * 84)))
            rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rg
            rImg.data[idx + 3] = 255
        }
    }
    aCtx.putImageData(aImg, 0, 0)
    nCtx.putImageData(nImg, 0, 0)
    rCtx.putImageData(rImg, 0, 0)
    const makeTex = (c: HTMLCanvasElement, srgb: boolean) => {
        const t = new T.CanvasTexture(c)
        t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
        t.wrapS = T.RepeatWrapping
        t.wrapT = T.RepeatWrapping
        t.repeat.set(3, 2)
        t.anisotropy = 8
        return t
    }
    return {
        albedo: makeTex(albC, true),
        normal: makeTex(normC, false),
        rough: makeTex(roughC, false)
    }
}

export function createArchitecturalMaterials(
    T: any,
    renderer?: any,
    base?: URL | string
): ArchitecturalMaterials {
    const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 16
    const anisotropy = Math.min(16, Math.max(1, maxAniso))
    const ownedTextures: any[] = []
    const ownedMaterials: any[] = []
    const sharedTime = { value: 0 }
    let disposed = false

    const trackTex = <X>(tex: X): X => {
        ownedTextures.push(tex)
        return tex
    }
    const trackMat = <M>(mat: M): M => {
        ownedMaterials.push(mat)
        return mat
    }

    const phAlbedo = makeSolidCanvas('rgb(212,218,228)')
    const phNormal = makeSolidCanvas('rgb(128,128,255)')
    const phRough = makeSolidCanvas('rgb(112,112,112)')
    const phClear = makeSolidCanvas('')
    const phDark = makeSolidCanvas('rgb(16,22,32)')

    const imageLoader = typeof T.ImageLoader === 'function' ? new T.ImageLoader() : null
    const deferredTexJobs: Array<() => void> = []
    let deferredLoaded = false

    function createPermanentWebPTexture(
        relPath: string,
        opts: { srgb: boolean; repeat?: [number, number]; clamp?: boolean; placeholder: HTMLCanvasElement; deferred?: boolean }
    ) {
        const tex = new T.Texture(opts.placeholder)
        tex.colorSpace = opts.srgb ? T.SRGBColorSpace : T.NoColorSpace
        tex.anisotropy = anisotropy
        tex.flipY = true
        tex.generateMipmaps = true
        tex.minFilter = T.LinearMipmapLinearFilter
        tex.magFilter = T.LinearFilter
        if (opts.clamp) {
            tex.wrapS = T.ClampToEdgeWrapping
            tex.wrapT = T.ClampToEdgeWrapping
        } else {
            tex.wrapS = T.RepeatWrapping
            tex.wrapT = T.RepeatWrapping
            if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1])
        }
        tex.needsUpdate = true
        trackTex(tex)

        if (imageLoader && typeof Image !== 'undefined') {
            const trigger = () => {
                if (disposed) return
                const url = resolveAssetUrl(base, relPath)
                imageLoader.load(
                    url,
                    (img: HTMLImageElement) => {
                        if (disposed) return
                        tex.image = img
                        tex.needsUpdate = true
                    },
                    undefined,
                    () => {
                        // Keep placeholder cleanly
                    }
                )
            }
            if (opts.deferred) deferredTexJobs.push(trigger)
            else trigger()
        }
        return tex
    }

    function loadDeferredTextures() {
        if (deferredLoaded || disposed) return
        deferredLoaded = true
        const jobs = deferredTexJobs.splice(0)
        for (const fn of jobs) fn()
    }

    // -------------------------------------------------------------------------
    // 1. PERMANENT ASYNC POLY HAVEN CC0 1.0 PHOTOGRAPHIC WEBP PBR TEXTURE SETS
    // First-paint core sets (granite, metal, hangar decal) load immediately;
    // off-screen/secondary sets (concrete 272KB, walnut 124KB, ship-blueprint 18KB) defer until hero settles!
    // -------------------------------------------------------------------------
    const floorAlbedo = createPermanentWebPTexture('textures/hall/granite-albedo.webp', { srgb: true, repeat: [20, 14], placeholder: phAlbedo })
    const floorNormal = createPermanentWebPTexture('textures/hall/granite-normal.webp', { srgb: false, repeat: [20, 14], placeholder: phNormal })
    const floorRoughness = createPermanentWebPTexture('textures/hall/granite-rough.webp', { srgb: false, repeat: [20, 14], placeholder: phRough })

    const wallAlbedo = createPermanentWebPTexture('textures/hall/concrete-albedo.webp', { srgb: true, repeat: [2, 2], placeholder: phAlbedo, deferred: true })
    const wallNormal = createPermanentWebPTexture('textures/hall/concrete-normal.webp', { srgb: false, repeat: [2, 2], placeholder: phNormal, deferred: true })
    const wallRoughness = createPermanentWebPTexture('textures/hall/concrete-rough.webp', { srgb: false, repeat: [2, 2], placeholder: phRough, deferred: true })

    const woodAlbedo = createPermanentWebPTexture('textures/hall/walnut-albedo.webp', { srgb: true, repeat: [2, 2], placeholder: phAlbedo, deferred: true })
    const woodNormal = createPermanentWebPTexture('textures/hall/walnut-normal.webp', { srgb: false, repeat: [2, 2], placeholder: phNormal, deferred: true })
    const woodRoughness = createPermanentWebPTexture('textures/hall/walnut-rough.webp', { srgb: false, repeat: [2, 2], placeholder: phRough, deferred: true })

    const metalAlbedo = createPermanentWebPTexture('textures/hall/metal-albedo.webp', { srgb: true, repeat: [2, 2], placeholder: phAlbedo })
    const metalNormal = createPermanentWebPTexture('textures/hall/metal-normal.webp', { srgb: false, repeat: [2, 2], placeholder: phNormal })
    const metalRoughness = createPermanentWebPTexture('textures/hall/metal-rough.webp', { srgb: false, repeat: [2, 2], placeholder: phRough })

    const hangarStencil = createPermanentWebPTexture('textures/hall/hangar-decal.webp', { srgb: true, clamp: true, placeholder: phClear })
    const starshipBlueprintTex = createPermanentWebPTexture('textures/hall/ship-blueprint.webp', { srgb: true, clamp: true, placeholder: phDark, deferred: true })

    // Lazy Venetian Plaster & Parquet textures for sealed Hall 12 (0ms CPU cost at startup; generated on approach).
    const makeLazyRepeatTex = (placeholder: HTMLCanvasElement, srgb: boolean, rx: number, ry: number) => {
        const t = new T.Texture(placeholder)
        t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
        t.wrapS = T.RepeatWrapping
        t.wrapT = T.RepeatWrapping
        t.repeat.set(rx, ry)
        t.anisotropy = Math.min(8, anisotropy)
        t.generateMipmaps = true
        t.minFilter = T.LinearMipmapLinearFilter
        t.magFilter = T.LinearFilter
        t.needsUpdate = true
        return trackTex(t)
    }
    const plasterMaps = {
        albedo: makeLazyRepeatTex(phAlbedo, true, 3, 2),
        normal: makeLazyRepeatTex(phNormal, false, 3, 2),
        rough: makeLazyRepeatTex(phRough, false, 3, 2)
    }
    const galleryParquetAlbedo = makeLazyRepeatTex(makeSolidCanvas('#6c4d34'), true, 5, 6)
    galleryParquetAlbedo.anisotropy = anisotropy
    let galleryTexReady = false
    function initGalleryTextures() {
        if (galleryTexReady || disposed) return
        galleryTexReady = true
        const built = buildVenetianPlasterMaps(T, 256)
        plasterMaps.albedo.image = built.albedo.image
        plasterMaps.albedo.needsUpdate = true
        plasterMaps.normal.image = built.normal.image
        plasterMaps.normal.needsUpdate = true
        plasterMaps.rough.image = built.rough.image
        plasterMaps.rough.needsUpdate = true
        built.albedo.dispose(); built.normal.dispose(); built.rough.dispose()

        galleryParquetAlbedo.image = tinyCanvas(512, 512, (c, w, h) => {
            c.fillStyle = '#6c4d34'
            c.fillRect(0, 0, w, h)
            const plankH = 32
            for (let row = 0; row < 16; row++) {
                const y = row * plankH
                const tone = ['#735237', '#61442e', '#6b4c33', '#78573b'][row % 4]
                c.fillStyle = tone
                c.fillRect(0, y, w, plankH)
                for (let s = 0; s < 10; s++) {
                    c.fillStyle = s % 2 === 0 ? 'rgba(196,150,104,0.11)' : 'rgba(28,16,9,0.16)'
                    c.fillRect((row * 97 + s * 61) % 440, y + 2 + (s * 3) % (plankH - 5), 110 + (s * 23) % 90, 1.5)
                }
                c.fillStyle = 'rgba(16,10,6,0.52)'
                c.fillRect(0, y, w, 2)
                c.fillStyle = 'rgba(218,176,130,0.12)'
                c.fillRect(0, y + 2, w, 1)
                const joint = (row * 163 + 47) % w
                c.fillStyle = 'rgba(16,10,6,0.56)'
                c.fillRect(joint, y, 2, plankH)
            }
        })
        galleryParquetAlbedo.needsUpdate = true
    }

    // -------------------------------------------------------------------------
    // 2. MICRO-CANVASES FOR SOFT GROUNDED AO, SOFTBOX, MOTE & RUG
    // -------------------------------------------------------------------------
    const registerTiny = (canvas: HTMLCanvasElement, srgb = true) => {
        const tex = new T.CanvasTexture(canvas)
        tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
        tex.wrapS = T.ClampToEdgeWrapping
        tex.wrapT = T.ClampToEdgeWrapping
        return trackTex(tex)
    }

    const contactShadowTex = registerTiny(tinyCanvas(64, 64, (c, w, h) => {
        c.clearRect(0, 0, w, h)
        const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
        g.addColorStop(0, 'rgba(2, 5, 10, 0.88)')
        g.addColorStop(0.4, 'rgba(2, 5, 10, 0.52)')
        g.addColorStop(0.75, 'rgba(2, 5, 10, 0.16)')
        g.addColorStop(1, 'rgba(2, 5, 10, 0.0)')
        c.fillStyle = g
        c.fillRect(0, 0, w, h)
    }), true)

    const contactShadowRectTex = registerTiny(tinyCanvas(64, 64, (c, w, h) => {
        c.clearRect(0, 0, w, h)
        for (let i = 0; i < 8; i++) {
            const t = i / 7
            const pad = 2 + t * 14
            c.fillStyle = `rgba(2, 5, 10, ${0.065 + t * 0.085})`
            c.beginPath()
            c.roundRect(pad, pad, w - pad * 2, h - pad * 2, 12 * (1 - t * 0.45))
            c.fill()
        }
    }), true)

    const softboxDiffuserTex = registerTiny(tinyCanvas(128, 128, (c, w, h) => {
        const g = c.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w * 0.52)
        g.addColorStop(0, '#fffdf8')
        g.addColorStop(0.65, '#f2f5fa')
        g.addColorStop(0.9, '#cfd9e6')
        g.addColorStop(1, '#98a7ba')
        c.fillStyle = g
        c.fillRect(0, 0, w, h)
    }), true)

    const moteSpriteTex = registerTiny(tinyCanvas(32, 32, (c, w, h) => {
        c.clearRect(0, 0, w, h)
        const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
        g.addColorStop(0, 'rgba(244,248,255,0.95)')
        g.addColorStop(0.45, 'rgba(216,232,252,0.42)')
        g.addColorStop(1, 'rgba(216,232,252,0)')
        c.fillStyle = g
        c.fillRect(0, 0, w, h)
    }), true)

    // Refined woven dark slate-obsidian library welcome carpet
    const archiveCarpetTex = trackTex(new T.CanvasTexture(tinyCanvas(128, 128, (c, w, h) => {
        c.fillStyle = '#202632'
        c.fillRect(0, 0, w, h)
        for (let y = 0; y < h; y += 4) {
            c.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)'
            c.fillRect(0, y, w, 2)
        }
        for (let x = 0; x < w; x += 4) {
            c.fillStyle = x % 8 === 0 ? 'rgba(232,194,132,0.045)' : 'rgba(0,0,0,0.05)'
            c.fillRect(x, 0, 2, h)
        }
    })))
    archiveCarpetTex.colorSpace = T.SRGBColorSpace
    archiveCarpetTex.wrapS = T.RepeatWrapping
    archiveCarpetTex.wrapT = T.RepeatWrapping
    archiveCarpetTex.repeat.set(8, 5)
    archiveCarpetTex.anisotropy = anisotropy

    // -------------------------------------------------------------------------
    // 3. LUXURY ARCHVIZ MESHPHYSICALMATERIAL PBR SYSTEM (CLEARCOAT + REFLECTIVITY)
    // -------------------------------------------------------------------------
    const PhysMat = T.MeshPhysicalMaterial || T.MeshStandardMaterial

    function makePBR(
        maps: [any, any, any],
        params: {
            color: string | number
            roughness: number
            metalness: number
            normalScale?: number
            fog?: boolean
            emissive?: string | number
            emissiveIntensity?: number
            clearcoat?: number
            clearcoatRoughness?: number
            reflectivity?: number
            envMapIntensity?: number
            physical?: boolean
        }
    ) {
        const ns = params.normalScale ?? 0.85
        const cfg: any = {
            map: maps[0],
            normalMap: maps[1],
            roughnessMap: maps[2],
            color: params.color,
            roughness: params.roughness,
            metalness: params.metalness,
            normalScale: new T.Vector2(ns, ns),
            fog: params.fog ?? true
        }
        if (params.envMapIntensity !== undefined) cfg.envMapIntensity = params.envMapIntensity
        if (params.emissive !== undefined) {
            cfg.emissive = new T.Color(params.emissive)
            cfg.emissiveIntensity = params.emissiveIntensity ?? 0.45
        }
        const usePhys = params.physical ?? (params.clearcoat !== undefined && params.clearcoat > 0)
        if (usePhys && PhysMat === T.MeshPhysicalMaterial) {
            cfg.clearcoat = params.clearcoat ?? 0.4
            cfg.clearcoatRoughness = params.clearcoatRoughness ?? 0.18
            if (params.reflectivity !== undefined) cfg.reflectivity = params.reflectivity
        }
        return trackMat(usePhys ? new PhysMat(cfg) : new T.MeshStandardMaterial(cfg))
    }

    // Polished obsidian-granite deck floor (#3d495c, deep specular mirror + glossy clearcoat)
    const floor = makePBR([floorAlbedo, floorNormal, floorRoughness], {
        color: '#3d495c',
        roughness: 0.28,
        metalness: 0.36,
        normalScale: 0.78,
        clearcoat: 0.78,
        clearcoatRoughness: 0.12,
        reflectivity: 0.92,
        envMapIntensity: 1.35
    })

    // Primary orbital bulkheads: deep brushed obsidian titanium-gray (#4d5a6f, fast standard PBR!)
    const wallCladding = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#4d5a6f',
        roughness: 0.30,
        metalness: 0.74,
        normalScale: 1.06,
        envMapIntensity: 1.24,
        physical: false
    })

    // Secondary hull ribs & structural pilasters: dark satin titanium-steel (#384456)
    const pilasterCladding = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#384456',
        roughness: 0.25,
        metalness: 0.82,
        normalScale: 1.1,
        envMapIntensity: 1.32,
        physical: false
    })

    // Structural frames, recessed portal rebates & beams: anodized obsidian titanium (#252f3d)
    const wallDarkTrim = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#252f3d',
        roughness: 0.26,
        metalness: 0.85,
        normalScale: 0.88,
        envMapIntensity: 1.24,
        physical: false
    })

    // Share identical material reference with wallDarkTrim to halve structural beam/frame InstancedMesh draw calls.
    const structuralBeam = wallDarkTrim

    // Precision machined satin platinum aluminum bevel trims (#cdd7e4, liquid HDR rim highlights!)
    const brushedSteel = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#cdd7e4',
        roughness: 0.16,
        metalness: 0.94,
        normalScale: 0.56,
        clearcoat: 0.52,
        clearcoatRoughness: 0.12,
        reflectivity: 1.0,
        envMapIntensity: 1.48
    })

    // High-polish champagne-gold aerospace bevel inlays (#ecc788 — iconic luxury museum accent!)
    const brushedBrass = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#ecc788',
        roughness: 0.14,
        metalness: 0.96,
        normalScale: 0.44,
        clearcoat: 0.62,
        clearcoatRoughness: 0.1,
        reflectivity: 1.0,
        envMapIntensity: 1.62
    })

    // Anodized gunmetal titanium for plinth skirts & hardware (#293241)
    const brushedGunmetal = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#293241',
        roughness: 0.28,
        metalness: 0.82,
        normalScale: 0.6,
        clearcoat: 0.36,
        clearcoatRoughness: 0.2,
        envMapIntensity: 1.32
    })

    // Dark obsidian titanium satin cladding (Bay 05 studio)
    const carbonWeave = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#26303f',
        roughness: 0.24,
        metalness: 0.82,
        normalScale: 0.64,
        clearcoat: 0.54,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.38
    })

    // Refined lacquered deep walnut timber (#c49a74 * walnut-albedo -> rich dark oiled walnut!)
    const flutedWood = makePBR([woodAlbedo, woodNormal, woodRoughness], {
        color: '#c49a74',
        roughness: 0.38,
        metalness: 0.04,
        normalScale: 1.08,
        clearcoat: 0.46,
        clearcoatRoughness: 0.22,
        envMapIntensity: 1.18
    })

    // Matte woven obsidian-slate library welcome carpet
    const archiveCarpet = makePBR([archiveCarpetTex, floorNormal, floorRoughness], {
        color: '#7f8a9b',
        roughness: 0.94,
        metalness: 0.02,
        normalScale: 0.24,
        physical: false
    })

    // Matte woven dark museum stanchion tension cord
    const matteCord = makePBR([archiveCarpetTex, metalNormal, metalRoughness], {
        color: '#262d38',
        roughness: 0.92,
        metalness: 0.04,
        normalScale: 0.16,
        physical: false
    })

    // -------------------------------------------------------------------------
    // HALL 12 (ACG GALLERY · ZERO PINK) — TRUE PBR VENETIAN PLASTER & WOOD!
    // -------------------------------------------------------------------------
    const galleryIndigo = makePBR([plasterMaps.albedo, plasterMaps.normal, plasterMaps.rough], {
        color: '#2b3d5f',
        roughness: 0.84,
        metalness: 0.05,
        normalScale: 0.72,
        envMapIntensity: 0.78,
        physical: false
    })
    const galleryMat = makePBR([plasterMaps.albedo, plasterMaps.normal, plasterMaps.rough], {
        color: '#1b2436',
        roughness: 0.9,
        metalness: 0.03,
        normalScale: 0.44,
        envMapIntensity: 0.58,
        physical: false
    })
    // Warm brushed oak louvers & wainscoting (real walnut WebP normal/roughness + warm oak satin!)
    const galleryOak = makePBR([woodAlbedo, woodNormal, woodRoughness], {
        color: '#cfa47e',
        roughness: 0.44,
        metalness: 0.05,
        normalScale: 1.02,
        envMapIntensity: 1.06,
        physical: false
    })
    // Deep lacquered walnut frame rails, pilasters & coffer beams
    const galleryWalnut = makePBR([woodAlbedo, woodNormal, woodRoughness], {
        color: '#886042',
        roughness: 0.36,
        metalness: 0.06,
        normalScale: 1.08,
        clearcoat: 0.36,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.18
    })
    // Real PBR parquet gallery floor (refined matte-satin varnish, eliminates distracting bright glare!)
    const galleryDeck = makePBR([galleryParquetAlbedo, woodNormal, woodRoughness], {
        color: '#cfb9a2',
        roughness: 0.42,
        metalness: 0.04,
        normalScale: 0.96,
        clearcoat: 0.30,
        clearcoatRoughness: 0.28,
        reflectivity: 0.56,
        envMapIntensity: 1.08
    })
    // High-polish champagne brass gallery trim
    const galleryBrass = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#edd092',
        roughness: 0.14,
        metalness: 0.96,
        normalScale: 0.38,
        clearcoat: 0.62,
        clearcoatRoughness: 0.1,
        reflectivity: 1.0,
        envMapIntensity: 1.58
    })

    // White-base instanced PBR materials (tinted per-instance by environment.ts COL palette!)
    const hullMetalInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: 0xffffff,
        roughness: 0.29,
        metalness: 0.78,
        normalScale: 0.92,
        envMapIntensity: 1.28,
        physical: false
    })

    const darkMetalInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: 0xffffff,
        roughness: 0.26,
        metalness: 0.84,
        normalScale: 0.78,
        envMapIntensity: 1.22,
        physical: false
    })

    const brightMetalInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: 0xffffff,
        roughness: 0.16,
        metalness: 0.95,
        normalScale: 0.42,
        clearcoat: 0.56,
        clearcoatRoughness: 0.12,
        reflectivity: 1.0,
        envMapIntensity: 1.58
    })

    // Exterior space-station orbital vistas (fog: false, kept luminous against deep cosmos)
    const orbitalHull = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#bcc9da',
        roughness: 0.28,
        metalness: 0.72,
        normalScale: 0.35,
        fog: false,
        emissive: '#5e7088',
        emissiveIntensity: 0.42,
        physical: false
    })

    const orbitalDarkHull = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#6e7f96',
        roughness: 0.38,
        metalness: 0.7,
        normalScale: 0.35,
        fog: false,
        emissive: '#384a62',
        emissiveIntensity: 0.34,
        physical: false
    })

    const orbitalMetalInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.7,
        normalScale: 0.35,
        fog: false,
        emissive: '#586c84',
        emissiveIntensity: 0.4,
        physical: false
    })

    const orbitalSolarInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#2c68b8',
        roughness: 0.22,
        metalness: 0.74,
        normalScale: 0.28,
        fog: false,
        emissive: '#225294',
        emissiveIntensity: 0.46,
        physical: false
    })

    const orbitalEmissiveInstanced = trackMat(new T.MeshBasicMaterial({ color: 0xffffff, fog: false }))
    const orbitalWindowWarm = trackMat(new T.MeshBasicMaterial({ color: '#f8e6c2', fog: false }))
    const orbitalBeaconAmber = trackMat(new T.MeshBasicMaterial({ color: '#ebb66c', fog: false }))

    const trimInstanced = trackMat(new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: true }))
    const trimWarmWhite = trackMat(new T.MeshBasicMaterial({ color: '#fff3de', toneMapped: true }))
    const trimAmber = trackMat(new T.MeshBasicMaterial({ color: '#f0cb8c', toneMapped: true }))
    const trimCyan = trackMat(new T.MeshBasicMaterial({ color: '#8ad8f8', toneMapped: true }))

    const hangarDeckDecal = trackMat(new T.MeshBasicMaterial({
        map: hangarStencil,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        toneMapped: true
    }))

    const starshipBlueprint = trackMat(new T.MeshBasicMaterial({
        map: starshipBlueprintTex,
        color: '#dce8f6',
        toneMapped: true
    }))

    const softboxDiffuser = trackMat(new T.MeshBasicMaterial({
        map: softboxDiffuserTex,
        color: '#f8f5ee',
        toneMapped: true
    }))

    function createContactShadowMaterial(opacity = 0.76, rect = false) {
        return trackMat(new T.MeshBasicMaterial({
            map: rect ? contactShadowRectTex : contactShadowTex,
            color: 0x03060c,
            transparent: true,
            opacity,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2
        }))
    }

    // -------------------------------------------------------------------------
    // 4. TWO LIGHTWEIGHT CUSTOM GLSL SHADERS (BOTH ON LAYER 2)
    // -------------------------------------------------------------------------
    function createVolumetricShaftMaterial(options: {
        color?: string | number
        opacity?: number
        edgePower?: number
        speed?: number
    } = {}) {
        return trackMat(new T.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: T.DoubleSide,
            blending: T.AdditiveBlending,
            uniforms: {
                uTime: sharedTime,
                uColor: { value: new T.Color(options.color ?? '#ffeed4') },
                uOpacity: { value: options.opacity ?? 0.088 },
                uEdgePower: { value: options.edgePower ?? 1.9 },
                uSpeed: { value: options.speed ?? 0.22 }
            },
            vertexShader: `
                varying vec2 vUv;
                varying vec3 vNormalView;
                varying vec3 vViewPos;
                varying vec3 vTint;
                void main() {
                    vUv = uv;
                    #ifdef USE_INSTANCING
                        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
                        vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
                        #ifdef USE_INSTANCING_COLOR
                            vTint = instanceColor;
                        #else
                            vTint = vec3(1.0);
                        #endif
                    #else
                        vec4 mv = modelViewMatrix * vec4(position, 1.0);
                        vNormalView = normalize(normalMatrix * normal);
                        vTint = vec3(1.0);
                    #endif
                    vViewPos = -mv.xyz;
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: `
                uniform float uTime;
                uniform vec3 uColor;
                uniform float uOpacity;
                uniform float uEdgePower;
                uniform float uSpeed;
                varying vec2 vUv;
                varying vec3 vNormalView;
                varying vec3 vViewPos;
                varying vec3 vTint;
                void main() {
                    float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), uEdgePower);
                    float fade = smoothstep(1.0, 0.72, vUv.y) * smoothstep(0.0, 0.44, vUv.y);
                    float curtain = 0.80 + 0.14 * sin(vUv.x * 18.849 + uTime * uSpeed)
                                  + 0.06 * cos(vUv.x * 31.415 - uTime * uSpeed * 1.35);
                    float alpha = fresnel * fade * curtain * uOpacity;
                    if (alpha < 0.001) discard;
                    vec3 col = uColor * vTint;
                    gl_FragColor = vec4(col * alpha, alpha);
                }
            `
        }))
    }

    function createCausticsMaterial(options: {
        deepColor?: string | number
        brightColor?: string | number
        opacity?: number
        scale?: number
        speed?: number
    } = {}) {
        return trackMat(new T.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: T.AdditiveBlending,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
            uniforms: {
                uTime: sharedTime,
                uDeepColor: { value: new T.Color(options.deepColor ?? '#1264a8') },
                uBrightColor: { value: new T.Color(options.brightColor ?? '#8be8ff') },
                uOpacity: { value: options.opacity ?? 0.56 },
                uScale: { value: options.scale ?? 6.2 },
                uSpeed: { value: options.speed ?? 0.32 }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform float uTime;
                uniform vec3 uDeepColor;
                uniform vec3 uBrightColor;
                uniform float uOpacity;
                uniform float uScale;
                uniform float uSpeed;
                varying vec2 vUv;
                float caustic(vec2 p, float t) {
                    vec2 a = p + vec2(sin(p.y * 1.45 + t), cos(p.x * 1.35 - t * 0.82)) * 0.42;
                    vec2 b = mat2(0.8, -0.6, 0.6, 0.8) * p * 1.28
                           + vec2(cos(p.x * 1.65 - t * 0.72), sin(p.y * 1.55 + t * 0.88)) * 0.35;
                    float r1 = pow(clamp(1.0 - abs(sin(a.x * 2.15 + sin(a.y * 1.92 + t * 0.58))), 0.0, 1.0), 4.0);
                    float r2 = pow(clamp(1.0 - abs(sin(b.y * 2.15 + cos(b.x * 1.92 - t * 0.52))), 0.0, 1.0), 4.0);
                    return clamp((r1 + r2) * 0.58 + r1 * r2 * 0.98, 0.0, 1.0);
                }
                void main() {
                    float t = uTime * uSpeed;
                    vec2 p = vUv * uScale;
                    float c1 = caustic(p, t);
                    float c2 = caustic(p * 1.44 + vec2(2.7, -1.5), -t * 0.74);
                    float net = clamp(c1 * 0.58 + c2 * 0.54 + c1 * c2 * 0.45, 0.0, 1.0);
                    float dist = length((vUv - 0.5) * 2.0);
                    float radial = (1.0 - smoothstep(0.30, 0.96, dist)) * (0.86 + 0.14 * sin(t * 0.9 - dist * 3.4));
                    float intensity = net * radial * uOpacity;
                    if (intensity < 0.002) discard;
                    vec3 col = mix(uDeepColor, uBrightColor, smoothstep(0.22, 0.86, net));
                    col += vec3(0.45, 0.92, 1.0) * pow(net, 3.2) * 0.35;
                    gl_FragColor = vec4(col * intensity, intensity);
                }
            `
        }))
    }

    const orbitalMotes = trackMat(new T.PointsMaterial({
        map: moteSpriteTex,
        color: '#f5ede0',
        size: 0.14,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: T.AdditiveBlending
    }))

    const materials: ArchitecturalMaterialSet = {
        floor,
        floorGranite: floor,
        wallCladding,
        wallConcrete: wallCladding,
        pilasterCladding,
        wallDarkTrim,
        structuralBeam,
        brushedBrass,
        brushedBronze: brushedBrass,
        brushedSteel,
        brushedGunmetal,
        carbonWeave,
        flutedWood,
        archiveCarpet,
        matteCord,
        galleryIndigo,
        galleryMat,
        galleryOak,
        galleryWalnut,
        galleryDeck,
        galleryBrass,
        hullMetalInstanced,
        darkMetalInstanced,
        brightMetalInstanced,
        trimInstanced,
        orbitalMetalInstanced,
        orbitalSolarInstanced,
        orbitalEmissiveInstanced,
        hangarDeckDecal,
        contactShadow: createContactShadowMaterial(0.76, false),
        contactShadowRect: createContactShadowMaterial(0.72, true),
        starshipBlueprint,
        softboxDiffuser,
        orbitalHull,
        orbitalDarkHull,
        orbitalWindowWarm,
        orbitalBeaconAmber,
        trimWarmWhite,
        trimAmber,
        trimCyan,
        volumetricDaylight: createVolumetricShaftMaterial({ color: '#ffeed4', opacity: 0.088, edgePower: 1.9 }),
        causticsFloor: createCausticsMaterial({ deepColor: '#1264a8', brightColor: '#8be8ff', opacity: 0.56, scale: 6.2 }),
        orbitalMotes
    }

    const textures: ArchitecturalTextures = {
        floorAlbedo,
        floorNormal,
        floorRoughness,
        wallAlbedo,
        wallNormal,
        wallRoughness,
        woodAlbedo,
        woodNormal,
        woodRoughness,
        metalAlbedo,
        metalNormal,
        metalRoughness,
        hangarStencil,
        starshipBlueprint: starshipBlueprintTex,
        contactShadow: contactShadowTex,
        contactShadowRect: contactShadowRectTex,
        softboxDiffuser: softboxDiffuserTex,
        moteSprite: moteSpriteTex
    }

    // Binds permanent obsidian-granite T.Texture instances ONCE before Frame 0 (zero recompile).
    function applyFloorPBR(material: any, repeatX = 20, repeatY = 14) {
        floorAlbedo.repeat.set(repeatX, repeatY)
        floorNormal.repeat.set(repeatX, repeatY)
        floorRoughness.repeat.set(repeatX, repeatY)
        material.map = floorAlbedo
        material.normalMap = floorNormal
        material.roughnessMap = floorRoughness
        material.normalScale = material.normalScale ? material.normalScale.set(0.76, 0.76) : new T.Vector2(0.76, 0.76)
        material.bumpMap = null
        material.roughness = 0.28
        material.metalness = 0.36
        if ('clearcoat' in material) {
            material.clearcoat = 0.78
            material.clearcoatRoughness = 0.12
            material.reflectivity = 0.92
        }
        material.envMapIntensity = 1.35
        if (material.color?.set) material.color.set('#3d495c')
        material.needsUpdate = true
    }

    function tick(elapsed: number) {
        sharedTime.value = elapsed
    }

    function dispose() {
        disposed = true
        for (const m of ownedMaterials) m?.dispose?.()
        for (const t of ownedTextures) t?.dispose?.()
        ownedMaterials.length = 0
        ownedTextures.length = 0
    }

    return {
        textures,
        materials,
        anisotropy,
        createContactShadowMaterial,
        createVolumetricShaftMaterial,
        createCausticsMaterial,
        applyFloorPBR,
        loadDeferredTextures,
        initGalleryTextures,
        tick,
        dispose
    }
}
