import { file } from './resources'
import type { Post } from './architecture'

// Use Hugo's existing post rendering. Inert templates keep article media off
// the critical path, and the same reader works in the portable edition.
export function renderPost(post:Post,base:URL,jump:(id:string)=>void) {
    const source=document.getElementById('story-'+post.id) as HTMLTemplateElement | null
    const story=document.getElementById('storyContent')!
    const url=new URL(post.url,base)
    const port=new URL('hall/',base)
    const original=document.getElementById('original') as HTMLAnchorElement
    document.getElementById('storyTitle')!.textContent=post.title
    document.getElementById('storyDate')!.textContent=post.date
    original.href=url.href
    if(!source||!source.content.childNodes.length){
        const empty=document.createElement('p')
        empty.className='reader-empty'
        empty.textContent='正文暂未载入，可点击上方链接打开原网页阅读。'
        story.replaceChildren(empty)
        return
    }
    const content=source.content.cloneNode(true) as DocumentFragment
    for(const tag of content.querySelectorAll('iframe,object,embed,script,style,form,source,video,audio'))tag.remove()
    for(const node of content.querySelectorAll('*')){
        for(const attr of [...node.attributes]){
            if(/^on/i.test(attr.name))node.removeAttribute(attr.name)
        }
    }
    for(const media of content.querySelectorAll<HTMLImageElement>('img')){
        const path=media.getAttribute('src')
        if(!path)continue
        media.removeAttribute('srcset');media.removeAttribute('sizes')
        media.loading='lazy';media.decoding='async'
        media.src=file(url,path)
        media.onerror=()=>{media.alt='配图未载入 · '+media.alt}
    }
    for(const a of content.querySelectorAll<HTMLAnchorElement>('a[href]')){
        const href=a.getAttribute('href')!
        if(href.startsWith('#')){
            a.onclick=event=>{
                event.preventDefault()
                let id=href.slice(1)
                try{id=decodeURIComponent(id)}catch{ /* keep raw fragment */ }
                story.querySelector('#'+CSS.escape(id))?.scrollIntoView({block:'center'})
            }
            continue
        }
        let target:URL
        try{target=new URL(href,url)}catch{a.removeAttribute('href');continue}
        if(target.origin===port.origin&&target.pathname===port.pathname) {
            a.href=target.href
            a.onclick=event=>{event.preventDefault();jump(target.searchParams.get('exhibit')||'lobby')}
        }else if(['http:','https:','mailto:'].includes(target.protocol)){
            a.target='_blank';a.rel='noopener noreferrer';a.href=target.href
        }else a.removeAttribute('href')
    }
    story.replaceChildren(content)
}
