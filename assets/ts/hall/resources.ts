// The portable build supplies a lazy URL resolver for media and ES modules.
declare global {
    interface Window { hallFile?:(path:string)=>string }
}
export function file(base:URL,path:string){
    const url=new URL(path,base)
    return window.hallFile?.(url.pathname) || url.href
}
