import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Crowd, Kit, TeamId } from '@rugby/shared';
import { Officials, refKit } from './officials.ts';

/**
 * 3D-Stadion für Wiederholungen und die 3D-Spielansicht.
 * Koordinaten wie in der Engine: 1 Einheit = 1 m, Feld 120 × 70 (x längs, y quer). In three.js: X = x, Z = y, Y = Höhe.
 */

export type CamMode = 'tv' | 'ball' | 'end' | 'free' | 'fixed';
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
export const toon = (o: { color?: THREE.ColorRepresentation; map?: THREE.Texture }) => new THREE.MeshToonMaterial({ ...o, gradientMap: ramp() });
const INK = new THREE.MeshBasicMaterial({ color: '#15121c', side: THREE.BackSide });
/** Kontur: dieselbe Form etwas größer, nur die Rückseiten in Tinte (Inverted Hull) */
export function outline(m: THREE.Mesh, w = 0.035): THREE.Mesh {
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
  readonly scene = new THREE.Scene();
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

  private officials = new Officials();
  /** Trainingsplatz: ohne Tribünen, Publikum und Schiedsrichter */
  private training = false;
  private refBodies: Body[] = [];
  private fans: { mesh: THREE.InstancedMesh; heads: THREE.InstancedMesh; base: THREE.Matrix4[]; frame: number } | null = null;
  /** Zuschauerzahl und Plätze (für die Anzeige) */
  readonly attendance: { fans: number; capacity: number } | null;

  constructor(el: HTMLElement, kits: { h: Kit; g: Kit }, extra: { crowd?: Crowd; names?: Record<TeamId, string>; training?: boolean } = {}) {
    this.el = el;
    this.kits = kits;
    this.training = !!extra.training;
    this.attendance = extra.crowd ? { fans: extra.crowd.fans.h + extra.crowd.fans.g, capacity: extra.crowd.capacity } : null;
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

    // Tribünen: vier Ränge mit Sitzreihen, Werbebanden; die Zuschauer stehen als eigene Figuren darauf
    const crowd = toon({ map: crowdTexture('#3a4250', '#4a5260') });
    const concrete = toon({ color: '#7d8796' });
    const seats: { p: THREE.Vector3; stand: number }[] = [];
    let standNo = 0;
    // Die Ränge steigen vom Feld weg an (lokal −z zeigt nach außen); die Haupttribüne (TV-Kamera) ohne Dach.
    // Größe nach Stadion: kleine Plätze haben zwei Ränge und keine Kurven, Arenen bis zu acht Ränge
    const cap = extra.crowd?.capacity ?? 5000, look = extra.crowd?.look;
    const rows = cap < 1500 ? 2 : cap < 4000 ? 3 : cap < 9000 ? 4 : cap < 18000 ? 5 : cap < 35000 ? 6 : 8;
    const endRows = cap < 1500 ? 0 : cap < 4000 ? 2 : rows;
    const roofSide = look ? look.roof >= 1 : cap >= 3000, roofEnds = look ? look.roof >= 2 : cap >= 9000;
    const stand = (cx: number, cz: number, len: number, rot: number, n: number, roof: boolean) => {
      const g = new THREE.Group();
      for (let r = 0; r < n; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(len, 2.2 * (r + 1), 4), [concrete, concrete, crowd, concrete, crowd, concrete]);
        step.position.set(0, 1.1 * (r + 1), -r * 4); g.add(step);
      }
      if (roof) {
        const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.4, n * 4), concrete); top.position.set(0, 2.2 * n + 4.2, -(n * 4) / 2 + 2); g.add(top);
        for (const x of [-len / 2 + 1, len / 2 - 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.2 * n + 4.2, 0.4), concrete); post.position.set(x, (2.2 * n + 4.2) / 2, -(n - 1) * 4 - 1.5); g.add(post); }
      }
      const board = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.2), toon({ color: kits.h.edge })); board.position.set(0, 0.45, 3); g.add(board);
      g.position.set(cx, 0, cz); g.rotation.y = rot; sc.add(g);
      g.updateMatrixWorld(true);
      // Plätze: alle 0,9 m ein Zuschauer, zwei Reihen je Rang
      for (let r = 0; r < n; r++) for (const dz of [0.9, -0.9]) for (let x = -len / 2 + 1; x <= len / 2 - 1; x += 0.9) {
        seats.push({ p: g.localToWorld(new THREE.Vector3(x + (r % 2) * 0.45, 2.2 * (r + 1), -r * 4 + dz)), stand: standNo });
      }
      standNo++;
    };
    if (!this.training) {
      stand(FW / 2, -10, FW + 10, 0, rows, false);
      stand(FW / 2, FH + 10, FW + 10, Math.PI, rows, roofSide);
      // Ohne Kurventribüne: Wiese mit Werbebande, die Gästefans stehen dann auf der Gegengerade
      if (endRows) stand(-12, FH / 2, FH + 6, Math.PI / 2, endRows, roofEnds);
      else standNo++;
      if (endRows) stand(FW + 12, FH / 2, FH + 6, -Math.PI / 2, endRows, roofEnds);
      // Flutlicht: Masten in den vier Ecken (TV-Flutlicht höher und heller)
      const lights = look?.lights ?? (cap >= 3000 ? 1 : 0);
      if (lights) {
        const mast = toon({ color: '#b8c0cc' }), lamp = new THREE.MeshBasicMaterial({ color: '#fffbe0' });
        const h = 22 + lights * 8 + rows * 2;
        for (const [x, z] of [[-16, -14], [FW + 16, -14], [-16, FH + 14], [FW + 16, FH + 14]]) {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, h, 8), mast); m.position.set(x, h / 2, z); sc.add(m);
          const head = new THREE.Mesh(new THREE.BoxGeometry(4 + lights * 2, 2, 0.5), lamp); head.position.set(x, h, z); head.lookAt(FW / 2, 0, FH / 2); sc.add(head);
        }
      }
      // Anzeigetafel bzw. Videowand hinter dem linken Mal
      const board = look?.scoreboard ?? (cap >= 5000 ? 1 : 0);
      if (board) {
        const w = board >= 2 ? 22 : 12, hh = board >= 2 ? 9 : 5, y = 2.2 * Math.max(endRows, 2) + hh / 2 + 3;
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.6, hh + 1, w + 1), toon({ color: '#222831' })); frame.position.set(-14 - endRows * 4, y, FH / 2); sc.add(frame);
        const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
        const c2 = cv.getContext('2d')!;
        c2.fillStyle = board >= 2 ? '#0b2540' : '#111'; c2.fillRect(0, 0, 512, 256);
        c2.fillStyle = '#ffd400'; c2.font = 'bold 72px sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
        c2.fillText(extra.names ? `${extra.names.h.slice(0, 3).toUpperCase()}  –  ${extra.names.g.slice(0, 3).toUpperCase()}` : 'RUGBY', 256, 128);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv) }));
        scr.position.set(-13.6 - endRows * 4, y, FH / 2); scr.rotation.y = Math.PI / 2; sc.add(scr);
        // Stützen
        for (const dz of [-w / 3, w / 3]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, y, 0.5), toon({ color: '#3a4250' })); leg.position.set(-14.2 - endRows * 4, y / 2, FH / 2 + dz); sc.add(leg); }
      }
      this.buildFans(seats, extra.crowd ?? null, extra.names ?? null);
    } else {
      // Trainingsgelände: Bäume hinter einem Zaun
      const trunk = toon({ color: '#7a5233' }), leaf = toon({ color: '#2f9e44' }), fence = toon({ color: '#e8e8e8' });
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2, x = FW / 2 + Math.cos(a) * 95, z = FH / 2 + Math.sin(a) * 62;
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 4, 6), trunk); t.position.set(x, 2, z); sc.add(t);
        const l = outline(new THREE.Mesh(new THREE.ConeGeometry(3.5, 8, 7), leaf), 0.12); l.position.set(x, 7.5, z); sc.add(l);
      }
      for (const z of [-6, FH + 6]) { const f = new THREE.Mesh(new THREE.BoxGeometry(FW + 20, 1.1, 0.15), fence); f.position.set(FW / 2, 0.55, z); sc.add(f); }
    }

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

  private body(p: P3, own?: Kit, flag?: string): Body {
    let b = own ? undefined : this.bodies.get(p.id);
    if (b) return b;
    const kit = own ?? this.kits[p.team];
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
    if (!own) g.add(numberSprite(p.n, kit.ink, kit.color));
    // Assistent: Fahne in der rechten Hand
    if (flag) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6), toon({ color: '#ddd' })); stick.position.set(0.05, -0.75, 0); armR.add(stick);
      const cloth = outline(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.01), toon({ color: flag })), 0.01); cloth.position.set(0.2, -0.5, 0); armR.add(cloth);
    }
    this.scene.add(g);
    b = { g, legL, legR, shinL, shinR, armL, armR, torso, last: null, heading: p.team === 'h' ? 0 : Math.PI, phase: 0, speed: 0, team: p.team };
    if (!own) this.bodies.set(p.id, b);
    return b;
  }

  /** Neue Lage: Spieler, Ball (z = Höhe in m), dt = vergangene Zeit in s (für Laufanimation und Kamera) */
  /** Eine Figur an ihre neue Stelle setzen und den Laufzyklus fortführen; face: Blickziel, wenn sie fast steht */
  private animate(b: Body, x: number, y: number, dt: number, snap: boolean, face?: { x: number; y: number }): void {
    if (b.last && !snap && dt > 0) {
      const dx = x - b.last.x, dy = y - b.last.y, d = Math.hypot(dx, dy), v = d / dt;
      b.speed = b.speed * 0.8 + Math.min(v, 11) * 0.2;
      let want: number | null = d > 0.02 ? Math.atan2(dy, dx) : null;
      if (face && b.speed < 1.5) want = Math.atan2(face.y - y, face.x - x);
      if (want !== null) {
        let diff = want - b.heading; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
        b.heading += diff * Math.min(1, dt * 8);
      }
      b.phase += dt * (2 + b.speed * 1.2);
    } else if (snap) b.speed = 0;
    b.last = { x, y };
    b.g.position.set(x, 0, y);
    // Blickrichtung: Engine-x → three X, Engine-y → three Z
    b.g.rotation.y = -b.heading; b.g.rotation.z = 0;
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
    b.torso.scale.y = amp < 0.1 ? 1 + Math.sin(performance.now() / 600 + b.heading * 3) * 0.012 : 1;
  }

  update(players: P3[], ball: { x: number; y: number; z: number }, dt: number, snap = false): void {
    for (const p of players) {
      const b = this.body(p);
      b.g.visible = p.on;
      if (!p.on) { b.last = null; continue; }
      this.animate(b, p.x, p.y, dt, snap);
    }
    // Schiedsrichter und Assistenten (Law 6): bewegen sich mit dem Spiel, schauen zum Ball
    if (this.training) { this.placeBall(ball, dt); this.moveCamera(ball, dt, snap); return; }
    if (!this.refBodies.length) {
      const rk = refKit(this.kits);
      this.refBodies = [
        this.body({ id: 'ref', team: 'h', n: 0, x: 0, y: 0, on: true }, rk),
        this.body({ id: 'ar1', team: 'h', n: 0, x: 0, y: 0, on: true }, rk, '#ffd400'),
        this.body({ id: 'ar2', team: 'h', n: 0, x: 0, y: 0, on: true }, rk, '#ffd400'),
      ];
    }
    const o = this.officials;
    o.update(ball, this.attackDir, dt, snap || !this.refBodies[0].last);
    [o.ref, o.ar[0], o.ar[1]].forEach((q, i) => this.animate(this.refBodies[i], q.x, q.y, dt, snap, ball));
    this.cheer(dt);
    this.placeBall(ball, dt);
    this.diveStep();
    this.moveCamera(ball, dt, snap);
  }

  /**
   * Hechtsprung ins Malfeld: Der Ballträger fliegt nach vorn, der Körper liegt waagerecht,
   * die Arme strecken den Ball voraus und drücken ihn auf den Boden (Law 21: Ablegen mit Druck nach unten).
   * u = Fortschritt 0 bis 1 (Absprung, Flug, Landung, Rutschen); null = keine Ablage.
   */
  dive: { id: string; u: number } | null = null;
  private diveStep(): void {
    const d = this.dive, b = d ? this.bodies.get(d.id) : undefined;
    if (!d || !b || !b.g.visible) return;
    const u = Math.min(1, Math.max(0, d.u));
    const fly = Math.min(1, u / 0.42), land = Math.min(1, Math.max(0, (u - 0.42) / 0.58));
    const lean = 1 - (1 - fly) ** 2;
    // Nach vorn kippen (um die Füße) bis fast waagerecht, im Flug kurz angehoben, nach der Landung ein Stück rutschen
    const ang = 1.47 * lean, fwd = 1.9 * fly + 0.7 * (1 - (1 - land) ** 2);
    // Richtung: überwiegend aufs Malfeld zu (Angriffsrichtung), etwas in Laufrichtung
    let hx = this.attackDir + Math.cos(b.heading) * 0.5, hy = Math.sin(b.heading) * 0.5;
    const hl = Math.hypot(hx, hy) || 1; hx /= hl; hy /= hl;
    b.g.rotation.y = -Math.atan2(hy, hx);
    const lift = Math.sin(Math.PI * fly) * 0.45 * (1 - land);
    b.g.position.set(b.g.position.x + hx * fwd, 0.22 * lean + lift, b.g.position.z + hy * fwd);
    b.g.rotation.z = -ang;
    b.torso.rotation.z = 0;
    b.armL.rotation.z = b.armR.rotation.z = 2.75 * lean; b.armL.rotation.x = 0.1; b.armR.rotation.x = -0.1;
    b.legL.rotation.z = 0.15 * lean; b.legR.rotation.z = 0.05 * lean; b.shinL.rotation.z = -0.25 * lean; b.shinR.rotation.z = -0.1 * lean;
    // Ball in beiden Händen vor dem Kopf; nach der Landung am Boden
    b.g.updateMatrixWorld(true);
    const hand = new THREE.Vector3(0, -0.62, 0.31);
    b.armR.localToWorld(hand);
    const hand2 = new THREE.Vector3(0, -0.62, -0.31); b.armL.localToWorld(hand2);
    hand.add(hand2).multiplyScalar(0.5);
    this.ball.position.set(hand.x, Math.max(0.15, hand.y), hand.z);
    this.ballShadow.position.set(hand.x, 0.02, hand.z);
  }

  private placeBall(ball: { x: number; y: number; z: number }, dt: number): void {
    this.ball.position.set(ball.x, Math.max(0.15, ball.z), ball.y);
    this.ball.rotation.z += dt * (ball.z > 1.3 ? 9 : 0);
    this.ballShadow.position.set(ball.x, 0.02, ball.y);
  }

  /** Feste Kamera (Minispiele): Position und Blickpunkt in Feldkoordinaten (x, y) mit Höhe h */
  private fixedCam: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  setCamera(pos: { x: number; y: number; h: number }, look: { x: number; y: number; h: number }, snap = false): void {
    this.fixedCam = { pos: new THREE.Vector3(pos.x, pos.h, pos.y), look: new THREE.Vector3(look.x, look.h, look.y) };
    this.mode = 'fixed';
    if (snap) { this.camPos.copy(this.fixedCam.pos); this.look.copy(this.fixedCam.look); }
  }

  /** Eine Figur direkt steuern (Minispiele): legt sie beim ersten Aufruf an */
  pose(p: P3, dt: number, o: { snap?: boolean; face?: { x: number; y: number }; kit?: Kit; arms?: number; lift?: number } = {}): void {
    let b = this.extraBodies.get(p.id);
    if (!b) {
      b = this.body(p, o.kit);
      if (o.kit) b.g.add(numberSprite(p.n, o.kit.ink, o.kit.color));
      this.extraBodies.set(p.id, b);
    }
    b.g.visible = p.on;
    if (!p.on) return;
    this.animate(b, p.x, p.y, dt, !!o.snap, o.face);
    // Arme nach vorn oben strecken (Fangen, Einwurf, Ansage), Figur anheben (Lineout-Springer)
    if (o.arms) { b.armL.rotation.z = b.armR.rotation.z = o.arms * 2.7; b.armL.rotation.x = b.armR.rotation.x = 0; }
    if (o.lift) b.g.position.y = o.lift;
  }
  private extraBodies = new Map<string, Body>();

  /** Nur Ball und Kamera bewegen (Minispiele) */
  frame(ball: { x: number; y: number; z: number }, dt: number, snap = false): void {
    this.placeBall(ball, dt);
    this.moveCamera(ball, dt, snap);
  }

  private moveCamera(ball: { x: number; y: number; z: number }, dt: number, snap: boolean): void {
    if (this.mode === 'free') { this.controls.update(); return; }
    if (this.mode === 'fixed' && this.fixedCam) {
      const k = snap ? 1 : 1 - Math.exp(-dt * 3);
      this.camPos.lerp(this.fixedCam.pos, k); this.look.lerp(this.fixedCam.look, k);
      this.camera.position.copy(this.camPos); this.camera.lookAt(this.look);
      return;
    }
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

  /**
   * Publikum: so viele Figuren wie Zuschauer im Verhältnis zur Stadiongröße (jeder Platz hier steht für viele echte).
   * Gästefans sitzen als Block in der Kurve hinter dem rechten Mal, Heimfans verteilen sich über die übrigen Tribünen.
   * Dazu Spruchbänder in den Vereinsfarben.
   */
  private buildFans(seats: { p: THREE.Vector3; stand: number }[], crowd: Crowd | null, names: Record<TeamId, string> | null): void {
    const cap = crowd?.capacity ?? 1, fill = crowd ? Math.min(1, (crowd.fans.h + crowd.fans.g) / cap) : 0.6;
    const away = crowd ? crowd.fans[crowd.home === 'h' ? 'g' : 'h'] / Math.max(1, crowd.fans.h + crowd.fans.g) : 0.1;
    const homeTeam: TeamId = crowd?.home ?? 'h', awayTeam: TeamId = homeTeam === 'h' ? 'g' : 'h';
    // Feste Zufallsreihenfolge (gleiches Stadion bei jedem Öffnen)
    let r = 12345; const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const order = seats.map((s, i) => ({ s, k: rnd() - (s.stand === 0 ? 0.25 : 0), i })).sort((a, b) => a.k - b.k);
    const n = Math.round(seats.length * fill), nAway = Math.round(n * away);
    const awayStand = seats.some(x => x.stand === 3) ? 3 : 1;
    const awaySeats = order.filter(o => o.s.stand === awayStand).slice(0, nAway);
    const taken = new Set(awaySeats.map(o => o.i));
    const homeSeats = order.filter(o => !taken.has(o.i)).slice(0, n - awaySeats.length);
    const all = [...homeSeats.map(o => ({ ...o, t: homeTeam })), ...awaySeats.map(o => ({ ...o, t: awayTeam }))];
    if (!all.length) return;
    const body = new THREE.CylinderGeometry(0.2, 0.24, 0.75, 6); body.translate(0, 0.375, 0);
    const head = new THREE.SphereGeometry(0.15, 8, 6); head.translate(0, 0.92, 0);
    const mat = toon({ color: '#ffffff' }), hmat = toon({ color: '#ffffff' });
    const mesh = new THREE.InstancedMesh(body, mat, all.length), heads = new THREE.InstancedMesh(head, hmat, all.length);
    const skins = ['#ffd9bd', '#f0b98f', '#c98a5e', '#8a5636'].map(c => new THREE.Color(c));
    const neutral = ['#2c3e50', '#ecf0f1', '#7f8c8d', '#34495e'].map(c => new THREE.Color(c));
    const base: THREE.Matrix4[] = [];
    all.forEach((a, i) => {
      const m = new THREE.Matrix4().makeTranslation(a.s.p.x, a.s.p.y, a.s.p.z);
      base.push(m); mesh.setMatrixAt(i, m); heads.setMatrixAt(i, m);
      const kit = this.kits[a.t];
      // Fans tragen meist ihre Vereinsfarbe, einige neutral
      mesh.setColorAt(i, rnd() < 0.72 ? new THREE.Color(rnd() < 0.8 ? kit.color : kit.edge) : neutral[i % neutral.length]);
      heads.setColorAt(i, skins[i % skins.length]);
    });
    this.scene.add(mesh, heads);
    this.fans = { mesh, heads, base, frame: 0 };
    // Spruchbänder: vorn an den Rängen, Heimfans auf den Längsseiten, Gästefans in ihrer Kurve
    if (names) {
      const hn = names[homeTeam], an = names[awayTeam], hk = this.kits[homeTeam], ak = this.kits[awayTeam];
      const banner = (text: string, kit: Kit, x: number, z: number, rot: number, w = 9) => {
        const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
        const c = cv.getContext('2d')!;
        c.fillStyle = kit.color; c.fillRect(0, 0, 512, 96);
        c.strokeStyle = kit.edge; c.lineWidth = 10; c.strokeRect(5, 5, 502, 86);
        c.fillStyle = kit.ink; c.font = 'bold 44px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        let fs = 44; while (c.measureText(text).width > 480 && fs > 20) { fs -= 2; c.font = `bold ${fs}px sans-serif`; }
        c.fillText(text, 256, 50);
        const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 96 / 512), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
        m.position.set(x, 2.6, z); m.rotation.y = rot; this.scene.add(m);
      };
      const short = (s: string) => s.split(' ').sort((a, b) => b.length - a.length)[0];
      banner(`Allez ${short(hn)}!`, hk, 30, FH + 7.4, Math.PI);
      banner(`${hn} ❤`, hk, 75, FH + 7.4, Math.PI, 10);
      banner(`Wir sind ${short(hn)}!`, hk, 100, FH + 7.4, Math.PI);
      banner(`Auf geht's ${short(hn)}!`, hk, 25, -7.4, 0);
      banner(`Unsere Stadt, unser Team`, hk, 95, -7.4, 0, 10);
      banner(`${hn} Fanclub`, hk, -9.4, 20, Math.PI / 2);
      if (awaySeats.length) {
        banner(`${an} ist hier!`, ak, FW + 9.4, 32, -Math.PI / 2);
        banner(`Forza ${short(an)}!`, ak, FW + 9.4, 46, -Math.PI / 2, 7);
      }
    }
  }

  /** Publikum wippt leicht (alle drei Bilder ein Teil der Figuren, das schont schwache Geräte) */
  private cheer(dt: number): void {
    const f = this.fans; if (!f || dt <= 0) return;
    f.frame++;
    const t = performance.now() / 1000, m = new THREE.Matrix4();
    for (let i = f.frame % 3; i < f.base.length; i += 3) {
      m.copy(f.base[i]); m.elements[13] += Math.max(0, Math.sin(t * 3 + i * 1.7)) * 0.12;
      f.mesh.setMatrixAt(i, m); f.heads.setMatrixAt(i, m);
    }
    f.mesh.instanceMatrix.needsUpdate = true; f.heads.instanceMatrix.needsUpdate = true;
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
