import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Kit, TeamId } from '@rugby/shared';

/**
 * 3D-Stadion für Wiederholungen und die 3D-Spielansicht.
 * Koordinaten wie in der Engine: 1 Einheit = 1 m, Feld 120 × 70 (x längs, y quer). In three.js: X = x, Z = y, Y = Höhe.
 */

export type CamMode = 'tv' | 'ball' | 'end' | 'free';
/** Kameras: TV-Position auf der Haupttribüne, hinter dem Ball, hinter dem Mal, frei drehbar */
export const CAMS: [CamMode, string][] = [['tv', 'TV'], ['ball', 'Hinter dem Ball'], ['end', 'Hinter dem Mal'], ['free', 'Frei drehen']];

export interface P3 { id: string; team: TeamId; n: number; x: number; y: number; on: boolean }

const FW = 120, FH = 70;

/* ---------- Anime-Stil: Toon-Shading mit harten Lichtstufen und schwarzen Konturen ---------- */

let RAMP: THREE.DataTexture | null = null;
/** Drei harte Helligkeitsstufen (Cel-Shading) */
function ramp(): THREE.DataTexture {
  if (RAMP) return RAMP;
  const d = new Uint8Array([90, 90, 90, 255, 180, 180, 180, 255, 255, 255, 255, 255]);
  RAMP = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  RAMP.minFilter = RAMP.magFilter = THREE.NearestFilter; RAMP.needsUpdate = true;
  return RAMP;
}
const toon = (o: { color?: THREE.ColorRepresentation; map?: THREE.Texture }) => new THREE.MeshToonMaterial({ ...o, gradientMap: ramp() });
const INK = new THREE.MeshBasicMaterial({ color: '#15121c', side: THREE.BackSide });
/** Kontur: dieselbe Form etwas größer, nur die Rückseiten in Tinte (Inverted Hull) */
function outline(m: THREE.Mesh, w = 0.035): THREE.Mesh {
  const o = new THREE.Mesh(m.geometry, INK);
  m.geometry.computeBoundingSphere();
  const r = m.geometry.boundingSphere?.radius || 1;
  o.scale.setScalar(1 + w / r);
  m.add(o);
  return m;
}
/** Himmel mit Verlauf und Wolken im Anime-Stil */
function skyTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#3d8fe8'); g.addColorStop(0.55, '#8cc8ff'); g.addColorStop(1, '#e6f4ff');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  c.fillStyle = '#ffffff';
  for (const [x, y, r] of [[80, 300, 34], [120, 290, 44], [170, 305, 30], [330, 250, 40], [380, 240, 52], [440, 258, 34], [250, 340, 26], [285, 332, 34]] as [number, number, number][]) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
const HAIR = ['#2b1d16', '#5a3420', '#e8c46a', '#1d2433', '#b8442c', '#f2ede4', '#3a2a5e'];

interface Body {
  g: THREE.Group;
  legL: THREE.Object3D; legR: THREE.Object3D; shinL: THREE.Object3D; shinR: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D; torso: THREE.Object3D;
  last: { x: number; y: number } | null;
  heading: number; phase: number; speed: number;
  team: TeamId;
}

/** Spielfeld als Textur: Rasenstreifen, Linien (Law 1), Malfeld */
function pitchTexture(): THREE.CanvasTexture {
  const S = 16, cv = document.createElement('canvas');
  cv.width = FW * S; cv.height = FH * S;
  const c = cv.getContext('2d')!;
  for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#43a94a' : '#4fbb54'; c.fillRect(i * 10 * S, 0, 10 * S, FH * S); }
  // Malfelder etwas dunkler
  c.fillStyle = 'rgba(0,40,0,.18)'; c.fillRect(0, 0, 10 * S, FH * S); c.fillRect(110 * S, 0, 10 * S, FH * S);
  c.strokeStyle = '#f4f6f0'; c.lineWidth = 0.14 * S;
  const line = (x1: number, y1: number, x2: number, y2: number, dash?: number[]) => { c.setLineDash(dash ? dash.map(d => d * S) : []); c.beginPath(); c.moveTo(x1 * S, y1 * S); c.lineTo(x2 * S, y2 * S); c.stroke(); };
  c.strokeRect(0.1 * S, 0.1 * S, (FW - 0.2) * S, (FH - 0.2) * S);
  for (const x of [10, 110, 32, 88, 60]) line(x, 0, x, FH);
  for (const x of [50, 70]) line(x, 0, x, FH, [2, 1.6]);
  for (const x of [15, 105]) line(x, 0, x, FH, [1, 2]);
  for (const y of [5, 15, 55, 65]) line(10, y, 110, y, [1, 4]);
  // Werbebanden-Logo in der Mitte
  c.setLineDash([]); c.fillStyle = 'rgba(255,255,255,.08)'; c.beginPath(); c.arc(60 * S, 35 * S, 6 * S, 0, Math.PI * 2); c.fill();
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Zuschauer auf den Tribünen: bunte Punkte */
function crowdTexture(home: string, away: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#1b2026'; c.fillRect(0, 0, 512, 64);
  const cols = [home, home, home, away, '#d9d9d9', '#30343a', '#8a6d4b', '#c9a27c'];
  for (let i = 0; i < 1400; i++) { c.fillStyle = cols[(i * 7919) % cols.length]; c.fillRect((i * 37) % 512, ((i * 13) % 16) * 4, 3, 3); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.repeat.set(6, 1); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function numberSprite(n: number, ink: string, bg: string): THREE.Sprite {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = bg; c.beginPath(); c.arc(32, 32, 28, 0, Math.PI * 2); c.fill();
  c.lineWidth = 4; c.strokeStyle = ink; c.stroke();
  c.fillStyle = ink; c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 32, 34);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(0.62, 0.62, 1); s.position.y = 2.5; s.renderOrder = 5;
  return s;
}

export class Scene3D {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.5, 900);
  private controls: OrbitControls;
  private bodies = new Map<string, Body>();
  private ball: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private kits: { h: Kit; g: Kit };
  private look = new THREE.Vector3(60, 0, 35);
  private camPos = new THREE.Vector3(60, 30, -40);
  private ro: ResizeObserver;
  mode: CamMode = 'tv';
  /** Angriffsrichtung für die Kamera „hinter dem Ball“ (+1: nach rechts) */
  attackDir = 1;

  private el: HTMLElement;

  constructor(el: HTMLElement, kits: { h: Kit; g: Kit }) {
    this.el = el;
    this.kits = kits;
    const lowPower = Math.min(window.devicePixelRatio || 1, 2) * el.clientWidth > 1800 || /Android|iPhone/.test(navigator.userAgent);
    this.renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';

    const sc = this.scene;
    sc.background = skyTexture();
    sc.fog = new THREE.Fog('#cfe8ff', 220, 480);
    sc.add(new THREE.HemisphereLight('#ffffff', '#4a7a3a', 1.6));
    const sun = new THREE.DirectionalLight('#fff3d6', 2.6);
    sun.position.set(30, 80, -50); sun.target.position.set(60, 0, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 60, bottom: -60, near: 10, far: 220 });
    sc.add(sun, sun.target);

    // Rasen rund ums Feld und das Spielfeld
    const surround = new THREE.Mesh(new THREE.PlaneGeometry(FW + 30, FH + 26), toon({ color: '#3fa34a' }));
    surround.rotation.x = -Math.PI / 2; surround.position.set(FW / 2, -0.02, FH / 2); surround.receiveShadow = true;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), toon({ map: pitchTexture() }));
    pitch.rotation.x = -Math.PI / 2; pitch.position.set(FW / 2, 0, FH / 2); pitch.receiveShadow = true;
    sc.add(surround, pitch);

    // Malstangen (Law 1: 5,6 m auseinander, Querlatte auf 3 m), mit Polstern
    const white = toon({ color: '#ffffff' });
    const pad = toon({ color: kits.h.color });
    for (const x of [10, 110]) {
      for (const dy of [-2.8, 2.8]) {
        const up = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 16, 8), white); up.position.set(x, 8, 35 + dy); up.castShadow = true; sc.add(up);
        const pd = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2, 10), pad); pd.position.set(x, 1, 35 + dy); sc.add(pd);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.6, 8), white); bar.rotation.x = Math.PI / 2; bar.position.set(x, 3, 35); bar.castShadow = true; sc.add(bar);
    }

    // Tribünen: vier Ränge mit Publikum, Werbebanden
    const crowd = toon({ map: crowdTexture(kits.h.color, kits.g.color) });
    const concrete = toon({ color: '#7d8796' });
    // Die Ränge steigen vom Feld weg an (lokal −z zeigt nach außen); die Haupttribüne (TV-Kamera) ohne Dach
    const stand = (cx: number, cz: number, len: number, rot: number, roof = true) => {
      const g = new THREE.Group();
      for (let r = 0; r < 4; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(len, 2.2 * (r + 1), 4), [concrete, concrete, crowd, concrete, crowd, concrete]);
        step.position.set(0, 1.1 * (r + 1), -r * 4); g.add(step);
      }
      if (roof) { const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.4, 16), concrete); top.position.set(0, 13, -7); g.add(top); }
      const board = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.2), toon({ color: kits.h.edge })); board.position.set(0, 0.45, 3); g.add(board);
      g.position.set(cx, 0, cz); g.rotation.y = rot; sc.add(g);
    };
    stand(FW / 2, -10, FW + 10, 0, false);
    stand(FW / 2, FH + 10, FW + 10, Math.PI);
    stand(-12, FH / 2, FH + 6, Math.PI / 2);
    stand(FW + 12, FH / 2, FH + 6, -Math.PI / 2);

    // Ball: Ellipsoid mit Schattenfleck
    this.ball = outline(new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), toon({ color: '#fff6dc' })), 0.03);
    this.ball.scale.set(1.55, 1, 1); this.ball.castShadow = true;
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.25, 12), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.3 }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    sc.add(this.ball, this.ballShadow);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.maxPolarAngle = Math.PI / 2 - 0.05; this.controls.minDistance = 4; this.controls.maxDistance = 220;
    this.controls.enabled = false;

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
  }

  private resize(): void {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    // Hochformat (Handy): weiterer Bildwinkel, damit die Szene in der Breite Platz hat
    this.camera.aspect = w / h; this.camera.fov = w < h ? 62 : 38; this.camera.updateProjectionMatrix();
  }

  setMode(m: CamMode): void {
    this.mode = m;
    this.controls.enabled = m === 'free';
    if (m === 'free') this.controls.target.copy(this.look);
  }

  private body(p: P3): Body {
    let b = this.bodies.get(p.id);
    if (b) return b;
    const kit = this.kits[p.team];
    const shirt = toon({ color: kit.color }), shorts = toon({ color: kit.edge }), sock = toon({ color: kit.color });
    const skin = toon({ color: ['#ffd9bd', '#f0b98f', '#c98a5e', '#8a5636'][p.n % 4] });
    const hair = toon({ color: HAIR[(p.n * 3 + (p.team === 'h' ? 0 : 2)) % HAIR.length] });
    const boot = toon({ color: '#20202a' });
    const g = new THREE.Group();
    // Anime-Proportionen: etwas größerer Kopf, schlanke Glieder; Stürmer kräftiger
    const wide = p.n <= 8 ? 1.18 : 1;
    const torso = new THREE.Group(); torso.position.y = 0.98; g.add(torso);
    const chest = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.27 * wide, 0.2 * wide, 0.66, 12), shirt)); chest.position.y = 0.36; torso.add(chest);
    const hip = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.21 * wide, 0.22 * wide, 0.26, 12), shorts)); hip.position.y = -0.05; torso.add(hip);
    const head = outline(new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), skin), 0.025); head.position.y = 0.9; torso.add(head);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.215, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair); cap.position.y = 0.92; cap.rotation.z = 0.25; torso.add(outline(cap, 0.02));
    // Augen: zwei große dunkle Ovale mit Glanzpunkt, Blick in Laufrichtung (+x)
    const eyeM = new THREE.MeshBasicMaterial({ color: '#1a1424' }), shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (const z of [-0.075, 0.075]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), eyeM); e.scale.set(0.5, 1.35, 1); e.position.set(0.185, 0.9, z); torso.add(e);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), shine); h.position.set(0.2, 0.93, z + 0.01); torso.add(h);
    }
    const limb = (r1: number, r2: number, len: number, m: THREE.Material) => { const geo = new THREE.CylinderGeometry(r1, r2, len, 8); geo.translate(0, -len / 2, 0); return outline(new THREE.Mesh(geo, m), 0.02); };
    const leg = (z: number) => {
      const hipJ = new THREE.Group(); hipJ.position.set(0, 0.86, z);
      const thigh = limb(0.085 * wide, 0.07, 0.44, shorts); hipJ.add(thigh);
      const knee = new THREE.Group(); knee.position.y = -0.44; hipJ.add(knee);
      knee.add(limb(0.065, 0.055, 0.42, sock));
      const foot = outline(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.1), boot), 0.015); foot.position.set(0.05, -0.43, 0); knee.add(foot);
      g.add(hipJ);
      return [hipJ, knee] as const;
    };
    const [legL, shinL] = leg(-0.11), [legR, shinR] = leg(0.11);
    const arm = (z: number) => { const j = new THREE.Group(); j.position.set(0, 0.62, z * wide); j.add(limb(0.06, 0.05, 0.6, skin)); const sl = limb(0.075, 0.07, 0.2, shirt); j.add(sl); torso.add(j); return j; };
    const armL = arm(-0.31), armR = arm(0.31);
    g.traverse(o => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material !== INK) o.castShadow = true; });
    g.add(numberSprite(p.n, kit.ink, kit.color));
    this.scene.add(g);
    b = { g, legL, legR, shinL, shinR, armL, armR, torso, last: null, heading: p.team === 'h' ? 0 : Math.PI, phase: 0, speed: 0, team: p.team };
    this.bodies.set(p.id, b);
    return b;
  }

  /** Neue Lage: Spieler, Ball (z = Höhe in m), dt = vergangene Zeit in s (für Laufanimation und Kamera) */
  update(players: P3[], ball: { x: number; y: number; z: number }, dt: number, snap = false): void {
    for (const p of players) {
      const b = this.body(p);
      b.g.visible = p.on;
      if (!p.on) { b.last = null; continue; }
      if (b.last && !snap && dt > 0) {
        const dx = p.x - b.last.x, dy = p.y - b.last.y, d = Math.hypot(dx, dy), v = d / dt;
        b.speed = b.speed * 0.8 + Math.min(v, 11) * 0.2;
        if (d > 0.02) {
          const want = Math.atan2(dy, dx);
          let diff = want - b.heading; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
          b.heading += diff * Math.min(1, dt * 8);
        }
        b.phase += dt * (2 + b.speed * 1.2);
      } else if (snap) b.speed = 0;
      b.last = { x: p.x, y: p.y };
      b.g.position.set(p.x, 0, p.y);
      // Blickrichtung: Engine-x → three X, Engine-y → three Z
      b.g.rotation.y = -b.heading;
      // Laufzyklus: Oberschenkel schwingen, Knie beugen sich in der Rückholphase, Arme gegengleich angewinkelt
      const amp = Math.min(1, b.speed / 6), sw = amp * 0.85 * Math.sin(b.phase);
      b.legL.rotation.z = sw; b.legR.rotation.z = -sw;
      b.shinL.rotation.z = -amp * 1.2 * Math.max(0, -Math.sin(b.phase)) - 0.05;
      b.shinR.rotation.z = -amp * 1.2 * Math.max(0, Math.sin(b.phase)) - 0.05;
      b.armL.rotation.z = -sw * 0.9; b.armR.rotation.z = sw * 0.9;
      b.armL.rotation.x = 0.12; b.armR.rotation.x = -0.12;
      // Beim Sprinten deutlich nach vorn gelehnt, federnder Schritt; im Stand leichtes Atmen
      b.torso.rotation.z = -amp * 0.28;
      b.g.position.y = Math.abs(Math.sin(b.phase)) * amp * 0.08;
      if (amp < 0.1) b.torso.scale.y = 1 + Math.sin(performance.now() / 600 + b.heading * 3) * 0.012;
    }
    this.ball.position.set(ball.x, Math.max(0.15, ball.z), ball.y);
    this.ball.rotation.z += dt * (ball.z > 1.3 ? 9 : 0);
    this.ballShadow.position.set(ball.x, 0.02, ball.y);
    this.moveCamera(ball, dt, snap);
  }

  private moveCamera(ball: { x: number; y: number; z: number }, dt: number, snap: boolean): void {
    if (this.mode === 'free') { this.controls.update(); return; }
    const k = snap ? 1 : 1 - Math.exp(-dt * 2.2);
    const tgt = new THREE.Vector3(ball.x, Math.min(ball.z, 8) * 0.5, ball.y);
    let pos: THREE.Vector3;
    if (this.mode === 'tv') pos = new THREE.Vector3(Math.min(Math.max(ball.x, 18), 102), 19, -17);
    else if (this.mode === 'end') pos = new THREE.Vector3(this.attackDir > 0 ? 126 : -6, 11, 35 + (ball.y - 35) * 0.5);
    else pos = new THREE.Vector3(ball.x - this.attackDir * 15, 6.5, ball.y + (35 - ball.y) * 0.15);
    this.look.lerp(tgt, k);
    this.camPos.lerp(pos, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.look);
  }

  render(): void { this.renderer.render(this.scene, this.camera); }

  destroy(): void {
    this.ro.disconnect();
    this.controls.dispose();
    this.scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) for (const x of Array.isArray(mat) ? mat : [mat]) { if (x === INK) continue; (x as THREE.MeshToonMaterial).map?.dispose(); x.dispose(); }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
