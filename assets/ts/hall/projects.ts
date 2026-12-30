import { canvasMap } from './render'
import { file } from './resources'
import { fetchCachedBuffer } from './cache'
import { stations } from './plan'
import type { Room } from './architecture'

type Panel = { paint: (fn: (c: CanvasRenderingContext2D, w: number, h: number) => void) => void }
type Activity = { toggle: () => void; tick?: (dt: number) => void; label: () => string; isActive?: () => boolean }

const MONUMENT_IDS = ['news', 'tracking', 'paper', 'ledger', 'photo', 'essay', 'homepage'] as const
const ALL_PROJECT_IDS = ['mytime', ...MONUMENT_IDS] as const
const PLINTH_Y: Record<string, number> = {
    mytime: .26,
    news: .26,
    tracking: .26,
    paper: .26,
    ledger: .26,
    photo: .26,
    essay: .26,
    homepage: .26
}

let cachedProjectAo: any = null

function getProjectAoMap(T: any) {
    if (cachedProjectAo) return cachedProjectAo
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128
    const c = canvas.getContext('2d')!
    const g = c.createRadialGradient(64, 64, 8, 64, 64, 64)
    g.addColorStop(0, 'rgba(6,10,16,0.58)')
    g.addColorStop(0.50, 'rgba(6,10,16,0.34)')
    g.addColorStop(0.80, 'rgba(6,10,16,0.11)')
    g.addColorStop(1, 'rgba(6,10,16,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    cachedProjectAo = tex
    return cachedProjectAo
}

function roundedShape(T: any, hw: number, hh: number, r: number) {
    const cr = Math.max(.002, Math.min(r, hw * .94, hh * .94))
    const s = new T.Shape()
    s.moveTo(-hw + cr, -hh)
    s.lineTo(hw - cr, -hh)
    s.absarc(hw - cr, -hh + cr, cr, -Math.PI / 2, 0, false)
    s.lineTo(hw, hh - cr)
    s.absarc(hw - cr, hh - cr, cr, 0, Math.PI / 2, false)
    s.lineTo(-hw + cr, hh)
    s.absarc(-hw + cr, hh - cr, cr, Math.PI / 2, Math.PI, false)
    s.lineTo(-hw, -hh + cr)
    s.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false)
    return s
}

const geoCaches = new WeakMap<any, { box: Map<string, any>; slab: Map<string, any>; lathe: Map<string, any> }>()
function getGeoCache(T: any) {
    let c = geoCaches.get(T)
    if (!c) {
        c = { box: new Map(), slab: new Map(), lathe: new Map() }
        geoCaches.set(T, c)
    }
    return c
}

function buildBevelBoxGeo(T: any, w: number, h: number, d: number, r: number, bevel: number, segs = 2) {
    const bs = Math.min(bevel, w * .22, h * .22)
    const bt = Math.min(bevel, d * .36)
    const hw = Math.max(.004, w * .5 - bs)
    const hh = Math.max(.004, h * .5 - bs)
    const dep = Math.max(.004, d - 2 * bt)
    const geo = new T.ExtrudeGeometry(roundedShape(T, hw, hh, Math.max(.002, r - bs)), {
        depth: dep, bevelEnabled: true, bevelThickness: bt, bevelSize: bs,
        bevelSegments: segs, curveSegments: 10
    })
    geo.translate(0, 0, -dep * .5)
    geo.computeVertexNormals()
    return geo
}

function bevelBoxGeo(T: any, w: number, h: number, d: number, r: number, bevel: number, segs = 2) {
    const cache = getGeoCache(T).box
    const key = `${w.toFixed(4)}_${h.toFixed(4)}_${d.toFixed(4)}_${r.toFixed(4)}_${bevel.toFixed(4)}_${segs}`
    let geo = cache.get(key)
    if (!geo) {
        geo = buildBevelBoxGeo(T, w, h, d, r, bevel, segs)
        cache.set(key, geo)
    }
    return geo
}

function bevelSlabGeo(T: any, w: number, h: number, d: number, r: number, bevel: number, segs = 2) {
    const cache = getGeoCache(T).slab
    const key = `${w.toFixed(4)}_${h.toFixed(4)}_${d.toFixed(4)}_${r.toFixed(4)}_${bevel.toFixed(4)}_${segs}`
    let geo = cache.get(key)
    if (!geo) {
        geo = buildBevelBoxGeo(T, w, d, h, r, bevel, segs)
        geo.rotateX(-Math.PI / 2)
        cache.set(key, geo)
    }
    return geo
}

function latheGeo(T: any, profile: [number, number][], segs = 48, rotX = 0) {
    const cache = getGeoCache(T).lathe
    const key = profile.map(([r, y]) => `${r.toFixed(4)},${y.toFixed(4)}`).join(';') + `|${segs}|${rotX.toFixed(4)}`
    let geo = cache.get(key)
    if (!geo) {
        const pts = profile.map(([r, y]) => new T.Vector2(r, y))
        geo = new T.LatheGeometry(pts, segs)
        if (rotX) geo.rotateX(rotX)
        geo.computeVertexNormals()
        cache.set(key, geo)
    }
    return geo
}

export function projectWing(
    T: any,
    scene: any,
    _kit: any,
    rooms: Room[],
    loader?: any,
    base?: URL,
    _needShadow?: () => void,
    needSpotShadow?: () => void
) {
    const builders = new Map<string, () => Activity>()
    const built = new Set<string>()
    const realActivities: Record<string, Activity> = {}
    const activities: Record<string, Activity> = {}
    const exhibits: Record<string, any> = {}
    const boxGeometry = new T.BoxGeometry()
    const disc = new T.CylinderGeometry(1, 1, 1, 48)
    const bevelDisc = new T.CylinderGeometry(.93, 1, 1, 48)
    const plane = new T.PlaneGeometry()
    const sphere = new T.SphereGeometry(1, 24, 16)
    const torusCache = new Map<string, any>()
    const circleCache = new Map<string, any>()
    let aoMat: any = null
    const getAoMat = () => aoMat || (aoMat = new T.MeshBasicMaterial({
        map: getProjectAoMap(T), transparent: true, depthWrite: false, toneMapped: true
    }))
    const triggerSpotShadow = () => (needSpotShadow ?? scene.userData?.hallLights?.needSpotShadow)?.()

    // Luxury ArchViz PBR palette (clearcoat reserved for bright chrome/brass/silver/glass; dark & matte use fast MeshStandardMaterial)
    const PhysMat = T.MeshPhysicalMaterial || T.MeshStandardMaterial
    const mat = (color: string, roughness: number, metalness: number, clearcoat = 0, clearcoatRoughness = .14, envMapIntensity = 1.38) =>
        clearcoat > 0 && PhysMat === T.MeshPhysicalMaterial
            ? new PhysMat({ color, roughness, metalness, clearcoat, clearcoatRoughness, envMapIntensity })
            : new T.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity })
    const glowMat = (color: string) => new T.MeshBasicMaterial({ color, toneMapped: true })
    const mutedAccent = (hex: string) => {
        const c = new T.Color(hex).lerp(new T.Color('#d2b488'), .42)
        return new T.MeshBasicMaterial({ color: c, toneMapped: true })
    }

    const pearlTi = mat('#4e5b6e', .26, .78, 0, .18, 1.38)
    const gunmetal = mat('#273040', .24, .84, 0, .20, 1.34)
    const dark = mat('#18202c', .34, .70, 0, .24, 1.18)
    const silver = mat('#d0dae6', .17, .93, .50, .11, 1.50)
    const leicaSilver = silver
    const chrome = mat('#ebf2fa', .10, .98, .72, .06, 1.72)
    const brass = mat('#ecc582', .15, .96, .60, .10, 1.60)
    const gold = brass
    const walnut = mat('#7e5638', .34, .05, 0, .20, 1.24)
    const deepWalnut = mat('#4c3220', .32, .06, 0, .18, 1.26)
    const basalt = mat('#1b232e', .56, .16, 0, .28, 1.12)
    const alcoveDark = mat('#1a2230', .40, .58, 0, .26, 1.10)
    const alcoveWalnut = walnut

    const matteGlass = new PhysMat({
        color: '#d4ecff', roughness: .05, metalness: .16,
        clearcoat: 1.0, clearcoatRoughness: .04, reflectivity: 1.0,
        transparent: true, opacity: .12, envMapIntensity: 2.0, depthWrite: false
    })

    const warmWhite = glowMat('#f0e7d8')
    const amber = glowMat('#e4b872')
    const cyanGlow = glowMat('#78d8ee')
    const mint = glowMat('#86cfb8')
    const warmCove = glowMat('#d4aa72')

    const half = Math.PI / 2
    const turn = 4 * half
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const clamp = (t: number) => Math.min(1, Math.max(0, t))
    const ease = (t: number) => {
        const c = clamp(t)
        return c * c * (3 - 2 * c)
    }
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t

    const group = (parent: any, x = 0, y = 0, z = 0) => {
        const g = new T.Group()
        g.position.set(x, y, z)
        parent.add(g)
        return g
    }
    const mesh = (parent: any, g: any, m: any, x: number, y: number, z: number, w = 1, h = 1, d = 1, cast = false) => {
        const o = new T.Mesh(g, m)
        o.position.set(x, y, z)
        o.scale.set(w, h, d)
        o.castShadow = cast
        o.receiveShadow = !!m.isMeshStandardMaterial
        parent.add(o)
        return o
    }
    const box = (p: any, m: any, x: number, y: number, z: number, w: number, h: number, d: number, cast = false) =>
        mesh(p, boxGeometry, m, x, y, z, w, h, d, cast)
    const cylinder = (p: any, m: any, x: number, y: number, z: number, r: number, h: number, cast = false) =>
        mesh(p, disc, m, x, y, z, r, h, r, cast)
    const bevelCylinder = (p: any, m: any, x: number, y: number, z: number, r: number, h: number, cast = false) =>
        mesh(p, bevelDisc, m, x, y, z, r, h, r, cast)
    const dial = (p: any, m: any, x: number, y: number, z: number, r: number, h: number) => {
        const o = cylinder(p, m, x, y, z, r, h)
        o.rotation.x = half
        return o
    }
    const ring = (p: any, m: any, x: number, y: number, z: number, r: number, t: number, segs = 72) => {
        const key = `${r.toFixed(4)}_${t.toFixed(4)}_${segs}`
        let geo = torusCache.get(key)
        if (!geo) {
            geo = new T.TorusGeometry(r, t, 12, segs)
            torusCache.set(key, geo)
        }
        return mesh(p, geo, m, x, y, z)
    }
    const circleGeo = (radius: number, segs = 48) => {
        const key = `${radius.toFixed(4)}_${segs}`
        let geo = circleCache.get(key)
        if (!geo) {
            geo = new T.CircleGeometry(radius, segs)
            circleCache.set(key, geo)
        }
        return geo
    }
    const orb = (p: any, m: any, x: number, y: number, z: number, r: number) =>
        mesh(p, sphere, m, x, y, z, r, r, r)

    const material = (texture: any, toneMapped = true) =>
        new T.MeshBasicMaterial({ map: texture, toneMapped })

    function screen(p: any, x: number, y: number, z: number, w: number, h: number, res = 512, toneMapped = true): Panel {
        const map = canvasMap(T, res, Math.max(64, Math.round(res * h / w)), () => { })
        const c = map.image.getContext('2d')!
        const o = mesh(p, plane, material(map, toneMapped), x, y, z, w, h, 1)
        o.userData.dynamic = true
        return {
            paint(fn) {
                c.save()
                c.clearRect(0, 0, c.canvas.width, c.canvas.height)
                fn(c, c.canvas.width, c.canvas.height)
                c.restore()
                map.needsUpdate = true
            }
        }
    }

    function text(c: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string, max: number) {
        c.fillStyle = color
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.font = 'bold ' + size + 'px "Segoe UI","Microsoft YaHei",sans-serif'
        c.fillText(value, x, y, max)
    }

    function label(panel: Panel, value: string, color: string, bg = '#121a25') {
        panel.paint((c, w, h) => {
            c.fillStyle = bg
            c.fillRect(0, 0, w, h)
            c.strokeStyle = 'rgba(214,180,130,0.38)'
            c.lineWidth = Math.max(2, h * .04)
            c.strokeRect(3, 3, w - 6, h - 6)
            text(c, value, w / 2, h * .52, h * .54, color, w * .90)
        })
    }

    // Grounded contact AO helper (anchors Blender GLB sculptures cleanly onto plinth & deck)
    function addGroundAo(p: any, plinthRadius: number, deckRadius: number, plinthY = .26) {
        const matAo = getAoMat()
        const inner = new T.Mesh(circleGeo(plinthRadius, 48), matAo)
        inner.rotation.x = -half
        inner.position.y = .006
        inner.renderOrder = 1
        p.add(inner)
        const outer = new T.Mesh(circleGeo(deckRadius, 48), matAo)
        outer.rotation.x = -half
        outer.position.y = -plinthY + .008
        outer.renderOrder = 1
        p.add(outer)
    }

    // Precision angled architectural lectern plaque (low profile, sits at plinth front rim without blocking GLB!)
    function lecternConsole(
        p: any,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        res = 768,
        frameMat: any = gunmetal,
        trimMat: any = brass
    ): Panel {
        const holder = group(p, x, y, z)
        // Slim stepped foot anchored cleanly down to y = 0 on the plinth deck
        const footH = Math.max(.08, y - .06)
        mesh(holder, bevelBoxGeo(T, Math.min(.22, w * .22), footH, .12, .025, .009, 2), dark, 0, -y + footH * .5, -.05, 1, 1, 1, false)
        mesh(holder, bevelSlabGeo(T, Math.min(.38, w * .38), .036, .22, .04, .008, 2), frameMat, 0, -y + .018, -.05)
        const tilt = group(holder, 0, 0, 0)
        tilt.rotation.x = -.34
        mesh(tilt, bevelBoxGeo(T, w + .11, h + .09, .048, .036, .012, 2), leicaSilver, 0, 0, -.008, 1, 1, 1, false)
        mesh(tilt, bevelBoxGeo(T, w + .06, h + .05, .072, .030, .010, 2), frameMat, 0, 0, 0)
        box(tilt, trimMat, 0, (h + .09) * .5, .024, w * .84, .012, .014)
        return screen(tilt, 0, 0, .042, w, h, res, true)
    }

    // Lazy + Cache-API-backed mount for Blender museum-grade centerpiece GLB sculptures (models/hall/props/exhibit-*.glb).
    // Never competes with the main opening exhibit on first paint; loads immediately on approach, jump, or idle warm-up.
    type PropJob = { load: (priority?: 'high' | 'low') => Promise<void>; started: boolean; done: boolean }
    const propJobs = new Map<string, PropJob>()
    const prefetchedProps = new Set<string>()
    const highPriorityProps = new Set<string>()

    function mountProp(id: string, parent: any, onReady?: (model: any) => void, scale = 1) {
        if (!loader || !base) return
        let pending: Promise<void> | null = null
        const job: PropJob = {
            started: false,
            done: false,
            load(priority: 'high' | 'low' = 'high') {
                if (priority !== 'low') highPriorityProps.add(id)
                if (job.done) return Promise.resolve()
                if (pending) return pending
                job.started = true
                prefetchedProps.add(id)
                const url = file(base, 'models/hall/props/exhibit-' + id + '.glb')
                pending = fetchCachedBuffer(url, { priority })
                    .then(buf => loader.parseAsync(buf, ''))
                    .then(async ({ scene: model }: any) => {
                        if (scale !== 1) model.scale.setScalar(scale)
                        model.updateMatrixWorld(true)
                        const bounds = new T.Box3().setFromObject(model, true)
                        if (!bounds.isEmpty() && Number.isFinite(bounds.min.y)) {
                            model.position.y -= bounds.min.y
                        }
                        model.userData.exhibitId = id
                        model.userData.dynamic = true
                        model.traverse((m: any) => {
                            if (!m.isMesh) return
                            m.userData.exhibitId = id
                            const mats = Array.isArray(m.material) ? m.material : [m.material]
                            const isTranslucentGlass = mats.length > 0 && mats.every((mt: any) => mt && mt.transparent && mt.opacity < .5)
                            m.castShadow = !isTranslucentGlass
                            m.receiveShadow = true
                            for (const mt of mats) {
                                if (!mt) continue
                                mt.envMapIntensity = Math.max(mt.envMapIntensity || 1, 1.44)
                                if ('clearcoat' in mt) {
                                    mt.clearcoat = Math.max(mt.clearcoat || 0, .52)
                                    mt.clearcoatRoughness = Math.min(mt.clearcoatRoughness ?? .2, .14)
                                }
                            }
                        })
                        const precompile = scene.userData?.precompile
                        if (!highPriorityProps.has(id) && typeof precompile === 'function') await precompile(model)
                        parent.add(model)
                        onReady?.(model)
                        job.done = true
                        const exhibitRoot = exhibits[id] || parent
                        if (exhibitRoot !== parent) {
                            // Bump exhibitRoot.children.length so world.ts raycast Box3 broadphase refreshes for nested GLB props (e.g. photo cameraPivot).
                            const marker = new T.Object3D()
                            marker.visible = false
                            exhibitRoot.add(marker)
                        }
                        if (exhibitRoot.visible && parent.visible) {
                            model.userData.needsShadowBake = false
                            triggerSpotShadow()
                        } else {
                            model.userData.needsShadowBake = true
                            exhibitRoot.userData.needsShadowBake = true
                        }
                    })
                    .catch((err: unknown) => {
                        job.started = false
                        console.error('无法加载展厅雕塑模型', id, err)
                    })
                    .finally(() => {
                        pending = null
                    })
                return pending
            }
        }
        propJobs.set(id, job)
    }

    function ensureBuilt(id: string): boolean {
        if (built.has(id)) return true
        const build = builders.get(id)
        if (!build) return false
        built.add(id)
        realActivities[id] = build()
        return true
    }

    function ensureProp(id: string, priority: 'high' | 'low' = 'high') {
        if (builders.has(id)) ensureBuilt(id)
        const job = propJobs.get(id)
        return job ? job.load(priority) : Promise.resolve()
    }

    function preloadNextProp(): Promise<boolean> {
        for (const id of MONUMENT_IDS) {
            const job = propJobs.get(id)
            if (job) {
                if (!job.started && !job.done) {
                    return job.load('low').then(() => true)
                }
                continue
            }
            if (!prefetchedProps.has(id) && loader && base) {
                prefetchedProps.add(id)
                const url = file(base, 'models/hall/props/exhibit-' + id + '.glb')
                return fetchCachedBuffer(url, { priority: 'low' }).then(() => true, () => true)
            }
        }
        return Promise.resolve(false)
    }

    function setup(id: string, fn: (p: any, light: any, color: string) => Activity) {
        const s = stations[id]
        const room = rooms.find(r => r.id === id)
        if (!s || !room) return
        const py = PLINTH_Y[id] ?? .26
        builders.set(id, () => {
            const parent = group(scene, s.x, py, s.z)
            parent.userData.exhibitId = id
            parent.visible = false
            exhibits[id] = parent
            if (id === 'mytime') {
                parent.rotation.y = .41
            } else if (s.arrival) {
                // Exact alignment with plan.ts arrival direction: 0 (+Z south) or Math.PI (-Z north)
                parent.rotation.y = Math.atan2(s.arrival[0] - s.x, s.arrival[1] - s.z)
            }
            const act = fn(parent, mutedAccent(room.accent), room.accent)
            batch(parent)
            return act
        })
        activities[id] = {
            label: () => realActivities[id] ? realActivities[id].label() : room.action,
            toggle() {
                ensureBuilt(id)
                realActivities[id]?.toggle()
            },
            tick(dt: number) {
                realActivities[id]?.tick?.(dt)
            },
            isActive: () => !!realActivities[id]?.isActive?.()
        }
    }

    function switcher(id: string, active: string, draw: (u: number) => void, seconds = .95, onIdle?: (dt: number, u: number) => void): Activity {
        let on = false, pos = 0
        draw(0)
        return {
            label: () => on ? active : (rooms.find(r => r.id === id)?.action || ''),
            toggle() { on = !on; if (reduced) { pos = Number(on); draw(pos) } },
            isActive: () => pos !== Number(on) || (!!onIdle && !reduced),
            tick(dt) {
                if (pos !== Number(on)) {
                    pos = clamp(pos + (on ? dt : -dt) / seconds)
                    draw(ease(pos))
                }
                onIdle?.(dt, ease(pos))
            }
        }
    }

    // =========================================================================
    // 07 MYTIME · 专注工作台（保持旗舰级天文钟雕塑 + 湖畔天文台壁龛）
    // =========================================================================
    let mytimeAlcove: any = null
    function buildMytimeAlcove() {
        const alcove = group(scene, 0, 0, 0)

        const nwCenterX = -13.62, nwWidth = 2.68, nwZ = .90
        mesh(alcove, bevelBoxGeo(T, nwWidth, 4.36, .14, .04, .018, 2), alcoveDark, nwCenterX, 2.18, nwZ)
        box(alcove, alcoveWalnut, nwCenterX, .34, nwZ + .075, nwWidth + .04, .68, .05)
        box(alcove, brass, nwCenterX, .685, nwZ + .092, nwWidth + .04, .036, .048)
        box(alcove, warmCove, nwCenterX, .655, nwZ + .088, nwWidth - .24, .014, .014)
        mesh(alcove, bevelBoxGeo(T, nwWidth + .06, .28, .16, .03, .016, 2), gunmetal, nwCenterX, 4.22, nwZ + .06)
        box(alcove, brass, nwCenterX, 4.09, nwZ + .092, nwWidth + .04, .032, .05)
        box(alcove, warmCove, nwCenterX, 4.065, nwZ + .082, nwWidth - .24, .016, .016)
        for (let i = 0; i < 4; i++) {
            const rxL = nwCenterX - 1.24 + i * .09
            const rxR = nwCenterX + 1.24 - i * .09
            box(alcove, i % 2 === 0 ? brass : alcoveWalnut, rxL, 2.38, nwZ + .088, .034, 3.36, .045)
            box(alcove, i % 2 === 0 ? brass : alcoveWalnut, rxR, 2.38, nwZ + .088, .034, 3.36, .045)
        }
        mesh(alcove, bevelBoxGeo(T, 1.92, 2.78, .055, .05, .018, 2), gunmetal, nwCenterX, 2.40, nwZ + .072)
        const mural = screen(alcove, nwCenterX, 2.40, nwZ + .104, 1.78, 2.64, 768, true)
        mural.paint((c, w, h) => {
            const sky = c.createLinearGradient(0, 0, 0, h * .66)
            sky.addColorStop(0, '#0a111f')
            sky.addColorStop(.45, '#162238')
            sky.addColorStop(.82, '#2a3752')
            sky.addColorStop(1, '#644d4c')
            c.fillStyle = sky
            c.fillRect(0, 0, w, h * .66)
            const dusk = c.createRadialGradient(w * .52, h * .64, w * .04, w * .52, h * .64, w * .52)
            dusk.addColorStop(0, 'rgba(232,168,104,0.44)')
            dusk.addColorStop(.45, 'rgba(178,124,96,0.18)')
            dusk.addColorStop(1, 'rgba(18,26,42,0)')
            c.fillStyle = dusk
            c.fillRect(0, h * .22, w, h * .46)
            let s = 771
            const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
            for (let i = 0; i < 90; i++) {
                const sx = rnd() * w, sy = rnd() * h * .46
                const a = .20 + rnd() * .52
                c.fillStyle = i % 5 === 0 ? `rgba(255,224,180,${a})` : `rgba(216,228,246,${a})`
                c.beginPath(); c.arc(sx, sy, .8 + rnd() * 1.4, 0, turn); c.fill()
            }
            c.strokeStyle = 'rgba(220,196,156,0.20)'
            c.lineWidth = 1.5
            c.beginPath(); c.arc(w * .5, h * .42, w * .34, Math.PI * 1.12, Math.PI * 1.88); c.stroke()
            c.fillStyle = '#0d1422'
            c.beginPath()
            c.moveTo(0, h * .66)
            c.lineTo(w * .14, h * .57); c.lineTo(w * .31, h * .61); c.lineTo(w * .48, h * .55)
            c.lineTo(w * .66, h * .59); c.lineTo(w * .85, h * .54); c.lineTo(w, h * .60)
            c.lineTo(w, h * .67); c.lineTo(0, h * .67); c.closePath(); c.fill()
            c.fillStyle = '#182236'
            c.beginPath(); c.arc(w * .50, h * .565, w * .085, Math.PI, 0); c.fill()
            c.fillRect(w * .40, h * .565, w * .20, h * .05)
            c.strokeStyle = 'rgba(232,182,114,0.48)'; c.lineWidth = 2
            c.beginPath(); c.arc(w * .50, h * .565, w * .085, Math.PI * 1.15, Math.PI * 1.85); c.stroke()
            const lake = c.createLinearGradient(0, h * .66, 0, h)
            lake.addColorStop(0, '#162134')
            lake.addColorStop(.35, '#0e1626')
            lake.addColorStop(1, '#090e18')
            c.fillStyle = lake
            c.fillRect(0, h * .66, w, h * .34)
            for (let i = 0; i < 24; i++) {
                const ry = h * (.68 + i * .011)
                const rw = w * (.26 - i * .008)
                c.fillStyle = `rgba(226,168,104,${Math.max(.02, .22 - i * .008)})`
                c.fillRect(w * .52 - rw / 2 + Math.sin(i * 1.9) * 8, ry, rw, 2.2)
            }
            c.fillStyle = 'rgba(12,17,26,0.82)'
            c.fillRect(w * .07, h * .77, w * .86, h * .17)
            c.strokeStyle = 'rgba(216,170,104,0.46)'
            c.lineWidth = 2
            c.strokeRect(w * .07, h * .77, w * .86, h * .17)
            text(c, '07   /   MYTIME   FOCUS   LAB', w * .5, h * .825, w * .042, '#cfd6f0', w * .78)
            text(c, '湖畔天文台 · 五分钟破冰与着陆卡', w * .5, h * .89, w * .038, '#ecc894', w * .80)
        })

        mesh(alcove, bevelBoxGeo(T, .74, 4.36, .20, .03, .016, 2), gunmetal, -15.24, 2.18, .86)
        box(alcove, brass, -14.84, 2.18, .96, .048, 4.30, .048)

        const wCenter = -15.25, wDepth = .74, wFront = -14.88
        box(alcove, alcoveWalnut, wCenter, .34, 6.80, wDepth, .68, 12.02)
        box(alcove, brass, wFront + .018, .685, 6.80, .055, .036, 12.02)
        box(alcove, warmCove, wFront + .016, .655, 6.80, .014, .014, 11.66)
        box(alcove, gunmetal, wCenter, 4.22, 6.80, wDepth + .02, .28, 12.02)
        box(alcove, brass, wFront + .022, 4.09, 6.80, .058, .032, 12.02)
        box(alcove, warmCove, wFront + .016, 4.065, 6.80, .016, .014, 11.66)
        const pierGeo = bevelBoxGeo(T, wDepth, 4.36, .24, .03, .016, 2)
        for (const pz of [4.61, 8.56, 12.64]) {
            mesh(alcove, pierGeo, gunmetal, wCenter, 2.18, pz)
            box(alcove, alcoveWalnut, wFront + .012, 2.38, pz, .03, 3.36, .18)
            for (const dz of [-.06, 0, .06]) {
                box(alcove, dz === 0 ? brass : alcoveWalnut, wFront + .036, 2.38, pz + dz, .032, 3.34, .026)
            }
        }
        batch(alcove)
        return alcove
    }

    setup('mytime', (p, light, color) => {
        if (!mytimeAlcove) mytimeAlcove = buildMytimeAlcove()
        addGroundAo(p, 1.62, 2.48, PLINTH_Y.mytime)
        const myBaseGeo = latheGeo(T, [
            [1.36, 0], [1.36, .035], [1.28, .12], [1.22, .14], [1.22, .21],
            [1.16, .24], [1.14, .34], [1.08, .365], [0, .365]
        ], 56)
        mesh(p, myBaseGeo, pearlTi, 0, 0, 0, 1, 1, 1, true)
        mesh(p, latheGeo(T, [[1.25, .19], [1.25, .235], [1.20, .25], [1.16, .25], [1.16, .19]], 56), brass, 0, 0, 0)
        bevelCylinder(p, walnut, 0, .30, 0, 1.13, .09)
        ring(p, brass, 0, .356, 0, 1.11, .018).rotation.x = half
        mesh(p, bevelSlabGeo(T, .78, .095, .25, .045, .016, 2), gunmetal, 0, .37, 1.06)
        mesh(p, bevelSlabGeo(T, .72, .018, .20, .03, .005, 1), brass, 0, .422, 1.06)

        const trunnionArmGeo = bevelBoxGeo(T, .18, 1.58, .35, .045, .020, 2)
        const trunnionCapGeo = bevelBoxGeo(T, .135, .92, .38, .035, .016, 2)
        const yokeGeo = bevelBoxGeo(T, .34, .29, .29, .05, .022, 2)
        const crownGeo = latheGeo(T, [
            [0, -.05], [.085, -.05], [.115, -.028], [.115, .028], [.085, .05], [0, .05]
        ], 32)
        for (const side of [-1, 1]) {
            const foot = group(p, side * 1.24, 1.0, 0)
            mesh(foot, trunnionArmGeo, pearlTi, 0, 0, 0, 1, 1, 1, true).rotation.z = -side * .285
            mesh(foot, trunnionCapGeo, gunmetal, side * .105, .32, 0).rotation.z = -side * .285
            box(foot, brass, -side * .096, .04, 0, .022, 1.32, .08).rotation.z = -side * .285
            mesh(p, yokeGeo, brass, side * 1.43, 1.74, 0, 1, 1, 1, true)
            box(p, gunmetal, side * 1.43, 1.74, 0, .24, .31, .31)
            dial(p, leicaSilver, side * 1.43, 1.74, .165, .135, .12)
            dial(p, leicaSilver, side * 1.43, 1.74, -.165, .135, .12)
            const crown = mesh(p, crownGeo, chrome, side * 1.64, 1.74, 0)
            crown.rotation.z = half
        }

        const core = group(p, 0, 1.74, 0)
        const caseGeo = latheGeo(T, [
            [1.26, -.22], [1.34, -.17], [1.34, .17], [1.26, .22]
        ], 64, half)
        mesh(core, caseGeo, gunmetal, 0, 0, 0, 1, 1, 1, true)
        ring(core, brass, 0, 0, 0, 1.358, .064)

        const domeGeo = new T.SphereGeometry(6.2, 48, 20, 0, turn, 0, .203)
        const domeMat = new PhysMat({
            color: '#e8f2fc', roughness: .03, metalness: .16,
            clearcoat: 1.0, clearcoatRoughness: .03, reflectivity: 1.0,
            transparent: true, opacity: .14, envMapIntensity: 2.15, depthWrite: false
        })

        // Single shared 1024x1024 CanvasTexture + CircleGeometry for both front & back clock faces
        const sharedDialMap = canvasMap(T, 1024, 1024, () => { })
        const sharedDialCtx = sharedDialMap.image.getContext('2d')!
        const sharedDialMat = new T.MeshBasicMaterial({ map: sharedDialMap, toneMapped: true })
        const sharedDialGeo = circleGeo(1.235, 72)
        const dialDisplay: Panel = {
            paint(fn) {
                sharedDialCtx.save()
                sharedDialCtx.clearRect(0, 0, 1024, 1024)
                fn(sharedDialCtx, 1024, 1024)
                sharedDialCtx.restore()
                sharedDialMap.needsUpdate = true
            }
        }

        const arms: any[] = []
        for (const side of [-1, 1]) {
            const face = group(core)
            face.rotation.y = side > 0 ? 0 : Math.PI
            dial(face, alcoveDark, 0, 0, .212, 1.29, .062)
            ring(face, leicaSilver, 0, 0, .272, 1.272, .062)
            ring(face, brass, 0, 0, .258, 1.225, .014)
            const dialFace = new T.Mesh(sharedDialGeo, sharedDialMat)
            dialFace.position.set(0, 0, .252)
            dialFace.userData.dynamic = true
            face.add(dialFace)
            for (let i = 0; i < 60; i++) {
                const a = i * turn / 60
                const major = i % 5 === 0
                box(
                    face,
                    major ? gold : silver,
                    Math.sin(a) * 1.128,
                    Math.cos(a) * 1.128,
                    .264,
                    major ? .036 : .014,
                    major ? .152 : .066,
                    major ? .022 : .014
                ).rotation.z = -a
                if (major) {
                    box(
                        face,
                        i % 15 === 0 ? amber : light,
                        Math.sin(a) * 1.032,
                        Math.cos(a) * 1.032,
                        .269,
                        .022,
                        .036,
                        .01
                    ).rotation.z = -a
                }
            }
            const hand = group(face, 0, 0, .278)
            arms.push(hand)
            orb(hand, amber, 0, 1.132, 0, .044)
            box(hand, gold, 0, 1.028, 0, .026, .28, .022)
            const crystal = new T.Mesh(domeGeo, domeMat)
            crystal.rotation.x = half
            crystal.position.set(0, 0, -5.763)
            crystal.renderOrder = 3
            face.add(crystal)
        }

        let elapsed = 0, stage: 'ready' | 'running' | 'landed' = 'ready', previous = ''
        function draw() {
            const left = Math.ceil(Math.max(0, 300 - elapsed * 20))
            const clock = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0')
            const progress = clamp(elapsed / 15)
            for (const hand of arms) hand.rotation.z = -turn * progress
            const stamp = stage + clock + (stage === 'running' ? Math.floor(progress * 60) : '')
            if (previous === stamp) return
            previous = stamp
            dialDisplay.paint((c, w, h) => {
                    const cx = w * .5, cy = h * .5, R = w * .5
                    const bg = c.createRadialGradient(cx, cy * .94, R * .06, cx, cy, R)
                    bg.addColorStop(0, '#101826')
                    bg.addColorStop(.58, '#0b111c')
                    bg.addColorStop(.88, '#080c14')
                    bg.addColorStop(1, '#060a10')
                    c.fillStyle = bg
                    c.fillRect(0, 0, w, h)

                    const dusk = c.createRadialGradient(cx, cy + R * .54, R * .05, cx, cy + R * .54, R * .58)
                    dusk.addColorStop(0, stage === 'landed' ? 'rgba(130,220,194,0.18)' : 'rgba(222,162,100,0.16)')
                    dusk.addColorStop(.55, 'rgba(154,168,220,0.06)')
                    dusk.addColorStop(1, 'rgba(8,12,20,0)')
                    c.fillStyle = dusk
                    c.fillRect(0, 0, w, h)

                    c.strokeStyle = 'rgba(218,194,152,0.18)'
                    c.lineWidth = 2
                    c.beginPath(); c.arc(cx, cy, R * .79, 0, turn); c.stroke()
                    c.strokeStyle = 'rgba(218,194,152,0.09)'
                    c.lineWidth = 1.5
                    c.beginPath(); c.arc(cx, cy, R * .66, 0, turn); c.stroke()

                    const done = stage === 'landed'
                    if (progress > .002) {
                        c.strokeStyle = done ? '#8be4ca' : '#e8b66e'
                        c.lineWidth = 7
                        c.lineCap = 'round'
                        c.beginPath()
                        c.arc(cx, cy, R * .79, -half, -half + turn * progress)
                        c.stroke()
                    }

                    c.strokeStyle = 'rgba(216,176,116,0.30)'
                    c.lineWidth = 1.6
                    c.beginPath()
                    c.moveTo(cx - R * .34, cy - R * .25); c.lineTo(cx + R * .34, cy - R * .25)
                    c.moveTo(cx - R * .34, cy + R * .24); c.lineTo(cx + R * .34, cy + R * .24)
                    c.stroke()

                    text(c, done ? 'MYTIME   ·   着陆卡' : 'MYTIME   ·   CTDP', cx, cy - R * .34, 34, color, w * .58)
                    text(c, done ? '第 6 页 · 表 2' : clock, cx, cy + R * .01, done ? 82 : 162, '#f6f3eb', w * .72)
                    text(
                        c,
                        done ? '下次核对最后两行' : stage === 'ready' ? '五分钟破冰' : '翻到报告的第六页',
                        cx,
                        cy + R * .35,
                        36,
                        done ? '#96ebd2' : '#f0c07c',
                        w * .62
                    )
                })
        }
        draw()
        return {
            label: () => stage === 'running' ? '结束本轮' : stage === 'landed' ? '再试一次' : '试一次五分钟破冰',
            toggle() { elapsed = stage === 'running' ? 15 : 0; stage = elapsed ? 'landed' : 'running'; draw() },
            isActive: () => stage === 'running',
            tick(dt) { if (stage === 'running') { elapsed = Math.min(15, elapsed + dt); if (elapsed >= 15) stage = 'landed'; draw() } }
        }
    })

    // =========================================================================
    // 08 NEWS · 热点瞭望（Hot Hits）
    // Blender 精工主体：exhibit-news.glb（多轴黄铜经纬仪与立体浮雕地球仪，H=2.657m）
    // 实时动态交互层：跨洲金色细轨迹弧 + 微型脉冲信号点 + 纤细扫描环 + 低矮前置情报台
    // =========================================================================
    setup('news', (p, _light, accentHex) => {
        addGroundAo(p, 1.38, 2.30, PLINTH_Y.news)
        let reliefGlobe: any = null
        mountProp('news', p, model => {
            reliefGlobe = model.getObjectByName('News_ReliefGlobe') || null
        })

        // 严格对齐 exhibit-news.glb 球心 (0, 1.44, 0), 球半径 0.43m, 外子午环半径 ~0.82m
        const globeY = 1.44
        const orbitOverlay = group(p, 0, globeY, 0)
        const trackPath = new T.CatmullRomCurve3([
            new T.Vector3(-.46, .16, .20),
            new T.Vector3(-.22, .42, .44),
            new T.Vector3(.16, .34, .50),
            new T.Vector3(.44, .18, .24)
        ])
        const arcMat = new T.MeshBasicMaterial({ color: '#e8bc74', transparent: true, opacity: .82, toneMapped: true })
        mesh(orbitOverlay, new T.TubeGeometry(trackPath, 48, .007, 8, false), arcMat, 0, 0, 0)

        // 使用独立精确半径几何体（0.024m），永不覆写 unit-sphere 缩放，彻底根除巨球 bug！
        const pulseNode = group(orbitOverlay)
        const pulseCore = new T.Mesh(new T.SphereGeometry(.024, 16, 12), warmWhite)
        pulseCore.userData.dynamic = true
        pulseNode.add(pulseCore)
        const pulseRing = ring(pulseNode, cyanGlow, 0, 0, 0, .048, .0045, 32)
        pulseRing.userData.dynamic = true
        const vPulse = new T.Vector3()

        // 纤细透明青蓝扫描环（绕外子午环外侧微幅扫掠，零遮挡）
        const scanRingMat = new T.MeshBasicMaterial({
            color: '#6fe7f7', transparent: true, opacity: .28, depthWrite: false, toneMapped: true
        })
        const scanRing = group(p, 0, globeY, 0)
        ring(scanRing, scanRingMat, 0, 0, 0, .86, .006, 72).rotation.x = half

        // 低矮前置暗色情报控制台（z = +1.18m, y = 0.46m，零遮挡球体与底部 HUD）
        const desk = lecternConsole(p, 0, .46, 1.18, 1.38, .34, 768, gunmetal, brass)
        const stages = [
            { tag: '01  海外线索', sub: 'GLOBAL FEED  ·  抓取多语种源流' },
            { tag: '02  核实来源', sub: 'CROSS CHECK  ·  交叉比对原始信源' },
            { tag: '03  编写草稿', sub: 'DRAFTING  ·  提炼语境与核心脉络' },
            { tag: '04  人工审核', sub: 'EDITORIAL GATE  ·  人工把关与定稿 ✓' }
        ]
        let lastStage = -1, idleT = 0

        function paintDesk(idx: number) {
            const st = stages[idx]
            desk.paint((c, w, h) => {
                const bg = c.createLinearGradient(0, 0, 0, h)
                bg.addColorStop(0, '#121b28'); bg.addColorStop(1, '#0b111a')
                c.fillStyle = bg; c.fillRect(0, 0, w, h)
                c.strokeStyle = 'rgba(216,184,132,0.45)'; c.lineWidth = 3
                c.strokeRect(7, 7, w - 14, h - 14)
                text(c, '08  HOT HITS   //   NEWS DESK', w * .5, h * .18, h * .14, '#dfc292', w * .88)
                text(c, st.tag, w * .5, h * .50, h * .29, idx === 3 ? '#96ebd0' : '#eef6fc', w * .88)
                text(c, st.sub, w * .5, h * .77, h * .13, accentHex, w * .88)
                for (let k = 0; k < 4; k++) {
                    c.fillStyle = k <= idx ? '#6fe7f7' : 'rgba(140,168,196,0.22)'
                    c.fillRect(w * (.12 + k * .195), h * .89, w * .175, h * .045)
                }
            })
        }

        return switcher('news', '返回消息源', u => {
            trackPath.getPoint(u, vPulse)
            pulseNode.position.copy(vPulse)
            orbitOverlay.rotation.y = -.55 * u
            if (reliefGlobe) reliefGlobe.rotation.y = -.55 * u
            scanRing.position.y = globeY + Math.sin(u * Math.PI * 2) * .48
            scanRingMat.opacity = .22 + Math.sin(u * Math.PI) * .56
            const i = Math.min(3, Math.floor(u * 3.85))
            if (i !== lastStage) {
                paintDesk(i)
                lastStage = i
            }
        }, 4.0, (dt, u) => {
            if (reduced) return
            idleT += dt
            pulseRing.rotation.x += dt * 2.2
            pulseRing.rotation.y += dt * 1.4
            const s = .88 + .20 * Math.sin(idleT * 4.2)
            pulseCore.scale.setScalar(s)
            if (reliefGlobe && (u < .01 || u > .99)) {
                const spin = dt * .16
                reliefGlobe.rotation.y += spin
                orbitOverlay.rotation.y += spin
            }
        })
    })

    // =========================================================================
    // 09 TRACKING · 追踪实验（OBS 人物吸附）
    // Blender 精工主体：exhibit-tracking.glb（碳纤维光学动捕龙门 + 4 红外相机 + 电影云台，H=2.554m）
    // 实时动态交互层：前方三维动捕靶标 + 纤细激光锁定准星框 + 低矮前置遥测台
    // =========================================================================
    setup('tracking', (p, _light, accentHex) => {
        addGroundAo(p, 1.48, 2.34, PLINTH_Y.tracking)
        mountProp('tracking', p)

        // 对齐 exhibit-tracking.glb 电影镜头前方空域 (captureCenter = [0, 1.33, 0.65], 遮光斗前沿 z=0.66m)
        const stageY = 1.33
        const targetZ = .92
        const subject = group(p, 0, stageY, targetZ)
        const targetCore = new T.Mesh(new T.SphereGeometry(.058, 20, 14), gold)
        subject.add(targetCore)
        ring(subject, amber, 0, 0, 0, .086, .007, 36)
        const subRing2 = ring(subject, chrome, 0, 0, 0, .108, .005, 36)
        subRing2.rotation.x = half * .72
        subRing2.userData.dynamic = true

        // 纤细三维激光锁定准星框（浮于靶标正前方 z = 1.08m，轻盈通透零遮挡）
        const lens = group(p, 0, stageY, 1.08)
        const glassPane = mesh(lens, plane, matteGlass, 0, 0, -.005, .44, .32, 1)
        glassPane.renderOrder = 3
        const lockGlowMat = new T.MeshBasicMaterial({ color: '#e4b872', toneMapped: true })
        const brkV = bevelBoxGeo(T, .024, .11, .024, .006, .004, 1)
        const brkH = bevelBoxGeo(T, .12, .024, .024, .006, .004, 1)
        for (const a of [-1, 1]) {
            for (const b of [-1, 1]) {
                mesh(lens, brkV, gunmetal, .23 * a, .13 * b, 0)
                mesh(lens, brkH, gunmetal, .18 * a, .18 * b, 0)
                box(lens, lockGlowMat, .23 * a, .13 * b, .016, .010, .095, .008)
                box(lens, lockGlowMat, .18 * a, .18 * b, .016, .105, .010, .008)
            }
        }
        for (const s of [-1, 1]) {
            box(lens, lockGlowMat, s * .29, 0, .012, .08, .007, .007)
            box(lens, lockGlowMat, 0, s * .24, .012, .007, .08, .007)
        }

        // 电影镜头前口到悬浮靶标的动态双层激光跟随光束（origin = [0, 1.33, 0.58]）
        const beamOrigin = new T.Vector3(0, 1.33, .58)
        const beamUp = new T.Vector3(0, 1, 0)
        const beamDir = new T.Vector3()
        const beamCoreMat = new T.MeshBasicMaterial({ color: '#f0bc68', transparent: true, opacity: .88, depthWrite: false, toneMapped: true })
        const beamHaloMat = new T.MeshBasicMaterial({ color: '#f0bc68', transparent: true, opacity: .28, depthWrite: false, toneMapped: true })
        const beamGroup = group(p, 0, 1.33, .75)
        const beamCore = new T.Mesh(new T.CylinderGeometry(.0055, .0055, 1, 10), beamCoreMat)
        beamCore.renderOrder = 3
        beamCore.userData.dynamic = true
        const beamHalo = new T.Mesh(new T.CylinderGeometry(.016, .016, 1, 12), beamHaloMat)
        beamHalo.renderOrder = 3
        beamHalo.userData.dynamic = true
        beamGroup.add(beamCore, beamHalo)
        const emitterDot = new T.Mesh(new T.SphereGeometry(.018, 12, 10), beamCoreMat)
        emitterDot.position.copy(beamOrigin)
        emitterDot.userData.dynamic = true
        p.add(emitterDot)

        // 低矮前置遥测控制台（z = +1.28m, y = 0.44m，与底部 HUD 零重叠）
        const badge = lecternConsole(p, 0, .44, 1.28, 1.34, .28, 768, gunmetal, brass)
        let t = 0, on = false
        function paintHud() {
            badge.paint((c, w, h) => {
                c.fillStyle = '#0e1622'; c.fillRect(0, 0, w, h)
                c.strokeStyle = on ? 'rgba(134,207,184,0.62)' : 'rgba(228,184,114,0.48)'
                c.lineWidth = 3; c.strokeRect(5, 5, w - 10, h - 10)
                text(
                    c,
                    on ? 'FOLLOW   /   平滑跟随锁定' : 'FIXED   /   固定取景标定',
                    w * .5, h * .40, h * .34,
                    on ? '#96ebd0' : '#f0c47e', w * .90
                )
                text(
                    c,
                    on ? '3-AXIS SMOOTH DAMPING ACTIVE · OBS SNAP' : 'CLICK ACTION TO ENGAGE TARGET LOCK-ON',
                    w * .5, h * .76, h * .17, accentHex, w * .90
                )
            })
            const beamCol = on ? '#66f0c2' : '#f0bc68'
            lockGlowMat.color.set(beamCol)
            beamCoreMat.color.set(beamCol)
            beamHaloMat.color.set(beamCol)
        }
        paintHud()

        return {
            label: () => on ? '固定取景框' : '开启平滑跟随',
            toggle() { on = !on; paintHud() },
            isActive: () => on || !reduced,
            tick(dt) {
                if (on || !reduced) t += dt * 1.45
                const sx = .58 * Math.cos(t)
                const sy = stageY + .24 * Math.sin(t * 2) * .55 + .22 * Math.sin(t)
                const sz = targetZ + .08 * Math.sin(t * 1.5)
                subject.position.set(sx, sy, sz)
                subRing2.rotation.y += dt * 1.6
                lens.position.x = T.MathUtils.damp(lens.position.x, on ? sx : 0, 7.2, dt)
                lens.position.y = T.MathUtils.damp(lens.position.y, on ? sy : stageY, 7.2, dt)
                lens.position.z = T.MathUtils.damp(lens.position.z, on ? sz + .15 : 1.08, 7.2, dt)
                // 更新激光光束：从镜头前口精准追踪到当前锁定中心/动态靶标
                beamDir.set(
                    (on ? subject.position.x : lens.position.x) - beamOrigin.x,
                    (on ? subject.position.y : lens.position.y) - beamOrigin.y,
                    (on ? subject.position.z : targetZ) - beamOrigin.z
                )
                const len = beamDir.length()
                if (len > 1e-4) {
                    beamGroup.position.set(
                        beamOrigin.x + beamDir.x * .5,
                        beamOrigin.y + beamDir.y * .5,
                        beamOrigin.z + beamDir.z * .5
                    )
                    beamCore.scale.set(1, len, 1)
                    beamHalo.scale.set(on ? 1.25 : .85, len, on ? 1.25 : .85)
                    beamDir.divideScalar(len)
                    beamGroup.quaternion.setFromUnitVectors(beamUp, beamDir)
                }
            }
        }
    })

    // =========================================================================
    // 10 PAPER · 排版工坊（论文格式工具）
    // Blender 精工主体：exhibit-paper.glb（带 5 片独立可动石膏书页 Paper_Sheet_0..4，H=2.55m）
    // 实时动态交互层：5 片石膏书页从散乱草稿丝滑归正为黄金比例矩阵 + 校准激光网格 + 双侧辅助屏
    // =========================================================================
    setup('paper', (p, _light, accentHex) => {
        addGroundAo(p, 1.42, 2.30, PLINTH_Y.paper)

        type SheetRig = {
            node: any
            draftPos: [number, number, number]
            draftRot: [number, number, number]
            neatPos: [number, number, number]
            neatRot: [number, number, number]
        }
        const sheetRigs: SheetRig[] = []
        // 5 片石膏书页在 Blender 中的初始偏航角反向校准，以及归正后的 2+3 黄金比例矩阵位置
        const sheetTargets: {
            draftOff: [number, number, number]
            draftRot: [number, number, number]
            neatPos: [number, number, number]
            neatRot: [number, number, number]
        }[] = [
            { draftOff: [-.09, -.07, .08], draftRot: [.12, .18, -.22], neatPos: [-.46, 1.32, -.16], neatRot: [0, -.26, 0] },
            { draftOff: [.06, .08, -.05],  draftRot: [-.10, -.16, .18], neatPos: [0, 1.32, -.16],    neatRot: [0, -.06, 0] },
            { draftOff: [.09, -.06, .07],  draftRot: [.14, -.20, .20],  neatPos: [.46, 1.32, -.16],  neatRot: [0, .22, 0] },
            { draftOff: [-.08, .09, -.06], draftRot: [-.12, .19, .24],  neatPos: [-.27, 1.82, -.22], neatRot: [0, -.14, 0] },
            { draftOff: [.08, -.08, .09],  draftRot: [.10, -.22, -.20], neatPos: [.27, 1.82, -.22],  neatRot: [0, .34, 0] }
        ]
        let paperU = 0
        function applySheets(u: number) {
            for (const s of sheetRigs) {
                s.node.position.set(
                    lerp(s.draftPos[0], s.neatPos[0], u),
                    lerp(s.draftPos[1], s.neatPos[1], u),
                    lerp(s.draftPos[2], s.neatPos[2], u)
                )
                s.node.rotation.set(
                    lerp(s.draftRot[0], s.neatRot[0], u),
                    lerp(s.draftRot[1], s.neatRot[1], u),
                    lerp(s.draftRot[2], s.neatRot[2], u)
                )
            }
        }
        mountProp('paper', p, model => {
            for (let i = 0; i < 5; i++) {
                const node = model.getObjectByName('Paper_Sheet_' + i)
                if (!node) continue
                const spec = sheetTargets[i]
                sheetRigs.push({
                    node,
                    draftPos: [
                        node.position.x + spec.draftOff[0],
                        node.position.y + spec.draftOff[1],
                        node.position.z + spec.draftOff[2]
                    ],
                    draftRot: spec.draftRot,
                    neatPos: spec.neatPos,
                    neatRot: spec.neatRot
                })
            }
            applySheets(paperU)
        })

        // 精确对齐 exhibit-paper.glb (floatingPagesCenter: [0, 1.504, -0.231], deskCenter: [0, 0.868, 0])
        const laserMat = new T.MeshBasicMaterial({
            color: '#dcb87d', transparent: true, opacity: .16, depthWrite: false, toneMapped: true
        })
        const gridGroup = group(p, 0, 1.56, .20)
        for (const sx of [-.68, 0, .68]) box(gridGroup, laserMat, sx, 0, 0, .007, 1.06, .007)
        for (const sy of [-.48, -.16, .16, .48]) box(gridGroup, laserMat, 0, sy, 0, 1.38, .007, .007)

        const scanLaser = box(p, cyanGlow, 0, 2.04, .24, 1.44, .012, .010)
        scanLaser.userData.dynamic = true
        scanLaser.visible = false

        // 外置左右修长辅助立屏（x = ±1.28m，完全处于 1.947m 制图桌外侧不遮挡精工活字雕塑！）
        const makeSidePanel = (side: -1 | 1) => {
            const g = group(p, side * 1.28, .92, .32)
            g.rotation.y = -side * .42
            mesh(g, bevelBoxGeo(T, .055, .92, .065, .012, .006, 2), dark, 0, -.46, -.04)
            mesh(g, bevelSlabGeo(T, .28, .034, .22, .04, .008, 2), gunmetal, 0, -.90, -.04)
            const card = group(g)
            mesh(card, bevelBoxGeo(T, .66, 1.12, .042, .036, .010, 2), leicaSilver, 0, 0, -.006, 1, 1, 1, false)
            mesh(card, bevelBoxGeo(T, .62, 1.06, .060, .030, .008, 2), gunmetal, 0, 0, 0)
            box(card, brass, 0, .565, .022, .52, .012, .012)
            const scr = screen(card, 0, 0, .036, .56, .98, 512, true)
            return { card, scr }
        }
        const leftWing = makeSidePanel(-1)
        const rightWing = makeSidePanel(1)

        function paintWings(aligned: boolean) {
            leftWing.scr.paint((c, w, h) => {
                c.fillStyle = '#0f1724'; c.fillRect(0, 0, w, h)
                c.strokeStyle = aligned ? 'rgba(134,207,184,0.58)' : 'rgba(216,184,132,0.42)'
                c.lineWidth = 3; c.strokeRect(10, 10, w - 20, h - 20)
                text(c, 'TEMPLATE RULES', w * .5, h * .09, w * .095, '#dfc292', w * .86)
                const rules = [
                    ['页边距', '25mm / 20mm'],
                    ['主标题', '黑体 · 二号居中'],
                    ['双栏正文', '宋体 · 小四 1.25×'],
                    ['三线图表', '1.5pt / 0.75pt'],
                    ['参考文献', 'GB/T 7714']
                ]
                rules.forEach(([k, v], i) => {
                    const y = h * (.22 + i * .145)
                    c.fillStyle = aligned ? 'rgba(134,207,184,0.14)' : 'rgba(157,208,255,0.08)'
                    c.fillRect(w * .08, y - h * .05, w * .84, h * .105)
                    text(c, k, w * .5, y - h * .018, w * .082, aligned ? '#96ebd0' : accentHex, w * .78)
                    text(c, v, w * .5, y + h * .026, w * .066, '#d8e4f0', w * .80)
                })
                text(c, aligned ? 'RULES APPLIED ✓' : 'DRAFT STANDBY', w * .5, h * .93, w * .080, aligned ? '#96ebd0' : '#e4b872', w * .84)
            })
            rightWing.scr.paint((c, w, h) => {
                c.fillStyle = '#0f1724'; c.fillRect(0, 0, w, h)
                c.strokeStyle = aligned ? 'rgba(134,207,184,0.58)' : 'rgba(216,184,132,0.42)'
                c.lineWidth = 3; c.strokeRect(10, 10, w - 20, h - 20)
                text(c, 'CONTENT DIFF', w * .5, h * .09, w * .095, '#dfc292', w * .86)
                text(c, aligned ? '100%' : '---', w * .5, h * .28, w * .24, aligned ? '#96ebd0' : '#94a8be', w * .84)
                text(c, aligned ? '正文字符零误改' : '等待排版校验', w * .5, h * .41, w * .086, '#eef4fa', w * .84)
                const stats = [
                    ['总字符数', '18,420'],
                    ['删改字数', aligned ? '0 CHARS' : 'PENDING'],
                    ['图表编号', aligned ? '12 / 12 ✓' : '待重排'],
                    ['公式锚点', aligned ? 'INTACT ✓' : '待校准']
                ]
                stats.forEach(([k, v], i) => {
                    const y = h * (.54 + i * .10)
                    c.fillStyle = 'rgba(255,255,255,0.06)'
                    c.fillRect(w * .08, y - h * .035, w * .84, h * .072)
                    text(c, k + '  ·  ' + v, w * .5, y, w * .068, aligned ? '#c6f0e2' : '#bccad8', w * .82)
                })
            })
        }

        let alignedState = false
        paintWings(false)

        return switcher('paper', '恢复草稿格式', u => {
            paperU = u
            applySheets(u)
            laserMat.opacity = .12 + u * .66
            scanLaser.position.y = lerp(2.04, .96, u)
            scanLaser.visible = u > .02 && u < .98
            leftWing.card.position.y = lerp(-.08, 0, u)
            leftWing.card.rotation.z = lerp(.04, 0, u)
            rightWing.card.position.y = lerp(.08, 0, u)
            rightWing.card.rotation.z = lerp(-.04, 0, u)
            const next = u > .94
            if (next !== alignedState) {
                alignedState = next
                paintWings(next)
            }
        }, 1.35)
    })

    // =========================================================================
    // 11 LEDGER · 月度账本（轻松记账）
    // Blender 精工主体：exhibit-ledger.glb（独立可动陀飞轮/天平/双托盘/三组雕花币柱，H=2.55m）
    // 实时动态交互层：真实机械天平倾转 + 陀飞轮旋转 + 三组币柱按 44%/23%/33% 跃动归位 + 前置汇总台
    // =========================================================================
    setup('ledger', (p, _light, accentHex) => {
        addGroundAo(p, 1.48, 2.34, PLINTH_Y.ledger)

        let balanceBeam: any = null, panL: any = null, panR: any = null, tourbillon: any = null
        let coinsFood: any = null, coinsTransit: any = null, coinsOther: any = null
        let panBaseY = 1.96
        let ledgerU = 0, pulseT = 0

        function applyLedgerKinematics(u: number, wave: number) {
            const angle = lerp(0, .145, u) + wave * .018 * (.35 + .65 * u)
            if (balanceBeam) balanceBeam.rotation.z = angle
            const armR = .76
            if (panL) {
                panL.position.x = -armR * Math.cos(angle)
                panL.position.y = panBaseY - armR * Math.sin(angle)
            }
            if (panR) {
                panR.position.x = armR * Math.cos(angle)
                panR.position.y = panBaseY + armR * Math.sin(angle)
            }
            // 三组币柱：未分类时接近等高，点击分类后按 44% / 23% / 33% 弹性跃动归位！
            const u0 = ease(u / .78)
            const u1 = ease((u - .12) / .78)
            const u2 = ease((u - .22) / .78)
            if (coinsFood) coinsFood.scale.y = lerp(.78, 1.24, u0) + Math.sin(u0 * Math.PI) * .16
            if (coinsTransit) coinsTransit.scale.y = lerp(.92, .56, u1) + Math.sin(u1 * Math.PI) * .14
            if (coinsOther) coinsOther.scale.y = lerp(.84, .94, u2) + Math.sin(u2 * Math.PI) * .14
        }

        mountProp('ledger', p, model => {
            balanceBeam = model.getObjectByName('Ledger_BalanceBeam') || null
            panL = model.getObjectByName('Ledger_Pan_L') || null
            panR = model.getObjectByName('Ledger_Pan_R') || null
            tourbillon = model.getObjectByName('Ledger_Tourbillon') || null
            coinsFood = model.getObjectByName('Ledger_Coins_Food') || null
            coinsTransit = model.getObjectByName('Ledger_Coins_Transit') || null
            coinsOther = model.getObjectByName('Ledger_Coins_Other') || null
            if (panL) panBaseY = panL.position.y
            applyLedgerKinematics(ledgerU, 0)
        })

        // 三组雕花币柱上方极细感应光环（精确对位三组币柱群中心）
        const hues = ['#f0d696', '#8fd2e8', '#e6a696']
        const clusterCenters: [number, number, number][] = [
            [-.51, .38, .40], // 香槟金（餐饮 44%）
            [.51, .38, .38],  // 钛银（交通 23%）
            [.02, .38, -.57]  // 玫瑰铜（其他 33%）
        ]
        const scanRings = clusterCenters.map(([cx, cy, cz], idx) => {
            const m = new T.MeshBasicMaterial({
                color: hues[idx], transparent: true, opacity: .35, depthWrite: false, toneMapped: true
            })
            const r = ring(p, m, cx, cy, cz, .24, .007, 48)
            r.rotation.x = half
            r.userData.dynamic = true
            return { mesh: r, mat: m, baseY: cy, topY: [1.08, .76, .92][idx] }
        })

        // 低矮前置月度汇总控制台（z = +1.36m, y = 0.45m，与底部 HUD 零重叠，修正 44+33+23=100%！）
        const summary = lecternConsole(p, 0, .45, 1.36, 1.52, .36, 768, gunmetal, brass)
        function paintLedger(sorted: boolean) {
            summary.paint((c, w, h) => {
                const bg = c.createLinearGradient(0, 0, 0, h)
                bg.addColorStop(0, '#131d2b'); bg.addColorStop(1, '#0b111a')
                c.fillStyle = bg; c.fillRect(0, 0, w, h)
                c.strokeStyle = 'rgba(220,184,125,0.48)'; c.lineWidth = 3
                c.strokeRect(7, 7, w - 14, h - 14)
                text(c, sorted ? '11 LEDGER  ·  自动分类统计完成' : '11 LEDGER  ·  本月原始流水', w * .5, h * .22, h * .17, '#dfc292', w * .88)
                text(c, sorted ? '餐饮 44%   |   其他 33%   |   交通 23%' : '18 笔待归类交易（微信 / 支付宝导出）', w * .5, h * .53, h * .22, sorted ? '#f6f2e8' : accentHex, w * .88)
                const ratios = sorted ? [.44, .33, .23] : [1 / 3, 1 / 3, 1 / 3]
                const cols = ['#f0d696', '#e6a696', '#8fd2e8']
                let ox = w * .08
                const barW = w * .84
                ratios.forEach((r, idx) => {
                    const seg = barW * r
                    c.fillStyle = cols[idx]
                    c.fillRect(ox, h * .77, seg - 4, h * .12)
                    ox += seg
                })
            })
        }

        let isSorted = false
        paintLedger(false)

        return switcher('ledger', '合并账单', u => {
            ledgerU = u
            applyLedgerKinematics(u, Math.sin(pulseT * 1.6))
            scanRings.forEach((sr, idx) => {
                const localU = ease((u - idx * .12) / .76)
                sr.mesh.position.y = lerp(sr.baseY, sr.topY, localU)
                sr.mat.opacity = .28 + Math.sin(localU * Math.PI) * .60 + localU * .22
            })
            const nextSorted = u > .88
            if (nextSorted !== isSorted) {
                isSorted = nextSorted
                paintLedger(isSorted)
            }
        }, 1.9, (dt, u) => {
            if (reduced) return
            pulseT += dt
            if (tourbillon) tourbillon.rotation.z -= dt * (u > .05 ? 1.55 : .42)
            applyLedgerKinematics(u, Math.sin(pulseT * 1.6))
            scanRings.forEach((sr, idx) => {
                if (u > .95) {
                    sr.mesh.position.y = sr.topY + Math.sin(pulseT * 1.8 + idx * 1.4) * .025
                }
            })
        })
    })

    // =========================================================================
    // 12 PHOTO · 次元画廊（时光相册）— 100% 零粉色！东京现代动漫艺术馆 × 暖木香槟金
    // Blender 精工主体：exhibit-photo.glb（整体微缩至 0.86，顶高 2.02m 绝不遮挡北墙主画！）
    // 实时动态交互层：博物馆胡桃木暖金实拍显影画架 + 左侧胶片导览签 + 机身背面同步回放屏
    // =========================================================================
    let easelLive: Panel | null = null, infoCard: Panel | null = null, rearLcd: Panel | null = null
    let hasPicture = false, pendingPhoto: HTMLCanvasElement | null = null

    function paintCapturedOnto(panel: Panel | null, image: HTMLCanvasElement, museumMat: boolean) {
        if (!panel) return
        panel.paint((c, w, h) => {
            c.fillStyle = museumMat ? '#1b2230' : '#0f141e'
            c.fillRect(0, 0, w, h)
            const pad = museumMat ? w * .07 : 0
            const bot = museumMat ? h * .14 : 0
            const aw = w - pad * 2, ah = h - pad - bot
            if (museumMat) {
                c.fillStyle = '#ebe6dc'
                c.fillRect(pad * .65, pad * .65, w - pad * 1.3, h - pad * .65 - bot * .28)
            }
            const fit = Math.min(aw / image.width, ah / image.height)
            const a = image.width * fit, b = image.height * fit
            c.drawImage(image, pad + (aw - a) / 2, pad + (ah - b) / 2, a, b)
            if (museumMat) {
                text(c, 'ORBITAL GALLERY  ·  CAPTURED PRINT', w * .5, h - bot * .48, h * .048, '#2b3342', w * .84)
            }
        })
    }

    function applyCapturedPhoto(image: HTMLCanvasElement) {
        paintCapturedOnto(easelLive, image, true)
        paintCapturedOnto(rearLcd, image, false)
        if (infoCard) {
            infoCard.paint((c, w, h) => {
                c.fillStyle = '#141d2d'; c.fillRect(0, 0, w, h)
                c.strokeStyle = 'rgba(124,216,255,0.60)'; c.lineWidth = 3
                c.strokeRect(16, 16, w - 32, h - 32)
                text(c, 'PRINT DEVELOPED ✓', w * .5, h * .22, h * .11, '#7ce8cf', w * .84)
                text(c, `${image.width} × ${image.height}`, w * .5, h * .46, h * .14, '#f4f0e8', w * .84)
                text(c, '已实时装裱于右侧画架与机背屏', w * .5, h * .68, h * .084, '#dfc292', w * .86)
                text(c, '可继续按 V 切换三套二次元画展', w * .5, h * .84, h * .074, '#7cd8ff', w * .86)
            })
        }
    }

    setup('photo', (p) => {
        addGroundAo(p, 1.24, 2.20, PLINTH_Y.photo)

        // 加载复古相机雕塑（缩放 0.86，降低约 33cm 彻底让出北墙主画视野；rearLcd 作为子物体自动按比例贴合！）
        const cameraPivot = group(p, 0, 0, 0)
        mountProp('photo', cameraPivot, model => {
            const backHolder = group(model, .10, 1.54, -.282)
            backHolder.rotation.y = Math.PI
            rearLcd = screen(backHolder, 0, 0, 0, .84, .52, 768, true)
            if (pendingPhoto) {
                paintCapturedOnto(rearLcd, pendingPhoto, false)
            } else {
                rearLcd.paint((c, w, h) => {
                    c.fillStyle = '#121926'; c.fillRect(0, 0, w, h)
                    c.strokeStyle = 'rgba(216,184,132,0.55)'; c.lineWidth = 4
                    c.strokeRect(14, 14, w - 28, h - 28)
                    text(c, '12  /  ACG GALLERY', w * .5, h * .34, h * .11, '#dfc292', w * .84)
                    text(c, '等待第一张展馆实拍', w * .5, h * .56, h * .14, '#eef4fc', w * .84)
                    text(c, 'OPEN VIEWFINDER TO CAPTURE', w * .5, h * .78, h * .08, '#7cd8ff', w * .84)
                })
            }
        }, .86)

        // 博物馆级矮巧胡桃木暖金展示画架工厂（总高 ~0.94m，通透轻盈不挡北墙 12 幅画）
        function makeGalleryEasel(sx: number, sz: number, yaw: number, w: number, h: number, res: number): Panel {
            const st = group(p, sx, 0, sz)
            st.rotation.y = yaw
            mesh(st, bevelSlabGeo(T, w + .14, .044, .26, .04, .009, 2), deepWalnut, 0, .022, -.04, 1, 1, 1, false)
            mesh(st, bevelBoxGeo(T, .048, .48, .048, .012, .006, 2), dark, 0, .26, -.06)
            box(st, brass, 0, .26, -.034, .014, .44, .012)
            const board = group(st, 0, .60, .02)
            board.rotation.x = -.22
            mesh(board, bevelBoxGeo(T, w + .12, h + .14, .042, .026, .009, 2), deepWalnut, 0, 0, -.016, 1, 1, 1, false)
            mesh(board, bevelBoxGeo(T, w + .06, h + .08, .048, .018, .007, 2), brass, 0, 0, -.008)
            box(board, warmWhite, 0, (h + .14) * .5 + .018, .024, w * .68, .012, .014)
            return screen(board, 0, 0, .020, w, h, res, true)
        }

        // 右侧前方：实拍照片实时显影画架（100% 绑定 picture(image)）
        easelLive = makeGalleryEasel(1.16, .62, -.42, .68, .54, 1024)
        // 左侧前方：暮夜靛蓝暖金展馆摄影参数与三套画展切换提示签
        infoCard = makeGalleryEasel(-1.16, .62, .42, .64, .50, 512)

        if (pendingPhoto) {
            applyCapturedPhoto(pendingPhoto)
        } else {
            easelLive.paint((c, w, h) => {
                const g = c.createLinearGradient(0, 0, 0, h)
                g.addColorStop(0, '#182235'); g.addColorStop(1, '#101724')
                c.fillStyle = g; c.fillRect(0, 0, w, h)
                c.strokeStyle = 'rgba(216,184,132,0.58)'; c.lineWidth = 4
                c.strokeRect(20, 20, w - 40, h - 40)
                c.strokeStyle = 'rgba(124,216,255,0.34)'; c.lineWidth = 2
                c.strokeRect(42, 42, w - 84, h - 84)
                text(c, 'LIVE GALLERY PRINT', w * .5, h * .28, h * .09, '#dfc292', w * .80)
                text(c, '实拍显影画框', w * .5, h * .52, h * .15, '#f2f6fc', w * .80)
                text(c, '打开取景器拍下展馆瞬间 · 实时装裱上墙', w * .5, h * .74, h * .072, '#7cd8ff', w * .84)
            })
            infoCard.paint((c, w, h) => {
                const g = c.createLinearGradient(0, 0, 0, h)
                g.addColorStop(0, '#182235'); g.addColorStop(1, '#101724')
                c.fillStyle = g; c.fillRect(0, 0, w, h)
                c.strokeStyle = 'rgba(216,184,132,0.52)'; c.lineWidth = 3
                c.strokeRect(16, 16, w - 32, h - 32)
                text(c, '12  ·  ACG GALLERY', w * .5, h * .18, h * .10, '#dfc292', w * .84)
                text(c, '时光相册 · 次元美术馆', w * .5, h * .38, h * .12, '#f2f6fc', w * .84)
                c.fillStyle = 'rgba(124,216,255,0.12)'; c.fillRect(w * .10, h * .52, w * .80, h * .14)
                text(c, '50mm f/1.4  ·  MULTI-COATED', w * .5, h * .59, h * .082, '#7cd8ff', w * .82)
                text(c, '按 V 键或点击按钮切换三套主题画展', w * .5, h * .80, h * .078, '#d6b482', w * .86)
            })
        }

        return {
            label: () => '打开取景器',
            toggle() { },
            isActive: () => Math.abs(cameraPivot.rotation.y - (hasPicture ? -.16 : .10)) > 1e-3,
            tick(dt) {
                const target = hasPicture ? -.16 : .10
                cameraPivot.rotation.y = reduced ? target : T.MathUtils.damp(cameraPivot.rotation.y, target, 4.5, dt)
            }
        }
    })

    function picture(image: HTMLCanvasElement) {
        hasPicture = true
        pendingPhoto = image
        if (built.has('photo')) applyCapturedPhoto(image)
    }

    // =========================================================================
    // 13 ESSAY · 水与陆地（关于烦恼的随笔）
    // Blender 精工主体：exhibit-essay.glb（16 边深玄武岩建筑水盆 + 雕刻等高线海岛 + 木栈桥 + 红白灯塔，H=2.45m, D=3.066m）
    // 实时动态交互层：严格贴合内径 1.34m 的真实半透明深海潮汐水面 + 涟漪环 + 极柔和灯塔微光 + 前置禅意诗签
    // =========================================================================
    setup('essay', (p, _light, accentHex) => {
        addGroundAo(p, 1.66, 2.38, PLINTH_Y.essay)
        mountProp('essay', p)

        // 精确对齐 build_props_b.py: basinInnerRadius ≈ 1.341m, 海底 ~0.17m, 栈桥面 ~0.419m, 池沿顶 ~0.453m
        // 升级高反光镜面深海青蓝水体 + 程序化微光波纹焦散盘 + 清晰双层扩散涟漪（告别塑料哑光感！）
        const waterGroup = group(p, 0, .23, 0)
        const seaMat = new PhysMat({
            color: '#0e5a82', roughness: .03, metalness: .44,
            clearcoat: 1.0, clearcoatRoughness: .04, reflectivity: 1.0,
            transparent: true, opacity: .72, envMapIntensity: 2.6, depthWrite: false, side: T.DoubleSide
        })
        const waterSurface = new T.Mesh(new T.CircleGeometry(1.342, 56), seaMat)
        waterSurface.rotation.x = -half
        waterSurface.renderOrder = 2
        waterGroup.add(waterSurface)

        const causticTex = canvasMap(T, 512, 512, c => {
            const w = 512, h = 512
            const cx = w * .5, cy = h * .5
            const g = c.createRadialGradient(cx, cy, 12, cx, cy, w * .5)
            g.addColorStop(0, 'rgba(134,230,255,0.22)')
            g.addColorStop(.55, 'rgba(84,196,238,0.12)')
            g.addColorStop(1, 'rgba(30,110,160,0)')
            c.fillStyle = g; c.fillRect(0, 0, w, h)
            for (let k = 1; k <= 7; k++) {
                c.strokeStyle = `rgba(176,242,255,${.28 - k * .028})`
                c.lineWidth = 2.4
                c.beginPath()
                for (let a = 0; a <= 72; a++) {
                    const ang = a * turn / 72
                    const r = k * 32 + Math.sin(ang * 4 + k) * 5 + Math.cos(ang * 7 - k * 1.4) * 3
                    const px = cx + Math.cos(ang) * r, py = cy + Math.sin(ang) * r
                    if (a === 0) c.moveTo(px, py); else c.lineTo(px, py)
                }
                c.closePath(); c.stroke()
            }
        })
        const shimmerMat = new T.MeshBasicMaterial({
            map: causticTex, transparent: true, opacity: .48, blending: T.AdditiveBlending,
            depthWrite: false, toneMapped: true
        })
        const waterShimmer = new T.Mesh(new T.CircleGeometry(1.335, 56), shimmerMat)
        waterShimmer.rotation.x = -half
        waterShimmer.position.y = .005
        waterShimmer.renderOrder = 3
        waterShimmer.userData.dynamic = true
        waterGroup.add(waterShimmer)

        const rippleMat = new T.MeshBasicMaterial({
            color: '#9eeeff', transparent: true, opacity: .64, depthWrite: false, toneMapped: true
        })
        const rippleOuter = ring(waterGroup, rippleMat, 0, .008, 0, 1.32, .011, 64)
        rippleOuter.rotation.x = -half
        const rippleInner = ring(waterGroup, rippleMat, -.16, .010, -.20, .86, .009, 56)
        rippleInner.rotation.x = -half
        rippleInner.userData.dynamic = true
        const rippleMid = ring(waterGroup, rippleMat, -.16, .009, -.20, .62, .007, 48)
        rippleMid.rotation.x = -half
        rippleMid.userData.dynamic = true

        // 灯塔菲涅尔灯笼核心极小巧透明呼吸微光（beaconCenter = [-0.197, 2.169, -0.237]，独立 5cm 球体绝不变成巨桶！）
        const beaconHaloMat = new T.MeshBasicMaterial({
            color: '#ffd98e', transparent: true, opacity: .36, depthWrite: false, toneMapped: true
        })
        const beaconHalo = new T.Mesh(new T.SphereGeometry(.056, 16, 12), beaconHaloMat)
        beaconHalo.position.set(-.197, 2.169, -.237)
        beaconHalo.renderOrder = 3
        beaconHalo.userData.dynamic = true
        p.add(beaconHalo)

        // 水盆正前方低矮玄武岩禅意诗签铭牌（z = +1.64m, y = 0.44m，零遮挡 HUD）
        const poemScreen = lecternConsole(p, 0, .44, 1.64, 1.24, .26, 512, basalt, brass)
        let tideHigh = false
        function paintPoem(high: boolean) {
            poemScreen.paint((c, w, h) => {
                c.fillStyle = '#0e1724'; c.fillRect(0, 0, w, h)
                c.strokeStyle = high ? 'rgba(120,216,238,0.55)' : 'rgba(203,173,255,0.48)'
                c.lineWidth = 2.5; c.strokeRect(4, 4, w - 8, h - 8)
                text(c, high ? 'HIGH TIDE  ·  归于深水' : 'LOW TIDE  ·  踏上陆地', w * .5, h * .38, h * .32, high ? '#8be6f8' : '#dfc292', w * .88)
                text(c, high ? '潮水轻漫过栈桥，只余孤峰与灯火' : '退潮显露层叠礁石，关于接纳的随笔', w * .5, h * .76, h * .20, accentHex, w * .88)
            })
        }
        paintPoem(false)

        let waveT = 0, currentU = 0
        return switcher('essay', '让水面退去', u => {
            currentU = u
            waterGroup.position.y = lerp(.22, .432, u)
            const nextHigh = u > .55
            if (nextHigh !== tideHigh) {
                tideHigh = nextHigh
                paintPoem(tideHigh)
            }
        }, 2.4, dt => {
            if (reduced) return
            waveT += dt
            waterGroup.position.y = lerp(.22, .432, currentU) + Math.sin(waveT * 1.4) * .007
            waterShimmer.rotation.z += dt * .08
            const rs = .94 + .08 * Math.sin(waveT * 1.7)
            rippleInner.scale.set(rs, rs, 1)
            const ms = .92 + .10 * Math.sin(waveT * 1.7 + 1.8)
            rippleMid.scale.set(ms, ms, 1)
            const bs = .92 + .14 * Math.sin(waveT * 2.2)
            beaconHalo.scale.setScalar(bs)
            beaconHaloMat.opacity = .28 + .14 * Math.sin(waveT * 2.2)
        })
    })

    // =========================================================================
    // 14 HOMEPAGE · 建站手记（个人网站的开篇）— 西南压轴大殿
    // Blender 精工主体：exhibit-homepage.glb（独立 5 层可动建筑切片 Homepage_Tier_1..5，H=2.95m）
    // 实时动态交互层：真实 5 层楼体沿 Y 轴爆炸舒展 + 侧边浮标同步跟升 + 纵轴全息扫描框 + 前置导览台
    // =========================================================================
    setup('homepage', (p, _light, accentHex) => {
        addGroundAo(p, 1.88, 2.70, PLINTH_Y.homepage)

        const tierOffsets = [0, .20, .42, .66, .92]
        const tierRigs: { node: any; baseY: number; offset: number }[] = []
        let flowT = 0, expandU = 0

        function applyTiers(u: number, t: number) {
            tierRigs.forEach((tr, i) => {
                const breath = u > .05 ? Math.sin(t * 1.15 + i * .75) * .014 * u : 0
                tr.node.position.y = tr.baseY + tr.offset * u + breath
            })
        }

        mountProp('homepage', p, model => {
            for (let i = 0; i < 5; i++) {
                const node = model.getObjectByName('Homepage_Tier_' + (i + 1))
                if (!node) continue
                tierRigs.push({ node, baseY: node.position.y, offset: tierOffsets[i] })
            }
            applyTiers(expandU, flowT)
        })

        // 精确对应 exhibit-homepage.glb 五层高度：floorYs = [0.335, 0.814, 1.293, 1.772, 2.251]，尺寸 2.816 × 2.950 × 2.330
        const layersMeta = [
            { code: 'L1 · INFRA', title: '基础设施 · 机房层', y: .56, side: -1, color: '#78d8ee' },
            { code: 'L2 · CONTENT', title: '手记书房 · 内容层', y: 1.05, side: 1, color: '#e8c488' },
            { code: 'L3 · GALLERY', title: '次元画廊 · 影像层', y: 1.53, side: -1, color: '#8be6c8' },
            { code: 'L4 · 3D HALL', title: '轨道宇宙 · 展馆层', y: 2.01, side: 1, color: '#a8bfff' },
            { code: 'L5 · WELCOME', title: '迎宾拱门 · 入口层', y: 2.52, side: -1, color: '#f2d08c' }
        ]

        const tagBodyGeo = bevelBoxGeo(T, .86, .24, .036, .026, .008, 2)
        const callouts = layersMeta.map((info, i) => {
            const g = group(p, info.side * 1.68, info.y, .32)
            g.rotation.y = -info.side * .26
            const lineMat = new T.MeshBasicMaterial({
                color: info.color, transparent: true, opacity: .28, depthWrite: false, toneMapped: true
            })
            mesh(g, tagBodyGeo, gunmetal, 0, 0, -.004, 1, 1, 1, false)
            box(g, lineMat, 0, .125, .012, .74, .010, .010)
            const pointer = box(g, lineMat, -info.side * .56, 0, -.06, .32, .008, .008)
            pointer.userData.dynamic = true
            const scr = screen(g, 0, 0, .020, .78, .18, 384, true)
            scr.paint((c, w, h) => {
                c.fillStyle = '#0e1624'; c.fillRect(0, 0, w, h)
                c.strokeStyle = info.color; c.lineWidth = 2.5; c.strokeRect(4, 4, w - 8, h - 8)
                text(c, info.code, w * .5, h * .34, h * .30, info.color, w * .90)
                text(c, info.title, w * .5, h * .72, h * .30, '#eef4fc', w * .90)
            })
            return { g, info, lineMat, idx: i }
        })

        // 沿塔身纵轴轻柔扫掠的极细冰蓝全息建筑剖面光框（外缘 2.88m × 2.38m，与 2.816 × 2.330 塔身留出干净间隙）
        const scanFrameMat = new T.MeshBasicMaterial({
            color: '#9dc4ff', transparent: true, opacity: .16, depthWrite: false, toneMapped: true
        })
        const scanFrame = group(p, 0, .38, .04)
        for (const sz of [-1.19, 1.19]) box(scanFrame, scanFrameMat, 0, 0, sz, 2.88, .010, .010)
        for (const sx of [-1.44, 1.44]) box(scanFrame, scanFrameMat, sx, 0, 0, .010, .010, 2.38)

        // 前方低矮压轴导览控制台（z = +1.54m, y = 0.45m，与底部 HUD 零重叠）
        const ctrl = lecternConsole(p, 0, .45, 1.54, 1.58, .32, 768, gunmetal, brass)
        let expanded = false
        function paintCtrl(isExp: boolean) {
            ctrl.paint((c, w, h) => {
                c.fillStyle = '#0f1724'; c.fillRect(0, 0, w, h)
                c.strokeStyle = isExp ? 'rgba(157,196,255,0.65)' : 'rgba(220,184,125,0.48)'
                c.lineWidth = 2.5; c.strokeRect(5, 5, w - 10, h - 10)
                text(
                    c,
                    isExp ? '14 HOMEPAGE  ·  五层网站宇宙已展开导览' : '14 HOMEPAGE  ·  个人网站的开篇',
                    w * .5, h * .38, h * .30, isExp ? '#9dc4ff' : '#dfc292', w * .90
                )
                text(
                    c,
                    isExp ? 'INFRA → CONTENT → GALLERY → 3D HALL → WELCOME' : '点击「展开网站层次」点亮五层微缩建筑导览',
                    w * .5, h * .76, h * .20, accentHex, w * .90
                )
            })
        }
        paintCtrl(false)

        return switcher('homepage', '合回首页', u => {
            expandU = u
            applyTiers(u, flowT)
            callouts.forEach(({ g, info, lineMat, idx }) => {
                g.position.x = info.side * lerp(1.68, 1.94, u)
                g.position.y = info.y + tierOffsets[idx] * u
                g.position.z = lerp(.28, .56, u)
                g.rotation.y = -info.side * lerp(.26, .42, u)
                lineMat.opacity = .22 + u * .72
            })
            scanFrameMat.opacity = .14 + u * .44
            const nextExp = u > .5
            if (nextExp !== expanded) {
                expanded = nextExp
                paintCtrl(expanded)
            }
        }, 1.35, dt => {
            if (reduced) return
            flowT += dt
            applyTiers(expandU, flowT)
            const phase = (flowT * .26) % 1
            scanFrame.position.y = .34 + phase * (2.52 + expandU * .92)
            callouts.forEach(({ g, info, idx }) => {
                g.position.y = info.y + tierOffsets[idx] * expandU + Math.sin(flowT * 1.2 + idx * .9) * (.014 + expandU * .014)
            })
        })
    })

    // Only static, identical, non-dynamic siblings are combined. Articulated groups retain their pivots.
    function batch(parent: any) {
        const buckets = new Map<string, any[]>()
        for (const child of parent.children) {
            if (child.isGroup) { batch(child); continue }
            if (!child.isMesh || child.material.transparent || child.userData?.dynamic) continue
            const key = child.geometry.uuid + child.material.uuid + String(child.castShadow)
            const entries = buckets.get(key) || []
            entries.push(child)
            buckets.set(key, entries)
        }
        for (const entries of buckets.values()) {
            if (entries.length < 2) continue
            const first = entries[0]
            const merged = new T.InstancedMesh(first.geometry, first.material, entries.length)
            merged.castShadow = first.castShadow
            merged.receiveShadow = first.receiveShadow
            entries.forEach((o, i) => { o.updateMatrix(); merged.setMatrixAt(i, o.matrix); parent.remove(o) })
            merged.computeBoundingSphere()
            parent.add(merged)
        }
    }
    function hasActiveAnim(): boolean {
        for (const id of ALL_PROJECT_IDS) {
            const e = exhibits[id]
            if (!e || !e.visible) continue
            if (realActivities[id]?.isActive?.()) return true
        }
        return false
    }

    function tick(dt: number, camera: any, opening: boolean) {
        const { x, y, z } = camera.position
        const inSealedPhoto = !opening && x < -29.4 && x > -41.8 && z > 2.4 && z < 16.6 && y < 4.95
        const deepSealedPhoto = inSealedPhoto && x < -31.5
        const inSEDeep = !opening && x > 16.4 && z > 16.5

        const mytimeVisible = !opening && !inSealedPhoto && !inSEDeep
        if (mytimeVisible) ensureBuilt('mytime')
        if (exhibits.mytime) {
            exhibits.mytime.visible = mytimeVisible
            if (mytimeAlcove) mytimeAlcove.visible = mytimeVisible
            if (mytimeVisible) realActivities.mytime?.tick?.(dt)
        }

        for (const id of MONUMENT_IDS) {
            const s = stations[id]
            if (!s) continue
            let visible = false
            if (!opening) {
                if (id === 'photo') {
                    visible = x < -27.2 && z > 1.2 && z < 17.8
                } else if (id === 'essay') {
                    if (!deepSealedPhoto) {
                        const nearby = Math.hypot(x - s.x, z - s.z)
                        visible = (x < -14.5 && z > -6 && z < 22) || nearby < 18
                    }
                } else if (!inSealedPhoto) {
                    const nearby = Math.hypot(x - s.x, z - s.z)
                    // Strict walled-wing occlusion culling: eliminates invisible off-wing Blender GLB draw calls from lobby!
                    if (id === 'news') visible = (x > 9.5 && z > -1 && z < 21) || nearby < 18
                    else if (id === 'tracking') visible = (x > 21.5 && z > -6 && z < 21) || nearby < 18
                    else if (id === 'paper') visible = (x > 14.5 && z > 11.5) || nearby < 18
                    else if (id === 'ledger') visible = (x > 21.5 && z > 11.5) || nearby < 18
                    else if (id === 'homepage') visible = (x < -12.5 && z > 11.5) || nearby < 18
                    else visible = nearby < 24
                }
            }
            if (visible) ensureBuilt(id)
            const e = exhibits[id]
            if (!e) continue
            e.visible = visible
            if (visible) {
                if (e.userData.needsShadowBake) {
                    e.userData.needsShadowBake = false
                    e.traverse((o: any) => { if (o.userData?.needsShadowBake) o.userData.needsShadowBake = false })
                    triggerSpotShadow()
                }
                const job = propJobs.get(id)
                if (job && !job.started && !job.done) void job.load('high')
                realActivities[id]?.tick?.(dt)
            }
        }
    }
    return { activities, tick, picture, ensureProp, preloadNextProp, ensureBuilt, hasActiveAnim }
}
