// 夜里的暖光：住着人的房子门口落一片光，靠水的在水面上拖一道碎影；春夏的花园和树边有萤火虫。
// 三样各合成一次绘制。空房子门口不亮，夜里一眼就看得出哪间还空着。
// 只有不动的东西往地上投光；灯笼这些会动的只是一个亮点，不然满岛光斑叠在一起就花了。
import * as THREE from './vendor/three.module.min.js';
import { SIZE, DIRS } from './config.js';

const HALF_SIZE = SIZE / 2;
const DOORS = 64; // 最多画多少家门口
const FLIES = 36;

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export class NightGlow {
  constructor(scene) {
    const map = softDot();
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = (color) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.pools = new THREE.InstancedMesh(plane, mat('#ff9d45'), DOORS);
    this.trails = new THREE.InstancedMesh(plane, mat('#ffb65c'), DOORS * 3);
    for (const m of [this.pools, this.trails]) {
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = 2;
      m.visible = false;
      scene.add(m);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLIES * 3), 3));
    this.flies = new THREE.Points(geo, new THREE.PointsMaterial({ map, color: '#e4ff8f', size: 6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.flies.frustumCulled = false;
    this.flies.renderOrder = 5;
    this.flies.visible = false;
    scene.add(this.flies);
    this.lit = []; // 住着人的格子
    this.nests = []; // 萤火虫绕着飞的格子
    this.az = null; // 水里的碎影是按哪个镜头方向摆的
  }

  // homes：[{ x, z }]，住着人的房子，同一栋楼只算一次
  rebuild(world, homes) {
    this.world = world;
    this.az = null;
    this.lit = [];
    const seen = new Set();
    let n = 0;
    for (const h of homes) {
      const k = h.z * SIZE + h.x;
      if (seen.has(k) || n >= DOORS) continue;
      seen.add(k);
      const c = world.cell(h.x, h.z);
      if (!c || !c.s.length) continue;
      this.lit.push(h);
      if (c.water) continue;
      // 光从门口出来；没有路就没有门，改从朝外的窗下出来。那一面有路灯的不再铺，叠在一起太亮
      const open = (d) => {
        const o = world.cell(h.x + DIRS[d].x, h.z + DIRS[d].z);
        return !!o && !o.s.length && !o.locked && !(o.g && o.g.t === 'lamp');
      };
      const door = world.doorDir(h.x, h.z);
      const d = door >= 0 ? door : [2, 3, 1, 0].find(open);
      if (d === undefined || !open(d)) continue;
      const wet = world.cell(h.x + DIRS[d].x, h.z + DIRS[d].z).water;
      _q.setFromAxisAngle(_up, d % 2 ? Math.PI / 2 : 0);
      _m.compose(_p.set(h.x - HALF_SIZE + 0.5 + DIRS[d].x * 0.7, wet ? -0.17 : 0.085, h.z - HALF_SIZE + 0.5 + DIRS[d].z * 0.7), _q, _s.set(1.2, 1, 1));
      this.pools.setMatrixAt(n++, _m);
    }
    this.pools.count = n;
    this.pools.instanceMatrix.needsUpdate = true;
    this.nests = [];
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const g = world.cell(x, z).g;
        if (g && ['garden', 'tree', 'orchard'].includes(g.t)) this.nests.push([x - HALF_SIZE + 0.5, z - HALF_SIZE + 0.5]);
      }
    }
  }

  // 水里的碎影朝镜头这边拖：从房子往镜头方向走，两格半以内碰到水就在那儿摆三道长短不一的横纹。镜头转了才重摆
  layTrails(az) {
    this.az = az;
    const fx = Math.sin(az);
    const fz = Math.cos(az);
    _q.setFromAxisAngle(_up, az);
    let n = 0;
    for (const h of this.lit) {
      const cx = h.x - HALF_SIZE + 0.5;
      const cz = h.z - HALF_SIZE + 0.5;
      for (let t = 0.6; t < 2.6; t += 0.25) {
        const tx = Math.floor(cx + fx * t + HALF_SIZE);
        const tz = Math.floor(cz + fz * t + HALF_SIZE);
        const c = this.world.cell(tx, tz);
        if (c && c.s.length && (tx !== h.x || tz !== h.z)) break; // 前面还有房子挡着
        if (c && !c.water) continue;
        for (let i = 0; i < 3; i++) {
          const s = t + 0.15 + i * 0.3;
          _m.compose(_p.set(cx + fx * s, -0.17, cz + fz * s), _q, _s.set(0.6 - i * 0.14, 1, 0.13));
          this.trails.setMatrixAt(n++, _m);
        }
        break;
      }
    }
    this.trails.count = n;
    this.trails.instanceMatrix.needsUpdate = true;
  }

  // night 夜色多深；az 镜头转到哪；px 画布的像素比；bugs 这会儿有没有萤火虫
  update(time, night, az, px, bugs) {
    const on = !!this.world && night > 0.3;
    this.pools.visible = this.trails.visible = on;
    this.flies.visible = on && bugs && this.nests.length > 0;
    if (!on) return;
    if (this.az === null || Math.abs(az - this.az) > 0.05) this.layTrails(az);
    const k = (night - 0.3) / 0.7;
    this.pools.material.opacity = 0.42 * k;
    this.trails.material.opacity = (0.46 + Math.sin(time * 1.7) * 0.07) * k;
    if (!this.flies.visible) return;
    this.flies.material.opacity = 0.85 * k;
    this.flies.material.size = 5.5 * px;
    const p = this.flies.geometry.attributes.position;
    const count = Math.min(FLIES, this.nests.length * 2);
    this.flies.geometry.setDrawRange(0, count);
    for (let i = 0; i < count; i++) {
      const [x, z] = this.nests[(i * 7) % this.nests.length];
      const a = time * (0.25 + (i % 5) * 0.06) + i * 2.4;
      // 一明一灭：灭的时候挪到看不见的地方
      const y = Math.sin(time * 1.3 + i * 1.9) > -0.2 ? 0.3 + Math.sin(a * 1.7) * 0.14 + (i % 3) * 0.1 : -900;
      p.setXYZ(i, x + Math.cos(a) * 0.45, y, z + Math.sin(a * 1.3) * 0.45);
    }
    p.needsUpdate = true;
  }
}
