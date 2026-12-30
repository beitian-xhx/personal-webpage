// Persistent Cache Storage loader + early <head> fetch handoff + hedged CDN mirror + true uncompressed byte progress.
// Breaks GitHub Pages' 10-minute Cache-Control ceiling while staying 100% transparent to offline/blob builds.

const LEGACY_CACHE_PREFIX = 'beitian-hall-assets-'
const MEDIA_CACHE_PREFIX = 'hall-media-'
const CACHE_NAME = MEDIA_CACHE_PREFIX + 'v2'
const CDN_HOSTS = ['fastly.jsdelivr.net', 'gcore.jsdelivr.net'] as const
const CDN_PREF_KEY = 'beitian-hall-cdn-pref'
const HEDGE_DELAY_MS = 1450
const HEDGE_ORIGIN_TRUST_MS = 2200

type ProgressCb = (loaded: number, total: number) => void
type FetchOpts = {
    priority?: 'high' | 'low'
    expectedBytes?: number
    onProgress?: ProgressCb
}
type Flight = {
    promise: Promise<ArrayBuffer>
    listeners: Set<ProgressCb>
    loaded: number
    total: number
}

declare global {
    interface Window {
        __hallEarlyFetch?: Record<string, Promise<Response>>
    }
}

const inFlight = new Map<string, Flight>()
let cachePromise: Promise<Cache | null> | null = null
let cleanedOld = false
let cdnSha = ''
let cdnBasePath = '/'

export function configureAssetDelivery(opts: { cdnSha?: string; basePath?: string }) {
    const sha = (opts.cdnSha || '').trim()
    cdnSha = /^[a-f0-9]{40}$/i.test(sha) ? sha : ''
    if (opts.basePath) {
        cdnBasePath = opts.basePath.endsWith('/') ? opts.basePath : opts.basePath + '/'
    }
}

function canUseCache(url: string): boolean {
    if (typeof caches === 'undefined' || !url) return false
    return /^https?:/i.test(url)
}

function isSwControlling(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller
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
                            if (
                                k.startsWith(LEGACY_CACHE_PREFIX) ||
                                (k.startsWith(MEDIA_CACHE_PREFIX) && k !== CACHE_NAME)
                            ) {
                                void caches.delete(k)
                            }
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

function toCdnUrl(originUrl: string, hostIndex = 0): string | null {
    if (!cdnSha || typeof location === 'undefined' || !/^https:/i.test(originUrl)) return null
    if ((window as any).hallFile) return null
    try {
        const u = new URL(originUrl)
        if (u.origin !== location.origin) return null
        if (!u.pathname.startsWith(cdnBasePath)) return null
        const rel = u.pathname.slice(cdnBasePath.length)
        // Only hedge immutable static GLB models that live under static/ in the repo.
        if (!/^models\/hall\/.+\.glb$/i.test(rel)) return null
        const host = CDN_HOSTS[hostIndex] || CDN_HOSTS[0]
        return `https://${host}/gh/beitian-xhx/personal-webpage@${cdnSha}/static/${rel}`
    } catch {
        return null
    }
}

function isValidGlb(buf: ArrayBuffer): boolean {
    if (buf.byteLength < 20) return false
    const v = new Uint8Array(buf, 0, 4)
    return v[0] === 0x67 && v[1] === 0x6c && v[2] === 0x54 && v[3] === 0x46 // 'glTF'
}

function getPreferredSource(): 'origin' | 'cdn' | '' {
    try {
        const v = sessionStorage.getItem(CDN_PREF_KEY)
        return v === 'cdn' || v === 'origin' ? v : ''
    } catch {
        return ''
    }
}

function setPreferredSource(src: 'origin' | 'cdn') {
    try {
        sessionStorage.setItem(CDN_PREF_KEY, src)
    } catch {}
}

async function fetchWithHedge(url: string, priority?: 'high' | 'low'): Promise<{ res: Response; source: 'origin' | 'cdn' }> {
    // 1. Grab early <head> speculative fetch if present (0ms handoff; still hedged if origin TTFB stalls!).
    const earlyMap = typeof window !== 'undefined' ? window.__hallEarlyFetch : undefined
    let earlyPromise: Promise<Response> | null = null
    if (earlyMap && Object.prototype.hasOwnProperty.call(earlyMap, url)) {
        earlyPromise = earlyMap[url]
        delete earlyMap[url]
    }

    const cdnUrl = toCdnUrl(url, 0)
    const originInit: RequestInit & { priority?: string } = { credentials: 'same-origin' }
    if (priority) originInit.priority = priority

    if (!cdnUrl) {
        if (earlyPromise) {
            try {
                const res = await earlyPromise
                if (res && res.ok) return { res, source: 'origin' }
            } catch {}
        }
        const res = await fetch(url, originInit)
        if (!res.ok) throw Error(`HTTP ${res.status} for ${url}`)
        return { res, source: 'origin' }
    }

    // If an early origin fetch is already in flight, let origin be primary so we never waste its TCP/TLS head start,
    // while still launching the CDN hedge if TTFB stalls beyond threshold.
    const pref = getPreferredSource()
    const preferCdn = !earlyPromise && pref === 'cdn'
    const hedgeDelay = !preferCdn && pref === 'origin' ? HEDGE_ORIGIN_TRUST_MS : HEDGE_DELAY_MS
    const primaryUrl = preferCdn ? cdnUrl : url
    const secondaryUrl = preferCdn ? url : cdnUrl
    const primarySrc: 'origin' | 'cdn' = preferCdn ? 'cdn' : 'origin'
    const secondarySrc: 'origin' | 'cdn' = preferCdn ? 'origin' : 'cdn'

    const ctrlA = new AbortController()
    const ctrlB = new AbortController()
    const makeInit = (src: 'origin' | 'cdn', signal: AbortSignal): RequestInit & { priority?: string } => {
        const cfg: RequestInit & { priority?: string } =
            src === 'cdn'
                ? { mode: 'cors', credentials: 'omit', signal }
                : { credentials: 'same-origin', signal }
        if (priority) cfg.priority = priority
        return cfg
    }

    return new Promise((resolve, reject) => {
        let settled = false
        let failedCount = 0
        let hedgeStarted = false
        let hedgeTimer = 0
        let lastErr: unknown = null

        const finishWin = (res: Response, src: 'origin' | 'cdn', loser: AbortController) => {
            if (settled) return
            settled = true
            clearTimeout(hedgeTimer)
            try { loser.abort() } catch {}
            setPreferredSource(src)
            resolve({ res, source: src })
        }

        const handleFail = (err: unknown, triggerHedge: boolean) => {
            lastErr = err
            failedCount++
            if (triggerHedge && !hedgeStarted && !settled) {
                clearTimeout(hedgeTimer)
                startSecondary()
                return
            }
            if (!settled && failedCount >= 2) {
                settled = true
                clearTimeout(hedgeTimer)
                reject(lastErr instanceof Error ? lastErr : Error(String(lastErr)))
            }
        }

        const startSecondary = () => {
            if (hedgeStarted || settled) return
            hedgeStarted = true
            fetch(secondaryUrl, makeInit(secondarySrc, ctrlB.signal))
                .then(res => {
                    if (!res.ok) throw Error(`HTTP ${res.status}`)
                    finishWin(res, secondarySrc, ctrlA)
                })
                .catch(err => handleFail(err, false))
        }

        const primaryPromise = earlyPromise && primarySrc === 'origin'
            ? earlyPromise
            : fetch(primaryUrl, makeInit(primarySrc, ctrlA.signal))

        primaryPromise
            .then(res => {
                if (!res.ok) throw Error(`HTTP ${res.status}`)
                finishWin(res, primarySrc, ctrlB)
            })
            .catch(err => handleFail(err, true))

        // Only launch the hedged mirror if primary TTFB exceeds hedgeDelay (eliminates wasted cold TLS when origin responds normally!).
        hedgeTimer = window.setTimeout(startSecondary, hedgeDelay)
    })
}

async function readStreamWithProgress(
    res: Response,
    expectedTotal: number,
    emit: (loaded: number, total: number) => void
): Promise<ArrayBuffer> {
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
                // Avoid reporting >100% if gzip Content-Length was smaller than decoded bytes.
                const denom = expectedTotal > 0 ? Math.max(expectedTotal, received) : 0
                emit(received, denom)
            }
        }
        const merged = new Uint8Array(received)
        let offset = 0
        for (const c of chunks) {
            merged.set(c, offset)
            offset += c.byteLength
        }
        emit(received, Math.max(expectedTotal, received))
        return merged.buffer
    }
    const buf = await res.arrayBuffer()
    emit(buf.byteLength, buf.byteLength)
    return buf
}

export function fetchCachedBuffer(url: string, opts?: FetchOpts): Promise<ArrayBuffer> {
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

    const flight: Flight = { promise: null as any, listeners, loaded: 0, total: opts?.expectedBytes || 0 }
    const emit = (loaded: number, total: number) => {
        flight.loaded = loaded
        flight.total = total
        for (const fn of flight.listeners) fn(loaded, total)
    }

    flight.promise = (async () => {
        const cacheable = canUseCache(url)
        const swActive = isSwControlling()
        // If SW already controls this origin, SW handles hall-media-v2 natively; still check legacy/fallback cache if not SW-controlled.
        const cache = cacheable && !swActive ? await openAssetCache() : null
        if (cache) {
            try {
                const hit = await cache.match(url)
                if (hit && hit.ok) {
                    const buf = await hit.arrayBuffer()
                    if (buf.byteLength > 32 && (!/\.glb(?:$|\?)/i.test(url) || isValidGlb(buf))) {
                        emit(buf.byteLength, buf.byteLength)
                        return buf
                    }
                }
            } catch {
                // Fall through to network fetch.
            }
        }

        const { res, source } = await fetchWithHedge(url, opts?.priority)
        const headerLen = Number(res.headers.get('content-length') || '0')
        // Prefer known uncompressed GLB byte length over gzip Content-Length to fix early-100% progress bar bug!
        const expectedTotal = opts?.expectedBytes && opts.expectedBytes > 0 ? opts.expectedBytes : headerLen
        const contentType = res.headers.get('content-type') || 'model/gltf-binary'

        let buffer = await readStreamWithProgress(res, expectedTotal, emit)

        // Integrity check for GLB payloads fetched over external CDN mirrors.
        if (/\.glb(?:$|\?)/i.test(url) && !isValidGlb(buffer)) {
            if (source === 'cdn') {
                const fallback = await fetch(url, { credentials: 'same-origin' })
                if (!fallback.ok) throw Error(`HTTP ${fallback.status} for ${url}`)
                buffer = await readStreamWithProgress(fallback, expectedTotal, emit)
            }
            if (!isValidGlb(buffer)) throw Error(`Invalid GLB header for ${url}`)
        }

        // Persist into the shared hall-media-v2 Cache API bucket under the canonical same-origin key:
        // - When SW is NOT active yet (Visit 1), seed hall-media-v2 so SW serves 0-RTT on Visit 2!
        // - When SW IS active and CDN won the hedge, also seed hall-media-v2 so SW serves it from cache next time!
        if (cacheable && buffer.byteLength > 32) {
            try {
                const targetCache = swActive
                    ? (source === 'cdn' ? await openAssetCache() : null)
                    : cache
                if (targetCache) {
                    const copy = buffer.slice(0)
                    void targetCache.put(url, new Response(copy, {
                        status: 200,
                        headers: {
                            'Content-Type': contentType,
                            'Content-Length': String(copy.byteLength)
                        }
                    })).catch(() => {})
                }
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

export function prefetchBuffer(url: string, priority: 'high' | 'low' = 'high', expectedBytes?: number) {
    void fetchCachedBuffer(url, { priority, expectedBytes }).catch(() => {})
}
