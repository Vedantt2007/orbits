import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { BODIES, MOONS_OF } from '../data/bodies';
import type { CelestialBody, ViewpointId } from '../data/bodies';
import { bodyScaleFor, loadBodyTexture, makeRadialGlowTexture, mulberry32, setTextureAnisotropy, specularToRoughness } from './textures';
import { DitherShader } from './ditherShader';

export type StyleMode = 'color' | 'mono' | 'ditherColor';
export type QualityMode = 'standard' | 'ultra';

export interface EngineSettings {
  paused: boolean;
  spinEnabled: boolean;
  orbitEnabled: boolean;
  speed: number;
  orbitsVisible: boolean;
  labelsVisible: boolean;
  autoRotateOverview: boolean;
  styleMode: StyleMode;
  pixelSize: number;
  quality: QualityMode;
  fpsTarget: number;
  moonOrbitsVisible: boolean;
}

export interface EngineCallbacks {
  onSelect: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  onFps?: (fps: number, frameMs: number, draws: number) => void;
  onContextLost?: () => void;
  onLog?: (msg: string) => void;
}

interface BodyNode {
  body: CelestialBody;
  pivot: THREE.Group; // orbits local origin
  holder: THREE.Group; // sits at orbitR from pivot origin
  tiltGroup: THREE.Group;
  spinMesh: THREE.Mesh;
  clouds?: THREE.Mesh;
  atmosphere?: THREE.Mesh;
  ring?: THREE.Mesh;
  orbitLine?: THREE.LineLoop;
  moonPlane?: THREE.Group;
  phase: number;
  omega: number;
  spinOmega: number;
  material: THREE.MeshStandardMaterial;
  worldPos: THREE.Vector3;
}

interface CameraTransition {
  t: number;
  duration: number;
  fromOffset: THREE.Vector3;
  toOffset: THREE.Vector3;
  fromTarget: THREE.Vector3;
}

const DEG = Math.PI / 180;

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export class ObservatoryEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer;
  private ditherPass: ShaderPass;
  private resizeObs: ResizeObserver;

  private systemGroup = new THREE.Group();
  private labelLayer: HTMLDivElement;
  private labelEls = new Map<string, HTMLButtonElement>();
  private nodes = new Map<string, BodyNode>();
  private sunLight: THREE.PointLight;
  private beltGroup: THREE.Group;

  private lastLoopTime = performance.now();
  private raf = 0;
  private disposed = false;

  private settings: EngineSettings = {
    paused: false,
    spinEnabled: true,
    orbitEnabled: true,
    speed: 1,
    orbitsVisible: true,
    labelsVisible: true,
    autoRotateOverview: false,
    styleMode: 'color',
    pixelSize: 2.5,
    quality: 'standard',
    fpsTarget: 60,
    moonOrbitsVisible: true,
  };

  private orbitalTime = 0;
  private spinTime = 0;
  private simClock = 0;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private transition: CameraTransition | null = null;
  private lastFollowPos = new THREE.Vector3();

  private fpsFrames = 0;
  private fpsAccum = 0;
  private lowFpsStreak = 0;
  private currentDpr: number;
  private lastRenderWall = 0;
  private frameCount = 0;
  private readyResolved = false;
  private pointTex: THREE.Texture | null = null;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private downPos = { x: 0, y: 0 };
  private lastHoverCheck = 0;

  // scratch vectors
  private vA = new THREE.Vector3();
  private vB = new THREE.Vector3();
  private vC = new THREE.Vector3();
  private projV = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.currentDpr = Math.min(window.devicePixelRatio || 1, 1.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.info.autoReset = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06070b);
    this.scene.fog = new THREE.FogExp2(0x06070b, 0.00028);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 6000);
    this.camera.position.set(0, 108, 172);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 620;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.9;
    this.controls.target.set(0, 0, 0);

    // Lighting: point light at Sun with zero decay so outer planets stay lit
    this.sunLight = new THREE.PointLight(0xfff4e4, 3.1, 0, 0);
    this.sunLight.position.set(0, 0, 0);
    this.scene.add(this.sunLight);
    this.scene.add(new THREE.AmbientLight(0xa8b8d8, 0.32));
    const hemi = new THREE.HemisphereLight(0xb8cfff, 0x1a1626, 0.32);
    this.scene.add(hemi);

    this.scene.add(this.systemGroup);

    // Post-processing for pixel/dither modes
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ditherPass = new ShaderPass(DitherShader);
    this.composer.addPass(this.ditherPass);
    this.composer.addPass(new OutputPass());

    // Starfields + Milky Way band
    this.buildStars();
    this.beltGroup = this.buildAsteroidBelt();
    this.buildKuiperBelt();

    // Labels layer
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'scene-label-layer';
    this.labelLayer.setAttribute('aria-hidden', 'false');
    container.appendChild(this.labelLayer);

    this.buildBodies();
    this.createLabels();

    // Events
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerleave', this.onPointerLeave);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();

    // Initial orbital placement & textures
    this.updateOrbitalPositions();
    this.loadInitialTextures();

    // First render
    this.renderer.render(this.scene, this.camera);
    this.loop();

    // Safety timeout so ready flag always resolves even on slow devices
    window.setTimeout(() => this.markReady(), 3500);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private markReady() {
    if (this.readyResolved || this.disposed) return;
    this.readyResolved = true;
    (window as unknown as Record<string, unknown>).__SCENE_READY__ = true;
  }

  private getPointTexture(): THREE.Texture {
    if (this.pointTex) return this.pointTex;
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    this.pointTex = new THREE.CanvasTexture(c);
    return this.pointTex;
  }

  private buildStars() {
    const rng = mulberry32(20261223);
    const count = 3600;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const u = rng() * 2 - 1;
      const theta = rng() * Math.PI * 2;
      const r = 950 + rng() * 1400;
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(theta);
      pos[i * 3 + 1] = r * u;
      pos[i * 3 + 2] = r * s * Math.sin(theta);
      const t = rng();
      if (t < 0.25) c.setHex(0xffe2b8);
      else if (t < 0.5) c.setHex(0xcfe0ff);
      else c.setHex(0xf4f4f0);
      const bright = 0.45 + rng() * 0.55;
      col[i * 3] = c.r * bright;
      col[i * 3 + 1] = c.g * bright;
      col[i * 3 + 2] = c.b * bright;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.5,
      sizeAttenuation: false,
      vertexColors: true,
      map: this.getPointTexture(),
      transparent: true,
      opacity: 0.9,
      fog: false,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));

    // Galactic band of fainter warm/cool stars
    const bandCount = 3200;
    const bpos = new Float32Array(bandCount * 3);
    const bcol = new Float32Array(bandCount * 3);
    for (let i = 0; i < bandCount; i++) {
      const theta = rng() * Math.PI * 2;
      const gauss = (rng() + rng() + rng() - 1.5) * 0.16;
      const v = new THREE.Vector3(Math.cos(theta), gauss, Math.sin(theta)).normalize();
      v.applyAxisAngle(new THREE.Vector3(1, 0, 0), 62 * DEG);
      v.applyAxisAngle(new THREE.Vector3(0, 0, 1), 18 * DEG);
      const r = 1100 + rng() * 700;
      bpos[i * 3] = v.x * r;
      bpos[i * 3 + 1] = v.y * r;
      bpos[i * 3 + 2] = v.z * r;
      const br = 0.18 + rng() * 0.3;
      bcol[i * 3] = 0.75 * br;
      bcol[i * 3 + 1] = 0.8 * br;
      bcol[i * 3 + 2] = br;
    }
    const bgeo = new THREE.BufferGeometry();
    bgeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
    bgeo.setAttribute('color', new THREE.BufferAttribute(bcol, 3));
    const bmat = new THREE.PointsMaterial({
      size: 1.3,
      sizeAttenuation: false,
      vertexColors: true,
      map: this.getPointTexture(),
      transparent: true,
      opacity: 0.75,
      fog: false,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(bgeo, bmat));
  }

  private buildAsteroidBelt(): THREE.Group {
    const rng = mulberry32(7788);
    const count = 1350;
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8f887d, roughness: 0.95, metalness: 0.05 });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const e = new THREE.Euler();
    for (let i = 0; i < count; i++) {
      const angle = rng() * Math.PI * 2;
      const r = 58.5 + (rng() + rng() - 1) * 4.8;
      const y = (rng() - 0.5) * 3.2;
      p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      e.set(rng() * 6, rng() * 6, rng() * 6);
      q.setFromEuler(e);
      const sz = 0.045 + rng() * rng() * 0.17;
      s.set(sz * (0.8 + rng() * 0.5), sz, sz * (0.8 + rng() * 0.4));
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    const group = new THREE.Group();
    group.add(inst);
    this.systemGroup.add(group);
    return group;
  }

  private buildKuiperBelt() {
    const rng = mulberry32(9912);
    const count = 2400;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = 166 + rng() * 42;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (rng() - 0.5) * 14;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0x8fa0bd, size: 0.42, map: this.getPointTexture(), transparent: true, opacity: 0.55, depthWrite: false });
    this.systemGroup.add(new THREE.Points(geo, mat));
  }

  private buildBodies() {
    const rng = mulberry32(424242);

    const buildOrder = [...BODIES].sort((a, b) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0));
    for (const body of buildOrder) {
      const isSun = body.id === 'sun';
      const isMoon = body.category === 'moon';
      const parent = body.parentId ? this.nodes.get(body.parentId) : undefined;

      const phase = isSun ? 0 : rng() * Math.PI * 2;
      // Compressed Kepler scaling so outer worlds still visibly orbit
      const periodDays = Math.max(1, Math.abs(body.orbitalPeriodDays));
      const omega = isSun ? 0 : isMoon
        ? (2 * Math.PI / 48) * Math.pow(27.32 / periodDays, 0.72) * (body.orbitalPeriodDays < 0 ? -1 : 1)
        : (2 * Math.PI / 150) * Math.pow(365.25 / periodDays, 0.58);
      const effHours = Math.min(1500, Math.max(5, Math.abs(body.rotationHours)));
      const spinOmega = isSun ? 0.04 : (Math.sign(body.rotationHours) || 1) * (2 * Math.PI / 22) * Math.pow(24 / effHours, 0.8);

      const pivot = new THREE.Group();
      const holder = new THREE.Group();
      holder.position.x = body.orbitR;
      pivot.add(holder);

      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.z = body.tiltDeg * DEG;
      holder.add(tiltGroup);

      const segments = isSun ? 96 : body.sceneR >= 1.5 ? 80 : body.sceneR >= 0.7 ? 64 : 48;
      const geo = new THREE.SphereGeometry(body.sceneR, segments, Math.max(32, segments / 1.5));
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: body.roughness ?? (body.kind.includes('giant') ? 0.78 : 0.86),
        metalness: 0.02,
      });
      if (body.flattening) holder.scale.y = 1 - body.flattening;

      const spinMesh = new THREE.Mesh(geo, material);
      spinMesh.userData.bodyId = body.id;
      tiltGroup.add(spinMesh);


      // Orbit line around Sun
      let orbitLine: THREE.LineLoop | undefined;
      let parentContainer: THREE.Object3D = this.systemGroup;
      let moonPlane: THREE.Group | undefined;

      if (!isSun && parent) {
        // Moons live in parent's local plane
        if (!parent.moonPlane) {
          moonPlane = new THREE.Group();
          moonPlane.rotation.z = (parent.body.tiltDeg * 0.5) * DEG;
          parent.moonPlane = moonPlane;
          parent.holder.add(moonPlane);
        }
        parentContainer = parent.moonPlane;
        parentContainer.add(pivot);
      } else if (!isSun) {
        const incl = new THREE.Group();
        incl.rotation.x = (body.inclinationDeg ?? body.orbitTiltDeg ?? 0) * DEG * 0.35;
        this.systemGroup.add(incl);
        incl.add(pivot);

        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < 256; i++) {
          const a = (i / 256) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * body.orbitR, 0, Math.sin(a) * body.orbitR));
        }
        const oGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const oMat = new THREE.LineBasicMaterial({ color: 0x4a5266, transparent: true, opacity: 0.42 });
        orbitLine = new THREE.LineLoop(oGeo, oMat);
        incl.add(orbitLine);
      } else {
        this.systemGroup.add(pivot);
      }

      if (isMoon && parentContainer) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < 128; i++) {
          const a = (i / 128) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * body.orbitR, 0, Math.sin(a) * body.orbitR));
        }
        const oGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const oMat = new THREE.LineBasicMaterial({ color: 0x6b7488, transparent: true, opacity: 0.35 });
        orbitLine = new THREE.LineLoop(oGeo, oMat);
        parentContainer.add(orbitLine);
      }

      const node: BodyNode = {
        body,
        pivot,
        holder,
        tiltGroup,
        spinMesh,
        orbitLine,
        moonPlane,
        phase,
        omega,
        spinOmega,
        material,
        worldPos: new THREE.Vector3(),
      };

      // Atmosphere rim glow
      if (body.atmoColor && body.atmoStrength) {
        const atmo = this.makeAtmosphere(body.sceneR * 1.035, body.atmoColor, body.atmoStrength);
        holder.add(atmo);
        node.atmosphere = atmo;
      }

      // Rings
      if (body.ringType === 'saturn') {
        const ringGeo = this.makeRingGeometry(body.sceneR * 1.24, body.sceneR * 2.28);
        const ring = new THREE.Mesh(ringGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.01 }));
        ring.rotation.x = -Math.PI / 2;
        tiltGroup.add(ring);
        node.ring = ring;
        loadBodyTexture('saturn_rings.webp', true).then((t) => {
          (ring.material as THREE.MeshStandardMaterial).map = t;
          (ring.material as THREE.MeshStandardMaterial).needsUpdate = true;
        });
      } else if (body.ringType === 'uranus') {
        const ringGeo = this.makeRingGeometry(body.sceneR * 1.45, body.sceneR * 2.02);
        const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xa8e0e8, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        tiltGroup.add(ring);
        node.ring = ring;
        loadBodyTexture('uranus_rings.webp', true).then((t) => {
          const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
          ring.material = m;
        });
      }

      // Sun corona sprites
      if (isSun) {
        material.dispose();
        const basic = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.38, 1.28) });
        spinMesh.material = basic as unknown as THREE.MeshStandardMaterial;
        node.material = basic as unknown as THREE.MeshStandardMaterial;
        loadBodyTexture('sun.webp', true).then((t) => {
          basic.map = t;
          basic.needsUpdate = true;
        });
        const coronaTex = makeRadialGlowTexture('rgba(255,214,130,0.85)', 'rgba(255,140,35,0.32)', 'rgba(255,80,10,0)');
        const coronaMat = new THREE.SpriteMaterial({ map: coronaTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.9, fog: false });
        const corona = new THREE.Sprite(coronaMat);
        corona.scale.setScalar(body.sceneR * 6.4);
        holder.add(corona);
        const haloMat = new THREE.SpriteMaterial({ map: coronaTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.35, fog: false });
        const halo = new THREE.Sprite(haloMat);
        halo.scale.setScalar(body.sceneR * 11);
        holder.add(halo);
      }

      this.nodes.set(body.id, node);
    }
  }

  private makeAtmosphere(radius: number, colorHex: number, strength: number): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uStrength: { value: strength },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uStrength;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float rim = pow(1.0 - max(dot(normalize(vWorldNormal), viewDir), 0.0), 3.4);
          float lit = 0.28 + 0.72 * smoothstep(-0.35, 0.65, dot(normalize(vWorldNormal), normalize(-vWorldPos)));
          gl_FragColor = vec4(uColor, rim * uStrength * lit);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), mat);
  }

  private makeRingGeometry(inner: number, outer: number): THREE.BufferGeometry {
    const geo = new THREE.RingGeometry(inner, outer, 160, 4);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const r = Math.sqrt(x * x + y * y);
      const u = (r - inner) / (outer - inner);
      uv.setXY(i, u, 0.5);
    }
    uv.needsUpdate = true;
    return geo;
  }

  private loadInitialTextures() {
    let pending = 0;
    let settled = 0;
    const doneOne = () => {
      settled++;
      if (settled >= pending || settled >= 10) this.markReady();
    };

    for (const body of BODIES) {
      const node = this.nodes.get(body.id);
      if (!node) continue;
      pending++;

      loadBodyTexture(body.texture, true, body.color).then((tex) => {
        node.material.map = tex;
        node.material.needsUpdate = true;
      }).finally(doneOne);

      if (body.bumpMap) {
        loadBodyTexture(body.bumpMap, false, '#888888').then((tex) => {
          node.material.bumpMap = tex;
          node.material.bumpScale = body.bumpScale ?? 0.01;
          node.material.needsUpdate = true;
        });
      }
      if (body.normalMap) {
        loadBodyTexture(body.normalMap, false).then((tex) => {
          node.material.normalMap = tex;
          node.material.normalScale = new THREE.Vector2(0.85, 0.85);
          node.material.needsUpdate = true;
        });
      }
      if (body.roughness !== undefined && body.id === 'earth') {
        loadBodyTexture('earth_specular_2048.webp', false).then((spec) => {
          node.material.roughnessMap = specularToRoughness(spec);
          node.material.roughness = 0.85;
          node.material.metalness = 0.08;
          node.material.needsUpdate = true;
        });
      }
      if (body.nightMap) {
        const nightPromise = loadBodyTexture(body.nightMap, true);
        nightPromise.then((nightTex) => {
          const uniforms = { uNightMap: { value: nightTex }, uSunDirView: { value: new THREE.Vector3(1, 0, 0) } };
          node.material.userData.shaderUniforms = uniforms;
          node.material.onBeforeCompile = (shader) => {
            shader.uniforms.uNightMap = uniforms.uNightMap;
            shader.uniforms.uSunDirView = uniforms.uSunDirView;
            shader.fragmentShader = shader.fragmentShader
              .replace('#include <common>', '#include <common>\nuniform sampler2D uNightMap;\nuniform vec3 uSunDirView;')
              .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                vec3 nightCol = texture2D(uNightMap, vMapUv).rgb;
                float nightMask = smoothstep(0.12, -0.22, dot(normalize(normal), normalize(uSunDirView)));
                totalEmissiveRadiance += nightCol * nightMask * 2.1;`,
              );
          };
          node.material.customProgramCacheKey = () => 'earth-night-lights-v1';
          node.material.needsUpdate = true;
        });
      }
      if (body.cloudsMap && !node.clouds) {
        loadBodyTexture(body.cloudsMap, true).then((ctex) => {
          const cmat = new THREE.MeshStandardMaterial({
            map: ctex,
            transparent: true,
            opacity: body.id === 'earth' ? 0.88 : 0.42,
            depthWrite: false,
            roughness: 0.9,
          });
          const cmesh = new THREE.Mesh(new THREE.SphereGeometry(body.sceneR * 1.016, 64, 48), cmat);
          cmesh.userData.cloudSpeed = body.id === 'earth' ? 1.08 : 1.35;
          node.holder.add(cmesh);
          node.clouds = cmesh;
        });
      }
    }
  }

  private createLabels() {
    for (const body of BODIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-label';
      btn.dataset.bodyId = body.id;
      btn.setAttribute('aria-label', `Inspect ${body.name}`);
      btn.innerHTML = `<span class="scene-label-dot" style="background:${body.color}"></span><span>${body.name}</span>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelect(body.id);
      });
      this.labelLayer.appendChild(btn);
      this.labelEls.set(body.id, btn);
    }
  }

  private updateOrbitalPositions() {
    for (const node of this.nodes.values()) {
      if (node.body.id === 'sun') {
        node.holder.position.set(0, 0, 0);
      } else {
        node.pivot.rotation.y = node.phase + this.orbitalTime * node.omega;
        node.holder.position.set(node.body.orbitR, 0, 0);
      }
      node.spinMesh.rotation.y = this.spinTime * node.spinOmega + node.phase * 0.3;
      if (node.clouds) {
        node.clouds.rotation.y = this.spinTime * node.spinOmega * 1.12;
      }
    }
    this.beltGroup.rotation.y = this.orbitalTime * 0.012;
    this.scene.updateMatrixWorld(true);
    for (const node of this.nodes.values()) {
      node.holder.getWorldPosition(node.worldPos);
    }
  }

  private updateEarthSunUniform() {
    const earth = this.nodes.get('earth');
    if (!earth) return;
    const dir = this.vA.copy(earth.worldPos).multiplyScalar(-1).normalize();
    dir.transformDirection(this.camera.matrixWorldInverse);
    // uniform stored on material userData reference via closure update:
    const mat = earth.material;
    if (mat.userData.shaderUniforms) {
      (mat.userData.shaderUniforms.uSunDirView as { value: THREE.Vector3 }).value.copy(dir);
    }
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);

    const now = performance.now();
    // Target frame pacing (30 / 60 / uncapped-90)
    if (this.settings.fpsTarget === 30 && now - this.lastRenderWall < 30) return;
    this.lastRenderWall = now;

    const nowLoop = performance.now();
    this.renderer.info.reset();
    const rawDt = (nowLoop - this.lastLoopTime) / 1000;
    const dt = Math.min(0.1, rawDt);
    this.lastLoopTime = nowLoop;
    if (!this.settings.paused) {
      const sdt = dt * this.settings.speed;
      if (this.settings.orbitEnabled) this.orbitalTime += sdt;
      if (this.settings.spinEnabled) this.spinTime += sdt;
      this.simClock += sdt;
    }

    this.updateOrbitalPositions();
    this.updateCamera(Math.min(0.5, Math.max(0.001, rawDt)));
    this.controls.update();
    this.camera.updateMatrixWorld();
    this.updateEarthSunUniform();
    this.updateLabelPositions();

    if (this.settings.styleMode === 'color') {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.render(this.scene, this.camera);
    } else {
      this.renderer.toneMapping = THREE.NoToneMapping;
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.ditherPass.uniforms.uResolution.value.copy(size);
      this.composer.render(dt);
    }

    // FPS metrics & adaptive resolution
    this.fpsFrames++;
    this.fpsAccum += dt;
    this.frameCount++;
    if (this.fpsAccum >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      const ms = this.fpsAccum * 1000 / this.fpsFrames;
      const draws = this.renderer.info.render.calls;
      this.callbacks.onFps?.(fps, ms, draws);
      if (fps < 34 && this.settings.quality === 'standard' && this.currentDpr > 0.85) {
        this.lowFpsStreak++;
        if (this.lowFpsStreak >= 3) {
          this.currentDpr = Math.max(0.85, this.currentDpr - 0.15);
          this.renderer.setPixelRatio(this.currentDpr);
          this.resize();
          this.lowFpsStreak = 0;
        }
      } else {
        this.lowFpsStreak = 0;
      }
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }
  };

  private updateCamera(dt: number) {
    if (this.transition) {
      const tr = this.transition;
      tr.t += dt;
      const u = Math.min(1, tr.t / tr.duration);
      const e = easeInOutCubic(u);
      if (this.selectedId && this.nodes.has(this.selectedId)) {
        const node = this.nodes.get(this.selectedId)!;
        this.vA.copy(node.worldPos);
      } else {
        this.vA.set(0, 0, 0);
      }
      this.vB.lerpVectors(tr.fromTarget, this.vA, e);
      this.controls.target.copy(this.vB);
      this.vC.lerpVectors(tr.fromOffset, tr.toOffset, e);
      this.camera.position.copy(this.controls.target).add(this.vC);
      if (u >= 1) {
        this.transition = null;
        if (this.selectedId && this.nodes.get(this.selectedId)) {
          this.lastFollowPos.copy(this.nodes.get(this.selectedId)!.worldPos);
        }
      }
      return;
    }

    if (this.selectedId) {
      const node = this.nodes.get(this.selectedId);
      if (node) {
        const delta = this.vA.subVectors(node.worldPos, this.lastFollowPos);
        this.camera.position.add(delta);
        this.controls.target.add(delta);
        this.lastFollowPos.copy(node.worldPos);
      }
    } else {
      this.controls.autoRotate = this.settings.autoRotateOverview;
      this.controls.autoRotateSpeed = 0.32;
    }
  }

  private updateLabelPositions() {
    for (const node of this.nodes.values()) {
      if (node.orbitLine) {
        if (node.body.category === 'moon') {
          const nearParent = this.selectedId === node.body.id || this.selectedId === node.body.parentId || this.hoveredId === node.body.id || this.hoveredId === node.body.parentId;
          node.orbitLine.visible = this.settings.moonOrbitsVisible && nearParent;
        } else {
          const selNode = this.selectedId ? this.nodes.get(this.selectedId) : undefined;
          const closeUp = selNode ? this.camera.position.distanceTo(selNode.worldPos) < 85 : false;
          const isSelectedOrbit = node.body.id === this.selectedId;
          node.orbitLine.visible = this.settings.orbitsVisible && (!closeUp || isSelectedOrbit);
          const m = node.orbitLine.material as THREE.LineBasicMaterial;
          if (isSelectedOrbit) m.opacity = closeUp ? 0.12 : 0.9;
        }
      }
    }
    if (!this.settings.labelsVisible) {
      this.labelEls.forEach((el) => { el.style.display = 'none'; });
      return;
    }
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;

    const selectedNode = this.selectedId ? this.nodes.get(this.selectedId) : undefined;
    const focusBody = selectedNode ? selectedNode.body : null;
    const focusDist = selectedNode ? this.camera.position.distanceTo(selectedNode.worldPos) : Infinity;

    interface Item { id: string; x: number; y: number; prio: number; el: HTMLButtonElement }
    const visible: Item[] = [];
    this.camera.getWorldDirection(this.vA);

    for (const [id, node] of this.nodes) {
      const el = this.labelEls.get(id)!;
      const isMoon = node.body.category === 'moon';
      const isDwarf = node.body.category === 'dwarf';

      let show = true;
      let prio = 20;
      if (id === this.selectedId) { prio = 100; show = true; }
      else if (id === this.hoveredId) { prio = 90; }
      else if (focusBody) {
        if (focusBody.category === 'moon') {
          // When viewing a moon: show its parent & siblings, plus moons of focus
          if (node.body.id === focusBody.parentId) { prio = 70; }
          else if (node.body.parentId === focusBody.parentId) { prio = 65; }
          else if (focusDist > 65 && node.body.category === 'planet') { prio = 30; }
          else if (isMoon) { show = false; }
        } else {
          // Viewing a planet or star: its moons get priority, others fade out when zoomed close
          if (node.body.parentId === focusBody.id) { prio = 72; }
          else if (focusDist < 75 && node.body.category !== 'planet' && node.body.category !== 'star') { show = false; }
          else if (focusDist < 45) { show = false; }
          else { prio = node.body.category === 'planet' ? 40 : 25; }
        }
      } else {
        // Overview: planets + star, dwarfs lower priority, moons hidden unless parent hovered
        if (isMoon) {
          show = focusDist > 60 && this.hoveredId === node.body.parentId;
          prio = 50;
        } else if (isDwarf) {
          prio = 22;
        } else {
          prio = node.body.id === 'sun' ? 80 : 45;
        }
      }

      if (!show) { el.style.display = 'none'; continue; }

      this.projV.copy(node.worldPos);
      this.projV.y += id === 'sun' ? node.body.sceneR * 1.75 : bodyScaleFor(node.body) * 0.95 + 0.2;
      const distCam = this.projV.distanceTo(this.camera.position);
      this.projV.project(this.camera);
      if (this.projV.z > 1 || this.projV.z < -1) { el.style.display = 'none'; continue; }

      const x = (this.projV.x * 0.5 + 0.5) * w;
      const y = (-this.projV.y * 0.5 + 0.5) * h;
      if (x < 24 || x > w - 24 || y < 20 || y > h - 24) { el.style.display = 'none'; continue; }
      // Fade tiny distant moons in overview
      if (isMoon && distCam > 320) { el.style.display = 'none'; continue; }

      visible.push({ id, x, y, prio, el });
    }

    visible.sort((a, b) => b.prio - a.prio);
    const placed: { x: number; y: number; hw: number; hh: number }[] = [];
    for (const item of visible) {
      const hw = 46;
      const hh = 14;
      let clash = false;
      for (const r of placed) {
        if (Math.abs(item.x - r.x) < hw + r.hw && Math.abs(item.y - r.y) < hh + r.hh) {
          clash = true;
          break;
        }
      }
      if (clash) {
        item.el.style.display = 'none';
      } else {
        placed.push({ x: item.x, y: item.y, hw, hh });
        item.el.style.display = 'flex';
        item.el.style.transform = `translate(-50%, -100%) translate(${item.x.toFixed(1)}px, ${(item.y - 6).toFixed(1)}px)`;
        item.el.classList.toggle('is-selected', item.id === this.selectedId);
      }
    }
  }

  private resize() {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.ditherPass.uniforms.uResolution.value.copy(size);
  }

  private pickBody(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const meshes: THREE.Object3D[] = [];
    this.nodes.forEach((n) => meshes.push(n.spinMesh));
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      return (hits[0].object.userData.bodyId as string) ?? null;
    }
    // Screen-space proximity fallback so small moons and distant dots are easy to click
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    let bestId: string | null = null;
    let bestDist = 20; // px threshold
    for (const [id, node] of this.nodes) {
      this.projV.copy(node.worldPos).project(this.camera);
      if (this.projV.z > 1 || this.projV.z < -1) continue;
      const sx = (this.projV.x * 0.5 + 0.5) * w;
      const sy = (-this.projV.y * 0.5 + 0.5) * h;
      const d = Math.hypot(sx - (clientX - rect.left), sy - (clientY - rect.top));
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    return bestId;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.downPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent) => {
    const dx = e.clientX - this.downPos.x;
    const dy = e.clientY - this.downPos.y;
    if (dx * dx + dy * dy > 25) return; // drag, not click
    const id = this.pickBody(e.clientX, e.clientY);
    if (id) this.callbacks.onSelect(id);
  };

  private onPointerMove = (e: PointerEvent) => {
    const now = performance.now();
    if (now - this.lastHoverCheck < 50) return;
    this.lastHoverCheck = now;
    const id = this.pickBody(e.clientX, e.clientY);
    if (id !== this.hoveredId) {
      this.hoveredId = id;
      this.renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
      this.callbacks.onHover?.(id);
    }
  };

  private onPointerLeave = () => {
    if (this.hoveredId) {
      this.hoveredId = null;
      this.callbacks.onHover?.(null);
    }
  };

  // ---------------- Public API ----------------

  public setSettings(partial: Partial<EngineSettings>) {
    const prevQuality = this.settings.quality;
    const prevStyle = this.settings.styleMode;
    this.settings = { ...this.settings, ...partial };
    this.ditherPass.uniforms.uMono.value = this.settings.styleMode === 'mono' ? 1.0 : 0.0;
    this.ditherPass.uniforms.uPixelSize.value = this.settings.pixelSize;

    if (partial.orbitsVisible !== undefined || partial.moonOrbitsVisible !== undefined) {
      for (const node of this.nodes.values()) {
        if (node.orbitLine) {
          const isMoon = node.body.category === 'moon';
          node.orbitLine.visible = isMoon ? this.settings.moonOrbitsVisible : this.settings.orbitsVisible;
        }
      }
    }
    if (partial.styleMode !== undefined && partial.styleMode !== prevStyle) {
      // Switching to/from composer modes requires clean first frame
      this.resize();
    }
    if (partial.quality !== undefined && partial.quality !== prevQuality) {
      setTextureAnisotropy(partial.quality === 'ultra' ? 16 : 4);
      this.currentDpr = partial.quality === 'ultra' ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, 1.4);
      this.renderer.setPixelRatio(this.currentDpr);
      this.resize();
    }
  }

  public setSelected(id: string | null, viewpoint: ViewpointId = 'lit') {
    this.selectedId = id;
    this.transition = null;
    for (const node of this.nodes.values()) {
      if (node.orbitLine && node.body.category !== 'moon') {
        const m = node.orbitLine.material as THREE.LineBasicMaterial;
        const active = node.body.id === id;
        m.color.setHex(active ? 0xf5a623 : 0x4a5266);
        m.opacity = active ? 0.9 : 0.42;
      }
    }

    if (!id || !this.nodes.has(id)) {
      this.selectedId = null;
      const target = new THREE.Vector3(0, 0, 0);
      const toOffset = this.overviewOffset();
      this.startTransition(toOffset, target);
      this.callbacks.onLog?.('Returned to system overview');
      return;
    }

    const node = this.nodes.get(id)!;
    this.controls.autoRotate = false;
    const P = node.worldPos.clone();
    const dist = this.distanceForBody(node.body);
    const sunDir = new THREE.Vector3().subVectors(new THREE.Vector3(0, 0, 0), P).normalize();
    if (sunDir.lengthSq() < 0.01) sunDir.set(1, 0.2, 0.3).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const perp = new THREE.Vector3().crossVectors(sunDir, up).normalize();
    if (perp.lengthSq() < 0.01) perp.set(1, 0, 0);

    const dir = new THREE.Vector3();
    let d = dist;
    switch (viewpoint) {
      case 'lit':
        dir.copy(sunDir).multiplyScalar(0.88).addScaledVector(up, 0.28).addScaledVector(perp, 0.32).normalize();
        break;
      case 'terminator':
        dir.copy(perp).multiplyScalar(0.92).addScaledVector(sunDir, 0.18).addScaledVector(up, 0.24).normalize();
        break;
      case 'polar':
        dir.copy(up).multiplyScalar(0.95).addScaledVector(perp, 0.32).normalize();
        break;
      case 'night':
        dir.copy(sunDir).multiplyScalar(-0.9).addScaledVector(up, 0.25).addScaledVector(perp, 0.22).normalize();
        break;
      case 'detail':
        dir.copy(sunDir).multiplyScalar(0.82).addScaledVector(perp, 0.45).addScaledVector(up, 0.16).normalize();
        d = dist * 0.62;
        break;
      case 'rings':
        dir.copy(perp).multiplyScalar(0.8).addScaledVector(up, 0.45).addScaledVector(sunDir, 0.25).normalize();
        d = dist * 1.08;
        break;
      default:
        dir.copy(sunDir).multiplyScalar(0.88).addScaledVector(up, 0.28).addScaledVector(perp, 0.32).normalize();
    }

    // Offset for narrow mobile viewports: slightly further away so body clears UI
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    if (aspect < 1) d *= 1.35;

    this.startTransition(dir.multiplyScalar(d), P);
    this.callbacks.onLog?.(`Tracking ${node.body.name}`);
  }

  private distanceForBody(b: CelestialBody): number {
    const effR = bodyScaleFor(b);
    if (b.ringType) return effR * 2.75;
    if (b.id === 'sun') return b.sceneR * 4.4;
    return Math.max(effR * 5.4, b.category === 'moon' ? 2.8 : 3.4);
  }

  private overviewOffset(): THREE.Vector3 {
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    if (aspect < 0.85) return new THREE.Vector3(0, 150, 255);
    return new THREE.Vector3(0, 108, 172);
  }

  private startTransition(toOffset: THREE.Vector3, targetWorld: THREE.Vector3) {
    const fromOffset = this.camera.position.clone().sub(this.controls.target);
    // For moving targets, track relative from offset so body stays centred during flight
    this.transition = {
      t: 0,
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.01 : 1.25,
      fromOffset,
      toOffset,
      fromTarget: this.controls.target.clone(),
    };
    this.lastFollowPos.copy(targetWorld);
  }

  public overview() {
    this.setSelected(null);
  }

  public seek(t: number) {
    this.orbitalTime = t;
    this.spinTime = t;
    this.simClock = t;
    this.updateOrbitalPositions();
    if (this.selectedId && this.nodes.has(this.selectedId)) {
      const node = this.nodes.get(this.selectedId)!;
      const off = this.camera.position.clone().sub(this.controls.target);
      this.controls.target.copy(node.worldPos);
      this.camera.position.copy(node.worldPos).add(off);
      this.lastFollowPos.copy(node.worldPos);
    }
    this.controls.update();
    this.camera.updateMatrixWorld();
    this.updateEarthSunUniform();
    if (this.settings.styleMode === 'color') {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.render(this.scene, this.camera);
    } else {
      this.renderer.toneMapping = THREE.NoToneMapping;
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.ditherPass.uniforms.uResolution.value.copy(size);
      this.composer.render(0);
    }
    this.updateLabelPositions();
  }

  public retryContext() {
    window.location.reload();
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('webglcontextlost', this.handleContextLost);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    this.controls.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (mat) {
        const mats = Array.isArray(mat) ? mat : [mat];
        mats.forEach((m) => m.dispose());
      }
    });
    this.composer.dispose();
    this.renderer.dispose();
    el.remove();
    this.labelLayer.remove();
    this.labelEls.clear();
    this.nodes.clear();
  }
}

export function getMoonIds(planetId: string): string[] {
  return MOONS_OF(planetId).map((m) => m.id);
}
