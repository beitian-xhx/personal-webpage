// Create JS dependencies first. The GLTF loader and geometry helpers must import
// exactly the same Three.js instance. Media (including large videos like film.mp4)
// is decoded strictly on demand when requested via hallFile(), avoiding startup stalls.
export function bootstrap(assets, base, host = window) {
    const urls = new Map()
    const chunkSize = 262144 // Multiple of 4 base64 chars => 196,608 raw bytes per chunk
    function url(parts, type) {
        return URL.createObjectURL(new Blob(parts, { type }))
    }
    function decode(b64) {
        if (typeof Uint8Array.fromBase64 === 'function') {
            return [Uint8Array.fromBase64(b64)]
        }
        const parts = []
        for (let offset = 0; offset < b64.length; offset += chunkSize) {
            const binary = atob(b64.slice(offset, offset + chunkSize))
            const bytes = new Uint8Array(binary.length)
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
            parts.push(bytes)
        }
        return parts
    }
    function decodeText(parts) {
        const decoder = new TextDecoder()
        let text = ''
        for (let i = 0; i < parts.length; i++) {
            text += decoder.decode(parts[i], { stream: i + 1 < parts.length })
        }
        return text
    }
    function get(path) {
        if (urls.has(path)) return urls.get(path)
        if (!assets[path]) throw Error('Missing portable asset ' + path)
        const [type, b64] = assets[path]
        const parts = decode(b64)
        if (type === 'text/javascript') {
            const source = decodeText(parts)
            const linked = source.replace(/from\s*(['"])(\.{1,2}\/[^'"]+)\1/g, (_, q, relative) => {
                const name = new URL(relative, new URL(path, base)).pathname
                return 'from ' + q + get(name) + q
            })
            urls.set(path, url([linked], type))
        } else {
            urls.set(path, url(parts, type))
        }
        delete assets[path]
        return urls.get(path)
    }
    host.hallFile = path => get(decodeURIComponent(path))
}
