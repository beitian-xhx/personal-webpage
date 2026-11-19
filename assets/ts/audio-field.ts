type AudioFrame = {
    bass: number;
    mid: number;
    treble: number;
    level: number;
    playing: boolean;
    beatAge: number;
    strength: number;
    spectrum: Float32Array;
};

type MatrixPoint = {
    x: number;
    y: number;
    z: number;
    weight: number;
};

type WarpStar = {
    angle: number;
    radius: number;
    depth: number;
    speed: number;
    size: number;
};

type BackgroundStar = {
    x: number;
    y: number;
    z: number;
    phase: number;
    speed: number;
    size: number;
    tone: number;
};

type SavedLayer = {
    element: HTMLElement;
    style: string | null;
};

const TAU = Math.PI * 2;
const PAPER = '239, 236, 229';
const AMBER = '255, 194, 106';
const CYAN = '77, 191, 173';

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * clamp01(amount);

function grain(index: number, salt: number) {
    let value = Math.imul(index + 1, 0x45d9f3b) ^ salt;
    value = Math.imul(value ^ (value >>> 16), 0x27d4eb2d);
    return ((value ^ (value >>> 15)) >>> 0) / 4294967296;
}

function restoreAttribute(element: Element, name: string, value: string | null) {
    if (value === null) element.removeAttribute(name);
    else element.setAttribute(name, value);
}

export function mountAudioField(
    canvas: HTMLCanvasElement,
    read: () => AudioFrame,
    reduced: boolean
): () => void {
    const context = canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!context) return () => undefined;

    const portal = canvas.closest<HTMLElement>('.hologram-portal');
    const sourceParent = canvas.parentNode;
    const sourceNextSibling = canvas.nextSibling;
    const sourceClass = canvas.getAttribute('class');
    const sourceStyle = canvas.getAttribute('style');
    const sourceWidth = canvas.getAttribute('width');
    const sourceHeight = canvas.getAttribute('height');
    const starfield = document.createElement('canvas');
    starfield.setAttribute('aria-hidden', 'true');
    starfield.style.position = 'absolute';
    starfield.style.inset = '0';
    starfield.style.width = '100%';
    starfield.style.height = '100%';
    starfield.style.zIndex = '0';
    starfield.style.pointerEvents = 'none';
    starfield.style.opacity = '0.32';
    starfield.style.transformOrigin = '50% 50%';
    starfield.style.transform = 'scale(1.1)';
    const savedLayers: SavedLayer[] = portal
        ? Array.from(portal.children)
            .filter((child): child is HTMLElement => child instanceof HTMLElement && child !== canvas)
            .map(element => ({ element, style: element.getAttribute('style') }))
        : [];

    if (portal) {
        canvas.classList.add('portal-audio-field');
        canvas.style.inset = '0';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        canvas.style.zIndex = '1';
        canvas.style.pointerEvents = 'none';
        portal.insertBefore(starfield, portal.firstChild);
        portal.insertBefore(canvas, starfield.nextSibling);
        for (const layer of savedLayers) {
            layer.element.style.position = 'relative';
            layer.element.style.zIndex = '2';
        }
    }

    let width = 0;
    let height = 0;
    let disposed = false;
    let frame = 0;
    let last = 0;
    let lastStarFrame = 0;
    let warpCycle = 0;
    let orbitPhase = 0;
    let yaw = 0.42;
    let pitch = -0.24;
    let roll = 0.14;
    let bass = 0;
    let mid = 0;
    let treble = 0;
    let level = 0;
    let spatialSpeed = 0;
    let targetX = 0;
    let targetY = 0;
    let pointerX = 0;
    let pointerY = 0;
    let erasing = false;

    let starCount = 0;
    let matrixCount = 0;
    let warpCount = 0;
    let starfieldContext: CanvasRenderingContext2D | null = null;
    let backgroundStars: BackgroundStar[] = [];
    let matrix: MatrixPoint[] = [];
    let warpStars: WarpStar[] = [];

    const visible = () => Boolean(
        portal
        && !portal.hidden
        && portal.dataset.complete !== 'true'
        && portal.dataset.leaving !== 'true'
    );

    const stop = () => {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
    };

    const wake = () => {
        if (frame || disposed || document.hidden || reduced || !visible() || !width || !height) return;
        frame = requestAnimationFrame(draw);
    };

    function addSphereShell(points: MatrixPoint[], rows: number, segments: number, shell: number) {
        for (let row = 1; row < rows; row++) {
            const polar = row / rows * Math.PI;
            const ring = Math.max(8, Math.round(Math.sin(polar) * segments));
            for (let column = 0; column < ring; column++) {
                const azimuth = column / ring * TAU + row * 0.31;
                points.push({
                    x: Math.sin(polar) * Math.cos(azimuth) * shell,
                    y: Math.cos(polar) * shell,
                    z: Math.sin(polar) * Math.sin(azimuth) * shell,
                    weight: row % 4 === 0 ? 1.15 : 0.72
                });
            }
        }
    }

    function buildStarfield() {
        starfield.width = canvas.width;
        starfield.height = canvas.height;
        starfieldContext = starfield.getContext('2d');
        if (!starfieldContext || !width || !height) {
            starCount = 0;
            return;
        }

        starfieldContext.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
        const area = width * height;
        starCount = Math.round(Math.min(
            width < 700 ? 2800 : 6200,
            Math.max(width < 700 ? 1800 : 4200, area / 270)
        ));
        backgroundStars = [];
        for (let index = 0; index < starCount; index++) {
            const depth = grain(index, 37);
            const inRiver = index % 5 < 2;
            const x = grain(index, 101);
            let y = grain(index, 211);
            if (inRiver) {
                const riverY = 0.47
                    + Math.sin(x * 8.9 + 0.8) * 0.22
                    + (grain(index, 337) - 0.5) * 0.18;
                y = mix(y, riverY, 0.7);
            }
            backgroundStars.push({
                x,
                y,
                z: grain(index, 151) * 2 - 1,
                phase: grain(index, 269) * TAU,
                speed: 0.18 + grain(index, 383) * 0.72,
                size: depth > 0.985 ? 1.7 : depth > 0.82 ? 1.02 : 0.62,
                tone: index % 29 === 0 ? 1 : index % 43 === 0 ? 2 : 0
            });
        }
        lastStarFrame = 0;
    }

    function buildSpatialField() {
        matrix = [];
        const outerRows = width < 700 ? 15 : 20;
        const outerSegments = width < 700 ? 72 : 116;
        addSphereShell(matrix, outerRows, outerSegments, 1);
        addSphereShell(matrix, Math.round(outerRows * 0.72), Math.round(outerSegments * 0.7), 0.58);
        matrixCount = matrix.length;

        warpStars = [];
        warpCount = width < 700 ? 360 : 760;
        for (let index = 0; index < warpCount; index++) {
            warpStars.push({
                angle: grain(index, 503) * TAU,
                radius: 0.08 + Math.sqrt(grain(index, 617)) * 0.92,
                depth: 0.08 + Math.pow(grain(index, 733), 0.72) * 0.92,
                speed: 0.56 + grain(index, 811) * 0.88,
                size: 0.45 + grain(index, 877) ** 3 * 1.55
            });
        }
    }

    function resize() {
        if (disposed || !portal) return;
        const bounds = portal.getBoundingClientRect();
        const nextWidth = Math.max(1, bounds.width || window.innerWidth);
        const nextHeight = Math.max(1, bounds.height || window.innerHeight);
        const areaScale = Math.sqrt(1_900_000 / (nextWidth * nextHeight));
        const pixelRatio = Math.max(
            0.85,
            Math.min(window.devicePixelRatio || 1, nextWidth < 700 ? 1.35 : 1.6, areaScale)
        );

        width = nextWidth;
        height = nextHeight;
        canvas.width = Math.max(1, Math.round(width * pixelRatio));
        canvas.height = Math.max(1, Math.round(height * pixelRatio));
        context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
        context.imageSmoothingEnabled = true;

        buildStarfield();
        buildSpatialField();
        canvas.dataset.fieldStyle = 'fullscreen-warp-matrix';
        canvas.dataset.pointCount = String(starCount + matrixCount + warpCount);
        canvas.dataset.starCount = String(starCount);
        canvas.dataset.matrixCount = String(matrixCount);
        canvas.dataset.warpCount = String(warpCount);
        stop();
        draw(performance.now());
    }

    function drawStarfield(now: number, force = false) {
        if (!starfieldContext || !backgroundStars.length) return;
        const interval = erasing ? 1000 / 16 : 1000 / 24;
        if (!force && now - lastStarFrame < interval) return;
        lastStarFrame = now;

        const centerX = width * 0.5;
        const centerY = height * 0.47;
        const whiteTiny = new Path2D();
        const whiteNear = new Path2D();
        const amber = new Path2D();
        const cyan = new Path2D();

        for (const star of backgroundStars) {
            const angle = star.phase + orbitPhase * star.speed;
            const dx = star.x - 0.5;
            const dy = star.y - 0.47;
            const cosine = Math.cos(angle);
            const sine = Math.sin(angle);
            const twistX = dx * cosine - dy * sine;
            const twistY = dx * sine + dy * cosine;
            const wobble = Math.sin(orbitPhase * 0.63 + star.phase) * (2 + star.z * 2);
            const scale = 1 + star.z * 0.07;
            const x = centerX + twistX * width * 0.62 * scale + wobble;
            const y = centerY + twistY * height * 0.62 * scale;
            const path = star.tone === 1 ? amber : star.tone === 2 ? cyan : star.size > 0.8 ? whiteNear : whiteTiny;
            path.rect(x, y, star.size, star.size);
        }

        starfieldContext.clearRect(0, 0, width, height);
        starfieldContext.globalCompositeOperation = 'lighter';
        starfieldContext.fillStyle = `rgba(${PAPER}, .38)`;
        starfieldContext.fill(whiteTiny);
        starfieldContext.fillStyle = `rgba(${PAPER}, .76)`;
        starfieldContext.fill(whiteNear);
        starfieldContext.fillStyle = `rgba(${AMBER}, .5)`;
        starfieldContext.fill(amber);
        starfieldContext.fillStyle = `rgba(${CYAN}, .42)`;
        starfieldContext.fill(cyan);
        starfieldContext.globalCompositeOperation = 'source-over';
    }

    function drawWarpStars(dt: number) {
        if (!warpStars.length || spatialSpeed < 0.002) return;
        const centerX = width * 0.5 + pointerX * 22;
        const centerY = height * 0.47 + pointerY * 14;
        const cameraAngle = orbitPhase * 0.17 + pointerX * 0.08;
        const travel = dt * (0.006 + Math.pow(spatialSpeed, 1.82) * 0.028);
        const whiteTails = new Path2D();
        const amberTails = new Path2D();
        const cyanTails = new Path2D();
        const farHeads = new Path2D();
        const nearHeads = new Path2D();

        for (let index = 0; index < warpStars.length; index++) {
            const star = warpStars[index];
            star.depth -= travel * star.speed;
            if (star.depth < 0.075) {
                const seed = ++warpCycle * 131 + index;
                star.angle = grain(seed, 641) * TAU;
                star.radius = 0.08 + Math.sqrt(grain(seed, 719)) * 0.92;
                star.depth = 1;
                star.speed = 0.56 + grain(seed, 823) * 0.88;
                star.size = 0.45 + grain(seed, 907) ** 3 * 1.55;
            }

            const angle = star.angle + cameraAngle;
            const currentScale = 1 / (star.depth + 0.18);
            const currentX = centerX + Math.cos(angle) * star.radius * width * 0.48 * currentScale;
            const currentY = centerY + Math.sin(angle) * star.radius * height * 0.36 * currentScale;
            const head = star.depth < 0.38 ? nearHeads : farHeads;
            const size = Math.max(1.25, star.size * (0.88 + currentScale * 0.22));
            head.rect(currentX, currentY, size, size);

            if (index % 11 === 0) {
                const tailAngle = angle - dt * (0.055 + spatialSpeed * 0.11);
                const firstDepth = Math.min(1.16, star.depth + 0.011 + spatialSpeed * 0.0035);
                const secondDepth = Math.min(1.24, star.depth + 0.022 + spatialSpeed * 0.007);
                const firstScale = 1 / (firstDepth + 0.18);
                const secondScale = 1 / (secondDepth + 0.18);
                const firstX = centerX + Math.cos(tailAngle) * star.radius * width * 0.48 * firstScale;
                const firstY = centerY + Math.sin(tailAngle) * star.radius * height * 0.36 * firstScale;
                const secondX = centerX + Math.cos(tailAngle * 0.98) * star.radius * width * 0.48 * secondScale;
                const secondY = centerY + Math.sin(tailAngle * 0.98) * star.radius * height * 0.36 * secondScale;
                const tail = index % 67 === 0 ? amberTails : index % 89 === 0 ? cyanTails : whiteTails;
                tail.rect(firstX, firstY, Math.max(0.55, size * 0.43), Math.max(0.55, size * 0.43));
                tail.rect(secondX, secondY, Math.max(0.4, size * 0.25), Math.max(0.4, size * 0.25));
            }
        }

        context.globalCompositeOperation = 'lighter';
        context.fillStyle = `rgba(${PAPER}, .22)`;
        context.fill(whiteTails);
        context.fillStyle = `rgba(${AMBER}, .28)`;
        context.fill(amberTails);
        context.fillStyle = `rgba(${CYAN}, .26)`;
        context.fill(cyanTails);
        context.fillStyle = `rgba(${PAPER}, .36)`;
        context.fill(farHeads);
        context.fillStyle = `rgba(${PAPER}, .86)`;
        context.fill(nearHeads);
        context.globalCompositeOperation = 'source-over';
    }

    function drawMatrix() {
        if (!matrix.length || spatialSpeed < 0.002) return;
        const cosineYaw = Math.cos(yaw + pointerX * 0.26);
        const sineYaw = Math.sin(yaw + pointerX * 0.26);
        const cosinePitch = Math.cos(pitch + pointerY * 0.2);
        const sinePitch = Math.sin(pitch + pointerY * 0.2);
        const cosineRoll = Math.cos(roll);
        const sineRoll = Math.sin(roll);
        const centerX = width * 0.5 + pointerX * 12;
        const centerY = height * 0.47 + pointerY * 8;
        const radius = Math.min(width * (width < 700 ? 0.46 : 0.35), height * 0.66);
        const buckets = Array.from({ length: 7 }, () => new Path2D());

        for (const point of matrix) {
            const x1 = point.x * cosineYaw - point.z * sineYaw;
            const z1 = point.x * sineYaw + point.z * cosineYaw;
            const y2 = point.y * cosinePitch - z1 * sinePitch;
            const z2 = point.y * sinePitch + z1 * cosinePitch;
            const x3 = x1 * cosineRoll - y2 * sineRoll;
            const y3 = x1 * sineRoll + y2 * cosineRoll;
            const perspective = 1.34 / (1.42 + z2 * 0.56);
            const projectedX = centerX + x3 * radius * perspective;
            const projectedY = centerY + y3 * radius * perspective;
            const depth = clamp01((z2 + 1) * 0.5);
            const alpha = point.weight * (0.12 + depth * 0.5);
            const bucket = Math.min(6, Math.floor(alpha * 9));
            const size = 0.48 + depth * 0.9;
            buckets[bucket].rect(projectedX, projectedY, size, size);
        }

        context.globalCompositeOperation = 'lighter';
        for (let bucket = 0; bucket < buckets.length; bucket++) {
            const alpha = 0.1 + bucket * 0.095;
            context.fillStyle = `rgba(${PAPER}, ${Math.min(0.78, alpha)})`;
            context.fill(buckets[bucket]);
        }
        context.globalCompositeOperation = 'source-over';
    }

    function draw(now: number) {
        frame = 0;
        if (disposed || document.hidden || reduced || !visible() || !width || !height) return;
        const frameInterval = erasing ? 1000 / 30 : 1000 / 40;
        if (last && now - last < frameInterval - 1) {
            wake();
            return;
        }

        const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
        last = now;
        const sound = read();
        const playing = sound.playing;
        const follow = (current: number, target: number, speedUp: number, speedDown: number) => {
            const safeCurrent = Number.isFinite(current) ? current : 0;
            const safeTarget = Number.isFinite(target) ? target : 0;
            const safeDt = Number.isFinite(dt) ? Math.max(0, dt) : 1 / 60;
            const response = safeTarget > safeCurrent ? speedUp : speedDown;
            return safeCurrent + (safeTarget - safeCurrent) * (1 - Math.exp(-safeDt * response));
        };

        const bassTarget = playing ? clamp01(sound.bass * 2.05) : 0;
        const midTarget = playing ? clamp01(sound.mid * 2.15) : 0;
        const trebleTarget = playing ? clamp01(sound.treble * 2.8) : 0;
        const levelTarget = playing ? clamp01(sound.level * 1.8) : 0;
        bass = follow(bass, bassTarget, 10, 3.8);
        mid = follow(mid, midTarget, 8, 3.4);
        treble = follow(treble, trebleTarget, 12, 4);
        level = follow(level, levelTarget, 8, 3);
        pointerX = follow(pointerX, targetX, 5, 3);
        pointerY = follow(pointerY, targetY, 5, 3);

        const beat = playing
            ? clamp01(sound.strength) * Math.exp(-Math.max(0, sound.beatAge) * 3.2)
            : 0;
        const rawSpeedTarget = 0.08 + level * 0.55 + bass * 1.25 + mid * 0.28 + treble * 0.08 + beat * 5.8;
        const speedTarget = playing ? Math.min(3.35, rawSpeedTarget * 0.68) : 0;
        spatialSpeed = follow(spatialSpeed, speedTarget, 14, 2.2);

        const active = playing && spatialSpeed > 0.002;
        if (active) {
            const rotationSpeed = Math.min(2.25, 0.018 + Math.pow(spatialSpeed, 1.55) * 0.2 + beat * 0.55);
            const rotationRate = dt * rotationSpeed;
            yaw = (yaw + rotationRate * 1.15) % TAU;
            pitch = (pitch + rotationRate * 0.44) % TAU;
            roll = (roll + rotationRate * 0.18) % TAU;
            orbitPhase += dt * (0.004 + Math.pow(spatialSpeed, 1.5) * 0.09 + beat * 0.3);
        }

        context.clearRect(0, 0, width, height);
        context.globalCompositeOperation = 'source-over';
        const nextStarOpacity = playing ? '0.94' : '0.32';
        if (starfield.style.opacity !== nextStarOpacity) starfield.style.opacity = nextStarOpacity;
        const skyRotation = orbitPhase * 0.16 + pointerX * 0.004;
        const skyDriftX = Math.sin(orbitPhase * 0.57) * 11;
        const skyDriftY = Math.cos(orbitPhase * 0.43) * 8;
        starfield.style.transform = `translate3d(${skyDriftX}px, ${skyDriftY}px, 0) rotate(${skyRotation}rad) scale(1.1)`;
        drawStarfield(now, !playing);

        if (active) {
            drawWarpStars(dt);
            drawMatrix();
        }

        canvas.dataset.audioActive = String(playing);
        canvas.dataset.spatialSpeed = spatialSpeed.toFixed(3);
        canvas.dataset.rotationSpeed = Math.min(2.25, 0.018 + Math.pow(spatialSpeed, 1.55) * 0.2 + beat * 0.55).toFixed(3);

        if (playing) wake();
        else {
            last = 0;
            spatialSpeed = 0;
            canvas.dataset.spatialSpeed = '0.000';
            canvas.dataset.rotationSpeed = '0.018';
        }
    }

    const pointer = (event: PointerEvent) => {
        if (event.pointerType === 'touch' || !portal) return;
        const bounds = portal.getBoundingClientRect();
        targetX = clamp01((event.clientX - bounds.left) / Math.max(1, bounds.width)) * 2 - 1;
        targetY = clamp01((event.clientY - bounds.top) / Math.max(1, bounds.height)) * 2 - 1;
        wake();
    };
    const leave = () => {
        targetX = 0;
        targetY = 0;
        wake();
    };
    const beginErase = (event: PointerEvent) => {
        if (event.pointerType === 'touch' || !(event.target instanceof Element) || !event.target.closest('[data-frame]')) return;
        erasing = true;
        wake();
    };
    const endErase = () => {
        erasing = false;
        wake();
    };
    const visibility = () => {
        if (document.hidden || reduced || !visible()) stop();
        else {
            if (width && height) draw(performance.now());
            wake();
        }
    };
    const audioWake = () => wake();
    const siteAudio = Array.from(document.querySelectorAll<HTMLAudioElement>('[data-site-audio] audio'));

    const portalObserver = new MutationObserver(visibility);
    if (portal) portalObserver.observe(portal, {
        attributes: true,
        attributeFilter: ['hidden', 'data-complete', 'data-leaving']
    });
    const resizeObserver = new ResizeObserver(resize);
    if (portal) resizeObserver.observe(portal);
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', pointer, { passive: true });
    document.addEventListener('pointerdown', beginErase, { capture: true, passive: true });
    window.addEventListener('pointerup', endErase, { passive: true });
    window.addEventListener('pointercancel', endErase, { passive: true });
    window.addEventListener('blur', endErase);
    document.documentElement.addEventListener('pointerleave', leave);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('site:audio-energy', audioWake);
    siteAudio.forEach(element => {
        element.addEventListener('play', audioWake);
        element.addEventListener('pause', audioWake);
    });

    resize();

    return () => {
        if (disposed) return;
        disposed = true;
        stop();
        portalObserver.disconnect();
        resizeObserver.disconnect();
        window.removeEventListener('resize', resize);
        window.removeEventListener('pointermove', pointer);
        document.removeEventListener('pointerdown', beginErase, true);
        window.removeEventListener('pointerup', endErase);
        window.removeEventListener('pointercancel', endErase);
        window.removeEventListener('blur', endErase);
        document.documentElement.removeEventListener('pointerleave', leave);
        document.removeEventListener('visibilitychange', visibility);
        document.removeEventListener('site:audio-energy', audioWake);
        siteAudio.forEach(element => {
            element.removeEventListener('play', audioWake);
            element.removeEventListener('pause', audioWake);
        });
        context.clearRect(0, 0, width, height);

        if (sourceParent) {
            const before = sourceNextSibling && sourceNextSibling.parentNode === sourceParent
                ? sourceNextSibling
                : null;
            sourceParent.insertBefore(canvas, before);
        }
        restoreAttribute(canvas, 'class', sourceClass);
        restoreAttribute(canvas, 'style', sourceStyle);
        restoreAttribute(canvas, 'width', sourceWidth);
        restoreAttribute(canvas, 'height', sourceHeight);
        for (const layer of savedLayers) restoreAttribute(layer.element, 'style', layer.style);
        starfield.remove();
    };
}
