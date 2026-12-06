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
// 每群鱼有一个看不见的领头点，沿着"离岸差不多一样远"的那条线绕着岛游；领头点走过的路记下来，
// 每条鱼在这条路上有自己的位置（隔一段距离、偏一点点），但它是自己游过去的：有自己的位置和速度，朝那个位置追。
// 所以拐弯时整群像一条带子，受了惊又能各逃各的，过后再聚拢。
// 会动起来的几件事：
//   鱼群自己时快时慢——游一阵，偶尔停下来松松散散地打转，偶尔一起窜一段；
//   有一条独来独往的大鱼，小鱼离它近了四散逃开，整群看见它在前头就掉头，它偶尔还会朝近处的鱼群扑一下；
//   飞鸟的影子掠过、玩家点一下水面，附近的鱼也会惊散。
// 画出来只是贴在水面上的一片片深色影子（一次绘制），尾巴在显卡里摆，游得越快摆得越急。

const FISH_MAX = 72;
const TRAIL = 80; // 领头点走过的路记多少个点
const STEP = 0.05; // 每走这么远记一个点
// 画质低、中、高各有几群；第四群是那条大鱼（所以低画质没有它）
const SCHOOLS = [2, 4, 6];
const LONER = 3;
const FLEE = 1.45; // 小鱼离大鱼多近就逃
const WARY = 2.1; // 领头点离大鱼多近，整群就加速、掉头
const SHY = 0.2; // 鱼离岸最近到这儿

const FISH_VERT = /* glsl */ `
attribute vec3 aInfo; // 尾巴摆到哪儿了、摆多大、深浅
varying float vA;
void main() {
  vec3 p = position;
  float w = smoothstep(0.3, -0.62, p.z); // 头不动，越往尾巴摆得越大
  p.x += sin(aInfo.x + p.z * 5.0) * 0.17 * aInfo.y * w;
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

const _slot = [0, 0, 0, 0]; // 一条鱼该在的位置和那儿的朝向
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

export class Fish {
  constructor(scene, sea) {
    this.sea = sea;
    this.time = 0;
    this.uniforms = { uColor: { value: new THREE.Color() }, uAlpha: { value: 0.3 } };
    const geo = fishGeometry();
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(FISH_MAX * 3), 3);
    this.info.setUsage(THREE.DynamicDrawUsage);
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
    this.loner = null;
    this.detail = -1;
    this.setDetail(2);
  }

  setDetail(n) {
    if (n === this.detail) return;
    this.detail = n;
    const want = SCHOOLS[n];
    while (this.schools.length < want) this.schools.push(this.makeSchool(this.schools.length));
    this.schools.length = want;
    this.loner = this.schools.find((s) => s.loner) || null;
    let k = 0;
    for (const s of this.schools) for (const f of s.fish) f.slot = k++;
    this.mesh.count = k;
  }

  makeSchool(i) {
    const sea = this.sea;
    const loner = i === LONER;
    const n = loner ? 1 : 6 + Math.floor(Math.random() * 6);
    const size = loner ? 0.52 : 0.2 + Math.random() * 0.09;
    const s = {
      loner,
      want: loner ? 2.3 : 0.75 + Math.random() * 1.7, // 喜欢离岸多远
      dir: Math.random() < 0.5 ? 1 : -1, // 顺时针还是逆时针绕岛
      speed: loner ? 0.3 : 0.34 + Math.random() * 0.24,
      ph: Math.random() * 6.28,
      x: 0,
      z: 0,
      hx: 1,
      hz: 0,
      v: 0, // 领头点现在游多快
      moved: 0,
      head: 0,
      trail: new Float32Array(TRAIL * 4),
      mode: 'cruise', // 'cruise' 照常游、'idle' 停下来打转、'dash' 一起窜一段
      modeT: 5 + Math.random() * 14,
      pace: 1, // 快慢（照常是 1）
      spread: 1, // 队伍拉多开
      rush: 0, // 受了惊，要快游一阵（慢慢消下去）
      flipCool: 0, // 刚掉过头，过一阵才能再掉
      lunge: 0, // 大鱼：还要扑多久
      lungeCool: 6 + Math.random() * 8,
      tx: 0,
      tz: 0,
      fish: [],
    };
    const long = 0.45 + n * 0.13; // 这一群前后拉多长
    for (let k = 0; k < n; k++) {
      s.fish.push({
        back: loner ? 0 : (k / n) * long + Math.random() * 0.12,
        side: loner ? 0 : (Math.random() * 2 - 1) * 0.34,
        size: size * (0.85 + Math.random() * 0.3),
        ph: Math.random() * 6.28, // 尾巴摆到哪儿了
        w1: Math.random() * 6.28, // 在队伍里前后、左右晃悠的节拍
        w2: Math.random() * 6.28,
        shade: 0.8 + Math.random() * 0.2,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        hx: 1,
        hz: 0,
        panic: 0, // 还要逃多久
        burst: 0, // 逃得多快
        fx: 0, // 往哪儿逃
        fz: 0,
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
    // 先悄悄游一阵，把身后那条路铺出来，再把鱼摆到各自的位置上
    for (let k = 0; k < 500; k++) this.lead(s, 0.05, k * 0.05);
    for (const f of s.fish) {
      this.place(s, f, 0);
      f.x = _slot[0];
      f.z = _slot[1];
      f.hx = _slot[2];
      f.hz = _slot[3];
    }
    return s;
  }

  // 领头点往前游一步
  lead(s, dt, time) {
    const sea = this.sea;
    const e = 0.22;
    const d = sea.depth(s.x, s.z);
    let tx;
    let tz;
    let v;
    let turn;
    if (s.lunge > 0) {
      // 大鱼在扑：直冲着那群鱼去，到了跟前、时间到了、或者水太浅了就收住
      s.lunge -= dt;
      tx = s.tx - s.x;
      tz = s.tz - s.z;
      if (Math.hypot(tx, tz) < 0.3 || d < 0.6) s.lunge = 0;
      v = 1.9;
      turn = 7;
    } else {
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
      tx = -gz * s.dir + gx * pull;
      tz = gx * s.dir + gz * pull;
      v = s.speed * s.pace * (1 + s.rush * 1.3) * (1 + 0.3 * Math.sin(time * 0.47 + s.ph * 2));
      turn = 2.2 + s.rush * 2.6;
    }
    const tl = Math.hypot(tx, tz) || 1;
    const k = ease(dt, turn);
    s.hx += (tx / tl - s.hx) * k;
    s.hz += (tz / tl - s.hz) * k;
    const hl = Math.hypot(s.hx, s.hz);
    if (hl < 1e-3) {
      // 正好掉头掉到一半、两个方向抵消了：先往外拐
      s.hx = -tz / tl;
      s.hz = tx / tl;
    } else {
      s.hx /= hl;
      s.hz /= hl;
    }
    s.v += (v - s.v) * ease(dt, 5);
    s.x += s.hx * s.v * dt;
    s.z += s.hz * s.v * dt;
    s.moved += s.v * dt;
    while (s.moved >= STEP) {
      s.moved -= STEP;
      s.head = (s.head + 1) % TRAIL;
      s.trail.set([s.x, s.z, s.hx, s.hz], s.head * 4);
    }
  }

  // 这条鱼此刻该在哪儿：领头点身后的那段路上，偏一点点。结果写进 _slot
  place(s, f, t) {
    // 在队伍里的位置不是钉死的：前后、左右慢慢晃悠，停下来打转的时候晃得更开
    const loose = s.spread * s.spread;
    const back = Math.max(0, f.back * s.spread + Math.sin(t * 0.37 + f.w1) * 0.09 * loose);
    let side = f.side * s.spread + Math.sin(t * 0.53 + f.w2) * 0.07 * loose;
    // 记下的最新一个点在领头点身后 s.moved 处，所以要减掉；多退一小格，免得排头的鱼跑到最新那个点前面去
    const at = (back + STEP - s.moved) / STEP;
    const i0 = Math.min(TRAIL - 2, Math.floor(at));
    const u = Math.min(1, at - i0);
    const tr = s.trail;
    const a = ((s.head - i0 + TRAIL) % TRAIL) * 4;
    const b = ((s.head - i0 - 1 + TRAIL) % TRAIL) * 4;
    const px = tr[a] + (tr[b] - tr[a]) * u;
    const pz = tr[a + 1] + (tr[b + 1] - tr[a + 1]) * u;
    const hx = tr[a + 2] + (tr[b + 2] - tr[a + 2]) * u;
    const hz = tr[a + 3] + (tr[b + 3] - tr[a + 3]) * u;
    // 偏出去的那一点要是贴到岸了，就往队伍中间靠
    if (this.sea.depth(px + hz * side, pz - hx * side) < SHY + 0.05) side *= 0.25;
    _slot[0] = px + hz * side;
    _slot[1] = pz - hx * side;
    _slot[2] = hx;
    _slot[3] = hz;
  }

  // 一条鱼受惊：背着 (x, z) 逃，各偏一个角度，所以是四散开；power 0-1，越大逃得越久越快
  spook(f, x, z, power) {
    let ax = f.x - x;
    let az = f.z - z;
    const al = Math.hypot(ax, az);
    if (al < 1e-3) {
      ax = f.hx;
      az = f.hz;
    } else {
      ax /= al;
      az /= al;
    }
    const turn = (Math.random() - 0.5) * 1.5;
    const c = Math.cos(turn);
    const sn = Math.sin(turn);
    f.fx = ax * c - az * sn;
    f.fz = ax * sn + az * c;
    f.panic = (0.5 + Math.random() * 0.45) * (0.6 + 0.4 * power);
    f.burst = (1.5 + Math.random() * 0.8) * (0.55 + 0.45 * power);
  }

  // 水面上 (x, z) 这儿出了动静（有人点了一下水、鸟影掠过）：r 以内的鱼惊散，近处的鱼群快游一阵。
  // 返回惊动了几条
  startle(x, z, r, power = 1) {
    let n = 0;
    for (const s of this.schools) {
      if (Math.hypot(s.x - x, s.z - z) < r + 0.6) s.rush = Math.max(s.rush, power);
      if (s.loner) continue;
      for (const f of s.fish) {
        if (f.panic > 0.25) continue;
        const d = Math.hypot(f.x - x, f.z - z);
        if (d < r) {
          this.spook(f, x, z, power * (1 - (d / r) * 0.5));
          n++;
        }
      }
    }
    return n;
  }

  // 鱼群自己的节奏：游一阵，偶尔停下来打转，偶尔一起窜一段
  pace(s, dt) {
    s.rush = Math.max(0, s.rush - dt * 0.55);
    s.flipCool -= dt;
    if (s.loner) return;
    s.modeT -= dt;
    if (s.rush > 0.3 && s.mode !== 'cruise') {
      s.mode = 'cruise';
      s.modeT = 6 + Math.random() * 8;
    }
    if (s.modeT <= 0) {
      if (s.mode !== 'cruise') {
        s.mode = 'cruise';
        s.modeT = 9 + Math.random() * 13;
      } else if (Math.random() < 0.55) {
        s.mode = 'idle';
        s.modeT = 3.5 + Math.random() * 3.5;
      } else {
        s.mode = 'dash';
        s.modeT = 1.1 + Math.random() * 0.8;
      }
    }
    const pace = s.mode === 'idle' ? 0.2 : s.mode === 'dash' ? 2.1 : 1;
    const spread = s.mode === 'idle' ? 1.5 : s.mode === 'dash' ? 0.82 : 1;
    s.pace += (pace - s.pace) * ease(dt, 1.6);
    s.spread += (spread - s.spread) * ease(dt, 1);
  }

  // 大鱼找近处的鱼扑一下
  hunt(L, dt) {
    L.lungeCool -= dt;
    if (L.lunge > 0 || L.lungeCool > 0) return;
    let best = null;
    let near = 2.4;
    for (const s of this.schools) {
      if (s.loner) continue;
      for (const f of s.fish) {
        const d = Math.hypot(f.x - L.x, f.z - L.z);
        if (d < near && this.sea.depth(f.x, f.z) > 0.7) {
          near = d;
          best = f;
        }
      }
    }
    if (!best) return;
    L.tx = best.x;
    L.tz = best.z;
    L.lunge = 0.85;
    L.lungeCool = 9 + Math.random() * 10;
  }

  // y：海面现在的高度；scares：这一帧水面上有动静的地方 [x, z, x, z, …]（鸟的影子）
  update(dt, y, scares) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const t = this.time;
    const sea = this.sea;
    // 影子的颜色跟着海水走：比深水再暗一截
    this.uniforms.uColor.value.copy(sea.deep).multiplyScalar(0.42);
    this.uniforms.uAlpha.value = 0.4 - sea.night * 0.12;
    const L = this.loner;
    if (L) this.hunt(L, dt);
    if (scares) for (let i = 0; i < scares.length; i += 2) this.startle(scares[i], scares[i + 1], 0.75, 0.7);
    const info = this.info.array;
    for (const s of this.schools) {
      this.pace(s, dt);
      if (L && !s.loner) {
        // 大鱼近了：整群快游；它要是在前头，掉头
        const px = L.x - s.x;
        const pz = L.z - s.z;
        const pd = Math.hypot(px, pz);
        if (pd < WARY) {
          s.rush = 1;
          if (s.flipCool <= 0 && px * s.hx + pz * s.hz > pd * 0.3) {
            s.dir = -s.dir;
            s.flipCool = 7;
          }
        }
      }
      this.lead(s, dt, t);
      for (const f of s.fish) {
        let speed;
        if (s.loner) {
          f.x = s.x;
          f.z = s.z;
          f.hx = s.hx;
          f.hz = s.hz;
          speed = s.v;
        } else {
          this.place(s, f, t);
          if (L && f.panic <= 0.25 && Math.hypot(f.x - L.x, f.z - L.z) < FLEE) this.spook(f, L.x, L.z, 1);
          // 想要的速度：逃的时候背着吓到它的东西冲出去、越冲越慢；平时朝自己的位置追，离得越远追得越急
          let wx;
          let wz;
          let quick;
          if (f.panic > 0) {
            f.panic -= dt;
            const go = f.burst * (0.3 + 0.7 * Math.min(1, f.panic / 0.4));
            wx = f.fx * go;
            wz = f.fz * go;
            quick = 9;
          } else {
            wx = _slot[2] * s.v + (_slot[0] - f.x) * 2.6;
            wz = _slot[3] * s.v + (_slot[1] - f.z) * 2.6;
            const top = s.v + 0.85;
            const wl = Math.hypot(wx, wz);
            if (wl > top) {
              wx *= top / wl;
              wz *= top / wl;
            }
            quick = 4;
          }
          const k = ease(dt, quick);
          f.vx += (wx - f.vx) * k;
          f.vz += (wz - f.vz) * k;
          const ox = f.x;
          const oz = f.z;
          f.x += f.vx * dt;
          f.z += f.vz * dt;
          // 不上岸：太靠岸了就顺着"离岸越来越远"的方向挪回来，往岸上冲的那部分速度抹掉；挪不回来就退回上一步
          const d = sea.depth(f.x, f.z);
          if (d < SHY) {
            const e = 0.12;
            let gx = sea.depth(f.x + e, f.z) - sea.depth(f.x - e, f.z);
            let gz = sea.depth(f.x, f.z + e) - sea.depth(f.x, f.z - e);
            const gl = Math.hypot(gx, gz);
            if (gl > 1e-4) {
              gx /= gl;
              gz /= gl;
              f.x += gx * (SHY - d);
              f.z += gz * (SHY - d);
              const into = f.vx * gx + f.vz * gz;
              if (into < 0) {
                f.vx -= gx * into;
                f.vz -= gz * into;
              }
              const flee = f.fx * gx + f.fz * gz;
              if (flee < 0) {
                f.fx -= gx * flee * 2;
                f.fz -= gz * flee * 2;
              }
            }
            if (sea.depth(f.x, f.z) < SHY * 0.7) {
              f.x = ox;
              f.z = oz;
              f.vx = 0;
              f.vz = 0;
              f.panic = 0;
            }
          }
          speed = Math.hypot(f.vx, f.vz);
          // 脸朝着游的方向；几乎不动的时候朝着队伍的方向
          const tx = f.vx + _slot[2] * 0.1;
          const tz = f.vz + _slot[3] * 0.1;
          const tl = Math.hypot(tx, tz) || 1;
          const hk = ease(dt, 9);
          f.hx += (tx / tl - f.hx) * hk;
          f.hz += (tz / tl - f.hz) * hk;
        }
        // 尾巴：游得越快摆得越急、越大
        const big = s.loner ? 0.5 : 1;
        f.ph = (f.ph + dt * (3.5 + speed * 15) * big) % 6283.1853;
        const o = f.slot * 3;
        info[o] = f.ph;
        info[o + 1] = 0.55 + Math.min(1, speed / 0.9) * 0.75;
        info[o + 2] = f.shade;
        _q.setFromAxisAngle(_up, Math.atan2(f.hx, f.hz));
        _m.compose(_p.set(f.x, y + 0.008, f.z), _q, _s.set(f.size, 1, f.size));
        this.mesh.setMatrixAt(f.slot, _m);
      }
    }
    this.info.needsUpdate = true;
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
      // 记下自己在哪儿：鱼要知道影子落在哪片水上
      b.x = _p.x;
      b.y = _p.y;
      b.z = _p.z;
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
