// 小岛升级时，住着人的房子从屋顶放起几只气球，飘上去慢慢变小，看不见了为止。夜里自己发一点光，像灯笼。
// 所有气球合成一次绘制；一只都没有的时候整个不画。
import * as THREE from './vendor/three.module.min.js';
import { SIZE, H } from './config.js';
import { Geo, mats } from './models.js';

const MAX = 64;
const LIFE = 7.5; // 一只飘几秒
const COLORS = ['#e8604c', '#f6c04d', '#5fa3d6', '#7dbb68', '#f293ac', '#fff6e2'].map((c) => new THREE.Color(c));

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export class Balloons {
  constructor(scene) {
    const g = new Geo();
    g.add(new THREE.IcosahedronGeometry(0.15, 1).scale(1, 1.18, 1), '#ffffff', 0, 0.5, 0);
    g.add(new THREE.ConeGeometry(0.035, 0.05, 5), '#ffffff', 0, 0.31, 0);
    g.box(0.012, 0.3, 0.012, 0, 0, 0, '#ffffff');
    this.mesh = new THREE.InstancedMesh(g.build(), mats.balloon, MAX);
    this.mesh.setColorAt(0, COLORS[0]); // 先占好颜色那一栏，第一次放的时候不用重编材质
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.live = [];
  }

  // homes：[{ x, z }]，每位居民的家；from：从哪儿开始，一圈圈往外放。人少的时候每家多放两只，不然太冷清
  release(world, homes, from) {
    const each = homes.length < 6 ? 3 : homes.length < 15 ? 2 : 1;
    for (const h of homes) {
      const c = world.cell(h.x, h.z);
      for (let i = 0; i < each && this.live.length < MAX; i++) {
        this.live.push({
          age: -0.25 - Math.hypot(h.x - from.x, h.z - from.z) * 0.11 - i * 0.4 - Math.random() * 0.3,
          x: h.x - SIZE / 2 + 0.5 + (Math.random() - 0.5) * 0.5,
          y: c.s.length * H + 0.15,
          z: h.z - SIZE / 2 + 0.5 + (Math.random() - 0.5) * 0.5,
          speed: 0.55 + Math.random() * 0.25,
          phase: Math.random() * 6.28,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
        });
      }
    }
  }

  // 换了一座岛：还在飘的全收掉
  clear() {
    this.live = [];
    this.mesh.visible = false;
  }

  update(dt, night) {
    if (!this.live.length) return;
    mats.balloon.emissiveIntensity = night * 0.7;
    this.live = this.live.filter((b) => (b.age += dt) < LIFE);
    let n = 0;
    for (const b of this.live) {
      if (b.age <= 0) continue; // 还没轮到放
      const sway = Math.sin(b.age * 1.3 + b.phase);
      // 刚冒出来时长大，最后飘远了变小
      const size = Math.min(1, b.age / 0.4) * Math.min(1, (LIFE - b.age) / 2);
      _q.setFromEuler(_e.set(sway * 0.12, b.phase, sway * -0.12));
      _m.compose(_p.set(b.x + sway * 0.1 + b.age * 0.09, b.y + b.age * b.speed, b.z + Math.cos(b.age + b.phase) * 0.08), _q, _s.setScalar(size));
      this.mesh.setMatrixAt(n, _m);
      this.mesh.setColorAt(n++, b.color);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}
