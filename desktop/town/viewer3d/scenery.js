/* Stellar Hub 3D scenery (v0.16.1): the ground and everything that makes the town feel lived in.
 *
 * Each world gets its own land: the Moon is grey regolith with craters, rocks and glowing crystals; the Enchanted
 * Forest is rolling grass with trees, bushes, flowers, glowing mushrooms and fireflies; the Ocean is an island with
 * beaches, palms and a moving sea. The town in the middle stays flat; hills rise beyond it. Seasons tint it all.
 * Everything here is drawn from simple shapes (instanced, so it's cheap on phones).
 */
const TAU = Math.PI * 2;

/* small deterministic noise, so the land looks the same every time */
function hash2(x, y) { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) { return vnoise(x, y) * .55 + vnoise(x * 2.1, y * 2.1) * .3 + vnoise(x * 4.3, y * 4.3) * .15; }
function rand(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const LOOK = {
  moon:   {ground: [0x5f6585, 0x464b68, 0x8a90b0], road: 0x2f3348, curb: 0x7c84aa, lamp: 0x5ef2ff, hills: 14, fog: .006},
  forest: {ground: [0x3f8a4c, 0x2a6639, 0x74b860], road: 0x7a6248, curb: 0x5c4a37, lamp: 0xffc36b, hills: 18, fog: .009, dirt: 0x6b5238},
  ocean:  {ground: [0xd9c48c, 0xb99c62, 0xf0e2b0], road: 0xb59d72, curb: 0xe8dcc0, lamp: 0xfff0b8, hills: 6, fog: .005, grass: 0x6aa85a},
};
const SEASON = {   // ground tint and leaf colours by season
  spring: {tint: [0, 0], leaves: [0x4fa860, 0x7cc46a], flowers: 1.6},
  summer: {tint: [0, 0], leaves: [0x2f8a45, 0x4caa55], flowers: 1},
  autumn: {tint: [0xc07a35, .28], leaves: [0xd2702e, 0xe8a63a], flowers: .4},
  winter: {tint: [0xeef3ff, .55], leaves: [0x2d5f48, 0x3e7a5c], flowers: 0, snow: true},
  special: {tint: [0x9a6cff, .12], leaves: [0x46a07a, 0x6fd3a0], flowers: 1.3, sparkle: true},
};

export function buildScenery(T, o) {
  const {world, season, low, ringR, rings, buildings, plazaR, townR, homeRoad} = o;
  const look = LOOK[world] || LOOK.moon, sea = SEASON[season] || SEASON.summer;
  const group = new T.Group();
  const life = [];                 // things that move: {update(t, dt, env)}
  const glows = [];                // materials that light up at night: {mat, day, night}
  const rnd = rand(world.length * 977 + (season || "").length * 31);
  const isOcean = world === "ocean", isForest = world === "forest";
  const shoreR = townR + 12;       // the ocean island's edge

  /* ---------------------------------------------------------------- the land */
  const SIZE = 300, SEG = low ? 120 : 170;
  const geo = new T.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3);
  const g0 = new T.Color(look.ground[0]), g1 = new T.Color(look.ground[1]), g2 = new T.Color(look.ground[2]), c = new T.Color();
  const tint = sea.tint[1] ? new T.Color(sea.tint[0]) : null;
  const craters = [];
  if (world === "moon") for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU, r = townR + 6 + rnd() * 90;
    craters.push({x: Math.sin(a) * r, z: Math.cos(a) * r, r: 3 + rnd() * 9});
  }
  const height = (x, z) => {
    const d = Math.hypot(x, z);
    if (isOcean) {                 // an island: flat town, beach, then down under the sea
      const edge = shoreR + (fbm(x * .05, z * .05) - .5) * 10;
      if (d < edge - 4) return d < townR + 2 ? 0 : (fbm(x * .04 + 9, z * .04) * 2.2) * smooth(townR + 2, townR + 10, d);
      return -smooth(edge - 4, edge + 14, d) * 4 + smooth(edge + 50, edge + 110, d) * 1.5;
    }
    let h = smooth(townR + 4, townR + 30, d) * (fbm(x * .025, z * .025) * look.hills + (d - townR) * .06);
    h += smooth(townR + 2, townR + 8, d) * (fbm(x * .15, z * .15) - .5) * .8;
    for (const cr of craters) {    // bowl with a raised rim
      const k = Math.hypot(x - cr.x, z - cr.z) / cr.r;
      if (k < 1.4) h += (k < 1 ? -(1 - k * k) * cr.r * .22 : 0) + Math.exp(-((k - 1) ** 2) / .04) * cr.r * .07;
    }
    return h;
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = height(x, z), d = Math.hypot(x, z);
    pos.setY(i, h);
    const n = fbm(x * .08 + 3, z * .08), n2 = vnoise(x * .6, z * .6);
    c.copy(g1).lerp(g0, n).lerp(g2, Math.max(0, n2 - .6) * 1.2);
    if (isForest && d < townR + 4) c.lerp(new T.Color(look.dirt), Math.max(0, vnoise(x * .2, z * .2) - .7) * 1.5);
    if (isOcean) {
      const inland = 1 - smooth(townR - 6, shoreR - 2, d);
      c.lerp(new T.Color(look.grass), inland * (.55 + n * .3));
      if (h < -.15) c.lerp(new T.Color(0x8a7a52), Math.min(1, -h * .6));       // wet sand under the water
    }
    if (world === "moon" && h < -.3) c.multiplyScalar(.82);                     // crater floors
    if (tint) c.lerp(tint, sea.tint[1] * (sea.snow ? (.5 + n * .5) * Math.min(1, .4 + h * .2 + .6) : 1));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new T.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  // fine speckle so the ground reads as a surface up close
  const sc = document.createElement("canvas"); sc.width = sc.height = 128;
  const sg = sc.getContext("2d"), img = sg.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) { const v = 215 + Math.floor(hash2(i % 128, (i / 128) | 0) * 40); img.data.set([v, v, v, 255], i * 4); }
  sg.putImageData(img, 0, 0);
  const speck = new T.CanvasTexture(sc); speck.wrapS = speck.wrapT = T.RepeatWrapping; speck.repeat.set(SIZE / 3, SIZE / 3);
  speck.colorSpace = T.SRGBColorSpace;
  const land = new T.Mesh(geo, new T.MeshLambertMaterial({vertexColors: true, map: speck}));
  land.receiveShadow = true;
  group.add(land);

  /* the sea */
  let water = null;
  if (isOcean) {
    const wg = new T.PlaneGeometry(SIZE, SIZE, low ? 60 : 100, low ? 60 : 100); wg.rotateX(-Math.PI / 2);
    water = new T.Mesh(wg, new T.MeshPhongMaterial({color: 0x2a7fb8, transparent: true, opacity: .82, shininess: 90, specular: 0x9fd8ff}));
    water.position.y = -0.35; group.add(water);
    const wp = wg.attributes.position, base = Float32Array.from(wp.array);
    life.push({update(t) {
      for (let i = 0; i < wp.count; i++) {
        const x = base[i * 3], z = base[i * 3 + 2];
        wp.setY(i, Math.sin(x * .18 + t * .0012) * .12 + Math.cos(z * .21 + t * .0009) * .1);
      }
      wp.needsUpdate = true; wg.computeVertexNormals();
    }});
    // foam where the sea meets the beach
    const foam = new T.Mesh(new T.RingGeometry(shoreR - 1, shoreR + 3, 96), new T.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: .25, depthWrite: false}));
    foam.rotation.x = -Math.PI / 2; foam.position.y = -0.2; group.add(foam);
    life.push({update(t) { foam.material.opacity = .15 + .12 * Math.sin(t * .0015); foam.scale.setScalar(1 + Math.sin(t * .0008) * .01); }});
  }

  /* ---------------------------------------------------------------- where things may grow */
  const blocked = (x, z, pad) => {
    const d = Math.hypot(x, z);
    if (d < plazaR + 2 + pad) return true;
    const phi = Math.atan2(x, z);
    for (const ring of rings) if (Math.abs(d - ringR(ring, phi)) < 2.4 + pad) return true;
    if (Math.abs(x) < 2.2 + pad && z > 0 && z < ringR(1, 0) + 1) return true;          // the Home road
    for (const b of buildings) if (Math.hypot(x - b.x, z - b.z) < 5 + pad) return true;
    for (const s of homeRoad) if (distToSeg(x, z, s[0], s[1]) < 1.8 + pad) return true;
    if (isOcean && height(x, z) < -0.05) return true;
    return false;
  };
  function distToSeg(px, pz, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / l));
    return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
  }
  function spots(n, rMin, rMax, pad, tries = 12) {
    const out = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < tries; k++) {
      const a = rnd() * TAU, r = rMin + Math.sqrt(rnd()) * (rMax - rMin), x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (!blocked(x, z, pad)) { out.push({x, z, y: height(x, z), s: rnd(), a: rnd() * TAU}); break; }
    }
    return out;
  }
  /** One InstancedMesh per shape: cheap even with hundreds of copies. */
  function scatter(geom, mat, list, place) {
    if (!list.length) return null;
    const m = new T.InstancedMesh(geom, mat, list.length);
    const q = new T.Object3D(), col = new T.Color();
    list.forEach((p, i) => {
      q.position.set(p.x, p.y, p.z); q.rotation.set(0, p.a, 0); q.scale.setScalar(1);
      const tint = place(q, p, col);
      q.updateMatrix(); m.setMatrixAt(i, q.matrix);
      if (tint) m.setColorAt(i, col);
    });
    m.castShadow = !low; m.receiveShadow = true;
    group.add(m);
    return m;
  }
  const lam = (color, extra = {}) => new T.MeshLambertMaterial({color, flatShading: true, ...extra});
  const F = low ? .55 : 1;     // fewer things on phones

  /* ---------------------------------------------------------------- per-world things */
  if (world === "moon") {
    const rocks = spots(150 * F, plazaR + 3, 120, .4);
    scatter(new T.DodecahedronGeometry(1, 0), lam(0xffffff), rocks, (q, p, col) => {
      const s = .25 + p.s * p.s * 1.8; q.scale.set(s, s * (.5 + p.s * .4), s * (.8 + p.s * .4)); q.position.y += s * .15;
      col.setHex(0x7a809e).lerp(new T.Color(0x4a4f6a), rnd()); if (tint) col.lerp(tint, sea.tint[1] * .5); return true;
    });
    const crys = spots(46 * F, plazaR + 4, 70, .8);
    const crysMat = new T.MeshLambertMaterial({color: 0xffffff, emissive: 0x2a8fff, emissiveIntensity: .6, flatShading: true});
    glows.push({mat: crysMat, day: .35, night: 1.6});
    const cm = scatter(new T.OctahedronGeometry(.5, 0), crysMat, crys, (q, p, col) => {
      q.scale.set(.5 + p.s * .4, 1.2 + p.s * 1.6, .5 + p.s * .4); q.rotation.z = (p.s - .5) * .5; q.position.y += .5 + p.s * .6;
      col.setHex([0x5ef2ff, 0xff4fd8, 0xa184ff][Math.floor(p.s * 3) % 3]); return true;
    });
    if (cm) cm.castShadow = false;
    // little survey beacons blinking out on the plain
    for (const p of spots(8, townR + 6, 60, 1)) {
      const post = new T.Mesh(new T.CylinderGeometry(.05, .07, 1.6, 6), lam(0xa7b0d3)); post.position.set(p.x, p.y + .8, p.z); group.add(post);
      const l = o.glowSprite(0xff5d73, .6); l.position.set(p.x, p.y + 1.7, p.z); group.add(l);
      life.push({update(t) { l.visible = Math.floor((t + p.s * 3000) / 900) % 2 === 0; }});
    }
  }
  if (isForest) {
    const trees = spots(170 * F, plazaR + 6, 125, 1.2);
    const trunkGeo = new T.CylinderGeometry(.16, .26, 1.6, 6); trunkGeo.translate(0, .8, 0);
    const coneGeo = new T.ConeGeometry(1.2, 2.6, 7); coneGeo.translate(0, 2.6, 0);
    const cone2 = new T.ConeGeometry(.9, 2.0, 7); cone2.translate(0, 3.6, 0);
    const roundGeo = new T.IcosahedronGeometry(1.3, 0); roundGeo.translate(0, 2.7, 0);
    const pines = trees.filter((p, i) => i % 3 !== 0), rounds = trees.filter((p, i) => i % 3 === 0);
    const size = p => .7 + p.s * .9 + Math.min(.8, Math.hypot(p.x, p.z) / 120);
    const leafCol = (col, p) => { col.setHex(sea.leaves[0]).lerp(new T.Color(sea.leaves[1]), p.s); if (sea.snow) col.lerp(new T.Color(0xffffff), .25); return true; };
    scatter(trunkGeo, lam(0x5a3e2b), trees, (q, p) => { q.scale.setScalar(size(p)); });
    scatter(coneGeo, lam(0xffffff), pines, (q, p, col) => { q.scale.setScalar(size(p)); return leafCol(col, p); });
    scatter(cone2, lam(0xffffff), pines, (q, p, col) => { q.scale.setScalar(size(p)); return leafCol(col, {s: 1 - p.s}); });
    scatter(roundGeo, lam(0xffffff), rounds, (q, p, col) => { q.scale.setScalar(size(p)); return leafCol(col, p); });
    const bushes = spots(120 * F, plazaR + 2, 80, .3);
    scatter(new T.IcosahedronGeometry(.6, 0), lam(0xffffff), bushes, (q, p, col) => {
      const s = .5 + p.s * .9; q.scale.set(s * 1.2, s * .8, s); q.position.y += s * .3; return leafCol(col, {s: p.s * .6});
    });
    // glowing mushrooms
    const shrooms = spots(90 * F, plazaR + 2, 60, .2);
    scatter(new T.CylinderGeometry(.05, .07, .3, 5).translate(0, .15, 0), lam(0xeee3c8), shrooms, (q, p) => { q.scale.setScalar(.8 + p.s); });
    const capMat = new T.MeshLambertMaterial({color: 0xffffff, emissive: 0x6b4fff, emissiveIntensity: .4, flatShading: true});
    glows.push({mat: capMat, day: .25, night: 1.5});
    scatter(new T.SphereGeometry(.18, 7, 4, 0, TAU, 0, Math.PI / 2).translate(0, .28, 0), capMat, shrooms, (q, p, col) => {
      q.scale.setScalar(.8 + p.s); col.setHex([0x5ef2ff, 0xff7ad9, 0xb48cff, 0xffd86b][Math.floor(p.s * 4) % 4]); return true;
    });
    // flowers (fewer in autumn, none under snow)
    const fl = spots(Math.round(220 * F * sea.flowers), plazaR + 1, 60, .1);
    scatter(new T.IcosahedronGeometry(.09, 0).translate(0, .25, 0), lam(0xffffff), fl, (q, p, col) => {
      col.setHex([0xff6fae, 0xffe066, 0xffffff, 0xb48cff, 0x7ad7ff][Math.floor(p.s * 5) % 5]); return true;
    });
    // fireflies at night
    fireflies(life, 90);
  }
  if (isOcean) {
    // palms: one merged shape (trunk + fronds, coloured per vertex) drawn as a single instanced batch
    const parts = [], paint = (g, hex) => { const col = new T.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3); g.setAttribute("color", new T.BufferAttribute(a, 3)); return g; };
    const H = 4, lean = .35;
    for (let i = 0; i < 6; i++) {
      const seg = new T.CylinderGeometry(.16 - i * .015, .19 - i * .015, H / 6 + .05, 6);
      seg.translate(Math.sin(lean) * (i / 6) ** 2 * H * .45, (i + .5) * H / 6, 0); parts.push(paint(seg, i % 2 ? 0x8a6a45 : 0x7a5c3a));
    }
    const top = new T.Vector3(Math.sin(lean) * H * .45, H, 0), q = new T.Object3D();
    for (let k = 0; k < 7; k++) {
      const leaf = new T.ConeGeometry(.3, 2.4, 4);
      q.position.copy(top); q.rotation.set(0, k / 7 * TAU, 1.1 + (k % 2) * .25); q.updateMatrix();
      leaf.translate(0, 1.1, 0); leaf.applyMatrix4(q.matrix);
      parts.push(paint(leaf, sea.snow ? 0x5f8a6a : (k % 2 ? 0x3f9a4f : 0x4fae58)));
    }
    const palmGeo = T.mergeGeometries(parts.map(g => g.toNonIndexed()));
    const palms = spots(46 * F, townR - 2, shoreR + 2, 1.2);
    scatter(palmGeo, new T.MeshLambertMaterial({vertexColors: true, flatShading: true}), palms, (q2, p) => { q2.scale.setScalar(.8 + p.s * .5); });
    const rocks = spots(60 * F, townR - 4, shoreR + 6, .3);
    scatter(new T.DodecahedronGeometry(.7, 0), lam(0x8a8a86), rocks, (q, p) => { const s = .4 + p.s * 1.2; q.scale.set(s, s * .6, s); });
    const shells = spots(80 * F, shoreR - 8, shoreR + 1, 0);
    scatter(new T.ConeGeometry(.12, .1, 6).translate(0, .05, 0), lam(0xffffff), shells, (q, p, col) => {
      col.setHex([0xffd2c4, 0xfff2e0, 0xffb3c8][Math.floor(p.s * 3) % 3]); return true;
    });
    const grass = spots(140 * F, plazaR + 2, townR + 2, .1);
    scatter(new T.ConeGeometry(.12, .7, 4).translate(0, .35, 0), lam(0x6ea85a), grass, (q, p) => { q.scale.set(1, .6 + p.s, 1); });
    // gulls circling over the shore
    for (let i = 0; i < 5; i++) {
      const gull = new T.Mesh(new T.ConeGeometry(.15, .9, 3), lam(0xffffff)); gull.rotation.z = Math.PI / 2; group.add(gull);
      const r0 = shoreR + 4 + i * 3, sp = .00012 + i * .00002, y0 = 7 + i * 1.5;
      life.push({update(t) { const a = t * sp * (i % 2 ? 1 : -1) + i; gull.position.set(Math.sin(a) * r0, y0 + Math.sin(t * .002 + i) * .5, Math.cos(a) * r0);
        gull.rotation.y = a + (i % 2 ? 0 : Math.PI); gull.scale.y = 1 + Math.sin(t * .012 + i) * .4; }});
    }
  }

  /* ---------------------------------------------------------------- street lamps along the roads */
  const lampMat = new T.MeshBasicMaterial({color: look.lamp});
  const lampSpots = [];
  for (const ring of rings) {
    const r0 = ringR(ring, 0), n = Math.round(TAU * r0 / 11);
    for (let i = 0; i < n; i++) {
      const a = (i + .5) / n * TAU, rr = ringR(ring, a) + (i % 2 ? 1.6 : -1.6);
      const x = Math.sin(a) * rr, z = Math.cos(a) * rr;
      if (buildings.some(b => Math.hypot(x - b.x, z - b.z) < 3.2)) continue;
      lampSpots.push({x, z, y: 0, s: 0, a});
    }
  }
  for (let z = 4; z < ringR(1, 0) - 2; z += 5) for (const sx of [-1.8, 1.8]) lampSpots.push({x: sx, z, y: 0, s: 0, a: 0});
  scatter(new T.CylinderGeometry(.06, .09, 3, 6).translate(0, 1.5, 0), lam(isForest ? 0x3a2c20 : 0x353e6e), lampSpots, () => {});
  const heads = scatter(new T.SphereGeometry(.2, 8, 6).translate(0, 3.05, 0), lampMat, lampSpots, () => {});
  if (heads) heads.castShadow = false;
  const lampGlows = lampSpots.map(p => { const s = o.glowSprite(look.lamp, 1.8, .8); s.position.set(p.x, 3.05, p.z); group.add(s); return s; });
  // a few real lights near the plaza at night (cheap: only a handful)
  const plazaLights = [];
  if (!low) for (let i = 0; i < 4; i++) {
    const pl = new T.PointLight(look.lamp, 0, 14, 1.6); const a = i / 4 * TAU + .4;
    pl.position.set(Math.sin(a) * (plazaR + 1), 3, Math.cos(a) * (plazaR + 1)); group.add(pl); plazaLights.push(pl);
  }

  /* ---------------------------------------------------------------- drifting clouds (forest, ocean) */
  if (world !== "moon") {
    const cc = document.createElement("canvas"); cc.width = cc.height = 64;
    const cg = cc.getContext("2d"), gr = cg.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,.9)"); gr.addColorStop(1, "rgba(255,255,255,0)"); cg.fillStyle = gr; cg.fillRect(0, 0, 64, 64);
    const ct = new T.CanvasTexture(cc);
    for (let i = 0; i < 14; i++) {
      const cl = new T.Group();
      for (let k = 0; k < 4; k++) {
        const s = new T.Sprite(new T.SpriteMaterial({map: ct, transparent: true, opacity: .55, depthWrite: false, fog: false}));
        s.scale.set(14 + rnd() * 10, 6 + rnd() * 3, 1); s.position.set(k * 7 - 10, rnd() * 2, rnd() * 3); cl.add(s);
      }
      const a = rnd() * TAU, r = 50 + rnd() * 70, y = 30 + rnd() * 18, sp = .0006 + rnd() * .0006;
      group.add(cl);
      life.push({update(t, dt, env) {
        const x = ((Math.sin(a) * r + t * sp) % 260 + 260) % 260 - 130;
        cl.position.set(x, y, Math.cos(a) * r);
        cl.children.forEach(s => s.material.color.setScalar(env.night ? .35 : .95));
      }});
    }
  }
  // moon dust motes / special-season sparkles drifting near the ground
  if (world === "moon" || sea.sparkle) fireflies(life, world === "moon" ? 60 : 80, world === "moon" ? 0xa7b0d3 : 0xffd86b, true);

  function fireflies(lifeList, n, color = 0xd8ff7a, always = false) {
    const fg = new T.BufferGeometry(), fp = new Float32Array(n * 3), seed = [];
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, r = plazaR + rnd() * 50;
      fp[i * 3] = Math.sin(a) * r; fp[i * 3 + 1] = .5 + rnd() * 2.5; fp[i * 3 + 2] = Math.cos(a) * r; seed.push(rnd() * 100);
    }
    fg.setAttribute("position", new T.BufferAttribute(fp, 3));
    const pts = new T.Points(fg, new T.PointsMaterial({color, size: .22, transparent: true, opacity: .9, depthWrite: false, blending: T.AdditiveBlending}));
    group.add(pts);
    const base = Float32Array.from(fp);
    lifeList.push({update(t, dt, env) {
      pts.visible = always || env.night;
      if (!pts.visible) return;
      for (let i = 0; i < n; i++) {
        fp[i * 3] = base[i * 3] + Math.sin(t * .0006 + seed[i]) * 1.2;
        fp[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * .0011 + seed[i] * 2) * .4;
        fp[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * .0005 + seed[i]) * 1.2;
      }
      fg.attributes.position.needsUpdate = true;
      pts.material.opacity = .55 + .35 * Math.sin(t * .004);
    }});
  }

  return {
    group, height, roadColor: new T.Color(look.road), curbColor: new T.Color(look.curb), fog: look.fog,
    update(t, dt, env) {
      for (const l of life) l.update(t, dt, env);
      for (const g of glows) g.mat.emissiveIntensity = env.night ? g.night : g.day;
      lampGlows.forEach((s, i) => s.visible = env.night);
      lampMat.color.set(env.night ? look.lamp : 0x9aa0b8);
      for (const pl of plazaLights) pl.intensity = env.night ? 6 : 0;
    },
  };
}
