// One exposure lives in memory for the current visit. The browser only saves
// a PNG if the visitor selects the explicit download link.
export function photography(world:HTMLElement,canvas:HTMLCanvasElement,print:(source:HTMLCanvasElement)=>void,
                            requestWalk:()=>void,returnToCamera:()=>void,notify:(s:string)=>void) {
    const node=(id:string)=>document.getElementById(id)!
    const proof=node('proof'),finder=node('finder')
    const photo=node('negative') as HTMLCanvasElement
    const save=node('saveShot') as HTMLAnchorElement
    const context=photo.getContext('2d')!
    let requested=false,picture='',writing=false,answer=false
    function focus(){canvas.focus({preventScroll:true})}
    function close(){
        requested=false
        finder.hidden=proof.hidden=true
        world.classList.remove('printing')
        world.classList.remove('photographing')
        focus()
    }
    function open(){
        proof.hidden=true
        world.classList.remove('printing')
        requestWalk()
        world.classList.remove('clean')
        world.classList.add('photographing')
        finder.hidden=false
        focus()
    }
    function show(){
        if(document.pointerLockElement===canvas)document.exitPointerLock()
        proof.hidden=false
        world.classList.add('printing')
        focus()
    }
    function shutter(){
        if(writing||finder.hidden||!proof.hidden)return
        requested=true
    }
    function expose(){
        if(!requested)return
        requested=false;writing=true
        photo.width=canvas.width;photo.height=canvas.height
        context.drawImage(canvas,0,0)
        print(photo);answer=true
        show()
        save.hidden=true
        photo.toBlob((blob)=>{
            writing=false
            if(!blob){notify('照片已在暗房展出，本次未能保存 PNG');return}
            if(picture)URL.revokeObjectURL(picture)
            picture=URL.createObjectURL(blob)
            save.href=picture;save.hidden=false
        },'image/png')
    }
    function back(){close();returnToCamera()}
    node('darkroom').onclick=node('putAway').onclick=back
    node('reshoot').onclick=node('cameraButton').onclick=open
    node('stopCamera').onclick=close
    node('shutter').onclick=shutter
    node('viewShot').onclick=show
    function dispose(){
        requested=false;writing=false
        if(picture){URL.revokeObjectURL(picture);picture=''}
    }
    return {open,close,expose,shutter,dispose,get available(){return answer},
        get active(){return !finder.hidden},get preview(){return !proof.hidden}}
}
