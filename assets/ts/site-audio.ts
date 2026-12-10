import { mountAudioField } from './audio-field';

const silence = { bass: 0, mid: 0, treble: 0, level: 0, playing: false, beatAge: 1, strength: 0, spectrum: new Float32Array(48) };
export type AudioSample = typeof silence;

export function initSiteAudio() {
    const host = document.querySelector<HTMLElement>('[data-site-audio]');
    if (!host || host.dataset.ready === 'true') return;
    host.dataset.ready = 'true';
    const audio = host.querySelector<HTMLAudioElement>('audio')!;
    const play = host.querySelector<HTMLButtonElement>('[data-audio-play]')!;
    const expandBtn = host.querySelector<HTMLButtonElement>('[data-audio-expand]');
    const volume = host.querySelector<HTMLInputElement>('[data-audio-volume]')!;
    const status = host.querySelector<HTMLElement>('[data-audio-status]')!;
    const root = document.documentElement;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let lastSample = -1, bassFloor = 0, beatAt = -10;
    let edges: number[] = [];
    const bands = { ...silence, spectrum: new Float32Array(48) };
    let context: AudioContext | undefined, analyser: AnalyserNode | undefined;
    let data: Uint8Array<ArrayBuffer> | undefined, sampledAt: number | null = null;
    let dispose: (() => void) | undefined, energyFrame = 0, lastEnergy = 0;
    let waitingGesture = false, wantsPlay = true, starting = false, suspended = false, attempt = 0;
    let lastPositionSave = 0;
    let compactTimer = 0;

    const restorePreference = () => {
        try {
            const saved = JSON.parse(localStorage.getItem('beitian-audio-v1') || 'null');
            if (saved && Number.isFinite(saved.volume)) volume.value = String(Math.max(0, Math.min(1, saved.volume)));
            wantsPlay = saved?.playing !== false;
        } catch (_) { /* Storage may be disabled; this page still works. */ }
        audio.volume = Number(volume.value);
        audio.muted = false;
    };
    const persistPreference = () => {
        try { localStorage.setItem('beitian-audio-v1', JSON.stringify({ volume: audio.volume, playing: wantsPlay })); } catch (_) {}
    };
    const persistPosition = () => {
        if (!audio.readyState) return;
        try { sessionStorage.setItem('beitian-audio-position', String(audio.currentTime)); } catch (_) {}
    };
    const restorePosition = () => {
        try {
            const position = Number(sessionStorage.getItem('beitian-audio-position'));
            if (Number.isFinite(position) && position > 0 && (!Number.isFinite(audio.duration) || position < audio.duration)) audio.currentTime = position;
        } catch (_) {}
    };
    const clearVisualEnergy = () => {
        for (let i = 0; i < 5; i++) host.style.removeProperty(`--eq-${i}`);
        host.style.removeProperty('--audio-bass');
        host.style.removeProperty('--audio-level');
        root.style.removeProperty('--audio-bass');
        root.style.removeProperty('--audio-level');
    };
    const paintVisualEnergy = (sample: AudioSample) => {
        if (!sample.playing || motion.matches) {
            clearVisualEnergy();
            return;
        }
        const sp = sample.spectrum;
        const bars = [
            Math.max(sample.bass * 1.15, (sp[2] + sp[4]) * 0.55),
            Math.max(sample.bass * 0.85, (sp[8] + sp[11]) * 0.6),
            Math.max(sample.mid * 1.25, (sp[16] + sp[20]) * 0.6),
            Math.max(sample.mid * 0.95, (sp[26] + sp[31]) * 0.65),
            Math.max(sample.treble * 1.4, (sp[36] + sp[41]) * 0.7),
        ];
        for (let i = 0; i < 5; i++) {
            const v = Math.max(0.16, Math.min(1, 0.16 + bars[i] * 0.92));
            host.style.setProperty(`--eq-${i}`, v.toFixed(3));
        }
        const bassVal = Math.min(1, sample.bass * 1.35);
        const levelVal = Math.min(1, sample.level * 1.35);
        host.style.setProperty('--audio-bass', bassVal.toFixed(3));
        host.style.setProperty('--audio-level', levelVal.toFixed(3));
        root.style.setProperty('--audio-bass', bassVal.toFixed(3));
        root.style.setProperty('--audio-level', levelVal.toFixed(3));
    };
    const syncCompact = () => {
        const portalOpen = root.dataset.portal === 'open';
        const portalEl = root.dataset.portalScroll === 'true' ? document.querySelector<HTMLElement>('.hologram-portal') : null;
        const contentScrollY = Math.max(0, scrollY - (portalEl?.offsetHeight || 0));
        const shouldCompact = !portalOpen && !waitingGesture && contentScrollY > 220;
        if (shouldCompact) {
            host.dataset.compact = 'true';
            expandBtn?.removeAttribute('tabindex');
        } else {
            delete host.dataset.compact;
            delete host.dataset.expanded;
            window.clearTimeout(compactTimer);
            expandBtn?.setAttribute('tabindex', '-1');
        }
    };
    const sync = () => {
        const active = !audio.paused && !waitingGesture;
        play.textContent = active ? 'Ⅱ' : '▶';
        play.setAttribute('aria-label', active ? '暂停背景音乐' : '播放背景音乐');
        play.setAttribute('aria-pressed', String(active));
        host.dataset.playing = String(active);
        if (active) root.dataset.audioPlaying = 'true';
        else delete root.dataset.audioPlaying;
        status.textContent = waitingGesture ? '轻触任意位置开启声音' : active ? '太空漫步 · HOYO-MiX' : '太空漫步 · 已暂停';
        syncCompact();
    };
    // Share one FFT sample per frame. Events own a copy of that sample.
    const read = () => {
        if (!analyser || !data || audio.muted || audio.volume === 0 || audio.paused || context?.state !== 'running' || suspended) return silence;
        const frameTime = document.timeline.currentTime as number | null;
        if (sampledAt !== frameTime || frameTime === null) {
            sampledAt = frameTime;
            analyser.getByteFrequencyData(data);
            let bass = 0, mid = 0, treble = 0, total = 0;
            for (let i = 1; i < 240; i++) {
                const value = data[i];
                if (i < 9) bass += value;
                else if (i < 70) mid += value;
                else treble += value;
                if (i < 160) total += value;
            }
            bands.bass = bass / 8 / 255;
            bands.mid = mid / 61 / 255;
            bands.treble = treble / 170 / 255;
            bands.level = total / 159 / 255;
            const now = audio.currentTime;
            const dt = now - lastSample;
            if (lastSample < 0 || dt < 0 || dt > 1) { bassFloor = bands.bass; beatAt = -10; }
            const rise = bands.bass - bassFloor;
            if (rise > .048 && now - beatAt > .18) {
                beatAt = now;
                bands.strength = Math.min(1, rise * 5.5);
            }
            bassFloor += rise * (1 - Math.exp(-Math.max(0, dt) * 4));
            lastSample = now;
            bands.beatAge = Math.max(0, now - beatAt);
            for (let j = 0; j < bands.spectrum.length; j++) {
                const start = edges[j], end = Math.max(start + 1, edges[j + 1]);
                let peak = 0;
                for (let k = start; k < end; k++) peak = Math.max(peak, data[k]);
                bands.spectrum[j] = peak / 255;
            }
            bands.playing = true;
        }
        return bands;
    };

    const publish = () => {
        energyFrame = 0;
        if (document.hidden || suspended || audio.paused) return;
        const now = performance.now();
        if (now - lastEnergy >= 80) {
            lastEnergy = now;
            const sample = read();
            const { bass, mid, treble, level, playing } = sample;
            paintVisualEnergy(sample);
            document.dispatchEvent(new CustomEvent('site:audio-energy', { detail: { bass, mid, treble, level, playing } }));
        }
        energyFrame = requestAnimationFrame(publish);
    };
    const wakeEnergy = () => {
        if (!energyFrame && !document.hidden && !suspended && !audio.paused) energyFrame = requestAnimationFrame(publish);
    };
    const stopEnergy = () => {
        cancelAnimationFrame(energyFrame); energyFrame = 0; sampledAt = null; lastSample = -1; beatAt = -10;
        clearVisualEnergy();
        document.dispatchEvent(new CustomEvent('site:audio-energy', { detail: { ...silence } }));
    };
    const start = async () => {
        if (suspended || !wantsPlay) return;
        if (!context) {
            context = new AudioContext();
            context.addEventListener('statechange', () => {
                sampledAt = null;
                if (context?.state === 'running' && !audio.paused) { waitingGesture = false; sync(); wakeEnergy(); }
            });
            analyser = context.createAnalyser();
            analyser.fftSize = 1024; analyser.smoothingTimeConstant = .42;
            analyser.maxDecibels = -18;
            const binHz = context.sampleRate / analyser.fftSize;
            edges = Array.from({ length: 49 }, (_, j) => Math.max(1, Math.min(analyser!.frequencyBinCount - 1,
                Math.round(48 * (14000 / 48) ** (j / 48) / binHz))));
            context.createMediaElementSource(audio).connect(analyser);
            analyser.connect(context.destination);
            data = new Uint8Array(analyser.frequencyBinCount);
        }
        // Resume inside a gesture even when an earlier play request is pending.
        void context.resume().catch(() => {});
        if (starting) return;
        starting = true;
        const currentAttempt = ++attempt;
        try {
            audio.muted = false;
            try {
                await audio.play();
            } catch (error) {
                if (!(error instanceof DOMException && error.name === 'NotAllowedError')) throw error;
                // Browsers block audible autoplay, so begin muted and unmute on the first gesture.
                audio.muted = true;
                await audio.play();
                if (currentAttempt !== attempt) return;
                waitingGesture = true;
                sync(); wakeEnergy();
                return;
            }
            if (currentAttempt !== attempt) return;
            if (!wantsPlay || suspended) { audio.pause(); return; }
            waitingGesture = context.state !== 'running';
            sync(); wakeEnergy();
        } catch (error) {
            if (currentAttempt !== attempt || !wantsPlay || suspended) return;
            audio.muted = false;
            waitingGesture = error instanceof DOMException && error.name === 'NotAllowedError';
            sync();
            if (!waitingGesture) {
                status.textContent = '播放失败，请重试';
                console.warn('Background audio failed', error);
            }
        } finally { if (currentAttempt === attempt) starting = false; }
    };
    play.addEventListener('click', () => {
        if (wantsPlay && (!audio.paused || starting) && !waitingGesture) {
            wantsPlay = false; waitingGesture = false; starting = false; ++attempt;
            audio.pause(); persistPosition(); sync();
        } else {
            wantsPlay = true;
            void start();
        }
        persistPreference();
    });
    const unlock = (event: Event) => {
        if (!waitingGesture || !wantsPlay || host.contains(event.target as Node)) return;
        if (event instanceof KeyboardEvent && !['Enter', ' '].includes(event.key)) return;
        void start();
    };
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', unlock);
    volume.addEventListener('input', () => { audio.volume = Number(volume.value); persistPreference(); });
    audio.addEventListener('play', () => { sync(); wakeEnergy(); });
    audio.addEventListener('pause', () => { sync(); stopEnergy(); });
    audio.addEventListener('error', () => { sync(); status.textContent = '音乐加载失败'; });
    audio.addEventListener('waiting', () => { status.textContent = '正在加载音乐…'; });
    audio.addEventListener('playing', sync);
    audio.addEventListener('loadedmetadata', restorePosition);
    audio.addEventListener('timeupdate', () => {
        const now = performance.now();
        if (now - lastPositionSave >= 2000) { lastPositionSave = now; persistPosition(); }
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { persistPosition(); stopEnergy(); }
        else wakeEnergy();
    });
    const canvas = document.querySelector<HTMLCanvasElement>('[data-audio-field]');
    const mount = () => {
        dispose?.();
        if (motion.matches) clearVisualEnergy();
        if (canvas) dispose = mountAudioField(canvas, read, motion.matches);
    };
    motion.addEventListener('change', mount);
    expandBtn?.addEventListener('click', () => {
        if (host.dataset.compact !== 'true') return;
        const expanded = host.dataset.expanded === 'true';
        window.clearTimeout(compactTimer);
        if (expanded) {
            delete host.dataset.expanded;
        } else {
            host.dataset.expanded = 'true';
            compactTimer = window.setTimeout(() => {
                if (!host.matches(':hover, :focus-within')) delete host.dataset.expanded;
            }, 5000);
        }
    });
    host.addEventListener('pointerleave', () => {
        if (host.dataset.expanded === 'true') {
            window.clearTimeout(compactTimer);
            compactTimer = window.setTimeout(() => delete host.dataset.expanded, 1800);
        }
    });
    let compactScrollFrame = 0;
    const queueCompact = () => {
        if (compactScrollFrame || document.hidden) return;
        compactScrollFrame = requestAnimationFrame(() => {
            compactScrollFrame = 0;
            syncCompact();
        });
    };
    window.addEventListener('scroll', queueCompact, { passive: true });
    document.addEventListener('site:portal', syncCompact);
    window.addEventListener('pagehide', () => {
        persistPosition(); suspended = true; starting = false; ++attempt;
        window.clearTimeout(compactTimer);
        cancelAnimationFrame(compactScrollFrame); compactScrollFrame = 0;
        dispose?.(); dispose = undefined;
        stopEnergy(); audio.pause(); void context?.suspend();
    });
    window.addEventListener('pageshow', event => {
        if (!event.persisted) return;
        suspended = false; restorePreference(); restorePosition(); mount(); sync();
        if (wantsPlay) void start();
    });
    restorePreference(); restorePosition(); mount(); sync();
    if (wantsPlay) void start();
}
