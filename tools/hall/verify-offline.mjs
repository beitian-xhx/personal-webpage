// Static and Node-only checks for the portable offline bundle. No browser or HTTP server required.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { resolveObjectURL } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { bootstrap } from './portable.mjs'
import { GLTFLoader } from '../../static/vendor/three/GLTFLoader.js'
import { MeshoptDecoder } from '../../static/vendor/three/meshopt_decoder.module.js'

const [dir, output] = process.argv.slice(2)
if (!dir || !output) {
    throw Error('Usage: node tools/hall/verify-offline.mjs <site directory> <offline.html>')
}

const root = resolve(dir)
const site = readFileSync(join(root, 'hall/index.html'), 'utf8')
const html = readFileSync(resolve(output), 'utf8')
const sha12 = text => createHash('sha256').update(text).digest('hex').slice(0, 12)

const attrValue = (tag, name) => {
    const match = tag.match(new RegExp(`(?<=\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
    return match ? (match[1] ?? match[2] ?? match[3]) : null
}

const findTag = (source, tagName, predicate) => {
    const re = new RegExp(`<${tagName}\\b[^>]*>`, 'gi')
    for (const match of source.matchAll(re)) {
        if (predicate(match[0])) return match[0]
    }
    return null
}

const parseWorldData = (source, label) => {
    const match = source.match(/<script\b[^>]*\sid\s*=\s*(?:"world-data"|'world-data'|world-data(?=[\s>]))[^>]*>([\s\S]*?)<\/script>/i)
    assert.ok(match, `${label}: missing #world-data JSON block`)
    return JSON.parse(match[1])
}

const extractTemplates = source => {
    const map = new Map()
    const re = /<template\b[^>]*\sid\s*=\s*(?:"story-([^"]+)"|'story-([^']+)'|story-([^\s>]+))[^>]*>([\s\S]*?)<\/template>/gi
    for (const match of source.matchAll(re)) {
        const id = match[1] ?? match[2] ?? match[3]
        assert.ok(!map.has(id), `Duplicate story template #story-${id}`)
        map.set(id, match[4])
    }
    return map
}

// 1. Validate offline shell hygiene (no external scripts/styles, offline markers, inline icon & CSS)
assert.ok(
    !/<script\b[^>]*\ssrc\s*=|<link\b[^>]*\srel\s*=\s*(?:"(?:stylesheet|modulepreload)"|'(?:stylesheet|modulepreload)'|(?:stylesheet|modulepreload)(?=[\s>]))/i.test(html),
    'Offline bundle still contains an external <script src>, stylesheet, or modulepreload link'
)
for (const slug of ['bar-chart-race-template', 'github-weekly-report']) {
    assert.ok(!html.includes(slug), `Offline bundle still contains removed work: ${slug}`)
}
assert.ok(html.includes('OFFLINE MUSEUM'), 'Offline bundle missing OFFLINE MUSEUM badge')
assert.ok(html.includes('访问网站 ↗'), 'Offline bundle missing rewritten external link text (访问网站 ↗)')

const iconTag = findTag(html, 'link', tag => attrValue(tag, 'rel')?.toLowerCase() === 'icon')
assert.ok(iconTag && attrValue(iconTag, 'href')?.startsWith('data:image/svg+xml;base64,'), 'Offline bundle missing inline data-URI favicon')

// 2. Locate and verify bootstrap runtime + embedded asset payload + entry module script
const marker = '<script>(' + bootstrap.toString() + ')('
const first = html.indexOf(marker)
assert.ok(first > 0, 'Bootstrap runtime mismatch: offline bundle does not match current tools/hall/portable.mjs (rebuild with tools/hall/offline.mjs)')

const tail = html.slice(first + marker.length)
const splitMatch = tail.match(/\)\s*<\/script>\s*<script\b[^>]*\stype\s*=\s*(?:"module"|'module'|module(?=[\s>]))[^>]*>/i)
assert.ok(splitMatch, 'Could not locate inline module script boundary after bootstrap payload')

const [data, base] = JSON.parse('[' + tail.slice(0, splitMatch.index) + ']')
const afterModuleOpen = tail.slice(splitMatch.index + splitMatch[0].length)
const scriptEnd = afterModuleOpen.indexOf('</script>')
assert.ok(scriptEnd > 0, 'Could not locate closing </script> for inline module')
const script = afterModuleOpen.slice(0, scriptEnd)

const baseTag = findTag(html, 'base', tag => Boolean(attrValue(tag, 'href')))
assert.equal(attrValue(baseTag || '', 'href'), base, 'Offline <base href> does not match bootstrap base URL')
const worldEl = findTag(html, 'main', tag => attrValue(tag, 'id') === 'world')
assert.equal(attrValue(worldEl || '', 'data-base'), base, 'Offline #world data-base does not match bootstrap base URL')

// 3. Syntax check and drift check against built site JS & CSS
const check = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: script })
assert.equal(check.status, 0, 'Inline entry module syntax error: ' + check.stderr.toString().slice(0, 400))

const prefix = new URL(base).pathname
const toDiskPath = urlPath => {
    const pathname = decodeURIComponent(new URL(urlPath, base).pathname)
    assert.ok(pathname.startsWith(prefix), `Site asset path outside base (${prefix}): ${urlPath}`)
    return join(root, pathname.slice(prefix.length))
}

let siteEntrySrc = null
for (const [tag] of site.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/gi)) {
    const open = tag.slice(0, tag.indexOf('>') + 1)
    if (attrValue(open, 'type')?.toLowerCase() === 'module' && attrValue(open, 'src')) {
        siteEntrySrc = attrValue(open, 'src')
        break
    }
}
assert.ok(siteEntrySrc, 'Site hall/index.html missing entry <script type="module" src="...">')
const expectedScript = readFileSync(toDiskPath(siteEntrySrc), 'utf8').replace(/<\/script/gi, '<\\/script')
if (script !== expectedScript) {
    assert.fail(
        `Entry module drift between offline bundle (${script.length} chars, sha256:${sha12(script)}) ` +
        `and site build (${expectedScript.length} chars, sha256:${sha12(expectedScript)}). ` +
        'Rebuild offline bundle with tools/hall/offline.mjs.'
    )
}

const siteStyleTag = findTag(site, 'link', tag => attrValue(tag, 'rel')?.toLowerCase() === 'stylesheet')
assert.ok(siteStyleTag, 'Site hall/index.html missing stylesheet <link>')
const expectedCss = readFileSync(toDiskPath(attrValue(siteStyleTag, 'href')), 'utf8')
const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/i)
assert.ok(styleMatch, 'Offline bundle missing inline <style> block')
if (styleMatch[1] !== expectedCss) {
    assert.fail(
        `Inline CSS drift between offline bundle (${styleMatch[1].length} chars, sha256:${sha12(styleMatch[1])}) ` +
        `and site build (${expectedCss.length} chars, sha256:${sha12(expectedCss)}). ` +
        'Rebuild offline bundle with tools/hall/offline.mjs.'
    )
}

// 4. World data & key interactive feature parity
const siteData = parseWorldData(site, 'site hall/index.html')
const offlineData = parseWorldData(html, 'offline bundle')
assert.deepEqual(offlineData, siteData, '#world-data in offline bundle drifted from site build')
const { rooms, posts } = offlineData
const postById = new Map(posts.map(post => [post.id, post]))

// Pin release invariants independently of the site build, which may itself be stale.
const twoDigits = n => String(n).padStart(2, '0')
for (const { id } of rooms) {
    assert.ok(id !== 'race' && id !== 'trending', `Removed room in offline bundle: ${id}`)
}
assert.equal(rooms.length, 14, 'Expected exactly 14 offline rooms')
assert.equal(new Set(rooms.map(room => room.id)).size, 14, 'Duplicate offline room ID')
assert.deepEqual(rooms.map(room => room.number).sort(), Array.from({ length: 14 }, (_, i) => twoDigits(i + 1)),
    'Offline room numbers must cover 01 through 14 exactly once')
assert.equal(posts.length, 12, 'Expected exactly 12 offline articles')
assert.equal(postById.size, 12, 'Duplicate offline article ID')

const shell = html.slice(0, first).replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
assert.ok(findTag(shell, 'button', tag => attrValue(tag, 'id') === 'switchWall'),
    'Offline bundle missing <button id="switchWall">')

for (const requiredId of ['archive', 'reader', 'finder', 'shutter', 'proof', 'album', 'reel', 'map', 'instant', 'walking']) {
    assert.ok(
        new RegExp(`\\sid\\s*=\\s*(?:"${requiredId}"|'${requiredId}'|${requiredId}(?=[\\s>]))`, 'i').test(html),
        `Offline bundle missing expected UI element #${requiredId}`
    )
}

// 5. Decode every embedded asset through portable bootstrap & verify byte fidelity
const paths = Object.keys(data)
const expectedModels = new Set(rooms.flatMap(room => [room.model, room.variant]).filter(Boolean))
const usesExternalThree = script.includes('vendor/three/three.module.js')
const requiredPaths = new Set([
    ...(usesExternalThree ? [
        'vendor/three/three.module.js',
        'vendor/three/meshopt_decoder.module.js',
        'vendor/utils/BufferGeometryUtils.js',
        'vendor/three/GLTFLoader.js'
    ] : []),
    'models/hall/apollo/film.mp4',
    ...Array.from({ length: 35 }, (_, i) => `textures/hall/anime/gallery-${twoDigits(i + 1)}.webp`),
    ...[1, 2, 3, 4, 5, 6].map(i => `models/hall/apollo/0${i}.webp`),
    ...[...expectedModels].map(key => `models/hall/${key}.glb`)
].map(rel => decodeURIComponent(new URL(rel, base).pathname)))
for (const [pitch, n] of [[10, 24], [39, 12], [83, 1]]) {
    for (let i = 0; i < n; i++) {
        requiredPaths.add(decodeURIComponent(new URL(`models/hall/apollo/v${pitch}-${String(i).padStart(2, '0')}.webp`, base).pathname))
    }
}
for (const room of rooms) {
    if (!room.images?.length) continue
    const post = postById.get(room.article)
    assert.ok(post, `Room "${room.id}" references missing article "${room.article}"`)
    for (const image of room.images) {
        requiredPaths.add(decodeURIComponent(new URL(post.url + image, base).pathname))
    }
}
const listByExt = (dir, ext, prefix = '') => {
    if (!existsSync(dir)) return []
    const found = []
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) found.push(...listByExt(join(dir, entry.name), ext, rel))
        else if (entry.isFile() && extname(entry.name).toLowerCase() === ext) found.push(rel)
    }
    return found
}
const hallTextures = listByExt(join(root, 'textures/hall'), '.webp')
const hallTexturePaths = new Set(
    hallTextures.map(rel => decodeURIComponent(new URL(`textures/hall/${rel}`, base).pathname))
)
for (const texPath of hallTexturePaths) requiredPaths.add(texPath)
const hallProps = listByExt(join(root, 'models/hall/props'), '.glb')
for (const rel of hallProps) {
    requiredPaths.add(decodeURIComponent(new URL(`models/hall/props/${rel}`, base).pathname))
}

for (const required of requiredPaths) {
    assert.ok(Object.hasOwn(data, required), `Missing required embedded asset: ${required}`)
}

const host = {}
bootstrap(data, base, host)
const readBlob = url => {
    const result = resolveObjectURL(url)
    assert.ok(result, `Resolved asset URL is not a local blob: ${url}`)
    return result
}

let models = 0
let images = 0
let pbrTextures = 0
let modules = 0
let movies = 0
for (const path of paths) {
    assert.ok(path.startsWith(prefix), `Embedded asset outside site base (${prefix}): ${path}`)
    const src = readFileSync(join(root, path.slice(prefix.length)))
    const encodedPath = new URL(path, base).pathname
    const url = host.hallFile(encodedPath)
    const asset = readBlob(url)
    const bytes = await asset.arrayBuffer()
    assert.equal(host.hallFile(encodedPath), url, `hallFile cache mismatch on repeated read: ${path}`)
    if (path.endsWith('.js')) {
        const code = await asset.text()
        assert.ok(!/from\s*['"]\.\.?\//.test(code), `Unrewritten relative import in embedded module: ${path}`)
        const imports = [...code.matchAll(/from\s*['"](blob:[^'"]+)['"]/g)]
        for (const [, spec] of imports) {
            assert.equal(readBlob(spec).type, 'text/javascript', `Non-JS import target in ${path}`)
        }
        if (path.endsWith('GLTFLoader.js')) assert.equal(imports.length, 2, 'GLTFLoader.js should rewrite 2 local imports')
        if (path.endsWith('BufferGeometryUtils.js')) assert.equal(imports.length, 1, 'BufferGeometryUtils.js should rewrite 1 local import')
        modules++
    } else {
        const decodedBuf = Buffer.from(bytes)
        assert.ok(src.equals(decodedBuf), `Embedded asset bytes differ from disk: ${path}`)
        if (path.endsWith('.glb')) {
            const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '')
            assert.ok(scene.children.length > 0, `Decoded GLB has empty scene: ${path}`)
            models++
        } else if (asset.type.startsWith('image/')) {
            if (hallTexturePaths.has(path)) {
                assert.equal(asset.type, 'image/webp', `Hall PBR texture has wrong MIME type: ${path} (${asset.type})`)
                assert.ok(
                    decodedBuf.length >= 12 && decodedBuf.subarray(0, 4).toString('ascii') === 'RIFF' && decodedBuf.subarray(8, 12).toString('ascii') === 'WEBP',
                    `Hall PBR texture is not a valid WebP binary: ${path}`
                )
                pbrTextures++
            }
            images++
        } else if (asset.type === 'video/mp4') {
            movies++
        }
    }
}

assert.equal(Object.keys(data).length, 0, `Expected embedded asset map to be freed after decoding, ${Object.keys(data).length} remained`)
assert.equal(models, expectedModels.size + hallProps.length, `Expected ${expectedModels.size + hallProps.length} decoded GLB models, got ${models}`)
assert.equal(pbrTextures, hallTextures.length, `Expected ${hallTextures.length} decoded hall PBR textures, got ${pbrTextures}`)
assert.equal(movies, 1, `Expected 1 embedded MP4 movie, got ${movies}`)
assert.equal(modules, usesExternalThree ? 4 : 0, `Expected ${usesExternalThree ? 4 : 0} embedded ES vendor modules, got ${modules}`)

// 6. Verify story templates 1:1 with site build (inline or external storyUrl fragments) and confirm every local <img> resolves
const siteTemplates = extractTemplates(site)
if (siteTemplates.size === 0) {
    for (const post of siteData.posts) {
        if (post.storyUrl) {
            siteTemplates.set(post.id, readFileSync(toDiskPath(post.storyUrl), 'utf8'))
        }
    }
}
const offlineTemplates = extractTemplates(html)
assert.equal(offlineTemplates.size, 12, 'Expected exactly 12 offline story templates')
for (const id of postById.keys()) {
    assert.ok(offlineTemplates.has(id), `Missing offline story template #story-${id}`)
    assert.ok(offlineTemplates.get(id).trim().length > 100, `Empty or truncated offline story #story-${id}`)
}
const missingTemplates = [...siteTemplates.keys()].filter(id => !offlineTemplates.has(id))
const extraTemplates = [...offlineTemplates.keys()].filter(id => !siteTemplates.has(id))
const driftedTemplates = [...siteTemplates.keys()].filter(id => offlineTemplates.has(id) && offlineTemplates.get(id) !== siteTemplates.get(id))
if (missingTemplates.length || extraTemplates.length || driftedTemplates.length) {
    assert.fail(
        `Story template mismatch — missing: [${missingTemplates.join(', ')}], ` +
        `extra: [${extraTemplates.join(', ')}], drifted: [${driftedTemplates.join(', ')}]`
    )
}
assert.equal(offlineTemplates.size, posts.length, `Template count (${offlineTemplates.size}) != posts count (${posts.length})`)

let checkedImgs = 0
for (const [id, content] of offlineTemplates) {
    const post = postById.get(id)
    const origin = post ? new URL(post.url, base) : new URL(base)
    for (const [imgTag] of content.matchAll(/<img\b[^>]*>/gi)) {
        const src = attrValue(imgTag, 'src')
        if (!src || src.startsWith('data:')) continue
        const resolved = new URL(src, origin)
        if (resolved.origin !== new URL(base).origin) continue
        readBlob(host.hallFile(resolved.pathname))
        checkedImgs++
    }
}

console.log(
    `Offline verification OK: ${models} GLB models, ${modules} ES modules, ${images} images (${pbrTextures} hall PBR textures, ${checkedImgs} story <img> refs), ` +
    `${movies} movie, ${offlineTemplates.size} intact articles, CSS/JS in sync. Syntax OK.`
)
