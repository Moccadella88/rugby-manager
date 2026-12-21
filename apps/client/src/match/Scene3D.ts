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

interface Body {
  g: THREE.Group;
  legL: THREE.Mesh; legR: THREE.Mesh; armL: THREE.Mesh; armR: THREE.Mesh;
  last: { x: number; y: number } | null;
  heading: number; phase: number; speed: number;
  team: TeamId;
}

/** Spielfeld als Textur: Rasenstreifen, Linien (Law 1), Malfeld */
function pitchTexture(): THREE.CanvasTexture {
  const S = 16, cv = document.createElement('canvas');
  cv.width = FW * S; cv.height = FH * S;
  const c = cv.getContext('2d')!;
  for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#3f8a3c' : '#47963f'; c.fillRect(i * 10 * S, 0, 10 * S, FH * S); }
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
  s.scale.set(0.9, 0.9, 1); s.position.y = 2.45; s.renderOrder = 5;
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
    sc.background = new THREE.Color('#8fb8de');
    sc.fog = new THREE.Fog('#8fb8de', 180, 420);
    sc.add(new THREE.HemisphereLight('#dfeeff', '#3a5a2a', 1.1));
    const sun = new THREE.DirectionalLight('#fff6e0', 2.2);
    sun.position.set(30, 80, -50); sun.target.position.set(60, 0, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 60, bottom: -60, near: 10, far: 220 });
    sc.add(sun, sun.target);

    // Rasen rund ums Feld und das Spielfeld
    const surround = new THREE.Mesh(new THREE.PlaneGeometry(FW + 30, FH + 26), new THREE.MeshLambertMaterial({ color: '#3b7a36' }));
    surround.rotation.x = -Math.PI / 2; surround.position.set(FW / 2, -0.02, FH / 2); surround.receiveShadow = true;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), new THREE.MeshLambertMaterial({ map: pitchTexture() }));
    pitch.rotation.x = -Math.PI / 2; pitch.position.set(FW / 2, 0, FH / 2); pitch.receiveShadow = true;
    sc.add(surround, pitch);

    // Malstangen (Law 1: 5,6 m auseinander, Querlatte auf 3 m), mit Polstern
    const white = new THREE.MeshLambertMaterial({ color: '#f5f5f5' });
    const pad = new THREE.MeshLambertMaterial({ color: kits.h.color });
    for (const x of [10, 110]) {
      for (const dy of [-2.8, 2.8]) {
        const up = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 16, 8), white); up.position.set(x, 8, 35 + dy); up.castShadow = true; sc.add(up);
        const pd = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2, 10), pad); pd.position.set(x, 1, 35 + dy); sc.add(pd);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.6, 8), white); bar.rotation.x = Math.PI / 2; bar.position.set(x, 3, 35); bar.castShadow = true; sc.add(bar);
    }

    // Tribünen: vier Ränge mit Publikum, Werbebanden
    const crowd = new THREE.MeshLambertMaterial({ map: crowdTexture(kits.h.color, kits.g.color) });
    const concrete = new THREE.MeshLambertMaterial({ color: '#5c6168' });
    // Die Ränge steigen vom Feld weg an (lokal −z zeigt nach außen); die Haupttribüne (TV-Kamera) ohne Dach
    const stand = (cx: number, cz: number, len: number, rot: number, roof = true) => {
      const g = new THREE.Group();
      for (let r = 0; r < 4; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(len, 2.2 * (r + 1), 4), [concrete, concrete, crowd, concrete, crowd, concrete]);
        step.position.set(0, 1.1 * (r + 1), -r * 4); g.add(step);
      }
      if (roof) { const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.4, 16), concrete); top.position.set(0, 13, -7); g.add(top); }
      const board = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.2), new THREE.MeshLambertMaterial({ color: kits.h.edge })); board.position.set(0, 0.45, 3); g.add(board);
      g.position.set(cx, 0, cz); g.rotation.y = rot; sc.add(g);
    };
    stand(FW / 2, -10, FW + 10, 0, false);
    stand(FW / 2, FH + 10, FW + 10, Math.PI);
    stand(-12, FH / 2, FH + 6, Math.PI / 2);
    stand(FW + 12, FH / 2, FH + 6, -Math.PI / 2);

    // Ball: Ellipsoid mit Schattenfleck
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), new THREE.MeshLambertMaterial({ color: '#f1e9d2' }));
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
    const shirt = new THREE.MeshLambertMaterial({ color: kit.color });
    const shorts = new THREE.MeshLambertMaterial({ color: kit.edge });
    const skin = new THREE.MeshLambertMaterial({ color: ['#e0b48e', '#c68a62', '#8d5a3b', '#f0c9a5'][p.n % 4] });
    const sock = new THREE.MeshLambertMaterial({ color: kit.color });
    const g = new THREE.Group();
    // Stürmer etwas breiter als die Hintermannschaft
    const wide = p.n <= 8 ? 1.15 : 1;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.27 * wide, 0.22 * wide, 0.72, 10), shirt); torso.position.y = 1.32;
    const hip = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * wide, 0.21 * wide, 0.3, 10), shorts); hip.position.y = 0.86;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), skin); head.position.y = 1.86;
    const legGeo = new THREE.CylinderGeometry(0.08, 0.065, 0.85, 6); legGeo.translate(0, -0.425, 0);
    const armGeo = new THREE.CylinderGeometry(0.065, 0.055, 0.65, 6); armGeo.translate(0, -0.325, 0);
    const legL = new THREE.Mesh(legGeo, sock), legR = new THREE.Mesh(legGeo, sock);
    legL.position.set(0, 0.85, -0.11); legR.position.set(0, 0.85, 0.11);
    const armL = new THREE.Mesh(armGeo, skin), armR = new THREE.Mesh(armGeo, skin);
    armL.position.set(0, 1.62, -0.31 * wide); armR.position.set(0, 1.62, 0.31 * wide);
    for (const m of [torso, hip, head, legL, legR, armL, armR]) { m.castShadow = true; g.add(m); }
    g.add(numberSprite(p.n, kit.ink, kit.color));
    this.scene.add(g);
    b = { g, legL, legR, armL, armR, last: null, heading: p.team === 'h' ? 0 : Math.PI, phase: 0, speed: 0, team: p.team };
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
      const sw = Math.min(1, b.speed / 6) * 0.75 * Math.sin(b.phase);
      b.legL.rotation.z = sw; b.legR.rotation.z = -sw;
      b.armL.rotation.z = -sw * 0.8; b.armR.rotation.z = sw * 0.8;
      // Leicht nach vorn gelehnt beim Sprinten, kleiner Hüpfer im Schritt
      b.g.children[0].rotation.z = -Math.min(1, b.speed / 8) * 0.18;
      b.g.position.y = Math.abs(Math.sin(b.phase)) * Math.min(1, b.speed / 6) * 0.06;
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
      if (mat) for (const x of Array.isArray(mat) ? mat : [mat]) { (x as THREE.MeshLambertMaterial).map?.dispose(); x.dispose(); }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
