// 居民小人：在岛上走动，到点了上阳台、照看花园，夜里回家。行为只读取 World 和愿望评估结果。
import { t } from './i18n.js';
import * as THREE from './vendor/three.module.min.js';
import { SIZE, H, DIRS, DIR_RY } from './config.js';
import { buildResident, buildHeld } from './models.js';
import { START_CENTER } from './world.js';
import { HABITS } from './habits.js';

const HALF_SIZE = SIZE / 2;
const key = (x, z) => z * SIZE + x;

// 可以踩上去的地面物件，以及踩上去时脚底的高度
const WALK_Y = { road: 0.035, garden: 0.05, field: 0.075, pavilion: 0.06, bridge: 0.045 };

export function walkable(w, x, z) {
  const c = w.cell(x, z);
  if (!c) return false;
  if (c.water) return !!c.g && (c.g.t === 'dock' || c.g.t === 'bridge');
  if (c.locked || c.s.length) return false;
  return !c.g || WALK_Y[c.g.t] !== undefined;
}

function groundY(w, x, z) {
  const c = w.cell(x, z);
  if (!c || !c.g) return 0;
  return WALK_Y[c.g.t] || 0;
}

// 广度优先搜索。goal(x,z) 返回 true 时结束，返回从起点之后到终点的路径。
// through 为 true 时无视可通行性（用来找最近的落脚点）。
function bfs(w, sx, sz, goal, maxDist = 60, through = false) {
  const prev = new Map();
  const dist = new Map();
  const start = key(sx, sz);
  prev.set(start, -1);
  dist.set(start, 0);
  const queue = [[sx, sz]];
  for (let qi = 0; qi < queue.length; qi++) {
    const [x, z] = queue[qi];
    const k = key(x, z);
    if (qi > 0 && goal(x, z)) {
      const path = [];
      let cur = k;
      while (cur !== start) {
        path.push({ x: cur % SIZE, z: Math.floor(cur / SIZE) });
        cur = prev.get(cur);
      }
      return path.reverse();
    }
    if (dist.get(k) >= maxDist) continue;
    for (const d of DIRS) {
      const nx = x + d.x;
      const nz = z + d.z;
      if (!w.inb(nx, nz)) continue;
      const nk = key(nx, nz);
      if (prev.has(nk)) continue;
      if (!through && !walkable(w, nx, nz)) continue;
      prev.set(nk, k);
      dist.set(nk, dist.get(k) + 1);
      queue.push([nx, nz]);
    }
  }
  return null;
}

function reachable(w, sx, sz, maxDist) {
  const out = [];
  bfs(
    w,
    sx,
    sz,
    (x, z) => {
      out.push({ x, z });
      return false;
    },
    maxDist,
  );
  return out;
}

// 谁站在哪一格忙自己的事：两个人不挤在同一处
const seats = new Map();

// 习惯里写的"去哪"落到格子上：站在哪一格、脸朝哪边。凉亭、小桥、码头是走上去的，别的站在它旁边
const ON_IT = ['pavilion', 'bridge', 'dock'];
const openWater = (c) => !c || (c.water && !c.g && !c.s.length);
function facingSpot(w, x, z, to) {
  const c = w.cell(x, z);
  const side = (pred) => DIRS.findIndex((d) => pred(w.cell(x + d.x, z + d.z)));
  if (ON_IT.includes(to)) {
    if (!c.g || c.g.t !== to) return null;
    if (to === 'pavilion') return { d: 2 };
    const d = side(openWater);
    return d < 0 ? null : { d };
  }
  if (c.water) return null;
  if (to === 'water') {
    const d = side(openWater);
    return d < 0 ? null : { d };
  }
  // 院子：中间走得进去的（花园、凉亭）坐在里面，走不进去的在开口那儿朝里看
  if (to === 'yard') {
    const inside = w.yardAt(x, z);
    if (inside) return { d: inside[0] };
    const d = DIRS.findIndex((q) => w.yardAt(x + q.x, z + q.z));
    return d < 0 ? null : { d };
  }
  // 送信：随便哪一家的门口
  const d = side((n) => !!n && (to === 'door' ? n.s.length > 0 : (n.g && n.g.t === to) || (n.s[0] && n.s[0].t === to)));
  return d < 0 ? null : { d };
}

// 新居民上岛的位置：有码头就从码头上来，否则出现在离水湾最近的空地上
export function arrivalCell(w) {
  const docks = [];
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const c = w.cell(x, z);
      if (c.g && c.g.t === 'dock') docks.push({ x, z });
    }
  }
  if (docks.length) return docks[Math.floor(Math.random() * docks.length)];
  const sx = Math.floor(START_CENTER.x);
  const sz = Math.floor(START_CENTER.z) + 2;
  if (walkable(w, sx, sz)) return { x: sx, z: sz };
  const path = bfs(w, sx, sz, (x, z) => walkable(w, x, z), 60, true);
  return path && path.length ? path[path.length - 1] : { x: sx, z: sz };
}

export class Resident {
  // def：wishes.js 里的居民模板；start：出生的格子；pop：是否带着出场动画
  constructor(def, scene, start, pop = false) {
    this.def = def;
    this.scene = scene;
    this.obj = buildResident(def.look);
    scene.add(this.obj);
    this.seed = Math.floor(Math.random() * 3);
    // 作息：没写的按名字错开
    const h = HABITS[def.id] || {};
    const k = [...def.id].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % 100 / 100;
    this.up = h.up ?? 0.01 + k * 0.045;
    if (def.perchAt) this.up = Math.min(this.up, def.perchAt[0]);
    this.bed = h.bed ?? 0.64 + k * 0.12;
    this.habits = h.go || [];
    this.held = {}; // 手里拿的东西，用到了才做：灯笼、书、鱼竿、笛子
    this.standY = null; // 坐着、靠着的时候，记着站直了是多高
    this.joy = 0; // 高兴得蹦跳，还剩几秒
    this.chats = 0; // 玩家点过他几下
    this.chatRest = 10 + Math.random() * 20;
    this.reset(start);
    if (pop) this.scale = 0.01;
  }

  dispose() {
    this.leaveSeat();
    this.scene.remove(this.obj);
    this.obj.traverse((o) => {
      if (o.geometry && !o.userData.shared) o.geometry.dispose();
    });
  }

  reset(start) {
    this.x = start.x;
    this.z = start.z;
    this.pos = new THREE.Vector3(this.x - HALF_SIZE + 0.5, 0, this.z - HALF_SIZE + 0.5);
    this.state = 'idle';
    this.timer = 1 + Math.random() * 2;
    this.path = [];
    this.after = null;
    this.scale = 1;
    this.scaleGoal = 1;
    this.face = 0;
    this.faceGoal = 0;
    this.walkPhase = Math.random() * 6;
    this.homeKey = '';
    this.bubble = null;
    this.stuck = 0; // 没处落脚时，到什么时候再找
    this.bound = false; // 被叫去某个地方（旅客上船）：到了就站着等，不再自己拿主意
  }

  say(text, seconds = 5) {
    this.bubble = { text, until: performance.now() + seconds * 1000 };
  }

  get speaking() {
    return this.bubble && performance.now() < this.bubble.until ? this.bubble.text : null;
  }

  // 气泡的锚点：在屋里时锚在家的位置
  anchor() {
    const p = this.pos.clone();
    p.y += this.state === 'inside' ? 0.3 : 0.52;
    return p;
  }

  phase(t, res) {
    const hasHome = res.tier >= 1 && res.home;
    if (!hasHome) return 'wander';
    if (t >= this.bed || t < this.up) return 'sleep';
    // 有阳台的居民在自己喜欢的时段上阳台（看日出、画画、看日落）
    const p = this.def.perchAt;
    if (p && res.home.dir !== undefined && t >= p[0] && t <= p[1]) return 'perch';
    // 爱花、种地的居民大部分时间待在花园或菜地里
    if (res.spot && (Math.floor(t * 36) + this.seed) % 3 !== 0) return 'garden';
    return 'wander';
  }

  // env：{ night 夜色多深 0-1, az 镜头转到哪 }
  update(dt, w, t, res, env = {}) {
    this.now = t;
    this.under = w.cell(this.x, this.z)?.g?.t || '';
    const ph = this.phase(t, res);
    const hk = res.home ? `${res.home.x},${res.home.z},${res.home.level},${res.home.dir}` : '';
    const indoors = this.state === 'inside' || this.state === 'perch';

    if (indoors) {
      if (hk !== this.homeKey || (ph !== 'sleep' && ph !== 'perch')) this.leaveHome(w);
      else if (this.state === 'inside' && ph === 'perch') this.enter(res, 'perch');
      else if (this.state === 'perch' && ph === 'sleep') this.enter(res, 'inside');
    } else if (!walkable(w, this.x, this.z)) {
      this.relocate(w);
    }

    if (this.state === 'idle') {
      this.timer -= dt;
      if (this.timer <= 0 && !this.bound) this.decide(w, ph, res, hk);
    } else if (this.state === 'walk') {
      this.walk(dt, w, res, hk);
    } else if (this.state === 'act') {
      this.timer -= dt;
      this.walkPhase += dt * 5;
      if (this.timer <= 0 || ph === 'sleep' || ph === 'perch') this.finishAct();
    } else if (this.state === 'chat') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.state = this.path.length ? 'walk' : 'idle';
        this.quiet = false;
      }
    } else if (this.state === 'tend') {
      this.timer -= dt;
      this.walkPhase += dt * 5;
      if (this.timer <= 0 || ph !== 'garden') {
        this.state = 'idle';
        this.timer = 0.5;
      }
    }

    // 表现
    this.scale += (this.scaleGoal - this.scale) * (1 - Math.exp(-dt * 12));
    let dr = this.faceGoal - this.face;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    this.face += dr * (1 - Math.exp(-dt * 10));
    const o = this.obj;
    o.visible = this.scale > 0.03;
    let hop = this.state === 'walk' ? Math.abs(Math.sin(this.walkPhase)) * 0.06 : this.state === 'tend' ? Math.abs(Math.sin(this.walkPhase)) * 0.025 : 0;
    if (this.state === 'act' && this.act === 'play') hop = Math.abs(Math.sin(this.walkPhase * 1.4)) * 0.09;
    let spin = 0;
    if (this.joy > 0) {
      this.joy -= dt;
      hop = Math.abs(Math.sin(this.joy * 9)) * 0.15;
      spin = Math.max(0, this.joy - 0.7) * 9;
    }
    o.position.set(this.pos.x, this.pos.y + hop, this.pos.z);
    o.rotation.y = this.face + spin;
    o.rotation.x = this.state === 'act' && this.act === 'stars' ? -0.22 : 0;
    this.showHeld(env);
    const squash = this.state === 'walk' ? 1 + Math.sin(this.walkPhase * 2) * 0.05 : 1 + Math.sin(performance.now() / 600 + this.walkPhase) * 0.015;
    o.scale.set(this.scale / squash, this.scale * squash, this.scale / squash);
  }

  decide(w, ph, res, hk) {
    if (ph === 'sleep' || ph === 'perch') {
      const home = res.home;
      const mode = ph === 'perch' ? 'perch' : 'inside';
      const adjacent = Math.abs(this.x - home.x) + Math.abs(this.z - home.z) === 1;
      if (adjacent) {
        this.enter(res, mode);
        return;
      }
      const path = bfs(w, this.x, this.z, (x, z) => Math.abs(x - home.x) + Math.abs(z - home.z) === 1);
      if (path) this.go(path, mode);
      else this.enter(res, mode); // 走不到就直接回家
      this.homeKey = hk;
      return;
    }
    // 傍晚，住在院子边上的人爱到院子里坐坐
    const { home } = res;
    if (home && this.now > 0.44 && this.now < 0.64 && Math.random() < 0.6 && DIRS.some((d) => w.yardAt(home.x + d.x, home.z + d.z)) && this.follow(w, [[0, 1, 'yard', 'sit']])) return;
    // 自己的习惯：到点了就去，偶尔也随便逛逛。正该照看花园的时候，多半还是留在花园里
    if (Math.random() < (ph === 'garden' ? 0.3 : 0.7) && this.follow(w, this.habits)) return;
    if (ph === 'garden') {
      const g = res.spot;
      if (this.x === g.x && this.z === g.z) {
        this.state = 'tend';
        this.timer = 6 + Math.random() * 5;
        return;
      }
      const path = bfs(w, this.x, this.z, (x, z) => x === g.x && z === g.z);
      if (path) {
        this.go(path, 'tend');
        return;
      }
    }
    // 闲逛：优先走到路上
    const cells = reachable(w, this.x, this.z, 7);
    if (!cells.length) {
      this.timer = 2;
      return;
    }
    const weighted = [];
    for (const c of cells) {
      const t = w.cell(c.x, c.z).g?.t;
      const n = t === 'pavilion' ? 8 : t === 'road' ? 4 : 1;
      for (let i = 0; i < n; i++) weighted.push(c);
    }
    const goal = weighted[Math.floor(Math.random() * weighted.length)];
    const path = bfs(w, this.x, this.z, (x, z) => x === goal.x && z === goal.z);
    if (path) this.go(path, null);
    else this.timer = 1.5;
  }

  // 照习惯去一个地方（habits 的写法见 habits.js）。这会儿没有习惯、岛上没有那样东西、或者都有人占着，就返回 false
  follow(w, habits) {
    const t = this.now;
    const list = habits.filter((h) => t >= h[0] && t < h[1]);
    while (list.length) {
      const [, , to, act] = list.splice(Math.floor(Math.random() * list.length), 1)[0];
      const spots = [];
      const see = (x, z) => {
        const s = !seats.has(key(x, z)) && facingSpot(w, x, z, to);
        if (s) spots.push({ x, z, d: s.d });
      };
      see(this.x, this.z);
      for (const c of reachable(w, this.x, this.z, 40)) see(c.x, c.z);
      if (!spots.length) continue;
      const s = spots[Math.floor(Math.random() * Math.min(spots.length, 8))]; // 由近到远排的：在近的几处里挑
      seats.set(key(s.x, s.z), this);
      this.seat = s;
      this.act = act;
      if (s.x === this.x && s.z === this.z) this.settleIn();
      else {
        const path = bfs(w, this.x, this.z, (x, z) => x === s.x && z === s.z);
        if (!path) {
          this.leaveSeat();
          continue;
        }
        this.go(path, 'act');
      }
      return true;
    }
    return false;
  }

  // 走到了：转过去对着它，往前挪一点
  settleIn() {
    const d = DIRS[this.seat.d];
    this.state = 'act';
    this.timer = 9 + Math.random() * 9;
    this.faceGoal = Math.atan2(d.x, d.z);
    const c = { x: this.x - HALF_SIZE + 0.5, z: this.z - HALF_SIZE + 0.5 };
    this.standY = this.pos.y; // 起身时要回到这个高度，不然在同一格坐几回就越坐越低
    // 凉亭里坐在北边那条长凳上，别处朝着要看的东西站近些
    if (this.act !== 'flute' && this.on === 'pavilion') this.pos.set(c.x, 0.17, c.z - 0.24);
    else this.pos.set(c.x + d.x * 0.2, this.pos.y - (this.act === 'sit' ? 0.03 : 0), c.z + d.z * 0.2);
  }

  finishAct() {
    this.leaveSeat();
    this.state = 'idle';
    this.timer = 0.4 + Math.random();
  }

  leaveSeat() {
    if (this.seat && seats.get(key(this.seat.x, this.seat.z)) === this) seats.delete(key(this.seat.x, this.seat.z));
    this.seat = null;
    if (this.standY !== null) this.pos.y = this.standY;
    this.standY = null;
  }

  // 手里拿着什么：夜里在外面走的人提一盏灯笼，坐下来看书、钓鱼、吹笛子的拿着各自的东西，聊天的头上冒三个点
  showHeld({ night = 0, az = 0 }) {
    const out = this.state !== 'inside' && this.state !== 'perch' && this.scale > 0.5;
    const busy = out && this.state === 'act' && ['read', 'fish', 'flute'].includes(this.act) ? this.act : '';
    const want = { lantern: out && night > 0.4 && !busy, [busy]: !!busy, talk: out && this.state === 'chat' && !this.quiet };
    for (const kind of ['lantern', 'read', 'fish', 'flute', 'talk']) {
      if (want[kind] && !this.held[kind]) {
        this.held[kind] = buildHeld(kind);
        this.obj.add(this.held[kind]);
      }
      if (this.held[kind]) this.held[kind].visible = !!want[kind];
    }
    const now = performance.now() / 1000;
    if (want.talk) this.held.talk.rotation.y = az - this.obj.rotation.y;
    if (busy === 'flute') {
      this.held.flute.children.forEach((n, i) => {
        if (!i) return;
        const k = (now * 0.45 + i / 3) % 1;
        n.position.y = 0.36 + k * 0.4;
        n.scale.setScalar(Math.sin(k * Math.PI) * 1.1 + 0.001);
      });
    }
    if (busy === 'fish') this.held.fish.rotation.x = Math.sin(now * 0.9 + this.walkPhase) > 0.96 ? -0.12 : 0;
  }

  // 高兴得原地蹦几下
  cheer() {
    if (this.state !== 'inside') this.joy = 1.4;
  }

  // 玩家点了他：转过来对着镜头，点个头
  greet(az) {
    this.joy = 0.35;
    if (this.state === 'perch') return;
    if (this.state === 'walk' || this.state === 'idle') {
      this.state = 'chat';
      this.quiet = true;
      this.timer = 2.6;
    }
    this.faceGoal = az;
  }

  // 朝那边看一会儿
  glance(x, z) {
    if (this.state !== 'idle' && this.state !== 'act') return;
    this.faceGoal = Math.atan2(x - this.pos.x, z - this.pos.z);
    this.timer = Math.max(this.timer, 1.8);
  }

  get outside() {
    return this.state !== 'inside' && this.state !== 'perch';
  }

  // 被叫去某一格：先从屋里出来，再一路走过去，到了就站着等。走不到返回 false
  headTo(w, x, z) {
    if (this.state === 'inside' || this.state === 'perch') this.leaveHome(w);
    this.bound = true;
    this.path = [];
    this.state = 'idle';
    if (this.x === x && this.z === z) return true;
    const path = bfs(w, this.x, this.z, (px, pz) => px === x && pz === z);
    if (!path) return false;
    this.go(path, null);
    return true;
  }

  // 脚下是什么
  get on() {
    return this.under || '';
  }

  go(path, after) {
    this.path = path;
    this.after = after;
    this.state = 'walk';
  }

  walk(dt, w, res, hk) {
    const next = this.path[0];
    if (!next) {
      this.arrive(res, hk);
      return;
    }
    if (!walkable(w, next.x, next.z)) {
      // 路被堵了，重新想
      this.leaveSeat();
      this.state = 'idle';
      this.timer = 0.4;
      return;
    }
    const tx = next.x - HALF_SIZE + 0.5;
    const tz = next.z - HALF_SIZE + 0.5;
    const ty = groundY(w, next.x, next.z);
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    const stepLen = 0.95 * dt;
    this.walkPhase += dt * 9;
    if (d > 1e-3) this.faceGoal = Math.atan2(dx, dz);
    if (d <= stepLen) {
      this.pos.set(tx, ty, tz);
      this.x = next.x;
      this.z = next.z;
      this.path.shift();
    } else {
      this.pos.x += (dx / d) * stepLen;
      this.pos.z += (dz / d) * stepLen;
      this.pos.y += (ty - this.pos.y) * Math.min(1, dt * 8);
    }
  }

  arrive(res, hk) {
    if (this.after === 'act' && this.seat) {
      this.settleIn();
    } else if (this.after === 'tend') {
      this.state = 'tend';
      this.timer = 6 + Math.random() * 5;
    } else if ((this.after === 'inside' || this.after === 'perch') && res.home && hk === this.homeKey) {
      this.enter(res, this.after);
    } else {
      this.state = 'idle';
      this.timer = 1 + Math.random() * 2.5;
    }
    this.after = null;
  }

  // 进屋，或者出现在阳台上
  enter(res, mode) {
    const h = res.home;
    this.homeKey = `${h.x},${h.z},${h.level},${h.dir}`;
    const cx = h.x - HALF_SIZE + 0.5;
    const cz = h.z - HALF_SIZE + 0.5;
    if (mode === 'perch' && h.dir !== undefined) {
      const d = DIRS[h.dir];
      const r = DIR_RY[h.dir];
      // 站在阳台上，躺椅旁边
      const lx = 0.1;
      const lz = 0.6;
      this.pos.set(cx + lx * Math.cos(r) + lz * Math.sin(r), h.level * H + 0.05, cz - lx * Math.sin(r) + lz * Math.cos(r));
      this.faceGoal = Math.atan2(d.x, d.z);
      this.state = 'perch';
      this.scale = 0.01;
      this.scaleGoal = 1;
    } else {
      this.pos.set(cx, (h.level || 0) * H + 0.3, cz);
      this.state = 'inside';
      this.scaleGoal = 0;
    }
  }

  leaveHome(w) {
    const hx = Math.round(this.pos.x + HALF_SIZE - 0.5);
    const hz = Math.round(this.pos.z + HALF_SIZE - 0.5);
    this.placeNear(w, Math.min(SIZE - 1, Math.max(0, hx)), Math.min(SIZE - 1, Math.max(0, hz)));
    this.homeKey = '';
    this.state = 'idle';
    this.timer = 0.8;
    this.scale = 0.01;
    this.scaleGoal = 1;
  }

  // 脚下的地、或者自己正待着的家被整块搬走时，跟着一起挪
  shift(dx, dz) {
    this.leaveSeat();
    this.x += dx;
    this.z += dz;
    this.pos.x += dx;
    this.pos.z += dz;
    this.path = [];
    if (this.state === 'walk') {
      this.state = 'idle';
      this.timer = 0.5;
    }
    if (this.homeKey && (this.state === 'inside' || this.state === 'perch')) {
      const [hx, hz, lv, dir] = this.homeKey.split(',');
      this.homeKey = `${Number(hx) + dx},${Number(hz) + dz},${lv},${dir}`;
    }
  }

  // 脚下被盖了东西：跳到最近的空地。全岛都盖满了、没处可去的话就先待在原地，过一会儿再找
  relocate(w) {
    if (this.stuck > performance.now()) return;
    this.placeNear(w, this.x, this.z);
    if (!walkable(w, this.x, this.z)) {
      this.stuck = performance.now() + 3000;
      return;
    }
    this.state = 'idle';
    this.timer = 1;
    this.scale = 0.4;
    this.scaleGoal = 1;
    this.say(t('res.oops'), 1.6);
  }

  placeNear(w, x, z) {
    this.leaveSeat();
    if (!walkable(w, x, z)) {
      const path = bfs(w, x, z, (px, pz) => walkable(w, px, pz), 60, true);
      if (path && path.length) {
        const end = path[path.length - 1];
        x = end.x;
        z = end.z;
      }
    }
    this.x = x;
    this.z = z;
    this.pos.set(x - HALF_SIZE + 0.5, groundY(w, x, z), z - HALF_SIZE + 0.5);
    this.path = [];
  }
}

// 两个人在路上碰见，停下来面对面说几句，再各走各的。全岛同一时间最多一对
let chatGap = 6;
export function mingle(list, dt) {
  for (const r of list) r.chatRest -= dt;
  chatGap -= dt;
  if (chatGap > 0) return;
  chatGap = 0.5;
  const free = list.filter((r) => (r.state === 'walk' || r.state === 'idle') && !r.bound && r.chatRest <= 0 && r.scale > 0.9 && r.after !== 'inside' && r.after !== 'perch');
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      const a = free[i];
      const b = free[j];
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.1 || d < 0.3) continue;
      const len = 3 + Math.random() * 2;
      for (const [r, s] of [[a, 1], [b, -1]]) {
        r.state = 'chat';
        r.timer = len;
        r.faceGoal = Math.atan2(dx * s, dz * s);
        r.chatRest = 45 + Math.random() * 45;
      }
      chatGap = 9;
      return;
    }
  }
}
