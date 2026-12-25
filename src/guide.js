// 新手引路：头几分钟一次只说一件事，指着该点的按钮和格子，玩家照着做完就自己翻到下一件。
// 说到哪一件，只看岛上现在的样子，不记玩家点过什么。所以跳着做、撤销了、关掉页面再回来，都接得上，也不会卡住。
// 头两位居民是定好的（wishes.js 的 FIRST_RESIDENTS）：一位要花园，一位要朝西的阳台，正好把三种基本动作都走一遍。
import { DIRS, SIZE } from './config.js';
import { START_CENTER } from './world.js';

const GARDENER = 'mo';
const SUNSET = 'tang';
const WEST = 3;
// 每一件事用哪样模块；说到第几件（进度的圆点按它亮，叠楼和装阳台算同一件）；是为了谁
const TOOL = { room: 'room', garden: 'garden', stack: 'room', balcony: 'balcony' };
const PART = { room: 0, garden: 1, stack: 2, balcony: 2, done: 3 };
const WHO = { garden: GARDENER, stack: SUNSET, balcony: SUNSET };
const PARTS = 4;
const EVERY = 0.2; // 隔几秒看一次岛上变了没有
const LINGER = 25; // 最后那句话留几秒，没点也自己收起来

const isRoom = (c) => !!c.s[0] && c.s[0].t === 'room';

export class Guide {
  // onEnd：引路结束（走完了或者跳过）时叫一声，以后不再出现
  constructor(game, onEnd) {
    this.game = game;
    this.onEnd = onEnd;
    this.wait = 0;
    this.now = ''; // 正说到哪一件
    this.since = 0; // 这一件说了几秒
    this.wants = []; // 眼下指着岛上的哪些格子
    this.tool = ''; // 这些格子是给哪样模块用的
    this.framed = null; // 镜头对准过哪几格
  }

  // 岛上现在该说哪一件
  step() {
    const { results } = this.game;
    const housed = (id) => results.some((r) => r.id === id && r.tier > 0);
    if (!this.cells(isRoom).length) return 'room';
    if (!housed(GARDENER)) return 'garden';
    if (housed(SUNSET)) return 'done';
    return this.westWalls().length ? 'balcony' : 'stack';
  }

  cells(fn) {
    const out = [];
    const { world } = this.game;
    for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) if (fn(world.cell(x, z), x, z)) out.push({ x, z });
    return out;
  }

  // 能装朝西阳台的墙
  westWalls() {
    const { world } = this.game;
    const out = [];
    for (const p of this.cells((c) => c.s.length > 1)) {
      const n = world.cell(p.x, p.z).s.length;
      for (let level = 1; level < n; level++) if (world.check('balcony', p.x, p.z, { level, dir: WEST }).ok) out.push({ ...p, level, dir: WEST });
    }
    return out;
  }

  // 这一件事能点岛上哪些地方，最好的排在前面。front：离镜头近的先，不让房子挡着
  spots(step) {
    const { world, view } = this.game;
    const front = (a, b) => (b.x - a.x) * Math.sin(view.az) + (b.z - a.z) * Math.cos(view.az);
    const free = (type) => (p) => world.check(type, p.x, p.z).ok;
    // 叠上去以后西面的墙得露着，不然装不了阳台
    const westOpen = (p) => {
      const w = world.cell(p.x + DIRS[WEST].x, p.z + DIRS[WEST].z);
      return !w || world.heightOf(w) <= world.cell(p.x, p.z).s.length;
    };
    if (step === 'room') {
      const far = (p) => Math.hypot(p.x - START_CENTER.x, p.z - START_CENTER.z);
      const land = this.cells((c) => !c.s.length).filter(free('room'));
      return land.sort((a, b) => far(a) - far(b)).map((p) => ({ ...p, level: 0, box: true }));
    }
    if (step === 'garden') {
      const beside = this.cells(isRoom).flatMap((p) => DIRS.map((d) => ({ x: p.x + d.x, z: p.z + d.z })));
      return beside.filter(free('garden')).sort(front);
    }
    if (step === 'stack') {
      const rooms = this.cells(isRoom).filter((p) => free('room')(p) && westOpen(p));
      // 一栋能往上叠的都没有：另找一块空地重新盖
      if (!rooms.length) return this.spots('room').filter(westOpen);
      return rooms.sort(front).map((p) => ({ ...p, level: world.cell(p.x, p.z).s.length, box: true }));
    }
    if (step === 'balcony') return this.westWalls().sort((a, b) => front(a, b) || a.level - b.level);
    return [];
  }

  // 朝西的墙这会儿看不看得见；看不见的话该往哪边转镜头（-1、1），看得见是 0
  turnFor() {
    const seen = (az) => DIRS[WEST].x * Math.sin(az) + DIRS[WEST].z * Math.cos(az) > 0.1;
    const az = this.game.view.azGoal;
    if (seen(az)) return 0;
    return seen(az - Math.PI / 2) ? -1 : 1;
  }

  update(dt) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = EVERY;
    this.refresh();
  }

  refresh() {
    const g = this.game;
    // 没照着走也升到二级了：已经会玩了
    if (g.level > 0) {
      this.end();
      return;
    }
    const step = this.step();
    if (step !== this.now) {
      this.now = step;
      this.since = 0;
    }
    this.since += EVERY;
    if (step === 'done' && this.since > LINGER) {
      this.end();
      return;
    }

    const tool = TOOL[step];
    const holding = !!tool && g.tool === tool;
    const all = holding ? this.spots(step) : [];
    this.wants = all.slice(0, step === 'garden' ? 2 : 1); // 和下面标出来的是同几格
    this.tool = tool || '';
    // 手机上点过一下、位置也对：只差再点一次
    const h = g.aim ? g.hover : null;
    const fits = (p) => p.x === h.x && p.z === h.z && (p.dir === undefined || p.dir === h.dir);
    const aimed = !!h && h.valid && (step === 'room' || all.some(fits));
    const turn = step === 'balcony' && holding && !aimed ? this.turnFor() : 0;
    // 先指按钮；拿在手里了再指岛上的格子。镜头背对着那面墙的，先指转镜头的按钮
    let how = 'put';
    if (step === 'done') how = 'done';
    else if (!holding) how = 'pick';
    else if (turn) how = 'turn';
    else if (aimed) how = 'again';
    g.view.setBeacons(how === 'put' ? all.slice(0, step === 'garden' ? 2 : 1) : []);
    g.ui.setGuide({
      why: `guide.why.${step}`,
      how: `guide.how.${how}`,
      names: [`res.${GARDENER}.name`, `res.${SUNSET}.name`],
      tool: how === 'pick' ? tool : '',
      cam: turn,
      once: !g.touch || step === 'garden', // 鼠标点一下就放下；手指摆房间、阳台要点两下，花园一下
      who: WHO[step] || '',
      part: PART[step],
      parts: PARTS,
      last: step === 'done',
      end: () => this.end(),
    });
    this.frame(step, how);
  }

  // 镜头：一开头对准岛中间那几格（第一间房就盖在那儿），后来说到的地方要是看不见，就挪过去
  frame(step, how) {
    if (this.framed === null) {
      const { x, z } = START_CENTER;
      const cells = [-2, 2].flatMap((a) => [-2, 2].map((b) => ({ x: Math.round(x + a), z: Math.round(z + b) })));
      this.game.frameGuide(cells, true);
      this.framed = '';
    }
    const key = how === 'put' ? step + this.wants.map((p) => `${p.x},${p.z}`).join() : '';
    if (!key || key === this.framed) return;
    this.framed = key;
    this.game.frameGuide(this.wants, false);
  }

  end() {
    this.game.unframeGuide();
    this.game.view.setBeacons([]);
    this.game.ui.setGuide(null);
    this.onEnd();
  }
}
