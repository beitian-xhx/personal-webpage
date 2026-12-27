// Aerospace Titanium-Aluminum PBR Material Library (v5) for the Orbital Exhibition Hall.
// Reuses existing CC0 1.0 Poly Haven WebP PBR maps in static/textures/hall/ (zero new files):
// - Primary hull bulkheads: luminous pearl-silver aerospace titanium-aluminum (#bcc7d6)
// - Secondary pilasters/ribs: satin brushed titanium-silver (#93a2b5)
// - Structural beams/frames: anodized aerospace gunmetal titanium (#525f70)
// - Machined bevel trims: satin aerospace aluminum (#d4dde8) & champagne titanium-gold (#d8b784)
// - Deck floor: honed dark titanium-slate granite (#7c8899)
// - Warm accent timber: refined oiled walnut (#b5906e)
//
// Preserves permanent T.Texture + ImageLoader in-place image swap (asyncMatNeedsUpdate = 0),
// zero MeshPhysicalMaterial, and <= 2 custom ShaderMaterials (strictly on Layer 2).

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

export function createArchitecturalMaterials(
    T: any,
    renderer?: any,
    base?: URL | string
): ArchitecturalMaterials {
    const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 8
    const anisotropy = Math.min(8, Math.max(1, maxAniso))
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

    // 1x1 HTMLCanvasElement placeholders ensure permanent T.Texture identity, flipY=true,
    // and mipmap filters from Frame 0 -> ZERO material.needsUpdate & ZERO recompile on load.
    const phAlbedo = makeSolidCanvas('rgb(220,224,230)')
    const phNormal = makeSolidCanvas('rgb(128,128,255)')
    const phRough = makeSolidCanvas('rgb(128,128,128)')
    const phClear = makeSolidCanvas('')
    const phDark = makeSolidCanvas('rgb(22,28,38)')

    const imageLoader = typeof T.ImageLoader === 'function' ? new T.ImageLoader() : null

    function createPermanentWebPTexture(
        relPath: string,
        opts: { srgb: boolean; repeat?: [number, number]; clamp?: boolean; placeholder: HTMLCanvasElement }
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
                    // Graceful fallback: keep clean 1x1 placeholder without throwing
                }
            )
        }
        return tex
    }

    // -------------------------------------------------------------------------
    // 1. PERMANENT ASYNC POLY HAVEN CC0 1.0 PHOTOGRAPHIC WEBP PBR TEXTURE SETS
    // -------------------------------------------------------------------------
    const floorAlbedo = createPermanentWebPTexture('textures/hall/granite-albedo.webp', { srgb: true, repeat: [20, 14], placeholder: phAlbedo })
    const floorNormal = createPermanentWebPTexture('textures/hall/granite-normal.webp', { srgb: false, repeat: [20, 14], placeholder: phNormal })
    const floorRoughness = createPermanentWebPTexture('textures/hall/granite-rough.webp', { srgb: false, repeat: [20, 14], placeholder: phRough })

    // Kept loaded for textures API compatibility & subtle concrete accents if needed
    const wallAlbedo = createPermanentWebPTexture('textures/hall/concrete-albedo.webp', { srgb: true, repeat: [2, 2], placeholder: phAlbedo })
    const wallNormal = createPermanentWebPTexture('textures/hall/concrete-normal.webp', { srgb: false, repeat: [2, 2], placeholder: phNormal })
    const wallRoughness = createPermanentWebPTexture('textures/hall/concrete-rough.webp', { srgb: false, repeat: [2, 2], placeholder: phRough })

    const woodAlbedo = createPermanentWebPTexture('textures/hall/walnut-albedo.webp', { srgb: true, repeat: [2, 2], placeholder: phAlbedo })
    const woodNormal = createPermanentWebPTexture('textures/hall/walnut-normal.webp', { srgb: false, repeat: [2, 2], placeholder: phNormal })
    const woodRoughness = createPermanentWebPTexture('textures/hall/walnut-rough.webp', { srgb: false, repeat: [2, 2], placeholder: phRough })

    const metalAlbedo = createPermanentWebPTexture('textures/hall/metal-albedo.webp', { srgb: true, repeat: [2, 2], placeholder: phAlbedo })
    const metalNormal = createPermanentWebPTexture('textures/hall/metal-normal.webp', { srgb: false, repeat: [2, 2], placeholder: phNormal })
    const metalRoughness = createPermanentWebPTexture('textures/hall/metal-rough.webp', { srgb: false, repeat: [2, 2], placeholder: phRough })

    const hangarStencil = createPermanentWebPTexture('textures/hall/hangar-decal.webp', { srgb: true, clamp: true, placeholder: phClear })
    const starshipBlueprintTex = createPermanentWebPTexture('textures/hall/ship-blueprint.webp', { srgb: true, clamp: true, placeholder: phDark })

    // -------------------------------------------------------------------------
    // 2. MICRO-CANVASES (< 0.4ms TOTAL) FOR SOFT GROUNDED AO, SOFTBOX & MOTE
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
        g.addColorStop(0, 'rgba(4, 8, 14, 0.82)')
        g.addColorStop(0.4, 'rgba(4, 8, 14, 0.48)')
        g.addColorStop(0.75, 'rgba(4, 8, 14, 0.14)')
        g.addColorStop(1, 'rgba(4, 8, 14, 0.0)')
        c.fillStyle = g
        c.fillRect(0, 0, w, h)
    }), true)

    const contactShadowRectTex = registerTiny(tinyCanvas(64, 64, (c, w, h) => {
        c.clearRect(0, 0, w, h)
        for (let i = 0; i < 8; i++) {
            const t = i / 7
            const pad = 2 + t * 14
            c.fillStyle = `rgba(4, 8, 14, ${0.055 + t * 0.075})`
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

    // Subtle matte woven dark slate-stone architectural rug texture for South Orbital Library zone (<0.2ms)
    const archiveCarpetTex = trackTex(new T.CanvasTexture(tinyCanvas(128, 128, (c, w, h) => {
        c.fillStyle = '#2d3440'
        c.fillRect(0, 0, w, h)
        for (let y = 0; y < h; y += 4) {
            c.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.055)'
            c.fillRect(0, y, w, 2)
        }
        for (let x = 0; x < w; x += 4) {
            c.fillStyle = x % 8 === 0 ? 'rgba(216,183,132,0.03)' : 'rgba(0,0,0,0.04)'
            c.fillRect(x, 0, 2, h)
        }
    })))
    archiveCarpetTex.colorSpace = T.SRGBColorSpace
    archiveCarpetTex.wrapS = T.RepeatWrapping
    archiveCarpetTex.wrapT = T.RepeatWrapping
    archiveCarpetTex.repeat.set(8, 5)
    archiveCarpetTex.anisotropy = anisotropy

    // -------------------------------------------------------------------------
    // 3. HIGH-PRECISION AEROSPACE TITANIUM-ALUMINUM PBR MATERIAL SYSTEM
    // All opaque PBR materials share the exact (map + normalMap + roughnessMap) mask.
    // -------------------------------------------------------------------------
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
        }
    ) {
        const ns = params.normalScale ?? 0.72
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
        if (params.emissive !== undefined) {
            cfg.emissive = new T.Color(params.emissive)
            cfg.emissiveIntensity = params.emissiveIntensity ?? 0.4
        }
        return trackMat(new T.MeshStandardMaterial(cfg))
    }

    // Honed dark titanium-slate stone deck (#7c8899, catches crisp architectural shadows & specular)
    const floor = makePBR([floorAlbedo, floorNormal, floorRoughness], {
        color: '#7c8899',
        roughness: 0.46,
        metalness: 0.28,
        normalScale: 0.65
    })

    // Primary orbital bulkhead walls: bright pearl-silver aerospace titanium-aluminum (#bcc7d6)
    const wallCladding = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#bcc7d6',
        roughness: 0.36,
        metalness: 0.62,
        normalScale: 0.75
    })

    // Secondary hull ribs & structural pilasters: satin brushed titanium-silver (#93a2b5)
    const pilasterCladding = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#93a2b5',
        roughness: 0.32,
        metalness: 0.72,
        normalScale: 0.85
    })

    // Structural frames, recessed portal rebates & beams: anodized aerospace gunmetal titanium (#525f70)
    const wallDarkTrim = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#525f70',
        roughness: 0.3,
        metalness: 0.78,
        normalScale: 0.65
    })

    const structuralBeam = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#525f70',
        roughness: 0.3,
        metalness: 0.78,
        normalScale: 0.68
    })

    // Machined satin aerospace aluminum bevel trims (#d4dde8, catches bright 45° rim highlights!)
    const brushedSteel = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#d4dde8',
        roughness: 0.24,
        metalness: 0.84,
        normalScale: 0.42
    })

    // Champagne aerospace titanium-gold accents (#d8b784)
    const brushedBrass = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#d8b784',
        roughness: 0.25,
        metalness: 0.86,
        normalScale: 0.38
    })

    // Anodized gunmetal titanium for plinth skirts & hardware (#4a5667)
    const brushedGunmetal = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#4a5667',
        roughness: 0.32,
        metalness: 0.76,
        normalScale: 0.55
    })

    // Precision aerospace dark-titanium satin cladding (Bay 05 studio)
    const carbonWeave = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#4d596b',
        roughness: 0.3,
        metalness: 0.78,
        normalScale: 0.58
    })

    // Refined warm walnut accent timber (#b5906e — Mytime alcove, benches, corridor acoustic coffers)
    const flutedWood = makePBR([woodAlbedo, woodNormal, woodRoughness], {
        color: '#b5906e',
        roughness: 0.48,
        metalness: 0.04,
        normalScale: 0.72
    })

    // Matte woven slate-stone library welcome carpet (low-gloss, shares PBR map+normal+rough mask)
    const archiveCarpet = makePBR([archiveCarpetTex, floorNormal, floorRoughness], {
        color: '#8f99a8',
        roughness: 0.94,
        metalness: 0.02,
        normalScale: 0.22
    })

    // Matte woven dark museum stanchion tension cord (eliminates harsh specular white highlight line!)
    const matteCord = makePBR([archiveCarpetTex, metalNormal, metalRoughness], {
        color: '#343c47',
        roughness: 0.92,
        metalness: 0.04,
        normalScale: 0.15
    })

    // White-base instanced PBR materials for low draw-call aerospace batching (per-instance color!)
    // Tier 1: Pearl-silver / titanium-silver armor panels & hull ribs
    const hullMetalInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: 0xffffff,
        roughness: 0.34,
        metalness: 0.66,
        normalScale: 0.8
    })

    // Tier 2: Anodized aerospace gunmetal structural frames, beams & recessed shadow rebates
    const darkMetalInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.78,
        normalScale: 0.65
    })

    // Tier 3: Machined satin aerospace aluminum & champagne titanium-gold bevel edge trims
    const brightMetalInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: 0xffffff,
        roughness: 0.24,
        metalness: 0.85,
        normalScale: 0.4
    })

    // Sunlit exterior space-station silver-titanium hull (soft sun bounce emissive, fog: false)
    const orbitalHull = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#bcc9da',
        roughness: 0.34,
        metalness: 0.65,
        normalScale: 0.35,
        fog: false,
        emissive: '#5e7088',
        emissiveIntensity: 0.45
    })

    const orbitalDarkHull = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#78889c',
        roughness: 0.42,
        metalness: 0.64,
        normalScale: 0.35,
        fog: false,
        emissive: '#3f5066',
        emissiveIntensity: 0.38
    })

    const orbitalMetalInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: 0xffffff,
        roughness: 0.36,
        metalness: 0.64,
        normalScale: 0.35,
        fog: false,
        emissive: '#5e7088',
        emissiveIntensity: 0.45
    })

    const orbitalSolarInstanced = makePBR([metalAlbedo, metalNormal, metalRoughness], {
        color: '#346db2',
        roughness: 0.28,
        metalness: 0.66,
        normalScale: 0.28,
        fog: false,
        emissive: '#2d5f9e',
        emissiveIntensity: 0.48
    })

    const orbitalEmissiveInstanced = trackMat(new T.MeshBasicMaterial({ color: 0xffffff, fog: false }))
    const orbitalWindowWarm = trackMat(new T.MeshBasicMaterial({ color: '#f8e6c2', fog: false }))
    const orbitalBeaconAmber = trackMat(new T.MeshBasicMaterial({ color: '#ebb66c', fog: false }))

    const trimInstanced = trackMat(new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: true }))
    const trimWarmWhite = trackMat(new T.MeshBasicMaterial({ color: '#f6f8fc', toneMapped: true }))
    const trimAmber = trackMat(new T.MeshBasicMaterial({ color: '#e6c48c', toneMapped: true }))
    const trimCyan = trackMat(new T.MeshBasicMaterial({ color: '#9cd6ee', toneMapped: true }))

    const hangarDeckDecal = trackMat(new T.MeshBasicMaterial({
        map: hangarStencil,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        toneMapped: true
    }))

    const starshipBlueprint = trackMat(new T.MeshBasicMaterial({
        map: starshipBlueprintTex,
        color: '#e4eef8',
        toneMapped: true
    }))

    const softboxDiffuser = trackMat(new T.MeshBasicMaterial({
        map: softboxDiffuserTex,
        color: '#f7f9fc',
        toneMapped: true
    }))

    function createContactShadowMaterial(opacity = 0.68, rect = false) {
        return trackMat(new T.MeshBasicMaterial({
            map: rect ? contactShadowRectTex : contactShadowTex,
            color: 0x050910,
            transparent: true,
            opacity,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2
        }))
    }

    // -------------------------------------------------------------------------
    // 4. ONLY TWO LIGHTWEIGHT CUSTOM GLSL SHADERS (BOTH ON LAYER 2)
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
                uColor: { value: new T.Color(options.color ?? '#eef4ff') },
                uOpacity: { value: options.opacity ?? 0.044 },
                uEdgePower: { value: options.edgePower ?? 1.9 },
                uSpeed: { value: options.speed ?? 0.2 }
            },
            vertexShader: `
                varying vec2 vUv;
                varying vec3 vNormalView;
                varying vec3 vViewPos;
                void main() {
                    vUv = uv;
                    #ifdef USE_INSTANCING
                        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
                        vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
                    #else
                        vec4 mv = modelViewMatrix * vec4(position, 1.0);
                        vNormalView = normalize(normalMatrix * normal);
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
                void main() {
                    float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), uEdgePower);
                    float fade = smoothstep(1.0, 0.72, vUv.y) * smoothstep(0.0, 0.45, vUv.y);
                    float shimmer = 0.88 + 0.12 * sin(vUv.x * 12.566 + uTime * uSpeed);
                    float alpha = fresnel * fade * shimmer * uOpacity;
                    if (alpha < 0.001) discard;
                    gl_FragColor = vec4(uColor * alpha, alpha);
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
                uDeepColor: { value: new T.Color(options.deepColor ?? '#1b6aa6') },
                uBrightColor: { value: new T.Color(options.brightColor ?? '#7ad8f8') },
                uOpacity: { value: options.opacity ?? 0.24 },
                uScale: { value: options.scale ?? 5.8 },
                uSpeed: { value: options.speed ?? 0.3 }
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
                    vec2 a = p + vec2(sin(p.y * 1.4 + t), cos(p.x * 1.3 - t * 0.8)) * 0.4;
                    vec2 b = mat2(0.8, -0.6, 0.6, 0.8) * p * 1.25
                           + vec2(cos(p.x * 1.6 - t * 0.7), sin(p.y * 1.5 + t * 0.85)) * 0.34;
                    float r1 = pow(clamp(1.0 - abs(sin(a.x * 2.1 + sin(a.y * 1.9 + t * 0.55))), 0.0, 1.0), 3.6);
                    float r2 = pow(clamp(1.0 - abs(sin(b.y * 2.1 + cos(b.x * 1.9 - t * 0.5))), 0.0, 1.0), 3.6);
                    return clamp((r1 + r2) * 0.62 + r1 * r2 * 0.85, 0.0, 1.0);
                }
                void main() {
                    float t = uTime * uSpeed;
                    vec2 p = vUv * uScale;
                    float net = clamp(caustic(p, t) * 0.6 + caustic(p * 1.42 + vec2(2.7, -1.5), -t * 0.74) * 0.56, 0.0, 1.0);
                    float radial = 1.0 - smoothstep(0.32, 0.96, length((vUv - 0.5) * 2.0));
                    float intensity = net * radial * uOpacity;
                    if (intensity < 0.002) discard;
                    vec3 col = mix(uDeepColor, uBrightColor, smoothstep(0.24, 0.88, net));
                    gl_FragColor = vec4(col * intensity, intensity);
                }
            `
        }))
    }

    const orbitalMotes = trackMat(new T.PointsMaterial({
        map: moteSpriteTex,
        color: '#edf4ff',
        size: 0.14,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.36,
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
        hullMetalInstanced,
        darkMetalInstanced,
        brightMetalInstanced,
        trimInstanced,
        orbitalMetalInstanced,
        orbitalSolarInstanced,
        orbitalEmissiveInstanced,
        hangarDeckDecal,
        contactShadow: createContactShadowMaterial(0.68, false),
        contactShadowRect: createContactShadowMaterial(0.64, true),
        starshipBlueprint,
        softboxDiffuser,
        orbitalHull,
        orbitalDarkHull,
        orbitalWindowWarm,
        orbitalBeaconAmber,
        trimWarmWhite,
        trimAmber,
        trimCyan,
        volumetricDaylight: createVolumetricShaftMaterial({ color: '#eef4ff', opacity: 0.044, edgePower: 1.9 }),
        causticsFloor: createCausticsMaterial({ deepColor: '#1b6aa6', brightColor: '#7ad8f8', opacity: 0.24, scale: 5.8 }),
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

    // Binds permanent granite T.Texture instances ONCE before Frame 0.
    // Async WebP arrival ONLY swaps tex.image + tex.needsUpdate = true (ZERO recompile).
    function applyFloorPBR(material: any, repeatX = 20, repeatY = 14) {
        floorAlbedo.repeat.set(repeatX, repeatY)
        floorNormal.repeat.set(repeatX, repeatY)
        floorRoughness.repeat.set(repeatX, repeatY)
        material.map = floorAlbedo
        material.normalMap = floorNormal
        material.roughnessMap = floorRoughness
        material.normalScale = material.normalScale ? material.normalScale.set(0.65, 0.65) : new T.Vector2(0.65, 0.65)
        material.bumpMap = null
        material.roughness = 0.46
        material.metalness = 0.28
        if (material.color?.set) material.color.set('#7c8899')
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
        tick,
        dispose
    }
}
