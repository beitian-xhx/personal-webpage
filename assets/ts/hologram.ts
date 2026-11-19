// Each film cell starts as a colour-quantised mosaic and opens onto the original image.
const columns = 88;
const threshold = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const colourStep = 28;
type Point = { x: number; y: number };
type Plate = {
    button: HTMLButtonElement; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D;
    mosaic: ImageData; output: ImageData; painted: Uint8Array;
    hover?: Point; lastStroke?: Point; queued: number;
};

export function mountPortraitFilm(film: HTMLElement) {
    const buttons = [...film.querySelectorAll<HTMLButtonElement>("[data-frame]")];
    const reset = film.querySelector<HTMLButtonElement>("[data-film-reset]")!;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const plates: Plate[] = [];
    let held = false;

    function render(p: Plate) {
        p.queued = 0;
        const rows = p.canvas.height;
        const src = p.mosaic.data, out = p.output.data;
        for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < columns; x++, i++) {
            const dx = x + .5 - (p.hover?.x ?? -100), dy = y + .5 - (p.hover?.y ?? -100);
            const lens = Math.max(0, Math.min(1, (110 - dx * dx - dy * dy) / 34));
            const erased = p.painted[i] ? 1 : lens;
            const j = i * 4;
            out[j] = src[j];
            out[j+1] = src[j+1];
            out[j+2] = src[j+2];
            out[j+3] = Math.round(src[j+3] * (1 - erased));
        }
        p.ctx.putImageData(p.output, 0, 0);
    }
    function schedule(p: Plate) {
        if (!p.queued) p.queued = requestAnimationFrame(() => render(p));
    }
    function syncReset() {
        reset.disabled = !plates.some(p => p.painted.some(Boolean));
    }
    function toggle(p: Plate) {
        p.painted.fill(p.painted.some(Boolean) ? 0 : 1);
        syncReset(); schedule(p);
    }
    function pointer(p: Plate, e: PointerEvent) {
        if (e.pointerType === "touch") return;
        const bounds = p.canvas.getBoundingClientRect(), rows = p.canvas.height;
        const zoom = Math.max(bounds.width / columns, bounds.height / rows);
        if (!zoom) return;
        const [ax, ay] = getComputedStyle(p.canvas).objectPosition.split(" ").map(v => parseFloat(v) / 100);
        const point = { x: (e.clientX - bounds.left - (bounds.width-columns*zoom)*ax) / zoom,
            y: (e.clientY - bounds.top - (bounds.height-rows*zoom)*ay) / zoom };
        p.button.style.setProperty("--brush-left", (e.clientX-bounds.left)+"px");
        p.button.style.setProperty("--brush-top", (e.clientY-bounds.top)+"px");
        p.button.style.setProperty("--brush-size", (19*zoom)+"px");
        p.button.dataset.exposing = "true";
        p.hover = point;
        if (held && (e.buttons & 1)) {
            const start = p.lastStroke || point;
            const steps = Math.max(1, Math.ceil(Math.hypot(point.x-start.x, point.y-start.y) / 3));
            for (let i = 1; i <= steps; i++) {
                const cx = start.x + (point.x-start.x)*i/steps, cy = start.y + (point.y-start.y)*i/steps;
                for (let y = Math.max(0, Math.floor(cy-8)); y < Math.min(rows, cy+8); y++)
                    for (let x = Math.max(0, Math.floor(cx-8)); x < Math.min(columns, cx+8); x++)
                        if ((x+.5-cx)**2 + (y+.5-cy)**2 < 64) p.painted[y*columns+x] = 1;
            }
            p.lastStroke = point; reset.disabled = false;
        }
        schedule(p);
    }
    async function prepare(button: HTMLButtonElement) {
        const img = button.querySelector("img")!, canvas = button.querySelector("canvas")!;
        try { await img.decode(); } catch { button.disabled = true; return; }
        if (controller.signal.aborted) return;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) { button.disabled = true; return; }
        const rows = Math.round(columns * img.naturalHeight / img.naturalWidth);
        canvas.width = columns; canvas.height = rows;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, columns, rows);
        const source = ctx.getImageData(0, 0, columns, rows).data;
        const mosaic = ctx.createImageData(columns, rows);
        for (let y = 0, j = 0; y < rows; y++) for (let x = 0; x < columns; x++, j+=4) {
            const dither = ((threshold[(y%4)*4+x%4] + .5) / 16 - .5) * colourStep;
            for (let c=0; c<3; c++)
                mosaic.data[j+c] = Math.max(0, Math.min(255, Math.round((source[j+c] + dither) / colourStep) * colourStep));
            mosaic.data[j+3] = source[j+3];
        }
        const p: Plate = { button, canvas, ctx, mosaic, output: ctx.createImageData(columns,rows),
            painted: new Uint8Array(columns*rows), queued: 0 };
        plates.push(p); render(p); button.dataset.ready = "true"; button.disabled = false;
        let lastPointer = "";
        button.addEventListener("pointerdown", e => {
            lastPointer = e.pointerType;
            if (e.isPrimary && e.button === 0 && e.pointerType !== "touch") { held = true; pointer(p,e); }
        }, options);
        button.addEventListener("pointermove", e => pointer(p,e), options);
        button.addEventListener("pointerleave", () => { p.hover = p.lastStroke = undefined; delete button.dataset.exposing; schedule(p); }, options);
        button.addEventListener("click", e => { if (e.detail === 0 || lastPointer === "touch") toggle(p); }, options);
    }
    function release() { held = false; plates.forEach(p => { p.lastStroke = undefined; }); }
    window.addEventListener("pointerup", release, options);
    window.addEventListener("pointercancel", release, options);
    window.addEventListener("blur", release, options);
    reset.addEventListener("click", () => {
        plates.forEach(p => { p.painted.fill(0); p.hover = undefined; schedule(p); });
        reset.disabled = true;
    }, options);
    void Promise.allSettled(buttons.map(prepare)).then(() => {
        if (controller.signal.aborted) return;
        film.dataset.renderer = plates.length ? "pixel-film" : "image-fallback";
        document.dispatchEvent(new Event("site:portrait-ready"));
    });
    return () => {
        controller.abort(); plates.forEach(p => { cancelAnimationFrame(p.queued); delete p.button.dataset.exposing; });
        reset.disabled = true;
    };
}
