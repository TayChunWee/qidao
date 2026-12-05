// 岛周围的活物：海里的鱼群，天上偶尔飞过的鸟。只是看的，不参与玩法。
import * as THREE from './vendor/three.module.min.js';
import { Geo } from './models.js';

const _m = new THREE.Matrix4();
const _r = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

// ---------- 鱼群 ----------
// 每群鱼有一个看不见的领头点，沿着"离岸差不多一样远"的那条线绕着岛游；
// 领头点走过的路记下来，后面的鱼各自隔一段距离、偏一点点，顺着同一条路跟上，所以拐弯时整群像一条带子。
// 画出来只是贴在水面上的一片片深色影子（一次绘制），尾巴在显卡里摆。

const FISH_MAX = 72;
const TRAIL = 80; // 领头点走过的路记多少个点
const STEP = 0.05; // 每走这么远记一个点
// 画质低、中、高各有几群
const SCHOOLS = [2, 4, 6];

const FISH_VERT = /* glsl */ `
attribute vec3 aInfo; // 摆尾的相位、摆尾的快慢、深浅
uniform float uTime;
varying float vA;
void main() {
  vec3 p = position;
  float w = smoothstep(0.3, -0.62, p.z); // 头不动，越往尾巴摆得越大
  p.x += sin(uTime * aInfo.y + aInfo.x + p.z * 5.0) * 0.17 * w;
  vA = aInfo.z;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
}`;

const FISH_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying float vA;
void main() {
  gl_FragColor = vec4(uColor, uAlpha * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// 从上面看的一条鱼：头朝 +z，全长 1
function fishGeometry() {
  const outline = [
    [0, 0.5],
    [0.13, 0.3],
    [0.17, 0.08],
    [0.11, -0.2],
    [0.035, -0.36],
    [0.17, -0.6],
    [0, -0.5],
    [-0.17, -0.6],
    [-0.035, -0.36],
    [-0.11, -0.2],
    [-0.17, 0.08],
    [-0.13, 0.3],
  ];
  const pos = [];
  const tri = (a, b, c) => {
    for (const v of [a, b, c]) pos.push(v[0], 0, v[1]);
  };
  // 身子：以脊线上的一点为中心的扇形；尾鳍单独两片
  const mid = [0, 0];
  const body = [0, 1, 2, 3, 4, 8, 9, 10, 11];
  for (let i = 0; i < body.length; i++) tri(mid, outline[body[i]], outline[body[(i + 1) % body.length]]);
  tri(outline[4], outline[5], outline[6]);
  tri(outline[4], outline[6], outline[8]);
  tri(outline[8], outline[6], outline[7]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

export class Fish {
  constructor(scene, sea) {
    this.sea = sea;
    this.time = 0;
    this.uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0.3 } };
    const geo = fishGeometry();
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(FISH_MAX * 3), 3);
    geo.setAttribute('aInfo', this.info);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FISH_VERT,
      fragmentShader: FISH_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, FISH_MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.schools = [];
    this.detail = -1;
    this.setDetail(2);
  }

  setDetail(n) {
    if (n === this.detail) return;
    this.detail = n;
    const want = SCHOOLS[n];
    while (this.schools.length < want) this.schools.push(this.makeSchool(this.schools.length));
    this.schools.length = want;
    // 每条鱼占一个位置：摆尾的相位、快慢、深浅一次写好
    let k = 0;
    for (const s of this.schools) {
      for (const f of s.fish) {
        f.slot = k;
        this.info.setXYZ(k, f.ph, f.wag, f.shade);
        k++;
      }
    }
    this.info.needsUpdate = true;
    this.mesh.count = k;
  }

  makeSchool(i) {
    const sea = this.sea;
    // 第五群是独来独往的一条大鱼，别的都是一群小鱼
    const loner = i === 4;
    const n = loner ? 1 : 6 + Math.floor(Math.random() * 6);
    const size = loner ? 0.52 : 0.2 + Math.random() * 0.09;
    const s = {
      want: loner ? 2.3 : 0.75 + Math.random() * 1.7, // 喜欢离岸多远
      dir: Math.random() < 0.5 ? 1 : -1, // 顺时针还是逆时针绕岛
      speed: loner ? 0.3 : 0.34 + Math.random() * 0.24,
      ph: Math.random() * 6.28,
      x: 0,
      z: 0,
      hx: 1,
      hz: 0,
      moved: 0,
      head: 0,
      trail: new Float32Array(TRAIL * 4),
      fish: [],
    };
    const long = 0.45 + n * 0.13; // 这一群前后拉多长
    for (let k = 0; k < n; k++) {
      s.fish.push({
        back: loner ? 0 : (k / n) * long + Math.random() * 0.12,
        side: loner ? 0 : (Math.random() * 2 - 1) * 0.34,
        size: size * (0.85 + Math.random() * 0.3),
        ph: Math.random() * 6.28,
        wag: (loner ? 5 : 8.5 + Math.random() * 3) * (s.speed / 0.4),
        shade: 0.8 + Math.random() * 0.2,
        slot: 0,
      });
    }
    // 从远海朝岛走，走到它喜欢的深浅就在那儿出生
    const a = Math.random() * 6.2832;
    let r = 15;
    while (r > 1 && sea.depth(Math.cos(a) * r, Math.sin(a) * r) > s.want + 0.3) r -= 0.25;
    s.x = Math.cos(a) * r;
    s.z = Math.sin(a) * r;
    s.hx = -Math.sin(a) * s.dir;
    s.hz = Math.cos(a) * s.dir;
    for (let k = 0; k < TRAIL; k++) s.trail.set([s.x, s.z, s.hx, s.hz], k * 4);
    // 先悄悄游一阵，把身后那条路铺出来
    for (let k = 0; k < 500; k++) this.lead(s, 0.05, k * 0.05);
    return s;
  }

  // 领头点往前游一步
  lead(s, dt, time) {
    const sea = this.sea;
    const e = 0.22;
    const d = sea.depth(s.x, s.z);
    // 哪个方向离岸越来越远
    let gx = sea.depth(s.x + e, s.z) - sea.depth(s.x - e, s.z);
    let gz = sea.depth(s.x, s.z + e) - sea.depth(s.x, s.z - e);
    let gl = Math.hypot(gx, gz);
    if (gl < 1e-3) {
      // 远海上分不出远近：背着岛心的方向就是往外
      gx = s.x;
      gz = s.z;
      gl = Math.hypot(gx, gz) || 1;
    }
    gx /= gl;
    gz /= gl;
    // 沿着岸线走，同时慢慢靠回自己喜欢的深浅（这个深浅自己也在缓缓变，路线才不死板）
    const want = s.want + Math.sin(time * 0.21 + s.ph) * 0.38;
    const pull = Math.max(-1, Math.min(1, (want - d) * 1.4));
    let tx = -gz * s.dir + gx * pull;
    let tz = gx * s.dir + gz * pull;
    const tl = Math.hypot(tx, tz) || 1;
    const k = 1 - Math.exp(-dt * 2.2);
    s.hx += (tx / tl - s.hx) * k;
    s.hz += (tz / tl - s.hz) * k;
    const hl = Math.hypot(s.hx, s.hz) || 1;
    s.hx /= hl;
    s.hz /= hl;
    const v = s.speed * (1 + 0.3 * Math.sin(time * 0.47 + s.ph * 2));
    s.x += s.hx * v * dt;
    s.z += s.hz * v * dt;
    s.moved += v * dt;
    while (s.moved >= STEP) {
      s.moved -= STEP;
      s.head = (s.head + 1) % TRAIL;
      s.trail.set([s.x, s.z, s.hx, s.hz], s.head * 4);
    }
  }

  // y：海面现在的高度
  update(dt, y) {
    this.time += dt;
    const t = this.time;
    const sea = this.sea;
    this.uniforms.uTime.value = t % 6283.1853;
    // 影子的颜色跟着海水走：比深水再暗一截
    this.uniforms.uColor.value.copy(sea.deep).multiplyScalar(0.42);
    this.uniforms.uAlpha.value = 0.4 - sea.night * 0.12;
    for (const s of this.schools) {
      this.lead(s, Math.min(dt, 0.1), t);
      const tr = s.trail;
      for (const f of s.fish) {
        // 这条鱼在领头点身后多远：到那段路上取位置和朝向。
        // 记下的最新一个点在领头点身后 s.moved 处，所以要减掉；多退一小格，免得排头的鱼跑到最新那个点前面去
        const at = (f.back + STEP - s.moved) / STEP;
        const i0 = Math.min(TRAIL - 2, Math.floor(at));
        const u = Math.min(1, at - i0);
        const a = ((s.head - i0 + TRAIL) % TRAIL) * 4;
        const b = ((s.head - i0 - 1 + TRAIL) % TRAIL) * 4;
        let px = tr[a] + (tr[b] - tr[a]) * u;
        let pz = tr[a + 1] + (tr[b + 1] - tr[a + 1]) * u;
        const hx = tr[a + 2] + (tr[b + 2] - tr[a + 2]) * u;
        const hz = tr[a + 3] + (tr[b + 3] - tr[a + 3]) * u;
        let side = f.side + Math.sin(t * 0.7 + f.ph) * 0.05;
        // 偏出去的那一点要是贴到岸了，就往队伍中间靠
        if (sea.depth(px + hz * side, pz - hx * side) < 0.2) side *= 0.25;
        px += hz * side;
        pz -= hx * side;
        _q.setFromAxisAngle(_up, Math.atan2(hx, hz));
        _m.compose(_p.set(px, y + 0.008, pz), _q, _s.set(f.size, 1, f.size));
        this.mesh.setMatrixAt(f.slot, _m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------- 飞鸟 ----------
// 隔一阵子有鸟从镜头看得到的那片天上飞过去：多数时候是一只，有时两只，偶尔一群排成人字。
// 夜里不飞，下雨时少；秋天成群往南、春天成群往北的时候多一些。
// 身子、左翅、右翅各一次绘制；没有鸟的时候什么都不画。

const BIRD_MAX = 12;
const FLAP = 0.62; // 翅膀上下各扇多大（弧度）
const BIRD_SIZE = 1.5; // 模型按翼展 0.7 画的，再放大这么多倍

function birdGeometries() {
  const body = new Geo();
  const N = [0, 0, 0.14];
  const T = [0, 0, -0.13];
  const R = [0.04, 0, 0.02];
  const L = [-0.04, 0, 0.02];
  const U = [0, 0.036, 0.02];
  const D = [0, -0.03, 0.02];
  const white = '#f8f7f1';
  const o = [0, 0, 0];
  for (const [a, b, c] of [
    [N, R, U],
    [N, U, L],
    [N, L, D],
    [N, D, R],
    [T, U, R],
    [T, L, U],
    [T, D, L],
    [T, R, D],
  ])
    body.tri(a, b, c, white, o);
  body.tri([0, 0.004, -0.09], [0.05, 0.004, -0.2], [-0.05, 0.004, -0.2], '#c9cfd4', [0, -1, -0.15]); // 尾羽
  body.tri([0, 0.004, 0.18], [0.013, 0.006, 0.132], [-0.013, 0.006, 0.132], '#f0a23c', [0, -1, 0.15]); // 嘴
  // 一边的翅膀：靠身子的一段白，翅尖一段灰，略往后掠。side 是 1（右）或 -1（左）
  const wing = (side) => {
    const g = new Geo();
    const x = (v) => v * side;
    const c = [x(0.15), -1, 0];
    g.quad([x(0.015), 0, 0.075], [x(0.18), 0, 0.065], [x(0.18), 0, -0.04], [x(0.015), 0, -0.06], '#e6ebee', c);
    g.quad([x(0.18), 0, 0.065], [x(0.35), 0, -0.005], [x(0.33), 0, -0.055], [x(0.18), 0, -0.04], '#5d6873', c);
    return g.scale(BIRD_SIZE).build();
  };
  return [body.scale(BIRD_SIZE).build(), wing(1), wing(-1)];
}

export class Birds {
  constructor(scene) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
    this.meshes = birdGeometries().map((geo) => {
      const m = new THREE.InstancedMesh(geo, mat, BIRD_MAX);
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      m.visible = false;
      scene.add(m);
      return m;
    });
    this.list = [];
    this.wait = 16 + Math.random() * 18; // 还要等多久才来下一拨
  }

  // kind：'one' 一只、'pair' 两只、'flock' 一群。
  // o：{ cx, cz 镜头对着哪里, reach 画面里看得到多远, lift 每高一个单位、要朝镜头这边挪多远画面上才对得准（[x, z]）, season }
  spawn(kind, o) {
    if (this.list.length) return;
    const flock = kind === 'flock';
    const n = flock ? 5 + Math.floor(Math.random() * 5) : kind === 'pair' ? 2 : 1;
    // 往哪儿飞：成群的秋天往南（+z）、春天往北，其余随意
    let a = Math.random() * 6.2832;
    if (flock && o.season === 2) a = (Math.random() - 0.5) * 1.1;
    else if (flock && o.season === 0) a = Math.PI + (Math.random() - 0.5) * 1.1;
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    const y = 4.6 + Math.random() * 2.2;
    // 从画面外飞进来，穿过看得到的那一片，再飞出去
    const half = o.reach + 6;
    const mx = o.cx + o.lift[0] * (y - 0.7) + (Math.random() - 0.5) * o.reach * 0.7;
    const mz = o.cz + o.lift[1] * (y - 0.7) + (Math.random() - 0.5) * o.reach * 0.7;
    const speed = flock ? 2.9 : 2.3 + Math.random() * 0.8;
    for (let i = 0; i < n; i++) {
      // 人字形：一只领头，其余左右交替往后排
      const rank = Math.ceil(i / 2);
      const wing = i % 2 ? 1 : -1;
      const off = flock ? wing * rank * 0.66 : kind === 'pair' ? (i ? 0.85 : 0) : 0;
      const back = flock ? rank * 0.7 : kind === 'pair' ? i * 0.45 : 0;
      this.list.push({
        sx: mx - dx * (half + back) + dz * off,
        sz: mz - dz * (half + back) - dx * off,
        dx,
        dz,
        y: y + (Math.random() - 0.5) * 0.16,
        speed,
        t: 0,
        life: (half * 2 + 3) / speed,
        size: flock ? 0.92 : 1 + Math.random() * 0.12,
        ph: Math.random() * 6.28,
        fl: Math.random() * 6.28, // 扇到哪儿了
        rate: (flock ? 15 : 17.5) + Math.random() * 2,
        glide: !flock, // 单飞的扇一阵、滑一阵；成群的一直扇
        cycle: 3.2 + Math.random() * 2,
        amp: 1,
      });
    }
  }

  // o 同 spawn，另有 night 夜有多深、rain 是不是在下雨、snow 积雪几档、fx 画质允许画几成
  update(dt, o) {
    if (!this.list.length) {
      this.wait -= dt;
      if (this.wait > 0) return;
      this.wait = 50 + Math.random() * 80;
      // 夜里不飞；下雨、画质最低时大半时候不来
      if (o.night > 0.45) return;
      if ((o.rain || o.fx < 0.5) && Math.random() < 0.6) return;
      const r = Math.random();
      const many = o.snow ? 0 : o.season === 2 ? 0.5 : o.season === 0 ? 0.32 : 0.22;
      this.spawn(r < many ? 'flock' : r < many + 0.2 ? 'pair' : 'one', o);
    }
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].t += dt;
      if (list[i].t > list[i].life) list.splice(i, 1);
    }
    const [body, right, left] = this.meshes;
    list.forEach((b, i) => {
      const flapping = !b.glide || (b.t + b.ph) % b.cycle < b.cycle * 0.58;
      b.amp += ((flapping ? 1 : 0) - b.amp) * Math.min(1, dt * 4);
      b.fl += dt * b.rate * (0.35 + 0.65 * b.amp);
      const beat = Math.sin(b.fl) * b.amp;
      const along = b.speed * b.t;
      const sway = Math.sin(b.t * 0.6 + b.ph) * 0.25;
      _p.set(b.sx + b.dx * along + b.dz * sway, b.y + Math.sin(b.t * 0.9 + b.ph) * 0.1 - beat * 0.022, b.sz + b.dz * along - b.dx * sway);
      _q.setFromAxisAngle(_up, Math.atan2(b.dx, b.dz));
      _m.compose(_p, _q, _s.setScalar(b.size));
      body.setMatrixAt(i, _m);
      // 滑翔时翅膀微微上翘，扇的时候上下摆
      const ang = 0.14 + beat * FLAP;
      right.setMatrixAt(i, _r.makeRotationZ(ang).premultiply(_m));
      left.setMatrixAt(i, _r.makeRotationZ(-ang).premultiply(_m));
    });
    for (const m of this.meshes) {
      m.count = list.length;
      m.visible = list.length > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
