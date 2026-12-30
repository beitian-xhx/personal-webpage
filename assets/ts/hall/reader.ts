import { file } from './resources'
import type { Post } from './architecture'

const storyCache = new Map<string, string>()

async function resolveStoryFragment(post: Post, base: URL): Promise<DocumentFragment | null> {
    const inline = document.getElementById('story-' + post.id) as HTMLTemplateElement | null
    if (inline && inline.content.childNodes.length) {
        return inline.content.cloneNode(true) as DocumentFragment
    }
    const storyUrl = (post as any).storyUrl as string | undefined
    if (!storyUrl) return null
    let html = storyCache.get(post.id)
    if (html === undefined) {
        const res = await fetch(file(base, storyUrl), { credentials: 'same-origin' })
        if (!res.ok) throw Error('HTTP ' + res.status)
        html = await res.text()
        storyCache.set(post.id, html)
    }
    if (!html.trim()) return null
    const tpl = document.createElement('template')
    tpl.innerHTML = html
    return tpl.content
}

// Use Hugo's existing post rendering. Offline bundles keep inline <template> stories;
// online builds fetch fingerprinted story fragments strictly on demand (saving ~133 KB on boot).
let renderNonce = 0
export function renderPost(post: Post, base: URL, jump: (id: string) => void) {
    const token = ++renderNonce
    const story = document.getElementById('storyContent')!
    const url = new URL(post.url, base)
    const port = new URL('hall/', base)
    const original = document.getElementById('original') as HTMLAnchorElement
    document.getElementById('storyTitle')!.textContent = post.title
    document.getElementById('storyDate')!.textContent = post.date
    original.href = url.href

    const renderFragment = (content: DocumentFragment | null) => {
        if (token !== renderNonce) return
        if (!content || !content.childNodes.length) {
            const empty = document.createElement('p')
            empty.className = 'reader-empty'
            empty.textContent = '正文暂未载入，可点击上方链接打开原网页阅读。'
            story.replaceChildren(empty)
            return
        }
        for (const tag of content.querySelectorAll('iframe,object,embed,script,style,form,source,video,audio')) tag.remove()
        for (const node of content.querySelectorAll('*')) {
            for (const attr of [...node.attributes]) {
                if (/^on/i.test(attr.name)) node.removeAttribute(attr.name)
            }
        }
        for (const media of content.querySelectorAll<HTMLImageElement>('img')) {
            const path = media.getAttribute('src')
            if (!path) continue
            media.removeAttribute('srcset'); media.removeAttribute('sizes')
            media.loading = 'lazy'; media.decoding = 'async'
            media.src = file(url, path)
            media.onerror = () => { media.alt = '配图未载入 · ' + media.alt }
        }
        for (const a of content.querySelectorAll<HTMLAnchorElement>('a[href]')) {
            const href = a.getAttribute('href')!
            if (href.startsWith('#')) {
                a.onclick = event => {
                    event.preventDefault()
                    let id = href.slice(1)
                    try { id = decodeURIComponent(id) } catch { /* keep raw fragment */ }
                    story.querySelector('#' + CSS.escape(id))?.scrollIntoView({ block: 'center' })
                }
                continue
            }
            let target: URL
            try { target = new URL(href, url) } catch { a.removeAttribute('href'); continue }
            if (target.origin === port.origin && target.pathname === port.pathname) {
                a.href = target.href
                a.onclick = event => { event.preventDefault(); jump(target.searchParams.get('exhibit') || 'lobby') }
            } else if (['http:', 'https:', 'mailto:'].includes(target.protocol)) {
                a.target = '_blank'; a.rel = 'noopener noreferrer'; a.href = target.href
            } else a.removeAttribute('href')
        }
        story.replaceChildren(content)
    }

    const inline = document.getElementById('story-' + post.id) as HTMLTemplateElement | null
    if (inline && inline.content.childNodes.length) {
        renderFragment(inline.content.cloneNode(true) as DocumentFragment)
        return
    }

    const loading = document.createElement('p')
    loading.className = 'reader-empty'
    loading.textContent = '正在载入正文…'
    story.replaceChildren(loading)

    void resolveStoryFragment(post, base)
        .then(frag => renderFragment(frag))
        .catch(() => renderFragment(null))
}
