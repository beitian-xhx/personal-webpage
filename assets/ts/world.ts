type WorldExhibit = { title: string; kind?: string; model?: string; caption?: string };
type WorldRoom = { id: string; number: string; title: string; subtitle: string; description: string; accent: string; palette: string; exhibits?: WorldExhibit[] };
type Three = any;

type ModelPlacement = { exhibit: WorldExhibit; offsetX: number; targetHeight: number };
type RoomNode = { room: WorldRoom; position: any; yaw: number; group: any; loaded: boolean; loading: boolean; models: ModelPlacement[] };

const initWorld = async () => {
    const shell = document.querySelector<HTMLElement>("[data-world]");
    const canvas = shell?.querySelector<HTMLCanvasElement>("[data-world-canvas]");
    const data = document.querySelector<HTMLScriptElement>("#world-data");
    if (!shell || !canvas || !data) return;

    let rawRooms = JSON.parse(data.textContent || "[]") as WorldRoom[] | Record<string, WorldRoom> | string;
    if (typeof rawRooms === "string") rawRooms = JSON.parse(rawRooms) as WorldRoom[] | Record<string, WorldRoom>;
    const rooms = (Array.isArray(rawRooms) ? rawRooms : Object.values(rawRooms)).map((room) => ({
        ...room,
        exhibits: Array.isArray(room.exhibits) ? room.exhibits : Object.values(room.exhibits || {}),
    })) as WorldRoom[];
    if (!rooms.length) return;
    const base = new URL(shell.dataset.base || "/", location.href);
    const basePath = base.pathname.replace(/\/$/, "");
    const assetUrl = (path: string) => {
        if (/^(?:https?:|data:|blob:)/.test(path)) return path;
        const relativePath = path.startsWith(`${basePath}/`) ? path.slice(basePath.length + 1) : path.replace(/^\/+/, "");
        return new URL(relativePath, base).href;
    };
    const threeUrl = assetUrl("vendor/three/three.module.js");
    const loaderUrl = assetUrl("vendor/three/GLTFLoader.js");
    const [THREE, loaderModule] = await Promise.all([import(threeUrl) as Promise<Three>, import(loaderUrl) as Promise<Three>]);
    const { GLTFLoader } = loaderModule;

    const ui = {
        start: shell.querySelector<HTMLButtonElement>("[data-world-start]"),
        startScreen: shell.querySelector<HTMLElement>("[data-world-start-screen]"),
        status: shell.querySelector<HTMLElement>("[data-world-status]"),
        roomTitle: shell.querySelector<HTMLElement>("[data-world-room-title]"),
        roomDescription: shell.querySelector<HTMLElement>("[data-world-room-description]"),
        hint: shell.querySelector<HTMLElement>("[data-world-hint]"),
        loader: shell.querySelector<HTMLElement>("[data-world-loader]"),
        loaderText: shell.querySelector<HTMLElement>("[data-world-loader-text]"),
        roomButtons: [...shell.querySelectorAll<HTMLButtonElement>("[data-world-room]")],
        stick: shell.querySelector<HTMLElement>("[data-world-stick]"),
        stickKnob: shell.querySelector<HTMLElement>("[data-world-stick-knob]"),
    };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#050914");
    scene.fog = new THREE.FogExp2("#050914", 0.006);
    const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 420);
    camera.rotation.order = "YXZ";
    camera.position.set(0, 1.7, 18);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const ambient = new THREE.HemisphereLight("#9bbcff", "#07101d", 1.35);
    scene.add(ambient);
    const key = new THREE.DirectionalLight("#dce9ff", 2.2);
    key.position.set(20, 36, 14); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -120; key.shadow.camera.right = 120; key.shadow.camera.top = 120; key.shadow.camera.bottom = -120;
    scene.add(key);

    const makeMaterial = (color: string, emissive = color, opacity = 1) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: opacity > .9 ? .2 : 1.8, transparent: opacity < 1, opacity, roughness: .58, metalness: .32 });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(31, 31, .32, 96), makeMaterial("#101b31", "#0a1933", 1));
    floor.position.y = -.18; floor.receiveShadow = true; scene.add(floor);
    const floorRing = new THREE.Mesh(new THREE.TorusGeometry(26, .08, 8, 128), new THREE.MeshBasicMaterial({ color: "#67a6ff", transparent: true, opacity: .7 }));
    floorRing.rotation.x = Math.PI / 2; floorRing.position.y = .04; scene.add(floorRing);
    const centerBeacon = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 9, 32), new THREE.MeshStandardMaterial({ color: "#17345b", emissive: "#4f9dff", emissiveIntensity: 1.4, transparent: true, opacity: .72, metalness: .6, roughness: .2 }));
    centerBeacon.position.y = 4.5; centerBeacon.castShadow = true; scene.add(centerBeacon);
    const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(5.5, .08, 8, 64), new THREE.MeshBasicMaterial({ color: "#8bc2ff", transparent: true, opacity: .8 }));
    beaconRing.rotation.x = Math.PI / 2; beaconRing.position.y = 5; scene.add(beaconRing);

    const makeBox = (geometry: any, material: any, position: any, parent = scene) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.copy(position); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
    const makeLabel = (text: string, accent: string) => {
        const c = document.createElement("canvas"); c.width = 1024; c.height = 192;
        const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, c.width, c.height); ctx.font = "700 56px 'Segoe UI', sans-serif"; ctx.fillStyle = accent; ctx.fillText(text, 40, 105);
        const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })); sprite.scale.set(13, 2.45, 1); return sprite;
    };

    const layout = [
        { x: 0, z: -88 }, { x: 76, z: -25 }, { x: 0, z: 78 }, { x: -76, z: -25 }, { x: 55, z: -78 },
    ];
    const roomNodes: RoomNode[] = [];
    const portalMeshes: any[] = [];
    const loader = new GLTFLoader();

    const loadRoomModels = (node: RoomNode) => {
        if (node.loaded || node.loading) return;
        if (!node.models.length) { node.loaded = true; return; }
        node.loading = true;
        ui.loader?.removeAttribute("hidden");
        ui.loaderText && (ui.loaderText.textContent = `载入 ${node.room.title}`);
        let remaining = node.models.length;
        const finish = () => { remaining -= 1; if (remaining <= 0) { node.loaded = true; node.loading = false; ui.loader?.setAttribute("hidden", ""); } };
        node.models.forEach(({ exhibit, offsetX, targetHeight }) => {
            loader.load(assetUrl(exhibit.model || ""), (gltf: any) => {
                const object = gltf.scene;
                object.traverse((item: any) => { if (item.isMesh) { item.castShadow = true; item.receiveShadow = true; } });
                let box = new THREE.Box3().setFromObject(object); const size = box.getSize(new THREE.Vector3());
                const scale = targetHeight / Math.max(size.y, .001); object.scale.setScalar(scale);
                box = new THREE.Box3().setFromObject(object); const center = box.getCenter(new THREE.Vector3());
                object.position.set(offsetX - center.x, .22 - box.min.y, -center.z);
                node.group.add(object); finish();
            }, undefined, () => { ui.loaderText && (ui.loaderText.textContent = `${exhibit.title} 加载失败`); finish(); });
        });
    };

    rooms.forEach((room, index) => {
        const point = layout[index] || { x: 0, z: 0 };
        const position = new THREE.Vector3(point.x, 0, point.z);
        const yaw = Math.atan2(-point.x, -point.z);
        const group = new THREE.Group(); group.position.copy(position); group.rotation.y = yaw; scene.add(group);
        const [bgA, bgB] = room.palette.split(",").map((v) => v.trim());
        const wallMaterial = makeMaterial(bgA || "#10213c", bgB || room.accent, .9);
        const trimMaterial = new THREE.MeshBasicMaterial({ color: room.accent, transparent: true, opacity: .8 });
        makeBox(new THREE.BoxGeometry(46, .3, 34), wallMaterial, new THREE.Vector3(0, 0, 0), group);
        makeBox(new THREE.BoxGeometry(46, 11, .25), wallMaterial, new THREE.Vector3(0, 5.5, -16), group);
        makeBox(new THREE.BoxGeometry(.25, 11, 34), wallMaterial, new THREE.Vector3(-23, 5.5, 0), group);
        makeBox(new THREE.BoxGeometry(.25, 11, 34), wallMaterial, new THREE.Vector3(23, 5.5, 0), group);
        const roomRing = new THREE.Mesh(new THREE.TorusGeometry(19, .12, 8, 96), trimMaterial); roomRing.rotation.x = Math.PI / 2; roomRing.position.y = .08; group.add(roomRing);
        const sign = makeLabel(`${room.number}  ${room.title}`, room.accent); sign.position.set(0, 8.8, -15.5); group.add(sign);
        const portal = new THREE.Mesh(new THREE.BoxGeometry(11, 6, .35), new THREE.MeshBasicMaterial({ color: room.accent, transparent: true, opacity: .28 })); portal.position.set(0, 3, 15.8); portal.userData.roomId = room.id; group.add(portal); portalMeshes.push(portal);
        const node: RoomNode = { room, position, yaw, group, loaded: false, loading: false, models: [] }; roomNodes.push(node);
        const models = (room.exhibits || []).filter((exhibit) => exhibit.kind === "model" && exhibit.model);
        node.models = models.map((exhibit, modelIndex) => ({ exhibit, offsetX: (modelIndex - (models.length - 1) / 2) * 10, targetHeight: room.id === "freedom" ? 13 : room.id === "models" ? (exhibit.title.includes("Apollo") ? 2.3 : 5) : 4 }));
        const light = new THREE.PointLight(room.accent, 11, 42, 2); light.position.set(0, 8, 3); group.add(light);
    });

    const keys = new Set<string>(); let yaw = 0; let pitch = 0; let started = false; let last = performance.now();
    const joystick = { x: 0, y: 0, active: false };
    const requestLook = () => { try { const lockRequest = canvas.requestPointerLock?.(); if (lockRequest && typeof (lockRequest as Promise<void>).catch === "function") (lockRequest as Promise<void>).catch(() => undefined); } catch { /* pointer lock is optional */ } };
    const setStarted = () => { started = true; ui.startScreen?.setAttribute("hidden", ""); ui.hint?.textContent && (ui.hint.textContent = "WASD 行走 · 鼠标观察 · 点击入口进入展厅"); canvas.focus(); requestLook(); };
    ui.start?.addEventListener("click", setStarted);
    canvas.addEventListener("click", () => { if (!started) setStarted(); else if (document.pointerLockElement !== canvas) requestLook(); });
    window.addEventListener("keydown", (event) => { keys.add(event.key.toLowerCase()); if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(event.key.toLowerCase())) event.preventDefault(); });
    window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
    document.addEventListener("mousemove", (event) => { if (document.pointerLockElement !== canvas) return; yaw -= event.movementX * .0022; pitch = Math.max(-1.35, Math.min(1.35, pitch - event.movementY * .0018)); });

    const teleport = (node: RoomNode) => { const inward = new THREE.Vector3(-node.position.x, 0, -node.position.z).normalize(); camera.position.copy(node.position).addScaledVector(inward, 12); camera.position.y = 1.7; yaw = Math.atan2(-inward.x, -inward.z); pitch = 0; updateRoomUI(node); loadRoomModels(node); };
    const updateRoomUI = (node: RoomNode | null) => {
        if (!node) { ui.status && (ui.status.textContent = "中央大厅"); ui.roomTitle && (ui.roomTitle.textContent = "作品宇宙中央大厅"); ui.roomDescription && (ui.roomDescription.textContent = "在大厅中自由行走，走向任意入口，进入作品的现场。再按 M 可查看空间地图。"); ui.roomButtons.forEach((button) => button.removeAttribute("aria-current")); return; }
        ui.status && (ui.status.textContent = `${node.room.number} · ${node.room.title}`); ui.roomTitle && (ui.roomTitle.textContent = node.room.subtitle); ui.roomDescription && (ui.roomDescription.textContent = node.room.description); ui.roomButtons.forEach((button) => button.setAttribute("aria-current", String(button.dataset.worldRoom === node.room.id)));
    };
    ui.roomButtons.forEach((button) => button.addEventListener("click", () => { const node = roomNodes.find((item) => item.room.id === button.dataset.worldRoom); if (node) { setStarted(); teleport(node); } }));

    const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2();
    canvas.addEventListener("pointerdown", (event) => { if (document.pointerLockElement === canvas) return; const rect = canvas.getBoundingClientRect(); pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1; pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1; raycaster.setFromCamera(pointer, camera); const hit = raycaster.intersectObjects(portalMeshes)[0]?.object; const node = roomNodes.find((item) => item.room.id === hit?.userData.roomId); if (node) teleport(node); });

    const resize = () => { const rect = canvas.getBoundingClientRect(); renderer.setSize(rect.width, rect.height, false); camera.aspect = rect.width / Math.max(rect.height, 1); camera.updateProjectionMatrix(); }; window.addEventListener("resize", resize); resize();
    const updateMovement = (dt: number) => {
        const forward = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0) + -joystick.y;
        const side = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0) + joystick.x;
        const length = Math.hypot(forward, side); if (!length) return; const speed = (keys.has("shift") ? 12 : 7) * dt; const normF = forward / length; const normS = side / length;
        camera.position.x += (Math.sin(yaw) * normF + Math.cos(yaw) * normS) * speed; camera.position.z += (-Math.cos(yaw) * normF + Math.sin(yaw) * normS) * speed;
        camera.position.x = Math.max(-112, Math.min(112, camera.position.x)); camera.position.z = Math.max(-112, Math.min(112, camera.position.z));
    };
    let activeRoomId = "";
    const animate = (now: number) => { const dt = Math.min(.05, (now - last) / 1000); last = now; updateMovement(dt); camera.rotation.set(pitch, yaw, 0); const nearest = roomNodes.find((node) => camera.position.distanceTo(node.position) < 25) || null; if ((nearest?.room.id || "") !== activeRoomId) { activeRoomId = nearest?.room.id || ""; updateRoomUI(nearest); } if (nearest) loadRoomModels(nearest); centerBeacon.rotation.y += dt * .3; beaconRing.rotation.z += dt * .45; renderer.render(scene, camera); requestAnimationFrame(animate); }; requestAnimationFrame(animate);
    ui.stick?.addEventListener("pointerdown", (event) => { joystick.active = true; ui.stick?.setPointerCapture(event.pointerId); });
    ui.stick?.addEventListener("pointermove", (event) => { if (!joystick.active || !ui.stick) return; const rect = ui.stick.getBoundingClientRect(); joystick.x = Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / (rect.width * .38))); joystick.y = Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / (rect.height * .38))); if (ui.stickKnob) ui.stickKnob.style.transform = `translate(${joystick.x * 35}px, ${joystick.y * 35}px)`; });
    const releaseStick = () => { joystick.active = false; joystick.x = 0; joystick.y = 0; if (ui.stickKnob) ui.stickKnob.style.transform = "translate(0, 0)"; }; ui.stick?.addEventListener("pointerup", releaseStick); ui.stick?.addEventListener("pointercancel", releaseStick);
    updateRoomUI(null);
};

void initWorld().catch((error) => { console.error("作品宇宙初始化失败", error); document.querySelector("[data-world-loader-text]")?.replaceChildren("三维场景加载失败，请刷新页面重试"); });
