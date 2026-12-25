// 居民与愿望。只读取 World，不依赖渲染。
//
// 一个愿望 = 住处类型 + 必须条件 + 期望条件 + 一个隐藏的心愿。
//   勉强：有住处，必须条件都满足
//   满意：期望条件也都满足
//   惊喜：连隐藏的心愿也满足
// 每个住处只能住一位居民，按全岛居民加起来最满意的方式分配。
// 住得满意的居民过一阵会冒出一个"新想法"（想离某样东西或某个人近一点），实现了繁荣度再加 1。
import { SIZE, DIRS, MAX_LEVEL, PAINTS, ROOF_DEFAULT, WALL_DEFAULT } from './config.js';
import { PATHS } from './world.js';
import { t, inVoice } from './i18n.js';

export const FIRST_RESIDENTS = ['tang', 'mo'];

function countNear(w, x, z, r, pred) {
  let n = 0;
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const c = w.cell(x + dx, z + dz);
      if (c && pred(c, dx, dz)) n++;
    }
  }
  return n;
}

function adjacent(w, x, z, type) {
  const out = [];
  for (const d of DIRS) {
    const c = w.cell(x + d.x, z + d.z);
    if (c && c.g && c.g.t === type) out.push({ x: x + d.x, z: z + d.z });
  }
  return out;
}

const groundIs = (t) => (c) => !!c.g && c.g.t === t;
const baseIs = (t) => (c) => !!c.s[0] && c.s[0].t === t;
// 不管是地面物件还是建筑，只要是这种东西
// 住在岛边上的，四周几格会伸到地图外面（那里的格子是 null）：当作什么都没有
const has = (t) => (c) => !!c && ((!!c.g && c.g.t === t) || (!!c.s[0] && c.s[0].t === t));
const NOISY = ['shop', 'workshop', 'market'];
const noisy = (c) => !!c.s[0] && NOISY.includes(c.s[0].t);
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
// 住处那一间房
const blockAt = (w, h) => w.cell(h.x, h.z).s[h.level];
// 同一层紧挨着的房间
const sideRooms = (w, h) => {
  const out = [];
  for (const d of DIRS) {
    const c = w.cell(h.x + d.x, h.z + d.z);
    const b = c && c.s[h.level];
    if (b && b.t === 'room') out.push(b);
  }
  return out;
};
const isPath = (c) => !!c && !!c.g && PATHS.includes(c.g.t);
// 从 (x, z) 旁边的路出发，顺着路和桥一直走，能不能走到一个满足 pred 的格子旁边
function roadReach(w, x, z, pred) {
  const seen = new Set();
  const queue = [];
  for (const d of DIRS) {
    const nx = x + d.x;
    const nz = z + d.z;
    if (isPath(w.cell(nx, nz))) {
      seen.add(nz * SIZE + nx);
      queue.push(nx, nz);
    }
  }
  for (let i = 0; i < queue.length; i += 2) {
    for (const d of DIRS) {
      const nx = queue[i] + d.x;
      const nz = queue[i + 1] + d.z;
      const n = w.cell(nx, nz);
      if (!n || (nx === x && nz === z)) continue;
      if (pred(n)) return true;
      const k = nz * SIZE + nx;
      if (isPath(n) && !seen.has(k)) {
        seen.add(k);
        queue.push(nx, nz);
      }
    }
  }
  return false;
}
// 紧挨着的楼各是什么颜色的屋顶（没有坡屋顶的不算）
const sideRoofs = (w, h) => DIRS.map((d) => w.roofOf(w.cell(h.x + d.x, h.z + d.z))).filter((r) => r >= 0);

// ---------- 条件库 ----------
// 每个条件：test(世界, 住处) 是否满足；need 卡片上的提示；say 居民自己的说法。
// need 和 say 的文字在 lang/ 的文字表里（c.<条件>.need / .say），用到的时候才按当前语言去取。
// 有的居民对同一个条件有自己的说法，这时把那句话的键传进来。
// 有几种还写着它占什么地方，冒新想法时用来看两个人能不能挨着住：
//   dir 阳台得朝哪边；top 得在最顶上；high 这栋楼至少三层；sides 房子四面里要占掉几面；door 门口要有路；wall 要和隔壁房间相连

export const cond = {
  facing: (d) => ({
    dir: d,
    test: (w, h) => h.dir === d,
    get need() {
      return t('c.facing.need', d);
    },
    get say() {
      return t('c.facing.say', d);
    },
  }),
  // 朝 d 方向 range 格以内没有更高的楼
  openView: (d, range = 4) => ({
    test: (w, h) => {
      for (let k = 1; k <= range; k++) {
        const n = w.cell(h.x + DIRS[d].x * k, h.z + DIRS[d].z * k);
        if (!n) return true;
        if (w.heightOf(n) > h.level) return false;
      }
      return true;
    },
    get need() {
      return t('c.openView.need', d, range);
    },
    get say() {
      return t('c.openView.say', d);
    },
  }),
  // 朝 d 方向 range 格以内能看到水（岛外也算）
  waterView: (d, range = 3) => ({
    test: (w, h) => {
      for (let k = 1; k <= range; k++) {
        const n = w.cell(h.x + DIRS[d].x * k, h.z + DIRS[d].z * k);
        if (!n || n.water) return true;
        if (w.heightOf(n) > h.level) return false;
      }
      return false;
    },
    get need() {
      return t('c.waterView.need', range);
    },
    get say() {
      return t('c.waterView.say');
    },
  }),
  // 阳台不论朝哪边，正前方 range 格以内要有水
  waterFront: (range = 2) => ({
    test: (w, h) => {
      for (let k = 1; k <= range; k++) {
        const n = w.cell(h.x + DIRS[h.dir].x * k, h.z + DIRS[h.dir].z * k);
        if (!n || n.water) return true;
        if (w.heightOf(n) > h.level) return false;
      }
      return false;
    },
    get need() {
      return t('c.waterFront.need', range);
    },
    get say() {
      return t('c.waterFront.say');
    },
  }),
  // needKey：住阳台的人要说清是"阳台装在几层"，光把楼盖高没有用
  minLevel: (k, sayKey = 'c.minLevel.say', needKey = 'c.minLevel.need') => ({
    high: k >= 2,
    test: (w, h) => h.level >= k,
    get need() {
      return t(needKey, k);
    },
    get say() {
      return t(sayKey);
    },
  }),
  topFloor: () => ({
    top: true,
    test: (w, h) => w.cell(h.x, h.z).s.length - 1 === h.level,
    get need() {
      return t('c.topFloor.need');
    },
    get say() {
      return t('c.topFloor.say');
    },
  }),
  height: (k) => ({
    high: k >= 3,
    test: (w, h) => w.cell(h.x, h.z).s.length >= k,
    get need() {
      return t('c.height.need', k);
    },
    get say() {
      return t('c.height.say');
    },
  }),
  tallest: (r, sayKey = 'c.tallest.say') => ({
    test: (w, h) => {
      const mine = w.cell(h.x, h.z).s.length;
      return countNear(w, h.x, h.z, r, (c, dx, dz) => (dx || dz) && w.heightOf(c) >= mine) === 0;
    },
    get need() {
      return t('c.tallest.need', r);
    },
    get say() {
      return t(sayKey);
    },
  }),
  gardens: (n) => ({
    sides: n,
    test: (w, h) => adjacent(w, h.x, h.z, 'garden').length >= n,
    get need() {
      return t('c.gardens.need', n);
    },
    get say() {
      return t('c.gardens.say', n);
    },
  }),
  road: () => ({
    door: true,
    test: (w, h) => adjacent(w, h.x, h.z, 'road').length >= 1,
    get need() {
      return t('c.road.need');
    },
    get say() {
      return t('c.road.say');
    },
  }),
  trees: (n, r) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, groundIs('tree')) >= n,
    get need() {
      return t('c.trees.need', n, r);
    },
    get say() {
      return t('c.trees.say', n);
    },
  }),
  water: (r, sayKey = 'c.water.say') => ({
    test: (w, h) => countNear(w, h.x, h.z, r, (c) => c.water) > 0,
    get need() {
      return t('c.water.need', r);
    },
    get say() {
      return t(sayKey);
    },
  }),
  dock: (r, n = 1) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, groundIs('dock')) >= n,
    get need() {
      return t('c.dock.need', r, n);
    },
    get say() {
      return t('c.dock.say');
    },
  }),
  lamp: (r) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, groundIs('lamp')) > 0,
    get need() {
      return t('c.lamp.need', r);
    },
    get say() {
      return t('c.lamp.say');
    },
  }),
  shop: (r) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, baseIs('shop')) > 0,
    get need() {
      return t('c.shop.need', r);
    },
    get say() {
      return t('c.shop.say');
    },
  }),
  workshop: (r) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, baseIs('workshop')) > 0,
    get need() {
      return t('c.workshop.need', r);
    },
    get say() {
      return t('c.workshop.say');
    },
  }),
  quiet: (r) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, noisy) === 0,
    get need() {
      return t('c.quiet.need', r);
    },
    get say() {
      return t('c.quiet.say');
    },
  }),
  sunny: (r) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, (c) => w.heightOf(c) >= 3) === 0,
    get need() {
      return t('c.sunny.need', r);
    },
    get say() {
      return t('c.sunny.say');
    },
  }),
  joined: () => ({
    wall: true,
    test: (w, h) => [0, 1, 2, 3].some((d) => w.connected(h.x, h.z, h.level, d)),
    get need() {
      return t('c.joined.need');
    },
    get say() {
      return t('c.joined.say');
    },
  }),
  alone: () => ({
    test: (w, h) => countNear(w, h.x, h.z, 1, (c, dx, dz) => (dx || dz) && c.s.length > 0) === 0,
    get need() {
      return t('c.alone.need');
    },
    get say() {
      return t('c.alone.say');
    },
  }),
  // r 格以内有 n 个某种东西（地面物件或建筑都行）。key：这句话在文字表里的键（<key>.need、<key>.say）；
  // 只用来当隐藏心愿的条件不会显示出来，不用给
  near: (type, r, key = '', n = 1) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, has(type)) >= n,
    get need() {
      return key ? t(`${key}.need`) : '';
    },
    get say() {
      return key ? t(`${key}.say`) : '';
    },
  }),
  // ---- 颜色 ----
  // 自己这间房的墙是第 k 种颜色
  wallIs: (k) => ({
    test: (w, h) => blockAt(w, h).c === k,
    get need() {
      return t('c.wallIs.need', k);
    },
    get say() {
      return t('c.wallIs.say', k);
    },
  }),
  // 这栋楼的屋顶是第 k 种颜色
  roofIs: (k) => ({
    test: (w, h) => w.roofOf(w.cell(h.x, h.z)) === k,
    get need() {
      return t('c.roofIs.need', k);
    },
    get say() {
      return t('c.roofIs.say', k);
    },
  }),
  // 同层有紧挨着的房间，而且墙色都和自己不一样
  wallUnlike: () => ({
    test: (w, h) => {
      const mine = blockAt(w, h).c;
      const side = sideRooms(w, h);
      return side.length > 0 && side.every((b) => b.c !== mine);
    },
    get need() {
      return t('c.wallUnlike.need');
    },
    get say() {
      return t('c.wallUnlike.say');
    },
  }),
  // 和同层紧挨着的某一间刷成了同一种颜色，而且不是没刷过的白墙
  wallPair: () => ({
    test: (w, h) => {
      const mine = blockAt(w, h).c;
      return mine !== WALL_DEFAULT && sideRooms(w, h).some((b) => b.c === mine);
    },
    get need() {
      return t('c.wallPair.need');
    },
    get say() {
      return t('c.wallPair.say');
    },
  }),
  // 紧挨着有别的坡屋顶，而且颜色都和自己这栋不一样
  roofUnlike: () => ({
    test: (w, h) => {
      const mine = w.roofOf(w.cell(h.x, h.z));
      const side = sideRoofs(w, h);
      return mine >= 0 && side.length > 0 && side.every((r) => r !== mine);
    },
    get need() {
      return t('c.roofUnlike.need');
    },
    get say() {
      return t('c.roofUnlike.say');
    },
  }),
  // 全岛只有自己这一栋是这种颜色的屋顶（只当隐藏心愿用）
  roofUnique: () => ({
    test: (w, h) => {
      const home = w.cell(h.x, h.z);
      const mine = w.roofOf(home);
      return mine >= 0 && !w.cells.some((c) => c !== home && w.roofOf(c) === mine);
    },
    need: '',
    say: '',
  }),
  // 屋顶和隔壁连成一片，而且不是没刷过的红顶（只当隐藏心愿用）
  roofRow: () => ({
    test: (w, h) => w.roofOf(w.cell(h.x, h.z)) !== ROOF_DEFAULT && [0, 1, 2, 3].some((d) => w.roofJoin(h.x, h.z, d)),
    need: '',
    say: '',
  }),
  // r 格以内有别的楼是第 k 种颜色的屋顶
  roofNear: (k, r) => ({
    test: (w, h) => countNear(w, h.x, h.z, r, (c, dx, dz) => (dx || dz) && w.roofOf(c) === k) > 0,
    get need() {
      return t('c.roofNear.need', k, r);
    },
    get say() {
      return t('c.roofNear.say', k);
    },
  }),
  // r 格以内（连自己这栋）有 n 种颜色的屋顶
  roofKinds: (n, r) => ({
    test: (w, h) => {
      const seen = new Set();
      countNear(w, h.x, h.z, r, (c) => {
        const k = w.roofOf(c);
        if (k >= 0) seen.add(k);
        return false;
      });
      return seen.size >= n;
    },
    get need() {
      return t('c.roofKinds.need', n, r);
    },
    get say() {
      return t('c.roofKinds.say');
    },
  }),
  fields: (n) => ({
    sides: n,
    test: (w, h) => adjacent(w, h.x, h.z, 'field').length >= n,
    get need() {
      return t('c.fields.need', n);
    },
    get say() {
      return t('c.fields.say', n);
    },
  }),
  // 紧挨着 n 个某种地面物件。key：这句话在文字表里的键
  beside: (type, n, key) => ({
    sides: n,
    test: (w, h) => adjacent(w, h.x, h.z, type).length >= n,
    get need() {
      return t(`${key}.need`);
    },
    get say() {
      return t(`${key}.say`);
    },
  }),
  // ---- 路 ----
  // 从家门口顺着路（和桥）一直走，走得到某样东西旁边。只当隐藏心愿用的时候不用给 key
  linked: (type, key = '') => ({
    test: (w, h) => roadReach(w, h.x, h.z, has(type)),
    get need() {
      return key ? t(`${key}.need`) : '';
    },
    get say() {
      return key ? t(`${key}.say`) : '';
    },
  }),
  // 住在路的尽头：门口那格路只通向一边（或者孤零零的一格）
  deadEnd: () => ({
    test: (w, h) =>
      DIRS.some((d) => {
        const px = h.x + d.x;
        const pz = h.z + d.z;
        if (!isPath(w.cell(px, pz))) return false;
        return DIRS.filter((e) => isPath(w.cell(px + e.x, pz + e.z))).length <= 1;
      }),
    get need() {
      return t('c.deadEnd.need');
    },
    get say() {
      return t('c.deadEnd.say');
    },
  }),
  // 阳台正对着某样东西：朝阳台的方向 range 格以内有它，中间没有更高的楼挡着
  faces: (type, range, key) => ({
    test: (w, h) => {
      for (let k = 1; k <= range; k++) {
        const n = w.cell(h.x + DIRS[h.dir].x * k, h.z + DIRS[h.dir].z * k);
        if (!n) return false;
        if (has(type)(n)) return true;
        if (w.heightOf(n) > h.level) return false;
      }
      return false;
    },
    get need() {
      return t(`${key}.need`);
    },
    get say() {
      return t(`${key}.say`);
    },
  }),
  // 四面里至少有 n 面是空着的水面（岛外也算）
  waterSides: (n) => ({
    test: (w, h) =>
      DIRS.filter((d) => {
        const c = w.cell(h.x + d.x, h.z + d.z);
        return !c || (c.water && !c.g && !c.s.length);
      }).length >= n,
    get need() {
      return t('c.waterSides.need', n);
    },
    get say() {
      return t('c.waterSides.say');
    },
  }),
};

// ---------- 怎么补 ----------
// 每种条件没满足时，玩家该做什么：点开居民时，照这个把按钮和岛上的地方亮出来。
// 都是 (w, h) => 做法，h 是他的住处（或者他看中的那间）。做法里可以有：
//   tool 该用的模块（'paint' 是哪种颜色都行）、put 能放它的格子、walls 该刷的那间房或该装阳台的那面墙、
//   few 标出前几处就够了、roofs 该刷的屋顶、goal 路要通到的地方、
//   bad 碍事的东西（any：挪开其中一样就行）、around() 不拆东西、绕过去的走法、another(kind) 在附近另放一个的做法（都是路被挡住时才用）。
// 有 tool 就一定指得出放在哪儿。既没有 tool 也没有 bad，就是这块地方不行，得搬；
// 这时 want 是他想要的那样东西、n 是要几样：岛上还没有的话，先找别处盖一个，再搬过去（planFor）。at：只能盖在这几格

// 从 h 看出去的几片地方：r 格以内（连自己这格）、紧挨着的四格、朝 d 方向的 n 格
const zone = (r) => (h) => {
  const out = [];
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) out.push({ x: h.x + dx, z: h.z + dz });
  return out;
};
const beside4 = (h) => DIRS.map((d) => ({ x: h.x + d.x, z: h.z + d.z }));
const ahead = (d, n) => (h) => Array.from({ length: n }, (_, k) => ({ x: h.x + DIRS[d ?? h.dir].x * (k + 1), z: h.z + DIRS[d ?? h.dir].z * (k + 1) }));
const self = (h) => [{ x: h.x, z: h.z }];

// 一共要 n 样。short：连同已经有的，这片地方凑不够 n 样
const put = (tool, area, n = 1) => (w, h) => {
  const cells = area(h);
  const free = cells.filter((p) => w.check(tool, p.x, p.z).ok);
  if (!free.length) return { want: tool, n };
  if (n < 2) return { tool, put: free };
  const have = cells.filter((p) => has(tool)(w.cell(p.x, p.z))).length;
  return { tool, put: free, short: have + free.length < n };
};
// 要紧挨着的：四面都占满了、剩的不够，就得先挪开一样地上的东西
const beside = (tool, n = 1) => (w, h) => {
  const plan = put(tool, beside4, n)(w, h);
  if (plan.tool && !plan.short) return plan;
  const block = clear(beside4, (c) => c.g && c.g.t !== tool)(w, h);
  return block.bad.length ? { ...plan, ...block, any: true } : plan;
};
// 这个做法照着做就能成：有东西要放，地方够，也没有要先搬走的
const doable = (p) => !!p.tool && !p.short && !(p.bad && p.bad.length);
// 至少说得出下一步：放一样，或者搬走一样
const spotted = (p) => [p.put, p.walls, p.roofs].some((a) => a && a.length > 0); // 标得出地方
const hopeful = (p) => !!p.tool || !!(p.bad && p.bad.length);
const clear = (area, pred) => (w, h) => ({ bad: area(h).filter((p) => w.cell(p.x, p.z) && pred(w.cell(p.x, p.z), w, h)) });
// 把自己住的这栋再叠高一层，总共要叠到 tall 层。塔楼要叠塔楼：上面盖成房间，塔顶就没了
const stack = (w, h, tall) => {
  const { s } = w.cell(h.x, h.z);
  const plan = put(s.length && s[s.length - 1].t === 'tower' ? 'tower' : 'room', self)(w, h);
  return plan.tool ? { ...plan, put: plan.put.map((p) => ({ ...p, tall })) } : {}; // 叠不上去的，在别处另盖一间也没用
};

// 同一层还没有挨着的房间：在旁边盖。再叠一间就一样高的地方先说
const joinRoom = (w, h) => {
  const free = beside4(h).filter((p) => w.check('room', p.x, p.z).ok && w.cell(p.x, p.z).s.length <= h.level);
  const next = free.filter((p) => w.cell(p.x, p.z).s.length === h.level);
  return free.length ? { tool: 'room', put: next.length ? next : free } : {};
};
const sideCells = (w, h) =>
  beside4(h)
    .map((p) => ({ ...p, level: h.level }))
    .filter((p) => {
      const c = w.cell(p.x, p.z);
      return c && c.s[h.level] && c.s[h.level].t === 'room';
    });
// 离他最近的一面装得上阳台的墙。pred：哪一层、哪一面才要
const nearWall = (w, h, pred) => {
  const all = [];
  scan(w, (c, x, z) =>
    c.s.forEach((b, level) => {
      for (let dir = 0; dir < 4; dir++) if (pred(level, dir, x, z) && w.check('balcony', x, z, { level, dir }).ok) all.push({ x, z, level, dir });
    }),
  );
  const far = (p) => cheb(p, h) * 10 + Math.abs(p.level - h.level);
  all.sort((a, b) => far(a) - far(b));
  return all.slice(0, 1);
};
const roofAt = (w, p) => (w.cell(p.x, p.z) ? w.roofOf(w.cell(p.x, p.z)) : -1);

// 从门口铺路、隔着水就架桥，接到一个满足 pred 的格子旁边，最少还差哪几格。能走陆地就不架桥
// 挡在路上又绕不开的花园、树，实在不行还有房子，标出来先搬走。clean：只要什么都不用搬的走法，绕远、架桥都行。
// dear(p)：这一格铺了路会不会碍着别人（住在路尽头的人，门口再接一格就不算尽头了），能绕就绕开
function route(w, h, pred, clean = false, dear = null) {
  const cost = new Map();
  const from = new Map();
  const open = []; // open[花费] = 走到那儿正好这么多花费的格子。从便宜的看起
  const reach = (x, z, base, prev) => {
    const c = w.cell(x, z);
    if (!c || c.locked || pred(c) || (x === h.x && z === h.z)) return;
    if (clean && !isPath(c) && (c.s.length || c.g)) return;
    const bare = !isPath(c) && !c.s.length; // 花园、树也算：挪开以后铺上路，一样可能碍着别人
    const own = (isPath(c) ? 0 : c.s.length ? 60 : c.g ? 12 : c.water ? 20 : 1) + (bare && dear && dear({ x, z }) ? 30 : 0);
    const k = z * SIZE + x;
    const sum = base + own;
    if (sum >= (cost.get(k) ?? Infinity)) return;
    cost.set(k, sum);
    from.set(k, prev);
    (open[sum] = open[sum] || []).push(k);
  };
  for (const p of beside4(h)) reach(p.x, p.z, 0, -1);
  for (let sum = 0; sum < open.length; sum++) {
    for (const k of open[sum] || []) {
      if (cost.get(k) !== sum) continue; // 后来找到了更便宜的走法
      const at = { x: k % SIZE, z: Math.floor(k / SIZE) };
      const next = beside4(at).filter((p) => p.x !== h.x || p.z !== h.z);
      if (next.some((p) => w.cell(p.x, p.z) && pred(w.cell(p.x, p.z)))) {
        const gap = [];
        for (let q = k; q >= 0; q = from.get(q)) gap.push({ x: q % SIZE, z: Math.floor(q / SIZE) });
        const todo = gap.filter((p) => !isPath(w.cell(p.x, p.z)));
        const taken = ({ x, z }) => !!w.cell(x, z).g || w.cell(x, z).s.length > 0;
        const bad = todo.filter(taken);
        const land = todo.filter((p) => !w.cell(p.x, p.z).water && !taken(p));
        const sea = todo.filter((p) => w.cell(p.x, p.z).water && !taken(p));
        return { bad, tool: land.length ? 'road' : sea.length ? 'bridge' : '', put: land.length ? land : sea };
      }
      for (const p of next) reach(p.x, p.z, sum, k);
    }
  }
  return {};
}
const ANOTHER_R = 7; // 另放一个，最远放到这么多格以外
const DETOUR = 8; // 绕路要新铺的超过这么多格，就先看能不能另放一个
const linkTo = (type) => (w, h) => {
  const pred = has(type);
  const all = [];
  scan(w, (c, x, z) => pred(c) && all.push({ x, z }));
  if (!all.length) return { ...put(type, zone(4))(w, h), why: 'first' }; // 岛上还没有这样东西：先盖一个
  all.sort((a, b) => cheb(a, h) - cheb(b, h));
  return { ...route(w, h, pred), goal: all.slice(0, 1), again: (dear) => route(w, h, pred, false, dear), around: (dear) => route(w, h, pred, true, dear), another: (kind, dear) => another(w, h, type, kind, dear) };
};
// 岛盖满以后，仅有的那家小店、那口井常被别人的房子和花园围死，路怎么都通不进去：在他附近再放一个。
// 标出放了以后路就能铺通、什么都不用拆的地方，近的在前。kind(type, p)：放在那儿碍不碍着别人；dear 同 route
function another(w, h, type, kind, dear) {
  const v = w.clone();
  const put = [];
  let tries = 0;
  for (const p of zone(ANOTHER_R)(h).sort((a, b) => cheb(a, h) - cheb(b, h))) {
    if (put.length >= 4 || tries >= 10) break; // 每试一处都要寻一次路
    if (!w.check(type, p.x, p.z).ok || !kind(type, p)) continue;
    tries++;
    const c = v.cell(p.x, p.z);
    const { s, g, r } = c;
    c.s = s.slice();
    v.apply(type, p.x, p.z);
    const way = route(v, h, has(type));
    Object.assign(c, { s, g, r });
    if (way.bad && !way.bad.length && !way.put.some(dear)) put.push(p);
  }
  return { tool: type, put };
}

// 隔壁还没有人家，谈不上颜色一样不一样：先说想有个邻居，和亮着的房间才对得上
const lonely = (plan) => ({ ...plan, say: t('c.joined.say') });

const HOWTO = {
  // 自己这面墙被旁边的楼挡着：找最近的一面装得上的；岛上一面都没有，碍事的就是挡着的那栋
  facing: (d) => (w, h, free) => {
    const mine = { x: h.x, z: h.z, level: h.level, dir: d };
    const walls = w.check('balcony', h.x, h.z, mine).ok ? [mine] : nearWall(w, h, (level, dir, x, z) => dir === d && free(x, z, level));
    return walls.length ? { tool: 'balcony', walls } : clear(ahead(d, 1), (c, it) => it.heightOf(c) > h.level)(w, h);
  },
  // 住阳台的：楼够高了就在上面那层朝同一边再装一个；自己这面墙被挡着、上面住着别人的，找最近的一栋够高的楼。
  // 够高的都有主了：再往上叠一间，叠好以后那面墙要露在外面，先叠自己住的这栋
  minLevel: (k) => (w, h, free) => {
    if (h.dir === undefined) return stack(w, h, k + 1);
    const walls = nearWall(w, h, (level, dir, x, z) => level >= k && dir === h.dir && free(x, z, level, dir));
    if (walls.length) return { tool: 'balcony', walls };
    const grow = [];
    scan(w, (c, x, z) => {
      const n = c.s.length;
      const next = w.cell(x + DIRS[h.dir].x, z + DIRS[h.dir].z);
      if (n && w.check('room', x, z).ok && (!next || w.heightOf(next) <= n) && free(x, z, n, h.dir)) grow.push({ x, z, tall: k + 1, n: Math.abs(n - k) * 3 + cheb({ x, z }, h) });
    });
    grow.sort((a, b) => a.n - b.n);
    return grow.length ? { tool: 'room', put: grow, few: 1 } : clear(ahead(undefined, 1), (c, it) => it.heightOf(c) > k)(w, h);
  },
  // 塔楼顶上不能再叠：得在够高的楼上重新盖一座
  height: (k) => (w, h) => {
    const up = stack(w, h, k);
    if (up.tool) return up;
    const tall = [];
    scan(w, (c, x, z) => c.s.length >= k - 1 && w.check('tower', x, z).ok && tall.push({ x, z }));
    if (tall.length) return { tool: 'tower', put: tall };
    // 够高的楼也没有：先把最高的那几栋往上叠
    const grow = [];
    scan(w, (c, x, z) => c.s.length && w.check('room', x, z).ok && grow.push({ x, z, n: c.s.length }));
    grow.sort((a, b) => b.n - a.n || cheb(a, h) - cheb(b, h));
    return grow.length ? { tool: 'room', put: grow, few: 3 } : put('room', zone(4))(w, h);
  },
  // 周围的楼已经盖到顶了，再叠也超不过：碍事的是那几栋
  tallest: (r) => (w, h) => {
    const rival = clear(zone(r), (c, it, at) => c !== it.cell(at.x, at.z) && it.heightOf(c) >= MAX_LEVEL)(w, h);
    const top = Math.max(...zone(r)(h).map((p) => (w.cell(p.x, p.z) && (p.x !== h.x || p.z !== h.z) ? w.heightOf(w.cell(p.x, p.z)) : 0)));
    return rival.bad.length ? rival : stack(w, h, top + 1);
  },
  joined: () => joinRoom,
  gardens: (n) => beside('garden', n),
  fields: (n) => beside('field', n),
  road: () => beside('road'),
  beside: (type) => beside(type),
  // 紧挨着铺一格就是路的尽头；铺下去会把几条路接起来的不算
  deadEnd: () => (w, h) => {
    const ends = beside4(h).filter((p) => w.check('road', p.x, p.z).ok && beside4(p).filter((q) => isPath(w.cell(q.x, q.z))).length <= 1);
    return ends.length ? { tool: 'road', put: ends } : {};
  },
  linked: linkTo,
  trees: (n, r) => put('tree', zone(r), n),
  dock: (r) => put('dock', zone(r)),
  lamp: (r) => put('lamp', zone(r)),
  shop: (r) => put('shop', zone(r)),
  workshop: (r) => put('workshop', zone(r)),
  near: (type, r) => put(type, zone(r)),
  faces: (type, range) => put(type, ahead(undefined, range)),
  wallIs: (k) => (w, h) => ({ tool: `wall${k}`, walls: [h] }),
  roofIs: (k) => (w, h) => ({ tool: `roof${k}`, roofs: [h] }),
  // 附近连别的房子都没有：先盖一间，才有得刷
  roofNear: (k, r) => (w, h) => {
    const roofs = zone(r)(h).filter((p) => (p.x !== h.x || p.z !== h.z) && roofAt(w, p) >= 0);
    return roofs.length ? { tool: `roof${k}`, roofs } : put('room', (o) => zone(r)(o).filter((p) => p.x !== o.x || p.z !== o.z))(w, h);
  },
  wallUnlike: () => (w, h) => (sideCells(w, h).length ? { tool: 'paint', walls: [h] } : lonely(joinRoom(w, h))),
  // 隔壁刷过的话跟着刷；自己刷过的话去刷隔壁；都还是白的，先给自己挑一种
  wallPair: () => (w, h) => {
    const side = sideCells(w, h);
    if (!side.length) return lonely(joinRoom(w, h));
    const dyed = side.find((p) => blockAt(w, p).c !== WALL_DEFAULT);
    if (dyed) return { tool: `wall${blockAt(w, dyed).c}`, walls: [h] };
    const mine = blockAt(w, h).c;
    return mine === WALL_DEFAULT ? { tool: 'paint', walls: [h] } : { tool: `wall${mine}`, walls: side.slice(0, 1) };
  },
  roofUnlike: () => (w, h) => (sideRoofs(w, h).length ? { tool: 'paint', roofs: [h] } : lonely(beside('room')(w, h))),
  // 颜色和别人重了的那几栋，随便换哪一栋
  roofKinds: (n, r) => (w, h) => {
    const all = zone(r)(h).filter((p) => roofAt(w, p) >= 0);
    if (all.length < n) return put('room', zone(r))(w, h);
    return { tool: 'paint', roofs: all.filter((p) => all.filter((q) => roofAt(w, q) === roofAt(w, p)).length > 1) };
  },
  quiet: (r) => clear(zone(r), noisy),
  sunny: (r) => clear(zone(r), (c, w) => w.heightOf(c) >= 3),
  alone: () => clear(zone(1), (c, w, h) => c !== w.cell(h.x, h.z) && c.s.length > 0),
  openView: (d, range = 4) => clear(ahead(d, range), (c, w, h) => w.heightOf(c) > h.level),
};
for (const [k, how] of Object.entries(HOWTO)) {
  const make = cond[k];
  // slow：要寻路，算起来慢。fixed：阳台装好了就改不了的（朝哪边、第几层），只能另选一面墙
  cond[k] = (...a) => Object.assign(make(...a), { how: how(...a), slow: k === 'linked', fixed: k === 'facing' || k === 'minLevel' });
}

// ---------- 住处类型 ----------

const HOMES = {
  balcony(w, each) {
    scan(w, (c, x, z) => {
      c.s.forEach((b, i) => {
        if (b.t !== 'room') return;
        for (let d = 0; d < 4; d++) if (b.b[d]) each({ x, z, level: i, dir: d });
      });
    });
  },
  ground(w, each) {
    scan(w, (c, x, z) => {
      if (c.s[0] && c.s[0].t === 'room') each({ x, z, level: 0 });
    });
  },
  room(w, each) {
    scan(w, (c, x, z) => {
      c.s.forEach((b, i) => {
        if (b.t === 'room') each({ x, z, level: i });
      });
    });
  },
  tower(w, each) {
    scan(w, (c, x, z) => {
      const n = c.s.length;
      if (n && c.s[n - 1].t === 'tower') each({ x, z, level: n - 1 });
    });
  },
  overShop(w, each) {
    scan(w, (c, x, z) => {
      if (c.s[0] && c.s[0].t === 'shop' && c.s[1] && c.s[1].t === 'room') each({ x, z, level: 1 });
    });
  },
  overWorkshop(w, each) {
    scan(w, (c, x, z) => {
      if (c.s[0] && c.s[0].t === 'workshop' && c.s[1] && c.s[1].t === 'room') each({ x, z, level: 1 });
    });
  },
  overLibrary(w, each) {
    scan(w, (c, x, z) => {
      if (c.s[0] && c.s[0].t === 'library' && c.s[1] && c.s[1].t === 'room') each({ x, z, level: 1 });
    });
  },
  // 顶上有露台的那间房间
  terrace(w, each) {
    scan(w, (c, x, z) => {
      const n = c.s.length;
      if (n >= 2 && c.s[n - 1].t === 'terrace' && c.s[n - 2].t === 'room') each({ x, z, level: n - 2 });
    });
  },
  stilt(w, each) {
    scan(w, (c, x, z) => {
      if (c.s[0] && c.s[0].t === 'stilt') each({ x, z, level: 0 });
    });
  },
};

// 还没有这种住处时，先该拿哪样模块：地基还没有的先盖地基
const hasRoom = (w, fits) => w.cells.some((c) => c.s.some((b, i) => b.t === 'room' && fits(c, i)));
const overBase = (base) => (w) => (w.cells.some((c) => c.s.length === 1 && c.s[0].t === base) ? 'room' : base);
const HOME_TOOL = {
  balcony: (w) => (hasRoom(w, (c, i) => i > 0) ? 'balcony' : 'room'), // 阳台要装在二层以上
  ground: () => 'room',
  room: () => 'room',
  tower: () => 'tower',
  overShop: overBase('shop'),
  overWorkshop: overBase('workshop'),
  overLibrary: overBase('library'),
  terrace: (w) => (hasRoom(w, (c, i) => i === c.s.length - 1) ? 'terrace' : 'room'),
  stilt: () => 'stilt',
};

// 每种住处（阳台除外）从平地盖起依次要哪几样
const HOME_PARTS = {
  ground: ['room'],
  room: ['room'],
  tower: ['tower'],
  overShop: ['shop', 'room'],
  overWorkshop: ['workshop', 'room'],
  overLibrary: ['library', 'room'],
  terrace: ['room', 'terrace'],
  stilt: ['stilt'],
};

function scan(w, fn) {
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) fn(w.cell(x, z), x, z);
}

const keyOf = (h) => `${h.x},${h.z},${h.level}`;

// ---------- 居民模板 ----------
// recipe(x, z)：在某个空位上最省事的几种盖法，用来在居民到来前确认"岛上盖得出来"
// look：小人和头像的样子。body 衣服、hair 头发、style 发型、hat 帽子、tint 帽子（草帽是帽带）的颜色
// 名字和台词在文字表里（res.<id>.name / wish / ask / almost / happy，图鉴用的 title / bio），模板定义完之后统一接上

const around = (x, z, fn) => DIRS.map((d, k) => fn(x + d.x, z + d.z, k));
const balconyRecipe = (d) => (x, z) => [[['room', x, z], ['room', x, z], ['balcony', x, z, { level: 1, dir: d }]]];
const roadRecipe = (x, z) => [[['room', x, z]], ...around(x, z, (rx, rz) => [['room', x, z], ['road', rx, rz]])];

export const ARCHETYPES = {
  tang: {
    look: { body: '#ef8f7a', hair: '#6b4a3a', style: 'bun' },
    home: 'balcony',
    tall: true,
    perchAt: [0.44, 0.66],
    must: [cond.facing(3)],
    want: [cond.openView(3), cond.minLevel(2, 's.tang.high', 'c.minLevel.balcony')],
    dream: cond.shop(2),
    recipe: balconyRecipe(3),
  },
  mo: {
    look: { body: '#6f9fc0', hair: '#d9d2c4', hat: 'straw', tint: '#4f7fa6' },
    home: 'ground',
    tends: 'garden',
    calm: true,
    sun: true,
    must: [cond.gardens(1)],
    want: [cond.quiet(3), cond.sunny(2), cond.gardens(2)],
    dream: cond.water(2),
    recipe: (x, z) => around(x, z, (gx, gz) => [['room', x, z], ['garden', gx, gz]]),
  },
  chen: {
    look: { body: '#f2b84b', hair: '#8a5a3a', style: 'short' },
    home: 'balcony',
    perchAt: [0, 0.14],
    must: [cond.facing(1)],
    want: [cond.openView(1), cond.gardens(1)],
    dream: cond.topFloor(),
    recipe: balconyRecipe(1),
  },
  gui: {
    look: { body: '#c98bb0', hair: '#5a4038', style: 'bun' },
    home: 'overShop',
    loud: true,
    needs: ['shop', 'lamp'],
    must: [],
    want: [cond.road(), cond.lamp(2)],
    dream: cond.dock(3),
    recipe: (x, z) => [[['shop', x, z], ['room', x, z]]],
  },
  tie: {
    look: { body: '#8a8f98', hair: '#4a4038', hat: 'cap' },
    home: 'overWorkshop',
    loud: true,
    needs: ['workshop'],
    must: [],
    want: [cond.road(), cond.water(3, 's.tie.water')],
    dream: cond.lamp(1),
    recipe: (x, z) => [[['workshop', x, z], ['room', x, z]]],
  },
  xing: {
    look: { body: '#6a6fb5', hair: '#3b3350', hat: 'cone' },
    home: 'tower',
    tall: true,
    peak: true,
    needs: ['tower'],
    must: [cond.height(3)],
    want: [cond.tallest(3, 's.xing.tallest'), cond.height(4)],
    dream: cond.height(5),
    recipe: (x, z) => [[['tower', x, z], ['tower', x, z], ['tower', x, z]]],
  },
  chao: {
    look: { body: '#4fa3a0', hair: '#3b2f2a', hat: 'straw', tint: '#3b5a7a' },
    home: 'ground',
    needs: ['dock'],
    must: [cond.dock(2)],
    want: [cond.road(), cond.water(1, 's.doorWater')],
    dream: cond.dock(3, 2),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (dx, dz) => [['room', x, z], ['dock', dx, dz]])],
  },
  nao: {
    look: { body: '#f08c5a', hair: '#3b2f2a', style: 'short' },
    home: 'room',
    loud: true,
    needs: ['shop'],
    must: [cond.shop(2)],
    want: [cond.joined(), cond.road()],
    dream: cond.workshop(3),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (sx, sz) => [['room', x, z], ['shop', sx, sz]])],
  },
  song: {
    look: { body: '#7f9a6a', hair: '#ece8de', style: 'short' },
    home: 'ground',
    calm: true,
    lone: true,
    must: [cond.alone()],
    want: [cond.trees(2, 2), cond.quiet(3)],
    dream: cond.trees(4, 2),
    recipe: (x, z) => [[['room', x, z]]],
  },
  he: {
    look: { body: '#e9dfca', hair: '#5a4038', hat: 'beret' },
    home: 'balcony',
    tall: true,
    perchAt: [0.18, 0.42],
    must: [cond.facing(2)],
    want: [cond.waterView(2, 3), cond.gardens(1)],
    dream: cond.minLevel(2),
    recipe: balconyRecipe(2),
  },
  hua: {
    look: { body: '#e78fa6', hair: '#7a5236', style: 'bun' },
    home: 'ground',
    tends: 'garden',
    must: [cond.gardens(2)],
    want: [cond.gardens(3), cond.trees(1, 2)],
    dream: cond.gardens(4),
    recipe: (x, z) =>
      around(x, z, (gx, gz, k) => [
        ['room', x, z],
        ['garden', gx, gz],
        ['garden', x + DIRS[(k + 1) % 4].x, z + DIRS[(k + 1) % 4].z],
      ]),
  },
  yun: {
    look: { body: '#8fc4e8', hair: '#f0cf78', style: 'short' },
    home: 'room',
    tall: true,
    peak: true,
    must: [cond.topFloor(), cond.minLevel(2, 's.yun.low')],
    want: [cond.minLevel(3), cond.tallest(3)],
    dream: cond.minLevel(4),
    recipe: (x, z) => [[['room', x, z], ['room', x, z], ['room', x, z]]],
  },
  hai: {
    look: { body: '#59b8c9', hair: '#2f3a4a', style: 'short' },
    home: 'ground',
    needs: ['lamp'],
    must: [cond.water(1, 's.doorWater')],
    want: [cond.gardens(1), cond.lamp(2)],
    dream: cond.near('lighthouse', 3),
    recipe: (x, z) => [[['room', x, z]]],
  },
  shu: {
    look: { body: '#9a8266', hair: '#e8e2d6', hat: 'beret', tint: '#5f6f4a' },
    home: 'room',
    calm: true,
    needs: ['lamp'],
    must: [cond.minLevel(1, 's.shu.damp'), cond.quiet(3)],
    want: [cond.lamp(2), cond.trees(1, 2)],
    dream: cond.topFloor(),
    recipe: (x, z) => [[['room', x, z], ['room', x, z]]],
  },
  dou: {
    look: { body: '#f6c453', hair: '#5a3d2b', style: 'short' },
    home: 'room',
    loud: true,
    needs: ['lamp'],
    must: [cond.joined()],
    want: [cond.trees(1, 2), cond.lamp(2)],
    dream: cond.gardens(1),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (nx, nz) => [['room', x, z], ['room', nx, nz]])],
  },
  jing: {
    look: { body: '#a98fc2', hair: '#f0ece2', style: 'bun' },
    home: 'ground',
    calm: true,
    needs: ['well'],
    must: [cond.near('well', 1, 'n.jing.well')],
    want: [cond.gardens(1), cond.quiet(3)],
    dream: cond.near('field', 2),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (wx, wz) => [['room', x, z], ['well', wx, wz]])],
  },
  yubo: {
    look: { body: '#5f7fa8', hair: '#d8d2c6', hat: 'li' },
    home: 'balcony',
    perchAt: [0.04, 0.3],
    needs: ['dock', 'lamp'],
    must: [cond.waterFront(2)],
    want: [cond.dock(3), cond.lamp(2)],
    dream: cond.near('lighthouse', 4),
    recipe: (x, z) => [0, 1, 2, 3].map((d) => [['room', x, z], ['room', x, z], ['balcony', x, z, { level: 1, dir: d }]]),
  },
  tian: {
    look: { body: '#b8925a', hair: '#4a3a2c', hat: 'straw' },
    home: 'ground',
    tends: 'field',
    needs: ['field', 'well'],
    must: [cond.fields(2)],
    want: [cond.fields(3), cond.near('well', 2, 'n.tian.well')],
    dream: cond.near('windmill', 3),
    recipe: (x, z) =>
      around(x, z, (fx, fz, k) => [
        ['room', x, z],
        ['field', fx, fz],
        ['field', x + DIRS[(k + 1) % 4].x, z + DIRS[(k + 1) % 4].z],
      ]),
  },
  mai: {
    look: { body: '#e6c98a', hair: '#8a6a3c', style: 'bun' },
    home: 'room',
    needs: ['windmill', 'field'],
    must: [cond.near('windmill', 2, 'n.mai.windmill')],
    want: [cond.road(), cond.near('field', 2, 'n.mai.field')],
    dream: cond.shop(3),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (mx, mz) => [['room', x, z], ['windmill', mx, mz]])],
  },
  su: {
    look: { body: '#f3d9c0', hair: '#7a4a34', hat: 'toque', tint: '#f6f1e6' },
    home: 'overShop',
    loud: true,
    needs: ['shop', 'windmill', 'well'],
    must: [],
    want: [
      cond.near('windmill', 3, 'n.su.windmill'),
      cond.near('well', 2, 'n.su.well'),
    ],
    dream: cond.near('market', 3),
    recipe: (x, z) => [[['shop', x, z], ['room', x, z]]],
  },
  yu: {
    look: { body: '#a8794f', hair: '#3b2f2a', style: 'short' },
    home: 'overWorkshop',
    loud: true,
    needs: ['workshop'],
    must: [],
    want: [cond.trees(3, 2), cond.road()],
    dream: cond.near('pavilion', 2),
    recipe: (x, z) => [[['workshop', x, z], ['room', x, z]]],
  },
  jue: {
    look: { body: '#7fbf8f', hair: '#3f5a3a', style: 'bun' },
    home: 'ground',
    needs: ['greenhouse'],
    must: [cond.near('greenhouse', 1, 'n.jue.greenhouse')],
    want: [cond.gardens(1), cond.trees(2, 2)],
    dream: cond.near('fountain', 3),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (gx, gz) => [['room', x, z], ['greenhouse', gx, gz]])],
  },
  yin: {
    look: { body: '#c9c2e6', hair: '#4a4060', style: 'short' },
    home: 'ground',
    calm: true,
    needs: ['pavilion'],
    must: [cond.near('pavilion', 1, 'n.yin.pavilion')],
    want: [cond.water(2, 's.yin.water'), cond.trees(2, 2)],
    dream: cond.quiet(3),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (px, pz) => [['room', x, z], ['pavilion', px, pz]])],
  },
  fu: {
    look: { body: '#e39a4f', hair: '#3b2f2a', hat: 'cap', tint: '#5f8a5a' },
    home: 'room',
    loud: true,
    needs: ['market', 'lamp'],
    must: [cond.near('market', 2, 'n.fu.market')],
    want: [cond.road(), cond.lamp(2)],
    dream: cond.shop(2),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (mx, mz) => [['room', x, z], ['market', mx, mz]])],
  },
  di: {
    look: { body: '#d98fb0', hair: '#f0e0b8', hat: 'beret', tint: '#6a5fa8' },
    home: 'balcony',
    calm: true,
    perchAt: [0.36, 0.56],
    needs: ['fountain', 'lamp'],
    must: [cond.quiet(2)],
    want: [cond.near('fountain', 3, 'n.di.fountain'), cond.lamp(2)],
    dream: cond.near('pavilion', 2),
    recipe: balconyRecipe(2),
  },
  deng: {
    look: { body: '#4f6f8f', hair: '#e8e2d6', hat: 'cap', tint: '#2f3a4a' },
    home: 'ground',
    calm: true,
    tall: true,
    needs: ['lighthouse'],
    must: [cond.near('lighthouse', 1, 'n.deng.lighthouse')],
    want: [cond.water(1, 's.deng.water'), cond.quiet(2)],
    dream: cond.dock(2),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (lx, lz) => [['room', x, z], ['lighthouse', lx, lz]])],
  },
  // ---- 在意颜色的居民（hue：自己对颜色有主意，不会再冒出"想换个墙色"的新想法）。
  // 颜色都不放在必须条件里：颜色不合意也住得下，只是到不了更高的评价 ----
  cai: {
    look: { body: '#f2a65a', hair: '#4a3a2c', hat: 'beret', tint: '#3f9f9a' },
    home: 'room',
    hue: true,
    needs: ['paint'],
    must: [cond.joined()],
    want: [cond.wallUnlike()],
    dream: cond.roofUnique(),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (nx, nz) => [['room', x, z], ['room', nx, nz]])],
  },
  qi: {
    look: { body: '#9fb8d8', hair: '#3b2f2a', style: 'short' },
    home: 'ground',
    hue: true,
    needs: ['paint'],
    must: [cond.road()],
    want: [cond.wallPair()],
    dream: cond.roofRow(),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (rx, rz) => [['room', x, z], ['road', rx, rz]])],
  },
  hong: {
    look: { body: '#e86f8a', hair: '#f0cf78', style: 'bun' },
    home: 'balcony',
    hue: true,
    perchAt: [0.3, 0.5],
    needs: ['paint'],
    must: [cond.facing(0)],
    want: [cond.roofKinds(3, 2)],
    dream: cond.wallIs(2),
    recipe: balconyRecipe(0),
  },
  lan: {
    look: { body: '#4f86c6', hair: '#e8e2d6', hat: 'cap', tint: '#3f6fb0' },
    home: 'ground',
    hue: true,
    needs: ['paint'],
    must: [cond.water(2, 's.lan.water')],
    want: [cond.roofNear(4, 2)],
    dream: cond.roofIs(0),
    recipe: (x, z) => [[['room', x, z]]],
  },
  mei: {
    look: { body: '#d98a9a', hair: '#ece8de', style: 'bun' },
    home: 'room',
    calm: true,
    hue: true,
    needs: ['paint'],
    must: [cond.quiet(2)],
    want: [cond.trees(1, 2)],
    dream: cond.wallIs(1),
    recipe: (x, z) => [[['room', x, z]]],
  },
  zi: {
    look: { body: '#9a7fc8', hair: '#3b3350', style: 'short' },
    home: 'room',
    hue: true,
    needs: ['paint'],
    must: [cond.topFloor()],
    want: [cond.roofUnlike()],
    dream: cond.roofIs(5),
    recipe: (x, z) => [[['room', x, z]]],
  },
  // ---- 和路有关的居民：看的不是"旁边有没有"，而是"顺着路走不走得到" ----
  wan: {
    look: { body: '#b7a58a', hair: '#ece8de', style: 'bun' },
    home: 'ground',
    calm: true,
    lone: true,
    must: [cond.deadEnd()],
    want: [cond.quiet(2), cond.trees(1, 2)],
    dream: cond.near('orchard', 2),
    recipe: roadRecipe,
  },
  xin: {
    look: { body: '#5aa06f', hair: '#3b2f2a', hat: 'cap', tint: '#2f6f4a' },
    home: 'room',
    needs: ['shop', 'well'],
    must: [cond.road()],
    want: [cond.linked('shop', 'n.xin.shop'), cond.linked('well', 'n.xin.well')],
    dream: cond.linked('dock'),
    recipe: roadRecipe,
  },
  qiao: {
    look: { body: '#c98f5a', hair: '#4a3a2c', hat: 'straw', tint: '#d9503f' },
    home: 'ground',
    needs: ['bridge', 'dock'],
    must: [cond.road()],
    want: [cond.linked('dock', 'n.qiao.dock'), cond.near('bridge', 2, 'n.qiao.bridge')],
    dream: cond.water(1),
    recipe: roadRecipe,
  },
  // ---- 新组件带来的居民 ----
  guo: {
    look: { body: '#d9694f', hair: '#6b4a3a', hat: 'straw', tint: '#6f9a5a' },
    home: 'ground',
    needs: ['orchard', 'well'],
    must: [cond.beside('orchard', 1, 'n.guo.one')],
    want: [cond.beside('orchard', 2, 'n.guo.two'), cond.near('well', 2, 'n.guo.well')],
    dream: cond.near('market', 3),
    recipe: (x, z) => around(x, z, (ox, oz) => [['room', x, z], ['orchard', ox, oz]]),
  },
  juan: {
    look: { body: '#7d8fb3', hair: '#5a4038', style: 'bun' },
    home: 'overLibrary',
    calm: true,
    needs: ['library', 'lamp'],
    must: [],
    want: [cond.quiet(2), cond.lamp(2)],
    dream: cond.near('pavilion', 3),
    recipe: (x, z) => [[['library', x, z], ['room', x, z]]],
  },
  wang: {
    look: { body: '#e6a0c0', hair: '#4a4060', style: 'bun' },
    home: 'balcony',
    perchAt: [0.2, 0.45],
    needs: ['fountain', 'lamp'],
    must: [cond.faces('fountain', 3, 'n.wang.fountain')],
    want: [cond.minLevel(2, 's.wang.high', 'c.minLevel.balcony'), cond.lamp(2)],
    dream: cond.near('clock', 4),
    recipe: (x, z) =>
      [0, 1, 2, 3].map((d) => [
        ['room', x, z],
        ['room', x, z],
        ['balcony', x, z, { level: 1, dir: d }],
        ['fountain', x + DIRS[d].x, z + DIRS[d].z],
      ]),
  },
  lu: {
    look: { body: '#f0b7a0', hair: '#7a5236', style: 'short' },
    home: 'terrace',
    peak: true,
    needs: ['terrace'],
    must: [],
    want: [cond.tallest(2, 's.lu.tallest'), cond.gardens(1)],
    dream: cond.near('fountain', 3),
    recipe: (x, z) => [[['room', x, z], ['terrace', x, z]]],
  },
  ting: {
    look: { body: '#4f9fb0', hair: '#2f3a4a', hat: 'straw', tint: '#f4efe2' },
    home: 'stilt',
    needs: ['stilt', 'dock'],
    must: [],
    want: [cond.waterSides(3), cond.dock(2)],
    dream: cond.near('lighthouse', 4),
    recipe: (x, z) => around(x, z, (sx, sz) => [['stilt', sx, sz]]),
  },
  zhong: {
    look: { body: '#8c7a5a', hair: '#e8e2d6', hat: 'cap', tint: '#6f5a40' },
    home: 'ground',
    needs: ['clock', 'lamp'],
    must: [cond.near('clock', 1, 'n.zhong.clock')],
    want: [cond.road(), cond.lamp(2)],
    dream: cond.linked('market'),
    recipe: (x, z) => [[['room', x, z]], ...around(x, z, (cx, cz) => [['room', x, z], ['clock', cx, cz]])],
  },
};
// 几位老人：同一句通用的话，有的语言要换成老人的口气（文字表里键名带 @old、@gran 的那几句）
const VOICES = { mo: 'old', song: 'old', shu: 'old', yubo: 'old', lan: 'old', deng: 'old', wan: 'old', zhong: 'old', jing: 'gran' };
for (const [id, a] of Object.entries(ARCHETYPES)) {
  a.id = id;
  a.voice = VOICES[id] || '';
  if (!a.needs) a.needs = [];
  for (const k of ['name', 'wish', 'ask', 'almost', 'happy', 'title', 'bio']) {
    Object.defineProperty(a, k, { get: () => t(`res.${id}.${k}`), enumerable: true });
  }
}

// 现在请得来的居民：需要的模块都解锁了，而且还没上岛
export function eligibleIds(unlocked, present) {
  return Object.keys(ARCHETYPES).filter((id) => !present.includes(id) && ARCHETYPES[id].needs.every((m) => unlocked.has(m)));
}

// ---------- 新想法 ----------
// 住得满意的人过一阵会冒出一个新想法。大多是“想和某个人怎么住”，要把两家的位置放在一起想：
//   { k: 'across', id }       隔一条路对门
//   { k: 'share', id, type }  合用一样东西（花园、水井……），要夹在两家中间
//   { k: 'walk', id }         从家门口顺着路走得到他家
//   { k: 'face', id }         阳台对着阳台
//   { k: 'stack', id }        住同一栋楼
//   { k: 'friend', id }       住得近一点
//   { k: 'avoid', id }        住得远一点
// 也有只关自己的：
//   { k: 'yard' }             住在一个院子边上（院子见 world.js 的 yardAt）
//   { k: 'near', type, r }    离某样东西近一点
//   { k: 'wall', c }          把自己家的墙刷成第 c 种颜色
// 实现过一次就算数，之后怎么改动都不收回

const FRIEND_R = 3; // 想住得近：两家相隔不超过几格
const AVOID_R = 4; // 想住得远：两家至少隔开几格
const FACE_R = 5; // 阳台对阳台：中间最多空几格
const SHARED = ['garden', 'well', 'pavilion', 'fountain']; // 陆地上的两家能合用的东西；水上小屋只合用码头

const allOf = (s) => [...s.must, ...s.want];
const asks = (s, k) => allOf(s).some((c) => c[k]);
// 必须朝哪边开阳台；没有讲究的是 undefined
const dirOf = (spec) => spec.must.map((c) => c.dir).find((d) => d !== undefined);
// 一位要晒太阳（两格内没有三层楼），另一位自己的房子就得三层以上：这两家住不到一起
const shades = (a, b) => (a.sun && asks(b, 'high')) || (b.sun && asks(a, 'high'));
// 两家住一栋楼，房子四面各要占几面，加起来不能超过四面
const faces4 = (a, b) => {
  const most = (s) => Math.max(0, ...allOf(s).map((c) => c.sides || 0));
  const either = (k) => (asks(a, k) || asks(b, k) ? 1 : 0);
  return most(a) + most(b) + either('door') + either('wall') <= 4;
};
// 在一栋楼里要占哪儿：'base' 底层（或者开着铺子的二楼）、'top' 最顶上、'' 哪层都行。两个人要占同一处就住不到一栋楼里
const berth = (s) => {
  if (s.home === 'ground' || s.home.startsWith('over')) return 'base';
  return s.home === 'terrace' || asks(s, 'top') ? 'top' : '';
};

// 和另一位居民有关的几种。fits：这两位的性子和住处做不做得到；met：两家这样住，算不算成了
const PAIR = {
  across: {
    fits: (a, b) => a.home !== 'stilt' && b.home !== 'stilt' && !a.lone && !b.lone && !shades(a, b),
    met: (w, h, o) => {
      const dx = o.x - h.x;
      const dz = o.z - h.z;
      return (!dx || !dz) && Math.abs(dx + dz) === 2 && isPath(w.cell(h.x + dx / 2, h.z + dz / 2));
    },
  },
  share: {
    fits: (a, b, type) => !a.lone && !b.lone && !shades(a, b) && (a.home === 'stilt' || b.home === 'stilt' ? type === 'dock' : SHARED.includes(type)),
    met: (w, h, o, type) =>
      DIRS.some((d) => {
        const x = h.x + d.x;
        const z = h.z + d.z;
        const c = w.cell(x, z);
        return !!c && has(type)(c) && Math.abs(x - o.x) + Math.abs(z - o.z) === 1;
      }),
  },
  walk: {
    fits: () => true,
    met: (w, h, o) => (h.x === o.x && h.z === o.z) || roadReach(w, h.x, h.z, (c) => c === w.cell(o.x, o.z)),
  },
  face: {
    fits: (a, b) => {
      if (a.home !== 'balcony' || b.home !== 'balcony') return false;
      const p = dirOf(a);
      const q = dirOf(b);
      return p === undefined || q === undefined || (p + 2) % 4 === q;
    },
    met: (w, h, o) => {
      if (h.dir === undefined || o.dir === undefined || h.level !== o.level || (h.dir + 2) % 4 !== o.dir) return false;
      const d = DIRS[h.dir];
      for (let k = 1; k <= FACE_R + 1; k++) {
        const x = h.x + d.x * k;
        const z = h.z + d.z * k;
        if (x === o.x && z === o.z) return k > 1;
        const c = w.cell(x, z);
        if (!c || w.heightOf(c) > h.level) return false;
      }
      return false;
    },
  },
  stack: {
    fits: (a, b) => {
      const solo = (s) => s.lone || s.home === 'stilt' || s.home === 'tower';
      if (solo(a) || solo(b) || (berth(a) && berth(a) === berth(b))) return false;
      // 上面加了露台，这栋楼至少三层
      const roofed = (a.sun && b.home === 'terrace') || (b.sun && a.home === 'terrace');
      return !roofed && !shades(a, b) && faces4(a, b);
    },
    met: (w, h, o) => h.x === o.x && h.z === o.z,
  },
  friend: { fits: () => true, met: (w, h, o) => cheb(h, o) <= FRIEND_R },
};
// 冒出哪一种的分量。眼下想不出来的种类不算在内
const WEIGHT = { face: 26, across: 20, share: 20, stack: 14, walk: 12, avoid: 12, yard: 12, wall: 10, near: 10, friend: 6 };
// 这几种要把几家的位置一起排。岛小、人少的头两级先不想
const HARD = ['face', 'across', 'stack', 'yard'];

// 可能冒出来的"想离某样东西近一点"
const NEAR_POOL = [
  { type: 'garden', r: 1 },
  { type: 'tree', r: 1 },
  { type: 'lamp', r: 2 },
  { type: 'well', r: 2 },
  { type: 'field', r: 2 },
  { type: 'pavilion', r: 2 },
  { type: 'dock', r: 3 },
  { type: 'fountain', r: 3 },
  { type: 'greenhouse', r: 3 },
  { type: 'windmill', r: 3 },
  { type: 'shop', r: 3, noisy: true },
  { type: 'market', r: 3, noisy: true },
  { type: 'lighthouse', r: 4, tall: true },
  { type: 'bridge', r: 2 },
  { type: 'orchard', r: 2 },
  { type: 'library', r: 3 },
  { type: 'clock', r: 4 },
];

// 两位居民的愿望会不会互相打架：一个怕吵一个带来吵闹，或者一个要住高楼、另一个怕被高楼挡住
function clash(a, b) {
  return (
    (a.calm && b.loud) || (a.loud && b.calm) || (a.sun && b.tall) || (a.tall && b.sun) || (a.peak && b.tall) || (a.tall && b.peak)
  );
}

// 这位居民的新想法是不是和自己或对方的愿望冲突（旧存档里可能有，读档时去掉重想）
export function bonusConflicts(roster, r) {
  const b = r.bonus;
  if (!b) return false;
  if (b.k === 'wall') return !PAINTS.includes(b.c) || !!r.spec.hue;
  if (b.k === 'near') {
    const o = NEAR_POOL.find((n) => n.type === b.type);
    return !o || (o.noisy && !!r.spec.calm) || (o.tall && !!(r.spec.sun || r.spec.peak));
  }
  if (b.k === 'yard') return !likesYard(r.spec);
  const other = roster.find((x) => x.spec.id === b.id);
  if (b.k === 'avoid') return !other;
  return !PAIR[b.k] || !other || clash(r.spec, other.spec) || !PAIR[b.k].fits(r.spec, other.spec, b.type);
}

// 住在院子边上合不合他的性子：怕吵的、要独门独户的、住水上和塔上的都不会这么想
const likesYard = (s) => !s.calm && !s.lone && s.home !== 'stilt' && s.home !== 'tower';

// h：他自己的住处；homes：所有人的住处
function bonusMet(w, b, h, homes) {
  if (b.k === 'near') return countNear(w, h.x, h.z, b.r, has(b.type)) > 0;
  if (b.k === 'wall') {
    const blk = blockAt(w, h);
    return !!blk && blk.t === 'room' && blk.c === b.c;
  }
  if (b.k === 'yard') return DIRS.some((d) => w.yardAt(h.x + d.x, h.z + d.z));
  const other = homes.get(b.id);
  if (b.k === 'avoid') return !!other && cheb(h, other) >= AVOID_R; // 把对方的家拆了不算
  return !!other && !!PAIR[b.k] && PAIR[b.k].met(w, h, other, b.type);
}

// 卡片上的话、冒出想法时说的话、实现时说的话
export function bonusInfo(b) {
  const name = b.id ? (ARCHETYPES[b.id] ? ARCHETYPES[b.id].name : t('neighbor')) : '';
  const args = {
    near: [b.type, b.r],
    wall: [b.c],
    yard: [],
    share: [name, b.type],
    friend: [name, FRIEND_R],
    avoid: [name, AVOID_R],
    face: [name, FACE_R],
  }[b.k] || [name];
  return { text: t(`bonus.${b.k}.text`, ...args), say: t(`bonus.${b.k}.say`, ...args), doneSay: t(`bonus.${b.k}.done`, ...args) };
}

// 新想法怎么补（写法见 HOWTO）。o：想法里提到的那个人住哪儿。要两家一起挪、或者往上盖的几种说不上来
const SHIFT = () => () => ({ exact: true }); // 只能靠自己搬家的：搬过去什么都不丢、也不碍着别人，才叫他搬
const BONUS_HOWTO = {
  friend: SHIFT,
  avoid: SHIFT,
  yard: SHIFT,
  across: SHIFT,
  near: (b) => put(b.type, zone(b.r)),
  wall: (b) => (w, h) => ({ tool: `wall${b.c}`, walls: [h] }),
  // 两家中间：空着就放在那儿，占着就先挪开；两家隔得远，就先在对方旁边放一个，再搬过去
  share: (b, o) => (w, h) => {
    const mid = (p) => beside4(p).filter((q) => Math.abs(q.x - o.x) + Math.abs(q.z - o.z) === 1);
    const plan = put(b.type, mid)(w, h);
    if (plan.tool) return plan;
    const block = clear(mid, (c) => c.g)(w, h);
    if (block.bad.length) return { ...block, any: true };
    const got = beside4(o).some((p) => w.cell(p.x, p.z) && has(b.type)(w.cell(p.x, p.z)));
    return got ? {} : { want: b.type, at: beside4(o) }; // 对方旁边有了：搬过去就行。没有：先放在他旁边，再搬过去
  },
  walk: (b, o) => (w, h) => {
    const door = (c) => c === w.cell(o.x, o.z);
    return { ...route(w, h, door), again: (dear) => route(w, h, door, false, dear), around: (dear) => route(w, h, door, true, dear) };
  },
};

const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];

// 给第 i 位居民想一个现在还没实现、以前也没想过的新想法；实在想不出来就返回 null
export function makeBonus(w, roster, results, i, unlocked) {
  const me = roster[i].spec;
  const home = results[i].home;
  if (!home) return null;
  const homes = new Map();
  results.forEach((r) => r.home && homes.set(r.id, r.home));
  const past = roster[i].past || [];
  const pool = {}; // 种类 → 能想的
  const add = (b) => {
    if (past.some((p) => p.k === b.k && p.id === b.id && p.type === b.type && p.c === b.c)) return;
    if (!bonusMet(w, b, home, homes)) (pool[b.k] = pool[b.k] || []).push(b);
  };

  // 想和谁怎么住：从住得近的几位里挑。对方正惦记着我的不挑，免得两个人的想法拧着
  const others = [];
  results.forEach((r, j) => {
    if (j === i || !r.home) return;
    const o = roster[j];
    if (o.bonus && !o.done && o.bonus.id === me.id) return;
    others.push({ spec: o.spec, d: cheb(home, r.home) });
  });
  others.sort((a, b) => a.d - b.d);
  for (const k of Object.keys(PAIR)) {
    const list = others.filter((o) => !clash(me, o.spec) && (k !== 'friend' || o.d > FRIEND_R));
    for (const o of list) {
      if ((pool[k] || []).length >= 5) break;
      const types = k !== 'share' ? [undefined] : ['dock', ...SHARED].filter((y) => unlocked.has(y));
      const ok = types.filter((y) => PAIR[k].fits(me, o.spec, y));
      if (ok.length) add(k === 'share' ? { k, id: o.spec.id, type: pickOne(ok) } : { k, id: o.spec.id });
    }
  }
  if (me.calm) for (const o of others) if (o.spec.loud && o.d < AVOID_R - 1) add({ k: 'avoid', id: o.spec.id });
  if (likesYard(me)) add({ k: 'yard' });
  for (const o of NEAR_POOL) {
    if (unlocked.has(o.type) && !(o.noisy && me.calm) && !(o.tall && (me.sun || me.peak))) add({ k: 'near', type: o.type, r: o.r });
  }
  // 想给自己家的墙换个颜色：粉刷解锁以后才会有，对颜色另有主意的居民不会想这个
  const mine = blockAt(w, home);
  if (unlocked.has('paint') && !me.hue && mine && mine.t === 'room') {
    const c = pickOne(PAINTS.filter((v) => v !== mine.c && v !== WALL_DEFAULT));
    add({ k: 'wall', c });
  }

  // 全岛头一个新想法挑最简单的，让玩家先认识这是什么
  if (pool.near && roster.every((r) => !r.bonus && !(r.past || []).length)) return pickOne(pool.near);
  const early = !unlocked.has('dock');
  const kinds = Object.keys(pool).filter((k) => !early || !HARD.includes(k));
  let roll = Math.random() * kinds.reduce((s, k) => s + WEIGHT[k], 0);
  for (const k of kinds) {
    roll -= WEIGHT[k];
    if (roll < 0) return pickOne(pool[k]);
  }
  return null;
}

// ---------- 评估 ----------

// 每一档的分值是递减的：让更多人住下，比让一个人更满意要紧
const TIER_SCORE = [0, 1000, 1400, 1600];
const BONUS_SCORE = 60;

// 住着的地方不会因为别人搬来而变差：能让他保持现在这一档（或更好）的住处都加上这个分。
// 要压得过全岛其他人的得分加起来（每人最多一千七百左右），才能保证宁可新来的人先等着，也不把已经满意的人挤走
const KEEP_SCORE = 1e5;
const STAY_SCORE = 10; // 同等条件下不搬家

// 一位居民在岛上所有"必须条件都满足"的住处，以及差一点的那些。
// score 只算愿望本身；新想法、保持现状这些加分在分房的时候再加。skip：这些住处不看
function candidates(w, spec, skip = null) {
  const ok = new Map();
  let partial = null;
  let eye = null; // 差得最少的那间房子：还没住下的人眼下看中的
  let later = 0; // 住进那间以后还会缺几样
  const wants = (h) => spec.want.filter((c) => !c.test(w, h));
  HOMES[spec.home](w, (h) => {
    if (skip && skip.has(keyOf(h))) return;
    const failMust = spec.must.filter((c) => !c.test(w, h));
    if (failMust.length) {
      const less = failMust.length - (partial ? partial.length : Infinity);
      if (less > 0 || (!less && !skip)) return; // 只有替没住处的人挑（带 skip）才细比，别的时候用不着
      const more = skip ? wants(h).length : 0;
      if (!less && more >= later) return;
      partial = failMust;
      eye = h;
      later = more;
      return;
    }
    const failWant = wants(h);
    let tier = failWant.length ? 1 : 2;
    if (tier === 2 && spec.dream.test(w, h)) tier = 3;
    const score = TIER_SCORE[tier] + (spec.want.length - failWant.length) * 20 + h.level;
    const k = keyOf(h);
    const cur = ok.get(k);
    if (!cur || score > cur.score) ok.set(k, { h, k, tier, score, failWant });
  });
  return { ok, partial, eye };
}

// 匈牙利算法：cost[i][j] 是第 i 位居民住第 j 处的代价，返回总代价最小的分配
function assign(cost) {
  const n = cost.length;
  const m = cost[0].length;
  const u = new Array(n + 1).fill(0);
  const v = new Array(m + 1).fill(0);
  const p = new Array(m + 1).fill(0);
  const way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(Infinity);
    const used = new Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const out = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
  return out;
}

// taken：已经有人住的住处。lead：岛上有没有他能考虑的空房子（不论还差什么）。full：他那种住处岛上有，只是都住着人，得再盖一处
function describe(w, spec, pick, cand, taken) {
  const out = { id: spec.id, tier: 0, home: null, key: null, spot: null, bonus: null, lead: false, eye: null };
  if (!pick) {
    // 还差什么，只看空着的房子：拿别人住着的房子来说，玩家照着做了也没用
    const { partial: free, eye } = candidates(w, spec, taken);
    out.eye = eye;
    if (free) {
      out.lead = true;
      out.need = free.map((c) => c.need);
      out.text = free[0].say;
      return out;
    }
    // 没有空着的，得另盖一处。岛上盖过他那种住处的，把要满足的几条都写上：只说“有人住了”，玩家连盖三间也不知道差在楼层
    const kind = t(`home.${spec.home}`);
    const full = cand.ok.size ? 'need.taken' : cand.partial ? 'need.more' : '';
    out.full = !!full;
    out.need = full ? [t(full), ...(spec.must.length ? spec.must.map((c) => c.need) : [kind])] : [kind];
    out.text = spec.ask;
    return out;
  }
  out.lead = true;
  out.tier = pick.tier;
  out.home = pick.h;
  out.key = pick.k;
  if (spec.tends) out.spot = adjacent(w, pick.h.x, pick.h.z, spec.tends)[0] || null;
  if (pick.tier === 1) {
    out.need = pick.failWant.map((c) => c.need);
    out.text = pick.failWant[0].say;
  } else if (pick.tier === 2) {
    out.need = [spec.almost]; // 这句话里藏着还差什么的线索，写在卡片上，不只在气泡里闪几秒
    out.text = spec.almost;
  } else {
    out.need = [t('need.happy')];
    out.text = spec.happy;
  }
  return out;
}

const SITE_TRY = 16; // 叫人住到空房里时最多试这么多间；另盖一处时最多寻这么多次路
const LAND_TRY = 80; // 另盖一处时最多看这么多块地：想挨着水、挨着桥的，合适的地方往往离得远
const WALL_TRY = 160; // 要装阳台的，一块地有四面墙，最多看这么多面
const MOVE_TRY = 20; // 叫人搬家时最多试这么多块空地
const MOVE_HINTS = 8; // 最多标出这么多块

// 已经满意的第 i 位，离惊喜差的那一样眼下能放哪儿（碍着别人的不算）。只用来挑请谁开口：
// 惊喜靠什么是留给玩家猜的，线索在他的话里，不标地方、也不亮按钮
export function dreamFor(w, roster, results, i) {
  const { dream } = roster[i].spec;
  const { home, tier } = results[i];
  const p = tier === 2 && dream.how ? dream.how(w, home, vacancy(results, i)) : {};
  return { put: [], walls: [], roofs: [], goal: [], ...(p.goal ? {} : tolls(w, roster, results, i).kind(p)) };
}

// 第 i 位居民还缺的那一样该怎么补：{ tool, put, walls, roofs, goal, bad, say, tell, room }，写法见 HOWTO。
// say 是岛上标着地方时他说的话，tell 是不标的时候说的（没有红框、没有亮着的格子可指）；room：他说的“那边有间空房”是哪间。
// 只说一件事。没有能考虑的房子时，只说得出该盖什么
export function planFor(w, roster, results, i) {
  // say 用他自己的口气
  return inVoice(roster[i].spec.voice, () => {
    const p = plan(w, roster, results, i);
    // 一路架桥过去的，只标眼下放得下的：隔着水的那几格，要等前一座架好了才行
    if (p.tool === 'bridge') p.put = p.put.filter((q) => w.check('bridge', q.x, q.z).ok);
    const { home, eye } = results[i];
    const way = wayOf(p, home);
    if (!way) return { ...p, tell: p.say };
    // 话里提到的是哪样东西；还没住下的人没有“我家”，说的是空着的那间；碍事的一共几样（全得挪开才行的）。
    // 想搬去空房的，卡片上列的是他现在这间缺的，对不上：话里说清那间先缺哪一条、一共缺几条
    const name = way === 'first' || way === 'another' ? p.tool : inWay(w, p.bad, home || eye);
    const args = way === 'vacant' ? [p.lack[0], p.lack.length] : [name, !!home, p.each ? p.bad.length : 1];
    return { ...p, say: t(`say.${way}`, ...args), tell: t(`tell.${way}`, ...args) };
  });
}

// 办法不是照他原来那句话去补一样东西（得先挪开什么、搬家、住到别处去，路通往的地方还没盖）：是哪一种，'' 就照原来的话说。
// 他嘴上也得这么说，不然他说“花园再添一块吧”，亮的却是搬动，玩家会一直找地方放花园
function wayOf({ tool, put, walls, roofs, bad, why }, home) {
  const own = home && bad.some((q) => q.x === home.x && q.z === home.z); // 碍事的是他自己住的这栋，不叫人拆
  if (tool === 'move' && put.length) return bad.length && !own ? 'either' : 'move';
  return bad.length && !own && !put.length && !walls.length && !roofs.length ? 'clear' : why;
}

// 碍事的是哪样东西：好几样的，说离他家最近的
function inWay(w, bad, h) {
  if (!bad.length) return '';
  const near = h ? bad.reduce((a, b) => (cheb(b, h) < cheb(a, h) ? b : a)) : bad[0];
  const { s, g } = w.cell(near.x, near.z);
  return s.length ? s[0].t : g ? g.t : '';
}

function plan(w, roster, results, i) {
  const out = { tool: '', put: [], walls: [], roofs: [], goal: [], bad: [], say: '', why: '', room: null };
  const { spec, bonus } = roster[i];
  const res = results[i];
  const h = res.home || res.eye;
  const toll = tolls(w, roster, results, i);
  if (!h) return { ...out, ...firstHome(w, spec, results, i, toll) };
  const extra = res.tier >= 2; // 已经满意了，说的是新想法
  let lack; // 还缺的条件
  let keep; // 搬家也不能丢的条件
  if (extra) {
    const make = res.bonus && !res.bonus.done && BONUS_HOWTO[bonus.k];
    const homes = new Map(results.filter((r) => r.home).map((r) => [r.id, r.home]));
    if (!make || (bonus.id && !homes.has(bonus.id))) return out;
    lack = [{ how: make(bonus, homes.get(bonus.id)), test: (v, at) => bonusMet(v, bonus, at, homes) }];
    keep = spec.must.concat(spec.want, res.tier > 2 ? spec.dream : [], lack);
  } else {
    keep = res.home ? spec.must.concat(spec.want) : spec.must;
    lack = keep.filter((c) => !c.test(w, h));
  }
  // 换到那一间、那面墙去住行不行：没有别人住着，自己必需的条件也都还在
  const empty = vacancy(results, i);
  // 还没住下、看中了一间的：住进去以后还想要的，在那儿要是怎么都凑不齐，别处又凑得齐，一开始就说别处。
  // 不然照着补了两三样，刚住下就说“这儿凑不齐了”，前面的白放
  if (!res.home && !roomFor(w, h, spec.want, empty, toll)) {
    const other = elsewhere(w, spec, results, i, h, spec.must.concat(spec.want), toll);
    if (other) return { ...out, ...other };
  }
  const free = (x, z, level, dir) => empty(x, z, level) && (dir === undefined || !res.home || spec.must.every((c) => c.test(w, { x, z, level, dir })));
  // q 是不是给他备着的：旁边有间空房，只差一两样他就能搬过去，q 正是那间已经有了的（刚照提示放下的水井，不能又叫人拆掉）
  const ready = (q) => {
    const v = w.clone();
    if (!v.remove(q.x, q.z)) return false;
    let yes = false;
    HOMES[spec.home](w, (at) => {
      if (yes || !free(at.x, at.z, at.level) || !v.cell(at.x, at.z).s[at.level]) return;
      yes = keep.filter((c) => !c.test(w, at)).length <= lack.length && keep.some((c) => c.test(w, at) && !c.test(v, at));
    });
    return yes;
  };
  // 拆了 q，他自己眼下满足着的会不会少一样
  const spoils = (q) => {
    const v = w.clone();
    return !!v.remove(q.x, q.z) && keep.some((c) => c.test(w, h) && !c.test(v, h));
  };
  let m = null;
  // 下面这些都不太好，实在没有别的办法才说
  let hard = null; // 搬过去以后还得再费一番功夫
  let rude = null; // 要连累别人，或者地方不够
  let only = null; // 说不出办法，只知道什么碍着他
  let wish = null; // 指不出地方，只知道该拿哪样
  // 这一格铺了路（水上是桥）会不会碍着别人。找路时同一格会问到好几次，记下来
  const asked = new Map();
  const dear = (q) => {
    const k = q.z * SIZE + q.x;
    if (!asked.has(k)) asked.set(k, toll.build(w.cell(q.x, q.z).water ? 'bridge' : 'road', q));
    return asked.get(k);
  };
  // 一次只说一条：按条件的先后，头一条说得出办法的。say 是这一条的话，让他嘴上说的和标出来的是同一件事
  for (const c of lack) {
    let how = c.how ? c.how(w, h, free) : {};
    if (how.again && (how.put || []).some(dear)) how = { ...how, ...how.again(dear) }; // 这么铺会碍着别人：换一条绕得开的
    const { bad = [], want, n, at, any, short, few, again, around, another, exact, ...p } = how;
    const one = { ...out, bad, each: !any, say: how.say || c.say || '' };
    // 路被挡住了，挡着的又有人在乎（或者铺过去会碍着别人）：什么都不拆、绕过去；绕得太远，就在附近另放一个他要去的地方
    const all = around ? bad.concat(p.put || []) : []; // 一条路上要挪的、要铺的
    const cared = bad.some((q) => toll.remove(q) || spoils(q)) || (bad.length > 0 && toll.path(all));
    if (around && (cared || toll.path(all))) {
      const way = around(dear);
      const harm = !!way.tool && toll.path(way.put);
      const far = !way.tool || way.put.length > DETOUR || harm;
      const more = far && another && another((type, q) => !toll.build(type, q), dear);
      if (more && more.put.length) return { ...out, ...more, why: 'another' };
      if (way.tool && !(harm && extra)) return { ...one, ...way, goal: p.goal || [] };
      if (extra) continue; // 新想法只是锦上添花，不值得叫人拆掉有人在乎的东西，也别叫他白铺半截路
    }
    if (p.tool) {
      const mild = toll.kind(p);
      const cut = (q) => ({ ...one, ...q, put: p.goal ? q.put : (q.put || []).slice(0, few) });
      if (!short && (spotted(mild) || !spotted(p))) return cut(mild);
      // 怎么放都会连累别人。新想法只是锦上添花，犯不着：只说该拿哪样，放哪儿、要不要放，玩家自己掂量
      if (extra) wish = wish || { ...one, bad: [], tool: p.tool };
      else rude = rude || cut(p);
    }
    // 挪开一样就行的，有谁也不在乎的（比如一棵野树）就只标它，用不着搬家
    const idle = any ? bad.filter((q) => !toll.remove(q) && !ready(q)) : [];
    if (idle.length) return { ...one, ...p, bad: idle };
    if (bad.length && !(cared && extra)) only = only || one;
    if (!w.cell(h.x, h.z).s.length) continue; // 房子刚拆掉，还没重新分房
    // 补什么都没用：有东西碍着他，或者地方不对（想挨着水边，或者四周放不下了）。标出搬过去就合适的空地，先说近的。
    // 有东西碍着的，两条路都给玩家看：红的是碍事的，亮的是他自己可以搬去哪儿。碍事的搬走了，可能别人又不满意
    m = m || mover(w, h, toll.others());
    const near = [];
    for (let j = 0; j < m.free.length && near.length < MOVE_TRY; j++) if (!m.missing(m.free[j], [c])) near.push(m.free[j]);
    // 搬了以后连累别人的、丢了自己必需的条件的，不标。自己别的条件又不满足了的，有更好的就不标它
    const kind = near.filter((to) => !m.hurts(to) && !(res.home && m.missing(to, spec.must)));
    const better = kind.filter((to) => m.missing(to, keep) < lack.length);
    const spots = (better.length || bad.length || exact ? better : kind.filter((to) => m.settles(to, keep, empty, doable))).slice(0, MOVE_HINTS).filter(m.legal);
    // 有搬家、换一处这样的办法时，别人在乎的、他自己住着的这栋就不标红：红框看着像在叫人拆，拆了别人要不高兴
    const red = cared || bad.some((q) => q.x === h.x && q.z === h.z) ? [] : bad;
    if (spots.length) return { ...one, tool: 'move', put: spots, bad: red };
    if (!hard && !bad.length && !exact) {
      const late = kind.filter((to) => m.settles(to, keep, empty, hopeful)).slice(0, MOVE_HINTS).filter(m.legal);
      if (late.length) hard = { ...one, tool: 'move', put: late };
    }
    // 搬也不行（比如他住一层，嫌高的正是自己住的这栋）：换一间住。只是路上有东西挡着的，挪开就行，不用换；除非挡着的也有人在乎
    const stay = p.goal && !cared;
    const other = !stay && !extra ? elsewhere(w, spec, results, i, h, keep, toll) : null;
    if (other) return { ...one, ...other, bad: red }; // why 换成“搬去那边”，不然他说着花园、亮的却是那边缺的水井
    // 岛上哪儿都不合适：先在旁边还住得下人的地方盖一个他想要的，下一步再搬过去
    if (want) wish = wish || { ...one, tool: want };
    if (!want || n > 1 || bad.length || hard) continue;
    // 盖好以后他得真搬得过去，也不连累别人：同住一栋的多了就搬不动，那样标出来只会叫人一个接一个白盖。
    // 搬过去以后缺的也得补得上，不然盖完这样就没下文了
    const roomy = (q) => beside4(q).some((n) => m.free.some((f) => f.x === n.x && f.z === n.z));
    const follow = (q) => {
      const v = w.clone();
      v.apply(want, q.x, q.z);
      const go = mover(v, h, toll.others());
      const settled = (to) => go.missing(to, keep) < lack.length || go.settles(to, keep, empty, hopeful);
      const ok = (to) => cheb(to, q) <= ANOTHER_R && !go.missing(to, [c]) && !go.hurts(to) && !(res.home && go.missing(to, spec.must)) && go.legal(to) && settled(to);
      return go.free.some(ok);
    };
    const sites = [];
    const near4 = (x, z) => !at || at.some((q) => q.x === x && q.z === z);
    scan(w, (cell, x, z) => near4(x, z) && w.check(want, x, z).ok && roomy({ x, z }) && !toll.build(want, { x, z }) && sites.push({ x, z }));
    sites.sort((p1, p2) => cheb(p1, h) - cheb(p2, h));
    const good = sites.slice(0, 10).filter(follow).slice(0, 6);
    if (good.length) return { ...one, tool: want, put: good };
  }
  return hard || rude || only || wish || out;
}

// list 里还缺的，在 h 那儿补不补得上：有东西要放、放了不碍着别人；或者只是有谁也不在乎的东西挡着，挪开就行。
// 要寻路的不看：路多半总有办法通，算起来又慢
function roomFor(w, h, list, free, toll) {
  return list.every((c) => {
    if (c.slow || c.test(w, h)) return true;
    const p = c.how ? c.how(w, h, free) : {};
    return doable(p) ? !spotted(p) || spotted(toll.kind(p)) : !!p.bad && p.bad.length > 0 && !p.bad.some((q) => toll.remove(q));
  });
}

// 那一间有没有别人住着：有主的房间，再装阳台也轮不到第 i 位去住
function vacancy(results, i = -1) {
  const taken = new Set(results.filter((r, j) => j !== i && r.home).map((r) => keyOf(r.home)));
  return (x, z, level) => !taken.has(keyOf({ x, z, level }));
}

// 岛上还没有他能考虑的房子：先拿哪样模块；放哪儿有讲究的（朝哪边的墙、盖在什么上面），把地方也标出来
function firstHome(w, spec, results, i, toll) {
  const tool = HOME_TOOL[spec.home](w);
  const mid = { x: SIZE / 2, z: SIZE / 2, level: 1 };
  // 标出盖好（装好）以后他缺的都补得上、也不碍着别人的地方。连住下以后还想要的也凑得齐的先说，没有才只顾眼前
  const site = elsewhere(w, spec, results, i, mid, spec.must.concat(spec.want), toll) || elsewhere(w, spec, results, i, mid, spec.must, toll);
  if (site) return { ...site, why: '', room: null }; // 他还没有住处，照原来的话说
  if (spec.home === 'balcony') {
    // 装在没人住的房间上，免得动到别人家
    const free = vacancy(results);
    const want = dirOf(spec);
    const walls = nearWall(w, mid, (level, dir, x, z) => (want === undefined || dir === want) && free(x, z, level));
    if (walls.length) return { tool: 'balcony', walls };
    // 只有平房，或者能装的墙都有主了：再往上叠一层，叠好以后那面墙得露在外面。矮的先说，叠了会碍着别人的放最后
    const grow = [];
    scan(w, (c, x, z) => {
      const n = c.s.length;
      const open = (d) => !w.cell(x + DIRS[d].x, z + DIRS[d].z) || w.heightOf(w.cell(x + DIRS[d].x, z + DIRS[d].z)) <= n;
      if (n && w.check('room', x, z).ok && (want === undefined ? [0, 1, 2, 3].some(open) : open(want))) grow.push({ x, z, n: n + (toll.build('room', { x, z }) ? SIZE : 0) });
    });
    grow.sort((a, b) => a.n - b.n || cheb(a, mid) - cheb(b, mid));
    return { tool: 'room', put: grow.filter((p) => p.n === grow[0].n).slice(0, MOVE_HINTS) };
  }
  const put = [];
  // 露台要加在房间顶上；楼上的房间要叠在小店、工坊、书屋上
  const base = { overShop: 'shop', overWorkshop: 'workshop', overLibrary: 'library' }[spec.home];
  scan(w, (c, x, z) => {
    const over = tool === 'terrace' ? c.s.length > 0 : tool === 'room' && base && c.s.length === 1 && c.s[0].t === base;
    if (over && w.check(tool, x, z).ok) put.push({ x, z });
  });
  return { tool, put };
}

// 他的住处还在不在：塔楼、顶上带露台的那间，上面再盖一层就不算了
const LIVES = {
  test: (w, h) => {
    const { s } = w.cell(h.x, h.z);
    const above = s.length - 1 - h.level;
    return above >= 0 && (h.home === 'tower' ? above === 0 : h.home === 'terrace' ? above === 1 : true);
  },
};

// 除了第 i 位，别人各住在哪、眼下满足着哪几条
const content = (w, roster, results, i) =>
  results.flatMap((r, j) => {
    if (j === i || !r.home) return [];
    const { must, want, dream, home } = roster[j].spec;
    return [{ home: { ...r.home, home }, ok: [LIVES, ...must, ...want, dream].filter((c) => c.test(w, { ...r.home, home })) }];
  });

// 替第 i 位想办法时，别人要付什么代价：在 q 那儿盖一样（build）、拆掉 q 最上面的（remove），有没有谁会因此少一样满足的。
// 用到了才算：多数时候一两格就问完了
function tolls(w, roster, results, i) {
  let list = null;
  let v = null;
  const others = () => (list = list || content(w, roster, results, i));
  const tryOn = (q, change) => {
    v = v || w.clone();
    const c = v.cell(q.x, q.z);
    const { s, g, r } = c;
    c.s = s.slice();
    const done = change();
    const hurt = !done || others().some((o) => o.ok.some((it) => !it.test(v, o.home)));
    Object.assign(c, { s, g, r });
    return hurt;
  };
  return {
    others,
    // 只留下不碍着别人的那几处。一路铺过去的缺一格都不行，照原样
    kind(p) {
      if (/^(paint|wall|roof)/.test(p.tool)) {
        const fine = (kind, list = []) => list.filter((q) => !this.paint(p.tool, kind, q));
        return { ...p, walls: fine('wall', p.walls), roofs: fine('roof', p.roofs) };
      }
      return p.goal || !p.put ? p : { ...p, put: p.put.filter((q) => !this.build(p.tool, q)) };
    },
    // 刷哪种颜色都会让别人少一样：他要和隔壁不一样，隔壁偏要一样，照着刷就没完没了
    paint: (tool, kind, q) =>
      (tool === 'paint' ? PAINTS : [+tool.slice(4)]).every((k) =>
        tryOn(q, () => {
          const c = v.cell(q.x, q.z);
          c.s = c.s.map((b) => ({ ...b }));
          if (kind === 'roof' || c.s[q.level]) v.paint(kind, q.x, q.z, q.level, k); // 设想着另盖一处时，那间还没盖出来
          return true;
        }),
      ),
    // tools：一样，或者从下往上叠的几样。q.tall：总共要叠到这么高的，照叠完的样子问，
    // 不然叠到一半才发现再高会碍着别人，前面的就白叠了
    build: (tools, q) =>
      tryOn(q, () => {
        const list = [].concat(tools);
        const n = q.tall ? Math.max(1, q.tall - v.cell(q.x, q.z).s.length) : list.length; // 已经够高的，照着放还是会再加一层
        for (let i = 0; i < n; i++) v.apply(list[Math.min(i, list.length - 1)], q.x, q.z);
        return true;
      }),
    // 整条路铺完（挡着的先搬走）。得全做完再问：一格一格看都不碍事，合起来可能就有人不高兴了，做到一半才发现就白铺了
    path(cells) {
      if (!cells.length) return false;
      const u = w.clone();
      for (const q of cells) {
        const c = u.cell(q.x, q.z);
        while (c.g || c.s.length) if (!u.remove(q.x, q.z)) return true;
        u.apply(c.water ? 'bridge' : 'road', q.x, q.z);
      }
      return others().some((o) => o.ok.some((it) => !it.test(u, o.home)));
    },
    remove: (q) => tryOn(q, () => !!v.remove(q.x, q.z)),
  };
}

// 试着把 h 那栋房子搬走：free 是能搬去的空地（近的在前），missing 是搬到 to 以后 list 里有几条不满足，
// hurts 是别人（others，见 content）会不会因此少一样，legal 是真搬得过去
function mover(w, h, others) {
  const base = w.cell(h.x, h.z).s[0].t; // 水上小屋只能搬到水面上
  const free = [];
  scan(w, (c, x, z) => !c.s.length && w.check(base, x, z).ok && free.push({ x, z }));
  free.sort((a, b) => cheb(a, h) - cheb(b, h));
  // 在副本上把房子端过去再看条件：有的条件要看房子本身（几层楼、墙的颜色）
  const v = w.clone();
  const src = v.cell(h.x, h.z);
  const { s, r } = src;
  const lift = (c) => Object.assign(c, { s: [], r: ROOF_DEFAULT });
  lift(src);
  const tryAt = (to, fn) => {
    const c = Object.assign(v.cell(to.x, to.z), { s, r });
    const got = fn();
    lift(c);
    return got;
  };
  const missing = (to, list) => tryAt(to, () => list.filter((it) => !it.test(v, { ...h, ...to })).length);
  // 搬到 to 以后 list 里还缺的，在那儿是不是都补得上（怎样算补得上看 fine）：免得搬过去又缺这缺那，来回搬
  const settles = (to, list, free, fine) =>
    tryAt(to, () => {
      const at = { ...h, ...to };
      return list.every((c) => c.test(v, at) || (c.how && fine(c.how(v, at, free))));
    });
  // 同一栋楼里的别人跟着一起搬
  const hurts = (to) => tryAt(to, () => others.some((o) => o.ok.some((c) => !c.test(v, o.home.x === h.x && o.home.z === h.z ? { ...o.home, ...to } : o.home))));
  // 和 world.relocate 同一套规矩：搬完以后岛上不能有摆得不对的东西（挡住别人的阳台）
  const before = w.invalid();
  const legal = (to) => !!before || tryAt(to, () => !v.invalid());
  return { free, missing, settles, hurts, legal };
}

// 换一处住：岛上有空着的、缺的都补得上的房子，就说那间还缺什么；没有的话，标出另盖一处合适的地方
function elsewhere(w, spec, results, i, h, keep, toll) {
  const free = vacancy(results, i);
  const lacks = (v, at) => keep.filter((c) => !c.test(v, at));
  // 每样缺的怎么补；有补不上的就是 null
  let paths = SITE_TRY; // 还能寻几次路
  const todo = (v, at) => {
    const lack = lacks(v, at);
    // 空阳台差在朝向、高度的不算补得上：照着补总会指到另一栋去，满岛盖了四十几样他还是没得住。该换哪面墙由 newBalcony 找
    if (at.dir !== undefined && lack.some((c) => c.fixed)) return null;
    const done = new Map();
    // 不用寻路的先看，一样不成就不必往下算了；说的时候还是照原来的先后
    for (const c of [...lack.filter((c) => !c.slow), ...lack.filter((c) => c.slow)]) {
      if (c.slow && --paths < 0) return null;
      const p = c.how ? c.how(v, at, free) : {};
      const mild = p.goal || !spotted(p) ? p : toll.kind(p); // 只留放了不碍着别人的那几处
      if (!doable(p) || (spotted(p) && !spotted(mild))) return null;
      done.set(c, mild);
    }
    return lack.map((c) => done.get(c));
  };
  const order = (a, b) => a.n - b.n || cheb(a, h) - cheb(b, h); // 缺得少的先看，一样的先看近的
  const vacant = [];
  HOMES[spec.home](w, (at) => free(at.x, at.z, at.level) && vacant.push({ ...at, n: lacks(w, at).length }));
  for (const at of vacant.sort(order).slice(0, SITE_TRY)) {
    const list = at.n && todo(w, at);
    if (!list) continue;
    // 缺的是阳台：装上去那面墙里面的，才是他要搬去的那间（at 有时就是他现在住的）
    const { x, z, level } = (list[0].tool === 'balcony' && list[0].walls && list[0].walls[0]) || at;
    return { ...list[0], why: 'vacant', room: { x, z, level }, lack: lacks(w, at).map((c) => c.need) };
  }
  if (spec.home === 'balcony') {
    // 搬过去以后最多还能缺几样。已经有家的要比现在好才值得折腾：自己这栋再叠一层就行的，别叫人另盖一栋。
    // 还没住下的，和看中的那面墙缺得一样多也行：那面墙缺的补不上才会走到这里（他想正对喷泉，喷泉得等阳台装好了才放）
    const most = h.dir === undefined ? Infinity : lacks(w, h).length - (results[i].home ? 1 : 0);
    return newBalcony(w, lacks, todo, order, most, free, toll);
  }
  // 从平地盖起，依次要哪几样；已经有了前一样、没人住的，接着盖就行
  const parts = HOME_PARTS[spec.home];
  const v = w.clone();
  const build = (p, fn) => {
    const c = v.cell(p.x, p.z);
    const { s } = c;
    c.s = s.slice();
    for (const type of parts.slice(p.has)) v.apply(type, p.x, p.z);
    const got = fn({ x: p.x, z: p.z, level: c.s.length - (spec.home === 'terrace' ? 2 : 1) });
    c.s = s;
    return got;
  };
  const sites = [];
  scan(w, (c, x, z) => {
    const n = c.s.length;
    const has = n && parts.length > 1 && c.s[n - 1].t === parts[0] && (n === 1 || spec.home === 'terrace') && free(x, z, n - 1) ? 1 : 0;
    if (n && !has) return;
    if (w.check(parts[has], x, z).ok && !toll.build(parts.slice(has), { x, z })) sites.push({ x, z, has });
  });
  for (const p of sites) p.n = build(p, (at) => lacks(v, at).length) - p.has;
  const spots = [];
  for (const p of sites.sort(order).slice(0, LAND_TRY)) {
    if (spots.length >= MOVE_HINTS || (spots.length && (p.n > spots[0].n || p.has !== spots[0].has))) break;
    if (build(p, (at) => todo(v, at))) spots.push(p);
  }
  return spots.length ? { tool: parts[spots[0].has], put: spots, why: 'build' } : null;
}

// 住阳台的换一处：先找现成的墙，装上阳台就比现在缺得少的；没有就标出再盖一间、装上阳台就合适的地方（空地上要连盖两层）
function newBalcony(w, lacks, todo, order, most, free, toll) {
  const walls = [];
  scan(w, (c, x, z) =>
    c.s.forEach((b, level) => {
      if (!free(x, z, level)) return;
      for (let dir = 0; dir < 4; dir++) if (w.check('balcony', x, z, { level, dir }).ok) walls.push({ x, z, level, dir });
    }),
  );
  for (const at of walls) at.n = lacks(w, at).length;
  const good = walls.filter((at) => at.n <= most).sort(order);
  const wall = good.slice(0, MOVE_TRY).find((at) => todo(w, at));
  if (wall) {
    const { x, z, level, dir } = wall;
    return { tool: 'balcony', walls: [wall], why: 'vacant', room: { x, z, level }, lack: [t('c.facing.need', dir), ...lacks(w, wall).map((c) => c.need)] };
  }
  const v = w.clone();
  // 设想在这格一直盖到装得上阳台那么高
  const raise = (x, z, fn) => {
    const cell = v.cell(x, z);
    const { s } = cell;
    const level = Math.max(1, s.length);
    cell.s = s.slice();
    while (cell.s.length <= level) v.apply('room', x, z);
    const got = fn(level);
    cell.s = s;
    return got;
  };
  const sites = [];
  scan(w, (c, x, z) => {
    if (!w.check('room', x, z).ok || toll.build(c.s.length ? 'room' : ['room', 'room'], { x, z })) return;
    raise(x, z, (level) => {
      for (let dir = 0; dir < 4; dir++) {
        const at = { x, z, level, dir };
        if (!v.check('balcony', x, z, at).ok) continue;
        const n = lacks(v, at).length;
        if (n <= most) sites.push({ ...at, n, more: c.s.length ? 0 : 1 });
      }
    });
  });
  sites.sort((a, b) => a.n - b.n || a.more - b.more || order(a, b));
  // 缺的怎么补算起来慢：从最好的看起，够标了就停
  const top = [];
  for (const p of sites.slice(0, WALL_TRY)) {
    if (top.length >= MOVE_HINTS || (top.length && (p.n > top[0].n || p.more !== top[0].more))) break;
    if (!top.some((q) => q.x === p.x && q.z === p.z) && raise(p.x, p.z, () => todo(v, p))) top.push(p);
  }
  return top.length ? { tool: 'room', put: top.map(({ x, z, n }) => ({ x, z, n })), why: 'build' } : null;
}

// 和别人有关的新想法要看那个人住哪儿，而他也可能跟着搬。所以分完一次以后照新的住处再分，
// 直到没人再动；万一几种分法来回打转，就取其中最好的一种。最多试这么多次
const SETTLE_MAX = 6;
// 还没实现的新想法才影响分房；实现过的已经算数，不必再为它挑地方
const pending = (r) => (r.bonus && !r.done ? r.bonus : null);
const social = (b) => !!b && !!b.id;

// roster：[{ spec, homeKey, bonus, done, past }]。homeKey 是居民现在住的地方，同等条件下不搬家；
// bonus 是现在的新想法，done 是它实现过没有，past 是以前实现过的那些。
// 住处按"全岛居民加起来最满意"来分配，所以给新居民盖的房子不会被老居民抢走；也不会为了让新居民住下，把老居民挤到更差的地方。
// hold：撤销、重做时用。岛和各人的住处都回到了那一刻，照记着的住，不趁机重新挑（同样好的分法不止一种时会换人）
export function evaluateAll(w, roster, hold = false) {
  const n = roster.length;
  if (!n) return [];
  const cands = roster.map((r) => candidates(w, r.spec));
  const keys = [];
  const index = new Map();
  for (const c of cands) {
    for (const k of c.ok.keys()) {
      if (!index.has(k)) {
        index.set(k, keys.length);
        keys.push(k);
      }
    }
  }
  // 每个人现在住在哪。原来的住处已经不合适（或者拆掉）的，只知道在哪一格哪一层
  const homesAt = (at) => {
    const homes = new Map();
    roster.forEach((r, i) => {
      if (!at[i]) return;
      const c = cands[i].ok.get(at[i]);
      const [x, z, level] = at[i].split(',').map(Number);
      homes.set(r.spec.id, c ? c.h : { x, z, level });
    });
    return homes;
  };
  // 每位居民另有一列"暂时没地方住"，代价比任何真实住处都高
  const BIG = 1e6;
  // at：每位居民现在住在哪（没有就是 null）。返回照这个分出来的新住处
  const share = (at) => {
    const homes = homesAt(at);
    const cost = roster.map((r, i) => {
      const now = cands[i].ok.get(at[i]);
      const row = new Array(keys.length + n).fill(BIG * 2);
      for (const [k, c] of cands[i].ok) {
        let score = c.score;
        if (now && c.tier >= now.tier) score += KEEP_SCORE;
        if (k === at[i]) score += STAY_SCORE;
        // 实现过的想法不再替他挑地方，但也别因为少了这几分就从住得好好的家里搬走（以前重开页面后偶尔会这样）
        if (r.bonus && (!r.done || k === at[i]) && bonusMet(w, r.bonus, c.h, homes)) score += BONUS_SCORE;
        row[index.get(k)] = BIG - score;
      }
      for (let j = 0; j < n; j++) row[keys.length + j] = BIG;
      return row;
    });
    return assign(cost).map((j) => (j >= 0 && j < keys.length ? keys[j] : null));
  };
  // 一种分法到底有多好：各人的满意加上真的实现了的新想法
  const worth = (at) => {
    const homes = homesAt(at);
    return roster.reduce((sum, r, i) => {
      const c = cands[i].ok.get(at[i]);
      return c ? sum + c.score + (r.bonus && (!r.done || at[i] === r.homeKey) && bonusMet(w, r.bonus, c.h, homes) ? BONUS_SCORE : 0) : sum;
    }, 0);
  };
  const start = roster.map((r) => r.homeKey || null);
  const stay = hold && canStay(start, cands);
  let at = stay ? start : share(start);
  if (!stay && roster.some((r) => social(pending(r)))) {
    const tried = [at];
    for (let i = 1; i < SETTLE_MAX; i++) {
      const next = share(at);
      if (next.every((k, j) => k === at[j])) break;
      at = next;
      const seen = tried.findIndex((o) => o.every((k, j) => k === next[j]));
      if (seen >= 0) {
        // 转回来了：在这一圈里挑最好的，一样好就挑写出来排在前面的，这样从哪一种开始都会停在同一种
        const loop = tried.slice(seen).map((o) => [worth(o), o.join(), o]);
        loop.sort((p, q) => q[0] - p[0] || (p[1] < q[1] ? -1 : 1));
        at = loop[0][2];
        break;
      }
      tried.push(next);
    }
  }
  const taken = new Set(at.filter(Boolean));
  // 各人用各人的口气说（目前只有日文分）
  const results = roster.map((r, i) => inVoice(r.spec.voice, () => describe(w, r.spec, cands[i].ok.get(at[i]) || null, cands[i], taken)));
  // 新想法有没有实现，要等所有人都分好住处才知道
  const homes = new Map();
  for (const r of results) if (r.home) homes.set(r.id, r.home);
  results.forEach((res, i) => {
    const r = roster[i];
    res.kept = (r.past || []).length;
    if (r.bonus) res.bonus = { ...inVoice(r.spec.voice, () => bonusInfo(r.bonus)), done: !!r.done || (!!res.home && bonusMet(w, r.bonus, res.home, homes)) };
    // 已经满意、只剩新想法没实现的：亮出那个想法用得上的
  });
  return results;
}

// 照 at 记着的能不能原样住回去：都还住得了，没有两个人记着同一间，没住处的也确实没有空房可住。
// 撤销之前又来了新人，才会不成立
function canStay(at, cands) {
  const kept = at.filter(Boolean);
  const used = new Set(kept);
  return used.size === kept.length && at.every((k, i) => (k ? cands[i].ok.has(k) : [...cands[i].ok.keys()].every((q) => used.has(q))));
}

function applyOps(w, ops) {
  for (const [type, x, z, opt] of ops) {
    const r = w.check(type, x, z, opt || {});
    if (!r.ok) return false;
    w.apply(type, x, z, { ...opt, level: opt && opt.level !== undefined ? opt.level : r.level });
  }
  return true;
}

// 这位居民来了以后，岛上有没有地方让他至少"勉强"住下，同时谁也不会因此住得更差？
// 先看现成的空房，再在每个空位上试着按模板盖一遍。整座岛试下来要几十毫秒，
// 所以写成一段一段的：每试完一格停一下，由 game.js 分在好几帧里跑完。最后返回 true 或 false
export function* seekHousing(w, roster, results, spec) {
  const trialRoster = [...roster, { spec, homeKey: null, bonus: null }];
  const fits = function* (world) {
    // 先只看新居民自己有没有合适的住处，没有就不必给全岛重新分房
    if (!candidates(world, spec).ok.size) return false;
    yield; // 给全岛重新分一次房是最费时间的一步，单独占一段
    const res = evaluateAll(world, trialRoster);
    if (res[res.length - 1].tier < 1) return false;
    return results.every((r, i) => res[i].tier >= r.tier);
  };
  if (yield* fits(w)) return true;
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const c = w.cell(x, z);
      if (c.water || c.locked) continue;
      yield;
      for (const ops of spec.recipe(x, z)) {
        const [t0, x0, z0, o0] = ops[0];
        if (!w.check(t0, x0, z0, o0 || {}).ok) continue; // 第一步就放不下，不用再试
        const trial = w.clone();
        if (applyOps(trial, ops) && (yield* fits(trial))) return true;
      }
    }
  }
  return false;
}

// 一口气试完（自动试玩和测试用）
export function canHouse(w, roster, results, spec) {
  const it = seekHousing(w, roster, results, spec);
  let step = it.next();
  while (!step.done) step = it.next();
  return step.value;
}
