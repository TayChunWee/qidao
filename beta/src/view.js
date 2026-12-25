// 3D 场景：镜头、灯光与昼夜、零件的增删动画、摆放虚影、粒子、拾取。
import * as THREE from './vendor/three.module.min.js';
import { SIZE, H, C, DIRS, DIR_RY, opp, SEASON_COLORS, SEASON_LIGHT } from './config.js';
import { buildPart, buildTerrain, buildZoneLand, buildZoneCells, buildZoneSand, buildScatter, resetLandCache, mats, SCENE, sceneStamp } from './models.js';
import { MAX_STAGE, START_CENTER } from './world.js';
import { describeCell, ghostParts } from './viewmodel.js';
import { Anim, ease } from './anim.js';
import { Weather } from './weather.js';
import { Sea, SEA_LEVEL } from './sea.js';
import { Fish, Birds } from './wildlife.js';
import { NightGlow } from './glow.js';
import { Balloons } from './balloons.js';

// 跟着季节变色的东西：换季时这些零件要重画，别的不用动
const SEASONAL = new Set(['tree', 'garden', 'field']);
// 会积雪、会落上树叶的东西：雪厚了一档、换了季节或换了画质时重画
const DRESSED = new Set(['roof', 'cone', 'flat', 'tree', 'garden', 'field', 'lamp', 'well', 'pavilion', 'fountain', 'market', 'windmill', 'lighthouse', 'door', 'balcony', 'rail', 'orchard', 'terrace', 'stilt', 'clock', 'bridge', 'library', 'innroof']);
const SEASON_KEYS = [...new Set(SEASON_COLORS.flatMap((s) => Object.keys(s)))];
const SUMMER = Object.fromEntries(SEASON_KEYS.map((k) => [k, C[k]])); // C 里原本的颜色
// 整座房子落地以后才冒出来的零碎
const LATE = new Set(['door', 'chimney', 'charm', 'conn']);
const OVERCAST = new THREE.Color('#b9c2cc'); // 下雨下雪时天色往这个灰里靠
const _a = new THREE.Color();
const _b = new THREE.Color();

// 立在地上、看得出高度的东西有多宽多高（照模型量的，细的放宽一点，手指才点得到）。拆除和搬动时按在它们身上也算
const STAND = { tree: [0.56, 0.86], lamp: [0.44, 0.74], well: [0.6, 0.66], pavilion: [0.9, 0.86], fountain: [0.84, 0.6], orchard: [0.72, 0.72] };
const ELEV = THREE.MathUtils.degToRad(34);
const CAM_DIST = 60;
const VIEW_H = 15.5; // 缩放为 1 时竖直方向可见的世界单位
const ZOOM_MAX = 2.8; // 最多放大到几倍（宽屏上）
const HALF_SIZE = SIZE / 2;
const PING_SECS = 1.5; // 点居民时他的家闪多久
const PAN_LIMIT = HALF_SIZE;
const RISE_DEPTH = -0.95; // 新陆地从多深的地方升上来

// 小岛每个阶段的取景：镜头对准哪里、拉多远，以及阴影要覆盖多大的范围
const FRAMES = [
  { x: -1.0, z: -0.6, zoom: 1.42, shadow: 8.5 },
  { x: 1.3, z: -0.4, zoom: 1.0, shadow: 12 },
  { x: 1.0, z: -1.8, zoom: 0.88, shadow: 13.5 },
  { x: -0.4, z: -0.4, zoom: 0.72, shadow: 15.5 },
];

const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

// 昼夜关键帧：时间、阳光色、阳光强度、天光色、地面反光色、环境光强度、海水色
const KEYS = [
  [0.0, '#ffc7a0', 1.4, '#f6d8cc', '#b7a48c', 2.2, '#a9a8d2'],
  [0.07, '#fff0d8', 2.25, '#e2f0fa', '#c9b99a', 1.6, '#8ad0dc'],
  [0.3, '#fff8ec', 2.4, '#e6f3fb', '#cbbf9f', 1.55, '#84cfdd'], // 再亮，沙地和草地就糊成一片白，看不出格子
  [0.46, '#ffe3b4', 2.45, '#fde8d2', '#c9b494', 1.75, '#8bcbd2'],
  [0.53, '#ffc08c', 2.3, '#ffe2cc', '#c2a48c', 2.7, '#a99bcb'],
  [0.565, '#ff9a7a', 1.0, '#e6bccb', '#9a8496', 2.3, '#8a78b4'],
  [0.59, '#ff7f5e', 0.0, '#9d93c8', '#5f5a80', 1.6, '#56548a'],
  [0.63, '#a9bcff', 0.0, '#6170b0', '#3d4370', 1.1, '#2a3566'],
  [0.7, '#b4c4ff', 1.15, '#6474b2', '#3e4573', 1.05, '#263366'],
  [0.93, '#b4c4ff', 1.15, '#6474b2', '#3e4573', 1.05, '#263366'],
  [0.975, '#c9b6e8', 0.0, '#a297c8', '#665c80', 1.5, '#6a6398'],
  [1.0, '#ffc7a0', 1.4, '#f6d8cc', '#b7a48c', 2.2, '#a9a8d2'],
].map(([t, sun, si, sky, gnd, hi, sea]) => ({
  t,
  sun: new THREE.Color(sun),
  si,
  sky: new THREE.Color(sky),
  gnd: new THREE.Color(gnd),
  hi,
  sea: new THREE.Color(sea),
}));

// 一格大小的圆角框。fill：框里的底色有多实
function ringTexture(fill = 0.2) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath();
  if (g.roundRect) g.roundRect(9, 9, 110, 110, 24);
  else {
    // 老一些的浏览器没有 roundRect：自己画圆角
    g.moveTo(33, 9);
    g.arcTo(119, 9, 119, 119, 24);
    g.arcTo(119, 119, 9, 119, 24);
    g.arcTo(9, 119, 9, 9, 24);
    g.arcTo(9, 9, 119, 9, 24);
    g.closePath();
  }
  g.fillStyle = `rgba(255,255,255,${fill})`;
  g.fill();
  // 白框外面衬一道深色：正午的浅草和沙地上，光一圈白看不清
  g.lineWidth = 17;
  g.strokeStyle = 'rgba(74,58,48,0.62)';
  g.stroke();
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const _m4 = new THREE.Matrix4();

// 把几个几何体（都不带索引）各自摆好位置后并成一个。list：[[几何体, 矩阵]]。有一个不合要求就返回 null，不并
function mergeGeos(list) {
  let n = 0;
  for (const [g] of list) {
    if (g.index || !g.attributes.normal || !g.attributes.color) return null;
    n += g.attributes.position.count;
  }
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let at = 0;
  for (const [g, m] of list) {
    const e = m.elements;
    const p = g.attributes.position.array;
    const q = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        pos[at + i + k] = e[k] * p[i] + e[k + 4] * p[i + 1] + e[k + 8] * p[i + 2] + e[k + 12];
        nor[at + i + k] = e[k] * q[i] + e[k + 4] * q[i + 1] + e[k + 8] * q[i + 2]; // 零件只转不缩放，法线直接转
      }
    }
    col.set(g.attributes.color.array, at);
    at += p.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

// 落地时扬起的灰：一团边缘发虚的浅色，比一颗颗小石子轻
function dustTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  r.addColorStop(0, 'rgba(236,222,192,0.72)');
  r.addColorStop(0.55, 'rgba(232,216,184,0.4)');
  r.addColorStop(1, 'rgba(232,216,184,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Particles {
  constructor(scene) {
    this.scene = scene;
    this.geo = new THREE.IcosahedronGeometry(1, 0);
    this.mats = {
      smoke: new THREE.MeshStandardMaterial({ color: C.smoke, flatShading: true, roughness: 1, transparent: true, opacity: 0.75 }),
      drop: new THREE.MeshBasicMaterial({ color: C.drop, transparent: true, opacity: 0.85 }),
    };
    this.dust = new THREE.SpriteMaterial({ map: dustTexture(), transparent: true, depthWrite: false });
    this.live = [];
    this.pool = [];
    this.puffs = []; // 用完的灰尘
  }

  spawn(type, x, y, z, vx, vy, vz, life, size, grav = 0) {
    if (this.live.length > 260) return;
    const soft = type === 'dust';
    const pool = soft ? this.puffs : this.pool;
    const m = pool.pop() || (soft ? new THREE.Sprite(this.dust) : new THREE.Mesh(this.geo));
    if (soft) size *= 3;
    else {
      m.material = this.mats[type];
      m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    }
    m.position.set(x, y, z);
    m.scale.setScalar(0.001);
    this.scene.add(m);
    this.live.push({ m, pool, vx, vy, vz, life, age: 0, size, grav, drag: type === 'smoke' ? 0.5 : type === 'drop' ? 0.6 : 3.6 });
  }

  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.age += dt;
      const f = p.age / p.life;
      if (f >= 1) {
        this.scene.remove(p.m);
        p.pool.push(p.m);
        this.live.splice(i, 1);
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vz *= k;
      p.vy = p.vy * k + p.grav * dt;
      p.m.position.x += p.vx * dt;
      p.m.position.y += p.vy * dt;
      p.m.position.z += p.vz * dt;
      p.m.rotation.x += dt;
      const s = p.size * Math.min(1, f * 8) * (1 - f) ** 0.7;
      p.m.scale.setScalar(Math.max(s, 0.001));
    }
  }
}

// 愿望达成、升级时冒的星点。全岛庆祝时一下子有几百颗，所以合成一次绘制：位置、大小和明暗都由显卡按出生时刻算
const SPARKS = 480;
class Sparks {
  constructor(scene) {
    const geo = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3); // 从哪儿冒出来
    this.go = new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3); // 往哪儿飞
    this.born = new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(-1e3), 3); // 出生时刻、活多久、多大
    geo.setAttribute('position', this.at);
    geo.setAttribute('aGo', this.go);
    geo.setAttribute('aBorn', this.born);
    this.uniforms = { uTime: { value: 0 }, uPx: { value: 1 }, uMin: { value: 1 }, uCol: { value: new THREE.Color('#ffc93f') } };
    this.points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
          attribute vec3 aGo;
          attribute vec3 aBorn;
          uniform float uTime;
          uniform float uPx;
          uniform float uMin; // 镜头拉得再远，一颗也不小于这么多像素，不然满岛庆祝时看不见
          varying float vK;
          void main() {
            float age = uTime - aBorn.x;
            float k = age / aBorn.y;
            vK = k;
            float slow = (1.0 - exp(-1.5 * age)) / 1.5; // 越飞越慢
            vec3 p = position + aGo * slow + vec3(0.0, -0.35 * age * age, 0.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = k < 0.0 || k > 1.0 ? 0.0 : max(aBorn.z * uPx, uMin) * min(1.0, k * 8.0) * pow(1.0 - k, 0.6);
          }`,
        fragmentShader: `
          uniform vec3 uCol;
          varying float vK;
          void main() {
            if (vK < 0.0 || vK > 1.0) discard;
            // 四个尖的小星星
            vec2 p = abs(gl_PointCoord - 0.5) * 2.0;
            float star = 1.0 - smoothstep(0.75, 1.0, pow(p.x, 0.62) + pow(p.y, 0.62));
            if (star < 0.02) discard;
            gl_FragColor = vec4(mix(uCol, vec3(1.0), 0.45 * (1.0 - p.x - p.y)), star);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.visible = false;
    scene.add(this.points);
    this.next = 0;
    this.time = 0;
    this.until = 0; // 最后一颗熄灭的时刻，之后整个不画
  }

  // wait：过多久才冒出来；size：世界单位
  spawn(x, y, z, vx, vy, vz, life, size, wait = 0) {
    const i = this.next;
    this.next = (i + 1) % SPARKS;
    this.at.setXYZ(i, x, y, z);
    this.go.setXYZ(i, vx, vy, vz);
    this.born.setXYZ(i, this.time + wait, life, size);
    this.at.needsUpdate = this.go.needsUpdate = this.born.needsUpdate = true;
    this.until = Math.max(this.until, this.time + wait + life);
  }

  // px：一个世界单位在画布上是多少像素；ratio：画布的像素比
  update(dt, px, ratio) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uPx.value = px;
    this.uniforms.uMin.value = 13 * ratio;
    this.points.visible = this.time < this.until;
  }
}

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.resScale = 1; // 渲染分辨率的倍数，掉帧时由 perf.js 调低
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // 阴影贴图什么时候重画由 render() 决定，不必每帧都画
    this.renderer.shadowMap.autoUpdate = false;
    this.shadowAt = -1e9;
    this.shadowGap = 10.5;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(C.sea);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);

    this.az = -Math.PI / 4;
    this.azGoal = this.az;
    this.zoom = FRAMES[0].zoom;
    this.zoomGoal = this.zoom;
    this.zoomMax = ZOOM_MAX;
    this.target = new THREE.Vector3(FRAMES[0].x, 0.7, FRAMES[0].z);
    this.targetGoal = this.target.clone();
    this.frame = FRAMES[0];
    this.glide = 0; // 还有几秒镜头要慢慢地推，而不是一下到位
    this.lift = 0; // 画面整个往下挪屏高的几成：开始画面上，标题在上面，岛就往下让一让
    this.liftGoal = 0;

    this.hemi = new THREE.HemisphereLight('#ffffff', '#c9b99a', 1.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffffff', 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.shadowBox = { x: 0, z: 0, half: 12 }; // 阴影要盖住的那块地面：中心和半边长
    this.steadyShadows();
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.anim = new Anim();
    this.particles = new Particles(this.scene);
    this.sparks = new Sparks(this.scene);
    this.weather = new Weather(this.scene);
    this.sea = null; // 海面和鱼群要等有了世界（知道岸在哪儿）才做
    this.fish = null;
    this.birds = new Birds(this.scene);
    this.nightGlow = new NightGlow(this.scene);
    this.balloons = new Balloons(this.scene);
    this.scares = []; // 这一帧鸟影落在水面上的位置，给鱼看
    this.fx = 1; // 画质允许天气的粒子画几成，由 perf.js 调
    this.wet = 0; // 天有多阴（0-1），下雨下雪时慢慢变阴
    this.wetGoal = 0;
    this.seasonStamp = '';
    this.dressStamp = sceneStamp();
    this.scatter = null; // 草地上的零碎：野花、草丛、落叶、雪堆
    this.puddles = null; // 水洼
    this.scatterKey = '';
    this.puddle = 0; // 水洼显出来几成：雨下一阵子才有，停了慢慢干
    this.raining = false;
    this.lastCtx = null;
    // 天气要知道的事：哪些树会落叶、画得多细、哪里是水面
    this.env = {
      trees: [],
      detail: SCENE.detail,
      isWater: (x, z) => {
        const c = this.world && this.world.cell(Math.floor(x + HALF_SIZE), Math.floor(z + HALF_SIZE));
        return !c || (c.water && !c.g && !c.s.length);
      },
    };
    this.seasonTint = new THREE.Color(1, 1, 1);
    this.seasonBright = 1;
    this.markerBase = 0.26;
    this.time = 0;
    this.night = 0;
    this.sunTheta = 0;
    this.isDay = true;

    // 每个格子一个容器，零件都挂在容器下面
    this.cellGroups = [];
    this.parts = [];
    this.root = new THREE.Group();
    this.scene.add(this.root);
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const g = new THREE.Group();
        g.position.set(x - HALF_SIZE + 0.5, 0, z - HALF_SIZE + 0.5);
        this.root.add(g);
        this.cellGroups.push(g);
        this.parts.push(new Map());
      }
    }
    this.swayers = new Set();
    this.bobbers = new Set();
    this.spinners = new Set();
    this.turners = new Set();
    this.hands = new Set(); // 钟楼的指针
    this.baked = new Map(); // 合并好的格子：第几格 → { meshes, hidden }（见 bake）
    this.toBake = new Map(); // 等着合并的格子：第几格 → 到什么时候
    this.falling = new Set(); // 整座正往下落的格子
    this.sinking = []; // 开始画面收场时，一格格往下沉的陆地
    this.stale = new Map(); // 换季后等着重画的零件：'格子:零件' → 要画成什么样。每帧画几个，不挤在同一帧里
    this.dayT = 0;
    this.emitters = [];
    this.sprayers = [];
    this.smokeTimer = 0;
    this.sprayTimer = 0;

    // 拾取用的隐形盒子
    this.pickGeo = new THREE.BoxGeometry(1, 1, 1);
    this.pickMat = new THREE.MeshBasicMaterial();
    this.pickCells = new THREE.Group();
    this.pickBalconies = new THREE.Group();
    this.pickCells.visible = false;
    this.pickBalconies.visible = false;
    this.pickThings = new THREE.Group();
    this.pickThings.visible = false;
    this.scene.add(this.pickCells, this.pickBalconies, this.pickThings);
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const m = new THREE.Mesh(this.pickGeo, this.pickMat);
        m.userData = { x, z };
        this.pickCells.add(m);
      }
    }
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // 摆放虚影、落点高亮、拆除标记
    this.ghost = new THREE.Group();
    this.ghost.visible = false;
    this.scene.add(this.ghost);
    this.ghostType = null;
    this.ghostPos = new THREE.Vector3();
    this.ghostRot = 0;
    this.ghostShake = 0;
    this.ghostFresh = true;
    // 虚影的轮廓线：能放是深褐色，不能放是深红色
    this.ghostLine = new THREE.LineBasicMaterial({ color: '#4a3a30', transparent: true, opacity: 0.75, depthWrite: false });
    this.okColor = new THREE.Color('#f4fff0');
    this.badColor = new THREE.Color('#ff8f7c');

    this.hl = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false, color: '#ffffff' }),
    );
    this.hl.rotation.x = -Math.PI / 2;
    this.hl.visible = false;
    this.hl.renderOrder = 3;
    this.scene.add(this.hl);
    this.hlPos = new THREE.Vector3();

    this.marker = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: '#ff7a66', transparent: true, opacity: 0.32, depthWrite: false }),
    );
    this.marker.visible = false;
    this.marker.renderOrder = 3;
    this.scene.add(this.marker);

    // 点居民卡片时，在他的家上闪一下的标记。备两个：他的想法和另一位有关时，两家一起闪
    this.pingBoxes = [0, 1].map(() => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0, depthWrite: false }));
      b.visible = false;
      b.renderOrder = 3;
      this.scene.add(b);
      return b;
    });

    // 新手引路用的落点：一直亮着，头上有个一上一下的小箭头，直到玩家点下去
    this.beacons = [0, 1].map(() => {
      const g = new THREE.Group();
      const box = new THREE.Mesh(this.pickGeo, new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.4, depthWrite: false }));
      box.renderOrder = 3;
      // 箭头不管前面有没有房子挡着都看得见
      const cone = new THREE.ConeGeometry(0.17, 0.3, 4);
      cone.rotateX(Math.PI);
      const arrow = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: '#ffc94a', depthTest: false, transparent: true }));
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(cone), new THREE.LineBasicMaterial({ color: '#5a3a26', depthTest: false, transparent: true }));
      arrow.renderOrder = 6;
      edge.renderOrder = 7;
      arrow.add(edge);
      g.add(box, arrow);
      g.userData = { box, arrow };
      g.visible = false;
      this.scene.add(g);
      return g;
    });

    // 点开居民时地上的标记：put 能放的格子（金色的圈）、bad 碍事的房子（红框）；路要通到的地方借用引路的箭头（setBeacons）
    const many = (geo, mat) => {
      const m = new THREE.InstancedMesh(geo, mat, 128);
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = 3;
      this.scene.add(m);
      return m;
    };
    const flat = new THREE.PlaneGeometry(1, 1);
    flat.rotateX(-Math.PI / 2);
    const tint = (color, map = null) => new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false });
    const patch = ringTexture(0.5);
    this.marks = { put: many(flat, tint('#ffc23d', patch)), bad: many(this.pickGeo, tint('#ff4a33')) };
    // 满岛时能放的格子多半夹在楼中间：被楼挡住的部分也淡淡透出来
    this.marks.through = many(flat, tint('#ffc23d', patch));
    this.marks.through.material.depthTest = false;
    this.marks.bad.material.depthTest = false;

    // 愿望达成时，亮在他家那一层外面的一圈边框
    this.cheerBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0, depthWrite: false }));
    this.cheerBox.visible = false;
    this.cheerBox.renderOrder = 4;
    this.scene.add(this.cheerBox);

    // 圈选框：四条边加一层淡淡的底色。拖动时，圈住的格子连同上面的东西一起跟着走
    this.selMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false });
    this.selFillMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16, depthWrite: false });
    this.selGroup = new THREE.Group();
    this.selBars = [0, 1, 2, 3].map(() => new THREE.Mesh(this.pickGeo, this.selMat));
    this.selFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.selFillMat);
    this.selFill.rotation.x = -Math.PI / 2;
    for (const m of [...this.selBars, this.selFill]) {
      m.renderOrder = 3;
      this.selGroup.add(m);
    }
    this.selGroup.visible = false;
    this.scene.add(this.selGroup);
    this.selBase = new THREE.Vector3();
    this.selOff = new THREE.Vector3();
    this.selGoal = new THREE.Vector3();
    this.lifted = [];

    // 系统里开了"减弱动态效果"：镜头直接到位，不晃动、不弹跳
    const calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.calm = !!calm && calm.matches;
    if (calm && calm.addEventListener) calm.addEventListener('change', () => (this.calm = calm.matches));

    this.hover = null;
    // 先给一份尺寸垫底：嵌在别的网页里、一开始缩成零的时候 resize 不会算，镜头和落叶拿空的去除会算出坏数，放大以后也回不来
    this.w = 1280;
    this.h = 720;
    this.viewH = VIEW_H;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // 有些手机浏览器转屏时不报 resize，或者报得太早，尺寸还是旧的
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 300));
    this.setTime(0.1);
    this.updateCamera(1);
  }

  // ---------- 地形 ----------

  setWorld(world) {
    this.world = world;
    if (this.terrain) {
      // 重新开始：把陆地和沙洲换成新世界的样子
      for (const m of [...this.zoneLand, ...this.zoneSand]) {
        if (!m) continue;
        this.scene.remove(m);
        m.geometry.dispose();
      }
      for (const g of this.cellGroups) g.position.y = 0;
      this.falling.clear();
      this.balloons.clear();
      this.dropScatter();
    } else {
      this.terrain = buildTerrain(world);
      this.sea = new Sea(world);
      this.sea.setDetail(SCENE.detail);
      this.scene.add(this.terrain.base, this.sea.mesh);
      this.fish = new Fish(this.scene, this.sea);
      this.fish.setDetail(SCENE.detail);
      this.setTime(this.dayT);
    }
    this.terrainGen = (this.terrainGen || 0) + 1;
    this.zoneLand = [];
    this.zoneSand = [];
    for (let zone = 0; zone <= MAX_STAGE; zone++) {
      if (zone <= world.stage) {
        this.zoneLand[zone] = buildZoneLand(world, zone);
        this.scene.add(this.zoneLand[zone]);
      } else {
        this.zoneSand[zone] = buildZoneSand(world, zone);
        this.scene.add(this.zoneSand[zone]);
      }
    }
    this.frameStage(world.stage, true);
  }

  // 让影子不抖。
  // three.js 原本的做法是把阴影贴图对着太阳拍：太阳一走，贴图的格子就跟着在地面上滑，
  // 影子的边缘每一帧都落在不同的格子上，看上去就一直在抖。
  // 这里改成贴图的格子钉在地面上不动（一格对着地面上固定的一小块），太阳的方向只体现为"越高的东西
  // 影子偏得越远"：高度为 y 的一点，落在贴图上地面 (x - y·sx, z - y·sz) 的位置，深度就是它的高度。
  // 这样地面上的影子只按它真正移动的速度挪，不再跟着格子一起闪。
  steadyShadows() {
    const sh = this.sun.shadow;
    const cam = sh.camera;
    const Y_TOP = 9; // 这个高度以上的东西不投影子
    const Y_BOTTOM = -1.3;
    sh.updateMatrices = (light) => {
      // 贴图直接按世界坐标拍，不再有"镜头的位置和朝向"
      cam.position.set(0, 0, 0);
      cam.quaternion.identity();
      cam.matrixWorld.identity();
      cam.matrixWorldInverse.identity();
      const ly = light.position.y - light.target.position.y;
      const sx = (light.position.x - light.target.position.x) / ly;
      const sz = (light.position.z - light.target.position.z) / ly;
      const box = this.shadowBox;
      const texel = (2 * box.half) / sh.mapSize.x;
      // 太阳低的时候，高处的屋顶落在贴图上偏得远：把贴图朝那边挪一点。只按整格挪，格子对着的地面不变
      const snap = (v) => Math.round(v / texel) * texel;
      const cx = snap(box.x + Math.max(-2.5, Math.min(2.5, -sx * 1.5)));
      const cz = snap(box.z + Math.max(-2.5, Math.min(2.5, -sz * 1.5)));
      const a = 1 / box.half;
      const yh = (Y_TOP - Y_BOTTOM) / 2;
      const ym = (Y_TOP + Y_BOTTOM) / 2;
      // 第二行取负号：保持和普通镜头一样的左右手关系，不然正反面会弄反
      cam.projectionMatrix.set(a, -sx * a, 0, -cx * a, 0, sz * a, -a, cz * a, 0, -1 / yh, 0, ym / yh, 0, 0, 0, 1);
      sh._frustum.setFromProjectionMatrix(cam.projectionMatrix);
      sh.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix);
    };
  }

  // 竖着拿的手机上下都是海：凑近到陆地的左右两头快碰到屏幕边，格子大些好点。返回比平时再放大几倍
  fitZoom(f) {
    if (this.w / this.h >= 0.75) return 1;
    let half = 0; // 陆地从镜头中心往左右最远伸出多少。镜头斜着看，每次转九十度，两条对角线都要算
    if (this.world) {
      for (let z = 0; z < SIZE; z++) {
        for (let x = 0; x < SIZE; x++) {
          const c = this.world.cell(x, z);
          if (c.locked || c.water) continue;
          const p = this.cellCenter(x, z);
          half = Math.max(half, Math.abs(p.x - f.x - (p.z - f.z)), Math.abs(p.x - f.x + (p.z - f.z)));
        }
      }
    }
    if (!half) return 1.18;
    const fit = (this.viewH * this.w) / this.h / (Math.SQRT2 * (half + 1)) / f.zoom;
    return Math.min(1.75, Math.max(1.18, fit));
  }

  // 把镜头和阴影范围对准小岛现在的大小
  frameStage(stage, instant = false) {
    const f = FRAMES[stage];
    this.frame = f;
    this.targetGoal.set(f.x, 0.7, f.z);
    this.fit = this.fitZoom(f);
    this.zoomGoal = f.zoom * this.fit;
    if (instant) {
      this.target.copy(this.targetGoal);
      this.zoom = this.zoomGoal;
    }
    // 阴影只要盖住已经长出来的陆地，外加一圈余量：范围越小，影子越清楚
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    if (this.world) {
      for (let z = 0; z < SIZE; z++) {
        for (let x = 0; x < SIZE; x++) {
          const c = this.world.cell(x, z);
          if (c.zone < 0 || c.zone > stage) continue;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x + 1);
          z0 = Math.min(z0, z);
          z1 = Math.max(z1, z + 1);
        }
      }
    }
    if (x1 > x0) this.shadowBox = { x: (x0 + x1) / 2 - HALF_SIZE, z: (z0 + z1) / 2 - HALF_SIZE, half: Math.max(x1 - x0, z1 - z0) / 2 + 3 };
    else this.shadowBox = { x: f.x, z: f.z, half: f.shadow };
    this.shadowAt = -1e9;
    this.sun.target.position.set(f.x, 0, f.z);
  }

  // 一片新陆地从海里升起来：离老岛近的格子先冒头，格子上的东西跟着一起升
  raiseZone(world, zone, startDelay = 0.6) {
    const sand = this.zoneSand[zone];
    if (sand) {
      this.zoneSand[zone] = null;
      this.anim.add(
        sand,
        1.6,
        (k) => {
          sand.position.y = -0.5 * ease.inOut(k);
        },
        {
          delay: startDelay,
          onDone: () => {
            this.scene.remove(sand);
            sand.geometry.dispose();
          },
        },
      );
    }
    const gen = this.terrainGen;
    const cells = buildZoneCells(world, zone);
    let last = 0;
    for (const c of cells) {
      const grp = this.cellGroups[c.z * SIZE + c.x];
      const dist = Math.hypot(c.x - START_CENTER.x, c.z - START_CENTER.z);
      const delay = startDelay + Math.max(0, dist - 4.5) * 0.13 + Math.random() * 0.08;
      last = Math.max(last, delay);
      c.mesh.position.y = RISE_DEPTH;
      grp.position.y = RISE_DEPTH;
      this.scene.add(c.mesh);
      this.anim.add(
        c.mesh,
        0.9,
        (k) => {
          const y = RISE_DEPTH * (1 - ease.outBack(k));
          c.mesh.position.y = y;
          grp.position.y = y;
        },
        {
          delay,
          onStart: () => {
            const p = c.mesh.position;
            for (let i = 0; i < 3; i++) {
              const a = Math.random() * 6.28;
              this.particles.spawn('drop', p.x + Math.cos(a) * 0.3, -0.15, p.z + Math.sin(a) * 0.3, Math.cos(a) * 0.5, 1.6 + Math.random(), Math.sin(a) * 0.5, 0.7, 0.06 + Math.random() * 0.04, -4);
            }
          },
        },
      );
    }
    // 全部升完以后，把一格格的网格换成合并好的一整片
    this.anim.add({}, last + 1.0, () => {}, {
      onDone: () => {
        for (const c of cells) {
          this.scene.remove(c.mesh);
          this.cellGroups[c.z * SIZE + c.x].position.y = 0;
        }
        if (gen !== this.terrainGen || this.zoneLand[zone]) return;
        this.zoneLand[zone] = buildZoneLand(world, zone);
        this.scene.add(this.zoneLand[zone]);
        this.refreshScatter(world);
      },
    });
    return last + 1.0;
  }

  // 开始画面收场：房子从外往里一格格缩回去，陆地一格格沉回水里，只剩中间那一片，正好是新玩家的岛。
  // 和 raiseZone 反着来，以后小岛长大时玩家会认出这个动作。返回要几秒
  foldAway(people) {
    const far = (x, z) => Math.hypot(x - START_CENTER.x, z - START_CENTER.z);
    const when = (x, z) => Math.max(0, 11.5 - far(x, z)) * 0.13;
    let last = 0;
    this.dropScatter();
    this.emitters = []; // 房子要没了，烟和水花也停
    this.sprayers = [];
    this.cellGroups.forEach((g, idx) => {
      if (!this.parts[idx].size) return;
      const at = when(idx % SIZE, Math.floor(idx / SIZE));
      this.anim.add(g, 0.26, (k) => g.scale.setScalar(Math.max(0.001, 1 - ease.inBack(k))), { delay: at, onDone: () => (g.visible = false) });
      last = Math.max(last, at + 0.26);
    });
    for (const r of people) {
      const o = r.obj;
      this.anim.add(o, 0.2, (k) => o.scale.setScalar(Math.max(0.001, 1 - k)), { delay: when(o.position.x + HALF_SIZE, o.position.z + HALF_SIZE), onDone: () => (o.visible = false) });
    }
    for (let zone = 1; zone <= MAX_STAGE; zone++) {
      const land = this.zoneLand[zone];
      if (!land) continue;
      this.scene.remove(land);
      land.geometry.dispose();
      this.zoneLand[zone] = null;
      this.zoneSand[zone] = buildZoneSand(this.world, zone);
      this.scene.add(this.zoneSand[zone]);
      for (const c of buildZoneCells(this.world, zone)) {
        const at = when(c.x, c.z) + 0.2;
        this.scene.add(c.mesh);
        this.sinking.push(c.mesh);
        this.anim.add(c.mesh, 0.6, (k) => (c.mesh.position.y = RISE_DEPTH * ease.inOut(k)), {
          delay: at,
          onStart: () => {
            if ((c.x + c.z) % 3) return;
            const p = c.mesh.position;
            this.particles.spawn('drop', p.x, -0.12, p.z, (Math.random() - 0.5) * 0.6, 1.5 + Math.random(), (Math.random() - 0.5) * 0.6, 0.6, 0.06, -4);
          },
          onDone: () => (c.mesh.visible = false),
        });
        last = Math.max(last, at + 0.6);
      }
    }
    return last;
  }

  // 收完（或者中途跳过）以后把格子的容器复原，还没沉完的陆地拿掉，接着就能摆新的世界
  unfold() {
    for (const m of this.sinking) {
      this.anim.cancel(m);
      this.scene.remove(m);
    }
    this.sinking.length = 0;
    for (const g of this.cellGroups) {
      this.anim.cancel(g);
      g.visible = true;
      g.scale.set(1, 1, 1);
    }
  }

  // ---------- 镜头 ----------

  pixelRatio() {
    return Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2) * this.resScale);
  }

  // 画质：scale 渲染分辨率的倍数；shadowSize 阴影贴图边长；shadowGap 阴影最少隔多少毫秒重画
  setQuality(scale, shadowSize, shadowGap) {
    if (scale !== this.resScale) {
      this.resScale = scale;
      this.renderer.setPixelRatio(this.pixelRatio());
    }
    const sh = this.sun.shadow;
    if (sh.mapSize.x !== shadowSize) {
      sh.mapSize.set(shadowSize, shadowSize);
      if (sh.map) {
        sh.map.dispose();
        sh.map = null;
      }
      this.shadowAt = -1e9;
    }
    this.shadowGap = shadowGap;
  }

  // 画得多细：0 只换颜色、屋顶和树有雪；1 再加地上的零碎和小物件上的雪；2 全都有（冰凌、涟漪、更密的花草）
  setDetail(d) {
    if (d === SCENE.detail) return;
    SCENE.detail = d;
    this.env.detail = d;
    this.dressStamp = sceneStamp();
    if (this.sea) this.sea.setDetail(d);
    if (this.fish) this.fish.setDetail(d);
    this.resync();
  }

  // 世界没变，只是画法变了：照上一次的样子重画一遍
  resync() {
    if (this.world && this.lastCtx && this.terrain) this.sync(this.world, this.lastCtx, 'season');
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!w || !h) return; // 嵌在别的网页里被缩没了：等它回来再算，不然镜头会算出坏数，岛就再也看不见了
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(this.pixelRatio()); // 缩放网页或换屏幕时，像素比会变
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    // 窗口很窄时保证整座岛都在画面里
    const vh = Math.max(VIEW_H, 21 / aspect);
    this.viewH = vh;
    // 竖着拿的手机为了装下整座岛，画面本来就缩小了好几倍；放大的上限跟着抬高，
    // 放到最大时房子在屏幕上和电脑上差不多大
    this.zoomMax = ZOOM_MAX * Math.min(2.5, vh / VIEW_H);
    // 玩到一半转了手机：横竖两种默认取景的倍数不一样，跟着换过去；玩家自己放大缩小的那部分留着
    if (this.frame) {
      const fit = this.fitZoom(this.frame);
      this.zoom *= fit / this.fit;
      this.zoomGoal *= fit / this.fit;
      this.fit = fit;
    }
    this.zoomGoal = Math.min(this.zoomGoal, this.zoomMax);
    this.camera.left = (-vh * aspect) / 2;
    this.camera.right = (vh * aspect) / 2;
    this.camera.top = vh / 2;
    this.camera.bottom = -vh / 2;
    this.camera.updateProjectionMatrix();
  }

  updateCamera(k) {
    this.az = lerp(this.az, this.azGoal, k);
    this.zoom = lerp(this.zoom, this.zoomGoal, k);
    this.target.lerp(this.targetGoal, k);
    const ce = Math.cos(ELEV);
    this.camera.position.set(
      this.target.x + Math.sin(this.az) * ce * CAM_DIST,
      this.target.y + Math.sin(ELEV) * CAM_DIST,
      this.target.z + Math.cos(this.az) * ce * CAM_DIST,
    );
    this.camera.lookAt(this.target);
    this.camera.zoom = this.zoom;
    this.lift = lerp(this.lift, this.liftGoal, k * 0.35);
    const cy = (this.lift * this.viewH) / this.zoom;
    this.camera.top = this.viewH / 2 + cy;
    this.camera.bottom = -this.viewH / 2 + cy;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  // 玩家自己动了镜头：立刻跟手，不再慢慢推
  rotateCam(dir) {
    this.glide = 0;
    this.azGoal += (dir * Math.PI) / 2;
  }

  zoomBy(delta) {
    this.glide = 0;
    this.zoomGoal = Math.min(this.zoomMax, Math.max(0.5, this.zoomGoal * Math.exp(-delta * 0.0012)));
  }

  // 手机上把镜头对准 list 里的这些格子：都放进屏幕上 area 那一块（没被界面盖住的地方），一格尽量有 want 像素宽
  leanIn(list, want, area) {
    this.glide = 0;
    const per = this.h / this.viewH; // 不放大时，一格的边长是多少像素
    const [s, c] = [Math.sin(this.azGoal), Math.cos(this.azGoal)];
    const [se, ce] = [Math.sin(ELEV), Math.cos(ELEV)];
    // 这些格子在画面上占多大：u 往右、v 往上，单位是格，零点是岛的正中
    let [u0, u1, v0, v1] = [1e9, -1e9, 1e9, -1e9];
    for (const p of list) {
      const x = p.x - HALF_SIZE + 0.5;
      const z = p.z - HALF_SIZE + 0.5;
      const u = x * c - z * s;
      const v = -(x * s + z * c) * se;
      u0 = Math.min(u0, u - 0.7);
      u1 = Math.max(u1, u + 0.7);
      v0 = Math.min(v0, v - 0.4);
      v1 = Math.max(v1, v + 0.4 + this.world.heightOf(this.world.cell(p.x, p.z)) * H * ce);
    }
    const fit = Math.min((area.r - area.l - 20) / (u1 - u0), (area.b - area.t - 12) / (v1 - v0)) / per;
    const was = this.zoomGoal;
    this.zoomGoal = Math.min(this.zoomMax, Math.max(was * 0.8, 0.5, Math.min(fit, Math.max(was, want / (per * Math.SQRT2)))));
    // 让这一片的中间落在那一块的中间，再换算成镜头该对着地面上的哪一点
    const unit = per * this.zoomGoal;
    const right = (u0 + u1) / 2 - ((area.l + area.r) / 2 - this.w / 2) / unit;
    const up = (v0 + v1) / 2 + ((area.t + area.b) / 2 - this.h / 2) / unit;
    const near = -(up - this.targetGoal.y * ce) / se;
    this.focusOn(right * c + near * s, near * c - right * s);
  }

  // 镜头停稳以后，(x, z) 那一格的地面会落在屏幕上哪一点（镜头还在路上时，project 给的是半道上的位置）
  settled(x, z) {
    const unit = (this.h / this.viewH) * this.zoomGoal;
    const [s, c] = [Math.sin(this.azGoal), Math.cos(this.azGoal)];
    const t = this.targetGoal;
    const dx = x - HALF_SIZE + 0.5 - t.x;
    const dz = z - HALF_SIZE + 0.5 - t.z;
    return { x: this.w / 2 + (dx * c - dz * s) * unit, y: this.h / 2 + ((dx * s + dz * c) * Math.sin(ELEV) + t.y * Math.cos(ELEV)) * unit };
  }

  // 双指捏合：按两指间距变化的倍数缩放
  zoomScale(f) {
    this.glide = 0;
    this.zoomGoal = Math.min(this.zoomMax, Math.max(0.5, this.zoomGoal * f));
  }

  pan(dx, dy) {
    this.glide = 0;
    const wpp = this.viewH / this.zoom / this.h;
    const rx = Math.cos(this.az);
    const rz = -Math.sin(this.az);
    const fx = -Math.sin(this.az);
    const fz = -Math.cos(this.az);
    const up = (dy * wpp) / Math.sin(ELEV);
    this.targetGoal.x = Math.min(PAN_LIMIT, Math.max(-PAN_LIMIT, this.targetGoal.x - rx * dx * wpp + fx * up));
    this.targetGoal.z = Math.min(PAN_LIMIT, Math.max(-PAN_LIMIT, this.targetGoal.z - rz * dx * wpp + fz * up));
  }

  focusOn(x, z) {
    this.targetGoal.x = Math.min(PAN_LIMIT, Math.max(-PAN_LIMIT, x));
    this.targetGoal.z = Math.min(PAN_LIMIT, Math.max(-PAN_LIMIT, z));
  }

  // 一格的边长现在在屏幕上是多少像素（正对着看的时候）
  unit() {
    return (this.h * this.zoom) / this.viewH;
  }

  project(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.w, y: (-p.y * 0.5 + 0.5) * this.h };
  }

  cellCenter(x, z, y = 0) {
    return new THREE.Vector3(x - HALF_SIZE + 0.5, y, z - HALF_SIZE + 0.5);
  }

  // ---------- 昼夜 ----------

  setTime(t) {
    this.dayT = t;
    let i = 0;
    while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const k = (t - a.t) / (b.t - a.t);
    this.sun.color.lerpColors(a.sun, b.sun, k);
    this.sun.intensity = lerp(a.si, b.si, k);
    this.hemi.color.lerpColors(a.sky, b.sky, k);
    this.hemi.groundColor.lerpColors(a.gnd, b.gnd, k);
    this.hemi.intensity = lerp(a.hi, b.hi, k);
    this.scene.background.lerpColors(a.sea, b.sea, k);
    // 季节给光染一点颜色；下雨下雪时阳光弱下去，天和海都灰一些
    const w = this.wet;
    this.sun.color.multiply(this.seasonTint);
    this.hemi.color.multiply(this.seasonTint).lerp(OVERCAST, w * 0.3);
    this.sun.intensity *= this.seasonBright * (1 - w * 0.4);
    this.hemi.intensity *= this.seasonBright * (1 - w * 0.04);
    this.scene.background.lerp(_a.copy(OVERCAST).multiplyScalar(0.3 + this.sun.intensity * 0.2), w * 0.28);

    // 太阳从东(+x)到西(-x)，略偏南；夜里换成月亮
    let theta;
    this.isDay = t < 0.59 || t >= 0.975;
    if (t < 0.59) theta = Math.PI * Math.min(1, t / 0.565);
    else if (t < 0.975) theta = Math.PI * (0.25 + (0.5 * (t - 0.59)) / 0.385);
    else theta = 0;
    this.sunTheta = theta;
    this.sun.position.set(this.frame.x + Math.cos(theta) * 30, Math.sin(theta) * 24 + 7, this.frame.z + 14);

    const night = t < 0.5 ? 0 : t < 0.95 ? smooth(0.5, 0.62, t) : 1 - smooth(0.95, 1, t);
    this.night = night;
    if (this.sea) this.sea.light(this.scene.background, night, w);
    for (let g = 0; g < 3; g++) {
      const on = smooth(0.15 + g * 0.22, 0.35 + g * 0.22, night);
      mats.glow[g].emissiveIntensity = on * 1.5;
    }
    mats.folk.emissiveIntensity = night * 0.3;
    mats.lamp.emissiveIntensity = 0.15 + night * 2.2;
    mats.lampGlow.opacity = night * 0.5;
    mats.pane.emissiveIntensity = night * 0.55;
    mats.beam.opacity = night * 0.2;
    mats.forge.emissiveIntensity = 0.9 + Math.sin(this.time * 9) * 0.12 + Math.sin(this.time * 23) * 0.06;
  }

  // ---------- 季节与天气 ----------

  // 颜色从季节 from 变到季节 to，k 是变到哪一步了（0-1）。只改颜色表和陆地；
  // 岛上的树、花园、菜地由随后的 sync 重画（它们的记号里带着 seasonStamp）
  setSeason(from, to, k) {
    for (const key of SEASON_KEYS) {
      _a.set(SEASON_COLORS[from][key] || SUMMER[key]);
      _b.set(SEASON_COLORS[to][key] || SUMMER[key]);
      C[key] = `#${_a.lerp(_b, k).getHexString()}`;
    }
    const la = SEASON_LIGHT[from];
    const lb = SEASON_LIGHT[to];
    this.seasonTint.setRGB(lerp(la[0], lb[0], k), lerp(la[1], lb[1], k), lerp(la[2], lb[2], k));
    this.seasonBright = lerp(la[3], lb[3], k);
    this.seasonStamp = `${from}${to}${k}`;
    // 积雪：入冬时分三档慢慢变厚，开春时慢慢化掉。树叶、花、落叶这些按离得近的那个季节算
    SCENE.snow = to === 3 ? Math.round(k * 3) : from === 3 ? Math.round((1 - k) * 3) : 0;
    SCENE.season = k >= 0.5 ? to : from;
    this.dressStamp = sceneStamp();
    resetLandCache();
    if (!this.terrain) return;
    // 已经长出来的陆地、还没长出来的沙洲，按新颜色重做。正在升起的那一片升完时自己会按新颜色合并
    const swap = (list, build) => {
      list.forEach((m, zone) => {
        if (!m) return;
        const y = m.position.y;
        this.scene.remove(m);
        m.geometry.dispose();
        list[zone] = build(this.world, zone);
        list[zone].position.y = y;
        this.scene.add(list[zone]);
      });
    };
    swap(this.zoneLand, buildZoneLand);
    swap(this.zoneSand, buildZoneSand);
  }

  // rain：下不下雨；drift：天上飘什么（'snow' 雪、'leaf' 落叶、'petal' 花瓣、null）；overcast：天阴不阴
  setWeather(rain, drift, overcast) {
    this.weather.set(rain, drift);
    this.wetGoal = overcast ? 1 : 0;
    this.raining = rain;
  }

  dropScatter() {
    for (const m of [this.scatter, this.puddles]) {
      if (!m) continue;
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.scatter = null;
    this.puddles = null;
    this.scatterKey = '';
  }

  // 草地上的零碎跟着世界和季节走：哪格盖了东西、哪片陆地长出来了、季节和画质，有一样变了才重做
  refreshScatter(world = this.world) {
    if (!world || !this.terrain) return;
    let key = `${this.dressStamp}/${this.seasonStamp}/`;
    for (let zone = 0; zone <= MAX_STAGE; zone++) key += this.zoneLand[zone] ? 1 : 0;
    for (const c of world.cells) key += c.g ? (c.g.t === 'tree' ? 't' : 'x') : c.s.length ? 'x' : '.';
    if (key === this.scatterKey) return;
    this.dropScatter();
    this.scatterKey = key;
    const { ground, puddles } = buildScatter(world, (zone) => !!this.zoneLand[zone]);
    this.scatter = ground;
    this.puddles = puddles;
    if (ground) this.scene.add(ground);
    if (puddles) {
      puddles.visible = this.puddle > 0.1;
      this.scene.add(puddles);
    }
  }

  // ---------- 零件同步 ----------

  // mode：'place' 玩家刚摆放或拆除；'bulk' 撤销、重做、重置；'init' 首次载入；'instant' 整块移动后直接换好
  // mode：'place' 玩家刚摆了东西；'init' 开局；'bulk' 一大批变化；'instant' 直接换上、不播动画；
  // 'season' 换季、换画质：世界没变，只是画法变了，旧的先留着，分到后面十来帧里一个个换掉（见 drainStale）
  sync(world, ctx, mode = 'bulk') {
    const lazy = mode === 'season';
    if (lazy) mode = 'instant';
    let grown = 0;
    let order = 0;
    this.emitters = [];
    this.sprayers = [];
    this.lastCtx = ctx;
    const trees = [];
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const idx = z * SIZE + x;
        const group = this.cellGroups[idx];
        const map = this.parts[idx];
        const descs = describeCell(world, x, z, ctx);
        const seen = new Set();
        // 空地上盖第一层：墙、窗、屋顶当成一整座落下来，不是先掉一个光盒子再长出顶。
        // 叠楼也一样：新的一层连同它上面的屋顶一起落下。base：这一次从哪个高度往上是新落下来的
        const whole = mode === 'place' && !map.size && world.cell(x, z).s.length > 0;
        const added = mode === 'place' && !whole ? descs.find((d) => /^b\d+$/.test(d.key) && d.y > 0 && !map.has(d.key)) : null;
        const base = added ? added.y : Infinity;
        const falling = [];
        if (whole) this.dropCell(idx, () => this.impact(x, z, 0, 1));
        for (const d of descs) {
          seen.add(d.key);
          const y = d.y || 0;
          const sig = d.kind + JSON.stringify(d.p) + (SEASONAL.has(d.kind) ? this.seasonStamp : '') + (DRESSED.has(d.kind) ? this.dressStamp : '');
          if (d.kind === 'tree' && d.p.seed % 2 === 0) trees.push([group.position.x, group.position.z]);
          const cur = map.get(d.key);
          if (cur && cur.sig === sig) {
            if (this.stale.size) this.stale.delete(`${idx}:${d.key}`); // 又变回了现在这个样子：排着队的那一次作废
            if (Math.abs(cur.y - y) > 1e-4) {
              cur.y = y;
              this.unbake(idx);
              if (y > base) falling.push([cur.obj, y]);
              else this.moveTo(cur.obj, y);
            }
            this.addEmitter(group, cur.obj, y);
            continue;
          }
          this.unbake(idx);
          const sk = `${idx}:${d.key}`;
          if (lazy && cur && cur.kind === d.kind) {
            // 只是换个季节的样子：先记下，稍后再换
            if (Math.abs(cur.y - y) > 1e-4) {
              cur.y = y;
              this.moveTo(cur.obj, y);
            }
            this.stale.set(sk, { idx, key: d.key, kind: d.kind, p: d.p, sig, x, z });
            this.addEmitter(group, cur.obj, y);
            continue;
          }
          // 本来就排着队要换成这个样子的：现在直接换上，不当成新变化来播动画
          const queued = this.stale.get(sk);
          const quiet = !!queued && queued.sig === sig;
          this.stale.delete(sk);
          const obj = buildPart(d.kind, d.p);
          obj.position.y = y;
          obj.userData.phase = (x * 2.399 + z * 3.883) % 6.28; // 摇摆的节拍按位置定：换季重画时树不会突然抖一下
          group.add(obj);
          const rec = { obj, sig, y, kind: d.kind };
          map.set(d.key, rec);
          this.track(obj);
          this.addEmitter(group, obj, y);
          if (cur) {
            this.destroy(cur.obj);
            if (y >= base) falling.push([obj, y]);
            else if (!quiet && mode !== 'init' && mode !== 'instant') this.popIn(obj);
          } else if (mode === 'instant') {
            // 整块移动：东西已经在眼前挪过来了，直接出现，不再播动画
          } else if (whole && !LATE.has(d.kind)) {
            // 跟着整座一起落，不单独播
          } else if (y >= base && !LATE.has(d.kind)) {
            falling.push([obj, y]);
          } else if (mode === 'place' && d.anim === 'drop') {
            this.dropIn(obj, d.fall, () => this.impact(x, z, y, d.fall ? 1 : 0.7));
          } else if (mode === 'place') {
            this.growIn(obj, 0.16 + 0.045 * grown++);
          } else if (mode === 'init') {
            this.growIn(obj, 0.35 + (Math.abs(x - START_CENTER.x) + Math.abs(z - START_CENTER.z)) * 0.04);
          } else {
            this.growIn(obj, 0.012 * Math.min(order++, 20));
          }
        }
        if (falling.length) this.dropStorey(falling, base, () => this.impact(x, z, base, 0.7));
        for (const [key, rec] of map) {
          if (seen.has(key)) continue;
          this.unbake(idx);
          map.delete(key);
          this.removePart(rec.obj, mode !== 'init' && mode !== 'instant', mode === 'place');
        }
      }
    }
    this.env.trees = trees;
    this.refreshScatter(world);
    this.nightGlow.rebuild(world, ctx.homes || []);
    this.rebuildPicks(world);
    return { grown };
  }

  // 把排着队的零件换成新季节的样子。每帧最多花 budget 毫秒，至少换一个
  drainStale(budget = 3) {
    if (!this.stale.size) return;
    const t0 = performance.now();
    for (const [sk, q] of this.stale) {
      this.stale.delete(sk);
      const map = this.parts[q.idx];
      const cur = map.get(q.key);
      // 这期间被拆了、换成别的了，或者已经是这个样子了：不用管
      if (!cur || cur.kind !== q.kind || cur.sig === q.sig) continue;
      this.unbake(q.idx);
      const obj = buildPart(q.kind, q.p);
      obj.position.y = cur.y;
      obj.userData.phase = (q.x * 2.399 + q.z * 3.883) % 6.28;
      obj.rotation.x = cur.obj.rotation.x;
      obj.rotation.z = cur.obj.rotation.z;
      this.cellGroups[q.idx].add(obj);
      this.destroy(cur.obj);
      map.set(q.key, { obj, sig: q.sig, y: cur.y, kind: q.kind });
      this.track(obj);
      if (performance.now() - t0 > budget) break;
    }
    // 都换完了：喷泉结没结冰变了，重新数一遍哪里冒烟、哪里喷水
    if (!this.stale.size) this.refreshEmitters();
  }

  // ---------- 合批 ----------
  // 一座楼由墙、窗、门、屋顶等许多零件拼成，每个零件都要单独交给显卡画一次，满岛时一帧要交一千多次，最费的就是这个。
  // 所以一格里的东西停稳以后，把其中不会动的零件按材质并成一两个大网格，原来的藏起来；
  // 这一格要变样子之前先拆开还原，零件的动画、替换照旧一件件来。拾取用的是另外的隐形盒子，不受影响

  // 还原成一件件的零件，过一会儿没动静了再合
  unbake(idx) {
    this.toBake.set(idx, this.time + 1.4);
    const b = this.baked.get(idx);
    if (!b) return;
    this.baked.delete(idx);
    for (const m of b.hidden) m.visible = true;
    for (const m of b.meshes) {
      this.cellGroups[idx].remove(m);
      m.geometry.dispose();
    }
  }

  // 每帧最多合两格，不挤在一起
  drainBake() {
    let left = 2;
    for (const [idx, at] of this.toBake) {
      if (at > this.time) continue;
      this.toBake.delete(idx);
      this.bake(idx);
      if (--left <= 0) break;
    }
  }

  bake(idx) {
    const lots = new Map(); // 材质 → 要并在一起的零件
    for (const { obj } of this.parts[idx].values()) {
      // 会摇的（树）、还在长出来的不并
      if (obj.userData.sway) continue;
      if (!obj.visible || this.anim.has(obj)) {
        this.toBake.set(idx, this.time + 0.7);
        return;
      }
      obj.updateMatrix();
      for (const m of obj.children) {
        const u = m.userData;
        if (!m.isMesh || m.children.length || u.bob || u.spin || u.turn || u.hand || u.fx || u.shared || m.material.transparent) continue;
        if (!lots.has(m.material)) lots.set(m.material, []);
        lots.get(m.material).push([obj, m]);
      }
    }
    const meshes = [];
    const hidden = [];
    for (const [mat, list] of lots) {
      if (list.length < 2) continue;
      const geo = mergeGeos(list.map(([obj, m]) => {
        m.updateMatrix();
        return [m.geometry, _m4.multiplyMatrices(obj.matrix, m.matrix).clone()];
      }));
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = list.some(([, m]) => m.castShadow);
      mesh.receiveShadow = list.some(([, m]) => m.receiveShadow);
      this.cellGroups[idx].add(mesh);
      meshes.push(mesh);
      for (const [, m] of list) {
        m.visible = false;
        hidden.push(m);
      }
    }
    if (meshes.length) this.baked.set(idx, { meshes, hidden });
  }

  refreshEmitters() {
    this.emitters = [];
    this.sprayers = [];
    this.parts.forEach((map, idx) => {
      for (const rec of map.values()) this.addEmitter(this.cellGroups[idx], rec.obj, rec.y);
    });
  }

  // 烟囱冒烟、喷泉喷水的位置
  addEmitter(group, obj, y) {
    const u = obj.userData;
    const at = u.smoke || u.spray;
    if (!at) return;
    const [lx, ly, lz] = at;
    const r = obj.rotation.y;
    (u.smoke ? this.emitters : this.sprayers).push({
      x: group.position.x + lx * Math.cos(r) + lz * Math.sin(r),
      y: y + ly,
      z: group.position.z - lx * Math.sin(r) + lz * Math.cos(r),
    });
  }

  track(obj) {
    if (obj.userData.sway) {
      if (obj.userData.phase === undefined) obj.userData.phase = Math.random() * 6.28;
      this.swayers.add(obj);
    }
    for (const c of obj.children) {
      if (c.userData.bob) this.bobbers.add(c);
      if (c.userData.spin) this.spinners.add(c);
      if (c.userData.turn) this.turners.add(c);
      if (c.userData.hand) this.hands.add(c);
    }
  }

  destroy(obj) {
    this.anim.cancel(obj);
    this.swayers.delete(obj);
    for (const c of obj.children) {
      this.bobbers.delete(c);
      this.spinners.delete(c);
      this.turners.delete(c);
      this.hands.delete(c);
      if (c.geometry && !c.userData.shared) c.geometry.dispose();
    }
    if (obj.parent) obj.parent.remove(obj);
  }

  removePart(obj, animate, dust) {
    if (!animate || !obj.visible) {
      this.destroy(obj);
      return;
    }
    this.swayers.delete(obj);
    if (dust) {
      const p = obj.getWorldPosition(new THREE.Vector3());
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * 6.28;
        this.particles.spawn('dust', p.x, p.y + 0.15, p.z, Math.cos(a) * 1.1, 0.9 + Math.random() * 0.6, Math.sin(a) * 1.1, 0.45, 0.08 + Math.random() * 0.05, -1.5);
      }
    }
    const s0 = obj.scale.x;
    const r0 = obj.rotation.y;
    this.anim.add(
      obj,
      0.17,
      (k) => {
        const s = Math.max(0.001, s0 * (1 - ease.inBack(k)));
        obj.scale.setScalar(s);
        obj.rotation.y = r0 + k * 0.5;
      },
      { onDone: () => this.destroy(obj) },
    );
  }

  // 落下并压扁回弹。fall 为 false 时只有回弹（用于叠在楼上的块）
  dropIn(obj, fall, onImpact) {
    const y0 = obj.position.y;
    const fallT = fall ? 0.1 : 0;
    let hit = false;
    this.anim.add(obj, fallT + 0.6, (k, time) => {
      if (time < fallT) {
        const f = time / fallT;
        obj.position.y = y0 + 0.34 * (1 - f * f);
        obj.scale.set(0.9, 1.14, 0.9);
        return;
      }
      if (!hit) {
        hit = true;
        if (onImpact) onImpact();
      }
      const tau = time - fallT;
      const e = this.calm ? 0 : Math.exp(-8.5 * tau) * Math.cos(21 * tau);
      obj.position.y = y0;
      if (k >= 1) obj.scale.set(1, 1, 1);
      else obj.scale.set(1 + 0.2 * e, 1 - 0.34 * e, 1 + 0.2 * e);
    });
  }

  // 楼上新添的一层：墙、窗和屋顶当成一整块落到 base 这个高度，一起压扁、回弹。list：[[零件, 它该在的高度]]
  dropStorey(list, base, onImpact) {
    const fallT = this.calm ? 0 : 0.11;
    list.forEach(([obj, y], i) => {
      let hit = i > 0;
      obj.visible = true;
      this.anim.add(obj, fallT + 0.6, (k, time) => {
        const fall = time < fallT;
        if (!fall && !hit) {
          hit = true;
          onImpact();
        }
        const f = fall ? time / fallT : 1;
        const tau = time - fallT;
        const e = this.calm || k >= 1 ? 0 : fall ? -0.25 : Math.exp(-8 * tau) * Math.cos(20 * tau);
        const sy = 1 - 0.3 * e;
        obj.position.y = base + (y - base) * sy + 0.4 * (1 - f * f);
        obj.scale.set(1 + 0.16 * e, sy, 1 + 0.16 * e);
      });
    });
  }

  // 一整格的东西一起落下、压扁、回弹
  dropCell(idx, onImpact) {
    const g = this.cellGroups[idx];
    const fallT = this.calm ? 0 : 0.13;
    let hit = false;
    this.falling.add(idx);
    this.anim.add(g, fallT + 0.62, (k, time) => {
      if (time < fallT) {
        const f = time / fallT;
        g.position.y = 0.55 * (1 - f * f);
        g.scale.set(0.93, 1.1, 0.93);
        return;
      }
      if (!hit) {
        hit = true;
        this.falling.delete(idx);
        onImpact();
      }
      const tau = time - fallT;
      const e = this.calm ? 0 : Math.exp(-7.5 * tau) * Math.cos(19 * tau);
      g.position.y = 0;
      if (k >= 1) g.scale.set(1, 1, 1);
      else g.scale.set(1 + 0.15 * e, 1 - 0.27 * e, 1 + 0.15 * e);
    });
  }

  growIn(obj, delay = 0) {
    obj.visible = false;
    obj.scale.setScalar(0.001);
    this.anim.add(obj, 0.4, (k) => obj.scale.setScalar(Math.max(0.001, ease.outBack(k))), {
      delay,
      onStart: () => {
        obj.visible = true;
      },
    });
  }

  popIn(obj) {
    obj.scale.setScalar(0.8);
    this.anim.add(obj, 0.3, (k) => obj.scale.setScalar(0.8 + 0.2 * ease.outBack(k)));
  }

  moveTo(obj, y) {
    const y0 = obj.position.y;
    obj.visible = true;
    this.anim.add(obj, 0.42, (k) => {
      obj.position.y = y0 + (y - y0) * ease.outBack(k);
      const e = Math.sin(k * Math.PI) * 0.12;
      obj.scale.set(1 - e * 0.5, 1 + e, 1 - e * 0.5);
      if (k >= 1) obj.scale.set(1, 1, 1);
    });
  }

  wobble(x, z, amp, delay) {
    if (this.calm) return;
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE) return;
    const idx = z * SIZE + x;
    // 正往下落的不晃：两个动画用的是同一个容器，晃一下会把下落顶掉，房子就停在半空了
    if (!this.parts[idx].size || this.falling.has(idx)) return;
    const g = this.cellGroups[idx];
    this.anim.add(
      g,
      0.55,
      (k, t) => {
        const e = Math.exp(-7.5 * t) * Math.sin(19 * t);
        if (k >= 1) g.scale.set(1, 1, 1);
        else g.scale.set(1 + amp * 0.5 * e, 1 - amp * e, 1 + amp * 0.5 * e);
      },
      { delay },
    );
  }

  // 落地的冲击：一圈尘土，周围的建筑跟着晃一下
  impact(x, z, y, strength = 1) {
    const cx = x - HALF_SIZE + 0.5;
    const cz = z - HALF_SIZE + 0.5;
    const n = Math.round(8 * strength);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + Math.random() * 0.5;
      const sp = 1.5 + Math.random() * 0.9;
      this.particles.spawn('dust', cx + Math.cos(a) * 0.4, y + 0.05, cz + Math.sin(a) * 0.4, Math.cos(a) * sp, 0.5 + Math.random() * 0.5, Math.sin(a) * sp, 0.5 + Math.random() * 0.2, 0.07 + Math.random() * 0.06, -0.6);
    }
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const dist = Math.hypot(dx, dz);
        this.wobble(x + dx, z + dz, (0.07 * strength) / dist, 0.03 * dist);
      }
    }
  }

  // which：用哪一个标记（0 自己家，1 对方家）。secs：闪多久；话里说到哪间房，就一直闪到说完，前面有楼挡着也透出来
  ping({ x, z, level }, which = 0, secs = PING_SECS) {
    const b = this.pingBoxes[which];
    this.anim.cancel(b);
    b.position.set(x - HALF_SIZE + 0.5, level * H + H / 2, z - HALF_SIZE + 0.5);
    b.visible = true;
    b.material.depthTest = secs <= PING_SECS;
    this.anim.add(
      b,
      secs,
      (k, t) => {
        const s = 1 + 0.08 * Math.sin(t * 9);
        b.scale.set(0.98 * s, H + 0.06, 0.98 * s);
        const left = Math.min(1, ((1 - k) * secs) / PING_SECS); // 最后这一段慢慢淡掉
        b.material.opacity = 0.5 * left * (0.6 + 0.4 * Math.sin(t * 9));
      },
      {
        onDone: () => {
          b.visible = false;
        },
      },
    );
  }

  // 新手引路指着的地方。list：[{ x, z, level, box 整块（要盖房子）, tall 已有的房子几层高, dir 哪面墙（要装阳台）}]，都没有就是平地上的一格；传空的收起
  setBeacons(list) {
    this.beacons.forEach((g, i) => {
      const p = list[i];
      g.visible = !!p;
      if (!p) return;
      const { box, arrow } = g.userData;
      const cx = p.x - HALF_SIZE + 0.5;
      const cz = p.z - HALF_SIZE + 0.5;
      if (p.dir !== undefined) {
        const d = DIRS[p.dir];
        g.position.set(cx + d.x * 0.56, p.level * H, cz + d.z * 0.56);
        box.position.y = H / 2;
        box.scale.set(d.x ? 0.16 : 0.86, H * 0.86, d.z ? 0.16 : 0.86);
        g.userData.top = H + 0.28;
      } else {
        const h = p.box ? H * Math.max(0.94, p.tall || 0) : 0.1;
        g.position.set(cx, (p.level || 0) * H, cz);
        box.position.y = h / 2 + 0.02;
        box.scale.set(0.92, h, 0.92);
        g.userData.top = h + 0.32;
      }
      arrow.rotation.y = this.az;
    });
  }

  // 地上的标记（game.js 的 showWhere，写法见 wishes.js 的 HOWTO）。传空的收起
  setMarks(sets) {
    const s = { goal: [], walls: [], put: [], roofs: [], bad: [], ...sets };
    // 要刷的墙、要装阳台的墙、路要通到的地方，借用引路的箭头
    this.setBeacons([...s.walls.map((p) => ({ ...p, box: true, dir: s.tool === 'balcony' ? p.dir : undefined })), ...s.goal.map((p) => ({ ...p, box: true, tall: this.world.heightOf(this.world.cell(p.x, p.z)) }))]);
    const lists = { put: [...s.put, ...s.roofs], bad: s.bad };
    lists.through = lists.put;
    const mat = new THREE.Matrix4();
    for (const [k, m] of Object.entries(this.marks)) {
      const list = lists[k].slice(0, 128);
      m.visible = list.length > 0;
      m.count = list.length;
      list.forEach((p, i) => {
        const c = this.world.cell(p.x, p.z);
        const x = p.x - HALF_SIZE + 0.5;
        const z = p.z - HALF_SIZE + 0.5;
        const tall = Math.max(this.world.heightOf(c) * H, 0.3) + 0.12;
        // 水面上的格子标在水面，刷屋顶的标在屋顶上
        const y = c.water && !c.g ? SEA_LEVEL + 0.05 : this.world.heightOf(c) * H + (c.s.length ? 0.5 : 0.03);
        if (k === 'put' || k === 'through') mat.makeScale(0.94, 1, 0.94).setPosition(x, y, z);
        else mat.makeScale(1.04, tall, 1.04).setPosition(x, tall / 2, z);
        m.setMatrixAt(i, mat);
      });
      m.instanceMatrix.needsUpdate = true;
    }
  }

  // 镜头转到 az 的时候，这一格的地面是不是被前面的楼挡住了：从格子中心朝镜头一路看过去，路上有没有比视线高的楼
  // y：看的不是最上面，而是这么高的地方（某一层的墙）
  hiddenAt(x, z, az, y = this.world.heightOf(this.world.cell(x, z)) * H) {
    const base = y;
    const rise = Math.tan(ELEV);
    for (let d = 0.6; d < 12; d += 0.2) {
      const cx = Math.floor(x + 0.5 + Math.sin(az) * d);
      const cz = Math.floor(z + 0.5 + Math.cos(az) * d);
      if (cx === x && cz === z) continue; // 看的是中间某一层的墙时，自己上面那几层不算挡着
      const c = this.world.cell(cx, cz);
      if (!c) return false; // 出了岛的范围
      if (this.world.heightOf(c) * H > base + d * rise) return true;
    }
    return false;
  }

  // 愿望达成：那座房子轻轻弹一下、轮廓亮一圈暖光，再从屋顶冒几点光
  cheer(x, z, level) {
    this.wobble(x, z, 0.14, 0);
    const b = this.cheerBox;
    this.anim.cancel(b);
    const y = level * H;
    b.position.set(x - HALF_SIZE + 0.5, y + H / 2 + 0.02, z - HALF_SIZE + 0.5);
    b.visible = true;
    this.anim.add(
      b,
      1.1,
      (k) => {
        const s = 1 + 0.16 * ease.outBack(Math.min(1, k * 1.6));
        b.scale.set(0.96 * s, H * s, 0.96 * s);
        b.material.opacity = 0.95 * (1 - k) ** 1.4;
      },
      { onDone: () => (b.visible = false) },
    );
    this.sparkle(x, z, y + 0.5);
  }

  // n：冒几颗；wait：过多久才冒
  sparkle(x, z, y, n = 18, wait = 0) {
    const cx = x - HALF_SIZE + 0.5;
    const cz = z - HALF_SIZE + 0.5;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const r = 0.2 + Math.random() * 0.5;
      this.sparks.spawn(cx + Math.cos(a) * r, y + Math.random() * 0.3, cz + Math.sin(a) * r, Math.cos(a) * 0.5, 1.2 + Math.random() * 1.3, Math.sin(a) * 0.5, 0.9 + Math.random() * 0.5, 0.2 + Math.random() * 0.14, wait + Math.random() * 0.12);
    }
  }

  // 小岛升级：房子从岛中心往外一圈圈弹一下，屋顶冒几点光，住着人的房子放起气球，海鸥从头上飞过
  festival() {
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const c = this.world.cell(x, z);
        if (c.locked || !this.parts[z * SIZE + x].size) continue;
        const wait = 0.1 + Math.hypot(x - START_CENTER.x, z - START_CENTER.z) * 0.11;
        this.wobble(x, z, 0.24, wait);
        if (c.s.length) this.sparkle(x, z, c.s.length * H + 0.3, 5, wait);
      }
    }
    if (!this.calm) this.balloons.release(this.world, (this.lastCtx && this.lastCtx.homes) || [], START_CENTER);
    if (this.night < 0.5 && !this.raining) this.birds.wait = Math.min(this.birds.wait, 0.6);
  }

  // ---------- 拾取 ----------

  rebuildPicks(world) {
    let i = 0;
    while (this.pickBalconies.children.length) this.pickBalconies.remove(this.pickBalconies.children[0]);
    this.pickThings.clear();
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const c = world.cell(x, z);
        const m = this.pickCells.children[i++];
        const h = Math.max(world.heightOf(c) * H, 0.04);
        const y0 = c.water ? (c.s.length ? 0 : -0.22) : c.locked ? -0.08 : 0;
        m.position.set(x - HALF_SIZE + 0.5, y0 + h / 2, z - HALF_SIZE + 0.5);
        m.scale.set(1, h, 1);
        m.userData.n = c.s.length;
        const stand = c.g && STAND[c.g.t];
        if (stand) {
          const b = new THREE.Mesh(this.pickGeo, this.pickMat);
          b.position.set(x - HALF_SIZE + 0.5, stand[1] / 2, z - HALF_SIZE + 0.5);
          b.scale.set(stand[0], stand[1], stand[0]);
          b.userData = { x, z, thing: true };
          this.pickThings.add(b);
        }
        for (let lv = 0; lv < c.s.length; lv++) {
          for (let d = 0; d < 4; d++) {
            if (!c.s[lv].b[d]) continue;
            const b = new THREE.Mesh(this.pickGeo, this.pickMat);
            b.position.set(x - HALF_SIZE + 0.5 + DIRS[d].x * 0.58, lv * H + 0.1, z - HALF_SIZE + 0.5 + DIRS[d].z * 0.58);
            b.scale.set(d % 2 ? 0.34 : 0.64, 0.34, d % 2 ? 0.64 : 0.34);
            b.userData = { x, z, balcony: { level: lv, dir: d } };
            this.pickBalconies.add(b);
          }
        }
      }
    }
    this.pickCells.updateMatrixWorld(true);
    this.pickBalconies.updateMatrixWorld(true);
    this.pickThings.updateMatrixWorld(true);
  }

  // things：按在树、水井这些东西身上，算不算指着它们（拆除、搬动要；摆放时指的是地面）
  pick(clientX, clientY, things = false) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects([...this.pickBalconies.children, ...this.pickCells.children, ...(things ? this.pickThings.children : [])], false);
    if (!hits.length) return null;
    const hit = hits[0];
    const u = hit.object.userData;
    if (u.balcony) return { x: u.x, z: u.z, balcony: u.balcony, face: -1, level: u.balcony.level };
    if (u.thing) return { x: u.x, z: u.z, thing: true, face: -1, level: 0 };
    const n = hit.face.normal;
    let face = -1;
    if (Math.abs(n.y) < 0.5) face = n.x > 0.5 ? 1 : n.x < -0.5 ? 3 : n.z > 0.5 ? 2 : 0;
    const level = face < 0 ? Math.max(0, u.n - 1) : Math.min(Math.max(0, u.n - 1), Math.max(0, Math.floor((hit.point.y + 1e-4) / H)));
    return { x: u.x, z: u.z, face, level };
  }

  // 这一下是不是点在虚影上（前面有别的房子挡着的不算）
  hitsGhost(clientX, clientY) {
    if (!this.ghost.visible) return false;
    // 虚影是滑过去的：按它要停的位置算
    this.ghost.position.copy(this.ghostPos);
    this.ghost.updateMatrixWorld(true);
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const solid = [];
    this.ghost.traverse((o) => o.isMesh && solid.push(o));
    const hit = this.raycaster.intersectObjects(solid, false)[0];
    if (!hit) return false;
    const front = this.raycaster.intersectObjects([...this.pickBalconies.children, ...this.pickCells.children], false)[0];
    return !front || hit.distance <= front.distance + 0.02;
  }

  // 鼠标指着地面上的哪一格（不管上面盖了什么）。fx、fz：准确落在哪一点
  pickGround(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const ray = this.raycaster.ray;
    if (Math.abs(ray.direction.y) < 1e-6) return null;
    const t = -ray.origin.y / ray.direction.y;
    const clamp = (v) => Math.min(SIZE - 1, Math.max(0, Math.floor(v + HALF_SIZE)));
    const fx = ray.origin.x + ray.direction.x * t + HALF_SIZE;
    const fz = ray.origin.z + ray.direction.z * t + HALF_SIZE;
    return { x: clamp(fx - HALF_SIZE), z: clamp(fz - HALF_SIZE), fx, fz };
  }

  // ---------- 圈选与整块移动 ----------

  // rect：{ x0, z0, x1, z1 }，传 null 取消圈选。
  // state：'box' 正在圈、'idle' 圈好了、'ok' / 'bad' 正拖着走（能放 / 不能放）
  // cells：拖动时要跟着走的格子；dx、dz：现在挪了多少格
  setSelection(rect, state = 'idle', cells = [], dx = 0, dz = 0) {
    if (!rect) {
      this.clearLift();
      this.selGroup.visible = false;
      return;
    }
    this.frameSelection(rect, state);
    const carrying = state === 'ok' || state === 'bad';
    if (carrying) {
      if (!this.lifted.length) {
        this.lifted = cells.map((p) => ({ g: this.cellGroups[p.z * SIZE + p.x], x: p.x - HALF_SIZE + 0.5, z: p.z - HALF_SIZE + 0.5 }));
      }
      this.selGoal.set(dx, 0.2, dz);
    } else {
      this.clearLift();
    }
  }

  // 整块搬动的预览：把这些格子上的东西抬起来，摆到各自的新位置、转好方向；世界本身还没改。
  // pairs：[{ from, to }]；turns：顺时针一共转了几个 90°（一直累加，转起来才顺）
  setCarry(rect, state, pairs, turns) {
    const shown = this.selGroup.visible;
    const ox = this.selBase.x + this.selOff.x;
    const oz = this.selBase.z + this.selOff.z;
    this.frameSelection(rect, state);
    // 框从上一个位置滑到新位置，不跳
    if (shown) this.selOff.set(ox - this.selBase.x, 0, oz - this.selBase.z);
    else this.selOff.set(0, 0, 0);
    this.selGoal.set(0, 0, 0);
    const prev = new Map(this.lifted.filter((l) => l.free).map((l) => [l.g, l]));
    this.lifted = pairs.map(({ from, to }) => {
      const g = this.cellGroups[from.z * SIZE + from.x];
      const x = from.x - HALF_SIZE + 0.5;
      const z = from.z - HALF_SIZE + 0.5;
      const l = prev.get(g) || { g, x, z, px: x, py: 0, pz: z, pr: 0, free: true };
      l.tx = to.x - HALF_SIZE + 0.5;
      l.tz = to.z - HALF_SIZE + 0.5;
      l.tr = (-turns * Math.PI) / 2;
      return l;
    });
  }

  // 画圈选的框：位置、大小、颜色
  frameSelection(rect, state) {
    const w = rect.x1 - rect.x0 + 1;
    const d = rect.z1 - rect.z0 + 1;
    const [n, s, e, wst] = this.selBars;
    n.position.set(0, 0, -d / 2);
    s.position.set(0, 0, d / 2);
    e.position.set(w / 2, 0, 0);
    wst.position.set(-w / 2, 0, 0);
    n.scale.set(w + 0.07, 0.035, 0.07);
    s.scale.set(w + 0.07, 0.035, 0.07);
    e.scale.set(0.07, 0.035, d + 0.07);
    wst.scale.set(0.07, 0.035, d + 0.07);
    this.selFill.scale.set(w, d, 1);
    this.selBase.set((rect.x0 + rect.x1) / 2 - HALF_SIZE + 0.5, 0.04, (rect.z0 + rect.z1) / 2 - HALF_SIZE + 0.5);
    const color = state === 'bad' ? '#ff8a76' : state === 'ok' ? '#c9f5b0' : state === 'box' ? '#ffffff' : '#ffe08a';
    this.selMat.color.set(color);
    this.selFillMat.color.set(color);
    this.selGroup.visible = true;
  }

  // 把跟着鼠标走的格子放回原位
  clearLift() {
    for (const l of this.lifted) {
      l.g.position.set(l.x, 0, l.z);
      l.g.rotation.y = 0;
    }
    this.lifted = [];
    this.selOff.set(0, 0, 0);
    this.selGoal.set(0, 0, 0);
  }

  // 鼠标是不是指着正被抬着的那些东西（按各自的包围盒算）
  hitsLifted(clientX, clientY) {
    if (!this.lifted.length) return false;
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const box = this.liftBox || (this.liftBox = new THREE.Box3());
    return this.lifted.some((l) => {
      box.setFromObject(l.g);
      return !box.isEmpty() && this.raycaster.ray.intersectsBox(box);
    });
  }

  // 整块放下以后，落地的东西一起压一下
  settle(cells) {
    cells.forEach((p, i) => {
      this.wobble(p.x, p.z, 0.16, 0);
      if (i % 2 === 0) {
        const a = Math.random() * 6.28;
        this.particles.spawn('dust', p.x - HALF_SIZE + 0.5 + Math.cos(a) * 0.4, 0.05, p.z - HALF_SIZE + 0.5 + Math.sin(a) * 0.4, Math.cos(a) * 1.4, 0.6, Math.sin(a) * 1.4, 0.5, 0.08, -0.6);
      }
    });
  }

  // ---------- 虚影与高亮 ----------

  setHover(h) {
    this.hover = h;
    if (!h) {
      this.ghost.visible = false;
      this.hl.visible = false;
      this.marker.visible = false;
      this.ghostFresh = true;
      return;
    }
    const cx = h.x - HALF_SIZE + 0.5;
    const cz = h.z - HALF_SIZE + 0.5;
    if (h.kind === 'place') {
      this.marker.visible = false;
      if (this.ghostType !== h.type) this.buildGhost(h.type);
      const y = h.level * H;
      this.ghostPos.set(cx, y, cz);
      this.ghostRot = h.type === 'dock' ? DIR_RY[opp(Math.max(0, h.dir))] : h.type === 'stilt' ? DIR_RY[Math.max(0, h.dir)] : h.rot ? DIR_RY[h.dir] : 0;
      mats.ghost.color.copy(h.valid ? this.okColor : this.badColor);
      this.ghostLine.color.set(h.valid ? '#4a3a30' : '#a8321f');
      this.hl.material.color.set(h.valid ? '#ffffff' : '#ff8a76');
      this.hlPos.set(cx, (h.type === 'balcony' ? 0 : y) + 0.02, cz);
      if (this.ghostFresh) {
        this.ghost.position.copy(this.ghostPos);
        this.ghost.rotation.y = this.ghostRot;
        this.hl.position.copy(this.hlPos);
        this.ghostFresh = false;
      }
      this.ghost.visible = true;
      this.hl.visible = true;
    } else {
      this.ghost.visible = false;
      this.ghostFresh = true;
      this.hl.visible = false;
      this.marker.visible = h.valid;
      // 拆除是红框；粉刷时框是要刷上去的那种颜色
      const tint = h.kind === 'paint';
      this.marker.material.color.set(tint ? (h.brush === 'wall' ? C.wallPaint : C.roofPaint)[h.color] : '#ff7a66');
      this.markerBase = tint ? 0.58 : 0.26;
      if (tint) {
        if (h.brush === 'roof') {
          this.marker.position.set(cx, (h.level + 1) * H + 0.24, cz);
          this.marker.scale.set(1.02, 0.5, 1.02);
        } else {
          this.marker.position.set(cx, h.level * H + H / 2, cz);
          this.marker.scale.set(0.9, H * 0.94, 0.9);
        }
      } else if (h.kind === 'removeBalcony') {
        const d = h.dir;
        this.marker.position.set(cx + DIRS[d].x * 0.58, h.level * H + 0.12, cz + DIRS[d].z * 0.58);
        this.marker.scale.set(d % 2 ? 0.38 : 0.7, 0.36, d % 2 ? 0.7 : 0.38);
      } else if (h.solid) {
        const hh = (h.tall || 1) * H;
        this.marker.position.set(cx, h.level * H + hh / 2 + 0.12, cz);
        this.marker.scale.set(0.98, hh + 0.3, 0.98);
      } else {
        this.marker.position.set(cx, 0.2, cz);
        this.marker.scale.set(0.98, 0.5, 0.98);
      }
    }
  }

  buildGhost(type) {
    for (const c of [...this.ghost.children]) {
      c.traverse((o) => {
        if (o.geometry && !o.userData.shared) o.geometry.dispose();
      });
      this.ghost.remove(c);
    }
    for (const d of ghostParts(type)) {
      const o = buildPart(d.kind, d.p);
      for (const c of [...o.children]) {
        if (c.userData.fx) o.remove(c);
        else {
          c.material = mats.ghost;
          c.castShadow = false;
          c.receiveShadow = false;
          c.renderOrder = 3;
          const mask = new THREE.Mesh(c.geometry, mats.ghostMask);
          mask.renderOrder = 2;
          c.add(mask);
        }
      }
      // 描出轮廓：只取转折够大的棱，细碎的面不画
      for (const c of [...o.children]) {
        if (d.bare || !c.isMesh || !c.geometry.attributes.color) continue;
        const line = new THREE.LineSegments(new THREE.EdgesGeometry(c.geometry, 40), this.ghostLine);
        line.renderOrder = 4;
        c.add(line);
      }
      if (!d.keep) o.rotation.y = 0;
      o.userData.base = d.y || 0;
      this.ghost.add(o);
    }
    this.ghostType = type;
    this.ghostFresh = true;
  }

  rejectGhost() {
    this.ghostShake = 0.32;
  }

  // ---------- 每帧 ----------

  update(dt) {
    this.time += dt;
    this.glide = Math.max(0, this.glide - dt);
    this.updateCamera(this.calm ? 1 : 1 - Math.exp(-dt * (this.glide ? 2.2 : 9)));
    this.anim.update(dt);
    this.particles.update(dt);
    const ratio = this.renderer.getPixelRatio();
    this.sparks.update(dt, (this.h * ratio * this.zoom) / this.viewH, ratio);
    this.balloons.update(dt, this.night);
    // 天气：阴晴慢慢变；雨雪只落在镜头看得到的那一片
    this.wet += Math.sign(this.wetGoal - this.wet) * Math.min(Math.abs(this.wetGoal - this.wet), dt / 8);
    const span = this.viewH / this.zoom;
    const reach = Math.min(30, Math.max(span / 2 / Math.sin(ELEV), (span * this.w) / this.h / 2) + 3);
    this.weather.update(dt, this.target.x, this.target.z, reach, this.h / span, this.fx, this.night, this.env);
    // 水洼：雨下了半分钟才显出来，雨停后慢慢干掉
    const pg = this.raining ? 1 : 0;
    this.puddle += Math.sign(pg - this.puddle) * Math.min(Math.abs(pg - this.puddle), dt / (pg ? 30 : 50));
    mats.puddle.opacity = 0.5 * smooth(0.1, 1, this.puddle);
    if (this.puddles) this.puddles.visible = this.puddle > 0.1;

    this.drainStale();
    this.drainBake();
    for (const o of this.swayers) {
      const ph = o.userData.phase;
      o.rotation.z = Math.sin(this.time * 1.25 + ph) * 0.04;
      o.rotation.x = Math.cos(this.time * 1.05 + ph) * 0.03;
    }
    for (const o of this.bobbers) {
      o.position.y = -0.25 + Math.sin(this.time * 1.6 + o.id) * 0.015;
      o.rotation.z = Math.sin(this.time * 1.1 + o.id) * 0.06;
    }

    for (const o of this.spinners) o.rotation.z -= dt * o.userData.spin;
    for (const o of this.turners) o.rotation.y += dt * o.userData.turn;
    if (this.hands.size) {
      // 钟楼的针指着游戏里的钟点（和右上角显示的时间是同一个算法）
      const hours = (6 + this.dayT * 24) % 24;
      const ha = -((hours % 12) / 12) * 6.2832;
      const ma = -(hours % 1) * 6.2832;
      for (const o of this.hands) o.rotation.z = o.userData.hand === 'h' ? ha : ma;
    }

    this.sprayTimer -= dt;
    if (this.sprayTimer <= 0) {
      this.sprayTimer = 0.11;
      for (const e of this.sprayers) {
        const a = Math.random() * 6.28;
        this.particles.spawn('drop', e.x, e.y, e.z, Math.cos(a) * 0.32, 1.25 + Math.random() * 0.3, Math.sin(a) * 0.32, 0.62, 0.035 + Math.random() * 0.02, -4.2);
      }
    }

    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.5;
      for (const e of this.emitters) {
        this.particles.spawn('smoke', e.x, e.y, e.z, 0.12 + Math.random() * 0.1, 0.5, (Math.random() - 0.5) * 0.1, 2.4, 0.11 + Math.random() * 0.05, 0.05);
      }
    }

    if (this.ghost.visible) {
      const k = 1 - Math.exp(-dt * 24);
      this.ghost.position.lerp(this.ghostPos, k);
      let dr = this.ghostRot - this.ghost.rotation.y;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      this.ghost.rotation.y += dr * (1 - Math.exp(-dt * 18));
      const bob = 0.05 + Math.sin(this.time * 4) * 0.02;
      for (const c of this.ghost.children) c.position.y = c.userData.base + bob;
      if (this.ghostShake > 0) {
        this.ghostShake -= dt;
        const s = Math.sin(this.ghostShake * 60) * 0.07 * Math.max(0, this.ghostShake / 0.32);
        this.ghost.position.x += Math.cos(this.az) * s;
        this.ghost.position.z += -Math.sin(this.az) * s;
      }
      this.hl.position.lerp(this.hlPos, k);
      this.hl.scale.setScalar(0.96 + Math.sin(this.time * 5) * 0.03);
    }
    if (this.marker.visible) this.marker.material.opacity = this.markerBase + Math.sin(this.time * 6) * 0.08;
    const glow = this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 3.6);
    this.marks.put.material.opacity = 0.7 + 0.3 * glow;
    this.marks.through.material.opacity = 0.42 + 0.2 * glow;
    this.marks.bad.material.opacity = 0.3 + 0.2 * glow;
    for (const g of this.beacons) {
      if (!g.visible) continue;
      const wave = this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 4.2);
      g.userData.box.material.opacity = 0.3 + 0.28 * wave;
      const px = (this.h * this.zoom) / this.viewH; // 地上一格在屏幕上大约多少像素
      const k = Math.min(2.2, Math.max(1, 62 / px));
      g.userData.arrow.scale.setScalar(k);
      g.userData.arrow.position.y = g.userData.top + 0.15 * (k - 1) + 0.16 * wave;
    }
    if (this.selGroup.visible) {
      const sk = 1 - Math.exp(-dt * 22);
      this.selOff.lerp(this.selGoal, sk);
      this.selGroup.position.set(this.selBase.x + this.selOff.x, this.selBase.y, this.selBase.z + this.selOff.z);
      this.selFillMat.opacity = 0.14 + Math.sin(this.time * 4) * 0.04;
      for (const l of this.lifted) {
        if (!l.free) {
          l.g.position.set(l.x + this.selOff.x, this.selOff.y, l.z + this.selOff.z);
          continue;
        }
        // 预览搬动：各去各的位置，转到各自的朝向
        l.px += (l.tx - l.px) * sk;
        l.py += (0.2 - l.py) * sk;
        l.pz += (l.tz - l.pz) * sk;
        l.pr += (l.tr - l.pr) * sk;
        l.g.position.set(l.px, l.py, l.pz);
        l.g.rotation.y = l.pr;
      }
    }
    // 鸟要从镜头看得到的那片天上飞过。它们飞得高，画面上会比脚下的地面偏上一截：
    // 每高一个单位，就得朝镜头这边挪 1/tan(俯角) 那么远，画面上才正好对着镜头中心
    const lean = 1 / Math.tan(ELEV);
    this.birds.update(dt, {
      cx: this.target.x,
      cz: this.target.z,
      reach,
      lift: [Math.sin(this.az) * lean, Math.cos(this.az) * lean],
      night: this.night,
      rain: this.raining,
      snow: SCENE.snow,
      season: SCENE.season,
      fx: this.fx,
    });
    // 萤火虫只在春夏不下雨的夜里有；画质低档不画
    this.nightGlow.update(this.time, this.night, this.az, this.renderer.getPixelRatio(), SCENE.season < 2 && !SCENE.snow && !this.raining && SCENE.detail > 0);
    if (this.sea) {
      this.sea.update(this.time);
      // 鸟的影子落在水面上的哪儿（顺着阳光从鸟往下找）：鱼看见影子掠过会惊散
      const scares = this.scares;
      scares.length = 0;
      const sun = this.sun.position;
      const aim = this.sun.target.position;
      const fall = sun.y - aim.y;
      if (fall > 3) {
        for (const b of this.birds.list) {
          const k = (b.y - SEA_LEVEL) / fall;
          scares.push(b.x + (aim.x - sun.x) * k, b.z + (aim.z - sun.z) * k);
        }
      }
      this.fish.update(dt, this.sea.mesh.position.y, scares);
    }
  }

  // 玩家点了一下水面：附近的鱼惊散，溅起几点水花。点在陆地、池塘上不算
  poke(clientX, clientY) {
    if (!this.fish) return;
    const hit = this.pick(clientX, clientY);
    if (hit) {
      const c = this.world.cell(hit.x, hit.z);
      if (c && (!c.water || c.pond)) return;
    }
    const ray = this.raycaster.ray; // pick 刚把它对准了点的地方
    if (Math.abs(ray.direction.y) < 1e-6) return;
    const t = (SEA_LEVEL - ray.origin.y) / ray.direction.y;
    const x = ray.origin.x + ray.direction.x * t;
    const z = ray.origin.z + ray.direction.z * t;
    if (this.sea.depth(x, z) < 0.25) return;
    this.fish.startle(x, z, 1.5);
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * 6.28;
      this.particles.spawn('drop', x + Math.cos(a) * 0.06, SEA_LEVEL + 0.03, z + Math.sin(a) * 0.06, Math.cos(a) * 0.4, 1.1 + Math.random() * 0.6, Math.sin(a) * 0.4, 0.5, 0.04 + Math.random() * 0.03, -4.4);
    }
  }

  render(now = performance.now()) {
    if (now - this.shadowAt >= this.shadowGap) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowAt = now;
    }
    this.renderer.render(this.scene, this.camera);
  }

  // 用同一套模型渲染工具栏缩略图
  makeThumbs(specs) {
    const size = 160;
    const canvas = document.createElement('canvas');
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(size, size, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#d8c8b0', 1.9));
    const sun = new THREE.DirectionalLight('#fff4e0', 2.4);
    sun.position.set(-2, 6, 5);
    scene.add(sun);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
    const out = {};
    const box = new THREE.Box3();
    const c = new THREE.Vector3();
    const s = new THREE.Vector3();
    // 工具栏上的小图不跟着季节变：先换回夏天的颜色、去掉雪，画完再换回来
    const keepScene = { ...SCENE };
    const keepC = Object.fromEntries(SEASON_KEYS.map((k) => [k, C[k]]));
    Object.assign(SCENE, { season: 1, snow: 0, detail: 0 });
    Object.assign(C, SUMMER);
    for (const [id, parts] of Object.entries(specs)) {
      const grp = new THREE.Group();
      for (const d of parts) {
        const o = buildPart(d.kind, d.p);
        o.position.y = d.y || 0;
        for (const ch of [...o.children]) if (ch.userData.fx) o.remove(ch);
        grp.add(o);
      }
      scene.add(grp);
      box.setFromObject(grp);
      box.getCenter(c);
      box.getSize(s);
      const half = Math.max(s.x, s.y, s.z) * 0.74 + 0.06;
      cam.left = -half;
      cam.right = half;
      cam.top = half;
      cam.bottom = -half;
      cam.updateProjectionMatrix();
      cam.position.set(c.x - 6, c.y + 5.5, c.z + 6);
      cam.lookAt(c);
      r.render(scene, cam);
      out[id] = canvas.toDataURL('image/png');
      scene.remove(grp);
      grp.traverse((o) => {
        if (o.geometry && !o.userData.shared) o.geometry.dispose();
      });
    }
    Object.assign(SCENE, keepScene);
    Object.assign(C, keepC);
    r.dispose();
    r.forceContextLoss();
    return out;
  }
}
