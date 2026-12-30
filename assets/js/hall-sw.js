// Scoped Service Worker for Orbital Hall (/personal-webpage/hall/).
// Dual-bucket cache: immutable fingerprinted shell (auto-pruned per deploy) + persistent media (GLB/WebP).
const SHELL_PREFIX = 'hall-shell-';
const SHELL_CACHE = SHELL_PREFIX + '{{ .buildHash }}';
const MEDIA_CACHE = 'hall-media-v2';
const SHELL_PRECACHE = ['{{ .pageUrl }}', '{{ .styleUrl }}', '{{ .scriptUrl }}'];

self.addEventListener('install', event => {
    // Warm the fingerprinted shell cache from the browser's already-fetched HTTP cache on Visit 1
    // so Visit 2 hits 0-RTT immediately. Do not force skipWaiting so old active documents stay consistent.
    event.waitUntil(
        caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL_PRECACHE)).catch(() => {})
    );
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(
            keys.map(k => {
                if (
                    (k.startsWith(SHELL_PREFIX) && k !== SHELL_CACHE) ||
                    (k.startsWith('hall-media-') && k !== MEDIA_CACHE) ||
                    k.startsWith('beitian-hall-assets-')
                ) {
                    return caches.delete(k);
                }
                return Promise.resolve();
            })
        );
    })());
});

function isRangeOrVideo(request, url) {
    if (request.headers.has('range')) return true;
    return /\.mp4$/i.test(url.pathname);
}

function isMediaAsset(pathname) {
    return /\.(?:glb|webp|svg|png|jpe?g|woff2?)$/i.test(pathname);
}

function isFingerprintedShell(pathname) {
    // Fingerprinted Hugo CSS/JS and story HTML fragments contain a hex hash before the extension.
    return /\.[a-f0-9]{16,}\.(?:js|css|html)$/i.test(pathname);
}

async function cacheFirst(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) return cached;
    const res = await fetch(request);
    if (res && res.ok && res.status === 200) {
        try {
            await cache.put(request, res.clone());
        } catch (_) {}
    }
    return res;
}

async function staleWhileRevalidateNav(request) {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(request);
    const networkJob = fetch(request).then(async res => {
        if (res && res.ok && res.status === 200) {
            const oldEtag = cached ? cached.headers.get('etag') : null;
            const newEtag = res.headers.get('etag');
            try {
                await cache.put(request, res.clone());
            } catch (_) {}
            if (cached && oldEtag && newEtag && oldEtag !== newEtag) {
                const clients = await self.clients.matchAll({ type: 'window' });
                for (const c of clients) c.postMessage({ type: 'HALL_UPDATED' });
            }
        }
        return res;
    }).catch(() => cached);

    return cached || networkJob;
}

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (isRangeOrVideo(req, url)) return;

    if (req.mode === 'navigate' && /\/hall\/?$/i.test(url.pathname)) {
        event.respondWith(staleWhileRevalidateNav(req));
        return;
    }

    if (isFingerprintedShell(url.pathname)) {
        event.respondWith(cacheFirst(req, SHELL_CACHE));
        return;
    }

    if (isMediaAsset(url.pathname)) {
        event.respondWith(cacheFirst(req, MEDIA_CACHE));
    }
});
