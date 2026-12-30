// Metres. +X points east, -Z north. Yaw follows Three's YXZ convention.
export type Point = { x: number; z: number }
export type Rect = [x: number, z: number, width: number, depth: number]
export type Exhibit = {
    x: number; z: number; y: number; radius: number; distance: number
    arrival: [number, number]; yaw: number; pitch: number
}
export const monumentIds = ['news','tracking','paper','ledger','photo','essay','homepage']
export const galleryIds = monumentIds
export const stations: Record<string, Exhibit> = {
    freedom:  { x: 0,     z: -11.4, y: 8.6,  radius: 6.8,  distance: 19,   arrival: [0, 5.65],       yaw: 0,       pitch: .34 },
    starship: { x: -30,   z: -11,   y: 4.4,  radius: 0,    distance: 14.8, arrival: [-18, -6.9],     yaw: 1.24,    pitch: .21 },
    arms:     { x: 27,    z: -10,   y: 1.55, radius: 2.38, distance: 5.2,  arrival: [22.3, -9],      yaw: -1.36,   pitch: -.06 },
    mimir:    { x: -8,    z: 24,    y: 3.2,  radius: 3.05, distance: 8.3,  arrival: [-8, 16.6],      yaw: Math.PI, pitch: .19 },
    models:   { x: 7.6,   z: 4.7,   y: .65,  radius: 3.23, distance: 6,    arrival: [5.15, 10.2],    yaw: -.42,    pitch: -.15 },
    whale:    { x: 8,     z: 24,    y: 2.45, radius: 2.3,  distance: 7.5,  arrival: [8, 17.5],       yaw: Math.PI, pitch: .12 },
    mytime:   { x: -10.67,z: 5.5,   y: 1.91, radius: 2.09, distance: 5.36, arrival: [-8.48, 10.56],  yaw: .409,    pitch: .05 },
    news:     { x: 21.5,  z: 9.5,   y: 1.85, radius: 2.15, distance: 5.8,  arrival: [21.5, 14.0],    yaw: 0,       pitch: .10 },
    tracking: { x: 32.5,  z: 9.5,   y: 1.85, radius: 2.15, distance: 5.8,  arrival: [32.5, 5.0],     yaw: Math.PI, pitch: .10 },
    paper:    { x: 21.5,  z: 24.5,  y: 1.85, radius: 2.15, distance: 5.8,  arrival: [21.5, 20.0],    yaw: Math.PI, pitch: .10 },
    ledger:   { x: 32.5,  z: 24.5,  y: 1.85, radius: 2.15, distance: 5.8,  arrival: [32.5, 20.0],    yaw: Math.PI, pitch: .10 },
    photo:    { x: -35.5, z: 9.5,   y: 1.85, radius: 2.15, distance: 6.0,  arrival: [-35.5, 14.0],   yaw: 0,       pitch: .09 },
    essay:    { x: -22.5, z: 9.5,   y: 1.65, radius: 2.15, distance: 5.8,  arrival: [-22.5, 5.0],    yaw: Math.PI, pitch: .06 },
    homepage: { x: -29,   z: 24.5,  y: 2.0,  radius: 2.45, distance: 6.6,  arrival: [-29, 19.2],     yaw: Math.PI, pitch: .11 }
}
export const lobby = { x: -2.6, z: 10.6, yaw: -.12, pitch: .24 }
export const eye = 1.65
export const rooms: Record<string, Rect> = {
    freedom:  [0,-11.5,32,25],   starship: [-29,-11,26,26],  arms:     [27,-11,22,26],
    mimir:    [-8,23,16,18],     whale:    [8,23,16,18],     models:   [10,7.5,12,13],
    lobby:    [0,7.5,8,13],      mytime:   [-10,7.5,12,13],
    news:     [21.5,9.5,11,15],  tracking: [32.5,9.5,11,15],
    paper:    [21.5,24.5,11,15], ledger:   [32.5,24.5,11,15],
    photo:    [-35.5,9.5,13,15], essay:    [-22.5,9.5,13,15],
    homepage: [-29,24.5,26,15]
}
export const walls: Rect[] = [
    // Outer perimeter (80m x 56m: X in [-42, 38], Z in [-24, 32])
    [-2,-24,80,.52], [-42,4,.5,56], [38,-11,.5,26], [38,17,.5,30], [-2,32,80,.5],
    // North atrium side partitions
    [-16,-20.5,.6,7], [16,-20.5,.6,7],
    // West central spine (X = -16, with 4.6m portal between 04 mimir & 14 homepage at Z in [17.5, 22.1])
    [-16,7.25,.6,20.5], [-16,27.05,.6,9.9],
    // East central spine (X = +16, with 8m portal between 05 models & 08 news at Z in [5, 13])
    [16,1,.6,8], [16,22.5,.6,19],
    // South central partitions (04 mimir / 06 whale / archive desk)
    [0,23,.6,18], [0,14,7,.56], [-14.5,14,3,.56], [14.5,14,3,.56],
    // North border of SW wing (Z = 2, with 4.5m portal between 02 starship & 13 essay at X in [-21.5, -17.0])
    [-31.75,2,20.5,.5], [-16.5,2,1,.5],
    // North border of SE wing (Z = 2, with 5.6m portal between 03 arms & 09 tracking at X in [29.7, 35.3])
    [22.85,2,13.7,.5], [36.65,2,2.7,.5],
    // SE wing internal walls (4 independent 11x15m halls: 08 news, 09 tracking, 10 paper, 11 ledger)
    [27,4.5,.56,5], [27,17,.56,10], [27,29.5,.56,5],
    [17.5,17,3,.56], [27,17,6,.56], [36.5,17,3,.56],
    // SW wing internal walls (12 photo has ONLY 1 east transition portal at X=-29 Z∈[7.4,11.0]; south wall Z=17 closed!)
    [-29,4.7,.56,5.4], [-29,14,.56,6],
    [-33.6,17,16.8,.56], [-17.9,17,3.8,.56]
]
// Freestanding details use these same footprints for the floor plan and the collision tests.
export const cargo: Rect[] = [
    [-13, -19.8, 3, 3], [13,-19.8,3,3], [-13.75, -.4, 2.7, 2.6], [13.7,-.45,2.7,2.6],
    [-38.6,-20.7,3.5,3.2], [-38.5,-1.65,3.6,3.3], [34,-19,3.3,3.2]
]
export const service: Rect[] = [
    [-9.9,-17,2.4,3.4],[9.9,-17,2.4,3.4], [-30,-11,6.2,19],
    [34.6,-9.8,2,10], [-8,30.9,13,1.7], [-14.65,26.2,2,6.2], [0,13.52,6.3,1.45],
    [-31.45,9.5,.42,4.6],
    [-21.2,27.6,4.6,.7], [-36.8,27.6,4.6,.7]
]
export const lift = { x:-13.4, z:-5.4, top:12.8, end:-1.6, arrival:[-13.4,-2.6] }
export const library = { x:0,z:13.52,arrival:[0,8.05] }
export function onPlatform(x:number,z:number) {
    return Math.abs(x-lift.x)<1.29&&Math.abs(z-lift.z)<1.55
}
export function onGallery(x:number,z:number) {
    return Math.abs(x-lift.x)<=1.05 && z>=lift.z-1.05 && z<=lift.end-.34
}
export function atLift(p:Point) {
    return Math.abs(p.x-lift.x)<=1.14 && p.z>=lift.z-1.13 && p.z<=lift.z+4.25
}
export function atLibrary(p:Point,yaw:number) {
    return Math.abs(p.x)<3.6 && p.z>7.2 && p.z<13 && Math.cos(yaw)<-.57
}
// The trim on the two sides of each gate protrudes past the regular wall.
export const jambs: Rect[] = [
    [16,5,1.56,1.33],[16,13,1.56,1.33],
    [29.7,2,1.2,1.4],[35.3,2,1.2,1.4],
    [-21.5,2,1.0,1.24],[-17,2,1.0,1.24],
    [-16,17.5,1.24,1.0],[-16,22.1,1.24,1.0],
    // SE wing internal portal jambs
    [27,7,1.24,1.0],[27,12,1.24,1.0],[27,22,1.24,1.0],[27,27,1.24,1.0],
    [19,17,1.0,1.24],[24,17,1.0,1.24],[30,17,1.0,1.24],[35,17,1.0,1.24],
    // SW wing internal portal jambs (12 photo single east transition portal + 13<->14 portal)
    [-29,7.4,1.0,1.0],[-29,11.0,1.0,1.0],
    [-25.2,17,1.0,1.24],[-19.8,17,1.0,1.24]
]
for (const s of [-1,1]) {
    for (const z of [-17,-3]) jambs.push([s*16,z,1.56,1.33])
    for (const x of [3.5,13]) jambs.push([s*x,14,1.33,1.56])
}
const barriers:Rect[]=[-1,1].map(sign=>[lift.x+sign*1.35,lift.z,.13,2.8])
const blockers = [...walls,...cargo,...service,...jambs,...barriers,[lift.x,lift.z-1.48,2.55,.36] as Rect]
const pads = [stations.arms,stations.mimir,stations.whale,stations.mytime,...monumentIds.map(id=>stations[id])]
const stepOn = [{...stations.freedom,rise:.29},{...stations.models,rise:.085}]
export function deckHeight(x:number,z:number) {
    for(const p of stepOn){
        const t=(p.radius+.32-Math.hypot(x-p.x,z-p.z))/.6
        if(t>0)return p.rise*Math.min(1,t)
    }
    return onPlatform(x,z)?.061:0
}
const radius = .36

export function inside(x: number, z: number, rect: Rect, margin = 0) {
    return Math.abs(x-rect[0]) <= rect[2]*.5+margin && Math.abs(z-rect[1]) <= rect[3]*.5+margin
}
// Collision envelopes follow the tyres, boots and shins, including the second pose.
// Low plinths are walkable. The higher kinetic displays keep their circular guard zones.
const boots:Rect[]=[[-1.394,.64,1.51,3.08],[1.394,.64,1.51,3.08]]
const airborne:Rect[]=[[-3.69,-4.15,1.63,2.8],[4.55,-1.31,1.64,2.62]]
const chassis:Rect=[0,0,5.05,2.336]
export function canStand(x: number, z: number, burst=false) {
    if (x < -41.1 || x > 37.1 || z < -23.1 || z > 31.1) return false
    if (blockers.some(box => inside(x,z,box,radius))) return false
    const ax=x-stations.models.x,az=z-stations.models.z
    if(inside(ax*.91712-az*.39861,ax*.39861+az*.91712,chassis,radius))return false
    const dz=z-stations.freedom.z
    const localX=x*.99849+dz*.05497,localZ=-x*.05497+dz*.99849
    for(const rect of burst?airborne:boots)if(inside(localX,localZ,rect,radius))return false
    return !pads.some(p => (x-p.x)**2 + (z-p.z)**2 < (p.radius+radius)**2)
}

export function walk(p: Point, yaw: number, forward: number, side: number, distance: number, upper=false,burst=false) {
    const accessible=upper?onGallery:(x:number,z:number)=>canStand(x,z,burst)
    const scale = distance / Math.max(1,Math.hypot(forward,side))
    const dx = (Math.cos(yaw)*side - Math.sin(yaw)*forward)*scale
    const dz = (-Math.sin(yaw)*side - Math.cos(yaw)*forward)*scale
    const n = Math.max(1,Math.ceil(distance / .17))
    for (let i=0; i<n; i++) {
        if (accessible(p.x+dx/n,p.z)) p.x += dx/n
        if (accessible(p.x,p.z+dz/n)) p.z += dz/n
    }
}
export function locationOf(p: Point) {
    if (p.x > 16 && p.z >= 2) {
        return p.z < 17 ? (p.x < 27 ? 'news' : 'tracking') : (p.x < 27 ? 'paper' : 'ledger')
    }
    if (p.x < -16 && p.z >= 2) {
        return p.z < 17 ? (p.x < -29 ? 'photo' : 'essay') : 'homepage'
    }
    if (p.z >= 14) return p.x < 0 ? 'mimir' : 'whale'
    if (p.x < -16) return 'starship'
    if (p.x > 16) return 'arms'
    if (p.z < 1 || (p.z < 6.65 && Math.abs(p.x) < 4)) return 'freedom'
    return p.x >= 4 ? 'models' : p.x < -4 ? 'mytime' : 'lobby'
}
type Visitor=Point & {yaw:number;pitch:number}
export function makeLift() {
    let upper=false, height=0
    let trip:{start:Visitor;elapsed:number;duration:number;turn:number}|null=null
    const ease=(v:number)=>v<=0?0:v>=1?1:v*v*(3-2*v)
    function request(player:Visitor,reduced:boolean) {
        if(trip||!atLift(player))return false
        const direction=(upper?-Math.PI:-1.15)-player.yaw
        trip={start:{...player},elapsed:0,duration:reduced?0:4.8,turn:Math.atan2(Math.sin(direction),Math.cos(direction))}
        return true
    }
    function advance(player:Visitor,dt:number) {
        if(!trip)return false
        trip.elapsed+=dt
        const {start,elapsed,duration,turn}=trip
        const t=duration?elapsed/duration:1
        const docking=ease(t/.18)
        player.x=start.x+(lift.x-start.x)*docking
        player.z=start.z+(lift.z-start.z)*docking
        if(t<=.25||!duration){
            const turnTime=ease(t/.245)
            player.yaw=start.yaw+turn*turnTime
            player.pitch=start.pitch+((upper?-.085:-.155)-start.pitch)*turnTime
        }
        const up=ease((t-.18)/.82)
        height=lift.top*(upper?1-up:up)
        if(t<1)return false
        trip=null;upper=!upper
        return true
    }
    return {
        request,advance,reset(){upper=false;height=0;trip=null},
        get moving(){return !!trip},get upper(){return upper},get height(){return height}
    }
}
export function nearExhibit(p: Point, yaw: number) {
    const id = locationOf(p)
    // Prevent triggering Hall 12 inspect prompt from inside the east foyer vestibule behind the screen.
    if (id === 'photo' && p.x > -31.6) return ''
    const choices = ['lobby','freedom','models','mytime'].includes(id) ? ['models','mytime','freedom'] : [id]
    let result = '', best = -1
    for (const key of choices) {
        const s = stations[key]
        const dx = s.x-p.x, dz=s.z-p.z
        const dist = Math.hypot(dx,dz)
        const front = dist<2.8 ? 1 : (-Math.sin(yaw)*dx-Math.cos(yaw)*dz) / dist
        const reach = key === 'freedom' ? 18.1 : key === 'starship' ? 16 : s.radius+6
        const score = front - dist/reach*.24
        if (front>.56 && dist<=reach && score>best) { best=score; result=key }
    }
    return result
}

export function clearPose(p:Point,burst:boolean) {
    if(canStand(p.x,p.z,burst))return
    // An observed pose change may move a foot over the player's saved position.
    for(let r=.12;r<=2.5;r+=.12)for(let i=0;i<32;i++){
        const a=i*Math.PI/16,x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r
        if(canStand(x,z,burst)){p.x=x;p.z=z;return}
    }
}
type MapMarker = { id: string; number: string; title: string; accent: string; name?: string }
type WideSnapshot = {
    canvas: HTMLCanvasElement
    p: Point
    yaw: number
    markers: MapMarker[]
    path: Point[]
}

const boundCanvases = new WeakSet<HTMLCanvasElement>()
let hoveredMapId = ''
let lastWide: WideSnapshot | null = null

const labelLayout: Record<string, { x: number; z: number; maxW: number }> = {
    freedom:  { x: 0,     z: -2.45, maxW: 16 },
    starship: { x: -30,   z: -5.45, maxW: 16 },
    arms:     { x: 27,    z: -4.65, maxW: 17 },
    mimir:    { x: -8,    z: 28.65, maxW: 13.5 },
    models:   { x: 10.2,  z: 10.65, maxW: 10.4 },
    whale:    { x: 8,     z: 28.65, maxW: 13.5 },
    mytime:   { x: -10.2, z: 10.65, maxW: 9.2 },
    news:     { x: 21.5,  z: 14.35, maxW: 9.2 },
    tracking: { x: 32.5,  z: 14.35, maxW: 9.2 },
    paper:    { x: 21.5,  z: 29.35, maxW: 9.2 },
    ledger:   { x: 32.5,  z: 29.35, maxW: 9.2 },
    photo:    { x: -36.0, z: 14.35, maxW: 10.4 },
    essay:    { x: -22.5, z: 14.35, maxW: 10.4 },
    homepage: { x: -29,   z: 29.55, maxW: 14.5 }
}

const heroRadius: Record<string, number> = {
    freedom:  6.35,
    starship: 3.3,
    arms:     3.3,
    mimir:    3.05,
    models:   3.2,
    whale:    3.05,
    mytime:   2.8,
    news:     2.65,
    tracking: 2.65,
    paper:    2.65,
    ledger:   2.65,
    photo:    2.75,
    essay:    2.75,
    homepage: 3.15
}

const staticObstacles: Rect[] = [...cargo, ...service, ...jambs]
type MiniCache = {
    bg: HTMLCanvasElement
    w: number; h: number; currentId: string; seenKey: string
    lastX: number; lastZ: number; lastYaw: number; lastPathKey: string
}
const miniCacheMap = new WeakMap<HTMLCanvasElement, MiniCache>()
const syncedSizeMap = new WeakMap<HTMLCanvasElement, number>()

function syncCanvasResolution(canvas: HTMLCanvasElement, wide: boolean) {
    if (typeof window === 'undefined') return
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    // Avoid forced getBoundingClientRect() reflow every 60ms on the fixed-size HUD mini radar!
    if (!wide) {
        const lastDpr = syncedSizeMap.get(canvas)
        if (lastDpr === dpr && canvas.width > 0 && canvas.height > 0) return
        syncedSizeMap.set(canvas, dpr)
    }
    const rect = canvas.getBoundingClientRect?.()
    const aspect = wide ? 728 / 920 : 256 / 336
    const cssW = rect && rect.width > 24 ? rect.width : (wide ? 540 : 168)
    const cssH = rect && rect.height > 24 ? rect.height : cssW * aspect
    const targetW = Math.max(1, Math.round(cssW * dpr))
    const targetH = Math.max(1, Math.round(cssH * dpr))
    if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
    }
}

function projection(canvas: HTMLCanvasElement, wide = true) {
    const w = canvas.width, h = canvas.height
    const unit = wide ? Math.min(w / 87, h / 65) : Math.min(w / 85, h / 62)
    const X = (x: number) => w / 2 + (x + 2) * unit
    const Y = (z: number) => h / 2 + (z - 4) * unit
    return { w, h, unit, X, Y }
}

function readVisitedIds(): Set<string> {
    const visited = new Set<string>()
    if (typeof document === 'undefined') return visited
    document.querySelectorAll<HTMLElement>('#routes [data-id]').forEach(btn => {
        const id = btn.dataset.id
        const mark = btn.querySelector('b')?.textContent?.trim()
        if (id && mark === '✓') visited.add(id)
    })
    return visited
}

function syncListState(currentId: string, visited: Set<string>, hoveredId: string) {
    if (typeof document === 'undefined') return
    document.querySelectorAll<HTMLElement>('#routes [data-id], .places [data-id]').forEach(btn => {
        const id = btn.dataset.id || ''
        if (!id) return
        if (visited.has(id)) btn.dataset.visited = 'true'
        else delete btn.dataset.visited
        if (id === currentId) btn.dataset.current = 'true'
        else delete btn.dataset.current
        if (id === hoveredId) btn.dataset.mapHover = 'true'
        else delete btn.dataset.mapHover
    })
}

function resolveTrackedId(path: Point[]): string {
    if (path.length < 2) return ''
    const end = path[path.length - 1]
    const candidates: [string, number, number][] = [
        ['lobby', lobby.x, lobby.z],
        ['lift', lift.arrival[0], lift.arrival[1]],
        ['lift', lift.x, lift.z],
        ['library', library.arrival[0], library.arrival[1]],
        ['library', library.x, library.z],
        ...Object.entries(stations).map(([id, s]): [string, number, number] => [id, s.arrival[0], s.arrival[1]])
    ]
    let best = '', bestDist = 1.6
    for (const [id, cx, cz] of candidates) {
        const d = Math.hypot(end.x - cx, end.z - cz)
        if (d < bestDist) { bestDist = d; best = id }
    }
    return best
}

function setHoveredMapId(next: string) {
    if (next === hoveredMapId) return
    hoveredMapId = next
    if (lastWide) {
        drawMap(lastWide.canvas, lastWide.p, lastWide.yaw, lastWide.markers, true, lastWide.path)
    }
}

function bindWideInteractions(canvas: HTMLCanvasElement) {
    if (typeof window === 'undefined' || boundCanvases.has(canvas)) return
    boundCanvases.add(canvas)
    canvas.addEventListener('pointermove', e => {
        setHoveredMapId(mapTarget(canvas, e))
    })
    canvas.addEventListener('pointerleave', () => {
        setHoveredMapId('')
    })
    const mapPage = document.getElementById('mapPage')
    if (mapPage) {
        const fromEvent = (e: Event) => {
            const target = e.target as HTMLElement | null
            return target?.closest?.<HTMLElement>('#routes [data-id], .places [data-id]')?.dataset.id || ''
        }
        mapPage.addEventListener('pointerover', e => {
            const id = fromEvent(e)
            if (id) setHoveredMapId(id)
        })
        mapPage.addEventListener('pointerout', e => {
            const fromId = fromEvent(e)
            if (!fromId) return
            const rel = (e as PointerEvent).relatedTarget as HTMLElement | null
            const toId = rel?.closest?.<HTMLElement>('#routes [data-id], .places [data-id]')?.dataset.id || ''
            if (toId !== fromId) setHoveredMapId(toId)
        })
        mapPage.addEventListener('focusin', e => {
            const id = fromEvent(e)
            if (id) setHoveredMapId(id)
        })
        mapPage.addEventListener('focusout', e => {
            const fromId = fromEvent(e)
            if (!fromId) return
            const rel = (e as FocusEvent).relatedTarget as HTMLElement | null
            const toId = rel?.closest?.<HTMLElement>('#routes [data-id], .places [data-id]')?.dataset.id || ''
            if (toId !== fromId) setHoveredMapId(toId)
        })
    }
    const menuDialog = document.getElementById('menu')
    menuDialog?.addEventListener('close', () => {
        hoveredMapId = ''
    })
    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => {
            if (!lastWide || lastWide.canvas !== canvas) return
            const r = canvas.getBoundingClientRect()
            if (r.width > 24 && r.height > 24) {
                drawMap(lastWide.canvas, lastWide.p, lastWide.yaw, lastWide.markers, true, lastWide.path)
            }
        })
        ro.observe(canvas)
    }
}

export function mapTarget(canvas: HTMLCanvasElement, event: MouseEvent) {
    const { w, h, unit, X, Y } = projection(canvas, true)
    const r = canvas.getBoundingClientRect()
    if (!r.width || !r.height) return ''
    const x = (event.clientX - r.left) * w / r.width
    const y = (event.clientY - r.top) * h / r.height
    const hits: [string, number, number, number][] = [
        ['lift', lift.x, lift.z, 2.75],
        ['lift', lift.x + 1.1, lift.z - 3.6, 2.6],
        ['library', library.x, library.z, 2.9],
        ['library', library.x, 16.0, 2.6],
        ...Object.entries(stations).map(([id, s]): [string, number, number, number] => [
            id, s.x, s.z, Math.max(3.15, heroRadius[id] ?? s.radius)
        ])
    ]
    let best = '', bestScore = Infinity
    for (const [id, px, pz, reach] of hits) {
        const dist = Math.hypot(x - X(px), y - Y(pz))
        if (dist <= unit * reach && dist < bestScore) {
            bestScore = dist
            best = id
        }
    }
    if (best) return best
    // Tier 2: Chinese title label bounding boxes (clicking any room title jumps directly!)
    for (const [id, pos] of Object.entries(labelLayout)) {
        const halfW = Math.min(pos.maxW, 10.5) * 0.52 * unit
        const halfH = 1.55 * unit
        if (Math.abs(x - X(pos.x)) <= halfW && Math.abs(y - Y(pos.z)) <= halfH) {
            return id
        }
    }
    // Tier 3: Room floor slab fallback so clicking anywhere inside a hall slab navigates cleanly.
    for (const [roomId, [rx, rz, rw, rd]] of Object.entries(rooms)) {
        if (Math.abs(x - X(rx)) <= rw * 0.5 * unit && Math.abs(y - Y(rz)) <= rd * 0.5 * unit) {
            return roomId
        }
    }
    return ''
}

function drawCheckBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, accent: string) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = '#091522'
    ctx.fill()
    ctx.lineWidth = Math.max(1.2, r * 0.24)
    ctx.strokeStyle = accent
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - r * 0.42, cy + r * 0.02)
    ctx.lineTo(cx - r * 0.1, cy + r * 0.34)
    ctx.lineTo(cx + r * 0.44, cy - r * 0.3)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = accent
    ctx.lineWidth = Math.max(1.4, r * 0.28)
    ctx.stroke()
    ctx.restore()
}

function drawCallout(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    unit: number,
    ax: number,
    ay: number,
    code: string,
    title: string,
    subtitle: string,
    accent: string,
    badge: string
) {
    ctx.save()
    const padX = unit * 1.2
    const padY = unit * 0.82
    const titleSize = Math.max(11.5, unit * 1.74)
    const subSize = Math.max(10, unit * 1.34)
    const codeSize = Math.max(10.5, unit * 1.46)

    ctx.font = `700 ${codeSize}px "Cascadia Mono", Consolas, monospace`
    const codeW = ctx.measureText(code).width
    ctx.font = `700 ${titleSize}px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif`
    const titleW = ctx.measureText(title).width
    let badgeW = 0
    if (badge) {
        ctx.font = `600 ${subSize * 0.92}px "Segoe UI", "Microsoft YaHei", sans-serif`
        badgeW = ctx.measureText(badge).width + unit * 1.5
    }
    let subW = 0
    if (subtitle) {
        ctx.font = `500 ${subSize}px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif`
        subW = ctx.measureText(subtitle).width
    }

    const row1W = codeW + unit * 0.7 + titleW + (badge ? unit * 0.8 + badgeW : 0)
    const boxW = Math.min(w - unit * 2.4, Math.max(row1W, subW) + padX * 2 + unit * 0.5)
    const boxH = padY * 2 + titleSize + (subtitle ? unit * 0.45 + subSize : 0)

    const gap = unit * 2.7
    let bx = ax - boxW / 2
    let by = ay - gap - boxH
    if (by < unit * 1.0) by = ay + gap
    bx = Math.max(unit * 1.1, Math.min(w - boxW - unit * 1.1, bx))
    by = Math.max(unit * 1.0, Math.min(h - boxH - unit * 1.0, by))

    ctx.shadowColor = 'rgba(0, 6, 14, 0.65)'
    ctx.shadowBlur = unit * 1.8
    ctx.shadowOffsetY = unit * 0.4
    ctx.fillStyle = 'rgba(8, 17, 29, 0.95)'
    ctx.beginPath()
    ctx.roundRect(bx, by, boxW, boxH, unit * 0.65)
    ctx.fill()

    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = 'rgba(182, 214, 240, 0.28)'
    ctx.lineWidth = Math.max(1, unit * 0.12)
    ctx.stroke()

    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.roundRect(bx, by + unit * 0.25, Math.max(3, unit * 0.34), boxH - unit * 0.5, unit * 0.17)
    ctx.fill()

    const tx = bx + padX + unit * 0.35
    const row1Y = by + padY + titleSize * 0.52
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'

    ctx.font = `700 ${codeSize}px "Cascadia Mono", Consolas, monospace`
    ctx.fillStyle = accent
    ctx.fillText(code, tx, row1Y)

    ctx.font = `700 ${titleSize}px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif`
    ctx.fillStyle = '#f4f9ff'
    ctx.fillText(title, tx + codeW + unit * 0.7, row1Y)

    if (badge) {
        const pillX = bx + boxW - padX - badgeW + unit * 0.25
        const pillH = subSize * 1.42
        const pillY = row1Y - pillH / 2
        ctx.fillStyle = accent + '26'
        ctx.beginPath()
        ctx.roundRect(pillX, pillY, badgeW - unit * 0.25, pillH, pillH / 2)
        ctx.fill()
        ctx.font = `600 ${subSize * 0.92}px "Segoe UI", "Microsoft YaHei", sans-serif`
        ctx.fillStyle = accent
        ctx.textAlign = 'center'
        ctx.fillText(badge, pillX + (badgeW - unit * 0.25) / 2, row1Y)
    }

    if (subtitle) {
        ctx.textAlign = 'left'
        ctx.font = `500 ${subSize}px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif`
        ctx.fillStyle = '#a8c2d8'
        ctx.fillText(subtitle, tx, by + padY + titleSize + unit * 0.45 + subSize * 0.48, boxW - padX * 2 - unit * 0.4)
    }
    ctx.restore()
}

function drawPlayerArrow(ctx: CanvasRenderingContext2D, x: number, y: number, yaw: number, unit: number, wide: boolean) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-yaw)

    const coneR = unit * (wide ? 9.4 : 11.2)
    const fovGrad = ctx.createRadialGradient(0, 0, unit * 0.5, 0, 0, coneR)
    fovGrad.addColorStop(0, wide ? 'rgba(220, 244, 255, 0.26)' : 'rgba(220, 244, 255, 0.34)')
    fovGrad.addColorStop(0.65, wide ? 'rgba(180, 224, 255, 0.08)' : 'rgba(180, 224, 255, 0.11)')
    fovGrad.addColorStop(1, 'rgba(180, 224, 255, 0)')
    ctx.fillStyle = fovGrad
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, coneR, -2.22, -0.92)
    ctx.closePath()
    ctx.fill()

    const a = unit * (wide ? 1.32 : 2.15)
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#06111e'
    ctx.lineWidth = Math.max(wide ? 2.4 : 1.8, unit * (wide ? 0.42 : 0.65))
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(0, -a * 1.55)
    ctx.lineTo(a, a)
    ctx.lineTo(0, a * 0.52)
    ctx.lineTo(-a, a)
    ctx.closePath()
    ctx.stroke()
    ctx.fill()
    ctx.restore()
}

export function drawMap(
    canvas: HTMLCanvasElement,
    p: Point,
    yaw: number,
    markers: MapMarker[],
    wide = false,
    path: Point[] = [],
    seenSet?: Set<string>
) {
    syncCanvasResolution(canvas, wide)
    const ctx = canvas.getContext('2d')!
    const { w, h, unit, X, Y } = projection(canvas, wide)
    const currentId = locationOf(p)
    const visited = seenSet ?? readVisitedIds()
    const trackedId = wide ? resolveTrackedId(path) : ''
    const rect = (c2d: CanvasRenderingContext2D, [x, z, a, b]: Rect) => c2d.fillRect(X(x - a / 2), Y(z - b / 2), a * unit, b * unit)

    if (wide) {
        lastWide = { canvas, p: { x: p.x, z: p.z }, yaw, markers, path }
        bindWideInteractions(canvas)
        syncListState(currentId, visited, hoveredMapId)
    }

    if (!wide) {
        const seenKey = String(visited.size)
        const pathKey = path.length > 1 ? `${path.length}:${path[path.length - 1].x.toFixed(1)},${path[path.length - 1].z.toFixed(1)}` : ''
        let cache = miniCacheMap.get(canvas)
        const needBg = !cache || cache.w !== w || cache.h !== h || cache.currentId !== currentId || cache.seenKey !== seenKey
        // Skip redundant 16Hz mini-radar redraws completely when visitor is standing still and no pulsing route is active!
        if (!needBg && cache && !pathKey) {
            if (Math.abs(p.x - cache.lastX) < 0.015 && Math.abs(p.z - cache.lastZ) < 0.015 && Math.abs(yaw - cache.lastYaw) < 0.005 && cache.lastPathKey === '') {
                return
            }
        }
        if (!cache) {
            cache = { bg: document.createElement('canvas'), w: 0, h: 0, currentId: '', seenKey: '', lastX: 1e9, lastZ: 1e9, lastYaw: 1e9, lastPathKey: '' }
            miniCacheMap.set(canvas, cache)
        }
        if (needBg) {
            cache.bg.width = w
            cache.bg.height = h
            cache.w = w; cache.h = h; cache.currentId = currentId; cache.seenKey = seenKey
            const bgCtx = cache.bg.getContext('2d')!
            bgCtx.clearRect(0, 0, w, h)
            const bgGrad = bgCtx.createRadialGradient(w * 0.5, h * 0.48, unit * 4, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
            bgGrad.addColorStop(0, 'rgba(13, 27, 42, 0.88)')
            bgGrad.addColorStop(1, 'rgba(5, 13, 22, 0.92)')
            bgCtx.fillStyle = bgGrad
            bgCtx.beginPath()
            bgCtx.roundRect(0, 0, w, h, unit * 2.1)
            bgCtx.fill()

            bgCtx.strokeStyle = 'rgba(136, 182, 216, 0.08)'
            bgCtx.lineWidth = Math.max(1, unit * 0.22)
            for (let x = -40; x <= 36; x += 8) {
                bgCtx.beginPath(); bgCtx.moveTo(X(x), 0); bgCtx.lineTo(X(x), h); bgCtx.stroke()
            }
            for (let z = -24; z <= 32; z += 8) {
                bgCtx.beginPath(); bgCtx.moveTo(0, Y(z)); bgCtx.lineTo(w, Y(z)); bgCtx.stroke()
            }

            for (const [roomId, box] of Object.entries(rooms)) {
                bgCtx.fillStyle = roomId === currentId ? '#253e55' : '#192a3b'
                rect(bgCtx, box)
            }
            bgCtx.fillStyle = '#0f1c29'
            for (const box of staticObstacles) rect(bgCtx, box)

            bgCtx.fillStyle = '#8fb3cd'
            for (const [wx, wz, wa, wb] of walls) {
                const pw = Math.max(1.2, wa * unit)
                const ph = Math.max(1.2, wb * unit)
                bgCtx.fillRect(X(wx) - pw / 2, Y(wz) - ph / 2, pw, ph)
            }

            bgCtx.fillStyle = '#ffb844'
            bgCtx.beginPath()
            bgCtx.roundRect(X(lift.x - 1.3), Y(lift.z - 1.3), 2.6 * unit, 2.6 * unit, unit * 0.45)
            bgCtx.fill()
            bgCtx.fillStyle = '#8ee6ff'
            bgCtx.beginPath()
            bgCtx.roundRect(X(library.x - 2.6), Y(library.z - 0.55), 5.2 * unit, 1.1 * unit, unit * 0.35)
            bgCtx.fill()

            for (const m of markers) {
                const s = stations[m.id]
                const sx = X(s.x), sy = Y(s.z)
                const isActive = m.id === currentId
                const isSeen = visited.has(m.id)

                const glowR = unit * (m.id === 'freedom' ? 4.4 : 2.7)
                const glow = bgCtx.createRadialGradient(sx, sy, 0, sx, sy, glowR)
                glow.addColorStop(0, m.accent + (isActive ? '70' : isSeen ? '48' : '2c'))
                glow.addColorStop(1, m.accent + '00')
                bgCtx.fillStyle = glow
                bgCtx.beginPath()
                bgCtx.arc(sx, sy, glowR, 0, Math.PI * 2)
                bgCtx.fill()

                const dotR = Math.max(2.7, unit * (m.id === 'freedom' ? 1.85 : 1.15))
                bgCtx.beginPath()
                bgCtx.arc(sx, sy, dotR, 0, Math.PI * 2)
                bgCtx.fillStyle = isActive ? '#ffffff' : isSeen ? m.accent : m.accent + '99'
                bgCtx.fill()

                if (isActive || m.id === 'freedom') {
                    bgCtx.beginPath()
                    bgCtx.arc(sx, sy, dotR + unit * (m.id === 'freedom' ? 1.65 : 0.85), 0, Math.PI * 2)
                    bgCtx.strokeStyle = m.accent + (isActive ? 'cc' : '66')
                    bgCtx.lineWidth = Math.max(1, unit * 0.32)
                    bgCtx.stroke()
                }
            }
        }

        cache.lastX = p.x; cache.lastZ = p.z; cache.lastYaw = yaw; cache.lastPathKey = pathKey
        ctx.clearRect(0, 0, w, h)
        ctx.drawImage(cache.bg, 0, 0)

        // Active navigation path & pulsing target beacon
        if (path.length > 1) {
            ctx.save()
            ctx.lineCap = 'round'
            ctx.lineJoin = 'round'
            ctx.strokeStyle = 'rgba(131, 255, 223, 0.3)'
            ctx.lineWidth = Math.max(3, unit * 1.15)
            ctx.beginPath()
            ctx.moveTo(X(p.x), Y(p.z))
            for (let i = 1; i < path.length; i++) ctx.lineTo(X(path[i].x), Y(path[i].z))
            ctx.stroke()

            ctx.strokeStyle = '#9dffea'
            ctx.lineWidth = Math.max(1.5, unit * 0.52)
            ctx.stroke()

            const end = path[path.length - 1]
            const ex = X(end.x), ey = Y(end.z)
            const pulse = typeof performance !== 'undefined' ? (Math.sin(performance.now() * 0.0065) + 1) * 0.5 : 0.5
            ctx.beginPath()
            ctx.arc(ex, ey, unit * (1.7 + pulse * 1.9), 0, Math.PI * 2)
            ctx.strokeStyle = `rgba(131, 255, 223, ${(0.82 - pulse * 0.55).toFixed(2)})`
            ctx.lineWidth = Math.max(1.2, unit * 0.42)
            ctx.stroke()

            ctx.beginPath()
            ctx.arc(ex, ey, Math.max(2.2, unit * 0.95), 0, Math.PI * 2)
            ctx.fillStyle = '#bffff0'
            ctx.fill()
            ctx.restore()
        }

        drawPlayerArrow(ctx, X(p.x), Y(p.z), yaw, unit, false)
        return
    }

    ctx.clearRect(0, 0, w, h)

    // Full interactive floorplan (#map)
    const bgGrad = ctx.createRadialGradient(w * 0.46, h * 0.45, unit * 8, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
    bgGrad.addColorStop(0, '#0e1c2b')
    bgGrad.addColorStop(1, '#08121d')
    ctx.fillStyle = bgGrad
    ctx.beginPath()
    ctx.roundRect(0, 0, w, h, unit * 1.1)
    ctx.fill()

    // Architectural blueprint grid
    ctx.lineWidth = Math.max(1, unit * 0.09)
    for (let x = -44; x <= 42; x += 4) {
        ctx.strokeStyle = x % 16 === 0 ? 'rgba(132, 174, 206, 0.14)' : 'rgba(119, 155, 181, 0.07)'
        ctx.beginPath(); ctx.moveTo(X(x), 0); ctx.lineTo(X(x), h); ctx.stroke()
    }
    for (let z = -28; z <= 36; z += 4) {
        ctx.strokeStyle = z % 16 === 0 ? 'rgba(132, 174, 206, 0.14)' : 'rgba(119, 155, 181, 0.07)'
        ctx.beginPath(); ctx.moveTo(0, Y(z)); ctx.lineTo(w, Y(z)); ctx.stroke()
    }

    // Room floor slabs (all 14 independent grand halls have equal architectural prominence)
    for (const [roomId, box] of Object.entries(rooms)) {
        const isActiveRoom = roomId === currentId
        ctx.fillStyle = isActiveRoom ? '#253b4f' : '#1e3143'
        rect(ctx, box)
    }

    // Service blocks, cargo, and gate jambs
    ctx.fillStyle = '#11202e'
    for (const box of staticObstacles) rect(ctx, box)

    // Architectural perimeter and partition walls
    ctx.fillStyle = '#9db7cb'
    for (const [wx, wz, wa, wb] of walls) {
        const pw = Math.max(1.5, wa * unit)
        const ph = Math.max(1.5, wb * unit)
        ctx.fillRect(X(wx) - pw / 2, Y(wz) - ph / 2, pw, ph)
    }

    // Active navigation route line (drawn under badges/player so labels stay crisp)
    if (path.length > 1) {
        ctx.save()
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.strokeStyle = 'rgba(131, 255, 223, 0.24)'
        ctx.lineWidth = Math.max(4, unit * 0.7)
        ctx.beginPath()
        ctx.moveTo(X(p.x), Y(p.z))
        for (let i = 1; i < path.length; i++) ctx.lineTo(X(path[i].x), Y(path[i].z))
        ctx.stroke()

        ctx.strokeStyle = '#9dffea'
        ctx.lineWidth = Math.max(2, unit * 0.28)
        ctx.setLineDash([unit * 0.9, unit * 0.55])
        ctx.stroke()
        ctx.setLineDash([])

        const end = path[path.length - 1]
        ctx.beginPath()
        ctx.arc(X(end.x), Y(end.z), unit * 0.9, 0, Math.PI * 2)
        ctx.strokeStyle = '#a8ffec'
        ctx.lineWidth = Math.max(1.6, unit * 0.22)
        ctx.stroke()
        ctx.restore()
    }

    // Station badges (all 14 independent halls share equal hero badge styling and full room titles)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const m of markers) {
        const s = stations[m.id]
        const sx = X(s.x), sy = Y(s.z)
        const isVisited = visited.has(m.id)
        const isActive = m.id === currentId
        const isHovered = m.id === hoveredMapId
        const isTracked = m.id === trackedId
        const r = (heroRadius[m.id] ?? Math.max(2.65, s.radius)) * unit

        if (isHovered || isActive || isTracked) {
            ctx.beginPath()
            ctx.arc(sx, sy, r + unit * 0.65, 0, Math.PI * 2)
            ctx.strokeStyle = isHovered ? '#ffffffcc' : isTracked ? '#9dffea' : m.accent + 'aa'
            ctx.lineWidth = Math.max(1.5, unit * (isHovered ? 0.24 : 0.18))
            ctx.stroke()
        }

        ctx.beginPath()
        ctx.arc(sx, sy, r, 0, Math.PI * 2)
        ctx.fillStyle = m.accent + (isHovered ? '52' : isActive ? '44' : isVisited ? '34' : '1d')
        ctx.fill()
        ctx.strokeStyle = isHovered ? '#ffffff' : m.accent
        ctx.lineWidth = Math.max(1.3, unit * (isHovered || isActive ? 0.24 : isVisited ? 0.2 : 0.15))
        ctx.stroke()

        const numSize = unit * (m.id === 'freedom' ? 2.35 : 1.88)
        ctx.font = `700 ${numSize}px "Cascadia Mono", Consolas, monospace`
        ctx.fillStyle = isHovered || isActive || isVisited ? '#f7fbff' : m.accent
        ctx.fillText(m.number, sx, sy + unit * 0.06)

        if (isVisited) {
            const ang = -Math.PI / 4
            const br = unit * 0.76
            drawCheckBadge(ctx, sx + Math.cos(ang) * r * 0.96, sy + Math.sin(ang) * r * 0.96, br, m.accent)
        }

        const pos = labelLayout[m.id] ?? { x: s.x, z: s.z + Math.max(3.0, s.radius) + 2.0, maxW: 11 }
        const lx = X(pos.x), ly = Y(pos.z)
        ctx.save()
        ctx.font = `600 ${Math.max(10.5, unit * 1.52)}px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif`
        ctx.lineWidth = Math.max(2.4, unit * 0.42)
        ctx.lineJoin = 'round'
        ctx.strokeStyle = 'rgba(8, 17, 29, 0.92)'
        ctx.strokeText(m.title, lx, ly, pos.maxW * unit)
        ctx.fillStyle = isHovered || isActive ? '#ffffff' : '#e9f3fc'
        ctx.fillText(m.title, lx, ly, pos.maxW * unit)
        ctx.restore()
    }

    // Lift platform + non-overlapping shaft badge
    const liftHovered = hoveredMapId === 'lift' || trackedId === 'lift'
    ctx.save()
    if (liftHovered) {
        ctx.strokeStyle = '#ffe0a3'
        ctx.lineWidth = Math.max(1.5, unit * 0.22)
        ctx.beginPath()
        ctx.roundRect(X(lift.x - 1.75), Y(lift.z - 1.75), 3.5 * unit, 3.5 * unit, unit * 0.55)
        ctx.stroke()
    }
    ctx.fillStyle = '#ffb844'
    ctx.beginPath()
    ctx.roundRect(X(lift.x - 1.35), Y(lift.z - 1.35), 2.7 * unit, 2.7 * unit, unit * 0.4)
    ctx.fill()
    ctx.font = `700 ${Math.max(9.5, unit * 1.35)}px "Cascadia Mono", Consolas, monospace`
    ctx.fillStyle = '#0c1622'
    ctx.fillText('↑', X(lift.x), Y(lift.z) + unit * 0.05)

    // Lift label pill sits north of the panoramic glass lift (z = lift.z - 3.6), clear of arrival & west doorway
    const liftTagX = lift.x + 1.1, liftTagZ = lift.z - 3.6
    ctx.strokeStyle = 'rgba(255, 184, 68, 0.55)'
    ctx.lineWidth = Math.max(1, unit * 0.14)
    ctx.beginPath()
    ctx.moveTo(X(lift.x), Y(lift.z - 1.4))
    ctx.lineTo(X(lift.x), Y(liftTagZ + 1.15))
    ctx.stroke()

    const liftTagW = unit * 6.4, liftTagH = unit * 2.25
    ctx.fillStyle = 'rgba(11, 22, 35, 0.92)'
    ctx.strokeStyle = liftHovered ? '#ffd480' : 'rgba(255, 184, 68, 0.5)'
    ctx.lineWidth = Math.max(1, unit * 0.14)
    ctx.beginPath()
    ctx.roundRect(X(liftTagX) - liftTagW / 2, Y(liftTagZ) - liftTagH / 2, liftTagW, liftTagH, unit * 0.45)
    ctx.fill()
    ctx.stroke()
    ctx.font = `600 ${Math.max(9.5, unit * 1.28)}px "Segoe UI", "Microsoft YaHei", sans-serif`
    ctx.fillStyle = '#ffd182'
    ctx.fillText('升降梯', X(liftTagX), Y(liftTagZ) + unit * 0.04)
    ctx.restore()

    // Project archive desk + non-overlapping divider badge (south of z=14 wall, zero collision with lobby player arrow)
    const libHovered = hoveredMapId === 'library' || trackedId === 'library'
    ctx.save()
    ctx.fillStyle = '#93e2ff'
    ctx.beginPath()
    ctx.roundRect(X(library.x - 2.65), Y(library.z - 0.52), 5.3 * unit, 1.04 * unit, unit * 0.3)
    ctx.fill()
    if (libHovered) {
        ctx.strokeStyle = '#e0f8ff'
        ctx.lineWidth = Math.max(1.4, unit * 0.2)
        ctx.stroke()
    }

    ctx.strokeStyle = 'rgba(147, 226, 255, 0.55)'
    ctx.lineWidth = Math.max(1, unit * 0.14)
    ctx.beginPath()
    ctx.moveTo(X(library.x), Y(library.z + 0.58))
    ctx.lineTo(X(library.x), Y(14.85))
    ctx.stroke()

    const libTagW = unit * 5.1, libTagH = unit * 2.25
    ctx.fillStyle = 'rgba(10, 21, 34, 0.94)'
    ctx.strokeStyle = libHovered ? '#d2f4ff' : 'rgba(147, 226, 255, 0.52)'
    ctx.lineWidth = Math.max(1, unit * 0.14)
    ctx.beginPath()
    ctx.roundRect(X(library.x) - libTagW / 2, Y(16.0) - libTagH / 2, libTagW, libTagH, unit * 0.45)
    ctx.fill()
    ctx.stroke()
    ctx.font = `600 ${Math.max(9.5, unit * 1.28)}px "Segoe UI", "Microsoft YaHei", sans-serif`
    ctx.fillStyle = '#dcf5ff'
    ctx.fillText('档案', X(library.x), Y(16.0) + unit * 0.04)
    ctx.restore()

    // Player FOV cone & direction arrow
    drawPlayerArrow(ctx, X(p.x), Y(p.z), yaw, unit, true)

    // Floating callout card for hovered/focused station or landmark
    if (hoveredMapId) {
        if (hoveredMapId === 'lift') {
            drawCallout(ctx, w, h, unit, X(lift.x), Y(lift.z), '↑', '观景升降梯', '升至 12.8 米高架步道', '#ffb844', '')
        } else if (hoveredMapId === 'library') {
            drawCallout(ctx, w, h, unit, X(library.x), Y(library.z), '▤', '作品档案', '馆内全文阅读与全站索引', '#93e2ff', '')
        } else if (hoveredMapId === 'lobby') {
            drawCallout(ctx, w, h, unit, X(lobby.x), Y(lobby.z), '00', '中央大厅', '展馆出发点', '#ffae47', currentId === 'lobby' ? '当前位置' : '')
        } else {
            const m = markers.find(item => item.id === hoveredMapId)
            const s = m ? stations[m.id] : null
            if (m && s) {
                const badge = m.id === currentId ? '当前位置' : visited.has(m.id) ? '已探索 ✓' : ''
                drawCallout(ctx, w, h, unit, X(s.x), Y(s.z), m.number, m.title, m.name || '', m.accent, badge)
            }
        }
    }
}
