import * as THREE from "../../vendor/three.module.min.js";

// The background scene: a glass folder with an eye on it, floating over a glowing ring.
// It only shows on wide screens (on a phone the eye logo in the page does that job).
// The scene eases toward the numbers for each screen, so changes feel physical.
const GREEN = 0x5cf92c;
const STATES = {
  login:   { spin: 0.10, glow: 0.55, zoom: 9.0, color: GREEN },
  enroll:  { spin: 0.30, glow: 0.8,  zoom: 8.6, color: GREEN },
  desktop: { spin: 0.16, glow: 1.0,  zoom: 8.4, color: GREEN },
  other:   { spin: 0.05, glow: 0.3,  zoom: 9.0, color: 0xff5d52 },
  pair:    { spin: 0.30, glow: 0.8,  zoom: 8.6, color: GREEN },
  phone:   { spin: 0.16, glow: 1.0,  zoom: 8.4, color: GREEN },
};

let target = STATES.login;
export function setSceneState(name) {
  target = STATES[name] || STATES.login;
  document.body.dataset.view = name;
  if (still && renderer) frame(0);
}

const canvas = document.getElementById("scene");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let renderer, scene, camera, rig, hero, folder, rings, eyeMats, glowSprite, pedestal, dust, light, crates, celebrateTimer;
let pulse = 0;   // 1 right after a transfer succeeds, eases back to 0
const cur = { spin: 0.1, glow: 0.55, zoom: 9 };
const color = new THREE.Color(GREEN);
const mouse = { x: 0, y: 0 };
const ease = (a, b, k) => a + (b - a) * k;
let last = performance.now();

// Called when a transfer completes: two glowing boxes drop in, the folder flashes, then they fade away.
export function celebrate() {
  if (!renderer || still || !crates) return;
  crates.forEach((c, i) => { c.userData.t = -i * 0.2; });   // negative = staggered start delay
  pulse = 1;
  document.body.classList.add("celebrate");                   // brightens the background glow (see .aurora::after)
  clearTimeout(celebrateTimer);
  celebrateTimer = setTimeout(() => document.body.classList.remove("celebrate"), 3200);
}

// A rounded rectangle, used for the folder's panels.
function roundedRect(w, h, r) {
  const x = -w / 2, y = -h / 2, s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// A soft round glow, drawn once on a small canvas.
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

try {
  const phone = Math.min(innerWidth, innerHeight) < 600;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !phone, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.5 : 2));
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.z = 9;

  rig = new THREE.Group();
  scene.add(rig);
  hero = new THREE.Group();   // the folder, its rings and its glow; hidden on small screens
  rig.add(hero);

  const glow = (opacity) => new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const ringMat = glow(0.9), softMat = glow(0.35), eyeMat = new THREE.MeshBasicMaterial({ color: GREEN });
  const edgeMat = new THREE.LineBasicMaterial({ color: GREEN, transparent: true, opacity: 0.85 });
  eyeMats = [ringMat, softMat, eyeMat, edgeMat];

  // soft light behind everything
  glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: GREEN, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  glowSprite.scale.setScalar(5.5);
  glowSprite.position.z = -1.2;
  hero.add(glowSprite);

  // the pedestal: a flat bright ring and a pool of light under the folder
  pedestal = new THREE.Group();
  pedestal.position.y = -1.7;
  pedestal.rotation.x = 1.05;                  // tipped toward the camera so it reads as an ellipse
  pedestal.add(new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.035, 12, 160), ringMat));
  pedestal.add(new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.012, 8, 160), softMat));
  const pool = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: GREEN, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  pool.scale.set(3.6, 3.6, 1);
  pedestal.add(pool);
  hero.add(pedestal);

  // two orbits that circle the folder at different angles
  rings = [];
  for (const [radius, tiltX, tiltZ, tube] of [[1.85, 1.1, 0.5, 0.016], [2.2, 1.35, -0.45, 0.009]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 200), tube > 0.015 ? ringMat : softMat);
    ring.rotation.set(tiltX, 0, tiltZ);
    ring.userData.base = tiltZ;
    rings.push(ring);
    hero.add(ring);
  }

  // the folder: a back panel with a tab, and a tinted glass front with the eye on it
  folder = new THREE.Group();
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x2f9a45, transparent: true, opacity: 0.3, roughness: 0.1, metalness: 0.15, clearcoat: 1, emissive: 0x0c4a18, emissiveIntensity: 0.6, side: THREE.DoubleSide, depthWrite: false });
  const panel = (w, h, r, depth, x, y, z) => {
    const geometry = new THREE.ExtrudeGeometry(roundedRect(w, h, r), { depth, bevelEnabled: false });
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geometry, glass));
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMat));
    group.position.set(x, y, z);
    return group;
  };
  folder.add(panel(2.3, 1.75, 0.14, 0.1, 0, 0.1, -0.12));        // back
  folder.add(panel(0.9, 0.3, 0.1, 0.1, -0.7, 1.07, -0.12));      // tab
  const front = panel(2.3, 1.5, 0.14, 0.06, 0, -0.08, 0.08);     // front, tilted open a little
  front.rotation.x = -0.1;
  folder.add(front);

  // the eye: an almond outline, an iris and a pupil
  const almond = new THREE.CatmullRomCurve3(
    [[-0.62, 0], [-0.32, 0.27], [0, 0.34], [0.32, 0.27], [0.62, 0], [0.32, -0.27], [0, -0.34], [-0.32, -0.27]].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
  );
  const eye = new THREE.Group();
  eye.add(new THREE.Mesh(new THREE.TubeGeometry(almond, 64, 0.04, 10, true), eyeMat));
  eye.add(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 10, 48), eyeMat));
  eye.add(new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), eyeMat));
  const eyeGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: GREEN, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  eyeGlow.scale.setScalar(2.2);
  eye.add(eyeGlow);
  eye.position.set(0, -0.12, 0.2);
  folder.add(eye);
  folder.scale.setScalar(1.15);
  hero.add(folder);

  const pts = new Float32Array((phone ? 300 : 800) * 3);
  for (let i = 0; i < pts.length; i += 3) {
    const r = 4 + Math.random() * 8, a = Math.random() * 6.283, e = Math.acos(2 * Math.random() - 1);
    pts[i] = r * Math.sin(e) * Math.cos(a); pts[i + 1] = r * Math.sin(e) * Math.sin(a); pts[i + 2] = r * Math.cos(e) - 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pts, 3));
  dust = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.03, color: 0x9be37a, transparent: true, opacity: 0.5 }));
  scene.add(dust);

  // Success boxes (see celebrate()). They live in the rig, so they follow its position on every screen size.
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x7dff3a, metalness: 0.25, roughness: 0.4, emissive: 0x1f6b0c });
  const crateEdge = new THREE.LineBasicMaterial({ color: 0x06160a, transparent: true, opacity: 0.55 });
  const makeCrate = (size, x, y, z) => {
    const box = new THREE.Group();
    box.add(new THREE.Mesh(new THREE.BoxGeometry(size, size, size), crateMat));
    box.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(size, size, size)), crateEdge));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 0.28, size * 0.035, 12, 48), new THREE.MeshStandardMaterial({ color: 0x06160a }));
    ring.position.z = size / 2 + 0.01;
    box.add(ring);
    box.userData = { x, y, z, t: null };
    box.visible = false;
    rig.add(box);
    return box;
  };
  crates = [makeCrate(0.9, -2.4, 1.4, 1.2), makeCrate(0.6, 2.6, -0.2, 1.4)];

  scene.add(new THREE.AmbientLight(0xffffff, 0.45));
  light = new THREE.PointLight(GREEN, 70, 30);
  light.position.set(3, 3, 6);
  scene.add(light);
  const rim = new THREE.PointLight(0xaaffcc, 30, 30);
  rim.position.set(-5, -2, 3);
  scene.add(rim);

  addEventListener("resize", fit);
  addEventListener("orientationchange", () => setTimeout(fit, 250));
  // Phones can drop the WebGL context when the tab is backgrounded; recover quietly.
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { last = performance.now(); still ? frame(0) : loop(); });
  addEventListener("pointermove", (e) => {
    mouse.x = (e.clientX / innerWidth - 0.5) * 2;
    mouse.y = (e.clientY / innerHeight - 0.5) * 2;
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !still) loop(); });
  fit();
  still ? frame(0) : loop();
} catch (err) {
  document.documentElement.classList.add("no-webgl"); // the green background still looks fine
  console.warn("Vault 3D scene disabled:", err);
}

function fit() {
  const w = innerWidth, h = innerHeight, aspect = w / h, wide = w >= 1180;
  renderer.setSize(w, h, false);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const viewH = 2 * 9 * Math.tan((camera.fov * Math.PI) / 360);   // world height visible at z = 9
  hero.visible = wide;
  if (wide) {
    // the folder sits in the free space to the right of the card
    rig.position.set(viewH * aspect * 0.335, -0.25, 0);
    rig.scale.setScalar(Math.min(0.8, viewH / 8.6));
  } else {
    // smaller screens: only the success boxes use the rig, near the top where the logo is
    rig.scale.setScalar(Math.max(0.3, Math.min(0.62, (viewH * aspect * 0.9) / 6.6)));
    rig.position.set(0, viewH * (h < 520 ? 0.05 : 0.22), 0);
  }
  if (still) frame(0);
}

function frame(dt) {
  const k = Math.min(1, dt * 2.2 || 1);
  for (const key of ["spin", "glow", "zoom"]) cur[key] = ease(cur[key], target[key], k);
  const crateActive = crates.some((c) => c.userData.t !== null);   // keep the light bright while the boxes are showing
  color.lerp(new THREE.Color(crateActive ? GREEN : target.color), k);
  const t = performance.now() / 1000;

  for (const m of eyeMats) m.color.copy(color);
  glowSprite.material.color.copy(color);
  glowSprite.material.opacity = 0.14 + cur.glow * 0.2 + pulse * 0.3;
  ringsFrame(dt, t);
  light.color.copy(color);
  light.intensity = 70 + pulse * 120;
  pulse = Math.max(0, pulse - dt * 0.7);
  dust.rotation.y += dt * 0.01;

  rig.rotation.y = ease(rig.rotation.y, mouse.x * 0.25, 0.05);
  rig.rotation.x = ease(rig.rotation.x, mouse.y * 0.12, 0.05);
  camera.position.z = cur.zoom;

  for (const c of crates) {
    const u = c.userData;
    if (u.t === null) continue;
    u.t += dt;
    c.visible = u.t >= 0;
    const tt = Math.max(0, u.t), d = Math.min(1, tt / 0.9), fall = 1 - Math.pow(1 - d, 3);   // drop with ease-out
    c.position.set(u.x, u.y + (1 - fall) * 5 + (d >= 1 ? Math.sin((tt - 0.9) * 2) * 0.06 : 0), u.z);
    c.rotation.set(0.55 + (1 - fall) * 2.2, 0.75 + (1 - fall) * 3 + tt * 0.35, 0);
    c.scale.setScalar(tt < 4.2 ? 1 : Math.max(0.0001, 1 - (tt - 4.2) / 0.8));                 // shrink away at the end
    if (tt > 5) { c.visible = false; u.t = null; }
  }
  renderer.render(scene, camera);
}

// The folder floats and turns a little, the orbits drift, the pedestal ring breathes.
function ringsFrame(dt, t) {
  folder.position.y = Math.sin(t * 0.9) * 0.08;
  folder.rotation.y = -0.45 + Math.sin(t * 0.4) * 0.18 + mouse.x * 0.2;
  folder.rotation.x = 0.06 + mouse.y * 0.08;
  rings.forEach((ring, i) => {
    ring.rotation.z = ring.userData.base + t * (cur.spin + pulse * 2) * (i ? -0.6 : 0.8);
  });
  pedestal.scale.setScalar(1 + Math.sin(t * 1.4) * 0.015 + pulse * 0.08);
}

function loop() {
  if (still || document.hidden || !renderer) return;
  const now = performance.now();
  frame(Math.min((now - last) / 1000, 0.05));
  last = now;
  requestAnimationFrame(loop);
}