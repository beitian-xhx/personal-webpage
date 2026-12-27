import { stations } from './plan'

let cachedGlow: any = null
let cachedAo: any = null

function getGlowMap(T: any) {
    if (cachedGlow) return cachedGlow
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const gc = canvas.getContext('2d')!
    const grad = gc.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,250,240,1)')
    grad.addColorStop(0.28, 'rgba(226,232,252,0.52)')
    grad.addColorStop(0.58, 'rgba(164,174,230,0.14)')
    grad.addColorStop(1, 'rgba(130,140,200,0)')
    gc.fillStyle = grad
    gc.fillRect(0, 0, 64, 64)
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    cachedGlow = tex
    return cachedGlow
}

function getAoMap(T: any) {
    if (cachedAo) return cachedAo
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128
    const c = canvas.getContext('2d')!
    const g = c.createRadialGradient(64, 64, 8, 64, 64, 64)
    g.addColorStop(0, 'rgba(8,12,18,0.56)')
    g.addColorStop(0.52, 'rgba(8,12,18,0.34)')
    g.addColorStop(0.82, 'rgba(8,12,18,0.10)')
    g.addColorStop(1, 'rgba(8,12,18,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    cachedAo = tex
    return cachedAo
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
        bevelSegments: segs, curveSegments: 8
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

function latheGeo(T: any, profile: [number, number][], segs = 40) {
    const pts = profile.map(([r, y]) => new T.Vector2(r, y))
    const geo = new T.LatheGeometry(pts, segs)
    geo.computeVertexNormals()
    return geo
}

export function robotics(T: any, scene: any, _kit: any) {
    const p = stations.arms
    const root = new T.Group()
    root.position.set(p.x, .15, p.z)
    root.rotation.y = -Math.PI / 2
    root.userData.exhibitId = 'arms'
    scene.add(root)

    // Aerospace titanium-aluminum PBR palette (zero extra shader variants, high specular bevel response)
    const mat = (color: string, roughness: number, metalness: number) =>
        new T.MeshStandardMaterial({ color, roughness, metalness })
    const glow = (color: string) => new T.MeshBasicMaterial({ color, toneMapped: true })

    const orange = mat('#df7624', .28, .32)
    const deckMat = mat('#36404e', .56, .34)
    const gunmetal = mat('#505d6e', .30, .78)
    const darkTrim = mat('#3c4757', .36, .70)
    const pearlTi = mat('#b4c0cf', .32, .68)
    const ivory = mat('#e3e6ec', .34, .18)
    const aluminum = mat('#d4dde8', .24, .84)
    const chrome = mat('#e6edf5', .14, .92)
    const bronze = mat('#d6b482', .25, .85)
    const rubber = mat('#2f3640', .82, .08)
    const warmTrim = glow('#eedcc0')
    const greenLed = glow('#58c88e')
    const redLed = glow('#e0564a')
    const runLedMat = new T.MeshBasicMaterial({ color: '#d8c29a', toneMapped: true })

    const cube = new T.BoxGeometry()
    const axle = new T.CylinderGeometry(1, 1, 1, 28)
    const hexBolt = new T.CylinderGeometry(1, 1, 1, 6)
    const thinRing = new T.TorusGeometry(1, .034, 10, 48)

    function place(parent: any, shape: any, material: any, x: number, y: number, z: number, w = 1, h = 1, d = 1, cast = true) {
        const m = new T.Mesh(shape, material)
        m.scale.set(w, h, d)
        m.position.set(x, y, z)
        m.castShadow = cast
        m.receiveShadow = !!material.isMeshStandardMaterial
        parent.add(m)
        return m
    }
    const boxAt = (parent: any, material: any, x: number, y: number, z: number, w: number, h: number, d: number, cast = true) =>
        place(parent, cube, material, x, y, z, w, h, d, cast)
    const cylAt = (parent: any, material: any, x: number, y: number, z: number, r: number, h: number, cast = true) =>
        place(parent, axle, material, x, y, z, r, h, r, cast)
    const put = (shape: any, material: any, x: number, y: number, z: number, w = 1, h = 1, d = 1, cast = true) =>
        place(root, shape, material, x, y, z, w, h, d, cast)

    // Grounded soft contact AO shadow beneath the entire ARMS optical testbench
    const aoDisc = new T.Mesh(
        new T.PlaneGeometry(4.4, 3.0),
        new T.MeshBasicMaterial({ map: getAoMap(T), transparent: true, depthWrite: false, toneMapped: true })
    )
    aoDisc.rotation.x = -Math.PI / 2
    aoDisc.position.set(0, .006, 0)
    aoDisc.renderOrder = 1
    root.add(aoDisc)

    // Multi-tier rounded beveled aerospace optical breadboard tabletop (gleaming 45° bevels!)
    put(bevelSlabGeo(T, 3.50, .12, 2.24, .16, .028, 2), gunmetal, 0, .79, 0)
    put(bevelSlabGeo(T, 3.64, .068, 2.38, .18, .026, 2), aluminum, 0, .886, 0)
    put(bevelSlabGeo(T, 3.44, .034, 2.18, .14, .014, 2), deckMat, 0, .934, 0, 1, 1, 1, false)
    // Chamfered corner bumper brackets & chrome fasteners
    const bumperGeo = bevelSlabGeo(T, .17, .086, .17, .045, .016, 2)
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            put(bumperGeo, darkTrim, sx * 1.75, .888, sz * 1.12, 1, 1, 1, false)
            boxAt(root, bronze, sx * 1.775, .90, sz * 1.145, .11, .024, .11, false)
            put(hexBolt, chrome, sx * 1.64, .955, sz * 1.01, .022, .014, .022, false)
        }
    }
    // Satin champagne-gold perimeter reveal + understated warm-ivory center status bar
    for (const z of [-1.132, 1.132]) {
        boxAt(root, bronze, 0, .812, z, 3.10, .02, .014, false)
        boxAt(root, warmTrim, 0, .812, z + (z > 0 ? .004 : -.004), .52, .011, .01, false)
    }
    for (const x of [-1.762, 1.762]) boxAt(root, bronze, x, .812, 0, .014, .02, 1.80, false)
    // Brushed alignment guide rails on work surface
    for (const z of [-.42, .42]) boxAt(root, chrome, 0, .954, z, 3.22, .012, .024, false)
    for (const x of [-1.62, 1.62]) boxAt(root, aluminum, x, .953, 0, .028, .01, 1.98, false)

    // Beveled structural titanium legs, turned vibration-isolation feet & lower tie-bars
    const footGeo = latheGeo(T, [[.155, 0], [.155, .022], [.132, .052], [.108, .052], [.108, .088], [.088, .105]], 28)
    const legGeo = bevelBoxGeo(T, .175, .64, .175, .036, .016, 2)
    const collarGeo = bevelSlabGeo(T, .23, .084, .23, .048, .016, 2)
    for (const x of [-1.52, 1.52]) {
        for (const z of [-.94, .94]) {
            put(footGeo, gunmetal, x, 0, z, 1, 1, 1, false)
            put(legGeo, pearlTi, x, .42, z)
            boxAt(root, bronze, x + (x > 0 ? .09 : -.09), .42, z, .014, .54, .048, false)
            put(collarGeo, aluminum, x, .715, z, 1, 1, 1, false)
        }
        put(bevelBoxGeo(T, .078, .078, 1.72, .02, .012, 2), gunmetal, x, .22, 0, 1, 1, 1, false)
    }
    const crossTieGeo = bevelBoxGeo(T, 2.88, .068, .068, .018, .012, 2)
    for (const z of [-.94, .94]) put(crossTieGeo, gunmetal, 0, .22, z, 1, 1, 1, false)

    // Under-table beveled servo controller cabinet with machined aluminum fascia & louvers
    const rack = new T.Group()
    rack.position.set(0, .46, -.34)
    root.add(rack)
    place(rack, bevelBoxGeo(T, 1.24, .48, .66, .055, .022, 2), gunmetal, 0, 0, 0)
    place(rack, bevelBoxGeo(T, 1.14, .40, .032, .036, .01, 2), aluminum, 0, 0, .335, 1, 1, 1, false)
    boxAt(rack, darkTrim, 0, 0, .352, 1.04, .32, .012, false)
    for (let i = 0; i < 6; i++) {
        boxAt(rack, aluminum, -.28 + i * .096, .01, .36, .05, .22, .012, false)
    }
    boxAt(rack, greenLed, .38, .105, .362, .036, .018, .012, false)
    boxAt(rack, warmTrim, .38, .045, .362, .036, .018, .012, false)
    boxAt(rack, runLedMat, .38, -.015, .362, .036, .018, .012, false)

    // Beveled operator E-stop & mode pendant on front-right deck lip
    const pod = new T.Group()
    pod.position.set(1.50, .99, 1.00)
    pod.rotation.x = .24
    root.add(pod)
    place(pod, bevelBoxGeo(T, .28, .076, .18, .035, .014, 2), gunmetal, 0, 0, 0, 1, 1, 1, false)
    place(pod, bevelSlabGeo(T, .24, .016, .145, .025, .005, 2), aluminum, 0, .042, 0, 1, 1, 1, false)
    boxAt(pod, bronze, -.055, .058, 0, .072, .022, .072, false)
    cylAt(pod, redLed, -.055, .082, 0, .028, .028, false)
    boxAt(pod, greenLed, .065, .054, -.025, .034, .012, .022, false)
    boxAt(pod, runLedMat, .065, .054, .025, .034, .012, .022, false)

    // Precision turned LatheGeometry harmonic-drive rotary pedestal & beveled shoulder turret
    const turretBaseGeo = latheGeo(T, [
        [.46, 0], [.46, .032], [.42, .062], [.35, .068], [.34, .21],
        [.315, .245], [.315, .28], [.275, .30], [.275, .37], [.24, .395], [0, .395]
    ], 40)
    put(turretBaseGeo, pearlTi, 0, .95, 0)
    const turretCollarGeo = latheGeo(T, [[.326, 0], [.326, .016], [.312, .032], [.285, .032], [.285, 0]], 40)
    put(turretCollarGeo, bronze, 0, 1.19, 0, 1, 1, 1, false)
    for (let b = 0; b < 8; b++) {
        const a = b * Math.PI / 4 + Math.PI / 8
        put(hexBolt, chrome, Math.cos(a) * .39, 1.014, Math.sin(a) * .39, .024, .02, .024, false)
        const fin = boxAt(root, gunmetal, Math.cos(a) * .335, 1.10, Math.sin(a) * .335, .028, .14, .052, false)
        fin.rotation.y = -a
    }
    const statusRing = new T.Mesh(thinRing, runLedMat)
    statusRing.rotation.x = Math.PI / 2
    statusRing.scale.setScalar(.284)
    statusRing.position.set(0, 1.29, 0)
    root.add(statusRing)
    // Beveled industrial orange shoulder turret with turned side servo motor housings
    put(bevelBoxGeo(T, .31, .23, .25, .055, .022, 2), orange, 0, 1.42, 0)
    const motorGeo = latheGeo(T, [[.086, -.065], [.086, .048], [.072, .068], [.045, .072], [0, .072]], 28)
    for (const sx of [-1, 1]) {
        const motor = put(motorGeo, gunmetal, sx * .195, 1.43, 0, 1, 1, 1, false)
        motor.rotation.z = -sx * Math.PI / 2
        const cap = cylAt(root, bronze, sx * .266, 1.43, 0, .052, .016, false)
        cap.rotation.z = Math.PI / 2
    }
    // Base braided power umbilical from pedestal down to under-table controller
    const umbCurve = new T.CatmullRomCurve3([
        new T.Vector3(-.08, 1.22, -.24),
        new T.Vector3(-.16, 1.12, -.38),
        new T.Vector3(-.20, .94, -.40),
        new T.Vector3(-.18, .72, -.36)
    ])
    const umbMesh = new T.Mesh(new T.TubeGeometry(umbCurve, 20, .026, 10, false), rubber)
    umbMesh.receiveShadow = true
    root.add(umbMesh)
    cylAt(root, aluminum, -.20, .958, -.40, .048, .03, false)

    // 8 beveled workstation feeder/delivery docks & 4 rounded beveled payload blocks
    const dockGeo = bevelSlabGeo(T, .58, .078, .56, .065, .018, 2)
    const blockBodyGeo = bevelBoxGeo(T, .33, .315, .33, .045, .022, 2)
    const blockBandGeo = bevelBoxGeo(T, .344, .062, .344, .048, .012, 2)
    const blockCapGeo = bevelSlabGeo(T, .25, .024, .25, .038, .008, 2)
    const loads: any[] = []
    const hues = ['#dd4e42', '#e4ae38', '#3482c8', '#2aa878']
    for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * .82
        const colorMat = mat(hues[i], .34, .18)
        const dotMat = glow(hues[i])
        for (const z of [-.77, .77]) {
            put(dockGeo, ivory, x, .988, z)
            boxAt(root, darkTrim, x, 1.03, z, .46, .014, .44, false)
            boxAt(root, colorMat, x, 1.04, z, .40, .009, .39, false)
            boxAt(root, dotMat, x, .995, z + (z > 0 ? .284 : -.284), .14, .015, .012, false)
            for (const cx of [-1, 1]) {
                for (const cz of [-1, 1]) {
                    cylAt(root, chrome, x + cx * .225, 1.048, z + cz * .215, .015, .04, false)
                }
            }
        }
        const block = new T.Group()
        block.position.set(x, 1.216, -.77)
        root.add(block)
        place(block, blockBodyGeo, colorMat, 0, 0, 0, 1, 1, 1, false)
        place(block, blockBandGeo, gunmetal, 0, 0, 0, 1, 1, 1, false)
        place(block, blockCapGeo, aluminum, 0, .162, 0, 1, 1, 1, false)
        boxAt(block, dotMat, 0, .176, 0, .082, .008, .082, false)
        loads.push(block)
    }

    // Beveled composite articulated arm links with side stiffeners & parallel cable loom conduits
    const makeLink = (bodyMat: any, w: number, d: number, withLoom: boolean) => {
        const g = new T.Group()
        root.add(g)
        place(g, bevelBoxGeo(T, w, .92, d, .04, .018, 2), bodyMat, 0, 0, 0, 1, 1, 1, false)
        for (const sx of [-1, 1]) {
            boxAt(g, aluminum, sx * (w * .52), 0, 0, .024, .82, d * .56, false)
        }
        boxAt(g, gunmetal, 0, 0, d * .52, w * .52, .58, .02, false)
        if (withLoom) {
            cylAt(g, rubber, 0, 0, -(d * .52 + .034), .028, .84, false)
            for (const cy of [-.28, 0, .28]) {
                boxAt(g, aluminum, 0, cy, -(d * .52 + .022), .07, .024, .065, false)
            }
        }
        return g
    }
    const links = [
        makeLink(orange, .175, .19, true),
        makeLink(ivory, .148, .16, true),
        makeLink(chrome, .095, .095, false)
    ]

    // Turned LatheGeometry chamfered servo joint housings
    const jointGroups = [0, 1, 2].map((idx) => {
        const g = new T.Group()
        root.add(g)
        const r = idx === 2 ? .122 : .164
        const hh = idx === 2 ? .115 : .148
        const drumGeo = latheGeo(T, [
            [0, -hh - .034], [r * .60, -hh - .034], [r * .74, -hh - .014], [r * .92, -hh - .014],
            [r, -hh + .018], [r, hh - .018],
            [r * .92, hh + .014], [r * .74, hh + .014], [r * .60, hh + .034], [0, hh + .034]
        ], 32)
        place(g, drumGeo, gunmetal, 0, 0, 0, 1, 1, 1, false)
        for (const sy of [-1, 1]) {
            cylAt(g, orange, 0, sy * (hh + .038), 0, r * .58, .026, false)
            cylAt(g, chrome, 0, sy * (hh + .055), 0, r * .28, .014, false)
        }
        const led = new T.Mesh(thinRing, idx === 0 ? runLedMat : bronze)
        led.rotation.x = Math.PI / 2
        led.scale.setScalar(r * 1.03)
        g.add(led)
        return g
    })

    // Precision beveled parallel pneumatic gripper assembly
    const gripperBody = new T.Group()
    root.add(gripperBody)
    place(gripperBody, bevelBoxGeo(T, .50, .076, .148, .024, .012, 2), aluminum, 0, -.01, 0, 1, 1, 1, false)
    place(gripperBody, bevelBoxGeo(T, .22, .10, .172, .028, .014, 2), gunmetal, 0, .005, 0, 1, 1, 1, false)
    for (const sz of [-1, 1]) boxAt(gripperBody, chrome, 0, -.045, sz * .045, .46, .018, .018, false)
    boxAt(gripperBody, runLedMat, 0, .005, .09, .08, .018, .01, false)

    const fingerUpperGeo = bevelBoxGeo(T, .056, .085, .135, .014, .008, 2)
    const fingerLowerGeo = bevelBoxGeo(T, .042, .22, .112, .012, .008, 2)
    const fingers = [-1, 1].map((side) => {
        const g = new T.Group()
        root.add(g)
        place(g, fingerUpperGeo, aluminum, 0, .105, 0, 1, 1, 1, false)
        place(g, fingerLowerGeo, gunmetal, 0, -.025, 0, 1, 1, 1, false)
        boxAt(g, rubber, -side * .022, -.055, 0, .016, .155, .096, false)
        return g
    })

    // Reusable scratch vectors — ZERO per-frame allocations inside tick()
    const up = new T.Vector3(0, 1, 0)
    const pivot = new T.Vector3(0, 1.54, 0)
    const vWrist = new T.Vector3()
    const vRadial = new T.Vector3()
    const vDelta = new T.Vector3()
    const vAxis = new T.Vector3()
    const vNormal = new T.Vector3()
    const vElbow = new T.Vector3()
    const vTip = new T.Vector3()
    const vDir = new T.Vector3()
    const points = [pivot, vElbow, vWrist, vTip]

    const clamp = (n: number) => Math.min(1, Math.max(0, n))
    const smooth = (v: number) => {
        const c = clamp(v)
        return c * c * (3 - 2 * c)
    }
    let running = false, t = 0

    function tick(dt: number) {
        if (running) t = (t + dt) % 24
        const move = Math.floor(t / 3), index = move % 4, phase = t / 3 - move, returning = move >= 4
        const f = returning ? -1 : 1
        const x = (index - 1.5) * .82
        const z = f * .77 * (smooth((phase - .32) / .34) * 2 - 1)
        const travel = smooth(phase / .14) - smooth((phase - .21) / .13) + smooth((phase - .64) / .14) - smooth((phase - .85) / .15)
        const y = 2.37 - .8 * travel
        const grip = smooth((phase - .14) / .07) - smooth((phase - .78) / .07)
        const previous = move === 0 ? 3 : index === 0 ? 3 : index - 1
        const currentX = phase < .1 ? ((previous - 1.5) + (index - previous) * smooth(phase / .1)) * .82 : x

        vWrist.set(currentX, y, z)
        if (phase < .10 && index > 0) vWrist.z = f * .77 * (1 - 2 * smooth(phase / .10))
        if (!running) vWrist.set(-.81, 1.94, -.64)

        vRadial.set(vWrist.x, 0, vWrist.z)
        if (vRadial.lengthSq() > 1e-8) vRadial.normalize()
        else vRadial.set(0, 0, 1)

        vDelta.subVectors(vWrist, pivot)
        vAxis.set(-vRadial.z, 0, vRadial.x)
        vNormal.crossVectors(vAxis, vDelta)
        if (vNormal.lengthSq() > 1e-8) vNormal.normalize()
        else vNormal.set(0, 1, 0)

        const reach = Math.sqrt(Math.max(0, 1.14 * 1.14 - vDelta.lengthSq() * .25))
        vElbow.lerpVectors(pivot, vWrist, .5).addScaledVector(vNormal, reach)
        vTip.set(vWrist.x, vWrist.y - .16, vWrist.z)

        for (let i = 0; i < 3; i++) {
            vDir.subVectors(points[i + 1], points[i])
            const len = vDir.length()
            links[i].scale.y = len
            links[i].position.lerpVectors(points[i], points[i + 1], .5)
            if (len > 1e-6) {
                vDir.divideScalar(len)
                links[i].quaternion.setFromUnitVectors(up, vDir)
            }
            jointGroups[i].position.copy(points[i])
            jointGroups[i].quaternion.setFromUnitVectors(up, vAxis)
        }

        gripperBody.position.copy(vTip)
        const spread = .275 - .08 * grip
        fingers[0].position.set(vWrist.x - spread, vWrist.y - .296, vWrist.z)
        fingers[1].position.set(vWrist.x + spread, vWrist.y - .296, vWrist.z)

        for (let i = 0; i < 4; i++) {
            const block = loads[i]
            block.position.x = (i - 1.5) * .82
            block.position.y = 1.216
            block.position.z = (i < index ? 1 : -1) * f * .77
            if (i === index) {
                if (phase > .21 && phase < .78) block.position.set(x, y - .354, z)
                else if (phase >= .78) block.position.z = f * .77
            }
        }

        if (running) {
            const pulse = .80 + .20 * Math.sin(t * 7.5)
            runLedMat.color.setRGB(.95 * pulse, .73 * pulse, .38 * pulse)
        } else {
            runLedMat.color.setRGB(.85, .76, .60)
        }
    }

    tick(0)
    return {
        tick,
        toggle() {
            running = !running
            t = 0
            tick(0)
            return running
        }
    }
}

export function knowledge(T: any, scene: any, _kit: any) {
    const p = stations.mimir
    const root = new T.Group()
    root.position.set(p.x, p.y, p.z)
    root.userData.exhibitId = 'mimir'
    scene.add(root)

    const glow = getGlowMap(T)
    // Aerospace titanium-silver & champagne-gold standard PBR palette
    const titanium = new T.MeshStandardMaterial({ color: '#c4d0de', roughness: .24, metalness: .84 })
    const pearlTi = new T.MeshStandardMaterial({ color: '#b4c0cf', roughness: .32, metalness: .68 })
    const champagne = new T.MeshStandardMaterial({ color: '#d6b482', roughness: .25, metalness: .85 })
    const gunmetal = new T.MeshStandardMaterial({ color: '#505d6e', roughness: .30, metalness: .78 })

    // Sculptural turned LatheGeometry aerospace astrolabe projector base on Mimir plinth (world y = 0.47)
    const base = new T.Group()
    base.position.set(0, .47 - p.y, 0)
    root.add(base)

    // Grounded contact AO shadow disc resting on top of the Mimir plinth
    const baseAo = new T.Mesh(
        new T.CircleGeometry(1.52, 48),
        new T.MeshBasicMaterial({ map: getAoMap(T), transparent: true, depthWrite: false, toneMapped: true })
    )
    baseAo.rotation.x = -Math.PI / 2
    baseAo.position.y = .006
    baseAo.renderOrder = 1
    base.add(baseAo)

    const projectorLower = new T.Mesh(latheGeo(T, [
        [1.22, 0], [1.22, .03], [1.14, .09], [1.02, .11], [.96, .16],
        [.86, .18], [.82, .25], [.72, .27], [.68, .33], [.58, .35], [0, .35]
    ], 48), pearlTi)
    projectorLower.castShadow = true
    projectorLower.receiveShadow = true
    base.add(projectorLower)

    const collarRing = new T.Mesh(latheGeo(T, [
        [1.03, .105], [1.03, .135], [.97, .155], [.94, .155], [.94, .105]
    ], 48), gunmetal)
    collarRing.receiveShadow = true
    base.add(collarRing)

    const emitterRing = new T.Mesh(new T.TorusGeometry(.56, .018, 12, 64), champagne)
    emitterRing.rotation.x = Math.PI / 2
    emitterRing.position.y = .352
    base.add(emitterRing)

    // 3 beveled radial optical projector emitter arms aimed up toward the floating core
    const emitterArmGeo = bevelBoxGeo(T, .17, .44, .44, .04, .02, 2)
    for (let i = 0; i < 3; i++) {
        const a = i * (Math.PI * 2) / 3 + Math.PI / 6
        const arm = new T.Group()
        arm.rotation.y = a
        base.add(arm)
        const strut = new T.Mesh(emitterArmGeo, gunmetal)
        strut.position.set(0, .26, .88)
        strut.rotation.x = -.42
        strut.castShadow = true
        strut.receiveShadow = true
        arm.add(strut)
        const trim = new T.Mesh(new T.BoxGeometry(.045, .36, .04), champagne)
        trim.position.set(0, .30, .71)
        trim.rotation.x = -.42
        arm.add(trim)
        const lens = new T.Mesh(
            new T.CylinderGeometry(.055, .055, .03, 18),
            new T.MeshBasicMaterial({ color: '#f0e4cc', toneMapped: true })
        )
        lens.position.set(0, .41, .73)
        lens.rotation.x = .46
        arm.add(lens)
    }

    // Subtle localized upward projection column (low opacity so background boards stay crisp)
    const beam = new T.Mesh(
        new T.CylinderGeometry(1.02, .44, 2.25, 36, 1, true),
        new T.MeshBasicMaterial({
            color: '#c2b8e6', transparent: true, opacity: .042,
            blending: T.AdditiveBlending, side: T.DoubleSide, depthWrite: false, toneMapped: true
        })
    )
    beam.position.y = 1.48
    base.add(beam)

    // Floating rotating orrery assembly
    const orrery = new T.Group()
    root.add(orrery)

    // Refined sci-fi crystalline core + precision brushed equatorial gimbal rings
    const coreGroup = new T.Group()
    orrery.add(coreGroup)

    const heartMat = new T.MeshStandardMaterial({
        color: '#f4f0e8', emissive: '#9fa0e0', emissiveIntensity: 1.0,
        roughness: .18, metalness: .18, flatShading: true
    })
    const heartA = new T.Mesh(new T.OctahedronGeometry(.21, 0), heartMat)
    const heartB = new T.Mesh(new T.OctahedronGeometry(.175, 0), heartMat)
    heartB.rotation.set(Math.PI / 4, Math.PI / 4, 0)
    coreGroup.add(heartA, heartB)

    const innerAura = new T.Mesh(
        new T.IcosahedronGeometry(.31, 1),
        new T.MeshBasicMaterial({
            color: '#b0a2e6', transparent: true, opacity: .15,
            blending: T.AdditiveBlending, depthWrite: false, toneMapped: true
        })
    )
    coreGroup.add(innerAura)

    // Faceted translucent crystal shell via standard translucent shader
    const shellGeo = new T.IcosahedronGeometry(.46, 1)
    const shellMat = new T.MeshStandardMaterial({
        color: '#e4ecf6', roughness: .09, metalness: .22, flatShading: true,
        transparent: true, opacity: .30, envMapIntensity: 1.85, depthWrite: false
    })
    const crystalShell = new T.Mesh(shellGeo, shellMat)
    crystalShell.renderOrder = 3
    coreGroup.add(crystalShell)

    const crystalEdges = new T.LineSegments(
        new T.EdgesGeometry(shellGeo, 1),
        new T.LineBasicMaterial({ color: 0xdad8f2, transparent: true, opacity: .54 })
    )
    coreGroup.add(crystalEdges)

    // Tight, localized warm-lavender core glow sprite (keeps background boards 100% crisp)
    const coreGlow = new T.Sprite(new T.SpriteMaterial({
        map: glow, color: '#bcb6ec', opacity: .19,
        transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: true
    }))
    coreGlow.scale.set(1.92, 1.92, 1)
    orrery.add(coreGlow)

    // 3 precision brushed metallic gimbal rings around the crystal core
    const gimbal1 = new T.Group()
    gimbal1.add(new T.Mesh(new T.TorusGeometry(.59, .017, 14, 96), champagne))
    gimbal1.add(new T.Mesh(
        new T.TorusGeometry(.566, .005, 8, 84),
        new T.MeshBasicMaterial({ color: '#ece0c6', toneMapped: true })
    ))
    const lugGeo = bevelBoxGeo(T, .058, .044, .058, .012, .006, 1)
    for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2
        const lug = new T.Mesh(lugGeo, titanium)
        lug.position.set(Math.cos(a) * .59, Math.sin(a) * .59, 0)
        lug.rotation.z = a
        gimbal1.add(lug)
    }
    gimbal1.rotation.set(Math.PI / 2 - .28, 0, .18)
    orrery.add(gimbal1)

    const gimbal2 = new T.Group()
    gimbal2.add(new T.Mesh(new T.TorusGeometry(.72, .019, 14, 96), titanium))
    const tickGeo = new T.BoxGeometry(.012, .045, .022)
    for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8
        const tick = new T.Mesh(tickGeo, k % 4 === 0 ? champagne : gunmetal)
        tick.position.set(Math.cos(a) * .72, Math.sin(a) * .72, 0)
        tick.rotation.z = a + Math.PI / 2
        gimbal2.add(tick)
    }
    gimbal2.rotation.set(.62, .45, -.35)
    orrery.add(gimbal2)

    const gimbal3 = new T.Group()
    gimbal3.add(new T.Mesh(new T.TorusGeometry(.85, .015, 12, 96), gunmetal))
    for (const side of [-1, 1]) {
        const pin = new T.Mesh(new T.CylinderGeometry(.014, .014, .11, 12), champagne)
        pin.position.set(0, side * .79, 0)
        gimbal3.add(pin)
    }
    gimbal3.rotation.set(-.52, -.7, .48)
    orrery.add(gimbal3)

    // Expandable 3D knowledge-graph constellation
    const group = new T.Group()
    orrery.add(group)
    const vertices: number[] = []
    const hubs: any[] = []
    const leaves: any[] = []
    const v = new T.Vector3()
    for (let k = 0; k < 9; k++) {
        const a = k * 2.39996, h = (k - 4) / 5, span = Math.sqrt(1 - h * h)
        const node = new T.Vector3(Math.cos(a) * span, h, Math.sin(a) * span).multiplyScalar(1.37)
        vertices.push(0, 0, 0, node.x, node.y, node.z)
        hubs.push(node)
        for (let i = 0; i < 8; i++) {
            const theta = i * Math.PI / 4
            const leaf = node.clone().multiplyScalar(1.52)
            leaf.add(v.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.sin(theta) * .46))
            leaf.add(v.set(-Math.cos(a) * h, span, -Math.sin(a) * h).multiplyScalar(Math.cos(theta) * .57))
            vertices.push(node.x, node.y, node.z, leaf.x, leaf.y, leaf.z)
            leaves.push(leaf)
        }
    }
    const lines = new T.BufferGeometry()
    lines.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    group.add(new T.LineSegments(lines, new T.LineBasicMaterial({ color: 0xa69ed4, opacity: .48, transparent: true })))

    const mat4 = new T.Matrix4()
    const col = new T.Color()
    const hubMat = new T.MeshStandardMaterial({
        color: '#f4f0e8', emissive: '#9f94d0', emissiveIntensity: .52,
        roughness: .24, metalness: .42, flatShading: true
    })
    const hubMesh = new T.InstancedMesh(new T.OctahedronGeometry(1, 1), hubMat, hubs.length)
    for (let i = 0; i < hubs.length; i++) {
        mat4.makeScale(.112, .112, .112).setPosition(hubs[i])
        hubMesh.setMatrixAt(i, mat4)
    }
    hubMesh.computeBoundingSphere()
    group.add(hubMesh)

    const leafMesh = new T.InstancedMesh(
        new T.OctahedronGeometry(1, 0),
        new T.MeshBasicMaterial({ color: '#ffffff', toneMapped: true }),
        leaves.length
    )
    for (let i = 0; i < leaves.length; i++) {
        mat4.makeScale(.042, .042, .042).setPosition(leaves[i])
        leafMesh.setMatrixAt(i, mat4)
        col.set(i % 3 === 0 ? '#bad2e8' : i % 3 === 1 ? '#cbbce8' : '#ecd9ba')
        leafMesh.setColorAt(i, col)
    }
    leafMesh.computeBoundingSphere()
    group.add(leafMesh)

    // Harmonized slender outer star-rings with paired brushed metallic rings & gliding orbital beacons
    const starRings: { ring: any; beacons: any[]; radius: number; phase: number; speed: number }[] = []
    const beaconGeo = new T.OctahedronGeometry(.036, 0)
    const beaconMatA = new T.MeshBasicMaterial({ color: '#ead8b8', toneMapped: true })
    const beaconMatB = new T.MeshBasicMaterial({ color: '#d0c4ee', toneMapped: true })
    for (let i = 0; i < 3; i++) {
        const r = 2.42 + i * .07
        const holder = new T.Group()
        holder.rotation.set(i * .73, i * .89, .4)
        holder.add(new T.Mesh(
            new T.TorusGeometry(r, .009, 8, 120),
            new T.MeshBasicMaterial({ color: i === 0 ? '#c8d8ea' : i === 1 ? '#bbaee2' : '#dcc296', toneMapped: true })
        ))
        holder.add(new T.Mesh(
            new T.TorusGeometry(r + .026, .007, 8, 120),
            i === 2 ? champagne : titanium
        ))
        const b0 = new T.Mesh(beaconGeo, i === 0 ? beaconMatA : beaconMatB)
        const b1 = new T.Mesh(beaconGeo, i === 0 ? beaconMatB : beaconMatA)
        holder.add(b0, b1)
        orrery.add(holder)
        starRings.push({ ring: holder, beacons: [b0, b1], radius: r, phase: i * 2.1, speed: (i % 2 === 0 ? 1 : -1) * (.34 + i * .11) })
    }

    // Fine orbital motes (single InstancedMesh, zero per-frame allocations)
    const moteCount = 54
    const moteMesh = new T.InstancedMesh(
        new T.OctahedronGeometry(1, 0),
        new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .78, toneMapped: true }),
        moteCount
    )
    moteMesh.frustumCulled = false
    const mRadius = new Float32Array(moteCount)
    const mPhase = new Float32Array(moteCount)
    const mSpeed = new Float32Array(moteCount)
    const mTilt = new Float32Array(moteCount)
    const mYaw = new Float32Array(moteCount)
    const mScale = new Float32Array(moteCount)
    for (let i = 0; i < moteCount; i++) {
        const outer = i >= 26
        mRadius[i] = outer ? 2.08 + ((i * 37) % 100) / 100 * .52 : .96 + ((i * 53) % 100) / 100 * .44
        mPhase[i] = (i * 2.39996) % (Math.PI * 2)
        mSpeed[i] = (outer ? .18 : .42) * (i % 2 === 0 ? 1 : -1) * (.75 + ((i * 19) % 10) * .05)
        mTilt[i] = (((i * 29) % 100) / 100 - .5) * 1.35
        mYaw[i] = ((i * 41) % 100) / 100 * Math.PI * 2
        mScale[i] = outer ? .017 + (i % 3) * .005 : .014 + (i % 3) * .004
        col.set(i % 3 === 0 ? '#c6d8ec' : i % 3 === 1 ? '#f0dec0' : '#cabce8')
        moteMesh.setColorAt(i, col)
    }
    orrery.add(moteMesh)

    const motePos = new T.Vector3()
    const moteQuat = new T.Quaternion()
    const moteScaleVec = new T.Vector3()
    const moteMat = new T.Matrix4()

    let expanded = false
    let elapsed = 0

    function updateMotes(tNow: number) {
        for (let i = 0; i < moteCount; i++) {
            const ang = mPhase[i] + tNow * mSpeed[i]
            const r = mRadius[i]
            const lx = Math.cos(ang) * r
            const lz = Math.sin(ang) * r
            const ct = Math.cos(mTilt[i]), st = Math.sin(mTilt[i])
            const cy = Math.cos(mYaw[i]), sy = Math.sin(mYaw[i])
            const ty = lz * st
            const tz = lz * ct
            motePos.set(lx * cy - tz * sy, ty, lx * sy + tz * cy)
            const s = mScale[i] * (.82 + .24 * Math.sin(tNow * 2.4 + i))
            moteScaleVec.set(s, s, s)
            moteMat.compose(motePos, moteQuat, moteScaleVec)
            moteMesh.setMatrixAt(i, moteMat)
        }
        moteMesh.instanceMatrix.needsUpdate = true
    }

    updateMotes(0)
    moteMesh.computeBoundingSphere()

    return {
        toggle() {
            expanded = !expanded
            return expanded
        },
        tick(dt: number) {
            elapsed += dt
            orrery.rotation.y += dt * .12
            group.rotation.x += dt * .14
            group.scale.setScalar(T.MathUtils.damp(group.scale.x, expanded ? 1.2 : .68, 4, dt))

            heartA.rotation.y += dt * .55
            heartA.rotation.x += dt * .24
            heartB.rotation.y -= dt * .48
            heartB.rotation.z += dt * .31
            crystalShell.rotation.y -= dt * .16
            crystalEdges.rotation.copy(crystalShell.rotation)
            heartMat.emissiveIntensity = .96 + .24 * Math.sin(elapsed * 2.1)
            const glowScale = 1.90 + .10 * Math.sin(elapsed * 1.9)
            coreGlow.scale.set(glowScale, glowScale, 1)

            gimbal1.rotation.z += dt * .34
            gimbal2.rotation.y -= dt * .26
            gimbal2.rotation.x += dt * .12
            gimbal3.rotation.z -= dt * .18

            for (let i = 0; i < starRings.length; i++) {
                const sr = starRings[i]
                const a = sr.phase + elapsed * sr.speed
                sr.beacons[0].position.set(Math.cos(a) * sr.radius, Math.sin(a) * sr.radius, 0)
                sr.beacons[1].position.set(Math.cos(a + Math.PI) * sr.radius, Math.sin(a + Math.PI) * sr.radius, 0)
            }
            updateMotes(elapsed)
        }
    }
}
