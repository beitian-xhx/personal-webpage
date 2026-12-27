import { canvasMap } from './render'
import { stations, galleryIds } from './plan'
import type { Room } from './architecture'

type Panel = { paint: (fn: (c: CanvasRenderingContext2D, w: number, h: number) => void) => void }
type Activity = { toggle: () => void; tick?: (dt: number) => void; label: () => string }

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

function bevelBoxGeo(T: any, w: number, h: number, d: number, r: number, bevel: number, segs = 2) {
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

function bevelSlabGeo(T: any, w: number, h: number, d: number, r: number, bevel: number, segs = 2) {
    const geo = bevelBoxGeo(T, w, d, h, r, bevel, segs)
    geo.rotateX(-Math.PI / 2)
    return geo
}

function latheGeo(T: any, profile: [number, number][], segs = 48) {
    const pts = profile.map(([r, y]) => new T.Vector2(r, y))
    const geo = new T.LatheGeometry(pts, segs)
    geo.computeVertexNormals()
    return geo
}

export function projectWing(T: any, scene: any, _kit: any, rooms: Room[]) {
    const activities: Record<string, Activity> = {}
    const exhibits: Record<string, any> = {}
    const boxGeometry = new T.BoxGeometry()
    const disc = new T.CylinderGeometry(1, 1, 1, 48)
    const bevelDisc = new T.CylinderGeometry(.93, 1, 1, 48)
    const plane = new T.PlaneGeometry()
    const sphere = new T.SphereGeometry(1, 28, 20)
    const aoMat = new T.MeshBasicMaterial({
        map: getProjectAoMap(T), transparent: true, depthWrite: false, toneMapped: true
    })

    // Aerospace titanium-aluminum museum PBR palette (pure standard PBR, crisp metallic bevel highlights)
    const mat = (color: string, roughness: number, metalness: number) =>
        new T.MeshStandardMaterial({ color, roughness, metalness })
    const glowMat = (color: string) => new T.MeshBasicMaterial({ color, toneMapped: true })
    const mutedAccent = (hex: string) => {
        const c = new T.Color(hex).lerp(new T.Color('#d2b488'), .42)
        return new T.MeshBasicMaterial({ color: c, toneMapped: true })
    }

    const pearlTi = mat('#b4c0cf', .34, .65)
    const gunmetal = mat('#505d6e', .30, .78)
    const deckSlate = mat('#36414f', .52, .42)
    const dark = mat('#313b4a', .38, .66)
    const slate = mat('#4a5768', .36, .62)
    const steel = mat('#8e9dad', .28, .78)
    const silver = mat('#c8d3e0', .24, .82)
    const leicaSilver = mat('#d4dde8', .24, .84)
    const leatherette = mat('#3c434f', .76, .08)
    const chrome = mat('#e6edf5', .14, .92)
    const gold = mat('#dcb87d', .25, .84)
    const brass = mat('#d6b482', .25, .85)
    const walnut = mat('#a88464', .50, .06)
    const alcoveDark = mat('#2a3342', .46, .48)
    const alcoveWalnut = mat('#947254', .50, .06)
    const porcelain = mat('#e6e8ee', .38, .14)
    const rubber = mat('#343b46', .82, .08)

    // Translucent glass/water via standard PBR shader (zero clearcoat uber-shader stutter)
    const matteGlass = new T.MeshStandardMaterial({
        color: '#d4e4f2', roughness: .09, metalness: .16,
        transparent: true, opacity: .20, envMapIntensity: 1.75, depthWrite: false
    })
    const lensGlass = new T.MeshStandardMaterial({
        color: '#1d4672', roughness: .05, metalness: .36,
        transparent: true, opacity: .54, envMapIntensity: 2.1, depthWrite: false
    })

    const warmWhite = glowMat('#f0e7d8')
    const amber = glowMat('#e4b872')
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
    const ring = (p: any, m: any, x: number, y: number, z: number, r: number, t: number) =>
        mesh(p, new T.TorusGeometry(r, t, 12, 84), m, x, y, z)
    const orb = (p: any, m: any, x: number, y: number, z: number, r: number) =>
        mesh(p, sphere, m, x, y, z, r, r, r)

    const material = (texture: any, toneMapped = true) =>
        new T.MeshBasicMaterial({ map: texture, toneMapped })

    function screen(p: any, x: number, y: number, z: number, w: number, h: number, res = 512, toneMapped = true): Panel {
        const map = canvasMap(T, res, Math.max(64, Math.round(res * h / w)), () => { })
        const c = map.image.getContext('2d')!
        mesh(p, plane, material(map, toneMapped), x, y, z, w, h, 1)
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

    function circleScreen(p: any, x: number, y: number, z: number, radius: number, res = 1024): Panel {
        const map = canvasMap(T, res, res, () => { })
        const c = map.image.getContext('2d')!
        const matCirc = new T.MeshBasicMaterial({ map, toneMapped: true })
        const o = new T.Mesh(new T.CircleGeometry(radius, 72), matCirc)
        o.position.set(x, y, z)
        p.add(o)
        return {
            paint(fn) {
                c.save()
                c.clearRect(0, 0, res, res)
                fn(c, res, res)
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

    function label(panel: Panel, value: string, color: string, bg = '#141c27') {
        panel.paint((c, w, h) => {
            c.fillStyle = bg
            c.fillRect(0, 0, w, h)
            c.strokeStyle = 'rgba(214,180,130,0.28)'
            c.lineWidth = Math.max(2, h * .04)
            c.strokeRect(2, 2, w - 4, h - 4)
            text(c, value, w / 2, h * .52, h * .58, color, w * .90)
        })
    }

    // Shared grounded contact AO helper (eliminates floating look on both plinth & floor deck!)
    function addGroundAo(p: any, plinthRadius: number, deckRadius: number) {
        const inner = new T.Mesh(new T.CircleGeometry(plinthRadius, 40), aoMat)
        inner.rotation.x = -half
        inner.position.y = .006
        inner.renderOrder = 1
        p.add(inner)
        const outer = new T.Mesh(new T.CircleGeometry(deckRadius, 40), aoMat)
        outer.rotation.x = -half
        outer.position.y = -.252
        outer.renderOrder = 1
        p.add(outer)
    }

    // Shared turned LatheGeometry multi-stepped 45° beveled aerospace titanium pedestal column
    const plinthColumnGeo = latheGeo(T, [
        [.98, 0], [.98, .028], [.91, .092], [.83, .098], [.79, .13],
        [.71, .135], [.71, .178], [.75, .205], [.71, .235], [.67, .435],
        [.72, .465], [.78, .505], [.78, .545], [0, .545]
    ], 48)
    const plinthLowerTrimGeo = latheGeo(T, [
        [.855, .096], [.855, .118], [.815, .132], [.775, .132], [.775, .096]
    ], 48)
    const plinthWaistTrimGeo = latheGeo(T, [
        [.755, .458], [.755, .492], [.73, .512], [.69, .512], [.69, .458]
    ], 48)
    const plinthFluteGeo = bevelBoxGeo(T, .036, .20, .024, .008, .005, 1)

    // Sculptural aerospace titanium & champagne-gold museum plinth (top cleanly at y = 0.697)
    function table(p: any, _accent: any, width = 2.37, depth = 1.24) {
        addGroundAo(p, 1.30, 2.08)
        mesh(p, plinthColumnGeo, pearlTi, 0, 0, 0, 1, 1, 1, true)
        mesh(p, plinthLowerTrimGeo, brass, 0, 0, 0)
        mesh(p, plinthWaistTrimGeo, brass, 0, 0, 0)
        // 24 vertical machined gunmetal micro-flutes around the tapered titanium drum
        for (let k = 0; k < 24; k++) {
            const a = k * turn / 24
            const rib = mesh(p, plinthFluteGeo, gunmetal, .695 * Math.sin(a), .335, .695 * Math.cos(a))
            rib.rotation.y = a
        }
        // Multi-tiered rounded beveled ExtrudeGeometry tabletop (catches crisp skylight rim highlights!)
        mesh(p, bevelSlabGeo(T, width - .10, .078, depth - .10, .14, .024, 2), gunmetal, 0, .582, 0, 1, 1, 1, true)
        mesh(p, bevelSlabGeo(T, width, .060, depth, .16, .025, 2), pearlTi, 0, .648, 0, 1, 1, 1, true)
        mesh(p, bevelSlabGeo(T, width - .12, .024, depth - .12, .11, .010, 2), deckSlate, 0, .685, 0)
        for (const sz of [-1, 1]) {
            box(p, brass, 0, .586, sz * ((depth - .10) / 2 + .004), width * .56, .014, .012)
        }
        for (const sx of [-1, 1]) {
            box(p, brass, sx * ((width - .10) / 2 + .004), .586, 0, .012, .014, depth * .44)
        }
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                cylinder(p, brass, sx * (width * .5 - .085), .697, sz * (depth * .5 - .085), .017, .008)
            }
        }
    }

    function setup(id: string, fn: (p: any, light: any, color: string) => Activity) {
        const s = stations[id], color = rooms.find(r => r.id === id)!.accent
        const parent = group(scene, s.x, .26, s.z)
        parent.userData.exhibitId = id
        exhibits[id] = parent
        if (id === 'mytime') parent.rotation.y = .41
        activities[id] = fn(parent, mutedAccent(color), color)
    }

    function switcher(id: string, active: string, draw: (u: number) => void, seconds = .95): Activity {
        let on = false, pos = 0
        draw(0)
        return {
            label: () => on ? active : rooms.find(r => r.id === id)!.action,
            toggle() { on = !on; if (reduced) { pos = Number(on); draw(pos) } },
            tick(dt) {
                if (pos === Number(on)) return
                pos = clamp(pos + (on ? dt : -dt) / seconds)
                draw(ease(pos))
            }
        }
    }

    // Freestanding Bay 07 Lakeside Observatory studio alcove (walnut + anodized titanium + champagne gold)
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
        // Beveled titanium frame around the Lakeside Observatory mural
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

        // Beveled corner junction column & west-wall deep recessed gallery niches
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
    }
    buildMytimeAlcove()

    setup('mytime', (p, light, color) => {
        // Turned LatheGeometry aerospace titanium & walnut pedestal + grounded AO shadow
        addGroundAo(p, 1.62, 2.48)
        const myBaseGeo = latheGeo(T, [
            [1.36, 0], [1.36, .035], [1.28, .12], [1.22, .14], [1.22, .21],
            [1.16, .24], [1.14, .34], [1.08, .365], [0, .365]
        ], 56)
        mesh(p, myBaseGeo, pearlTi, 0, 0, 0, 1, 1, 1, true)
        mesh(p, latheGeo(T, [[1.25, .19], [1.25, .235], [1.20, .25], [1.16, .25], [1.16, .19]], 56), brass, 0, 0, 0)
        bevelCylinder(p, walnut, 0, .30, 0, 1.13, .09)
        ring(p, brass, 0, .356, 0, 1.11, .018).rotation.x = half
        // Beveled landing-card dock lip on pedestal apron
        mesh(p, bevelSlabGeo(T, .78, .095, .25, .045, .016, 2), gunmetal, 0, .37, 1.06)
        mesh(p, bevelSlabGeo(T, .72, .018, .20, .03, .005, 1), brass, 0, .422, 1.06)

        // Beveled aerospace titanium trunnion stanchions & turned champagne-gold crown wheels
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
        // Turned chamfered watch-case barrel (beveled shoulder + satin titanium case + champagne-gold bezel)
        const caseGeo = latheGeo(T, [
            [1.26, -.22], [1.34, -.17], [1.34, .17], [1.26, .22]
        ], 64)
        caseGeo.rotateX(half)
        mesh(core, caseGeo, gunmetal, 0, 0, 0, 1, 1, 1, true)
        ring(core, brass, 0, 0, 0, 1.358, .064)

        const domeGeo = new T.SphereGeometry(6.2, 48, 20, 0, turn, 0, .203)
        const domeMat = new T.MeshStandardMaterial({
            color: '#e4ecf6', roughness: .05, metalness: .18,
            transparent: true, opacity: .13, envMapIntensity: 1.8, depthWrite: false
        })

        const displays: Panel[] = [], arms: any[] = []
        for (const side of [-1, 1]) {
            const face = group(core)
            face.rotation.y = side > 0 ? 0 : Math.PI
            dial(face, alcoveDark, 0, 0, .212, 1.29, .062)
            ring(face, leicaSilver, 0, 0, .272, 1.272, .062)
            ring(face, brass, 0, 0, .258, 1.225, .014)
            displays.push(circleScreen(face, 0, 0, .252, 1.235, 1024))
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
            for (const display of displays) {
                display.paint((c, w, h) => {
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
        }
        draw()
        return {
            label: () => stage === 'running' ? '结束本轮' : stage === 'landed' ? '再试一次' : '试一次五分钟破冰',
            toggle() { elapsed = stage === 'running' ? 15 : 0; stage = elapsed ? 'landed' : 'running'; draw() },
            tick(dt) { if (stage === 'running') { elapsed = Math.min(15, elapsed + dt); if (elapsed >= 15) stage = 'landed'; draw() } }
        }
    })

    setup('race', (p, light) => {
        table(p, light, 2.79, 1.12)
        const stanchionGeo = bevelBoxGeo(T, .16, .28, .22, .035, .016, 2)
        const stanchionFootGeo = bevelSlabGeo(T, .24, .038, .30, .04, .010, 2)
        for (const sx of [-1.05, 1.05]) {
            mesh(p, stanchionGeo, leicaSilver, sx, .84, -.26, 1, 1, 1, true)
            mesh(p, stanchionFootGeo, gunmetal, sx, .712, -.26)
        }
        // Rounded beveled ExtrudeGeometry aerospace telemetry display chassis
        mesh(p, bevelBoxGeo(T, 2.80, 2.10, .08, .09, .026, 2), leicaSilver, 0, 1.72, -.24, 1, 1, 1, true)
        mesh(p, bevelBoxGeo(T, 2.72, 2.02, .16, .08, .024, 2), gunmetal, 0, 1.72, -.24, 1, 1, 1, true)
        mesh(p, bevelBoxGeo(T, 2.60, 1.90, .07, .06, .016, 2), dark, 0, 1.74, -.13)
        box(p, brass, 0, 2.775, -.22, 2.36, .020, .022)
        for (let r = -5; r <= 5; r++) box(p, steel, r * .22, 1.72, -.335, .038, 1.60, .028)
        box(p, leicaSilver, -1.16, 1.66, -.05, .04, 1.64, .05)
        for (let i = 0; i < 10; i++) {
            box(p, i % 3 === 0 ? leicaSilver : steel, .235 * i - 1.04, 1.66, -.072, .012, 1.56, .014)
        }
        const index = screen(p, 0, 2.55, -.072, 2.44, .21, 512, true)
        const palette = ['#e28d6e', '#76c8b2', '#8ca8d8', '#be9fda', '#e2bc62']
        const tipCaseGeo = bevelBoxGeo(T, .34, .195, .19, .032, .014, 2)
        const sliderGeo = bevelBoxGeo(T, .08, .182, .188, .02, .010, 2)
        const bars = palette.map((color, i) => {
            const bar = group(p, -1.10, 0, 0)
            const tail = group(bar)
            box(tail, mat(color, .30, .32), .5, 0, 0, 1, .20, .17)
            box(tail, glowMat(color), .5, .09, .09, 1, .02, .014)
            box(tail, dark, .5, -.092, .005, 1, .022, .178)
            mesh(bar, sliderGeo, leicaSilver, -.08, 0, 0)
            box(bar, glowMat(color), -.08, 0, .098, .042, .126, .014)
            const tip = group(bar)
            mesh(tip, tipCaseGeo, gunmetal, .01, 0, 0)
            box(tip, leicaSilver, .01, 0, .088, .32, .182, .016)
            const panel = screen(tip, .01, 0, .102, .27, .142, 128, true)
            label(panel, '0' + (i + 1), '#f4f0e8', '#141c27')
            return { bar, tail, tip }
        })
        const months = [[84, 65, 57, 45, 25], [61, 88, 38, 72, 48], [95, 60, 70, 78, 92], [70, 82, 94, 45, 87], [52, 64, 66, 87, 93], [85, 75, 47, 65, 83]]
        let month = 0, pos = 1
        const start = months[0].slice()
        const values = start.slice()
        function draw() {
            const e = ease(pos)
            for (let i = 0; i < 5; i++) values[i] = lerp(start[i], months[month][i], e)
            for (let i = 0; i < 5; i++) {
                const { bar, tail, tip } = bars[i]
                let rank = 0, crossing = 0
                for (let j = 0; j < 5; j++) {
                    if (i === j) continue
                    rank += ease(.5 + (values[j] - values[i]) / 5.9)
                    const c = 1 - ease((Math.abs(values[j] - values[i]) - 2.9) / 4)
                    if (c > crossing) crossing = c
                }
                bar.position.y = 2.26 - rank * .314
                bar.position.z = .052 + i * (.021 + .172 * crossing)
                tail.scale.x = tip.position.x = values[i] * .0222
            }
        }
        const title = () => label(index, 'DEMO   /   0' + (month + 1) + ' 月   ·   模拟排名', '#f0b69c', '#141c27')
        title()
        draw()
        return {
            label: () => '推进一个月',
            toggle() {
                month = (month + 1) % months.length
                for (let i = 0; i < 5; i++) start[i] = values[i]
                pos = reduced ? 1 : 0
                title()
                draw()
            },
            tick(dt) { if (pos < 1) { pos = clamp(pos + dt / 1.25); draw() } }
        }
    })

    setup('trending', (p, light) => {
        table(p, light, 2.75, 1.14)
        const languages = ['TS', 'PY', 'GO']
        const colors = ['#9cc4e4', '#e8c07e', '#8ed0ba']
        const uprightGeo = bevelBoxGeo(T, .062, 2.04, .22, .016, .010, 2)
        const shelfGeo = bevelSlabGeo(T, .78, .048, .84, .04, .012, 2)
        const headerGeo = bevelBoxGeo(T, .74, .34, .065, .038, .014, 2)
        for (const ux of [-1.27, -.42, .42, 1.27]) {
            mesh(p, uprightGeo, leicaSilver, ux, 1.72, -.38, 1, 1, 1, true)
            box(p, gunmetal, ux, .72, -.38, .12, .05, .28)
        }
        mesh(p, bevelSlabGeo(T, 2.62, .064, .24, .04, .016, 2), leicaSilver, 0, 2.74, -.38, 1, 1, 1, true)
        for (const i of [-1, 0, 1]) {
            const cx = i * .84
            box(p, slate, cx, 1.72, -.40, .77, 1.98, .16)
            mesh(p, headerGeo, gunmetal, cx, 2.55, -.28)
            box(p, brass, cx, 2.725, -.255, .62, .016, .018)
            label(screen(p, cx, 2.55, -.243, .64, .25, 160, true), languages[i + 1], colors[i + 1], '#141c27')
            for (let j = 0; j < 3; j++) {
                const sy = .83 + j * .54
                mesh(p, shelfGeo, pearlTi, cx, sy, -.09)
                box(p, dark, cx, sy + .028, -.09, .72, .014, .78)
                for (const sx of [-1, 1]) box(p, chrome, cx + sx * .362, sy + .035, -.09, .015, .018, .76)
            }
        }
        const cardBodyGeo = bevelBoxGeo(T, .70, .38, .68, .042, .016, 2)
        const cards = Array.from({ length: 9 }, (_, i) => {
            const card = group(p)
            const lang = (i + Math.floor(i / 3)) % 3
            const langColor = colors[lang]
            mesh(card, cardBodyGeo, gunmetal, 0, 0, 0)
            box(card, leicaSilver, 0, .192, 0, .68, .016, .66)
            box(card, leicaSilver, 0, -.192, 0, .68, .016, .66)
            box(card, brass, .04, -.145, .36, .34, .022, .036)
            for (const hx of [-.11, .19]) box(card, leicaSilver, hx, -.145, .345, .022, .022, .028)
            box(card, glowMat(langColor), -.292, .015, .346, .030, .25, .016)
            const panel = screen(card, .035, .028, .346, .52, .21, 224, true)
            panel.paint((c, w, h) => {
                c.fillStyle = '#141c27'
                c.fillRect(0, 0, w, h)
                text(c, languages[lang] + '  ·  0' + (i + 1), w * .5, h * .40, h * .44, langColor, w * .88)
                c.fillStyle = 'rgba(255,255,255,0.14)'
                c.fillRect(w * .14, h * .74, w * .72, h * .09)
                c.fillStyle = langColor
                c.fillRect(w * .14, h * .74, w * (.32 + ((i * 19) % 40) * .01), h * .09)
            })
            return { card, lang }
        })
        return switcher('trending', '恢复上榜顺序', u => {
            cards.forEach(({ card, lang }, i) => {
                const row = Math.floor(i / 3), t = ease((u - .12 * row) / .76)
                const advance = ease(t / .29) - ease((t - .71) / .29)
                const slide = advance * (Math.abs(lang - i % 3) === 2 ? 1.26 : .45)
                card.position.set(
                    lerp(i % 3 - 1, lang - 1, ease((t - .29) / .42)) * .84,
                    1.07 + row * .54,
                    -.09 + slide
                )
            })
        }, 1.55)
    })

    setup('news', (p, _light) => {
        // Turned LatheGeometry aerospace titanium + walnut + champagne-gold armillary globe pedestal
        addGroundAo(p, 1.38, 2.08)
        const newsBaseGeo = latheGeo(T, [
            [1.10, 0], [1.10, .032], [1.02, .11], [.96, .13], [.96, .22],
            [.86, .26], [.80, .42], [.66, .46], [.54, .50], [0, .50]
        ], 48)
        mesh(p, newsBaseGeo, pearlTi, 0, 0, 0, 1, 1, 1, true)
        mesh(p, latheGeo(T, [[.985, .21], [.985, .25], [.94, .268], [.89, .268], [.89, .21]], 48), brass, 0, 0, 0)
        bevelCylinder(p, walnut, 0, .36, 0, .80, .14)
        cylinder(p, brass, 0, .48, 0, .54, .04)
        mesh(p, bevelBoxGeo(T, .30, .10, .24, .035, .014, 2), leicaSilver, 0, .53, 0)

        const tilt = group(p, 0, 1.66, 0)
        tilt.rotation.z = -.32
        ring(tilt, brass, 0, 0, 0, 1.20, .036)
        ring(tilt, leicaSilver, 0, 0, 0, 1.155, .012)
        const eq = ring(tilt, brass, 0, 0, 0, 1.22, .014)
        eq.rotation.x = half
        for (const sy of [-1, 1]) {
            cylinder(tilt, chrome, 0, sy * 1.11, 0, .032, .20)
            cylinder(tilt, brass, 0, sy * 1.22, 0, .058, .05)
        }
        const globe = group(tilt)
        const atlas = canvasMap(T, 1024, 512, (c) => {
            const ocean = c.createLinearGradient(0, 0, 0, 512)
            ocean.addColorStop(0, '#162436')
            ocean.addColorStop(.5, '#101b2a')
            ocean.addColorStop(1, '#0b1320')
            c.fillStyle = ocean
            c.fillRect(0, 0, 1024, 512)
            c.strokeStyle = 'rgba(214,190,148,0.22)'
            c.lineWidth = 1.2
            for (let i = 1; i < 24; i++) { c.beginPath(); c.moveTo(i * 1024 / 24, 0); c.lineTo(i * 1024 / 24, 512); c.stroke() }
            for (let i = 1; i < 12; i++) { c.beginPath(); c.moveTo(0, i * 512 / 12); c.lineTo(1024, i * 512 / 12); c.stroke() }

            const tile = document.createElement('canvas')
            tile.width = 8
            tile.height = 8
            const tc = tile.getContext('2d')!
            tc.fillStyle = '#d4e4ec'
            tc.fillRect(2, 2, 3.2, 3.2)
            const dotPattern = c.createPattern ? c.createPattern(tile, 'repeat') : null

            const continents = [
                [[3, 24], [15, 11], [25, 17], [29, 25], [21, 37], [24, 46], [15, 40], [11, 28]],
                [[22, 46], [28, 47], [35, 56], [27, 77], [24, 65]],
                [[44, 41], [52, 33], [58, 43], [63, 55], [54, 71], [49, 58], [44, 54]],
                [[45, 27], [54, 16], [73, 13], [94, 19], [85, 24], [80, 42], [75, 45], [69, 37], [67, 47], [58, 34], [47, 35]],
                [[80, 59], [88, 55], [93, 68], [83, 70]],
                [[30, 12], [38, 9], [36, 20], [32, 23]]
            ]
            for (const polygon of continents) {
                c.beginPath()
                for (const [x, y] of polygon) c.lineTo(x * 10.24, y * 5.12)
                c.closePath()
                c.fillStyle = '#22455e'
                c.fill()
                if (dotPattern) {
                    c.fillStyle = dotPattern
                    c.fill()
                }
                c.strokeStyle = 'rgba(222,188,132,0.62)'
                c.lineWidth = 2
                c.stroke()
            }
        })
        orb(globe, material(atlas, true), 0, 0, 0, 1.005)
        const atmo = orb(globe, matteGlass, 0, 0, 0, 1.045)
        atmo.renderOrder = 2
        const path = new T.CatmullRomCurve3([[-.92, .32, .35], [-.62, .99, .74], [.12, .83, 1.06], [.6, .47, .74]].map(v => new T.Vector3(...v)))
        mesh(globe, new T.TubeGeometry(path, 56, .014, 10, false), amber, 0, 0, 0)
        const pulse = group(globe)
        orb(pulse, warmWhite, 0, 0, 0, .062)
        ring(pulse, amber, 0, 0, 0, .092, .01)
        const vPulse = new T.Vector3()
        for (const v of [0, 1]) {
            const beacon = orb(globe, amber, 0, 0, 0, .042)
            path.getPoint(v, beacon.position)
        }
        // Beveled brushed-aluminum editorial lectern console
        const consoleGroup = group(p, 0, .44, .88)
        consoleGroup.rotation.x = -.32
        mesh(consoleGroup, bevelBoxGeo(T, 1.78, .40, .07, .05, .018, 2), leicaSilver, 0, 0, .005)
        mesh(consoleGroup, bevelBoxGeo(T, 1.70, .34, .14, .04, .016, 2), gunmetal, 0, 0, 0)
        box(consoleGroup, brass, 0, .205, .048, 1.50, .015, .016)
        const badge = screen(consoleGroup, 0, 0, .078, 1.58, .27, 512, true)
        let last = -1
        return switcher('news', '返回消息源', u => {
            globe.rotation.y = -.7 * u + .35
            path.getPoint(u, vPulse)
            pulse.position.copy(vPulse)
            const i = Math.min(3, Math.floor(u * 3.8))
            if (i !== last) label(badge, ['01   海外线索', '02   核实来源', '03   编写草稿', '04   人工审核'][i], '#e0ecf4', '#141c27')
            last = i
        }, 4.5)
    })

    setup('tracking', (p, light) => {
        table(p, light, 2.61, 1.28)
        const colGeo = bevelBoxGeo(T, .105, 1.92, .22, .024, .012, 2)
        for (const sx of [-1.24, 1.24]) {
            mesh(p, colGeo, leicaSilver, sx, 1.62, -.39, 1, 1, 1, true)
            box(p, gunmetal, sx, .71, -.39, .16, .04, .28)
        }
        mesh(p, bevelBoxGeo(T, 2.50, 1.90, .18, .08, .024, 2), gunmetal, 0, 1.63, -.39, 1, 1, 1, true)
        mesh(p, bevelSlabGeo(T, 2.62, .058, .24, .04, .016, 2), leicaSilver, 0, 2.58, -.39)
        box(p, brass, 0, 2.615, -.30, 2.14, .016, .018)
        const field = screen(p, 0, 1.65, -.288, 2.30, 1.62, 512, true)
        field.paint((c, w, h) => {
            const bg = c.createRadialGradient(w * .5, h * .5, 12, w * .5, h * .5, w * .65)
            bg.addColorStop(0, '#1a2534')
            bg.addColorStop(1, '#101722')
            c.fillStyle = bg
            c.fillRect(0, 0, w, h)
            c.strokeStyle = 'rgba(186,178,162,0.24)'
            c.lineWidth = 1
            for (let i = 0; i <= w; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke() }
            for (let j = 0; j < h; j += 32) { c.beginPath(); c.moveTo(0, j); c.lineTo(w, j); c.stroke() }
            c.strokeStyle = 'rgba(226,194,142,0.52)'
            c.beginPath(); c.moveTo(w * .5 - 18, h * .5); c.lineTo(w * .5 + 18, h * .5); c.stroke()
            c.beginPath(); c.moveTo(w * .5, h * .5 - 18); c.lineTo(w * .5, h * .5 + 18); c.stroke()
            c.beginPath(); c.ellipse(w * .5, h * .5, w * .36, h * .313, 0, 0, turn)
            c.strokeStyle = '#ceb284'; c.setLineDash([9, 6]); c.lineWidth = 2; c.stroke()
        })
        const subject = group(p, 0, 0, -.054)
        orb(subject, gold, 0, 0, 0, .13)
        ring(subject, amber, 0, 0, 0, .162, .012)
        const ring2 = ring(subject, chrome, 0, 0, 0, .19, .008)
        ring2.rotation.x = half * .7
        const lens = group(p, 0, 1.65, .28)
        mesh(lens, plane, matteGlass, 0, 0, -.01, .50, .38, 1).renderOrder = 2
        const brkV = bevelBoxGeo(T, .052, .165, .064, .014, .008, 1)
        const brkH = bevelBoxGeo(T, .178, .052, .064, .014, .008, 1)
        for (const a of [-1, 1]) {
            for (const b of [-1, 1]) {
                mesh(lens, brkV, gunmetal, .258 * a, .186 * b, 0)
                mesh(lens, brkH, gunmetal, .186 * a, .254 * b, 0)
                box(lens, brass, .258 * a, .186 * b, .036, .022, .135, .012)
                box(lens, brass, .186 * a, .254 * b, .036, .145, .022, .012)
            }
        }
        const hud = group(p, 0, .80, .40)
        hud.rotation.x = -.42
        mesh(hud, bevelBoxGeo(T, 1.72, .27, .05, .04, .012, 2), leicaSilver, 0, 0, .006)
        mesh(hud, bevelBoxGeo(T, 1.66, .24, .10, .035, .012, 2), gunmetal, 0, 0, 0)
        const badge = screen(hud, 0, 0, .056, 1.54, .18, 512, true)
        let t = 0, on = false
        function mode() { label(badge, on ? 'FOLLOW   /   平滑跟随' : 'FIXED   /   固定取景', on ? '#9ae4ca' : '#ecc080', '#141c27') }
        mode()
        return {
            label: () => on ? '固定取景框' : '开启平滑跟随',
            toggle() { on = !on; mode() },
            tick(dt) {
                if (on || !reduced) t += dt * 1.65
                subject.position.set(.86 * Math.cos(t), 1.65 + .51 * Math.sin(t), -.054)
                ring2.rotation.y += dt * 1.4
                lens.position.x = T.MathUtils.damp(lens.position.x, on ? subject.position.x : 0, 7, dt)
                lens.position.y = T.MathUtils.damp(lens.position.y, on ? subject.position.y : 1.65, 7, dt)
            }
        }
    })

    setup('paper', (p, light) => {
        table(p, light, 2.38, 1.45)
        const strutGeo = bevelBoxGeo(T, .072, 1.28, .082, .016, .010, 2)
        for (const sx of [-.64, .64]) {
            const strut = mesh(p, strutGeo, leicaSilver, sx, 1.28, -.32, 1, 1, 1, true)
            strut.rotation.x = .32
            box(p, gunmetal, sx, .715, -.50, .14, .04, .16)
        }
        const book = group(p, 0, 1.68, .02)
        book.rotation.x = -.15
        // Beveled aerospace titanium & walnut architectural drafting easel
        mesh(book, bevelBoxGeo(T, 1.88, 2.22, .06, .08, .022, 2), leicaSilver, 0, 0, -.13, 1, 1, 1, true)
        mesh(book, bevelBoxGeo(T, 1.80, 2.14, .09, .06, .018, 2), walnut, 0, 0, -.15)
        mesh(book, bevelSlabGeo(T, 1.84, .056, .24, .04, .014, 2), brass, 0, -1.07, -.02)
        const clampGeo = bevelBoxGeo(T, .16, .065, .07, .018, .010, 1)
        for (const cx of [-.56, .56]) mesh(book, clampGeo, brass, cx, 1.03, .04)
        for (let i = 0; i < 4; i++) {
            box(book, i % 2 ? porcelain : silver, i * .014 - .026, 0, -.072 + .028 * i, 1.64, 2.02, .026)
        }
        const rows = [.98, .64, 1.14, 1.21, 1.06, .8, 1.09, 1.12, 1.16, .77, .95]
        const lines = rows.map((w, i) => {
            const line = group(book)
            box(line, !i || i === 5 ? dark : gunmetal, w / 2, 0, 0, w, !i ? .09 : i === 5 ? .066 : .032, .022)
            if (i === 0 || i === 5) box(line, brass, -.035, 0, .005, .028, i === 0 ? .09 : .066, .026)
            return line
        })
        for (const x of [-.65, .65]) {
            box(book, brass, x, 0, .048, .014, 1.84, .018)
            for (let t = -8; t <= 8; t += 2) box(book, steel, x + (x > 0 ? .032 : -.032), t * .10, .048, .045, .008, .012)
        }
        mesh(book, bevelBoxGeo(T, .78, .195, .036, .035, .010, 2), leicaSilver, .35, -.88, .046)
        mesh(book, bevelBoxGeo(T, .74, .168, .058, .03, .010, 2), gunmetal, .35, -.88, .052)
        const badge = screen(book, .35, -.88, .086, .66, .13, 256, true)
        let done = false
        label(badge, '待排版', '#ccdced', '#141c27')
        return switcher('paper', '恢复草稿格式', u => {
            lines.forEach((line, i) => {
                const startX = -.586 + Math.sin(2.43 * i) * .174, endX = i === 0 ? -.49 : i === 1 || i === 6 ? -.49 : -.6
                line.position.set(lerp(startX, endX, u), .81 - i * .142 - (i > 4 ? .07 : 0) + Math.cos(1.671 * i) * .054 * (1 - u), .054)
                line.rotation.z = .072 * Math.cos(i * 4.7) * (1 - u)
                line.scale.y = lerp(.71 + ((i + 2) % 4) * .286, 1, u)
            })
            if (done !== (u > .982)) {
                done = u > .982
                label(badge, done ? '✓  正文一致' : '待排版', done ? '#94e4c8' : '#ccdced', '#141c27')
            }
        }, 1.16)
    })

    setup('ledger', (p, light) => {
        table(p, light, 2.74, 1.38)
        const hues = ['#eed69c', '#a2cce0', '#e4a69a']
        const metals = [
            gold,
            mat('#84aec4', .26, .76),
            mat('#d28864', .28, .74)
        ]
        const amounts = [8, 4, 6]
        const wellGeo = latheGeo(T, [[.42, 0], [.42, .055], [.395, .082], [.35, .082], [.35, .04], [0, .04]], 40)
        const coinGeo = latheGeo(T, [
            [0, -.054], [.295, -.054], [.326, -.036], [.326, .036], [.295, .056], [.25, .056], [.23, .046], [0, .046]
        ], 36)
        const sleeveGeo = new T.CylinderGeometry(.395, .395, 1.24, 36, 1, true)
        const plaqueFrameGeo = bevelBoxGeo(T, .78, .30, .055, .04, .012, 2)
        const plaqueBodyGeo = bevelBoxGeo(T, .74, .27, .12, .035, .012, 2)
        let k = 0
        const tokens = amounts.flatMap((amount, j) => {
            const x = (j - 1) * .818
            const catGlow = glowMat(hues[j])
            mesh(p, wellGeo, pearlTi, x, .697, -.06)
            ring(p, brass, x, .782, -.06, .395, .012).rotation.x = half
            const sleeve = new T.Mesh(sleeveGeo, matteGlass)
            sleeve.position.set(x, 1.39, -.06)
            sleeve.renderOrder = 2
            p.add(sleeve)
            ring(p, leicaSilver, x, 2.01, -.06, .396, .012).rotation.x = half
            const plaque = group(p, x, .83, .51)
            plaque.rotation.x = -.32
            mesh(plaque, plaqueFrameGeo, leicaSilver, 0, 0, -.008)
            mesh(plaque, plaqueBodyGeo, gunmetal, 0, 0, 0)
            box(plaque, catGlow, 0, .14, .05, .40, .012, .014)
            const tag = screen(plaque, 0, 0, .068, .64, .20, 224, true)
            label(tag, ['餐饮', '交通', '其他'][j], hues[j], '#141c27')
            return Array.from({ length: amount }, (_, i) => {
                const token = group(p)
                mesh(token, coinGeo, metals[j], 0, 0, 0)
                cylinder(token, chrome, 0, -.052, 0, .326, .014)
                return { token, x, j, i, k: k++ }
            })
        })
        return switcher('ledger', '合并账单', u => {
            for (const { token, x, j, i, k } of tokens) {
                const t = ease((u - k * .023) / .60)
                const slide = Math.sin(t * Math.PI)
                token.position.set(
                    lerp(((k + 1) % 3 - 1) * .818, x, t),
                    .843 + lerp(Math.floor(k / 3), i, t) * .131 + slide * (1.32 + .072 * i),
                    -.067 + slide * (j - 1) * .58
                )
                token.rotation.z = .60 * slide * (j - 1)
            }
        }, 2)
    })

    let print: Panel, hasPicture = false
    setup('photo', (p, light) => {
        // Flagship Leica M-series inspired rangefinder collector sculpture:
        // Stadium-profile beveled ExtrudeGeometry body + multi-stepped LatheGeometry prime lens
        // + beveled tripod gimbal head (total top <= 2.55m world).
        table(p, light, 2.52, 1.44)

        // Turned LatheGeometry quick-release precision tripod gimbal head
        const gimbalHeadGeo = latheGeo(T, [
            [.38, 0], [.38, .025], [.34, .072], [.31, .08], [.22, .11],
            [.205, .31], [.26, .34], [.26, .365], [0, .365]
        ], 40)
        mesh(p, gimbalHeadGeo, gunmetal, 0, .697, 0, 1, 1, 1, true)
        cylinder(p, chrome, 0, .775, 0, .325, .018)
        mesh(p, bevelSlabGeo(T, .66, .076, .46, .06, .018, 2), leicaSilver, 0, 1.06, 0, 1, 1, 1, true)
        const knobGeo = latheGeo(T, [[0, -.055], [.048, -.055], [.056, -.035], [.056, .035], [.048, .055], [0, .055]], 24)
        const lockKnob = mesh(p, knobGeo, brass, .39, 1.06, 0)
        lockKnob.rotation.z = half

        const camera = group(p, 0, 1.56, 0)
        // Classic Leica M-series stadium silhouette: rounded ends + 3-segment beveled top & bottom plates!
        mesh(camera, bevelSlabGeo(T, 2.02, .90, .59, .29, .018, 2), leatherette, 0, -.03, 0, 1, 1, 1, true)
        mesh(camera, bevelSlabGeo(T, 2.08, .18, .63, .31, .032, 3), leicaSilver, 0, .435, 0, 1, 1, 1, true)
        mesh(camera, bevelSlabGeo(T, 2.07, .096, .625, .308, .026, 3), leicaSilver, 0, -.505, 0, 1, 1, 1, true)

        // Sculpted beveled ergonomic front grip with subtle titanium ribs
        mesh(camera, bevelBoxGeo(T, .26, .84, .18, .08, .024, 2), leatherette, -.74, -.04, .29)
        for (let i = 0; i < 6; i++) box(camera, gunmetal, -.82 + i * .032, -.04, .382, .010, .60, .014)

        // Precision chrome strap lugs on rounded flanks
        for (const side of [-1, 1]) {
            const lug = cylinder(camera, chrome, side * 1.045, .28, 0, .038, .055)
            lug.rotation.z = half
            ring(camera, chrome, side * 1.078, .28, 0, .058, .01).rotation.y = half
        }

        // Beveled EVF / rangefinder crown hump + recessed chrome hot-shoe
        mesh(camera, bevelBoxGeo(T, .60, .185, .50, .075, .026, 2), leicaSilver, 0, .585, -.02, 1, 1, 1, true)
        mesh(camera, bevelSlabGeo(T, .28, .024, .28, .03, .006, 1), dark, 0, .688, -.02)
        for (const sx of [-.12, .12]) box(camera, chrome, sx, .698, -.02, .032, .022, .25)

        // Recessed front optical rangefinder windows, bright-frame illuminator & Leica self-timer lever
        const winBezelGeo = bevelBoxGeo(T, .26, .12, .032, .022, .008, 2)
        mesh(camera, winBezelGeo, gunmetal, -.46, .435, .312)
        box(camera, lensGlass, -.46, .435, .326, .20, .082, .01)
        const illBezelGeo = bevelBoxGeo(T, .15, .105, .030, .020, .008, 2)
        mesh(camera, illBezelGeo, gunmetal, .46, .435, .312)
        box(camera, matteGlass, .46, .435, .326, .105, .072, .01)
        // Classic brushed-brass recessed emblem dot + precision chrome self-timer lever on front body
        dial(camera, brass, .68, .435, .316, .040, .014)
        dial(camera, chrome, .66, .06, .302, .052, .026)
        const timerLever = mesh(camera, bevelBoxGeo(T, .042, .24, .022, .014, .006, 2), leicaSilver, .66, -.04, .322)
        timerLever.rotation.z = .16

        // Turned LatheGeometry knurled top-plate shutter speed dial, soft-release & exposure dial
        const dialTopGeo = latheGeo(T, [
            [0, 0], [.175, 0], [.175, .082], [.155, .102], [0, .102]
        ], 36)
        mesh(camera, dialTopGeo, brass, .70, .52, 0)
        for (let k = 0; k < 18; k++) {
            const a = k * turn / 18
            const flute = box(camera, gold, .70 + Math.cos(a) * .176, .562, Math.sin(a) * .176, .011, .072, .011)
            flute.rotation.y = -a
        }
        // Stepped shutter collar & concave brass soft-release button
        mesh(camera, latheGeo(T, [[.085, 0], [.085, .035], [.062, .052], [.062, .078], [.048, .084], [0, .078]], 28), chrome, .70, .615, 0)
        cylinder(camera, brass, .70, .695, 0, .044, .016)
        // Left exposure / ISO dial & rewind crank boss
        mesh(camera, dialTopGeo, leicaSilver, -.68, .52, 0)
        cylinder(camera, brass, -.68, .626, 0, .125, .018)

        // Multi-stepped turned LatheGeometry prime lens barrel + 45° beveled metal lens hood + curved AR glass!
        const lensBarrelGeo = latheGeo(T, [
            [.555, .295], [.555, .365], [.51, .395], [.485, .41], [.485, .515],
            [.515, .535], [.515, .625], [.48, .645], [.47, .745],
            [.505, .795], [.505, .865], [.46, .875], [.41, .815], [.36, .80]
        ], 56)
        lensBarrelGeo.rotateX(half)
        mesh(camera, lensBarrelGeo, gunmetal, 0, -.04, 0, 1, 1, 1, true)

        // Chrome bayonet mount collar & champagne-brass chamfered aperture ring
        const bayonetGeo = latheGeo(T, [[.562, .295], [.562, .352], [.532, .372], [.50, .372]], 56)
        bayonetGeo.rotateX(half)
        mesh(camera, bayonetGeo, chrome, 0, -.04, 0)
        const apertureRingGeo = latheGeo(T, [[.518, .535], [.518, .622], [.495, .640], [.495, .522]], 56)
        apertureRingGeo.rotateX(half)
        mesh(camera, apertureRingGeo, brass, 0, -.04, 0)
        // Brushed-silver chamfered front lens hood accent lip
        const hoodTrimGeo = latheGeo(T, [[.512, .798], [.512, .862], [.475, .878], [.445, .860]], 56)
        hoodTrimGeo.rotateX(half)
        mesh(camera, hoodTrimGeo, leicaSilver, 0, -.04, 0)

        // 28 precision knurled focus grip ridges around the lens barrel
        for (let k = 0; k < 28; k++) {
            const a = k * turn / 28
            const rib = box(camera, chrome, Math.cos(a) * .492, -.04 + Math.sin(a) * .492, .462, .014, .014, .084)
            rib.rotation.z = a
        }
        // Inner dark aperture iris ring + curved convex AR-coated front lens element (standard PBR!)
        dial(camera, dark, 0, -.04, .792, .375, .022)
        ring(camera, chrome, 0, -.04, .808, .285, .009)
        const curvedGlassGeo = new T.SphereGeometry(1.15, 40, 16, 0, turn, 0, .32)
        curvedGlassGeo.rotateX(half)
        const frontElement = new T.Mesh(curvedGlassGeo, lensGlass)
        frontElement.position.set(0, -.04, -.29)
        frontElement.renderOrder = 2
        camera.add(frontElement)
        orb(camera, warmWhite, -.11, .055, .845, .030)

        // Rear beveled LCD print viewer & machined controls
        const back = group(camera, 0, 0, -.302)
        back.rotation.y = Math.PI
        mesh(back, bevelBoxGeo(T, 1.54, .88, .022, .045, .009, 2), leicaSilver, -.13, -.04, -.002)
        mesh(back, bevelBoxGeo(T, 1.48, .82, .026, .035, .008, 2), gunmetal, -.13, -.04, .008)
        print = screen(back, -.13, -.04, .024, 1.40, .76, 1024, true)
        label(print, '等待第一张照片', '#9ee4cc', '#121822')
        mesh(back, bevelBoxGeo(T, .28, .17, .065, .035, .014, 2), leatherette, 0, .58, .028)
        box(back, lensGlass, 0, .58, .062, .19, .11, .01)
        for (let i = 0; i < 4; i++) dial(back, i === 0 ? brass : leicaSilver, .79, .26 - i * .175, .012, .045, .048)
        ring(back, chrome, .79, -.26, .028, .112, .016)
        dial(back, gunmetal, .79, -.26, .018, .092, .028)

        return {
            label: () => '打开取景器',
            toggle() { },
            tick(dt) {
                const target = hasPicture ? Math.PI : -.25
                camera.rotation.y = reduced ? target : T.MathUtils.damp(camera.rotation.y, target, 5, dt)
            }
        }
    })

    function picture(image: HTMLCanvasElement) {
        hasPicture = true
        print.paint((c, w, h) => {
            const fit = Math.min(w / image.width, h / image.height)
            c.fillStyle = '#0a0f16'
            c.fillRect(0, 0, w, h)
            const a = image.width * fit, b = image.height * fit
            c.drawImage(image, (w - a) / 2, (h - b) / 2, a, b)
        })
    }

    setup('essay', (p, _light) => {
        // Turned LatheGeometry aerospace titanium diorama basin + champagne-gold bevel rim + glass cylinder
        addGroundAo(p, 1.62, 2.08)
        const basinGeo = latheGeo(T, [
            [1.34, 0], [1.34, .035], [1.28, .11], [1.24, .14], [1.24, .28], [1.28, .315], [1.25, .34], [0, .34]
        ], 56)
        mesh(p, basinGeo, pearlTi, 0, 0, 0, 1, 1, 1, true)
        mesh(p, latheGeo(T, [[1.285, .29], [1.285, .325], [1.245, .34], [1.21, .34], [1.21, .29]], 56), brass, 0, 0, 0)
        const tankWall = new T.Mesh(new T.CylinderGeometry(1.245, 1.245, 1.06, 56, 1, true), matteGlass)
        tankWall.position.y = .86
        tankWall.renderOrder = 3
        p.add(tankWall)
        ring(p, leicaSilver, 0, 1.39, 0, 1.248, .014).rotation.x = half

        const basalt = mat('#5c6672', .84, .06)
        const rock = mat('#8a949e', .86, .04)
        const grass = mat('#569482', .90, .03)
        const island = new T.DodecahedronGeometry(1, 0)
        for (const [x, y, z, w, h] of [
            [0, .64, 0, .92, .88],
            [-.64, .54, .23, .55, .60],
            [.49, .56, -.40, .79, .75],
            [.64, .57, .43, .48, .51]
        ]) {
            const piece = group(p, x, y, z)
            mesh(piece, island, basalt, 0, -.14, 0, w * 1.06, h * .65, w * .98)
            mesh(piece, island, rock, 0, 0, 0, w, h, w * .91)
            mesh(piece, island, grass, 0, h * .665, 0, w * .74, h * .33, w * .69)
        }
        box(p, walnut, -.54, .66, .66, .16, .03, .52).rotation.y = -.45
        for (const dz of [-.18, .18]) cylinder(p, brass, -.54 + dz * .4, .50, .66 + dz * .85, .022, .32)

        const tower = group(p, .125, 1.30, -.047)
        const coral = mat('#dc6456', .52, .16)
        for (let i = 0; i < 4; i++) {
            mesh(tower, new T.CylinderGeometry(.222 - i * .024, .248 - i * .024, .23, 24), i % 2 ? coral : porcelain, 0, .115 + i * .228, 0)
        }
        bevelCylinder(tower, gunmetal, 0, .945, 0, .286, .095)
        ring(tower, brass, 0, 1.04, 0, .272, .012).rotation.x = half
        for (let k = 0; k < 8; k++) {
            const a = k * turn / 8
            cylinder(tower, leicaSilver, Math.cos(a) * .268, 1.01, Math.sin(a) * .268, .01, .085)
        }
        cylinder(tower, amber, 0, 1.12, 0, .105, .24)
        const lanternGlass = cylinder(tower, matteGlass, 0, 1.12, 0, .152, .25)
        lanternGlass.renderOrder = 2
        for (const x of [-1, 1]) {
            for (const z of [-1, 1]) box(tower, gunmetal, x * .115, 1.125, z * .115, .022, .28, .022)
        }
        mesh(tower, new T.ConeGeometry(.24, .22, 24), coral, 0, 1.36, 0)
        cylinder(tower, brass, 0, 1.52, 0, .014, .16)
        orb(tower, amber, 0, 1.60, 0, .032)

        const water = group(p)
        const sea = new T.MeshStandardMaterial({
            color: '#248db3', roughness: .15, metalness: .22,
            transparent: true, opacity: .60, envMapIntensity: 1.5, depthWrite: false
        })
        cylinder(water, sea, 0, .5, 0, 1.23, 1)
        ring(water, mint, 0, 1, 0, 1.225, .010).rotation.x = -half
        return switcher('essay', '让水面退去', u => {
            water.scale.y = .178 + u * .72
            water.position.y = .348
        }, 2.45)
    })

    setup('homepage', (p, light) => {
        table(p, light, 2.52, 1.66)
        const easelGeo = bevelBoxGeo(T, .092, .38, .125, .020, .010, 2)
        for (const sign of [-1, 1]) {
            mesh(p, easelGeo, leicaSilver, sign * .62, .88, 0, 1, 1, 1, true)
            box(p, gunmetal, sign * .62, .715, 0, .18, .04, .22)
            box(p, brass, sign * .62, 1.06, 0, .11, .04, .15)
        }
        // Slim rounded beveled anodized aluminum & gunmetal display tablets
        const tabletOuterGeo = bevelBoxGeo(T, 2.22, 1.38, .042, .085, .018, 2)
        const tabletInnerGeo = bevelBoxGeo(T, 2.16, 1.32, .052, .072, .016, 2)
        const pages = Array.from({ length: 3 }, (_, i) => {
            const page = group(p)
            mesh(page, tabletOuterGeo, i === 0 ? leicaSilver : pearlTi, 0, 0, -.010, 1, 1, 1, true)
            mesh(page, tabletInnerGeo, i === 0 ? pearlTi : gunmetal, 0, 0, 0)
            box(page, brass, 0, .695, .008, 1.88, .014, .014)
            const panel = screen(page, 0, 0, .030, 2.04, 1.22, 512, true)
            panel.paint((c, w, h) => {
                c.fillStyle = ['#dcd8d0', '#161f2d', '#1f2b3d'][i]
                c.fillRect(0, 0, w, h)
                c.fillStyle = '#121822'
                c.fillRect(0, 0, w, 34)
                for (let k = 0; k < 3; k++) {
                    c.fillStyle = ['#e48070', '#e6bc72', '#86ccaa'][k]
                    c.beginPath(); c.arc(22 + 18 * k, 17, 4.8, 0, turn); c.fill()
                }
                const ink = i === 0 ? '#1e2630' : '#f0ece4'
                text(c, ['北天   /   想法', '北天   /   项目', '北天   /   照片'][i], 148, 94, 34, ink, 230)
                c.fillStyle = i ? '#d6aa6e' : '#4e6988'
                c.fillRect(38, 128, 72, 5)
                if (i === 0) {
                    c.fillStyle = '#606a78'
                    for (let j = 0; j < 5; j++) c.fillRect(38, 162 + 22 * j, j === 4 ? 222 : 420 - j % 2 * 30, 8)
                } else {
                    for (let k = 0; k < 3; k++) {
                        c.fillStyle = ['#4e7294', '#6994a2', '#cf9464'][k]
                        c.fillRect(38 + 146 * k, 160, 128, 94)
                        c.strokeStyle = 'rgba(234,218,190,0.26)'
                        c.lineWidth = 2
                        c.strokeRect(38 + 146 * k, 160, 128, 94)
                    }
                }
            })
            return page
        })
        return switcher('homepage', '合回首页', u => {
            pages.forEach((page, i) => {
                page.position.set(
                    (1 - i) * u * .355,
                    1.64 + (i - 1) * u * .44 + u * .11,
                    (1 - i) * (.11 + u * .46)
                )
                page.rotation.y = .05 + u * .39
                page.rotation.x = -.09 - u * .035
            })
        })
    })

    // Only static, identical siblings are combined. Articulated groups retain their pivots.
    function batch(parent: any) {
        const buckets = new Map<string, any[]>()
        for (const child of parent.children) {
            if (child.isGroup) { batch(child); continue }
            if (!child.isMesh || child.material.transparent) continue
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
    for (const exhibit of Object.values(exhibits)) batch(exhibit)

    function tick(dt: number, camera: any, opening: boolean) {
        exhibits.mytime.visible = !opening
        const { x, z } = camera.position
        for (const id of galleryIds) {
            const e = exhibits[id]
            const nearby = Math.hypot(x - e.position.x, z - e.position.z)
            e.visible = !opening && (x > 15.3 || z > 3.8 && z < 13.6 || nearby < 13)
            if (e.visible) activities[id].tick?.(dt)
        }
        activities.mytime.tick?.(dt)
    }
    return { activities, tick, picture }
}
