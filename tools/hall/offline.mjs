// Roll up the production or unminified Hugo hall into a single, local file. Node 24, no network.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, relative, extname } from 'node:path'
import { bootstrap } from './portable.mjs'
import { strict as assert } from 'node:assert'

if (!process.argv[2] || !process.argv[3]) {
    throw Error('Usage: node tools/hall/offline.mjs <site directory> <output.html>')
}

const root = resolve(process.argv[2])
const output = resolve(process.argv[3])
const htmlPath = join(root, 'hall/index.html')
assert.ok(output !== htmlPath && extname(output) === '.html', 'Choose a separate output HTML')

let html = readFileSync(htmlPath, 'utf8')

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

const canonicalTag = findTag(html, 'link', tag => attrValue(tag, 'rel')?.toLowerCase() === 'canonical')
assert.ok(canonicalTag, 'Missing <link rel="canonical"> in hall/index.html')
const canonical = attrValue(canonicalTag, 'href')
assert.ok(canonical, 'Missing href on canonical link in hall/index.html')
const site = new URL('../', canonical)

const worldMatch = html.match(/<script\b[^>]*\sid\s*=\s*(?:"world-data"|'world-data'|world-data(?=[\s>]))[^>]*>([\s\S]*?)<\/script>/i)
assert.ok(worldMatch, 'Missing #world-data JSON script in hall/index.html')
const { rooms, posts } = JSON.parse(worldMatch[1])

const normalize = (name, origin = site) => decodeURIComponent(new URL(name, origin).pathname)
const disk = (name, origin = site) => {
    const path = normalize(name, origin)
    assert.ok(path.startsWith(site.pathname), `Asset outside site base (${site.pathname}): ${name}`)
    const file = resolve(root, path.slice(site.pathname.length))
    assert.ok(!relative(root, file).startsWith('..'), `Asset escapes site directory: ${name}`)
    return file
}

const data = {}
const types = {
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.avif': 'image/avif',
    '.svg': 'image/svg+xml',
    '.js': 'text/javascript',
    '.glb': 'model/gltf-binary',
    '.mp4': 'video/mp4'
}

function add(name, origin = site) {
    if (!name || name.startsWith('data:')) return
    const resolved = new URL(name, origin)
    if (resolved.origin !== site.origin) return
    const path = decodeURIComponent(resolved.pathname)
    if (data[path]) return
    const type = types[extname(path).toLowerCase()]
    assert.ok(type, 'Unknown asset type ' + path)
    data[path] = [type, readFileSync(disk(name, origin)).toString('base64')]
}

// Tree-shaken single-bundle builds inline Three.js/GLTFLoader/MeshoptDecoder into the entry script;
// only embed external vendor ES modules if the entry bundle still imports them dynamically.
const postById = new Map(posts.map(post => [post.id, post]))
for (const room of rooms) {
    for (const key of [room.model, room.variant]) {
        if (key) add('models/hall/' + key + '.glb')
    }
    if (room.images?.length) {
        const post = postById.get(room.article)
        assert.ok(post, `Room "${room.id}" references missing article "${room.article}"`)
        for (const image of room.images) add(post.url + image)
    }
}

for (const [pitch, n] of [[10, 24], [39, 12], [83, 1]]) {
    for (let i = 0; i < n; i++) add('models/hall/apollo/v' + pitch + '-' + String(i).padStart(2, '0') + '.webp')
}
for (let i = 1; i <= 6; i++) add('models/hall/apollo/0' + i + '.webp')
add('models/hall/apollo/film.mp4')

// Auto-embed all procedural/CC0 hall PBR textures under textures/hall/*.webp
function listByExt(dir, ext, prefix = '') {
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
for (const rel of hallTextures) add('textures/hall/' + rel)
// Auto-embed all sculpted exhibit prop GLBs under models/hall/props/*.glb
const hallProps = listByExt(join(root, 'models/hall/props'), '.glb')
for (const rel of hallProps) add('models/hall/props/' + rel)

// Embed story templates (either already inline in hall/index.html or loaded from external fingerprinted storyUrl fragments)
// so the portable single-file edition keeps all 12 articles readable completely offline with zero network calls.
const templateRe = /<template\b[^>]*\sid\s*=\s*(?:"story-([^"]+)"|'story-([^']+)'|story-([^\s>]+))[^>]*>([\s\S]*?)<\/template>/gi
const seenTemplates = new Set()
const injectedTemplates = []
for (const match of html.matchAll(templateRe)) {
    const id = match[1] ?? match[2] ?? match[3]
    seenTemplates.add(id)
    const post = postById.get(id)
    const baseUrl = post ? new URL(post.url, site) : site
    for (const [imgTag] of match[4].matchAll(/<img\b[^>]*>/gi)) {
        const src = attrValue(imgTag, 'src')
        if (src) add(src, baseUrl)
    }
}
for (const post of posts) {
    if (seenTemplates.has(post.id)) continue
    assert.ok(post.storyUrl, `Post "${post.id}" missing both inline template and storyUrl`)
    const content = readFileSync(disk(post.storyUrl), 'utf8')
    const baseUrl = new URL(post.url, site)
    for (const [imgTag] of content.matchAll(/<img\b[^>]*>/gi)) {
        const src = attrValue(imgTag, 'src')
        if (src) add(src, baseUrl)
    }
    injectedTemplates.push(`<template id="story-${post.id}">${content}</template>`)
    seenTemplates.add(post.id)
}
for (const [imgTag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const src = attrValue(imgTag, 'src')
    if (src) add(src)
}

const styleTag = findTag(html, 'link', tag => attrValue(tag, 'rel')?.toLowerCase() === 'stylesheet')
assert.ok(styleTag, 'Missing stylesheet <link> in hall/index.html')
const styleHref = attrValue(styleTag, 'href')
assert.ok(styleHref, 'Missing href on stylesheet <link>')
const css = readFileSync(disk(styleHref), 'utf8')

const moduleScriptRe = /<script\b[^>]*>[\s\S]*?<\/script>/gi
let entryScriptTag = null
let entryScriptSrc = null
for (const [tag] of html.matchAll(moduleScriptRe)) {
    const open = tag.slice(0, tag.indexOf('>') + 1)
    if (attrValue(open, 'type')?.toLowerCase() === 'module' && attrValue(open, 'src')) {
        entryScriptTag = tag
        entryScriptSrc = attrValue(open, 'src')
        break
    }
}
assert.ok(entryScriptTag && entryScriptSrc, 'Missing entry <script type="module" src="..."> in hall/index.html')
const code = readFileSync(disk(entryScriptSrc), 'utf8')
if (code.includes('vendor/three/three.module.js')) {
    for (const path of ['three/three.module.js', 'three/meshopt_decoder.module.js', 'utils/BufferGeometryUtils.js', 'three/GLTFLoader.js']) {
        add('vendor/' + path)
    }
}

const iconTag = findTag(html, 'link', tag => attrValue(tag, 'rel')?.toLowerCase() === 'icon')
assert.ok(iconTag, 'Missing favicon <link rel="icon"> in hall/index.html')
const iconHref = attrValue(iconTag, 'href') || 'favicon.svg'
const icon = readFileSync(disk(iconHref)).toString('base64')

const escapeScript = source => source.replace(/<\/script/gi, '<\\/script')

assert.ok(/<head\b[^>]*>/i.test(html), 'Missing <head> tag in hall/index.html')
assert.ok(/(?<=\s)data-base\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i.test(html), 'Missing data-base attribute in hall/index.html')

html = html
    .replace(/<head\b[^>]*>/i, match => match + '<base href="' + site.href + '">')
    .replace(/<script\b[^>]*\sid\s*=\s*(?:"hall-early-boot"|'hall-early-boot'|hall-early-boot(?=[\s>]))[^>]*>[\s\S]*?<\/script>/i, '')
    .replace(/(?<=\s)data-base\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, 'data-base="' + site.href + '"')
    .replace(/\s+data-sw\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '')
    .replace(/\s+data-cdn-sha\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '')
    .replace(styleTag, () => '<style>' + css + '</style>')
    .replace(/<link\b[^>]*>/gi, tag => /^(?:modulepreload|preload)$/i.test(attrValue(tag, 'rel') || '') ? '' : tag)
    .replace(iconTag, () => '<link rel="icon" href="data:image/svg+xml;base64,' + icon + '">')
    .replace(/(<script\b[^>]*\sid\s*=\s*(?:"world-data"|'world-data'|world-data(?=[\s>]))[^>]*>)/i, (_, tag) => injectedTemplates.join('') + tag)
    .replace(entryScriptTag, () => '<script>(' + escapeScript(bootstrap.toString()) + ')(' + JSON.stringify(data) +
        ',' + JSON.stringify(site.href) + ')</script><script type="module">' + escapeScript(code) + '</script>')
    .replace('打开原网页 ↗', '访问网站 ↗')
    .replace('ORBITAL MUSEUM', 'OFFLINE MUSEUM')

assert.ok(
    !/<script\b[^>]*\ssrc\s*=|<link\b[^>]*\srel\s*=\s*(?:"(?:stylesheet|modulepreload)"|'(?:stylesheet|modulepreload)'|(?:stylesheet|modulepreload)(?=[\s>]))/i.test(html),
    'External script, stylesheet, or modulepreload link remained in offline bundle'
)
assert.ok(html.includes('host.hallFile'), 'Portable bootstrap runtime missing from offline bundle')
assert.ok(/<script\b[^>]*\stype\s*=\s*(?:"module"|'module'|module(?=[\s>]))[^>]*>/i.test(html), 'Inline module script missing from offline bundle')
const embeddedTemplates = [...html.matchAll(templateRe)].length
assert.equal(embeddedTemplates, posts.length, `Expected ${posts.length} story templates, found ${embeddedTemplates}`)

writeFileSync(output, html)
console.log(
    'Portable:', output, Buffer.byteLength(html), 'bytes', Object.keys(data).length,
    `embedded files (${hallTextures.length} hall PBR textures) and`, posts.length, 'articles'
)
