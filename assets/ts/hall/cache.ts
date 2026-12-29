// Persistent Cache Storage loader + in-flight deduplication + early prefetch + byte progress.
// Breaks GitHub Pages' 10-minute Cache-Control ceiling while staying 100% transparent to offline/blob builds.

const CACHE_PREFIX = 'beitian-hall-assets-'
const CACHE_NAME = CACHE_PREFIX + 'v3'

type ProgressCb = (loaded: number, total: number) => void
type Flight = {
    promise: Promise<ArrayBuffer>
    listeners: Set<ProgressCb>
    loaded: number
    total: number
}

const inFlight = new Map<string, Flight>()
let cachePromise: Promise<Cache | null> | null = null
let cleanedOld = false

function canUseCache(url: string): boolean {
    if (typeof caches === 'undefined' || !url) return false
    return /^https?:/i.test(url)
}

function openAssetCache(): Promise<Cache | null> {
    if (!cachePromise) {
        cachePromise = (async () => {
            try {
                const c = await caches.open(CACHE_NAME)
                if (!cleanedOld) {
                    cleanedOld = true
                    caches.keys().then(keys => {
                        for (const k of keys) {
                            if (k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME) void caches.delete(k)
                        }
                    }).catch(() => {})
                }
                return c
            } catch {
                return null
            }
        })()
    }
    return cachePromise
}

export function isConstrainedNetwork(): boolean {
    const conn = (navigator as any)?.connection
    if (!conn) return false
    if (conn.saveData) return true
    const t = String(conn.effectiveType || '')
    return t === 'slow-2g' || t === '2g'
}

export function fetchCachedBuffer(
    url: string,
    opts?: { priority?: 'high' | 'low'; onProgress?: ProgressCb }
): Promise<ArrayBuffer> {
    const existing = inFlight.get(url)
    if (existing) {
        if (opts?.onProgress) {
            existing.listeners.add(opts.onProgress)
            if (existing.loaded > 0) opts.onProgress(existing.loaded, existing.total)
        }
        return existing.promise
    }

    const listeners = new Set<ProgressCb>()
    if (opts?.onProgress) listeners.add(opts.onProgress)

    const flight: Flight = { promise: null as any, listeners, loaded: 0, total: 0 }
    const emit = (loaded: number, total: number) => {
        flight.loaded = loaded
        flight.total = total
        for (const fn of flight.listeners) fn(loaded, total)
    }

    flight.promise = (async () => {
        const cacheable = canUseCache(url)
        const cache = cacheable ? await openAssetCache() : null
        if (cache) {
            try {
                const hit = await cache.match(url)
                if (hit && hit.ok) {
                    const buf = await hit.arrayBuffer()
                    if (buf.byteLength > 32) {
                        emit(buf.byteLength, buf.byteLength)
                        return buf
                    }
                }
            } catch {
                // Fall through to network fetch.
            }
        }

        const init: RequestInit & { priority?: string } = { credentials: 'same-origin' }
        if (opts?.priority) init.priority = opts.priority
        const res = await fetch(url, init)
        if (!res.ok) throw Error(`HTTP ${res.status} for ${url}`)

        const contentLength = Number(res.headers.get('content-length') || '0')
        const contentType = res.headers.get('content-type') || 'model/gltf-binary'
        let buffer: ArrayBuffer

        if (res.body && typeof res.body.getReader === 'function') {
            const reader = res.body.getReader()
            const chunks: Uint8Array[] = []
            let received = 0
            while (true) {
                const { done, value } = await reader.read()
                if (done) break
                if (value && value.byteLength) {
                    chunks.push(value)
                    received += value.byteLength
                    emit(received, contentLength)
                }
            }
            const merged = new Uint8Array(received)
            let offset = 0
            for (const c of chunks) {
                merged.set(c, offset)
                offset += c.byteLength
            }
            buffer = merged.buffer
            emit(received, Math.max(contentLength, received))
        } else {
            buffer = await res.arrayBuffer()
            emit(buffer.byteLength, buffer.byteLength)
        }

        if (cache && buffer.byteLength > 32) {
            try {
                const copy = buffer.slice(0)
                void cache.put(url, new Response(copy, {
                    status: 200,
                    headers: {
                        'Content-Type': contentType,
                        'Content-Length': String(copy.byteLength)
                    }
                })).catch(() => {})
            } catch {
                // Quota or private mode; ignore silently.
            }
        }
        return buffer
    })().finally(() => {
        inFlight.delete(url)
    })

    inFlight.set(url, flight)
    return flight.promise
}

export function prefetchBuffer(url: string, priority: 'high' | 'low' = 'high') {
    void fetchCachedBuffer(url, { priority }).catch(() => {})
}
