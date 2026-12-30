// Node 24. Test real Hugo data, the exported collision checks and the floor pathfinder.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stations, canStand, lobby, atLibrary, library, lift, makeLift, atLift, nearExhibit, locationOf, walk, onGallery } from '../../assets/ts/hall/plan.ts'
import { navigatorGrid, distance } from '../../assets/ts/hall/navigation.ts'
import { frameExhibit } from '../../assets/ts/hall/framing.ts'
import { GLTFLoader } from '../../static/vendor/three/GLTFLoader.js'
import { MeshoptDecoder } from '../../static/vendor/three/meshopt_decoder.module.js'
import { Box3, Vector3 } from '../../static/vendor/three/three.module.js'

const args = process.argv.slice(2)
const strictPosts = args.includes('--strict-posts')
const siteArg = args.find(arg => !arg.startsWith('--'))
if (!siteArg) {
    throw Error('Usage: node tools/hall/check.mjs <site directory> [--strict-posts]')
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const root = resolve(siteArg)
const html = readFileSync(join(root, 'hall/index.html'), 'utf8')

const attrValue = (tag, name) => {
    const match = tag.match(new RegExp(`(?<=\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
    return match ? (match[1] ?? match[2] ?? match[3]) : null
}

const escapeRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const hasAttrEq = (source, name, value) => {
    const v = escapeRe(value)
    return new RegExp(`(?<=\\s)${name}\\s*=\\s*(?:"${v}"|'${v}'|${v}(?=[\\s>]))`, 'i').test(source)
}

const isOptedOutInFrontmatter = postId => {
    const candidates = [
        join(repoRoot, 'content/post', postId, 'index.md'),
        join(repoRoot, 'content/post', postId + '.md')
    ]
    for (const file of candidates) {
        if (!existsSync(file)) continue
        const raw = readFileSync(file, 'utf8')
        const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
        if (!fm) return false
        return /^\s*(?:hall\s*:\s*false|hall_exclude\s*:\s*true)\s*(?:#.*)?$/m.test(fm[1])
    }
    return false
}

const baseMatch = html.match(/(?<=\s)data-base\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
assert.ok(baseMatch, 'Missing data-base attribute on hall/index.html')
const base = baseMatch[1] ?? baseMatch[2] ?? baseMatch[3]

const worldMatch = html.match(/<script\b[^>]*\sid\s*=\s*(?:"world-data"|'world-data'|world-data(?=[\s>]))[^>]*>([\s\S]*?)<\/script>/i)
assert.ok(worldMatch, 'Missing #world-data JSON block on hall/index.html')
const { rooms, posts } = JSON.parse(worldMatch[1])

const path = url => {
    assert.ok(url.startsWith(base), `Asset URL outside base (${base}): ${url}`)
    return join(root, decodeURIComponent(url.slice(base.length)))
}
const asset = url => {
    const p = path(url)
    assert.ok(statSync(p).size > 40, `Asset missing or unexpectedly tiny: ${p}`)
    return p
}

for (const [tag] of html.matchAll(/<(?:link|script)\b[^>]*>/gi)) {
    const url = attrValue(tag, 'src') || attrValue(tag, 'href')
    if (!url || /^(?:https?:|data:|mailto:)/i.test(url)) continue
    if (/\.(?:css|js|svg)(?:[?#].*)?$/i.test(url)) asset(url.split(/[?#]/)[0])
}

assert.equal(rooms.length, Object.keys(stations).length, `rooms (${rooms.length}) != stations (${Object.keys(stations).length})`)
for (const room of rooms) assert.ok(room.id in stations, `Room "${room.id}" missing from plan.ts stations`)
assert.equal(new Set(rooms.map(r => r.id)).size, rooms.length, 'Duplicate room id in data/hall.yaml')
assert.equal(new Set(rooms.map(r => r.number)).size, rooms.length, 'Duplicate room number in data/hall.yaml')

const postById = new Map(posts.map(p => [p.id, p]))
const roomByArticle = new Map()
for (const room of rooms) {
    if (!room.article) continue
    assert.ok(postById.has(room.article), `hall.yaml room "${room.id}" references missing article "${room.article}"`)
    assert.ok(!roomByArticle.has(room.article), `Duplicate hall.yaml article mapping for "${room.article}"`)
    roomByArticle.set(room.article, room)
}

const archiveStart = html.search(/<div\b[^>]*\sid\s*=\s*(?:"archive"|'archive'|archive(?=[\s>]))/i)
const worldStart = html.search(/<script\b[^>]*\sid\s*=\s*(?:"world-data"|'world-data'|world-data(?=[\s>]))/i)
assert.ok(archiveStart >= 0 && worldStart > archiveStart, 'Missing #archive section before #world-data')
const archive = html.slice(archiveStart, worldStart)

const templateMap = new Map()
const templateRe = /<template\b[^>]*\sid\s*=\s*(?:"story-([^"]+)"|'story-([^']+)'|story-([^\s>]+))[^>]*>([\s\S]*?)<\/template>/gi
for (const match of html.matchAll(templateRe)) {
    templateMap.set(match[1] ?? match[2] ?? match[3], match[4])
}

const unmappedPosts = []
const optedOutPosts = []
for (const post of posts) {
    const room = roomByArticle.get(post.id)
    assert.ok(hasAttrEq(archive, 'data-post', post.id), `${post.id} missing archive reader button`)
    let story = templateMap.get(post.id)
    if (story === undefined && post.storyUrl) {
        story = readFileSync(asset(post.storyUrl.split(/[?#]/)[0]), 'utf8')
    }
    assert.ok(typeof story === 'string', `${post.id} missing inline story template or storyUrl fragment`)
    assert.ok(story.length > 100, `${post.id} empty story body`)
    for (const [imgTag] of story.matchAll(/<img\b[^>]*>/gi)) {
        const image = attrValue(imgTag, 'src')
        if (!image || /^(?:https?:|data:)/i.test(image)) continue
        const resolved = image.startsWith('/') ? image : post.url + image
        asset(resolved.split(/[?#]/)[0])
    }
    const article = readFileSync(asset(post.url + 'index.html'), 'utf8')
    assert.ok(article.includes('<article'), `${post.id} rendered page missing <article>`)
    assert.ok(!article.includes('BV1xxxxxxxxx'), `${post.id} contains placeholder Bilibili ID`)
    if (room) {
        assert.ok(hasAttrEq(archive, 'data-id', room.id), `${post.id} missing archive route button to room "${room.id}"`)
        assert.ok(article.includes(base + 'hall/?exhibit=' + room.id), `${post.id} missing return link to hall/?exhibit=${room.id}`)
        for (const image of room.images || []) asset(post.url + image)
    } else if (isOptedOutInFrontmatter(post.id)) {
        optedOutPosts.push(post.id)
    } else {
        unmappedPosts.push(post.id)
    }
}

if (optedOutPosts.length) {
    console.log(`[info] Opted-out blog post(s) (archive-only): ${optedOutPosts.join(', ')}`)
}
if (unmappedPosts.length) {
    const message = `Unmapped blog post(s) without a hall room in data/hall.yaml (readable in archive only; add to data/hall.yaml or set "hall: false" in frontmatter to opt out): ${unmappedPosts.join(', ')}`
    if (strictPosts) assert.fail(message)
    console.warn(`[warn] ${message}`)
}

console.log(
    `Hugo articles, archive links and images: ${roomByArticle.size}/${posts.length} posts mapped to rooms ` +
    `(${rooms.length} exhibits, ${unmappedPosts.length + optedOutPosts.length} archive-only)`
)

for (const [pitch, count] of [[10, 24], [39, 12], [83, 1]]) {
    for (let i = 0; i < count; i++) asset(base + 'models/hall/apollo/v' + pitch + '-' + String(i).padStart(2, '0') + '.webp')
}
for (let i = 1; i <= 6; i++) asset(base + 'models/hall/apollo/0' + i + '.webp')
asset(base + 'models/hall/apollo/film.mp4')

// Verify hall PBR WebP textures (synced from static/textures/hall/ and referenced by materials.ts)
const listWebp = (dir, prefix = '') => {
    if (!existsSync(dir)) return []
    const found = []
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) found.push(...listWebp(join(dir, entry.name), rel))
        else if (entry.isFile() && extname(entry.name).toLowerCase() === '.webp') found.push(rel)
    }
    return found
}
const expectedTextures = new Set([
    ...listWebp(join(repoRoot, 'static/textures/hall')),
    ...listWebp(join(root, 'textures/hall'))
])
const materialsSrcPath = join(repoRoot, 'assets/ts/hall/materials.ts')
if (existsSync(materialsSrcPath)) {
    const materialsSrc = readFileSync(materialsSrcPath, 'utf8')
    for (const match of materialsSrc.matchAll(/['"]textures\/hall\/([a-zA-Z0-9_./-]+\.webp)['"]/g)) {
        expectedTextures.add(match[1])
    }
}
for (const rel of [...expectedTextures].sort()) {
    const file = asset(base + 'textures/hall/' + rel)
    const head = readFileSync(file).subarray(0, 12)
    assert.ok(
        head.length === 12 && head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'WEBP',
        `Invalid WebP header in hall PBR texture: ${file}`
    )
}
if (expectedTextures.size) {
    console.log(`Hall PBR textures: ${expectedTextures.size} .webp files verified`)
}

for (const key of rooms.flatMap(r => [r.model, r.variant]).filter(Boolean)) {
    const bin = readFileSync(asset(base + 'models/hall/' + key + '.glb'))
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bin).buffer, '')
    scene.updateMatrixWorld()
    const size = new Box3().setFromObject(scene, true).getSize(new Vector3())
    assert.ok(Number.isFinite(size.length()) && Math.min(size.x, size.y, size.z) > .1, `${key}.glb invalid bounds`)
    if (key === 'apollo') assert.ok(size.distanceTo(new Vector3(5.05, 1.125, 2.336)) < .003, 'apollo.glb bounds drifted')
    console.log(key, bin.length, size.toArray().map(a => a.toFixed(3)).join(' × '))
}

// Verify sculpted independent-hall exhibit prop GLBs under models/hall/props/*.glb
const propDirs = [join(repoRoot, 'static/models/hall/props'), join(root, 'models/hall/props')]
const propNames = new Set()
for (const dir of propDirs) {
    if (!existsSync(dir)) continue
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile() && extname(entry.name).toLowerCase() === '.glb') propNames.add(entry.name)
    }
}
for (const fileName of [...propNames].sort()) {
    const bin = readFileSync(asset(base + 'models/hall/props/' + fileName))
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bin).buffer, '')
    scene.updateMatrixWorld()
    const size = new Box3().setFromObject(scene, true).getSize(new Vector3())
    assert.ok(Number.isFinite(size.length()) && Math.min(size.x, size.y, size.z) > .05, `props/${fileName} invalid bounds`)
    console.log('props/' + fileName, bin.length, size.toArray().map(a => a.toFixed(3)).join(' × '))
}

const nav = navigatorGrid(canStand)
const places = { lobby }
for (const [id, { arrival: [x, z], yaw }] of Object.entries({ ...stations, library, lift })) {
    places[id] = { x, z }
    assert.ok(canStand(x, z), id + ' blocked')
    if (id === 'library') assert.ok(atLibrary(places[id], Math.PI))
    else if (id === 'lift') assert.ok(atLift(places[id]))
    else {
        assert.equal(locationOf(places[id]), id)
        assert.equal(nearExhibit(places[id], yaw), id)
        for (const aspect of [.46, .85, 1.6, 2.25]) {
            for (const pitch of [-.45, .2, .85, 1.36]) {
                for (let i = 0; i < 36; i++) {
                    const f = frameExhibit(id, stations[id], i * Math.PI / 18, pitch, aspect, 1)
                    assert.ok(Object.values(f).every(Number.isFinite) && f.y > 0 && f.fov > 0 && f.fov <= 132, id + ' bad camera')
                }
            }
        }
    }
}

for (const [x, z] of [
    [16, 9], [32.5, 2], [27, 9.5], [21.5, 17], [32.5, 17], [27, 24.5],
    [-19.25, 2], [-16, 19.8], [-29, 9.2], [-22.5, 17],
    [16, -10], [-16, -10], [-8.25, 14], [8.25, 14]
]) assert.ok(canStand(x, z), `closed door at ${x},${z}`)
for (const [x, z] of [
    [16, 13], [16, 1], [22, 2], [27, 2], [30, 32], [-16, 6], [16, 25], [19, 2],
    [-28, 2], [-29, 32], [-42, 17], [-35.5, 17], [-31.45, 9.5]
]) assert.ok(!canStand(x, z), `wall gap at ${x},${z}`)
const a = { x: 13, z: 9 }, b = { x: 32.5, z: -1 }, c = { x: -19.25, z: -1 }, d = { x: -13.5, z: 19.8 }
walk(a, 0, 0, 1, 5); walk(b, 0, -1, 0, 5); walk(c, 0, -1, 0, 5); walk(d, 0, 0, -1, 5)
assert.ok(a.x > 17.9 && b.z > 3.9 && c.z > 3.9 && d.x < -18.0, 'cannot walk through the new portals')

let count = 0
for (const burst of [false, true]) {
    for (const [from, p] of Object.entries(places)) {
        for (const [to, q] of Object.entries(places)) {
            const points = nav.route(p, q, burst), msg = from + ' -> ' + to + ' / burst=' + burst
            assert.ok(points.length >= 2 && distance(points[0], p) < 1e-6 && distance(points.at(-1), q) < 1e-6, msg)
            for (let j = 1; j < points.length; j++) {
                const start = points[j - 1], end = points[j]
                assert.ok(nav.open(start, end, burst), msg)
                const n = Math.ceil(distance(start, end) * 24)
                for (let k = 1; k < n; k++) {
                    const t = k / n, x = start.x + (end.x - start.x) * t, z = start.z + (end.z - start.z) * t
                    assert.ok(canStand(x, z, burst), msg + ' clips obstacle at ' + x + ',' + z)
                }
            }
            count++
        }
    }
}

for (const fast of [true, false]) {
    const v = { ...lobby, ...places.lift }, e = makeLift()
    for (const upper of [true, false]) {
        assert.ok(e.request(v, fast))
        for (let j = 0; j <= 300 && e.moving; j++) e.advance(v, 1 / 60)
        assert.equal(e.upper, upper); assert.equal(e.height, upper ? lift.top : 0)
        if (upper) {
            walk(v, Math.PI, 1, 0, 9, true); assert.ok(onGallery(v.x, v.z))
            walk(v, 0, 1, 0, 9, true); assert.ok(atLift(v))
        }
    }
}
console.log('All', count, 'routes across', Object.keys(places).length, 'destinations passed at 24 samples/metre, both poses. Lift OK.')
