/* Stellar Hub 3D colony viewer (v0.16).
 *
 * One viewer for both the desktop dashboard and Hub Connect S. It draws the colony from the same data the hub
 * already serves (/api/world, /api/status, /api/interior/<id>) and swaps in Blender models (.glb) from
 * /api/models wherever they exist. Anything without a model becomes a block model built from its pixel art,
 * so the colony always has something to show while models are being made. See MODELS.md.
 */
import * as T from "./vendor/three-bundle.min.js";
import { buildScenery } from "./scenery.js";

const U = 0.1;                 // one pixel of the old art = 10 cm
// v0.16 town map: Home in a plaza, buildings in an inner and an outer ring facing it, joined by roads
const R1 = 19, R2 = 34;                    // where building doors sit (inner / outer ring)
const RING1 = R1 - 3.6, RING2 = R2 - 3.6;  // the two ring roads
const ROAD_W = 2.2;
const HOME_DOOR_Z = 2.6;
const TAU = Math.PI * 2;
const wrapAng = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const BUILD_DEPTH = 26;        // block buildings are up to 2.6 m deep
const PAINT_SHADES = {dusk: ["N", "c"], forest: ["E", "e"], ember: ["R", "y"], lilac: ["P", "p"], rust: ["O", "o"],
                      steel: ["g", "c"], rose: ["M", "m"], silver: ["S", "s"]};
const CLIPS = {walk: ["walk", "run", "idle"], idle: ["idle"], dance: ["dance", "idle"], doze: ["doze", "sleep", "idle"],
               read: ["read", "idle"], stretch: ["stretch", "idle"], wave: ["wave", "idle"], yawn: ["yawn", "idle"],
               look: ["look", "idle"], sleep: ["sleep", "doze", "idle"], enter: ["walk", "idle"], none: ["idle"]};

const now = () => performance.now();
const hash = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------ pixel art → block models */
function palColors(palette) {
  const out = {};
  for (const k in palette) out[k] = new T.Color(palette[k]);
  return out;
}

/** Extrudes pixel art into a pillow-shaped block model: thick in the middle, thinner towards the edges.
 *  Origin: bottom centre. Returns {geo, depthAt(x, y) in metres, w, h}. */
function voxelize(rows, pal, {depth = 6, min = 2, slope = 2, back = true, flat = false} = {}) {
  const h = rows.length, w = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const solid = new Uint8Array(w * h), dist = new Int16Array(w * h).fill(9999);
  const q = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = rows[y][x];
    if (ch && ch !== ".") solid[y * w + x] = 1;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid[y * w + x]) continue;
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !solid[y * w + x - 1] || !solid[y * w + x + 1] ||
                 !solid[(y - 1) * w + x] || !solid[(y + 1) * w + x];
    if (edge) { dist[y * w + x] = 1; q.push(y * w + x); }
  }
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi], x = i % w, y = (i / w) | 0, d = dist[i] + 1;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (solid[j] && dist[j] > d) { dist[j] = d; q.push(j); }
    }
  }
  const dep = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) if (solid[i]) dep[i] = flat ? depth : Math.min(depth, min + (dist[i] - 1) * slope);
  const pos = [], nor = [], col = [];
  const quad = (a, b, c, d, n, color) => {
    for (const p of [a, b, c, a, c, d]) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); col.push(color.r, color.g, color.b); }
  };
  const D = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : dep[y * w + x];
  const magenta = new T.Color("#ff00ff");
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = dep[y * w + x]; if (!d) continue;
    const c = pal[rows[y][x]] || magenta;
    const x0 = (x - w / 2) * U, x1 = x0 + U, y0 = (h - 1 - y) * U, y1 = y0 + U, z = d * U / 2;
    quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], c);
    if (back) quad([x1, y0, -z], [x0, y0, -z], [x0, y1, -z], [x1, y1, -z], [0, 0, -1], c);
    const sides = [[x - 1, y, [-1, 0, 0]], [x + 1, y, [1, 0, 0]], [x, y - 1, [0, 1, 0]], [x, y + 1, [0, -1, 0]]];
    for (const [nx, ny, n] of sides) {
      const nd = D(nx, ny); if (nd >= d) continue;
      const za = nd * U / 2, zb = z;
      const segs = back ? (nd ? [[za, zb], [-zb, -za]] : [[-zb, zb]]) : [[za, zb]];
      for (const [s0, s1] of segs) {
        if (n[0] < 0) quad([x0, y0, s0], [x0, y0, s1], [x0, y1, s1], [x0, y1, s0], n, c);
        else if (n[0] > 0) quad([x1, y0, s1], [x1, y0, s0], [x1, y1, s0], [x1, y1, s1], n, c);
        else if (n[1] > 0) quad([x0, y1, s1], [x1, y1, s1], [x1, y1, s0], [x0, y1, s0], n, c);
        else quad([x0, y0, s0], [x1, y0, s0], [x1, y0, s1], [x0, y0, s1], n, c);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  geo.computeBoundingBox();
  return {geo, w, h, depthAt: (x, y) => D(Math.round(x), Math.round(y)) * U};
}

function pixelCanvas(rows, palette, scale = 1) {
  const h = rows.length, w = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const c = document.createElement("canvas"); c.width = w * scale; c.height = h * scale;
  const g = c.getContext("2d");
  for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) {
    const ch = rows[y][x]; if (ch === "." || !palette[ch]) continue;
    g.fillStyle = palette[ch]; g.fillRect(x * scale, y * scale, scale, scale);
  }
  return c;
}

function pixelTexture(canvas) {
  const t = new T.CanvasTexture(canvas);
  t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

function averageRows(rows, palette, from, to) {
  let r = 0, g = 0, b = 0, n = 0;
  const c = new T.Color();
  for (let y = Math.max(0, from); y < Math.min(rows.length, to); y++) for (const ch of rows[y]) {
    if (ch === "." || !palette[ch]) continue;
    c.set(palette[ch]); r += c.r; g += c.g; b += c.b; n++;
  }
  return n ? new T.Color(r / n, g / n, b / n) : new T.Color("#151a33");
}

let _glow = null;
function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.25, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _glow = new T.CanvasTexture(c); _glow.colorSpace = T.SRGBColorSpace;
  return _glow;
}
function glowSprite(color, size, opacity = 1) {
  const s = new T.Sprite(new T.SpriteMaterial({map: glowTexture(), color, transparent: true, opacity,
                                               blending: T.AdditiveBlending, depthWrite: false}));
  s.scale.set(size, size, 1);
  return s;
}

/* ------------------------------------------------------------------ the viewer */
export function createTown(container, opts = {}) {
  const low = !!opts.lowPower;
  const fetchModel = opts.fetchBytes || (url => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }));
  const fetchJson = opts.fetchJson || (url => fetch(url).then(r => r.json()));

  container.style.position = container.style.position || "relative";
  const renderer = new T.WebGLRenderer({antialias: !low, preserveDrawingBuffer: false, powerPreference: low ? "low-power" : "high-performance"});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.5 : 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:none";
  container.appendChild(renderer.domElement);

  const label = document.createElement("div");
  label.style.cssText = "position:absolute;left:8px;top:8px;padding:3px 8px;border-radius:6px;background:rgba(5,6,13,.65);" +
    "color:#eef1ff;font:600 12px ui-monospace,monospace;pointer-events:none;display:none";
  container.appendChild(label);
  const fade = document.createElement("div");
  fade.style.cssText = "position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .35s";
  container.appendChild(fade);
  const loading = document.createElement("div");
  loading.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#a7b0d3;" +
    "font:600 13px ui-monospace,monospace;pointer-events:none";
  loading.textContent = "Loading the colony…";
  container.appendChild(loading);

  const camera = new T.PerspectiveCamera(40, 2, 0.1, 600);
  camera.position.set(0, 5, 15);
  const controls = new T.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = 3; controls.maxDistance = 45;
  controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.52;
  controls.target.set(0, 1.2, 0);
  controls.screenSpacePanning = true;

  /* two scenes: the colony outside, and the room the resident is in */
  const outside = new T.Scene(), room = new T.Scene(), roomContent = new T.Group();
  room.add(roomContent);
  const loader = new T.GLTFLoader();
  const modelCache = new Map();
  const voxMat = new T.MeshLambertMaterial({vertexColors: true});
  const mixers = new Set();

  const S = {          // everything the hub tells us
    world: null, pal: {}, colors: {}, manifest: {models: {}}, manifestVersion: null,
    location: null, action: null, destId: null, prev: null, away: false, inOrbit: false, listening: false,
    mood: null, hour: 12, asleep: false, emote: null, daylight: null, event: null, waveNext: false,
  };
  const R = {          // the resident's movement (same phases as the old 2D viewer)
    phase: "OUT_WALK", phaseStart: 0, pos: null, path: null, doorId: null, heading: 0, faceLeft: false,
    roomId: null, ix: -1, itarget: -1, activeSpot: null, nextWander: 0, idle: {kind: "none", start: 0, until: 0},
  };
  const rooms = {}, wanted = {}, asked = new Set();
  let inside = false, autoEnter = false, manualUntil = 0, lastTarget = new T.Vector3(), camReady = false;
  const api = {
    follow: true,
    onNeedRoom: null, onBuildingTap: null, onViewChanged: null,
    get isInside() { return inside; },
    get roomName() { return inside && R.roomId && rooms[R.roomId] ? rooms[R.roomId].name : null; },
    get canGoInside() { return !S.away && !!R.roomId && !!rooms[R.roomId] && (R.phase === "INSIDE" || R.phase === "LEAVE"); },
    get world() { return S.world; },
    get _three() { return {camera, controls, renderer}; },
  };

  /* ---------------------------------------------------------------- lights & sky */
  const hemi = new T.HemisphereLight(0x9aa8ff, 0x2a2f45, 1.4);
  const sun = new T.DirectionalLight(0xfff1d0, 1.6);
  sun.castShadow = !low;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left: -28, right: 28, top: 24, bottom: -14, near: 1, far: 220});
  sun.shadow.bias = -0.0005;
  const moon = new T.DirectionalLight(0x8fa0ff, 0.5);
  moon.position.set(-30, 40, 30);
  outside.add(hemi, sun, sun.target, moon);
  const sunDisc = glowSprite(0xffe9a8, 22); sunDisc.renderOrder = -1;
  outside.add(sunDisc);

  const starGeo = new T.BufferGeometry(), starPos = [], starSeed = [];
  for (let i = 0; i < (low ? 500 : 900); i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.9 + 0.1);
    starPos.push(Math.sin(ph) * Math.cos(th) * 260, Math.cos(ph) * 260 + 10, Math.sin(ph) * Math.sin(th) * 260);
    starSeed.push(Math.random() * 100);
  }
  starGeo.setAttribute("position", new T.Float32BufferAttribute(starPos, 3));
  starGeo.setAttribute("seed", new T.Float32BufferAttribute(starSeed, 1));
  const starMat = new T.ShaderMaterial({
    uniforms: {time: {value: 0}, fade: {value: 1}},
    vertexShader: `attribute float seed; uniform float time; varying float a;
      void main(){ a = 0.45 + 0.55 * max(0.0, sin(time * 0.0017 + seed * 1.7));
        gl_PointSize = 1.5 + 2.5 * step(0.93, fract(seed)) * a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float fade; varying float a; void main(){ gl_FragColor = vec4(vec3(1.0), a * fade); }`,
    transparent: true, depthWrite: false,
  });
  const stars = new T.Points(starGeo, starMat);
  outside.add(stars);

  /* the old pixel backdrop wraps around the colony as a distant panorama */
  let panorama = null, ground = null, walkway = null, worldGroup = new T.Group();
  outside.add(worldGroup);

  /* ---------------------------------------------------------------- models */
  function modelUrl(kind, id) { return (S.manifest.models[kind] || {})[id] || null; }
  function loadModel(url) {
    const key = url + "?" + (S.manifestVersion || "");
    if (!modelCache.has(key)) {
      modelCache.set(key, fetchModel(url).then(buf => new Promise((ok, bad) => loader.parse(buf, "", ok, bad))));
    }
    return modelCache.get(key);
  }
  /** Puts a model (or keeps the block placeholder) inside a slot group. */
  function useModel(slot, kind, id, prepare) {
    const url = id && modelUrl(kind, id);
    if (!url) return;
    const want = url + S.manifestVersion;
    slot.userData.want = want;
    loadModel(url).then(gltf => {
      if (slot.userData.want !== want || !slot.parent) return;
      const obj = cloneSkinned(gltf.scene);
      obj.traverse(o => { if (o.isMesh) { o.castShadow = !low; o.receiveShadow = true;
        o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone(); } });
      for (const c of [...slot.children]) if (c.userData.placeholder) { slot.remove(c); }
      slot.add(obj);
      slot.userData.model = obj;
      if (gltf.animations && gltf.animations.length) {
        const mixer = new T.AnimationMixer(obj);
        slot.userData.mixer = mixer; slot.userData.clips = gltf.animations; slot.userData.action = null;
        mixers.add(mixer);
      }
      if (prepare) prepare(obj, slot);
    }).catch(e => console.warn("model", url, e));
  }
  const cloneSkinned = o => T.cloneSkinned(o);
  function playClip(slot, want) {
    const mixer = slot.userData.mixer; if (!mixer) return;
    const names = CLIPS[want] || [want, "idle"];
    const clips = slot.userData.clips;
    const clip = names.map(n => clips.find(c => c.name.toLowerCase() === n || c.name.toLowerCase().endsWith("|" + n))).find(Boolean) || clips[0];
    if (slot.userData.action && slot.userData.action.getClip() === clip) return;
    const a = mixer.clipAction(clip);
    a.reset().fadeIn(0.25).play();
    if (slot.userData.action) slot.userData.action.fadeOut(0.25);
    slot.userData.action = a;
  }
  function findNode(obj, name) { let hit = null; obj.traverse(o => { if (!hit && o.name && o.name.toLowerCase() === name) hit = o; }); return hit; }
  function materialsNamed(obj, prefix) {
    const out = [];
    obj.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.name && m.name.toLowerCase().startsWith(prefix)) out.push(m); });
    return out;
  }
  function placeholder(mesh) { mesh.userData.placeholder = true; mesh.castShadow = !low; mesh.receiveShadow = true; return mesh; }
  function voxMesh(rows, opt) { const v = voxelize(rows, S.colors, opt); const m = placeholder(new T.Mesh(v.geo, voxMat)); m.userData.vox = v; return m; }

  /* ---------------------------------------------------------------- world building */
  const W = {buildings: [], pets: [], decor: [], visitors: [], bots: [], drones: [], shuttle: null, ship: null,
             station: null, resident: null, lift: null, deck: null, markers: []};
  const px2x = px => (px - (S.world ? S.world.w : 812) / 2) * U;
  const homePlot = () => (S.world && S.world.home_plot) ?? 7;
  const PLOTS = 15;

  /** Where a plot sits on the town map: its door position, which way it faces, its ring and angle. */
  function plotPlace(plot) {
    const hp = homePlot();
    if (plot === hp) return {pos: new T.Vector3(0, 0, HOME_DOOR_Z), rot: 0, ring: 1, phi: 0, home: true};
    const outer = plot >= PLOTS, i = plot % PLOTS;
    if (outer && i === hp) return mk(ringR(2, 0) + 3.6, 0, 2);
    const side = i < hp ? -1 : 1, k = side < 0 ? hp - 1 - i : i - hp - 1;
    const n = Math.max(hp, PLOTS - hp - 1);
    const start = outer ? 0.42 : 0.5, end = Math.PI - (outer ? 0.12 : 0.2);
    const step = (end - start) / (n - 1 + (outer ? 0.5 : 0));
    const phi = side * (start + (k + (outer ? 0.5 : 0)) * step + (hash(plot, 2) - .5) * step * .3);
    return mk(ringR(outer ? 2 : 1, phi) + 3.6 + (hash(plot, 1) - .3) * 3, phi, outer ? 2 : 1);
    function mk(r, phi, ring) { return {pos: new T.Vector3(Math.sin(phi) * r, 0, Math.cos(phi) * r), rot: phi + Math.PI, ring, phi}; }
  }
  const forwardOf = rot => new T.Vector3(Math.sin(rot), 0, Math.cos(rot));
  const sideOf = rot => new T.Vector3(Math.cos(rot), 0, -Math.sin(rot));
  const approachOf = (pl, off = 0) => pl.pos.clone().addScaledVector(forwardOf(pl.rot), 1.1).addScaledVector(sideOf(pl.rot), off);
  function connectorAngles() {          // roads between the rings run through gaps between inner buildings
    const hp = homePlot(), a = plotPlace(Math.max(0, hp - 4)).phi, b = plotPlace(Math.max(0, hp - 5)).phi;
    const c = plotPlace(Math.min(PLOTS - 1, hp + 4)).phi, d = plotPlace(Math.min(PLOTS - 1, hp + 5)).phi;
    return [0, Math.PI, (a + b) / 2, (c + d) / 2];
  }
  /** The ring roads wander in and out a little so the town doesn't look drawn with a compass. */
  const ringR = (ring, phi = 0) => (ring === 1 ? RING1 : RING2) *
    (1 + 0.07 * Math.sin(2 * phi + 1.3 * ring) + 0.045 * Math.sin(3 * phi + 0.7) - (ring === 1 ? 0.07 * Math.sin(1.3) + 0.045 * Math.sin(0.7) : 0));
  const ringPt = (ring, phi) => new T.Vector3(Math.sin(phi) * ringR(ring, phi), 0, Math.cos(phi) * ringR(ring, phi));
  function arcTo(ring, a, b, out) {
    const d = wrapAng(b - a), n = Math.max(1, Math.ceil(Math.abs(d) / 0.1));
    for (let i = 1; i <= n; i++) out.push(ringPt(ring, a + d * i / n));
  }
  /** A walk along the roads from any point to the spot in front of a door. */
  function route(from, pl, off = 0) {
    const pts = [], r = Math.hypot(from.x, from.z), fphi = Math.atan2(from.x, from.z);
    let ring, phi;
    if (r < ringR(1, fphi) - 2) { ring = 1; phi = 0; pts.push(ringPt(1, 0)); }       // the plaza: out along the Home road
    else { ring = r < (ringR(1, fphi) + ringR(2, fphi)) / 2 ? 1 : 2; phi = fphi; pts.push(ringPt(ring, phi)); }
    const tRing = pl.home ? 1 : pl.ring, tPhi = pl.home ? 0 : pl.phi;
    if (ring !== tRing) {
      const c = connectorAngles().reduce((best, a) => {
        const cost = Math.abs(wrapAng(a - phi)) + Math.abs(wrapAng(tPhi - a));
        return !best || cost < best[1] ? [a, cost] : best;
      }, null)[0];
      arcTo(ring, phi, c, pts); pts.push(ringPt(tRing, c)); phi = c;
    }
    arcTo(tRing, phi, tPhi, pts);
    pts.push(approachOf(pl, off));
    return pts;
  }
  const placeOfBuilding = id => { const b = id && bldOf(id); return b ? plotPlace(b.plot) : plotPlace(homePlot()); };
  const nearestBuildingByPx = (px, feet) => {
    let best = null;
    for (const b of (S.world ? S.world.buildings : [])) {
      if (!b.id) continue;
      const d = Math.abs(b.door_x - px) + (feet != null && b.feet_y !== feet ? 1e4 : 0);
      if (!best || d < best[1]) best = [b, d];
    }
    return best ? best[0] : null;
  };

  function disposeGroup(g) {
    g.traverse(o => { if (o.geometry && o.geometry !== starGeo) o.geometry.dispose();
      if (o.material && o.material !== voxMat) for (const m of [].concat(o.material)) { if (m.map && m.map !== _glow) m.map.dispose(); m.dispose(); } });
  }

  function roadStrip(a, b, width, mat) {
    const len = a.distanceTo(b); if (len < 0.05) return null;
    const m = new T.Mesh(new T.PlaneGeometry(width, len), mat);
    m.rotation.x = -Math.PI / 2;
    const mid = a.clone().add(b).multiplyScalar(.5);
    m.position.set(mid.x, 0.03, mid.z);
    m.rotation.z = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI;   // lay it along a→b
    m.receiveShadow = true;
    return m;
  }

  function buildWorld(w) {
    if (W.resident) for (const o of [W.resident, W.resident.userData.shadow, W.resident.userData.emoteSprite]) { if (o.parent) o.parent.remove(o); disposeGroup(o); }
    outside.remove(worldGroup); disposeGroup(worldGroup);
    for (const m of [...mixers]) mixers.delete(m);
    worldGroup = new T.Group(); outside.add(worldGroup);
    for (const k of Object.keys(W)) W[k] = Array.isArray(W[k]) ? [] : null;
    const pal = w.palette, bg = w.background;
    const skyTop = averageRows(bg, pal, 0, 30), skyLow = averageRows(bg, pal, 90, 135);
    const groundCol = averageRows(bg, pal, 145, 182), walkCol = averageRows(bg, pal, 187, 196);
    S.skyTop = skyTop; S.skyLow = skyLow;
    outside.background = skyTop.clone();
    outside.fog = new T.FogExp2(skyLow.clone(), low ? 0.006 : 0.005);
    hemi.color.copy(skyLow).lerp(new T.Color(0xffffff), .45); hemi.groundColor.copy(groundCol);

    // panorama: the old backdrop's skyline, wrapped around the town at a distance
    const cut = bg.slice(0, 140), pc = pixelCanvas(cut, pal);
    { const g = pc.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 10);   // the top edge melts into the real sky
      gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.globalCompositeOperation = "destination-out"; g.fillStyle = gr; g.fillRect(0, 0, pc.width, 10); }
    const ptex = pixelTexture(pc); ptex.wrapS = T.RepeatWrapping; ptex.repeat.set(2, 1);
    const R0 = 140, ph = R0 * 2 * Math.PI / 2 * (140 / w.w);
    panorama = new T.Mesh(new T.CylinderGeometry(R0, R0, ph, 96, 1, true),
                          new T.MeshBasicMaterial({map: ptex, side: T.BackSide, fog: false, transparent: true}));
    panorama.position.y = ph / 2 - 3;
    worldGroup.add(panorama);
    // roads: two ring roads, the Home road, connectors between the rings, and a short drive to every door
    const outerUsed = w.buildings.some(b => b.plot >= PLOTS);
    const strips = [[new T.Vector3(0, 0, HOME_DOOR_Z + 0.5), ringPt(1, 0)]];
    if (outerUsed) for (const c of connectorAngles()) strips.push([ringPt(1, c), ringPt(2, c)]);
    for (const b of w.buildings) {
      if (b.plot === w.home_plot) continue;
      const pl = plotPlace(b.plot);
      strips.push([ringPt(pl.ring, pl.phi), approachOf(pl).addScaledVector(forwardOf(pl.rot), -0.6)]);
    }
    // the land itself: terrain, plants, rocks, lamps and life, different for every world and season
    const places = w.buildings.map(b => plotPlace(b.plot).pos);
    W.scenery = buildScenery(T, {world: w.world_type || "moon", season: (w.season && w.season.id) || "summer", low, ringR,
      rings: outerUsed ? [1, 2] : [1], buildings: places, plazaR: 7.5, townR: (outerUsed ? ringR(2, 0) : ringR(1, 0)) + 7,
      homeRoad: strips, glowSprite});
    worldGroup.add(W.scenery.group);
    outside.fog.density = low ? W.scenery.fog * 1.2 : W.scenery.fog;
    S.fogBase = outside.fog.density;
    const roadMat = new T.MeshLambertMaterial({color: W.scenery.roadColor});
    const plaza = new T.Mesh(new T.CircleGeometry(7.5, 48), new T.MeshLambertMaterial({color: W.scenery.curbColor}));
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.025; plaza.receiveShadow = true; worldGroup.add(plaza);
    const plazaRing = new T.Mesh(new T.RingGeometry(5.2, 5.6, 48), new T.MeshLambertMaterial({color: W.scenery.roadColor}));
    plazaRing.rotation.x = -Math.PI / 2; plazaRing.position.y = 0.03; worldGroup.add(plazaRing);
    for (const ring of outerUsed ? [1, 2] : [1]) {
      const N = 240, pos = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const a = i / N * TAU, rr = ringR(ring, a);
        for (const o of [-ROAD_W / 2, ROAD_W / 2]) pos.push(Math.sin(a) * (rr + o), 0, Math.cos(a) * (rr + o));
        if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const m = new T.Mesh(geo, new T.MeshLambertMaterial({color: W.scenery.roadColor, side: T.DoubleSide}));
      m.position.y = 0.03; m.receiveShadow = true; worldGroup.add(m);
      const rb = ringR(ring, 0);
      for (let a = 0; a < TAU; a += 7 / rb) {                // glowing lane dashes
        const d = new T.Mesh(new T.BoxGeometry(0.5, 0.02, 0.08), new T.MeshBasicMaterial({color: 0x5ef2ff, transparent: true}));
        d.position.copy(ringPt(ring, a)).setY(0.045); d.rotation.y = a + Math.PI / 2;
        worldGroup.add(d); W.markers.push(d);
      }
    }
    for (const [a, b] of strips) { const m = roadStrip(a, b, a.y === 0 && strips[0][0] === a ? ROAD_W : 1.6, roadMat); if (m) worldGroup.add(m); }

    // buildings and empty plots, each facing the plaza
    for (const b of w.buildings) {
      const pl = plotPlace(b.plot);
      const slot = new T.Group();
      slot.userData.b = b; slot.userData.place = pl;
      const empty = !b.id;
      const mesh = voxMesh(b.sprite, empty ? {depth: 4, min: 1, slope: 1} : {depth: BUILD_DEPTH, min: 5, slope: 3});
      const v = mesh.userData.vox;
      const doorPx = b.door ? [b.door[0] + b.door[2] / 2, b.door[1] + b.door[3] - 1] : [b.w / 2, b.h - 1];
      const doorFrontLocal = v.depthAt(doorPx[0], doorPx[1]) / 2;
      mesh.position.set((b.w / 2 - doorPx[0]) * U, 0, -doorFrontLocal);
      slot.position.copy(pl.pos);
      slot.rotation.y = pl.rot;
      slot.add(mesh);
      {                           // a paved pad so the building sits on the ground
        const pad = new T.Mesh(new T.BoxGeometry(b.w * U + (empty ? .4 : 1.2), .12, (empty ? 4 : BUILD_DEPTH) * U + (empty ? .4 : 1.6)),
                               new T.MeshLambertMaterial({color: W.scenery.curbColor}));
        pad.position.set(mesh.position.x, .06, mesh.position.z - (empty ? 0 : .3)); pad.receiveShadow = true;
        slot.add(pad);
      }
      if (b.id && b.door) {       // the airlock: a dark gap that slides open
        const gap = new T.Mesh(new T.PlaneGeometry(b.door[2] * U, b.door[3] * U), new T.MeshBasicMaterial({color: 0x07080f}));
        gap.position.set(0, (b.h - b.door[1] - b.door[3]) * U + b.door[3] * U / 2, 0.012);
        gap.scale.x = 0.001; gap.userData.placeholder = true;
        slot.add(gap); slot.userData.gap = gap;
      }
      const glows = [];
      for (const [i, wn] of (b.windows || []).entries()) {   // windows that light up at night
        const g = new T.Mesh(new T.PlaneGeometry(wn[2] * U, wn[3] * U),
                             new T.MeshBasicMaterial({color: 0xfff3c4, transparent: true, opacity: .95}));
        const cx = wn[0] + wn[2] / 2, cy = wn[1] + wn[3] / 2;
        g.position.set((cx - b.w / 2) * U + mesh.position.x, (b.h - cy) * U, mesh.position.z + v.depthAt(cx, cy) / 2 + 0.01);
        g.userData.placeholder = true; g.userData.i = i;
        slot.add(g); glows.push(g);
      }
      slot.userData.glows = glows;
      if (b.beacon && (b.roof_light || b.plot % 3 === 0) && b.variant === "open") {
        const col = new T.Color((w.roof_lights || {})[b.roof_light] || "#ff5d73");
        const s = glowSprite(col, 0.9);
        s.position.set((b.beacon[0] - b.w / 2) * U + mesh.position.x, (b.h - b.beacon[1]) * U + 0.15, mesh.position.z);
        slot.add(s); slot.userData.beacon = s; slot.userData.beaconFast = !!b.roof_light;
      }
      slot.userData.height = b.h * U;
      worldGroup.add(slot);
      W.buildings.push(slot);
      if (b.id && (b.variant === "open" || b.variant === "closed")) {
        useModel(slot, "buildings", b.id, (obj, sl) => {
          sl.userData.glows = []; sl.userData.gap = null;
          if (sl.userData.beacon) sl.remove(sl.userData.beacon);
          sl.userData.beaconMats = materialsNamed(obj, "beacon");
          sl.userData.windowMats = materialsNamed(obj, "window_glow");
          sl.userData.doorNode = findNode(obj, "door");
          if (b.paint && PAINT_SHADES[b.paint]) {
            const [dk, lt] = PAINT_SHADES[b.paint];
            for (const m of materialsNamed(obj, "paint")) m.color.set(m.name.toLowerCase().includes("dark") ? pal[dk] : pal[lt]);
          }
          if (b.roof_light) for (const m of sl.userData.beaconMats) m.emissive && m.emissive.set((w.roof_lights || {})[b.roof_light]);
          const box = new T.Box3().setFromObject(obj); sl.userData.height = box.max.y;
          if (sl.userData.mixer) playClip(sl, "idle");
        });
      }
    }

    // outdoor decor around the plaza
    (w.decor || []).forEach((d, i) => {
      const slot = new T.Group(), side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
      const a = side * (0.75 + k * 0.32), r = 5.6 + (k % 2) * 0.9;
      slot.add(voxMesh(d.sprite, {depth: 4, min: 2, slope: 1}));
      slot.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
      slot.rotation.y = a;
      worldGroup.add(slot); W.decor.push(slot);
      useModel(slot, "decor", d.name);
    });
    // visitors wait outside the building they came to see
    for (const v of w.visitors || []) {
      const b = nearestBuildingByPx(v.x - 10, v.y + 15);
      const pl = b ? plotPlace(b.plot) : plotPlace(homePlot());
      const slot = new T.Group();
      slot.add(voxMesh(v.sprite, {depth: 6, min: 2, slope: 1}));
      slot.position.copy(approachOf(pl, 1.5)).addScaledVector(forwardOf(pl.rot), 0.6);
      slot.userData.base = slot.position.clone();
      worldGroup.add(slot); W.visitors.push(slot);
      useModel(slot, "visitors", v.id, (o, sl) => playClip(sl, "idle"));
    }
    // pets walk the roads between the Pet Shop and wherever their job is
    const oldPets = S.petPos || {};
    S.petPos = {};
    (w.pets || []).forEach((p, idx) => {
      const slot = new T.Group();
      const frames = p.frames.map(f => voxMesh(f, {depth: 6, min: 2, slope: 1}));
      frames.forEach((m, i) => { m.visible = i === 0; slot.add(m); });
      const off = (idx - ((w.pets.length - 1) / 2)) * 0.9;
      const homeB = nearestBuildingByPx(p.x + 20 - idx * 8, p.y + 12);
      const goalB = p.target_x != null ? nearestBuildingByPx(p.target_x, null) : homeB;
      const goalPl = goalB ? plotPlace(goalB.plot) : plotPlace(homePlot());
      const start = oldPets[p.id] ? oldPets[p.id].clone() : approachOf(homeB ? plotPlace(homeB.plot) : plotPlace(homePlot()), off);
      slot.userData.p = p; slot.userData.frames = frames; slot.userData.pos = start;
      slot.userData.path = start.distanceTo(approachOf(goalPl, off)) > 0.3 ? route(start, goalPl, off) : [];
      slot.position.copy(start);
      const zz = glowSprite(0xa7b0d3, .35); zz.visible = false; slot.add(zz); slot.userData.zz = zz;
      const sick = glowSprite(0xff5d73, .5); sick.visible = false; slot.add(sick); slot.userData.sick = sick;
      worldGroup.add(slot); W.pets.push(slot);
      useModel(slot, "pets", p.species, (o, sl) => playClip(sl, "idle"));
    });
    // traffic
    const tr = w.traffic || {};
    for (let i = 0; i < (tr.bots || 0); i++) {
      const g = new T.Group();
      const body = new T.Mesh(new T.BoxGeometry(0.6, 0.35, 0.45), new T.MeshLambertMaterial({color: 0xa7b0d3}));
      body.position.y = 0.3; body.castShadow = !low; g.add(body);
      const eye = new T.Mesh(new T.BoxGeometry(0.1, 0.1, 0.46), new T.MeshBasicMaterial({color: 0x4fe0a5}));
      eye.position.set(0.25, 0.35, 0); g.add(eye); g.userData.eye = eye;
      const ant = glowSprite(0xffd86b, .25); ant.position.set(0, 0.75, 0); g.add(ant);
      worldGroup.add(g); W.bots.push(g);
    }
    for (let i = 0; i < (tr.drones || 0); i++) {
      const g = new T.Group();
      const body = new T.Mesh(new T.BoxGeometry(0.5, 0.12, 0.5), new T.MeshLambertMaterial({color: 0x6b7399}));
      g.add(body);
      const core = new T.Mesh(new T.BoxGeometry(0.22, 0.18, 0.22), new T.MeshBasicMaterial({color: 0x5ef2ff}));
      core.position.y = -0.12; g.add(core);
      const box = new T.Mesh(new T.BoxGeometry(0.25, 0.2, 0.25), new T.MeshLambertMaterial({color: 0x8f6a4c}));
      box.position.y = -0.32; g.add(box); g.userData.box = box;
      worldGroup.add(g); W.drones.push(g);
    }
    if (tr.shuttle) {
      const g = new T.Group();
      g.add(placeholder(new T.Mesh(new T.BoxGeometry(5, 1.2, 1.8), new T.MeshLambertMaterial({color: 0xa7b0d3}))));
      const e = glowSprite(0xff9f43, 2.2); e.position.x = -2.8; g.add(e);
      worldGroup.add(g); W.shuttle = g;
      useModel(g, "props", "shuttle");
    }
    if (w.trader_ship) {
      const g = new T.Group(); g.add(voxMesh(w.trader_ship, {depth: 10, min: 3, slope: 2}));
      g.scale.setScalar(2); g.visible = false;
      worldGroup.add(g); W.ship = g;
      useModel(g, "props", "trader_ship");
    }
    if (w.station) {
      const g = new T.Group(); g.add(voxMesh(w.station.sprite, {depth: 8, min: 2, slope: 2}));
      g.scale.setScalar(4);
      g.userData.base = new T.Vector3(px2x(w.station.x), 38, -60);
      worldGroup.add(g); W.station = g;
      useModel(g, "props", "station");
    }
    buildResident(w);
    buildEvents();
    S.built = true;
  }

  /* ---------------------------------------------------------------- the resident */
  function buildResident(w) {
    const slot = new T.Group();
    const frames = w.resident.frames.map(f => voxMesh(f, {depth: 6, min: 2, slope: 1}));
    frames.forEach((m, i) => { m.visible = i === 0; slot.add(m); });
    slot.userData.frames = frames;
    slot.userData.height = 1.6;
    const shadow = new T.Mesh(new T.CircleGeometry(0.4, 20), new T.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: .35, depthWrite: false}));
    shadow.rotation.x = -Math.PI / 2; shadow.userData.keep = true;
    slot.userData.shadow = shadow;
    const acc = accessoryMesh(w.resident.accessory);
    if (acc) { acc.userData.placeholder = true; slot.add(acc); slot.userData.acc = acc; }
    const em = new T.Sprite(new T.SpriteMaterial({transparent: true, depthTest: false}));
    em.scale.set(0.7, 0.7, 1); em.visible = false; em.renderOrder = 10;
    slot.userData.emoteSprite = em;
    W.resident = slot;
    const form = w.resident.form || "star_spirit";
    const id = modelUrl("resident", form) ? form : "resident";
    useModel(slot, "resident", id, (obj, sl) => {
      const look = S.pal;
      for (const [name, key] of [["primary", "1"], ["secondary", "2"], ["accent", "3"]])
        for (const m of materialsNamed(obj, name)) if (look[key]) m.color.set(look[key]);
      sl.userData.frames = null;
      const box = new T.Box3().setFromObject(obj); sl.userData.height = box.max.y;
      const head = findNode(obj, "attach_head");
      if (w.resident.accessory) {
        const url = modelUrl("accessories", w.resident.accessory);
        const holder = head || obj;
        if (url) loadModel(url).then(g => { const a = cloneSkinned(g.scene); if (!head) a.position.y = sl.userData.height; holder.add(a); });
        else { const a = accessoryMesh(w.resident.accessory); if (a) { if (!head) a.position.y += sl.userData.height - 1.6; holder.add(a); } }
      }
      playClip(sl, "idle");
    });
    // rebuild emote textures
    S.emoteTex = {};
    for (const k in w.emotes || {}) S.emoteTex[k] = pixelTexture(pixelCanvas(w.emotes[k], w.palette, 1));
  }

  function accessoryMesh(kind) {
    if (!kind) return null;
    const g = new T.Group(), M = c => new T.MeshLambertMaterial({color: c}), top = 1.62;
    if (kind === "crown") {
      const ring = new T.Mesh(new T.CylinderGeometry(.3, .3, .12, 6, 1, true), new T.MeshLambertMaterial({color: 0xffd86b, side: T.DoubleSide}));
      ring.position.y = top; g.add(ring);
      for (let i = 0; i < 3; i++) { const s = new T.Mesh(new T.ConeGeometry(.07, .18, 4), M(0xffd86b));
        s.position.set(Math.cos(i * 2.1) * .27, top + .14, Math.sin(i * 2.1) * .27); g.add(s); }
    } else if (kind === "beanie") {
      const b = new T.Mesh(new T.SphereGeometry(.34, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0xff5d73)); b.position.y = top - .12; g.add(b);
      const p = new T.Mesh(new T.SphereGeometry(.09, 8, 6), M(0xeef1ff)); p.position.y = top + .24; g.add(p);
    } else if (kind === "antenna_cap") {
      const c = new T.Mesh(new T.CylinderGeometry(.33, .33, .1, 16), M(0xff5d73)); c.position.y = top - .05; g.add(c);
      const a = new T.Mesh(new T.CylinderGeometry(.02, .02, .4, 6), M(0xa7b0d3)); a.position.y = top + .2; g.add(a);
      const l = glowSprite(0xff5d73, .3); l.position.y = top + .42; g.add(l); g.userData.blink = l;
    } else if (kind === "bubble_helmet") {
      const h = new T.Mesh(new T.SphereGeometry(.62, 20, 14), new T.MeshLambertMaterial({color: 0x5ef2ff, transparent: true, opacity: .22, depthWrite: false}));
      h.position.y = 1.05; g.add(h);
    } else if (kind === "scarf") {
      const s = new T.Mesh(new T.TorusGeometry(.3, .07, 8, 16), M(0x4fe0a5)); s.rotation.x = Math.PI / 2; s.position.y = .65; g.add(s);
      const t = new T.Mesh(new T.BoxGeometry(.12, .4, .06), M(0x4fe0a5)); t.position.set(.2, .45, .25); g.add(t);
    } else if (kind === "comet_trail") {
      g.userData.trail = [];
      for (let i = 0; i < 9; i++) { const s = glowSprite(i % 2 ? 0xff4fd8 : 0x5ef2ff, .25 - i * .02, 1 - i / 9); g.add(s); g.userData.trail.push(s); }
    } else return null;
    return g;
  }

  /* ---------------------------------------------------------------- space weather */
  const E = {};
  function buildEvents() {
    for (const k in E) { if (E[k] && E[k].parent) { E[k].parent.remove(E[k]); disposeGroup(E[k]); } }
    // aurora curtains (solar storm)
    const au = new T.Group();
    for (let band = 0; band < 3; band++) {
      const geo = new T.PlaneGeometry(260, 22, 128, 1);
      const mat = new T.ShaderMaterial({
        uniforms: {time: {value: 0}, col: {value: new T.Color(band === 1 ? 0xff4fd8 : 0x4fe0a5)}, band: {value: band}},
        vertexShader: `uniform float time; uniform float band; varying vec2 vUv;
          void main(){ vUv = uv; vec3 p = position; p.z += sin(p.x * 0.05 + time * 0.0011 + band) * 8.0;
            p.y += sin(p.x * 0.11 + time * 0.002) * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
        fragmentShader: `uniform vec3 col; uniform float time; varying vec2 vUv;
          void main(){ float a = smoothstep(0.0, 0.6, vUv.y) * (1.0 - vUv.y) * (0.6 + 0.4 * sin(vUv.x * 60.0 + time * 0.003));
            gl_FragColor = vec4(col, a * 0.55); }`,
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false,
      });
      const m = new T.Mesh(geo, mat); m.position.set(0, 24 + band * 8, -75 + band * 6); au.add(m);
    }
    E.aurora = au;
    // meteors
    const me = new T.Group();
    for (let i = 0; i < 7; i++) {
      const s = new T.Mesh(new T.BoxGeometry(6, .12, .12), new T.MeshBasicMaterial({color: 0xfff3c4, transparent: true, fog: false}));
      s.rotation.z = -0.45; me.add(s);
    }
    E.meteors = me;
    // stardust and dust storm particles
    const mk = (n, color, size) => {
      const g = new T.BufferGeometry(), p = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - .5) * 60; p[i * 3 + 1] = Math.random() * 18; p[i * 3 + 2] = (Math.random() - .5) * 30; }
      g.setAttribute("position", new T.BufferAttribute(p, 3));
      return new T.Points(g, new T.PointsMaterial({color, size, transparent: true, opacity: .85, depthWrite: false, blending: T.AdditiveBlending}));
    };
    E.stardust = mk(low ? 250 : 500, 0xffd86b, .12);
    E.dust = mk(low ? 400 : 900, 0x8f6a4c, .18); E.dust.material.blending = T.NormalBlending;
    // comet
    const co = new T.Group();
    const head = glowSprite(0xffffff, 3); co.add(head);
    for (let i = 1; i < 30; i++) { const s = glowSprite(i % 3 ? 0xbff9ff : 0x5ef2ff, 2.4 - i * .06, (1 - i / 30) * .6); s.position.set(-i * 1.4, -i * .45, 0); co.add(s); }
    E.comet = co;
    for (const k in E) { E[k].visible = false; outside.add(E[k]); }
  }

  /* ---------------------------------------------------------------- rooms */
  function buildRoom(id) {
    const r = rooms[id];
    while (roomContent.children.length) { const c = roomContent.children[0]; roomContent.remove(c); disposeGroup(c); }
    if (!r) return;
    room.background = new T.Color(0x05060d);
    roomContent.add(new T.HemisphereLight(0xfff3e0, 0x30304a, 1.5));
    const key = new T.DirectionalLight(0xffffff, 1.0); key.position.set(3, 8, 6); roomContent.add(key);
    const g = new T.Group(); roomContent.add(g);
    r.three = {group: g};
    // the old room art becomes a diorama: back wall above the floor line, floor below it
    const can = pixelCanvas(r.background, r.palette); r.canvas = can; r.base = document.createElement("canvas");
    r.base.width = can.width; r.base.height = can.height; r.base.getContext("2d").drawImage(can, 0, 0);
    const tex = pixelTexture(can); r.tex = tex;
    const wallH = r.feet_y * U, floorD = (r.h - r.feet_y) * U * 3.2, wid = r.w * U;
    const wall = new T.Mesh(new T.PlaneGeometry(wid, wallH), new T.MeshLambertMaterial({map: tex}));
    const wu = wall.geometry.attributes.uv;
    for (let i = 0; i < wu.count; i++) wu.setY(i, wu.getY(i) === 1 ? 1 : 1 - r.feet_y / r.h);
    wall.position.set(0, wallH / 2, 0); wall.userData.placeholder = true;
    const floor = new T.Mesh(new T.PlaneGeometry(wid, floorD), new T.MeshLambertMaterial({map: tex}));
    const fu = floor.geometry.attributes.uv;
    for (let i = 0; i < fu.count; i++) fu.setY(i, fu.getY(i) === 1 ? 1 - r.feet_y / r.h : 0);
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, floorD / 2); floor.userData.placeholder = true;
    const sideM = new T.MeshLambertMaterial({color: averageRows(r.background, r.palette, 0, r.feet_y)});
    const left = new T.Mesh(new T.PlaneGeometry(floorD, wallH), sideM); left.rotation.y = Math.PI / 2; left.position.set(-wid / 2, wallH / 2, floorD / 2);
    const right = new T.Mesh(new T.PlaneGeometry(floorD, wallH), sideM); right.rotation.y = -Math.PI / 2; right.position.set(wid / 2, wallH / 2, floorD / 2);
    left.userData.placeholder = right.userData.placeholder = true;
    g.add(wall, floor, left, right);
    r.three.spots = {};
    r.three.door = null;
    r.three.walkZ = 0.9;
    useModel(g, "rooms", id, (obj) => {
      obj.traverse(o => { const n = (o.name || "").toLowerCase();
        if (n.startsWith("spot_")) r.three.spots[n.slice(5)] = o.getWorldPosition(new T.Vector3());
        if (n === "door") r.three.door = o.getWorldPosition(new T.Vector3()); });
    });
  }
  function roomPos(r, px) {
    const sp = r.three && Object.entries(r.three.spots).find(([n]) => r.spots[n] && r.spots[n].x === px);
    if (sp) return sp[1].clone();
    if (r.three && r.three.door && px === r.door_x) return r.three.door.clone();
    return new T.Vector3((px - r.w / 2) * U, 0, r.three ? r.three.walkZ : 0.9);
  }
  const roomParticles = [];
  function spawnRoomFx(r, t) {
    if (roomParticles.length > 40) return;
    const make = (color, pos, vel, life, size = .14) => {
      const s = glowSprite(color, size); s.position.copy(pos); room.add(s);
      roomParticles.push({s, vel, born: t, life});
    };
    if (S.listening && t - (r.lastFx || 0) > 500) {
      r.lastFx = t;
      const p = resident3.position.clone().add(new T.Vector3((Math.random() - .5) * .8, 1.6, 0));
      make(Math.random() < .5 ? 0x5ef2ff : 0xff4fd8, p, new T.Vector3((Math.random() - .5) * .2, .5, 0), 2000, .2);
      return;
    }
    const sp = R.activeSpot && r.spots[R.activeSpot]; if (!sp) return;
    const doing = R.activeSpot === (R.action ? r.actions[R.action] : null);
    if (t - (r.lastFx || 0) < (doing ? 450 : 1400)) return;
    r.lastFx = t;
    const base = roomPos(r, sp.x).add(new T.Vector3((Math.random() - .5) * 1.4, (r.feet_y - sp.top) * U * .7, -.2));
    const fx = doing ? sp.fx : "sparkle";
    if (fx === "notes") make(0xff4fd8, base, new T.Vector3(0, .45, 0), 2200, .2);
    else if (fx === "zzz") make(0xa7b0d3, base, new T.Vector3(.1, .3, 0), 2600, .22);
    else if (fx === "drops") make(0x5ef2ff, base, new T.Vector3(0, -.8, 0), 900, .12);
    else if (fx === "paint") make([0xff4fd8, 0xffd86b, 0x4fe0a5, 0xa184ff][Math.floor(Math.random() * 4)], base, new T.Vector3(0, -.1, 0), 1500, .12);
    else if (fx === "type" || fx === "write") make(0xffffff, base, new T.Vector3(0, 0, 0), 500, .08);
    else make(0xfff3c4, base, new T.Vector3(0, .12, 0), 1100, .16);
  }
  function roomCanvasLife(r, t) {     // blinking lights, the room's mood and the airlock in the old art
    if (!r.canvas || t - (r.lastPaint || 0) < 100) return;
    r.lastPaint = t;
    const g = r.canvas.getContext("2d");
    g.clearRect(0, 0, r.w, r.h); g.drawImage(r.base, 0, 0);
    for (const l of r.lights || []) if (Math.floor(t / Math.max(100, l[5])) % 2 === 0) { g.fillStyle = r.palette[l[4]] || "#fff"; g.fillRect(l[0], l[1], l[2], l[3]); }
    if (r.tint && r.tint.length === 4) { g.fillStyle = `rgba(${r.tint[0]},${r.tint[1]},${r.tint[2]},${r.tint[3] / 255})`; g.fillRect(0, 0, r.w, r.h); }
    if (S.world && S.world.night) { g.fillStyle = "rgba(5,6,20,.12)"; g.fillRect(0, 0, r.w, r.h); }
    const nearDoor = Math.abs(R.ix - r.door_x) < 9, justIn = R.phase === "INSIDE" && now() - R.phaseStart < 600;
    if (nearDoor && (justIn || R.phase === "LEAVE")) { g.fillStyle = "#07080f"; g.fillRect(4, 89, 19, 31); }
    r.tex.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- the resident in either scene */
  let resident3 = new T.Group();
  function placeResidentIn(scene) {
    if (!W.resident) return;
    if (W.resident.parent !== scene) { scene.add(W.resident); scene.add(W.resident.userData.shadow); scene.add(W.resident.userData.emoteSprite); }
    resident3 = W.resident;
  }

  /* ---------------------------------------------------------------- movement (ported from the 2D viewer) */
  const aliasOf = id => (S.world && S.world.aliases && S.world.aliases[id]) || id;
  const bldOf = id => id ? (S.world ? S.world.buildings.find(b => b.id === aliasOf(id)) : null) : null;
  const slotOf = id => { const real = aliasOf(id); return W.buildings.find(s => s.userData.b.id === real); };
  function standAt(id) { R.pos = placeOfBuilding(id).pos.clone(); R.doorId = id; R.path = null; }

  function needRoom(id) {
    const have = rooms[id], want = wanted[id];
    if ((!have || (want && have.version !== want)) && !asked.has(id)) { asked.add(id); api.onNeedRoom && api.onNeedRoom(id); }
  }
  function retarget() {
    const r = rooms[R.roomId]; if (!r) return;
    const spot = (R.action && r.actions[R.action]) || (r.idle || [])[0] || Object.keys(r.spots || {})[0];
    R.activeSpot = spot;
    R.itarget = spot && r.spots[spot] ? r.spots[spot].x : r.w / 2;
    if (R.ix < 0) R.ix = r.door_x;
    R.nextWander = now() + (R.action === "sleep" ? 1e12 : 25000 + Math.random() * 8000);
  }
  function wander() {
    const r = rooms[R.roomId]; if (!r) return;
    const choices = (r.idle || []).filter(s => s !== R.activeSpot && r.spots[s]);
    if (!choices.length) return;
    R.activeSpot = choices[Math.floor(Math.random() * choices.length)];
    R.itarget = r.spots[R.activeSpot].x;
    R.nextWander = now() + 9000 + Math.random() * 8000;
  }
  function arrive(id, atSpot) {
    R.roomId = id; R.phase = "INSIDE"; R.phaseStart = now();
    const r = rooms[id];
    R.ix = r ? r.door_x : -1;
    retarget();
    if (atSpot && R.itarget >= 0) R.ix = R.itarget;
    needRoom(id);
    if (api.follow && !S.away) { if (r) switchView(true); else autoEnter = true; }
    api.onViewChanged && api.onViewChanged();
  }
  function switchView(toInside) {
    if (inside === toInside) return;
    fade.style.transition = "none"; fade.style.opacity = "1";
    requestAnimationFrame(() => { fade.style.transition = "opacity .35s"; fade.style.opacity = "0"; });
    inside = toInside;
    for (const p of roomParticles.splice(0)) room.remove(p.s);
    if (inside) { buildRoom(R.roomId); placeResidentIn(room); camReady = false; }
    else { placeResidentIn(outside); camReady = false; }
    label.style.display = inside ? "" : "none";
    if (inside && rooms[R.roomId]) label.textContent = rooms[R.roomId].name;
    api.onViewChanged && api.onViewChanged();
  }

  function step(dtf, t) {      // dtf: how many 60 fps frames passed
    const w = S.world; if (!w || !R.pos) return;
    if (R.phase === "OUT_WALK") {
      if (!R.path && R.destId && !S.away) R.path = route(R.pos, placeOfBuilding(R.destId));
      let budget = 0.06 * dtf;                    // about 3.6 m/s
      while (R.path && R.path.length && budget > 0) {
        const tgt = R.path[0], d = R.pos.distanceTo(tgt);
        if (d <= budget) { R.pos.copy(tgt); R.path.shift(); budget -= d; continue; }
        const dir = tgt.clone().sub(R.pos).normalize();
        R.heading = Math.atan2(dir.x, dir.z);
        R.pos.addScaledVector(dir, budget); budget = 0;
      }
      if (R.path && !R.path.length && R.destId && !S.away) {
        R.path = null; R.doorId = R.destId; R.phase = "ENTER"; R.phaseStart = t;
      }
    } else if (R.phase === "ENTER") {
      if (t - R.phaseStart > 750 && R.destId) { R.pos = placeOfBuilding(R.destId).pos.clone(); arrive(R.destId, false); }
    } else if (R.phase === "INSIDE") {
      const dx = R.itarget - R.ix;
      if (R.ix >= 0 && Math.abs(dx) > 0.5) { R.ix += Math.sign(dx) * Math.min(0.7 * dtf, Math.abs(dx)); R.faceLeft = dx < 0; }
      else if (t > R.nextWander) wander();
    } else if (R.phase === "LEAVE") {
      const dx = R.itarget - R.ix;
      if (inside && Math.abs(dx) > 0.5) { R.ix += Math.sign(dx) * Math.min(0.9 * dtf, Math.abs(dx)); R.faceLeft = dx < 0; }
      else if (!inside || t - R.phaseStart > 400) {
        standAt(R.roomId || R.destId || "home");
        R.roomId = null; R.phase = "EXIT"; R.phaseStart = t;
        if (inside) switchView(false);
        api.onViewChanged && api.onViewChanged();
      }
    } else if (R.phase === "EXIT") {
      if (t - R.phaseStart > 650) {
        R.pos = approachOf(placeOfBuilding(R.doorId)); R.path = null;
        R.phase = "OUT_WALK"; R.phaseStart = t;
      }
    }
  }

  function pickIdle(t) {
    if (t < R.idle.until) return R.idle;
    const pick = [];
    if (S.listening) pick.push("dance", "dance", "dance");
    if (S.hour >= 21 || S.hour < 7 || S.mood === "low") pick.push("doze", "yawn");
    if (["library", "archive", "station"].includes(S.location)) pick.push("read", "read");
    if (S.mood === "happy" || S.mood === "joyful") pick.push("wave", "stretch");
    pick.push("look", "look", "stretch", "none", "none");
    if (S.waveNext) { pick.length = 0; pick.push("wave"); S.waveNext = false; }
    R.idle = {kind: pick[Math.floor(Math.random() * pick.length)], start: t, until: t + 6000 + Math.random() * 6000};
    return R.idle;
  }

  const camYaw = p => Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
  /** Whether moving along `heading` looks like moving left on screen (block models flip like the old sprites). */
  function screenLeft(p, heading) {
    const y = camYaw(p), right = new T.Vector3(Math.cos(y), 0, -Math.sin(y));
    return Math.sin(heading) * right.x + Math.cos(heading) * right.z < 0;
  }
  /* where the resident stands outside, in metres */
  function outsidePos(t) {
    if (R.phase === "ENTER" || R.phase === "EXIT") {
      const pl = placeOfBuilding(R.doorId);
      const p = clamp((t - R.phaseStart) / (R.phase === "ENTER" ? 750 : 650), 0, 1), q = R.phase === "ENTER" ? p : 1 - p;
      return approachOf(pl).lerp(pl.pos, q);
    }
    if ((R.phase === "INSIDE" || R.phase === "LEAVE") && R.roomId) return approachOf(placeOfBuilding(R.roomId));
    return R.pos.clone();
  }

  /* ---------------------------------------------------------------- per-frame life */
  function animateResident(t, dtf) {
    const slot = W.resident; if (!slot) return;
    const w = S.world;
    let visible, pos, walking, facing = 0;
    if (inside) {
      const r = rooms[R.roomId];
      if (!r) { visible = false; }
      else {
        visible = R.ix >= 0 && !S.away;
        pos = roomPos(r, R.ix);
        walking = Math.abs(R.itarget - R.ix) > 0.5;
      }
    } else {
      const noRoom = (R.phase === "INSIDE" || R.phase === "LEAVE") && !rooms[R.roomId];
      visible = !!R.pos && !S.away && !S.inOrbit &&
        (R.phase === "OUT_WALK" || R.phase === "ENTER" || R.phase === "EXIT" || noRoom);
      if (visible) pos = outsidePos(t);
      walking = R.phase === "OUT_WALK" && !!(R.path && R.path.length);
      if (walking) R.faceLeft = screenLeft(pos, R.heading);
      if (R.phase === "ENTER" || R.phase === "EXIT") { const pl = placeOfBuilding(R.doorId); facing = pl.rot + (R.phase === "ENTER" ? Math.PI : 0); }
    }
    slot.visible = !!visible; slot.userData.shadow.visible = !!visible;
    if (!visible) { slot.userData.emoteSprite.visible = false; return; }
    const id = (walking || S.asleep) ? {kind: "none", start: t} : pickIdle(t);
    if (walking || R.phase === "ENTER" || R.phase === "EXIT") { R.idle.until = 0; }
    const k = id.kind, it = t - id.start, floats = w.resident.floats;
    let bob = floats ? Math.sin(t / (k === "doze" ? 900 : 380)) * .12 + .25 : (walking ? Math.abs(Math.sin(t / 160)) * .05 : 0);
    let sx = 0, stretch = 1;
    if (k === "dance") { bob += Math.abs(Math.sin(t / 160)) * .1; sx = Math.sin(t / 320) * .12; }
    if (k === "stretch" && it < 2400) stretch = 1 + .12 * Math.sin(Math.min(1, it / 1200) * Math.PI);
    slot.position.set(pos.x + sx, pos.y + bob, pos.z);
    slot.userData.shadow.position.set(pos.x, pos.y + 0.02, pos.z);
    const enterFade = R.phase === "ENTER" ? 1 - clamp((t - R.phaseStart) / 750, 0, 1) : R.phase === "EXIT" ? clamp((t - R.phaseStart) / 650, 0, 1) : 1;
    const model = slot.userData.model;
    if (model) {               // a real model: turn to face where it's going and play its animation
      let want = camYaw(pos);
      if (inside) want = walking ? (R.faceLeft ? -Math.PI / 2 : Math.PI / 2) : 0;
      else if (walking) want = R.heading;
      else if (facing) want = facing;
      if (k === "look") want += Math.sin(it / 1500) * .8;
      slot.rotation.y += wrapAng(want - slot.rotation.y) * Math.min(1, .15 * dtf);
      slot.scale.setScalar(enterFade < 1 ? .6 + .4 * enterFade : 1);
      playClip(slot, walking || R.phase === "ENTER" || R.phase === "EXIT" ? "walk" : S.asleep ? "sleep" : k);
    } else {                   // the block model: flip like the old sprite, squash for stretches
      const fr = slot.userData.frames || [];
      const fi = floats ? Math.floor(t / 450) % 2 : walking ? Math.floor(t / 160) % 2 : 0;
      fr.forEach((m, i) => m.visible = i === Math.min(fi, fr.length - 1));
      const flip = (walking && R.faceLeft) || (!walking && R.faceLeft && k !== "look" && k !== "dance") ||
        (k === "look" && Math.floor(it / 1500) % 2 === 1) || (k === "dance" && Math.floor(t / 640) % 2 === 1);
      slot.scale.set((flip ? -1 : 1) * (enterFade < 1 ? .6 + .4 * enterFade : 1), stretch * (enterFade < 1 ? .6 + .4 * enterFade : 1), 1);
      slot.rotation.y = inside ? 0 : camYaw(pos);       // block models always turn to face you
      if (k === "read" && !slot.userData.book) {
        const bk = new T.Mesh(new T.BoxGeometry(.5, .35, .08), new T.MeshLambertMaterial({color: 0x5b3fb5}));
        bk.position.set(0, .7, .35); bk.userData.placeholder = true; slot.add(bk); slot.userData.book = bk;
      }
      if (slot.userData.book) slot.userData.book.visible = k === "read";
    }
    const acc = slot.userData.acc;
    if (acc && acc.userData.blink) acc.userData.blink.visible = Math.floor(t / 400) % 2 === 0;
    if (acc && acc.userData.trail) acc.userData.trail.forEach((s, i) => s.position.set(-(i + 1) * .2 * (R.faceLeft ? -1 : 1), .8 + Math.sin(t / 150 + i) * .1, -.1));
    // emote bubble (and little z's while dozing)
    const em = slot.userData.emoteSprite, name = S.emote ? (S.emote === "!" || S.emote === "?" ? S.emote : S.emote) : null;
    const zs = (k === "doze" || k === "yawn" || S.asleep) ? "z" : null;
    const tex = (name && S.emoteTex[name]) || (zs && S.emoteTex.z);
    if (tex && !walking) {
      if (em.material.map !== tex) { em.material.map = tex; em.material.needsUpdate = true; }
      em.visible = true;
      em.position.set(pos.x + .5, pos.y + (slot.userData.height || 1.6) + .55 + (name === "z" || zs ? Math.sin(t / 600) * .08 : 0), pos.z);
    } else em.visible = false;
    if (k === "wave" && it < 3000 && !model) slot.rotation.z = Math.sin(it / 120) * .08; else slot.rotation.z = 0;
  }

  function animateWorld(t, dtf, dt) {
    const w = S.world; if (!w) return;
    const ev = S.event && (S.event.type || S.event);
    const day = S.daylight;                     // 0..1 across the day, null at night
    const night = day === null || day === undefined;
    // sky and light
    const k = night ? 0 : Math.sin(Math.PI * day);
    if (!night) {
      const ang = Math.PI * (1 - day), dir = new T.Vector3(Math.cos(ang) * 80, 15 + Math.sin(ang) * 70, 40);
      sun.target.position.copy(controls.target);
      sun.position.copy(controls.target).add(dir);
      sunDisc.position.copy(dir).normalize().multiplyScalar(220).add(camera.position);
      sunDisc.visible = true;
      sunDisc.material.color.set(ev === "eclipse" ? 0x302050 : 0xffe9a8);
    } else sunDisc.visible = false;
    sun.intensity = night ? 0 : (ev === "eclipse" ? .25 : 0.6 + 1.4 * k);
    moon.intensity = night ? .8 : .2;
    hemi.intensity = night ? 1.25 : 1.3 + .6 * k;
    if (S.skyTop) {
      const dayTint = new T.Color(0x6a5fc0);
      outside.background.copy(S.skyTop).lerp(dayTint, night ? 0 : .35 * k);
      outside.fog.color.copy(S.skyLow).lerp(dayTint, night ? 0 : .3 * k);
    }
    starMat.uniforms.time.value = t; starMat.uniforms.fade.value = night ? 1 : clamp(1 - k * 1.6, 0.1, 1);
    // dust storms close in
    const storm = ev === "dust_storm";
    if (outside.fog) {
      const want = storm ? .045 : (S.fogBase || .005);
      outside.fog.density += (want - outside.fog.density) * .03 * dtf;
      if (storm) outside.fog.color.lerp(new T.Color(0x8f6a4c), .5);
    }
    // building life
    const litNight = w.night || night || ev === "eclipse";
    for (const s of W.buildings) {
      const b = s.userData.b;
      for (const g of s.userData.glows || []) g.visible = litNight && b.variant === "open" && hash(b.plot * 13 + g.userData.i, Math.floor(t / 9000 + g.userData.i * .31)) >= .18;
      for (const m of s.userData.windowMats || []) { if (m.emissive) { m.emissive.set(0xfff3c4); m.emissiveIntensity = litNight && b.variant === "open" ? 1.4 : 0; } }
      const fast = s.userData.beaconFast, on = Math.floor((t + b.plot * 377) / (fast ? 700 : 1100)) % 2 === 1;
      if (s.userData.beacon) s.userData.beacon.visible = on;
      for (const m of s.userData.beaconMats || []) if (m.emissive) m.emissiveIntensity = on ? 2 : 0;
      // the airlock opens while the resident goes in or out
      let open = 0;
      const me = (R.phase === "ENTER" || R.phase === "EXIT") && R.doorId ? aliasOf(R.doorId) : null;
      if (me && b.id === me) {
        const total = R.phase === "ENTER" ? 750 : 650, p = t - R.phaseStart;
        open = p < 200 ? p / 200 : p > total - 200 ? Math.max(0, (total - p) / 200) : 1;
      }
      if (s.userData.gap) s.userData.gap.scale.x = Math.max(.001, open);
      if (s.userData.doorNode) s.userData.doorNode.scale.x = 1 - open * .95;
    }
    if (W.scenery) W.scenery.update(t, dt, {night: litNight});
    // walkway markers pulse
    W.markers.forEach((m, i) => m.material.opacity = .35 + .35 * Math.sin(t / 400 - i));
    // pets trot along the roads to their jobs and back
    for (const s of W.pets) {
      const p = s.userData.p, pos = s.userData.pos, path = s.userData.path;
      let budget = 0.045 * dtf, moving = path.length > 0;
      while (path.length && budget > 0) {
        const tgt = path[0], d = pos.distanceTo(tgt);
        if (d <= budget) { pos.copy(tgt); path.shift(); budget -= d; continue; }
        const dir = tgt.clone().sub(pos).normalize();
        s.userData.heading = Math.atan2(dir.x, dir.z);
        pos.addScaledVector(dir, budget); budget = 0;
      }
      S.petPos[p.id] = pos.clone();
      s.position.copy(pos);
      if (s.userData.model) {
        s.rotation.y += wrapAng((moving ? s.userData.heading : camYaw(pos)) - s.rotation.y) * Math.min(1, .15 * dtf);
        playClip(s, moving ? "walk" : p.asleep ? "sleep" : "idle");
      } else {
        const f = (moving || !p.asleep) ? Math.floor(t / 250) % 2 : 0;
        (s.userData.frames || []).forEach((m, i) => m.visible = i === Math.min(f, s.userData.frames.length - 1));
        s.rotation.y = camYaw(pos);
        s.scale.x = moving && screenLeft(pos, s.userData.heading) ? -1 : 1;
        s.position.y += moving && f ? .08 : 0;
      }
      s.userData.zz.visible = p.asleep && !moving; s.userData.zz.position.set(.5, 1.3 + Math.sin(t / 500) * .1, 0);
      s.userData.sick.visible = ["sick", "injured", "critical"].includes(p.status); s.userData.sick.position.set(0, 1.5, 0);
    }
    for (const v of W.visitors) v.position.y = v.userData.base.y + Math.sin(t / 700) * .06;
    for (const d of W.decor) if (!d.userData.model) d.rotation.y = camYaw(d.position);
    for (const v of W.visitors) if (!v.userData.model) v.rotation.y = camYaw(v.position);
    // traffic
    W.bots.forEach((g, i) => {             // maintenance bots patrol the ring road
      const dirn = i % 2 ? -1 : 1, a = dirn * (t / (9000 + i * 2500)) + i * 2.1, rr = ringR(1, a) + (i % 2 ? .5 : -.5);
      g.position.set(Math.sin(a) * rr, 0.06, Math.cos(a) * rr);
      g.rotation.y = a + dirn * Math.PI / 2 - Math.PI / 2;
      g.userData.eye.material.color.set(Math.floor(t / 300) % 2 ? 0x4fe0a5 : 0x1f8a68);
    });
    const store = slotOf("store");
    W.drones.forEach((g, i) => {
      const dest = slotOf(i === 0 && w.traffic.delivery ? w.traffic.delivery : ["home", "greenhouse", "mech_shop", "pet_shop", "gallery"][i % 5]) || slotOf("home");
      if (!store || !dest) { g.visible = false; return; }
      g.visible = true;
      const p = ((t / 9000) + i * .29) % 1, back = p > .5, q = back ? (1 - p) * 2 : p * 2;
      const a = store.position, b = dest.position, top = Math.max(store.userData.height || 5, 5) + 1.5;
      g.position.set(a.x + (b.x - a.x) * q, a.y + top + Math.sin(q * Math.PI) * 3 + Math.sin(t / 120 + i) * .05, a.z + 1.5);
      g.userData.box.visible = !back;
      g.rotation.y = t / 300;
    });
    if (W.shuttle) {
      const p = (t / 60000) % 1.4;
      W.shuttle.visible = p < 1;
      W.shuttle.position.set(-90 + p * 180, 28 + Math.sin(p * 6) * 1.5, -45);
    }
    if (W.station) {
      const b = W.station.userData.base;
      W.station.position.set(b.x + Math.sin(t / 4000) * .6, b.y + Math.sin(t / 2600) * .3, b.z);
      W.station.rotation.y = t / 30000;
    }
    if (W.ship) {
      W.ship.visible = ev === "trader";
      if (W.ship.visible) {
        const sp = slotOf("spaceport") || W.buildings.find(s => !s.userData.b.id) || W.buildings[0];
        W.ship.position.set(sp.position.x, sp.position.y + (sp.userData.height || 5) + 2.5 + Math.sin(t / 500) * .2, sp.position.z + 2);
      }
    }
    // space weather
    E.aurora.visible = ev === "solar_storm";
    if (E.aurora.visible) E.aurora.children.forEach(m => m.material.uniforms.time.value = t);
    E.meteors.visible = ev === "meteor_shower";
    if (E.meteors.visible) E.meteors.children.forEach((s, i) => {
      const p = ((t / 1400) + i * .37) % 1;
      s.position.set(-60 + ((i * 157) % 120) + p * 40, 70 - p * 30 - (i * 13) % 20, -100);
      s.material.opacity = Math.sin(p * Math.PI);
    });
    const cx = controls.target;
    E.stardust.visible = ev === "stardust";
    if (E.stardust.visible) { E.stardust.position.set(cx.x, 0, cx.z); const a = E.stardust.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) { let y = a.getY(i) - .01 * dtf; if (y < 0) y = 18; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(t / 900 + i) * .004); }
      a.needsUpdate = true; E.stardust.material.opacity = .6 + .3 * Math.sin(t / 300); }
    E.dust.visible = storm;
    if (storm) { E.dust.position.set(cx.x, 0, cx.z); const a = E.dust.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) { let x = a.getX(i) + .25 * dtf; if (x > 30) x = -30; a.setX(i, x); } a.needsUpdate = true; }
    E.comet.visible = ev === "comet";
    if (E.comet.visible) { const p = (t / 90000) % 1; E.comet.position.set(-120 + p * 240, 75 - p * 25, -120); }
    // light spill under the walkway at night
    if (w.night || night) { hemi.intensity *= .95; }
  }

  /* ---------------------------------------------------------------- camera */
  function focusPoint(t) {
    if (inside) {
      const r = rooms[R.roomId];
      if (r && R.ix >= 0) { const p = roomPos(r, R.ix); p.y += 1.0; return p; }
      return new T.Vector3(0, 1, 0);
    }
    const w = S.world;
    if (!w) return new T.Vector3(0, 1.2, 0);
    if (S.away || S.inOrbit) { const sp = slotOf("spaceport"); return sp ? sp.position.clone().add(new T.Vector3(0, 2.5, 1)) : new T.Vector3(0, 2, 0); }
    if (W.resident && W.resident.visible) return W.resident.position.clone().add(new T.Vector3(0, 1.0, 0));
    if (R.roomId) { const s = slotOf(R.roomId); if (s) return s.position.clone().add(new T.Vector3(0, 2.2, 1)); }
    return R.pos ? R.pos.clone().add(new T.Vector3(0, 1.2, 0)) : new T.Vector3(0, 1.2, HOME_DOOR_Z + 2);
  }
  function updateCamera(t, dtf) {
    const want = focusPoint(t);
    if (!camReady) {
      controls.target.copy(want);
      camera.position.copy(want).add(inside ? new T.Vector3(0, 3.5, 14) : new T.Vector3(0, 9, 19));
      controls.minAzimuthAngle = inside ? -1.1 : -Infinity; controls.maxAzimuthAngle = inside ? 1.1 : Infinity;
      controls.maxDistance = inside ? 30 : 80;
      camReady = true; lastTarget.copy(controls.target);
    }
    if (lastTarget.distanceTo(controls.target) > 0.02) manualUntil = t + 6000;     // you panned: hold the view a moment
    if (t > manualUntil) {
      const move = want.sub(controls.target).multiplyScalar(Math.min(1, .08 * dtf));
      controls.target.add(move); camera.position.add(move);
    }
    controls.update();
    lastTarget.copy(controls.target);
  }

  /* ---------------------------------------------------------------- taps on buildings */
  const ray = new T.Raycaster(), ptr = new T.Vector2();
  let down = null;
  renderer.domElement.addEventListener("pointerdown", e => { down = {x: e.clientX, y: e.clientY, t: now()}; });
  renderer.domElement.addEventListener("pointerup", e => {
    if (!down || inside) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), quick = now() - down.t < 450;
    down = null;
    if (moved > 8 || !quick) return;
    const rc = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hits = ray.intersectObjects(W.buildings, true);
    for (const h of hits) {
      let o = h.object; while (o && !(o.userData && o.userData.b)) o = o.parent;
      if (o && o.userData.b.id) { api.onBuildingTap && api.onBuildingTap(o.userData.b.id); break; }
    }
  });
  renderer.domElement.addEventListener("dblclick", () => { manualUntil = 0; });

  /* ---------------------------------------------------------------- loop */
  let last = now(), running = true;
  function resize() {
    const w = container.clientWidth || 300, h = container.clientHeight || 200;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const t = now(), dt = Math.min(100, t - last); last = t;
    const dtf = dt / (1000 / 60);
    if (!S.world || !S.built) return;
    if (R.pos) step(dtf, t);
    if (inside && !rooms[R.roomId]) switchView(false);
    animateWorld(t, dtf, dt);
    animateResident(t, dtf);
    if (inside && rooms[R.roomId]) {
      const r = rooms[R.roomId];
      roomCanvasLife(r, t);
      if (R.ix >= 0 && Math.abs(R.itarget - R.ix) <= .5 && !S.away) spawnRoomFx(r, t);
      for (let i = roomParticles.length - 1; i >= 0; i--) {
        const p = roomParticles[i], age = t - p.born;
        if (age > p.life) { room.remove(p.s); p.s.material.dispose(); roomParticles.splice(i, 1); continue; }
        p.s.position.addScaledVector(p.vel, dt / 1000); p.s.material.opacity = 1 - age / p.life;
      }
    }
    for (const m of mixers) m.update(dt / 1000);
    updateCamera(t, dtf);
    renderer.render(inside ? room : outside, camera);
  }
  requestAnimationFrame(frame);

  /* ---------------------------------------------------------------- what the app and dashboard call */
  async function refreshManifest() {
    try {
      const m = await fetchJson(opts.manifestUrl || "/api/models");
      if (m && m.models) { S.manifest = m; S.manifestVersion = m.version; }
    } catch (e) { /* an older hub: block models only */ }
  }
  Object.assign(api, {
    async setWorld(w) {
      S.world = w; S.pal = w.palette; S.colors = palColors(w.palette);
      await refreshManifest();
      buildWorld(w);
      placeResidentIn(inside ? room : outside);
      if (R.phase === "OUT_WALK") R.path = null;          // the map may have changed: find the way again
      loading.style.display = "none";
    },
    setPlace(loc, prev, lastTurn, act, roomVersion) {
      if (!S.world) return;
      if (roomVersion) { wanted[loc] = roomVersion; needRoom(loc); }
      const t = now();
      if (!R.pos || S.location === null) {
        S.location = loc; R.action = act; R.destId = loc;
        const fresh = lastTurn > 0 && (Date.now() / 1000 - lastTurn) < 120;
        if (fresh && prev && prev !== loc) { standAt(prev); R.phase = "EXIT"; R.phaseStart = t; }
        else { standAt(loc); arrive(loc, true); }
        api.onViewChanged && api.onViewChanged();
        return;
      }
      if (loc === S.location) { if (act !== R.action) { R.action = act; if (R.phase === "INSIDE") retarget(); } return; }
      S.location = loc; R.action = act; R.destId = loc;
      if (R.phase === "OUT_WALK") R.path = null;
      if (R.phase === "ENTER") { R.phase = "EXIT"; R.phaseStart = t; }
      else if (R.phase === "INSIDE") {
        R.phase = "LEAVE"; R.phaseStart = t;
        const r = rooms[R.roomId];
        if (!r || !inside) R.ix = r ? r.door_x : R.ix;
        R.itarget = r ? r.door_x : R.ix;
      }
    },
    setRoom(j) {
      rooms[j.id] = j; asked.delete(j.id);
      if (j.id === R.roomId) {
        if (R.ix < 0) R.ix = j.door_x;
        retarget();
        if (inside) { buildRoom(j.id); label.textContent = j.name; }
        if (autoEnter && api.follow && !inside && !S.away) { autoEnter = false; switchView(true); }
        api.onViewChanged && api.onViewChanged();
      }
    },
    roomFailed(id) { asked.delete(id); },
    showInside(want) { if (want && api.canGoInside) switchView(true); else if (!want) switchView(false); },
    setAway(a) { if (a && inside) switchView(false); S.away = !!a; },
    setOrbit(o) { S.inOrbit = !!o; },
    setListening(on) { S.listening = !!on; },
    setMood(m, h, asleep) { S.mood = m; S.hour = h ?? 12; S.asleep = !!asleep; },
    setLife(emote, daylight, event) { S.emote = emote || null; S.daylight = daylight ?? null; S.event = event || null; },
    wave() { S.waveNext = true; R.idle.until = 0; },
    recenter() { manualUntil = 0; },
    snapshot(scale = 2) {
      const w = renderer.domElement.width, h = renderer.domElement.height;
      renderer.setSize(w * scale / renderer.getPixelRatio(), h * scale / renderer.getPixelRatio(), false);
      renderer.render(inside ? room : outside, camera);
      const url = renderer.domElement.toDataURL("image/png");
      resize();
      return url;
    },
    destroy() { running = false; renderer.dispose(); container.innerHTML = ""; },
  });
  return api;
}
