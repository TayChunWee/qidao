// 把逻辑、画面、声音和界面接在一起：工具、输入、撤销、存档、居民到来、愿望变化、小岛升级。
import { FPS_CHOICES } from './perf.js';
import { World, SOLIDS, SOLO, GROUNDS, START_CENTER } from './world.js';
import { evaluateAll, seekHousing, planFor, dreamFor, eligibleIds, makeBonus, bonusInfo, bonusConflicts, ARCHETYPES, FIRST_RESIDENTS } from './wishes.js';
import { MODULES, TABS, H, DAY_LENGTH, SEASON_DAYS, SIZE, MAX_LEVEL, PAINTS, VERSION, hash, DIRS } from './config.js';
import { t, inVoice, nameOf, descOf, getLang, setLang } from './i18n.js';
import { LEVELS, MAX_LV, prosperityOf, levelFor, stageFor, unlockedAt, unlockLevel, rewardsOf, expandUnlock } from './progression.js';
import { thumbParts } from './viewmodel.js';
import { Resident, arrivalCell, walkable, mingle } from './residents.js';
import { UI } from './ui.js';
import { TRACKS } from './music.js';
import { sendFeedback } from './feedback.js';
import { encodeSave, decodeSave } from './savecode.js';
import { Visitors, cleanGuests } from './visitors.js';
import { TitleShow } from './title.js';
import { Guide } from './guide.js';

// 测试版用自己的一份存档：里面可能有正式版还不认识的新东西，混着用会把正式版那份弄乱。
// 第一次打开测试版时，从正式版那份抄一份过来接着玩
const MAIN_SAVE_KEY = 'qidao-save-v2';
const BETA = typeof location !== 'undefined' && location.pathname.includes('/beta/');
const SAVE_KEY = BETA ? 'qidao-save-beta' : MAIN_SAVE_KEY;
const BETA_MARK = 'qidao-save-beta-init';
const BROKEN_KEY = `${SAVE_KEY}-broken`; // 读不出来的存档，原文另存在这里
const SAVE_V = 7; // 4：建筑有了墙色和顶色；5：有了小桥、露台、水上小屋这些新组件，旧版本读不了；6：有了民宿和旅客；7：新想法多了几种，实现过的也记着
// 换季：新季节头一天开头的这一段（一天的几分之几，约一分钟）里，颜色从上一季一步步变过来
const TURN = 0.1;
const TURN_STEPS = 8;
// 天气：一天分成几段，每段各自决定下不下；四个季节里每段下雨（冬天是下雪）的可能，百分之几
// 摆了好几样东西、繁荣度一直没动：挑一位最好办的居民开口，头像亮起来（见 nudge）
const NUDGE_AFTER = 6; // 白摆了几次才提醒（一笔拖着铺算一次，粉刷不算）
const NUDGE_GAP = 40; // 离上一次繁荣度上涨或上一次提醒，至少隔多少秒
const WHERE_SECS = 9; // 点开居民以后，地上的标记留几秒
const SAY_SECS = 5; // 点开居民以后，他那句话说多久
const ASK_SECS = 20; // 不标地方时，该用的按钮亮几秒：放哪儿要自己想，留得比标记久
const LEVEL_CARD_SECS = 5.6; // 升级以后过这么久，那块牌子已经收起来了：接下来缺什么，到这时候再说
// 默认到 3 级为止岛上标出能放的地方（level 从 0 数起）：那时建筑、地面、粉刷三页都见过了。往后只亮该用的模块，放哪儿是谜题，留给玩家
const MARKS_LV = 2;
const MARKS_MODES = ['early', 'always', 'never'];
const WX_SLOTS = 6;
const WET_CHANCE = [22, 12, 20, 34];
// 测试地址和本机上多出几样测试用的开关（换季节、换天气）
const TEST_BUILD = typeof location !== 'undefined' && (location.pathname.includes('/beta/') || ['localhost', '127.0.0.1'].includes(location.hostname));

// 旅程记录：这座岛玩了多久、到每一级用了多久、打开过几次。只存在存档里，只在玩家自己发反馈时跟着寄出，
// 游戏里哪儿都不显示。用来弄清玩家一般玩到哪儿、卡在哪一级。
// since 从哪天起记，from 开始记的时候小岛几级（新岛是 0；老存档、导入的存档从半路记起），
// play 这座岛玩了几秒，total 连同重来之前的一共几秒，lv 到每一级时 play 是多少，
// runs 打开过几次，days 分布在几天，last 最近一次是哪天，resets 重来过几次
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function cleanLog(raw, level) {
  const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(v, 1e9) : 0);
  const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  if (!raw || typeof raw !== 'object' || !day(raw.since)) return { since: today(), from: level, play: 0, total: 0, lv: {}, runs: 0, days: 0, last: '', resets: 0 };
  const lv = {};
  if (raw.lv && typeof raw.lv === 'object') for (let i = 1; i <= MAX_LV; i++) if (Number.isFinite(raw.lv[i]) && raw.lv[i] >= 0) lv[i] = Math.min(raw.lv[i], 1e9);
  return {
    since: raw.since,
    from: Number.isInteger(raw.from) && raw.from >= 0 && raw.from <= MAX_LV ? raw.from : level,
    play: num(raw.play),
    total: num(raw.total),
    lv,
    runs: num(raw.runs),
    days: num(raw.days),
    last: day(raw.last),
    resets: num(raw.resets),
  };
}

// 玩家贴进来的存档可能是别人给的，也可能被改过：不照单全收，只把认识的内容一样样重新抄一遍，
// 有一处看不懂就整份不要。返回的是可以直接存进浏览器的存档
const HOME_KEY = /^\d{1,2},\d{1,2},\d$/; // 住处写成 x,z,第几层
const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
// 新想法（种类见 wishes.js）：只收认识的种类，而且该有的几项都对得上
function cleanBonus(b) {
  if (!b || typeof b !== 'object') return null;
  if (b.k === 'near') return own(MOD, b.type) && Number.isInteger(b.r) && b.r > 0 && b.r < 9 ? { k: 'near', type: b.type, r: b.r } : null;
  if (b.k === 'wall') return PAINTS.includes(b.c) ? { k: 'wall', c: b.c } : null;
  if (b.k === 'yard') return { k: 'yard' };
  if (!own(ARCHETYPES, b.id)) return null;
  if (b.k === 'share') return own(MOD, b.type) ? { k: 'share', id: b.id, type: b.type } : null;
  return ['across', 'walk', 'face', 'stack', 'friend', 'avoid'].includes(b.k) ? { k: b.k, id: b.id } : null;
}
function cleanSave(raw) {
  const bad = () => {
    throw new Error('bad');
  };
  if (raw.v > SAVE_V) throw new Error('newer');
  const cells = JSON.parse(raw.world);
  if (cells.length !== SIZE * SIZE || !Array.isArray(raw.roster)) bad();
  if (!Number.isInteger(raw.level) || raw.level < 0 || raw.level > MAX_LV) bad();
  const world = cells.map((c) => {
    if (c === 0) return 0;
    if (!Array.isArray(c) || !Array.isArray(c[1]) || c[1].length > MAX_LEVEL) bad();
    if (c[0] !== 0 && !GROUNDS.includes(c[0])) bad();
    const s = c[1].map((b) => {
      if (!Array.isArray(b) || !SOLIDS.includes(b[0]) || ![0, 1, 2, 3].includes(b[1]) || !/^[01]{4}$/.test(b[2])) bad();
      if (b[3] === undefined || b[3] === 0) return [b[0], b[1], b[2]];
      if (!PAINTS.includes(b[3])) bad();
      return [b[0], b[1], b[2], b[3]];
    });
    if (s.length > 1 && s.some((b) => own(SOLO, b[0]))) bad();
    // 露台只能是最上面一层，底下得是房间或民宿
    if (s.some((b, i) => b[0] === 'terrace' && (i !== s.length - 1 || i < 1 || !['room', 'inn'].includes(s[i - 1][0])))) bad();
    // 民宿底下只能是房间或小店，上面只能是露台
    if (s.some((b, i) => b[0] === 'inn' && ((i > 0 && !['room', 'shop'].includes(s[i - 1][0])) || (i < s.length - 1 && s[i + 1][0] !== 'terrace')))) bad();
    if (!c[0] && !s.length) return 0;
    if (c[2] === undefined || !s.length) return [c[0], s];
    if (!PAINTS.includes(c[2])) bad();
    return [c[0], s, c[2]];
  });
  const seen = new Set();
  const roster = [];
  for (const r of raw.roster) {
    if (!r || !own(ARCHETYPES, r.id) || seen.has(r.id)) continue;
    seen.add(r.id);
    const bonus = cleanBonus(r.bonus);
    const past = Array.isArray(r.past) ? r.past.slice(0, IDEA_MAX).map(cleanBonus).filter(Boolean) : [];
    const home = typeof r.home === 'string' && HOME_KEY.test(r.home) ? r.home : null;
    roster.push({ id: r.id, bonus, done: !!bonus && r.done === true, past, home, happy: Number.isFinite(r.happy) && r.happy > 0 ? Math.min(r.happy, 1e6) : 0 });
  }
  const day = Number.isInteger(raw.day) && raw.day > 0 && raw.day < 1e7 ? raw.day : 0;
  const guests = cleanGuests(
    raw.guests,
    roster.map((r) => r.id),
  );
  const save = {
    v: SAVE_V,
    world: JSON.stringify(world),
    level: raw.level,
    t: Number.isFinite(raw.t) && raw.t > 0 ? raw.t : 0,
    day,
    roster,
    done: !!raw.done,
    guests: { list: guests.list, visited: guests.visited, timer: guests.timer },
  };
  const trial = new World(stageFor(save.level));
  trial.load(save.world); // 真的摆一遍，摆不出来的也不要
  if (!(raw.v >= 4)) {
    trial.legacyRoofs(); // 没有颜色的旧存档：高楼的屋顶照原来的样子补上颜色
    save.world = trial.serialize();
  }
  return save;
}
// 手机上一格常常只有二三十像素宽，手指点不了那么准
const SNAP_MARK = 26; // 离标着的格子（该放东西的地方）这么多像素以内，就算点它
const SNAP_BAD = 16; // 拆除时，离红框的中间这么近就算点它
const SNAP_LEAN = 125; // 点中的那格也放得下时，标着的那格要近到什么程度才算它：距离的平方最多大这么多
const SNAP_NEAR = 14; // 点在放不了的地方，这么近就有放得下的格子，算点歪了
const LEAN_CELL = 50; // 手机上点居民时，镜头推近到一格有这么多像素宽
const GUIDE_CELL = 72; // 新手引路时再近些：只盖中间那几格，竖屏正好装下五格见方
const HOLD_MS = 240; // 触屏上拿着路、花园、刷子，按住这么久不动，再拖就是连着铺，不是移动画面
const SWEEP_STEP = 6; // 手指划得快时，两次事件之间每隔这么多像素补看一格，免得跳过去
const TAP_SLOP = 10; // 触屏上手指挪动不超过这么多像素，还算"点了一下"
const SETTINGS_KEY = 'qidao-settings-v1';
// 备份提醒：到第几级开始提醒（从 0 数，3 就是 4 级），之后每隔几级再提醒
const BACKUP_FROM = 3;
const BACKUP_EVERY = 3;
const MOD = Object.fromEntries(MODULES.map((m) => [m.id, m]));
const ARRIVE_DELAY = 8; // 所有人都住下之后，过多少秒来下一位
const TAG_GAP = 32; // 楼上楼下两个住户标签之间至少隔多远（像素）
const IDEA_DELAY = 45; // 居民住得满意多少秒之后，会冒出一个新想法
const IDEA_GAP = 20; // 两个新想法之间至少隔多少秒
const TITLE_LIFT = 0.05; // 开始画面上，岛往下让屏高的几成

// 新的小岛从几点开始：午后一点多。盖下头几间房的工夫，正好赶上日落和头一回亮灯；
// 从早上开始的话要等四分多钟，只玩一会儿的人根本看不到
const START_T = 0.32;
// 小岛满级以后，想法实现了的人隔这么多秒还会再有下一个；每人最多攒这么多个。
// 满级之前每人只有一个：再多，繁荣度就涨得太快，升级的节奏会乱
const IDEA_AGAIN = 200;
const IDEA_OPEN = 5; // 满级以后，全岛还没实现的新想法有这么多，就先不冒下一个
const IDEA_MAX = 12;
const SEEK_MS = 4; // 找新居民时每帧最多算几毫秒，算不完下一帧接着算
const TAP_HINTS = 3; // 手机上头几次摆放写出“再点一次放下”，之后不再占地方
// 把一个矩形和里面的点顺时针转 90°（取整的规矩和 world.rotatePairs 一样，连转四次回到原处）
const rotateRect = (r, pts, flip) => {
  const w = r.x1 - r.x0 + 1;
  const d = r.z1 - r.z0 + 1;
  const round = flip ? Math.floor : Math.ceil;
  const nx0 = round(r.x0 + (w - d) / 2);
  const nz0 = round(r.z0 + (d - w) / 2);
  return {
    rect: { x0: nx0, z0: nz0, x1: nx0 + d - 1, z1: nz0 + w - 1 },
    pts: pts.map((p) => ({ x: nx0 + (d - 1 - (p.z - r.z0)), z: nz0 + (p.x - r.x0) })),
  };
};
const FIRST_SPOTS = [
  { x: 8, z: 8 },
  { x: 9, z: 9 },
];

export class Game {
  constructor(view, audio, pacer) {
    this.view = view;
    this.audio = audio;
    this.pacer = pacer;
    this.tool = null;
    this.tab = TABS[0].id;
    this.rot = 2;
    this.rotOverride = false;
    this.undoStack = [];
    this.redoStack = [];
    this.t = START_T;
    this.day = 0; // 过了几天。季节按它算
    this.turnDay = -1; // 在哪一天换的季（只有玩着玩着自然换季才慢慢变色，读档和手动切换都是直接换好）
    this.seasonKey = '';
    this.wxKey = '';
    this.wx = 'auto'; // 天气：'auto' 照常，'clear'、'wet' 是测试用的强制晴天、强制雨雪
    this.started = false;
    this.tiers = {};
    this.leads = {}; // 岛上有没有他能考虑的空房子了
    this.bonusDone = {};
    this.hover = null;
    this.hoverKey = '';
    this.pickKey = '';
    this.mouse = null;
    this.drag = null;
    this.painting = false;
    this.strokePushed = false;
    this.clockTimer = 0;
    // 搬动工具：sel 是圈住的矩形，selDrag 是正在进行的拖动（圈选或搬运）
    this.sel = null;
    this.selDrag = null;
    this.selTipShown = false;

    // 居民：roster 是逻辑上的名单（按到来先后），residents 是对应的小人
    this.roster = [];
    this.residents = [];
    this.arriveTimer = ARRIVE_DELAY;
    this.arriveList = null; // 正在挨个试的候选居民
    this.seek = null; // 正在分几帧算的那一位：{ id, ver, it }
    this.arrivalKey = '';
    this.noRoom = false;
    this.worldVer = 0;
    this.ideaTick = 1;
    this.ideaCooldown = IDEA_GAP;

    // 小岛的成长
    this.level = 0;
    this.prosperity = 0;
    this.done = false;

    // track：背景音乐的放法（'shuffle' 随机轮播、某一首的 id、'synth' 合成音乐）；lang：没选过语言时是 null，跟着浏览器走
    this.settings = { music: 0.7, ambient: 0.7, sfx: 0.8, track: 'shuffle', lang: null, fps: 144, showFps: false, theme: 'auto', hand: 'right', marks: 'early', marksTipDone: false, marksSeen: false, quality: 'auto', tags: false, tutorialDone: false, growthTipDone: false, bkLevel: -1, bkAsk: -1, tapHints: 0 };
    try {
      // 只收认识的项，而且种类要对得上（lang 没选过时是 null）：坏了一项不连累别的
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
      for (const [k, v] of Object.entries(this.settings)) {
        if (k in saved && (typeof saved[k] === typeof v || (v === null && typeof saved[k] === 'string'))) this.settings[k] = saved[k];
      }
      // 海浪和雨以前跟着音乐的音量走：头一次分开时照旧
      if (!('ambient' in saved)) this.settings.ambient = this.settings.music;
    } catch (e) {
      /* 读不到设置就用默认值 */
    }
    // 语言要在搭界面之前定下来
    setLang(this.settings.lang || getLang());
    audio.musicVol = this.settings.music;
    audio.ambVol = this.settings.ambient;
    audio.sfxVol = this.settings.sfx;
    if (!['shuffle', 'synth'].includes(this.settings.track) && !TRACKS.some((k) => k.id === this.settings.track)) this.settings.track = 'shuffle';
    audio.trackMode = this.settings.track;
    audio.music.onChange = (track) => this.ui.setNowPlaying(track, !track && this.audio.trackMode !== 'synth' && !this.audio.synthOn);
    if (!FPS_CHOICES.includes(this.settings.fps)) this.settings.fps = 144;
    if (!MARKS_MODES.includes(this.settings.marks)) this.settings.marks = 'early';

    this.ui = new UI({
      start: () => this.start(),
      selectTool: (id) => this.selectTool(id, true),
      setTab: (id, quiet) => this.setTab(id, true, quiet),
      undo: () => this.undo(),
      redo: () => this.redo(),
      rotateCam: (d) => {
        this.view.rotateCam(d);
        this.audio.rotate();
      },
      setMusic: (v) => {
        this.audio.setMusic(v);
        this.settings.music = v;
        this.saveSettings();
      },
      setAmbient: (v) => {
        this.audio.setAmbient(v);
        this.settings.ambient = v;
        this.saveSettings();
      },
      setSfx: (v) => {
        this.audio.setSfx(v);
        this.settings.sfx = v;
        this.saveSettings();
      },
      setTrack: (mode) => this.setTrack(mode),
      nextTrack: () => {
        this.audio.click();
        this.setTrack(this.audio.nextTrack(), true);
      },
      setLang: (id) => {
        this.settings.lang = setLang(id);
        this.saveSettings();
        this.applyLang();
      },
      setFps: (v) => {
        this.settings.fps = v;
        this.pacer.setCap(v);
        this.ui.setFpsChoice(v, this.settings.showFps);
        this.saveSettings();
      },
      setShowFps: (on) => {
        this.settings.showFps = on;
        this.ui.setFpsChoice(this.settings.fps, on);
        this.saveSettings();
      },
      setHand: (hand) => {
        this.settings.hand = hand;
        this.ui.setHand(hand);
        this.saveSettings();
      },
      setMarks: (mode) => this.setMarksMode(mode),
      setTheme: (mode) => {
        this.settings.theme = mode;
        this.ui.setThemeMode(mode, true);
        this.saveSettings();
      },
      setQuality: (mode) => {
        this.settings.quality = mode;
        this.applyQuality();
        this.saveSettings();
      },
      // 测试用：直接跳到某个季节的第一天、强制晴天或雨雪
      setSeason: (s) => {
        this.day = Math.floor(this.day / (SEASON_DAYS * 4)) * SEASON_DAYS * 4 + s * SEASON_DAYS;
        this.turnDay = -1;
        this.queueSave();
      },
      setWx: (mode) => {
        this.wx = mode;
        this.ui.setTest(this.season, this.wx);
      },
      reset: () => this.reset(),
      rotate: () => this.rotate(),
      aimConfirm: () => (this.tool === 'move' ? this.confirmMove() : this.confirmAim()),
      aimCancel: () => this.cancelAim(),
      sendFeedback: (data) => sendFeedback({ ...data, info: this.feedbackInfo() }),
      exportSave: () => encodeSave(this.snapshot()),
      brokenSave: () => this.readRaw(BROKEN_KEY) || '',
      islandInfo: () => ({ level: this.level + 1, people: this.roster.length }),
      backedUp: () => {
        this.settings.bkLevel = this.level;
        this.saveSettings();
      },
      checkImport: (text) => this.checkImport(text),
      applyImport: (text) => this.applyImport(text),
      focusResident: (id) => this.focusResident(id),
      toggleTags: () => {
        this.settings.tags = !this.settings.tags;
        this.ui.setTagsOn(this.settings.tags);
        this.audio.click();
        this.ui.toast(t(this.settings.tags ? 'toast.tagsOn' : 'toast.tagsOff'));
        this.saveSettings();
      },
      hoverSound: () => this.audio.hover(),
      clickSound: () => this.audio.click(),
      albumData: () => this.albumData(),
      pageSound: () => this.audio.page(),
    });
    this.ui.setVolumes(this.settings.music, this.settings.ambient, this.settings.sfx);
    this.ui.setTrack(this.settings.track);
    this.ui.setFpsChoice(this.settings.fps, this.settings.showFps);
    this.ui.setThemeMode(this.settings.theme);
    this.ui.setHand(this.settings.hand);
    this.ui.setMarksMode(this.settings.marks);
    this.ui.setTagsOn(this.settings.tags);
    pacer.onStats = (s) => this.ui.setPerf(s);
    pacer.setCap(this.settings.fps);
    this.applyQuality();
    this.ui.showTest(TEST_BUILD);

    this.visitors = new Visitors(this);
    const save = this.loadSave();
    if (!save) {
      this.world = new World(0);
      this.world.seedStart();
    }
    const saved = save ? save.roster.filter((r) => r && own(ARCHETYPES, r.id)) : [];
    const list = saved.length ? saved : FIRST_RESIDENTS.map((id) => ({ id }));
    list.forEach((r, i) => this.addResident(r.id, FIRST_SPOTS[i], false, r));
    // 存档里如果有和愿望互相打架的新想法，去掉，让这位居民过一会儿换一个（已经实现过的不动）
    for (const r of this.roster) {
      if (!r.done && bonusConflicts(this.roster, r)) {
        r.bonus = null;
        r.happy = IDEA_DELAY - 10;
      }
    }

    this.visitors.restore(save && save.guests);
    this.log = cleanLog(save && save.log, this.level);
    this.results = this.evaluate();
    this.visitors.evaluate('init');
    this.adoptResults();
    this.prosperity = prosperityOf(this.results);
    this.unlocked = unlockedAt(this.level);
    this.refreshSeason(); // 先把季节的颜色定好，下面盖出来的陆地和树才是对的
    this.view.setWorld(this.world);
    const ctx = this.ctx();
    this.yardsSeen = new Set(ctx.yards); // 已经说过的院子，存档里就有的不再说
    this.idle = { tries: 0, secs: 0 }; // 白摆了几次、过了多久（见 tickIdle）
    this.calmLv = -1; // 哪一级说过“都满意了，还能做什么”
    this.ask = null; // 不标地方时，正照着谁的话在补哪一样（见 reask）
    this.lvCard = 0; // 升级的牌子还要盖几秒
    this.view.sync(this.world, ctx, 'init');
    this.ui.setThumbs(this.view.makeThumbs(Object.fromEntries(MODULES.map((m) => [m.id, thumbParts(m.id)]))));
    this.ui.setUnlocked(this.unlocked);
    this.ui.setWishes(this.cards());
    this.refreshProsperity();
    this.ui.setTool(null);
    this.ui.setUndoState(false, false);
    // 触屏：手指和鼠标的操作方式不一样。先按设备猜一个，之后以玩家实际用的为准
    this.touch = false;
    this.pointers = new Map(); // 屏幕上的每根手指：pointerId → { x, y }
    this.aim = null; // 触屏上点了一下、还没确认放下的那个位置
    this.bindInput();
    this.setTouch(!!window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
    this.titleFrame();
    // 头一次来的等第一帧画出来以后，再去搭那座给他看的岛。存档读不出来的也是老玩家，不给他看：
    // 自己的岛没了，又见一座满岛当面收回去，会以为进度被清掉了
    this.show = null;
    if (save || this.saveTrouble) this.ui.clearMist();
    else setTimeout(() => this.openShow(), 60);
  }

  // 开始画面的取景：标题在上、按钮在下，岛退远一点、稍微往下让，两头都不挡着
  titleFrame() {
    const v = this.view;
    this.framed = `${v.w},${v.h}`;
    v.lift = v.liftGoal = TITLE_LIFT;
    v.zoom = v.zoomGoal *= v.h < 460 ? 0.8 : 0.92; // 横着拿的手机，标题和按钮占掉的更多
  }

  // 头一次来：背后换成一座住满了人的岛。玩家手快、或者搭不出来，就算了
  openShow() {
    if (this.started) return;
    try {
      this.show = new TitleShow(this.view, (results, world) => this.ctx(results, world));
      this.titleFrame();
      for (const r of this.residents) r.obj.visible = false; // 他自己的两位居民先不露面
      this.pacer.active = true; // 满岛是整个游戏里画得最多的，慢的手机在这儿就得开始降画质，不能等点了开始
    } catch (err) {
      console.error(err);
      this.show = null;
      this.view.setWorld(this.world);
      this.view.sync(this.world, this.ctx(), 'init');
      this.titleFrame();
    }
    this.ui.clearMist();
  }

  // 头一次来的玩家按下开始：满岛从外往里收回去，天色倒回午后，只剩中间那一小片——就是他的岛。
  // 看得出两座是同一座岛，不会觉得刚才白看了。系统里开了“减弱动态效果”的，改成雾合上再散开
  rewind() {
    const v = this.view;
    this.pacer.active = false; // 收的时候不动画质：换一档要重画地上的零碎，会从收了一半的岛上冒出来
    if (v.calm) {
      this.ui.coverStart(t('start.first'), () => {
        this.closeShow();
        this.begin();
      });
      return;
    }
    this.ui.foldStart(t('start.first'));
    this.fold = { time: 0, secs: v.foldAway(this.show.people), from: this.show.t };
  }

  // 收回去的过程，每帧走一步。收完换成玩家自己的岛，镜头推过去，再过一会儿交给他。
  // 收的时候又点了一下（fold.skip）：剩下的不演了
  playFold(dt) {
    const f = this.fold;
    f.time += Math.min(dt, 0.1);
    if (this.show) {
      const k = Math.min(1, f.time / f.secs);
      this.view.setTime(f.from + (this.t - f.from) * k * k * (3 - 2 * k));
      if (k < 1 && !f.skip) return;
      this.closeShow();
    }
    if (f.time > f.secs + 1.2 || f.skip) this.ui.hushStart();
    if (f.time < f.secs + 1.6 && !f.skip) return;
    this.fold = null;
    this.begin();
  }

  // 换回玩家自己的岛。镜头从现在的位置慢慢推到开局的取景，不跳
  closeShow() {
    this.show.dispose();
    this.show = null;
    const v = this.view;
    const { az, zoom } = v;
    const at = v.target.clone();
    v.unfold();
    v.setWorld(this.world);
    v.sync(this.world, this.ctx(), 'init');
    v.liftGoal = 0;
    v.azGoal = -Math.PI / 4 + Math.round((az + Math.PI / 4) / 6.2832) * 6.2832;
    if (v.calm) return;
    Object.assign(v, { az, zoom, glide: 2.6 });
    v.target.copy(at);
    for (const r of this.residents) r.scale = 0.01;
  }

  // ---------- 开始、存档 ----------

  start() {
    if (this.started) return;
    // 停在开始画面的时候，别的页面接着玩过了：重新读一次，不拿旧进度去玩
    if (this.readRaw() !== this.lastRaw) {
      location.reload();
      return;
    }
    if (this.fold) this.fold.skip = true;
    if (this.leaving) return;
    if (this.show) {
      this.leaving = true;
      this.audio.init();
      this.audio.click();
      this.rewind();
      return;
    }
    this.audio.init();
    this.audio.click();
    this.begin();
  }

  begin() {
    this.started = true;
    // 从开始画面直接进来的（不是收完满岛进来的）：镜头慢慢推回平时的取景
    if (this.view.liftGoal) {
      this.view.frameStage(this.world.stage);
      this.view.glide = 1.8;
    }
    this.view.liftGoal = 0;
    this.log.runs++;
    if (this.log.last !== today()) {
      this.log.last = today();
      this.log.days++;
    }
    this.pacer.active = true;
    this.audio.setIntensity(this.world.count());
    this.ui.hideStart();
    // 手机上居民的愿望收在头像里：开局先替玩家点开一位还没安顿好的
    const needy = this.results.find((r) => r.tier < 2);
    if (needy && this.settings.tutorialDone) this.ui.openWish(needy.id);
    this.refreshAim();
    // 老存档已经玩到后面、从没备份过的：开始一小会儿以后提醒一次
    this.nudgeBackup(25000);
    if (this.saveTrouble) {
      const go = { 'save.stuck': ['toast.backup.go', 'out'], 'save.broken': ['bk.oldGo', 'old'] }[this.saveTrouble];
      this.ui.notice(t(this.saveTrouble), go ? { label: t(go[0]), run: () => this.ui.openBackup(go[1]) } : null);
    }
    // 第一次玩：一步步带着做（guide.js），整套说明收在“?”里；玩过旧版本的只补看"让小岛长大"那一步
    if (!this.settings.tutorialDone || !this.settings.growthTipDone) {
      const learnt = () => {
        this.guide = null;
        this.settings.tutorialDone = true;
        this.settings.growthTipDone = true;
        this.saveSettings();
      };
      setTimeout(() => {
        if (this.settings.tutorialDone) this.ui.showTutorial(learnt, -1);
        else this.guide = new Guide(this, learnt);
      }, 900);
    }
  }

  // 浏览器里现在存着的那份存档的原文。浏览器不让读的时候当作没有
  readRaw(key = SAVE_KEY) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  // lastRaw：这一页最后一次读到或写下的存档原文。和浏览器里存着的对不上，就是别的页面写过了
  // saveLock：不再存档（存档来自更新的版本，或者别的页面接手了）；saveTrouble：开始以后要告诉玩家的一句话
  loadSave() {
    this.lastRaw = null;
    this.saveLock = false;
    this.saveTrouble = '';
    let raw = null;
    try {
      if (BETA && !localStorage.getItem(BETA_MARK)) {
        const main = localStorage.getItem(MAIN_SAVE_KEY);
        if (main && !localStorage.getItem(SAVE_KEY)) localStorage.setItem(SAVE_KEY, main);
        localStorage.setItem(BETA_MARK, '1');
      }
    } catch (e) {
      // 写不进去就不带正式版的进度过来，下面照常读自己的存档
    }
    try {
      raw = localStorage.getItem(SAVE_KEY);
      this.lastRaw = raw;
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (data.v > SAVE_V) {
        // 浏览器里留着旧版的游戏，存档却是新版存的：读了会丢东西，不读也不写
        this.saveLock = true;
        this.saveTrouble = 'save.newer';
        return null;
      }
      if (!Array.isArray(data.roster)) throw new Error('bad');
      const level = Math.min(MAX_LV, Math.max(0, data.level | 0));
      const world = new World(stageFor(level));
      world.load(data.world);
      if (!(data.v >= 4)) world.legacyRoofs(); // 没有颜色的旧存档：高楼的屋顶照原来的样子补上颜色
      this.world = world;
      this.level = level;
      this.done = !!data.done;
      if (typeof data.t === 'number') this.t = data.t;
      if (Number.isInteger(data.day) && data.day >= 0) this.day = data.day;
      return data;
    } catch (e) {
      // 有存档但读不出来：原文另存一份再开新岛，不能悄悄盖掉
      if (raw) {
        this.saveTrouble = 'save.broken';
        try {
          localStorage.setItem(BROKEN_KEY, raw);
        } catch (err) {
          // 连副本都存不下：宁可这次不存档，也不动原来那份
          this.saveLock = true;
          this.saveTrouble = 'save.stuck';
        }
      }
      return null;
    }
  }

  // 现在这座小岛写成存档的样子：存进浏览器和导出成文字用的是同一份
  snapshot() {
    return {
      v: SAVE_V,
      world: this.world.serialize(),
      level: this.level,
      t: this.t,
      day: this.day,
      roster: this.roster.map((r) => ({ id: r.spec.id, bonus: r.bonus, done: r.done, past: r.past, happy: r.happy, home: r.homeKey })),
      done: this.done,
      guests: this.visitors.snapshot(),
      log: this.log,
    };
  }

  // 画质：把玩家选的档位交给帧率那边；最低一档连界面的毛玻璃效果也关掉
  applyQuality() {
    this.pacer.setMode(this.settings.quality);
    this.settings.quality = this.pacer.mode;
    document.body.classList.toggle('lowfx', this.pacer.mode === 'low');
    this.ui.setQuality(this.pacer.mode);
  }

  // 现在是哪个季节、下不下雨雪。每帧都来问一次，只有变了才真的去动画面
  refreshSeason() {
    const s = Math.floor(this.day / SEASON_DAYS) % 4;
    const turning = this.turnDay === this.day && this.t < TURN;
    const step = turning ? Math.floor((this.t / TURN) * TURN_STEPS) : TURN_STEPS;
    const key = `${s}:${step}`;
    if (key !== this.seasonKey) {
      const first = !this.seasonKey;
      this.seasonKey = key;
      this.view.setSeason((s + 3) % 4, s, step / TURN_STEPS);
      if (!first) this.view.sync(this.world, this.ctx(), 'season');
      if (s !== this.season) {
        this.season = s;
        this.ui.setSeason(s);
        this.ui.setTest(s, this.wx);
        if (!first && this.started) this.ui.toast(t('season.now', s), 3.2, { wait: true });
      }
    }
    const slot = Math.floor(this.t * WX_SLOTS);
    // 开局的头两段一定是晴天：第一眼看到的小岛是亮堂堂的
    const wet = this.wx === 'auto' ? !(this.day === 0 && slot < 2) && hash(this.day, slot, 77) % 100 < WET_CHANCE[s] : this.wx === 'wet';
    const wkey = `${s}:${wet}`;
    if (wkey !== this.wxKey) {
      this.wxKey = wkey;
      this.view.setWeather(wet && s !== 3, wet && s === 3 ? 'snow' : s === 2 ? 'leaf' : s === 0 ? 'petal' : null, wet);
      this.audio.setRain(wet && s !== 3); // 下雪没有声音
    }
  }

  save() {
    if (this.saveLock) return;
    try {
      const now = localStorage.getItem(SAVE_KEY);
      if (now !== null && now !== this.lastRaw) {
        this.yieldSave();
        return;
      }
      const raw = JSON.stringify(this.snapshot());
      localStorage.setItem(SAVE_KEY, raw);
      this.lastRaw = raw;
    } catch (e) {
      // 浏览器不让存（存满了，或者禁了）：不影响接着玩，但要让玩家知道关掉就没了。只说一次
      if (this.saveFailed) return;
      this.saveFailed = true;
      this.ui.notice(t('save.fail'), { label: t('toast.backup.go'), run: () => this.ui.openBackup() });
    }
  }

  // 同一座岛在别的页面里开着，而且那边存过了：这一页让开，不再存档，免得用旧进度盖掉新的
  yieldSave() {
    if (this.saveLock) return;
    this.saveLock = true;
    clearTimeout(this.saveTimer);
    this.ui.notice(t('save.other'), { label: t('save.reload'), run: () => location.reload() });
  }

  // 看一眼贴进来的存档：读得出来就说说里面是什么，读不出来说明原因。不改动任何东西
  checkImport(text) {
    try {
      const save = cleanSave(decodeSave(text));
      return { ok: true, level: save.level + 1, people: save.roster.length };
    } catch (e) {
      return { ok: false, why: e.message === 'newer' ? 'bk.newer' : 'bk.bad' };
    }
  }

  // 用贴进来的存档换掉现在的小岛：写进浏览器后重开页面，和平时读档走同一条路。失败时返回 false
  applyImport(text) {
    let save;
    try {
      save = cleanSave(decodeSave(text));
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) {
      return false;
    }
    // 从这里起不再存档，免得关页面时把刚写进去的又盖掉
    this.started = false;
    clearTimeout(this.saveTimer);
    // 带着存档来的是玩过的人，不用再看一遍新手说明
    this.settings.tutorialDone = true;
    this.settings.growthTipDone = true;
    // 手里有这份存档的文字，等于刚备份过
    this.settings.bkLevel = save.level;
    this.settings.bkAsk = -1;
    this.saveSettings();
    location.reload();
    return true;
  }

  queueSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 400);
  }

  // 随反馈一起寄出的几行情况：玩家说"卡""放不了"的时候，不用再回头问他用的什么浏览器、玩到哪了
  feedbackInfo() {
    return [
      `版本 ${VERSION}，语言 ${getLang()}`,
      `小岛 ${this.level + 1} 级，繁荣度 ${this.prosperity}，建造规模 ${this.world.count()}，居民 ${this.roster.length} 人`,
      ...this.logInfo(),
      `第 ${this.day + 1} 天，画质 ${this.settings.quality}，帧率上限 ${this.settings.fps}，音乐 ${this.settings.track}，界面 ${this.settings.theme}，${this.ui.dock ? `单手版式 ${this.settings.hand}` : '非单手版式'}`,
      `窗口 ${window.innerWidth}×${window.innerHeight}（像素比 ${window.devicePixelRatio}）`,
      ...(this.readRaw(BROKEN_KEY) ? ['浏览器里留着一份没读出来的旧存档'] : []),
      navigator.userAgent,
    ].join('\n');
  }

  // 旅程记录写成两行，跟在反馈后面
  logInfo() {
    const g = this.log;
    const min = (s) => Math.round(s / 60);
    const steps = Object.keys(g.lv)
      .map(Number)
      .sort((a, b) => a - b)
      .map((i) => `${i + 1}级 ${min(g.lv[i])}`);
    return [
      `旅程：从 ${g.since} 起记录（当时 ${g.from + 1} 级），这座岛玩了 ${min(g.play)} 分钟，累计 ${min(g.total)} 分钟；打开过 ${g.runs} 次，分布在 ${g.days} 天，最近 ${g.last || '—'}；重来过 ${g.resets} 次`,
      `到各级时玩了几分钟：${steps.length ? steps.join('，') : '还没有记录'}`,
    ];
  }

  // 存档只在这个浏览器里，清缓存、换设备就没了：小岛到 4 级时提醒一次去导出备份，之后每升三级再提醒一次；
  // 备份过（或者刚导入过）就从那一级重新数。bkLevel 上次备份时几级，bkAsk 上次提醒时几级，都从 0 数，-1 是还没有过
  nudgeBackup(delay) {
    const last = Math.max(this.settings.bkLevel, this.settings.bkAsk);
    if (this.bkPending || this.level < BACKUP_FROM || (last >= 0 && this.level - last < BACKUP_EVERY)) return;
    this.bkPending = true;
    setTimeout(() => {
      this.bkPending = false;
      if (!this.started) return;
      this.settings.bkAsk = this.level;
      this.saveSettings();
      this.ui.toast(t('toast.backup'), 14, { label: t('toast.backup.go'), run: () => this.ui.openBackup(), wait: true });
    }, delay);
  }

  saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch (e) {
      /* 同上 */
    }
  }

  // 换背景音乐的放法。already：声音那边已经换好了（按"下一首"时），这里只需要记下来
  setTrack(mode, already = false) {
    if (!already) this.audio.setTrack(mode);
    this.settings.track = this.audio.trackMode;
    this.ui.setTrack(this.settings.track);
    this.saveSettings();
  }

  // 换了语言：界面上已经写出来的文字全部重写一遍。居民的评价里带着句子，所以重新算一次
  applyLang() {
    this.ui.applyLang();
    this.clockTimer = 0;
    this.results = this.evaluate();
    this.visitors.evaluate('lang');
    this.ui.setWishes(this.cards());
    this.refreshProsperity();
    this.refreshHover();
  }

  reset() {
    this.clearSelection();
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.world = new World(0);
    this.world.seedStart();
    for (const r of this.residents) r.dispose();
    this.visitors.clear();
    this.ui.clearResidents();
    this.roster = [];
    this.residents = [];
    this.tiers = {};
    this.leads = {}; // 岛上有没有他能考虑的空房子了
    this.bonusDone = {};
    this.yardsSeen.clear();
    this.showWhere('');
    this.ask = null;
    this.lvCard = 0;
    this.idle = { tries: 0, secs: 0 };
    this.calmLv = -1;
    this.nudge = null;
    this.level = 0;
    this.done = false;
    this.t = START_T;
    this.day = 0;
    this.turnDay = -1;
    // 新的小岛，备份提醒从头数
    this.settings.bkLevel = -1;
    this.settings.bkAsk = -1;
    this.saveSettings();
    // 重来：这座岛的用时从头记，累计的时间和次数留着
    this.log = { ...this.log, from: 0, play: 0, lv: {}, resets: this.log.resets + 1 };
    this.unlocked = unlockedAt(0);
    this.arriveTimer = ARRIVE_DELAY;
    this.arriveList = null;
    this.seek = null;
    this.arrivalKey = '';
    this.noRoom = false;
    this.ideaCooldown = IDEA_GAP;
    if (this.tool && MOD[this.tool] && !this.unlocked.has(this.tool)) this.tool = null;
    this.ui.setTool(this.tool);
    this.ui.setUnlocked(this.unlocked);
    this.view.setWorld(this.world);
    FIRST_RESIDENTS.forEach((id, i) => this.addResident(id, FIRST_SPOTS[i], false));
    this.audio.remove();
    this.commit('bulk');
  }

  // ---------- 居民 ----------

  evaluate(world = this.world, hold = false) {
    return evaluateAll(world, this.roster, hold);
  }

  // 图鉴：每个人现在是什么状态。res 住在岛上、vis 来做过客并且玩得尽兴、now 正在做客还没尽兴、off 还没见过。
  // lv：他需要的东西到小岛几级（从 0 数）才全部解锁；locked：现在还没到那一级。
  // 每个人那一页上还要写：称号、介绍、住什么样的房子、喜静还是爱热闹；住在岛上的再加上现在的评价和这时候会说的话；
  // 人在岛上的话，那一页有一颗按钮能让镜头移到他的住处（go）
  albumData() {
    const here = new Set(this.roster.map((r) => r.spec.id));
    const marks = new Map(this.results.map((r) => [r.id, r]));
    const guests = new Set(this.visitors.guests.map((v) => v.id));
    return Object.values(ARCHETYPES).map((a, i) => {
      const res = here.has(a.id) ? marks.get(a.id) : null;
      const state = here.has(a.id) ? 'res' : this.visitors.visited.has(a.id) ? 'vis' : guests.has(a.id) ? 'now' : 'off';
      const lv = Math.max(0, ...a.needs.map(unlockLevel));
      // 人现在在不在岛上、镜头能带去哪儿：home 居民的家，inn 旅客住的民宿，self 还没住处、只能去找本人，'' 不在岛上
      const gi = this.visitors.guests.findIndex((v) => v.id === a.id);
      const stay = gi >= 0 ? this.visitors.results[gi] : null;
      const go = here.has(a.id) ? (res && res.home ? 'home' : 'self') : gi >= 0 ? (stay && stay.home ? 'inn' : 'self') : '';
      return {
        id: a.id,
        go,
        // 头像上的表情：住在岛上的照现在的评价，来做过客、玩得尽兴的是大笑，正在做客的照旅客现在的评价
        face: state === 'res' ? (res ? res.tier : 0) : state === 'vis' ? 3 : state === 'now' ? (stay ? stay.tier : 0) : 1,
        no: i + 1,
        look: a.look,
        name: a.name,
        title: a.title,
        bio: a.bio,
        wish: a.wish,
        home: a.home,
        mood: a.calm ? 'calm' : a.loud ? 'loud' : 'easy',
        state,
        lv,
        locked: lv > this.level,
        tier: res ? res.tier : 0,
        say: res ? [a.ask, a.ask, a.almost, a.happy][res.tier] : '',
        deeds: this.deedsOf(a.id).map((b) => bonusInfo(b).text),
      };
    });
  }

  // 这位居民实现过的新想法，新的在前
  deedsOf(id) {
    const r = this.roster.find((o) => o.spec.id === id);
    return r ? [...r.past, ...(r.done ? [r.bonus] : [])].reverse() : [];
  }

  // 图鉴里刚点亮了一个人（新居民住下，或旅客头一回玩得尽兴）：提醒一下；集齐了说一声
  albumAdded(id) {
    this.ui.flagAlbum(id);
    if (this.albumData().every((p) => p.state === 'res' || p.state === 'vis')) this.ui.toast(t('toast.albumFull'), 7, { wait: true });
  }

  // 界面上要出卡片的所有人：居民，加上正在岛上做客的旅客
  cards() {
    return [...this.results, ...this.visitors.results];
  }

  // 记住每位居民现在住在哪，下次评估时同等条件下不搬家
  adoptResults() {
    this.results.forEach((r, i) => {
      const me = this.roster[i];
      me.homeKey = r.key;
      this.tiers[r.id] = r.tier;
      this.leads[r.id] = r.lead;
      this.bonusDone[r.id] = !!(r.bonus && r.bonus.done);
      if (me.done || !this.bonusDone[r.id]) return;
      me.done = true; // 新想法实现过一次就算数，以后怎么改动都不收回
      me.happy = 0; // 从现在起重新数，满级以后隔一阵再想下一个
    });
  }

  // saved：存档里这位居民的新想法（和它实现过没有、以前实现过哪些）、已经满意了多久、住在哪
  addResident(id, start, announce, saved = null) {
    const spec = ARCHETYPES[id];
    let cell = start && walkable(this.world, start.x, start.z) ? start : null;
    if (!cell && announce) cell = arrivalCell(this.world);
    if (!cell) {
      const free = [];
      for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) if (walkable(this.world, x, z)) free.push({ x, z });
      cell = free.length ? free[Math.floor(Math.random() * free.length)] : { x: Math.floor(START_CENTER.x), z: Math.floor(START_CENTER.z) };
    }
    const s = saved || {};
    const bonus = cleanBonus(s.bonus);
    this.roster.push({
      spec,
      homeKey: typeof s.home === 'string' && HOME_KEY.test(s.home) ? s.home : null,
      bonus,
      done: !!bonus && !!s.done,
      past: Array.isArray(s.past) ? s.past.slice(0, IDEA_MAX).map(cleanBonus).filter(Boolean) : [],
      happy: s.happy || 0,
    });
    this.residents.push(new Resident(spec, this.view.scene, cell, announce));
    this.ui.addResident(spec, announce);
  }

  // 每帧检查：是不是该来新居民了
  updateArrival(dt) {
    if (!this.started) return;
    const cap = LEVELS[this.level].cap;
    let state;
    if (this.roster.length >= cap) {
      state = cap >= LEVELS[MAX_LV].cap ? 'full' : 'cap';
    } else if (this.results.some((r) => r.tier < 1)) {
      state = 'waiting';
      this.arriveTimer = ARRIVE_DELAY;
      this.arriveList = null;
      this.seek = null;
      this.noRoom = false;
    } else {
      // 上次没找到合适的空地时，等岛上有了变化再试，不必反复重算
      if (this.noRoom && this.noRoomVer !== this.worldVer) {
        this.noRoom = false;
        this.arriveTimer = 3;
      }
      state = this.noRoom ? 'noroom' : 'coming';
      if (!this.noRoom) {
        this.arriveTimer -= dt;
        if (this.arriveTimer <= 0) this.tryArrive();
      }
    }
    const key = `${state}|${this.roster.length}|${cap}`;
    if (key !== this.arrivalKey) {
      this.arrivalKey = key;
      this.ui.setArrival(state, this.roster.length, cap);
    }
  }

  // 离不离得开刚解锁的这几样东西
  usesFresh(id) {
    const fresh = LEVELS[this.level].unlock;
    return ARCHETYPES[id].needs.some((m) => fresh.includes(m));
  }

  // 候选居民的先后：需要的模块解锁得越晚，越容易先来。这一级刚解锁的东西还没人用得上的话，用得上的人排最前面，
  // 免得新模块解锁了却没人要
  arrivalOrder() {
    // 正在岛上做客的旅客不会同时搬来住
    const pool = eligibleIds(this.unlocked, [...this.roster.map((r) => r.spec.id), ...this.visitors.ids()]).map((id) => ({ id, w: 1 + 1.5 * Math.max(0, ...ARCHETYPES[id].needs.map(unlockLevel)) }));
    const out = [];
    while (pool.length) {
      let roll = Math.random() * pool.reduce((s, o) => s + o.w, 0);
      let i = 0;
      while (i < pool.length - 1 && roll > pool[i].w) roll -= pool[i++].w;
      out.push(pool.splice(i, 1)[0].id);
    }
    // 排序是稳定的：两边各自内部还是上面抽出来的先后
    if (!this.roster.some((r) => this.usesFresh(r.spec.id))) out.sort((a, b) => this.usesFresh(b) - this.usesFresh(a));
    return out;
  }

  // 每次只试一位候选居民，而且一帧里只算几毫秒，算不完下一帧接着算，免得画面顿一下。
  // 只请得来"岛上盖得出住处、又不会挤到别人"的居民。
  tryArrive() {
    // 算到一半岛上变了：从头再算
    if (this.seek && this.seek.ver !== this.worldVer) {
      if (this.arriveList) this.arriveList.unshift(this.seek.id); // 还没算出结果的这一位，接着先试
      this.seek = null;
    }
    if (!this.seek) {
      if (!this.arriveList) this.arriveList = this.arrivalOrder();
      const next = this.arriveList.shift();
      if (next === undefined) {
        this.arriveList = null;
        this.noRoom = true;
        this.noRoomVer = this.worldVer;
        return;
      }
      this.seek = { id: next, ver: this.worldVer, it: seekHousing(this.world, this.roster, this.results, ARCHETYPES[next]) };
    }
    const id = this.seek.id;
    if (!this.seek.found) {
      const until = performance.now() + SEEK_MS;
      let step;
      do step = this.seek.it.next();
      while (!step.done && performance.now() < until);
      if (!step.done) return;
      this.seek.found = step.value;
      if (step.value) return; // 请人上岛也要算一阵：留到下一帧，不和找房子挤在一起
    }
    const found = this.seek.found;
    this.seek = null;
    if (!found || [...this.visitors.ids()].includes(id)) return; // 算的这几帧里，他刚好坐船来做客了
    this.arriveList = null;
    this.arriveTimer = ARRIVE_DELAY;
    this.addResident(id, null, true);
    this.commit('arrive');
    const i = this.roster.length - 1;
    const res = this.residents[i];
    this.audio.arrive();
    this.ui.toast(t('toast.arrive', res.def.name), 2.4, { wait: true });
    if (!this.visitors.visited.has(id)) this.albumAdded(id);
    // 刚上岛先说自己想要什么；如果正好有现成的地方能住，就说住进去的感受
    res.say(this.results[i].tier >= 1 ? this.results[i].text : res.def.ask, 8);
  }

  // 每秒一次：住得满意的居民过一阵会冒出一个新想法
  tickIdeas() {
    if (!this.started || this.level < 1) return;
    this.ideaCooldown -= 1;
    // 还没有过想法的先来；满级以后，想法已经实现的人里等得最久的再想一个
    let pick = -1;
    let wait = 0;
    const room = this.roster.filter((r) => r.bonus && !r.done).length < IDEA_OPEN;
    this.roster.forEach((r, i) => {
      r.happy = this.results[i].tier >= 2 ? r.happy + 1 : 0;
      const first = !r.bonus && r.happy >= IDEA_DELAY;
      const again = r.done && room && this.level >= MAX_LV && r.happy >= IDEA_AGAIN && r.past.length < IDEA_MAX - 1;
      const w = first ? 1e9 : again ? r.happy : 0;
      if (w > wait) [pick, wait] = [i, w];
    });
    if (pick < 0 || this.ideaCooldown > 0) return;
    const r = this.roster[pick];
    if (!this.giveIdea(pick)) {
      r.happy = (r.bonus ? IDEA_AGAIN : IDEA_DELAY) - 30; // 暂时想不出来，过一会儿再说
      return;
    }
    this.ideaCooldown = IDEA_GAP;
    this.commit('idea');
    this.residents[pick].say(this.results[pick].bonus.say, 7);
    this.audio.idea();
    this.ui.celebrate(r.spec.id);
    this.ui.toast(t('toast.idea', r.spec.name), 2.6, { wait: true });
  }

  // 给第 i 位居民一个新想法，想出来了返回 true。分房会替有想法的人挑合心意的空房，偶尔人一挪过去，
  // 想法当场就成了：那样玩家什么都没做就白得一个，所以先试着分一次，已经成了的换一个
  giveIdea(i) {
    const r = this.roster[i];
    const { bonus: old, done, past } = r;
    const kept = old ? [...past, old] : past;
    for (let k = 0; k < 3; k++) {
      const bonus = makeBonus(this.world, this.roster, this.results, i, this.unlocked);
      if (!bonus) return false;
      Object.assign(r, { bonus, done: false, past: kept });
      if (!this.evaluate()[i].bonus.done) return true;
      Object.assign(r, { bonus: old, done, past });
    }
    return false;
  }

  // ---------- 繁荣度与升级 ----------

  refreshProsperity() {
    const lv = this.level;
    const next = lv < MAX_LV ? LEVELS[lv + 1] : null;
    this.ui.setProsperity({
      p: this.prosperity,
      level: lv,
      from: LEVELS[lv].need,
      to: next ? next.need : null,
      next: next ? rewardsOf(lv + 1) : [],
    });
  }

  // 繁荣度够了就升级：解锁模块、提高居民上限，有的等级还会让小岛长出新陆地
  checkLevel() {
    const p = prosperityOf(this.results);
    this.prosperity = p;
    const target = levelFor(p);
    if (target <= this.level) return;
    const fresh = [];
    const lines = [];
    for (let lv = this.level + 1; lv <= target; lv++) {
      fresh.push(...expandUnlock(LEVELS[lv].unlock));
      lines.push(...rewardsOf(lv));
      this.log.lv[lv] = Math.round(this.log.play);
    }
    this.level = target;
    this.unlocked = unlockedAt(target);
    this.ui.setUnlocked(this.unlocked, fresh);
    this.seek = null;
    this.noRoom = false;
    // 冲着新模块来的那一位排在头一个，升级的牌子上先透个风
    this.arriveList = this.arrivalOrder();
    const who = this.arriveList[0];
    if (who && this.usesFresh(who)) lines.push(t('reward.rumor', ARCHETYPES[who].title));

    const stage = stageFor(target);
    const grew = stage > this.world.stage;
    let risen = 0; // 新陆地几秒以后升完
    if (grew) {
      const old = this.world.stage;
      this.world.setStage(stage);
      for (let zone = old + 1; zone <= stage; zone++) {
        this.world.seedZone(zone);
        risen = Math.max(risen, this.view.raiseZone(this.world, zone, 1.3 + (zone - old - 1) * 0.9));
      }
      // 撤销记录里没有新陆地上的树，升级后从头记
      this.ui.dropUndoToast();
      this.undoStack.length = 0;
      this.redoStack.length = 0;
      this.view.frameStage(stage);
      this.view.glide = 3; // 陆地往外长，镜头跟着慢慢拉远
      this.results = this.evaluate();
      this.adoptResults();
      this.prosperity = prosperityOf(this.results); // 新陆地上的树可能正好让谁更满意
      this.view.sync(this.world, this.ctx(), 'bulk');
    }

    const final = !!LEVELS[target].final;
    if (final) this.done = true;
    this.lvCard = LEVEL_CARD_SECS + (final ? 2.4 : 0);
    // 等升级的那块牌子收起来再说
    this.nudgeBackup(final ? 9500 : 7000);
    setTimeout(() => {
      this.audio.levelUp();
      this.ui.levelUp(target, p, lines, final);
      if (grew) setTimeout(() => this.audio.rise(), 450);
    }, 750);
    // 长出新陆地的，等陆地升完再庆祝：两件事挤在一起，哪件都看不清。住满了的那一次多庆祝一轮
    const { world } = this;
    for (let i = 0; i < (final ? 2 : 1); i++) setTimeout(() => this.world === world && this.festival(), Math.max(900, risen * 1000 + 200) + i * 1900);
  }

  // 全岛一起高兴：房子从中间往外一圈圈弹一下，人也跟着蹦
  festival() {
    this.view.festival();
    const mid = this.view.cellCenter(START_CENTER.x, START_CENTER.z);
    for (const r of this.residents) setTimeout(() => r.cheer(), 100 + r.pos.distanceTo(mid) * 110);
  }

  // ---------- 工具 ----------

  // quiet：不出声（点居民时顺带翻的页，点居民自己已经响过一声）
  setTab(id, fromUi = false, quiet = false) {
    if (this.tab === id) return;
    this.tab = id;
    this.ui.setTab(id);
    if (!quiet && (fromUi || this.started)) this.audio.click();
  }

  selectTool(id, fromUi = false) {
    const m = MOD[id];
    if (m && !this.unlocked.has(id)) {
      this.audio.invalid();
      this.ui.toast(t('toast.locked', unlockLevel(id) + 1, LEVELS[unlockLevel(id)].need, nameOf(id)), 2.6);
      return;
    }
    this.tool = this.tool === id ? null : id;
    this.endStroke(); // 正按着拖的时候用键盘换了工具：手里这一笔到此为止
    if (this.tool !== 'move') this.clearSelection();
    this.rotOverride = false;
    if (m && this.tool && m.tab !== this.tab) {
      this.tab = m.tab;
      this.ui.setTab(m.tab);
    }
    this.ui.setTool(this.tool);
    if (this.ask && this.tool && !this.usesAsk()) this.dropAsk(); // 拿了别的：在忙别的事了，放下以后不再接着问
    this.visitors.picked(this.tool);
    if (fromUi || this.started) this.audio.click();
    this.aim = null;
    this.pickKey = '';
    this.ui.setAim(null);
    // 触屏上没有"鼠标移上去看说明"：选中的时候在按钮上方弹出说明和用法，几秒后自己淡出
    if (this.touch && this.started) {
      const marked = this.usesMarks();
      if (this.where) this.ui.setMarking(this.where.id, marked);
      const toMark = marked && id === 'move' && this.where.tool === 'move'; // 照提示搬家
      if (!this.tool || this.guide || (toMark && this.ui.sideways)) this.ui.hideTip(); // 横着拿时用法写在确认条里，再弹说明会压住“取消”
      else if (marked) this.ui.showTip(id, '', t(toMark ? 'aim.moveTo' : id === 'move' ? 'aim.box' : id === 'remove' ? 'aim.remove' : m.brush ? 'aim.brush' : m.paint ? 'aim.paint' : 'aim.tap')); // 正照着标记做：说明只留一行，别盖住标记
      else if (m) this.ui.showTip(id, descOf(id, true), t(m.brush ? 'aim.brush' : m.paint ? 'aim.paint' : 'aim.tap'));
      else this.ui.showTip(id, '', t(id === 'move' ? 'aim.box' : 'aim.remove'));
    }
    this.refreshHover();
    // 照着提示来搬家的：替玩家先圈中那栋房子，再点一下亮着的格子就能看搬过去的样子
    const w = this.where;
    if (this.tool === 'move' && w && w.tool === 'move' && w.home && this.world.cell(w.home.x, w.home.z).s.length) {
      this.startPend({ x0: w.home.x, z0: w.home.z, x1: w.home.x, z1: w.home.z }, true);
    }
  }

  rotate() {
    if (this.tool === 'move') {
      this.rotateSelection();
      return;
    }
    if (!this.tool || !MOD[this.tool] || !MOD[this.tool].rot) return;
    this.rot = (this.rot + 1) % 4;
    this.rotOverride = true;
    this.audio.rotate();
    this.refreshHover();
  }

  // 按住拖动连着摆的那一笔收尾：接着拖不会再摆，要重新按下
  endStroke() {
    this.painting = false;
    this.strokePushed = false;
    this.sweep = null;
    clearTimeout(this.holdTimer);
  }

  // 手机上点了一下、还没确认的位置作废：撤销以后，原来瞄着的东西可能已经不是那一样了
  dropAim() {
    if (!this.aim) return;
    this.aim = null;
    this.ui.setAim(null);
  }

  // 一步撤销，除了岛的样子还要记：谁住哪（不然有人会留在后来挪去的那间，一样满意就不搬），
  // 新想法成了没有（不然放一下再撤销，东西没了，想法还算实现，白得一分）。旅客也一样
  moment() {
    const people = new Map(this.roster.map(({ spec, homeKey, bonus, done }) => [spec.id, { homeKey, bonus, done }]));
    return { world: this.world.serialize(), people, guests: this.visitors.moment() };
  }

  backTo({ world, people, guests }) {
    this.world.load(world);
    this.visitors.backTo(guests);
    for (const r of this.roster) {
      const was = people.get(r.spec.id);
      if (!was) continue; // 那时还没上岛
      r.homeKey = was.homeKey;
      if (r.bonus === was.bonus) r.done = was.done;
    }
  }

  pushUndo(snap = this.moment()) {
    this.ui.dropUndoToast();
    this.undoStack.push(snap);
    if (this.undoStack.length > 120) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo() {
    if (!this.undoStack.length) return;
    this.ui.dropUndoToast();
    this.endStroke();
    this.clearSelection();
    this.dropAim();
    this.redoStack.push(this.moment());
    this.backTo(this.undoStack.pop());
    this.audio.undo();
    this.commit('bulk', true);
  }

  redo() {
    if (!this.redoStack.length) return;
    this.endStroke();
    this.clearSelection();
    this.dropAim();
    this.undoStack.push(this.moment());
    this.backTo(this.redoStack.pop());
    this.audio.redo();
    this.commit('bulk', true);
  }

  // ---------- 悬停与摆放 ----------

  // 把拾取结果翻译成"这一下点下去会发生什么"
  computeHover(pick) {
    const tool = this.tool;
    if (!pick || !tool) return null;
    const { x, z } = pick;
    const c = this.world.cell(x, z);

    if (tool === 'remove') {
      // 触屏上瞄准以后又撤销过的话，那个阳台可能已经不在了
      if (pick.balcony && c.s[pick.balcony.level]?.b[pick.balcony.dir]) return { kind: 'removeBalcony', x, z, level: pick.balcony.level, dir: pick.balcony.dir, valid: true };
      if (c.s.length) return { kind: 'remove', x, z, level: c.s.length - 1, solid: true, tall: SOLO[c.s[0].t] || 1, valid: true };
      // 拆了这一格，更外面的桥或水上小屋就悬空了：得先拆外面的
      if (c.g && this.world.wouldStrand(x, z)) return { kind: 'remove', x, z, level: 0, valid: false, reason: t('why.strand') };
      if (c.g) return { kind: 'remove', x, z, level: 0, solid: false, valid: true };
      return { kind: 'remove', x, z, level: 0, valid: false, reason: t('hint.nothing') };
    }

    if (tool === 'balcony') {
      let level;
      let dir;
      if (pick.balcony) {
        level = pick.balcony.level;
        dir = pick.balcony.dir;
      } else if (pick.face >= 0 && !this.rotOverride) {
        // 指着哪面墙，阳台就装在哪面墙上
        level = pick.level;
        dir = pick.face;
        this.rot = dir;
      } else {
        level = pick.face >= 0 ? pick.level : Math.max(0, c.s.length - 1);
        dir = this.rot;
      }
      const r = this.world.check('balcony', x, z, { level, dir });
      return { kind: 'place', type: 'balcony', x, z, level, dir, rot: true, valid: r.ok, reason: r.reason };
    }

    // 粉刷：刷墙时指着哪一层就刷哪一层，刷屋顶不管指着哪儿都是这栋楼的顶
    const m = MOD[tool];
    if (m && m.brush) {
      const level = m.brush === 'roof' ? Math.max(0, c.s.length - 1) : pick.level;
      const p = this.world.checkPaint(m.brush, x, z, level, m.color);
      return { kind: 'paint', type: tool, brush: m.brush, color: m.color, x, z, level, valid: p.ok, reason: p.reason };
    }

    const r = this.world.check(tool, x, z);
    const level = r.ok ? r.level : SOLIDS.includes(tool) ? Math.min(this.world.heightOf(c), 4) : 0;
    const dir = tool === 'dock' ? this.world.dockDir(x, z) : tool === 'stilt' ? this.world.shoreDir(x, z, true) : this.rot;
    return { kind: 'place', type: tool, x, z, level, dir, rot: !!MOD[tool].rot, valid: r.ok, reason: r.reason };
  }

  refreshHover() {
    if (this.touch) {
      // 触屏没有悬停：预览跟着"点中的位置"走
      const on = this.started && this.tool && this.tool !== 'move' && this.aim;
      this.setHover(on ? this.computeHover(this.aim) : null);
      return;
    }
    if (!this.mouse || !this.mouse.inside || !this.started || this.drag) {
      this.peek = null;
      this.setHover(null);
      return;
    }
    if (this.tool === 'move') {
      this.peek = null;
      this.setHover(null);
      this.moveHint();
      return;
    }
    const pick = this.pickMouse(this.mouse.x, this.mouse.y);
    this.peek = pick; // 鼠标指着哪一格：那一格里住的人会亮出标签（没选工具时也一样）
    const pk = pick ? `${pick.x},${pick.z},${pick.level},${pick.face}` : '';
    if (pk !== this.pickKey) {
      this.pickKey = pk;
      this.rotOverride = false;
      this.quietPick = null;
    }
    const h = this.computeHover(pick);
    // 刚在这儿放好，鼠标还没挪开：不接着说"这里已经有了"，不然像是没放成
    this.setHover(h && !h.valid && pk && pk === this.quietPick ? null : h);
  }

  setHover(h) {
    const key = h ? `${h.kind}|${h.type}|${h.x}|${h.z}|${h.level}|${h.dir}|${h.valid}` : '';
    if (key !== this.hoverKey) {
      const moved = !!h && !!this.hoverKey;
      this.hoverKey = key;
      this.updatePreview(h);
      if (moved && h.valid) this.audio.snap();
    }
    this.hover = h;
    this.view.setHover(h);
    if (this.touch) {
      this.ui.setHint(null);
      this.refreshAim();
      return;
    }
    if (!h || !this.mouse) {
      this.ui.setHint(null);
      return;
    }
    this.ui.setHint(this.hoverText(h), this.mouse.x, this.mouse.y, !h.valid);
  }

  // 预览旁边的一句话：放不了的原因，或者朝向、第几层
  hoverText(h) {
    if (!h.valid) return h.reason;
    // 写出颜色的名字：有的颜色光看不好分（红绿色弱的玩家更是）
    if (h.kind === 'paint') {
      const c = this.world.cell(h.x, h.z);
      const now = h.brush === 'roof' ? this.world.roofOf(c) : c.s[h.level].c;
      const text = `${nameOf(h.type)} · ${t('hint.paintNow', nameOf(h.brush + now))}`;
      return h.brush === 'wall' && c.s.length > 1 ? `${text} · ${t('hint.floor', h.level + 1)}` : text;
    }
    if (h.type === 'balcony') return `${t('hint.facing', h.dir)} · ${t('hint.floor', h.level + 1)}`;
    if (h.kind === 'place' && h.rot) return t('hint.facing', h.dir);
    if (h.kind === 'place' && h.level >= 1) return t('hint.floor', h.level + 1);
    return '';
  }

  // 摆放前先在副本上算一遍，让居民的表情和繁荣度提前变化
  updatePreview(h) {
    if (!h || !h.valid) {
      this.ui.setPreview(null);
      return;
    }
    const w = this.world.clone();
    this.applyTo(w, h);
    const res = this.evaluate(w);
    this.ui.setPreview([...this.foresee(res), ...this.visitors.preview(w)]);
  }

  // 预览里写什么。会到“惊喜”的不点破，只说他看样子会很喜欢（love）：那个心愿卡片上只有一句线索，放下去才揭晓。
  // 会掉下来的照实说，免得误拆
  foresee(res) {
    return res.map((r, i) => ({ id: r.id, tier: r.tier, love: r.tier > 2 && this.results[i].tier < 3, bonus: !!(r.bonus && r.bonus.done) }));
  }

  applyTo(w, h) {
    if (h.kind === 'place') w.apply(h.type, h.x, h.z, { level: h.level, dir: h.dir });
    else if (h.kind === 'paint') w.paint(h.brush, h.x, h.z, h.level, h.color);
    else if (h.kind === 'removeBalcony') w.removeBalcony(h.x, h.z, h.level, h.dir);
    else w.remove(h.x, h.z);
  }

  act(h, quiet = false) {
    if (!h) return false;
    if (!h.valid) {
      if (!quiet) {
        this.view.rejectGhost();
        this.audio.invalid();
        if (h.reason) this.ui.toast(h.reason);
      }
      return false;
    }
    if (!this.strokePushed) {
      this.pushUndo();
      this.strokePushed = true;
      if (h.kind === 'place') this.idle.tries++;
    }
    const was = { p: this.prosperity, tiers: { ...this.tiers } };
    this.applyTo(this.world, h);
    if (h.kind === 'place') this.audio.place(h.level, !SOLIDS.includes(h.type), h.type === 'balcony' || this.view.calm ? 0 : 0.11);
    else if (h.kind === 'paint') this.audio.place(h.level, true);
    else this.audio.remove();
    this.commit('place');
    if (!this.touch) {
      this.quietPick = this.pickKey;
      this.refreshHover();
    }
    if (h.kind === 'place') {
      this.visitors.onBuilt(h.type);
      if (!this.sweep) this.offerBack(was); // 能拖着铺的路、花园这些不会碍着谁
    } else if (h.kind !== 'paint') this.offerBack(was, t('toast.removed'));
    return true;
  }

  // 手机上没有撤销键（给画面腾地方），竖着横着都一样：放下、搬完、拆掉以后繁荣度反而往下掉了，就在提示里说清是谁变差了，给一次反悔。
  // was：动手前的繁荣度和各人的满意程度。plain：没人变差也要给反悔时说的话（拆掉了）
  offerBack(was, plain = '') {
    if (!this.touch || !this.ui.phone.matches || !this.undoStack.length) return; // 正好升级、岛长大了的，撤销记录已经清空
    const [worst] = this.prosperity < was.p ? this.results.filter((r) => r.tier < (was.tiers[r.id] || 0)).sort((a, b) => a.tier - b.tier) : [];
    const text = worst ? t(worst.tier ? 'toast.worse' : 'toast.homeless', this.residents.find((r) => r.def.id === worst.id).def.name) : plain;
    if (text) this.ui.toast(text, worst ? 6 : 4, { label: t('act.undo'), run: () => this.undo(), once: true, undo: true });
  }

  // ---------- 圈选与整块移动 ----------

  clearSelection() {
    if (!this.sel && !this.selDrag) return;
    this.sel = null;
    this.selDrag = null;
    this.pend = null; // 还没按"确定"的搬动作废，东西回到原处
    this.view.setSelection(null);
    this.ui.setPreview(null);
    this.refreshAim();
  }

  inSel(p) {
    const s = this.sel;
    return !!s && !!p && p.x >= s.x0 && p.x <= s.x1 && p.z >= s.z0 && p.z <= s.z1;
  }

  // 居民名单的副本：住处在被搬走的格子上的，住处跟着改到新位置。pairs：[{ from, to }]
  rosterMoved(pairs) {
    const to = new Map(pairs.map((p) => [`${p.from.x},${p.from.z}`, p.to]));
    return this.roster.map((r) => {
      if (!r.homeKey) return r;
      const [x, z, lv] = r.homeKey.split(',').map(Number);
      const dst = to.get(`${x},${z}`);
      return dst ? { ...r, homeKey: `${dst.x},${dst.z},${lv}` } : r;
    });
  }

  // 真正把一批格子搬到新位置（turns：顺时针转几个 90°），圈选框跟到 rect
  applyRelocation(pairs, turns, rect) {
    const before = this.moment();
    this.world.relocate(pairs, turns);
    if (this.world.serialize() !== before.world) this.pushUndo(before); // 原地转一圈、什么都没变的，不占一步撤销
    // 住在里面、站在上面的居民跟着一起走
    const to = new Map(pairs.map((p) => [`${p.from.x},${p.from.z}`, p.to]));
    this.roster = this.rosterMoved(pairs);
    this.visitors.moved(to);
    for (const res of [...this.residents, ...this.visitors.guests.map((v) => v.fig)]) {
      const indoors = res.state === 'inside' || res.state === 'perch';
      const at = indoors && res.homeKey ? res.homeKey.split(',').slice(0, 2).join(',') : `${res.x},${res.z}`;
      const dst = to.get(at);
      if (!dst) continue;
      if (indoors && turns) {
        res.homeKey = ''; // 房子转了向：先出来，再自己走回去
      } else {
        const [fx, fz] = at.split(',').map(Number);
        res.shift(dst.x - fx, dst.z - fz);
      }
    }
    this.sel = rect;
    this.view.setSelection(rect, 'idle');
    this.audio.place(0, false);
    const was = { p: this.prosperity, tiers: { ...this.tiers } };
    this.commit('move');
    this.offerBack(was);
    this.view.settle(pairs.map((p) => p.to));
  }

  // ---- 搬动（触屏和电脑一样）：圈好以后，拖动和转向都只改一份"打算"，画面上能看到搬过去的样子，
  // 世界本身不动；按"确定"才真的搬，按取消就当没动过 ----

  // forHim：照着提示替玩家先圈中的，不弹那条用法说明
  startPend(rect, forHim = false) {
    const cells = this.world.occupied(rect.x0, rect.z0, rect.x1, rect.z1);
    this.pend = { cells, cur: cells.map((p) => ({ x: p.x, z: p.z })), rect: { ...rect }, turns: 0, flip: false, valid: true, reason: '', changed: false, forHim };
    this.showPend();
    if (!this.selTipShown && !forHim) {
      this.selTipShown = true;
      this.ui.toast(t(this.touch ? 'toast.pend' : 'toast.selected'), 4.5);
    }
  }

  // 按现在的打算算一遍：放不放得下、居民会怎么想；再把预览画出来。放不下不拦着，框变红
  showPend() {
    const p = this.pend;
    if (!p) return;
    const pairs = p.cells.map((c, i) => ({ from: c, to: p.cur[i] }));
    p.changed = p.turns % 4 !== 0 || pairs.some((q) => q.from.x !== q.to.x || q.from.z !== q.to.z);
    p.valid = true;
    p.reason = '';
    let res = null;
    if (p.changed) {
      const w = this.world.clone();
      const r = w.relocate(pairs, p.turns % 4);
      p.valid = r.ok;
      p.reason = r.reason || '';
      if (r.ok) res = evaluateAll(w, this.rosterMoved(pairs));
    }
    this.ui.setPreview(res && this.foresee(res));
    this.sel = p.rect;
    this.view.setCarry(p.rect, !p.valid ? 'bad' : p.changed ? 'ok' : 'idle', pairs, p.turns);
    this.moveHint();
  }

  // 正抬着提示里说的那栋房子时，(x, y) 点的是哪块标着的空地。没点中就是 null
  moveMark(x, y) {
    const p = this.pend;
    const w = this.where;
    if (!p || !w || w.tool !== 'move' || !w.home) return null;
    if (p.rect.x0 !== p.rect.x1 || p.rect.z0 !== p.rect.z1 || p.cells[0].x !== w.home.x || p.cells[0].z !== w.home.z) return null; // 玩家自己另圈了一块
    let best = null;
    let least = SNAP_MARK;
    for (const m of w.put) {
      const q = this.view.project(this.view.cellCenter(m.x, m.z));
      const d = Math.hypot(q.x - x, q.y - y);
      if (d < least) [best, least] = [m, d];
    }
    return best;
  }

  // 点了标着的空地，就先摆到那儿看看。没点中返回 false
  sendTo(x, y) {
    const best = this.moveMark(x, y);
    if (!best) return false;
    const p = this.pend;
    p.cur = [{ x: best.x, z: best.z }];
    p.rect = { x0: best.x, z0: best.z, x1: best.x, z1: best.z };
    this.showPend();
    this.audio.snap();
    return true;
  }

  // 按"确定"（电脑上按 Enter 也行）：真的搬过去，然后退出搬动。框是红的（放不下）就只弹一句原因，留在原地让玩家接着挪
  confirmMove() {
    const p = this.pend;
    if (!p) return;
    if (!p.valid) {
      this.audio.invalid();
      if (p.reason) this.ui.toast(p.reason);
      return;
    }
    this.pend = null;
    this.ui.setPreview(null);
    if (p.changed) {
      this.applyRelocation(
        p.cells.map((c, i) => ({ from: c, to: p.cur[i] })),
        p.turns % 4,
        p.rect,
      );
    }
    this.clearSelection();
    if (this.tool === 'move') this.selectTool('move');
  }

  // 把圈住的一块原地顺时针转 90°。转过去放不放得下都照转：放不下时框变红
  rotateSelection() {
    const p = this.pend;
    const d = this.selDrag;
    // 电脑上可以一边拖着一边按 R
    if (!p || (d && (this.touch || d.mode !== 'pend'))) return;
    const r = rotateRect(p.rect, p.cur, p.flip);
    p.rect = r.rect;
    p.cur = r.pts;
    p.flip = !p.flip;
    p.turns++;
    this.audio.rotate();
    this.showPend();
  }

  moveDown(e) {
    const p = this.view.pickGround(e.clientX, e.clientY);
    if (this.pend) {
      // 按在框里、按在抬着的东西身上，都是拖着它走
      if (p && (this.inSel(p) || this.view.hitsLifted(e.clientX, e.clientY))) {
        this.selDrag = { mode: 'pend', ax: p.x, az: p.z, dx: 0, dz: 0, sx: e.clientX, sy: e.clientY };
        this.audio.snap();
        this.moveHint();
        return;
      }
      // 按在框外：触屏上不算数（单指照常移动画面，找地方放）；电脑上是不搬了，东西回原处，重新圈
      if (this.touch) {
        // 替玩家圈中的那栋还没动过，手指却按在别的东西上：想搬的是那一样，改圈它
        const other = this.pend.forHim && !this.pend.changed && !this.moveMark(e.clientX, e.clientY) && this.view.pick(e.clientX, e.clientY, true);
        if (!other || !(other.thing || this.world.cell(other.x, other.z).s.length)) return;
      } else if (this.sendTo(e.clientX, e.clientY)) {
        return;
      }
      this.clearSelection();
    }
    if (!p) return;
    // 按在房子（或者树、水井）身上，圈的就是它：高处的墙和屋顶，画面上是叠在后面几格的地面前头的，不能照地面算
    const hit = this.view.pick(e.clientX, e.clientY, true);
    const on = hit && (hit.thing || this.world.cell(hit.x, hit.z).s.length) ? hit : null;
    const a = on || p;
    // from：从它们身上拖起的，按拖了多远来数格子，屋顶拖到屋顶也对得上
    this.selDrag = { mode: 'box', ax: a.x, az: a.z, from: on && p, sx: e.clientX, sy: e.clientY };
    this.sel = { x0: a.x, z0: a.z, x1: a.x, z1: a.z };
    this.view.setSelection(this.sel, 'box');
    this.moveHint();
  }

  moveMove(e) {
    const d = this.selDrag;
    const p = d && this.view.pickGround(e.clientX, e.clientY);
    if (d && d.mode === 'pend') {
      const q = this.pend;
      if (!p || !q) return;
      const dx = p.x - d.ax;
      const dz = p.z - d.az;
      if (dx === d.dx && dz === d.dz) {
        if (!this.touch) this.moveHint(); // 小提示跟着鼠标走
        return;
      }
      const sx = dx - d.dx;
      const sz = dz - d.dz;
      d.dx = dx;
      d.dz = dz;
      q.cur = q.cur.map((c) => ({ x: c.x + sx, z: c.z + sz }));
      q.rect = { x0: q.rect.x0 + sx, z0: q.rect.z0 + sz, x1: q.rect.x1 + sx, z1: q.rect.z1 + sz };
      this.showPend();
      if (q.valid) this.audio.snap();
      return;
    }
    // 手指难免抖一下，挪出一小段才算在拖
    if (d && d.mode === 'box' && !d.moved) d.moved = Math.hypot(e.clientX - d.sx, e.clientY - d.sy) >= TAP_SLOP;
    if (p && d.mode === 'box' && d.moved) {
      if (d.from) {
        const to = (at, by) => Math.min(SIZE - 1, Math.max(0, at + Math.round(by)));
        p.x = to(d.ax, p.fx - d.from.fx);
        p.z = to(d.az, p.fz - d.from.fz);
      }
      const s = { x0: Math.min(d.ax, p.x), z0: Math.min(d.az, p.z), x1: Math.max(d.ax, p.x), z1: Math.max(d.az, p.z) };
      const o = this.sel;
      if (s.x0 !== o.x0 || s.z0 !== o.z0 || s.x1 !== o.x1 || s.z1 !== o.z1) {
        this.sel = s;
        this.view.setSelection(s, 'box');
        this.audio.snap();
      }
    }
    this.moveHint();
  }

  moveUp(cancelled = false) {
    const d = this.selDrag;
    this.selDrag = null;
    if (!d) return;
    if (d.mode === 'pend') {
      // 没拖，只是点了一下：点的是标着的格子（被抬着的房子挡住了一半也算），就摆过去看看
      if (!d.dx && !d.dz && !cancelled) this.sendTo(d.sx, d.sy);
      this.moveHint(); // 预览着的拖动：松手不算放下，等按"确定"
      return;
    }
    const s = this.sel;
    if (!this.world.occupied(s.x0, s.z0, s.x1, s.z1).length) {
      this.clearSelection();
    } else {
      this.audio.click();
      this.startPend(s);
    }
  }

  // 搬动工具跟在鼠标旁边的小提示
  moveHint() {
    this.refreshAim();
    if (this.touch) {
      this.ui.setHint(null);
      return;
    }
    const m = this.mouse;
    if (!m || !m.inside) {
      this.ui.setHint(null);
      return;
    }
    const d = this.selDrag;
    const p = this.pend;
    let text = '';
    let bad = false;
    if (d && d.mode === 'box') {
      text = `${this.sel.x1 - this.sel.x0 + 1} × ${this.sel.z1 - this.sel.z0 + 1}`;
    } else if (p && p.changed && !p.valid) {
      // 放不下：拖着的时候说原因，松着手的时候说怎么办
      bad = true;
      text = d ? p.reason : t('hint.pendBad');
    } else if (d) {
      text = '';
    } else if (!this.sel) {
      text = t('hint.box');
    } else if (this.inSel(this.view.pickGround(m.x, m.y))) {
      text = t(p && p.changed ? 'hint.confirm' : 'hint.moveOrRotate');
    }
    this.ui.setHint(text, m.x, m.y, bad);
  }

  // 世界或居民名单发生变化之后统一走这里
  // mode：'place' 玩家摆放或拆除；'move' 整块搬动；'arrive' 来了新居民；'idea' 有人冒出新想法；'bulk' 撤销、重做、重置
  // hold：撤销、重做，各人照当时记着的住处住回去（见 evaluateAll）
  commit(mode, hold = false) {
    const was = this.prosperity;
    if (mode === 'place' || mode === 'move' || mode === 'bulk') this.worldVer++;
    this.results = this.evaluate(this.world, hold);
    this.visitors.evaluate(mode);
    const ctx = this.ctx();
    const info = this.view.sync(this.world, ctx, mode === 'bulk' ? 'bulk' : mode === 'move' ? 'instant' : 'place');
    if (mode === 'place' && info.grown > 0) setTimeout(() => this.audio.grow(info.grown), 170);
    // 只有玩家亲手摆放、搬动引起的变化才庆祝或叹气
    if (mode === 'place' || mode === 'move') this.handleWishChanges();
    this.greetYards(ctx.yards, mode);
    this.adoptResults();
    this.checkLevel();
    this.ui.setWishes(this.cards());
    // 放下一样以后，剩下的地方要重新标（不标地方的，重新问他还缺什么）：留到下一帧（tickWhere），放下去的这一帧少算一点
    if (this.where) this.where.stale = true;
    if (this.ask) this.ask.stale = true;
    this.refreshProsperity();
    // 玩家亲手摆放、拆除、搬动让繁荣度变了：在数字旁边弹一下"+1"（一次满足好几个愿望就是 +2、+3）
    if ((mode === 'place' || mode === 'move') && this.prosperity !== was) this.ui.popProsper(this.prosperity - was);
    if (this.prosperity > was) this.idle = { tries: 0, secs: 0 };
    this.ui.setUndoState(this.undoStack.length > 0, this.redoStack.length > 0);
    this.audio.setIntensity(this.world.count());
    this.hoverKey = null; // 不等于任何落点（包括"没有落点"）：下面这一步一定会把预览重算或收起
    this.refreshHover();
    this.queueSave();
  }

  // 评估结果里和画面有关的部分：哪些房子住着人，哪些阳台放躺椅，哪些花园放长椅、哪些菜地有人照看，
  // 谁家该摆出自己的东西（住得满意才有，惊喜了更多一样，见 charms.js），哪几个院子挂彩旗（四周住着至少两户）
  ctx(results = this.results, world = this.world) {
    const chairs = new Map();
    const benches = new Map();
    const charms = new Map();
    const homes = [];
    for (const r of results) {
      if (r.tier < 1) continue;
      const h = r.home;
      homes.push(h);
      if (r.tier > 1) charms.set(`${h.x},${h.z},${h.level}`, { id: r.id, lv: r.tier - 1 });
      if (h.dir !== undefined) chairs.set(`${h.x},${h.z},${h.level},${h.dir}`, r.tier);
      if (r.spot) {
        const k = `${r.spot.x},${r.spot.z}`;
        benches.set(k, Math.max(benches.get(k) || 0, r.tier));
      }
    }
    const around = new Map(); // 院子 → 四周住着几户
    for (const h of homes) {
      for (const d of DIRS) if (world.yardAt(h.x + d.x, h.z + d.z)) around.set(`${h.x + d.x},${h.z + d.z}`, (around.get(`${h.x + d.x},${h.z + d.z}`) || 0) + 1);
    }
    const yards = new Set([...around].filter(([, n]) => n > 1).map(([k]) => k));
    return { chairs, benches, charms, homes, yards };
  }

  handleWishChanges() {
    let chimes = 0;
    let asks = 0;
    this.results.forEach((r, i) => {
      const before = this.tiers[r.id] || 0;
      const res = this.residents[i];
      const bonusNow = !!(r.bonus && r.bonus.done);
      if (r.tier > before) {
        const delay = 380 + chimes++ * 260;
        setTimeout(() => this.audio.wish(r.tier), delay);
        if (r.home) setTimeout(() => this.view.cheer(r.home.x, r.home.z, r.home.level), delay - 80);
        res.say(r.text, 6.5);
        setTimeout(() => this.rejoice(res), delay - 80);
        this.ui.celebrate(r.id);
        // 头一次住下来是好事，不报那个听着勉强的评价
        this.ui.toast(!before && r.tier === 1 ? t('toast.housed', res.def.name) : t('toast.tier', res.def.name, t('tier', r.tier)));
      } else if (r.tier < before) {
        if (!chimes) setTimeout(() => this.audio.sigh(), 300);
        res.say(r.text, 5.5);
      } else if (bonusNow && !this.bonusDone[r.id]) {
        const delay = 380 + chimes++ * 260;
        setTimeout(() => this.audio.wish(2), delay);
        if (r.home) setTimeout(() => this.view.cheer(r.home.x, r.home.z, r.home.level), delay - 80);
        res.say(r.bonus.doneSay, 6.5);
        setTimeout(() => {
          this.rejoice(res);
          // 和谁有关的想法，那个人也一起高兴
          const mate = this.residents.find((o) => o.def.id === this.roster[i].bonus?.id);
          if (mate) mate.cheer();
        }, delay - 80);
        this.ui.celebrate(r.id);
        this.ui.toast(t('toast.bonusDone', res.def.name));
      } else if (!r.tier && !before && r.lead && !this.leads[r.id] && asks++ < 2) {
        // 刚盖出一处他能考虑的房子，只是还差点什么：让他说出来，不然新手盖完第一间房什么反应都没有
        res.say(this.ownLine(i), 6.5);
        this.ui.celebrate(r.id);
      }
    });
  }

  // 刚有了一个热闹的院子（彩旗挂上了）：说一声，冒几点光，附近的人看过来。同一个院子只说一次
  greetYards(yards, mode) {
    const fresh = [...yards].filter((k) => !this.yardsSeen.has(k));
    for (const k of fresh) this.yardsSeen.add(k);
    if (!fresh.length || !['place', 'move', 'arrive'].includes(mode)) return;
    const [x, z] = fresh[0].split(',').map(Number);
    const { world } = this;
    setTimeout(
      () => {
        if (this.world !== world || !world.yardAt(x, z)) return; // 这会儿又拆了，或者重新开始了
        this.audio.idea();
        this.view.sparkle(x, z, 0.5);
        this.ui.toast(t('toast.yard'), 3.2);
        const at = this.view.cellCenter(x, z);
        for (const o of this.residents) if (o.outside && o.pos.distanceTo(at) < 4) o.glance(at.x, at.z);
      },
      mode === 'arrive' ? 3600 : 520, // 新人上岛那句提示先让人看完
    );
  }

  // 愿望达成的人高兴得蹦几下，近处的人转过来看
  rejoice(res) {
    res.cheer();
    for (const o of this.residents) if (o !== res && o.outside && o.pos.distanceTo(res.pos) < 3) o.glance(res.pos.x, res.pos.z);
  }

  // 点居民卡片：镜头移到他的家（没有家就移到本人），并让他再说一遍想法
  focusResident(id) {
    const i = this.roster.findIndex((r) => r.spec.id === id);
    if (i < 0) {
      // 刚才问的是居民：给他标的地方、亮着的模块先收起来，不然和旅客说的对不上
      this.showWhere('');
      this.dropAsk();
      this.visitors.focus(id);
      return;
    }
    this.visitors.asked = '';
    const res = this.residents[i];
    const r = this.results[i];
    this.audio.click();
    this.ui.beckon(''); // 已经看到他了，头像不用再亮着
    if (this.guide && this.guide.now === 'done') this.guide.end(); // 引路最后一句就是请玩家点头像：点了就算看完
    // 住得满意、但还有没实现的新想法时，说新想法
    const thinking = r.tier >= 2 && r.bonus && !r.bonus.done;
    const plan = this.spotsFor(i);
    const room = this.marksOn ? null : plan.room; // 不标地方时，他说的“那边有间空房”
    let pair = null; // 想法里说到的两家
    if (r.home) {
      const p = this.view.cellCenter(r.home.x, r.home.z);
      // 这个想法和另一位有关：两家一起闪，镜头停在中间，一眼看得出该怎么挪
      const mate = thinking && this.results.find((o) => o.home && o.id === this.roster[i].bonus.id);
      if (mate) {
        p.lerp(this.view.cellCenter(mate.home.x, mate.home.z), 0.5);
        this.view.ping(mate.home, 1);
        pair = [r.home, mate.home];
      }
      this.view.focusOn(p.x, p.z);
      this.view.ping(r.home);
    } else if (r.eye) {
      // 还没住下，但有一间看中的：让玩家看那间。他说的是另一间空房，就看他说的那间
      const at = plan.room || r.eye;
      const p = this.view.cellCenter(at.x, at.z);
      this.view.focusOn(p.x, p.z);
      if (!room) this.view.ping(at);
    } else {
      this.view.focusOn(res.pos.x, res.pos.z);
    }
    this.pointFor(i, plan);
    this.showWhere(id, plan);
    if (this.where) this.where.frame = 'now';
    // 没有标记的想法，全靠看清是哪两家：有一家在画面外（玩家放大了，或者被界面挡着）就退远一点，两家都露出来
    else if (pair && !pair.every((h) => this.inView([h]))) this.leanTo(pair, 0);
    if (room) this.view.ping(room, 1, SAY_SECS); // 一直闪到他说完，不然不知道说的是哪间
    this.tellWant(i, plan);
    const tool = this.pointOf(i, plan);
    this.ask = tool && !this.marksOn ? { id, tool, room, frame: !!room, tell: plan.tell, tier: r.tier } : null;
    this.tellMarksOff(id, plan);
  }

  // 第 i 位缺的东西该拿哪样模块（还没解锁就是 ''）。补什么都没用，是地方不对或者有东西碍着他：指搬动
  pointOf(i, plan) {
    const r = this.results[i];
    const point = plan.tool || (r.tier < 2 && (r.home || r.eye) ? 'move' : '');
    return point === 'move' || this.unlocked.has(point) ? point : '';
  }

  pointFor(i, plan) {
    this.ui.pointTool(this.pointOf(i, plan), !!this.tool, this.marksOn ? WHERE_SECS : ASK_SECS); // 标着地方的，和标记一起收
  }

  // 他说有间空房还空着：镜头把他家和那间都框进来。等到下一帧才做，那时卡片已经打开，知道哪一块没给盖住
  frameRoom() {
    const { id, room } = this.ask;
    this.ask.frame = false;
    const { home } = this.results.find((r) => r.id === id) || {};
    const cells = [home, room].filter(Boolean);
    const cell = this.touch && this.ui.phone.matches ? LEAN_CELL : 0;
    const area = this.ui.openArea(true);
    if (cell || !cells.every((c) => this.inView([c], area))) this.leanTo(cells, cell, area);
    if (!this.inView([room], area)) this.leanTo([room], cell, area); // 两家离得太远，一屏装不下：只管那间
  }

  // 第 i 位说出他缺什么，说的要和亮着的按钮是同一件事。手机上屏幕小，气泡会压住刚圈出来的地方（或者他说的那间空房）：
  // 这时这句话写进上面的卡片，岛上不冒气泡
  tellWant(i, plan) {
    const r = this.results[i];
    const how = this.where ? plan.say : plan.tell;
    let line = how || r.text;
    if (r.tier >= 2 && r.bonus && !r.bonus.done) {
      line = r.bonus.say;
      // 附近怎么放都不成、得换个地方住的：只说想法，和亮着的“搬动”对不上
      if (plan.tool === 'move') line += (getLang() === 'en' ? ' ' : '') + how;
    }
    const card = (!!this.where || (!this.marksOn && !!plan.room)) && this.ui.phone.matches;
    this.ui.setQuote(r.id, card ? line : '');
    this.residents[i].say(line, card ? 0 : SAY_SECS);
  }

  // 放下（拆掉）了一样：标记照现在的样子重新标。他满意了就收起来；接下来要换别的模块的，按钮和话也跟着换，
  // 不然手里还拿着花园、地上亮的却是该放灯柱的地方，玩家会照着放成花园
  remark() {
    const { id, tool, tier, late } = this.where;
    const i = this.roster.findIndex((r) => r.spec.id === id);
    const r = this.results[i];
    if (!r || (tier < 2 && r.tier >= 2)) {
      this.showWhere('');
      this.ui.pointTool('');
      return;
    }
    // 放下这一样，小岛正好升过了标地方的那几级（多半是他刚住下，还缺别的）：标记到此为止，换成不标地方的办法接着问。
    // 不然标记和按钮一起没了，像是坏了
    if (!this.marksOn) {
      this.showWhere('');
      this.ask = { id, tool, room: null, frame: false, tell: '', tier, stale: true };
      return;
    }
    const plan = this.spotsFor(i);
    this.showWhere(id, plan);
    if (!this.where || (this.where.tool === tool && !late)) return;
    this.pointFor(i, plan);
    if (this.lvCard > 0) {
      this.where.late = true; // 升级的牌子正盖着：岛上先标好，话和卡片等它收起来再给他看
      return;
    }
    if (this.ui.phone.matches) this.ui.openWish(id); // 拿起模块时收起的卡片，换了一件事要再给他看
    this.tellWant(i, plan);
  }

  // 不标地方时（4 级以后默认这样）也接着问：放好一样，他还差别的，就亮下一样、换一句话；满意了、想法实现了就收起来。
  // 要补的还是那一样就不出声，免得每放一次都念叨。搬动例外：挪开了树，可能还有口井碍着
  reask() {
    const { ask } = this;
    ask.stale = false;
    const i = this.roster.findIndex((r) => r.spec.id === ask.id);
    const r = this.results[i];
    const plan = r && !(ask.tier < 2 && r.tier >= 2) ? this.spotsFor(i) : null;
    const tool = plan ? this.pointOf(i, plan) : '';
    if (!tool) {
      this.dropAsk();
      return;
    }
    this.tellMarksOff(ask.id, plan); // 刚从标着地方的那几级升上来的，到这儿才头一次不标
    if (tool === ask.tool && (tool !== 'move' || plan.tell === ask.tell)) return;
    // 刚满意了一截，他自己正说着话：不抢着说，只换亮着的按钮。刚住下的除外：那时他说的是头一样缺的，不一定是亮着的这样
    const hush = r.tier > ask.tier && (r.tier >= 2 || (plan.tell || r.text) === r.text);
    Object.assign(ask, { tool, room: plan.room, frame: !!plan.room, tell: plan.tell, tier: r.tier });
    this.pointFor(i, plan);
    if (hush) this.ui.setQuote(ask.id, ''); // 卡片上别还写着上一步的话
    if (this.ui.phone.matches) this.ui.openWish(ask.id); // 拿起模块时收起的卡片，换了一件事要再给他看
    if (hush) return;
    if (plan.room) this.view.ping(plan.room, 1, SAY_SECS);
    this.tellWant(i, plan);
  }

  // 不用再接着问了：按钮上的光收掉，为了看清那间空房推近过的，镜头退回去
  dropAsk() {
    this.ask = null;
    this.ui.pointTool('');
    this.leanBack();
  }

  // 手里拿的是不是他要的那一样。要挪东西的，拿拆除也算
  usesAsk() {
    const { tool, ask } = this;
    return tool === ask.tool || (ask.tool === 'move' && tool === 'remove') || (ask.tool === 'paint' && !!MOD[tool] && !!MOD[tool].brush);
  }

  // 点居民时岛上标不标地方：early 只在前几级标，always 一直标，never 不标
  get marksOn() {
    const { marks } = this.settings;
    return marks === 'always' || (marks === 'early' && this.level <= MARKS_LV);
  }

  setMarksMode(mode) {
    this.settings.marks = mode;
    this.settings.marksTipDone = true; // 自己选过了，不用再提
    this.ui.setMarksMode(mode);
    if (!this.marksOn) this.showWhere('');
    this.saveSettings();
  }

  // 过了前几级，头一次点到本来该标地方的居民：说一声往后只亮模块，不然像是提示坏了。只说这一次，想接着标的点一下就行。
  // 从老存档接着玩的没见过标记，“接着标”他听不懂：换成问他要不要标出来
  tellMarksOff(id, plan) {
    if (this.marksOn || this.guide || this.settings.marksTipDone || !(this.hasSpots(plan) || plan.bad.length)) return;
    this.settings.marksTipDone = true;
    this.saveSettings();
    const run = () => {
      this.setMarksMode('always');
      this.focusResident(id);
    };
    const seen = this.settings.marksSeen;
    this.ui.toast(seen ? t('toast.marksOff', MARKS_LV + 2) : t('toast.marksNew'), 9, { label: t(seen ? 'act.marksOn' : 'act.marksNew'), run });
  }

  // 点了某位居民：地上标出他还缺的东西能放哪儿、什么碍着他，过一会儿自己收起来。id 为空就收起
  // plan：刚算过的 spotsFor，不用再算一遍
  showWhere(id, plan = null) {
    const i = id ? this.roster.findIndex((r) => r.spec.id === id) : -1;
    this.where = null;
    this.ui.pointCam(0);
    this.ui.setMarking('');
    if (i < 0 || this.guide || !this.marksOn) {
      this.view.setMarks(null);
      if (!this.guide) this.leanBack(); // 引路时的远近归引路管
      return;
    }
    const s = plan || this.spotsFor(i);
    this.view.setMarks(s);
    if (!this.hasSpots(s) && !s.bad.length) {
      this.leanBack();
      return;
    }
    if (!this.settings.marksSeen) {
      this.settings.marksSeen = true;
      this.saveSettings();
    }
    const walls = s.tool === 'balcony' ? s.walls : s.walls.map(({ x, z, level }) => ({ x, z, level })); // 刷墙不分哪一面
    const home = this.results[i].home || this.results[i].eye;
    this.where = { id, tier: this.results[i].tier, home, left: WHERE_SECS, tool: s.tool, held: this.tool, put: s.put, walls, roofs: s.roofs, bad: s.bad, all: [home, ...s.put, ...walls, ...s.roofs, ...s.goal, ...s.bad].filter(Boolean), az: this.view.azGoal, frame: 'check' };
    this.ui.setMarking(id, this.usesMarks());
    this.ui.pointCam(this.turnToSee([...s.put, ...walls, ...s.roofs]));
  }

  // 手里这样东西是不是正照着标记在用：该用的模块；或者有东西碍着，正拿着搬动、拆除去收拾
  usesMarks() {
    const { tool, where: w } = this;
    if (!tool || !w) return false;
    if (tool === 'move' || tool === 'remove') return w.tool === tool || w.bad.length > 0;
    return tool === w.tool || (w.tool === 'paint' && !!MOD[tool].brush);
  }

  // 手机上看不清、点不准，还常被头像和卡片盖住：点开居民时推近一点，把标记放到空着的那一块。cell：一格至少要多宽（像素）
  // 标记收起来以后再回到原来那么远；中间玩家自己缩放过，就不动它
  leanIn(cell) {
    const { all, put, walls, roofs } = this.where;
    const marks = [...put, ...walls, ...roofs];
    this.leanTo(all, cell);
    // 房子、碍事的和标记离得太远，一屏装不下：只管标记
    if (marks.length && !this.marksInView()) this.leanTo(marks, cell);
  }

  leanTo(cells, cell, area = this.ui.openArea()) {
    const was = this.view.zoomGoal;
    this.view.leanIn(cells, cell, area);
    const to = this.view.zoomGoal;
    if (to !== was) this.leaned = { was: this.leaned ? this.leaned.was : was, to };
  }

  // 新手引路说到岛上这几格（guide.js）：放进空着的那一块。手机上一开头就推近，第一间房看得清、点得准；
  // 后来只在说到的地方看不见时才动镜头。走完了再拉远，把整座岛亮出来
  frameGuide(cells, first) {
    const phone = this.touch && this.ui.phone.matches;
    if (first ? phone : !this.inView(cells)) this.leanTo(cells, phone ? GUIDE_CELL : 0);
  }

  unframeGuide() {
    if (!this.leaned) return;
    const mine = Math.abs(this.view.zoomGoal - this.leaned.to) < 1e-6;
    this.leanBack();
    if (mine) this.view.focusOn(this.view.frame.x, this.view.frame.z);
  }

  // 有没有哪个标记露在外面。放下一样以后标记换了地方，一个都看不见才重新对准，不然镜头老在动
  marksInView() {
    const w = this.where;
    const marks = [...w.put, ...w.walls, ...w.roofs];
    return this.inView(marks.length ? marks : w.bad);
  }

  inView(cells, a = this.ui.openArea()) {
    return cells.some((p) => {
      const q = this.view.settled(p.x, p.z);
      return q.x > a.l && q.x < a.r && q.y > a.t && q.y < a.b;
    });
  }

  leanBack() {
    const l = this.leaned;
    this.leaned = null;
    if (l && Math.abs(this.view.zoomGoal - l.to) < 1e-6) this.view.zoomGoal = l.was;
  }

  hasSpots(s) {
    return s.put.length + s.walls.length + s.roofs.length + s.goal.length > 0;
  }

  // 这些格子要是全被楼挡着，往哪边转一下能看见最多：-1、1；现在就看得见、或者怎么转都看不见是 0
  turnToSee(list) {
    // 墙上的标记还得看得见那一层；要装阳台的，那面墙得朝着镜头
    const shown = (p, az) =>
      (p.dir === undefined || DIRS[p.dir].x * Math.sin(az) + DIRS[p.dir].z * Math.cos(az) > 0.1) &&
      !this.view.hiddenAt(p.x, p.z, az, p.level === undefined ? undefined : (p.level + 0.5) * H);
    const seen = (az) => list.filter((p) => shown(p, az)).length;
    const az = this.view.azGoal;
    if (!list.length || seen(az)) return 0;
    const [l, r] = [seen(az - Math.PI / 2), seen(az + Math.PI / 2)];
    if (!l && !r) return seen(az + Math.PI) ? 1 : 0; // 在正背后：得转两下，先往一边转
    return l > r ? -1 : 1;
  }

  // 第 i 位居民还缺的那一样该怎么补（写法见 wishes.js 的 HOWTO），只留眼下真能动手的地方
  spotsFor(i) {
    const s = planFor(this.world, this.roster, this.results, i);
    return s.tool === 'move' ? s : this.doable(s);
  }

  doable(s) {
    const { world } = this;
    if (!this.unlocked.has(s.tool)) return { ...s, put: [], walls: [], roofs: [], goal: [] };
    const m = MOD[s.tool]; // 'paint'（哪种颜色都行）不是模块
    s.put = s.put.filter((p) => world.check(s.tool, p.x, p.z).ok);
    if (m && m.brush) s.roofs = s.roofs.filter((p) => world.checkPaint('roof', p.x, p.z, 0, m.color).ok);
    if (s.tool === 'balcony') s.walls = s.walls.filter((p) => world.check('balcony', p.x, p.z, p).ok);
    return s;
  }

  // 第 i 位已经满意了，离惊喜只差眼下就放得下的一样
  nearly(i) {
    return this.results[i].tier === 2 && this.hasSpots(this.doable(dreamFor(this.world, this.roster, this.results, i)));
  }

  // 眼下最好办的那位居民：还缺的东西已经解锁、缺得最少的。能当场指出放哪儿的优先。
  // 大家都满意了，再往后升级靠新想法和惊喜：指得出地方的想法先说；剩下的想法要挪房子，一步做不到，
  // 有谁离惊喜只差一样的，先请他。没有就是 -1。
  // 算一位的提示要好几毫秒，满岛的人算下来画面会顿一下：写成一段一段的，每看完一位停一下，由 tickNudge 一帧看一位
  *seekEasiest(skip) {
    const list = [];
    this.results.forEach((r, i) => {
      const thinking = r.tier >= 2;
      if (r.id === skip || (thinking && (!r.bonus || r.bonus.done))) return;
      list.push({ i, thinking, n: thinking ? 100 : r.need.length });
    });
    list.sort((a, b) => a.n - b.n);
    // 从缺得最少的看起，遇到指得出地方的就是他
    let spare = -1;
    for (const { i, thinking } of list) {
      yield;
      const s = this.spotsFor(i);
      if (s.tool && s.tool !== 'move' && !this.unlocked.has(s.tool) && !s.bad.length) continue; // 要的东西还没解锁
      if (!s.tool && !s.bad.length && !thinking) continue;
      if (this.hasSpots(s)) return i;
      if (spare < 0) spare = i;
    }
    if (spare >= 0 && this.results[spare].tier < 2) return spare;
    const n = this.results.length;
    const from = this.results.findIndex((r) => r.id === skip); // 从上次开口的那位往后轮
    for (let k = 1; k <= n; k++) {
      const i = (from + k) % n;
      yield;
      if (this.results[i].id !== skip && this.nearly(i)) return i;
    }
    return spare;
  }

  // 每帧：玩家摆了好几样都没让谁更满意，就请一位开口。只说话、亮头像，不动镜头也不换工具，不理也没关系。
  // 还有一种停在这儿的：人住满了、也都满意，却还差一两点才升级（3 级住满也只有 10 点，要 12 点）。这时没人催，
  // 玩家会以为玩完了：每一级说一次还能做什么
  tickIdle(dt) {
    const s = this.idle;
    s.secs += dt;
    if (s.secs < NUDGE_GAP || this.guide || this.where || this.level >= MAX_LV) return;
    const calm = !this.ask && this.calmLv !== this.level && this.roster.length >= LEVELS[this.level].cap && this.results.every((r) => r.tier >= 2);
    if (s.tries < NUDGE_AFTER && !calm) return;
    this.idle = { tries: 0, secs: 0 };
    if (calm) {
      this.calmLv = this.level;
      this.ui.toast(t('toast.more', LEVELS[this.level + 1].need - this.prosperity), 7, { wait: true });
    }
    this.nudge = { it: this.seekEasiest(this.nudged), skip: this.nudged, ver: this.worldVer };
  }

  // 每帧：该请人开口了，一帧看一位，挑好了就请他说。挑到一半玩家又动手了：不打扰他，这次算了
  tickNudge() {
    const { nudge } = this;
    if (!nudge) return;
    if (nudge.ver !== this.worldVer || this.guide || this.where) {
      this.nudge = null;
      return;
    }
    const { done, value: i } = nudge.it.next();
    if (!done) return;
    this.nudge = null;
    if (i >= 0) {
      const { id } = this.results[i];
      this.nudged = id;
      this.residents[i].say(this.ownLine(i), 8);
      this.ui.beckon(id);
    } else if (nudge.skip) this.nudge = { ...nudge, it: this.seekEasiest(''), skip: '' }; // 除了上次那位没有别人：还是请他
  }

  // 没人点他、他自己开口时说什么：和点开以后的提示得是一件事，不然照着他的话放了，点开又说这儿凑不齐。
  // 这时没有亮着的按钮，也没有闪着的房子，“闪着的那间还空着”就别说了
  ownLine(i) {
    const r = this.results[i];
    const plan = this.spotsFor(i);
    // 已经满意的：想法指得出怎么办就说想法，不然先说离惊喜差的那样（和 easiest 挑人的先后一致）
    if (r.tier >= 2) return r.bonus && !r.bonus.done && (this.hasSpots(plan) || !this.nearly(i)) ? r.bonus.say : r.text;
    const { tell, room } = plan;
    return (!room && tell) || r.text;
  }

  // 他说话的气泡别压着刚标出来的地方（不标的，别压着他说的那间空房）：抬到那几处的上面。
  // 要抬太高（标记在很上头）就算了，免得看不出是谁说的
  clearMarks(p) {
    const { put, walls, roofs } = this.where || { put: [], walls: [this.ask.room], roofs: [] };
    let top = p.y;
    for (const m of [...put, ...walls, ...roofs]) {
      const at = this.view.cellCenter(m.x, m.z);
      at.y += (m.level === undefined ? (roofs.includes(m) ? this.world.heightOf(this.world.cell(m.x, m.z)) : 0) : m.level + 0.5) * H;
      const q = this.view.project(at);
      if (q.x > p.x - 40 && q.x < p.x + 250) top = Math.min(top, q.y - this.view.unit() * 0.45);
    }
    return p.y - top < 170 ? top : p.y;
  }

  // 标记还剩多久：照着拿起了那样模块的，多留一会儿
  tickWhere(dt) {
    if (this.lvCard > 0) this.lvCard -= dt;
    const clear = this.lvCard <= 0; // 没有升级的牌子盖着
    if (this.where && (this.where.stale || (this.where.late && clear))) this.remark();
    if (this.ask && this.ask.stale && clear && !this.strokePushed) this.reask(); // 按着拖的，等这一笔铺完再问
    if (this.ask && this.ask.frame) this.frameRoom();
    const w = this.where;
    if (!w) return;
    const busy = this.usesMarks(); // 正照着做：标记一直留着
    if (!busy && clear) w.left -= dt;
    if (w.frame) {
      const phone = this.touch && this.ui.phone.matches;
      if ((phone && w.frame === 'now') || !this.marksInView()) this.leanIn(phone ? LEAN_CELL : 0); // 电脑上看得清，只在标记全在画面外时挪过去
      w.frame = '';
    }
    if (w.az !== this.view.azGoal) {
      w.az = this.view.azGoal; // 转过镜头了：看得见了就不用再指按钮
      w.frame = 'now';
      this.ui.pointCam(this.turnToSee([...w.put, ...w.walls, ...w.roofs]));
    }
    // 换成了别的模块：在忙别的事了。点居民之前就拿在手里的那样不算
    const other = this.tool && !busy && this.tool !== w.held;
    if (w.left <= 0 || other) this.showWhere('');
  }

  // ---------- 认房子 ----------

  // 每帧：把住户标签摆到各家房子上。开关开着时全岛都显示；关着时只显示鼠标指着（触屏：瞄准或点中）的那一格里的住户
  updateTags(dt) {
    let peek = null;
    if (this.started) {
      if (this.touch) {
        if (this.tapPeekT > 0) this.tapPeekT -= dt;
        peek = this.tool && this.tool !== 'move' && this.aim ? this.aim : this.tapPeekT > 0 ? this.tapPeek : null;
      } else if (this.mouse && this.mouse.inside && !this.drag) {
        peek = this.peek;
      }
    }
    const list = [];
    const near = [];
    const stacks = new Map(); // 同一格里住着几户（楼上楼下）："x,z" → 他们的标签
    if (this.started) {
      for (const r of this.cards()) {
        const h = r.home;
        if (!h) continue;
        const on = !!peek && peek.x === h.x && peek.z === h.z;
        if (on) near.push(r.id);
        if (!on && !this.settings.tags) continue;
        const p = this.view.project(this.view.cellCenter(h.x, h.z, h.level * H + H * 0.55));
        // 手机上正往这栋楼上叠东西：头像站到楼的左边，名字先不写，别盖住虚影
        const aside = on && this.touch && !!this.hover && this.hover.kind === 'place';
        if (aside) p.x -= ((this.view.h * this.view.zoom) / this.view.viewH) * 0.71 + 16;
        const tag = { id: r.id, x: p.x, y: p.y, near: on && !aside, level: h.level, paint: on ? this.paintOf(h) : '' };
        list.push(tag);
        const k = `${h.x},${h.z}`;
        if (!stacks.has(k)) stacks.set(k, []);
        stacks.get(k).push(tag);
      }
    }
    // 镜头拉远时，楼上楼下的标签会叠在一起：从上往下排开，每个至少隔开一个头像的距离，整摞仍然对着这座楼的中间
    for (const s of stacks.values()) {
      if (s.length < 2) continue;
      s.sort((a, b) => b.level - a.level);
      const mid = s.reduce((sum, a) => sum + a.y, 0) / s.length;
      for (let i = 1; i < s.length; i++) s[i].y = Math.max(s[i].y, s[i - 1].y + TAG_GAP);
      const shift = mid - s.reduce((sum, a) => sum + a.y, 0) / s.length;
      for (const a of s) a.y += shift;
    }
    this.ui.setTags(list);
    const key = near.join();
    if (key !== this.peekKey) {
      this.peekKey = key;
      this.ui.setPeek(near, this.touch && !this.tool);
    }
  }

  // 这一户的房子现在是什么颜色："红顶 · 白墙"。光看不好分颜色的玩家靠它；不能粉刷的地方返回空
  paintOf(h) {
    const c = this.world.cell(h.x, h.z);
    const room = c && c.s[h.level];
    if (!room || room.t !== 'room') return '';
    const roof = this.world.roofOf(c);
    return [roof >= 0 ? nameOf(`roof${roof}`) : '', nameOf(`wall${room.c}`)].filter(Boolean).join(' · ');
  }

  // 没选工具时点到岛上的人：他停下来跟玩家说句话。rad：离多近算点到（像素）。点到了返回 true
  greetAt(x, y, rad) {
    let best = null;
    let near = Math.max(rad, (this.view.h / this.view.viewH) * this.view.zoom * 0.24);
    const all = [...this.residents.map((r, i) => [r, this.results[i]]), ...this.visitors.guests.map((v, i) => [v.fig, this.visitors.results[i]])];
    for (const [r, res] of all) {
      if (r.state === 'inside' || !res) continue;
      const at = r.pos.clone();
      at.y += 0.2;
      const p = this.view.project(at);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < near) {
        near = d;
        best = [r, res];
      }
    }
    if (!best) return false;
    const [r, res] = best;
    r.greet(this.view.az);
    // 头一下说心里惦记的事，接着点就闲聊几句
    const n = r.chats++;
    const wants = res.bonus && !res.bonus.done && res.tier >= 2 ? res.bonus.say : res.text;
    r.say(n % 3 === 0 ? wants : this.smallTalk(n, r.def.voice), 4.5);
    this.audio.hello(r.def.id.length * 7 + r.def.id.charCodeAt(0));
    return true;
  }

  // 闲聊：看天气、时辰和季节说话。n：点了他几下；voice：他说话的口气
  smallTalk(n, voice) {
    const wet = this.wxKey.endsWith('true');
    const time = this.t < 0.08 ? 'dawn' : this.t < 0.44 ? 'day' : this.t < 0.58 ? 'dusk' : 'night';
    const topic = wet ? (this.season === 3 ? 'snow' : 'rain') : n % 3 === 1 ? time : `s${this.season}`;
    const lines = inVoice(voice, () => t(`talk.${topic}`));
    return lines[Math.floor(Math.random() * lines.length)];
  }

  // 屏幕上这一点是不是住着人的房子。是就返回那一格，不是返回 null
  livedAt(x, y) {
    const pick = this.view.pick(x, y);
    return pick && this.cards().some((r) => r.home && r.home.x === pick.x && r.home.z === pick.z) ? pick : null;
  }

  // 触屏上没选工具时点一座房子：亮出住在里面的人，过几秒自己收起。lived：点中的那一格，没点中是 null
  peekAt(lived) {
    this.tapPeek = lived;
    this.tapPeekT = lived ? 4 : 0;
    this.peekKey = null; // 再点同一座也要把卡片滚出来
    if (lived) this.audio.hover();
  }

  // ---------- 输入 ----------

  bindInput() {
    const cv = this.view.canvas;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());

    // 手指和触控笔走触屏那一套，鼠标走原来的
    const isTouch = (e) => e.pointerType !== 'mouse';

    cv.addEventListener('pointermove', (e) => {
      if (isTouch(e)) {
        this.touchMove(e);
        return;
      }
      if (this.touch) this.setTouch(false);
      this.mouse = { x: e.clientX, y: e.clientY, inside: true };
      if (this.drag) {
        this.view.pan(e.clientX - this.drag.x, e.clientY - this.drag.y);
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
        return;
      }
      if (this.tool === 'move') {
        this.moveMove(e);
        return;
      }
      this.refreshHover();
      if (this.painting && this.hover && (this.hover.kind === 'place' || this.hover.kind === 'paint')) this.act(this.hover, true);
    });

    cv.addEventListener('pointerdown', (e) => {
      if (!this.started) return;
      this.setTouch(isTouch(e));
      if (this.touch) {
        this.touchDown(e);
        return;
      }
      this.mouse = { x: e.clientX, y: e.clientY, inside: true };
      try {
        cv.setPointerCapture(e.pointerId);
      } catch (err) {
        /* 个别设备不支持指针捕获，不影响操作 */
      }
      if (e.button === 0 && this.tool === 'move') {
        this.moveDown(e);
      } else if (e.button === 0 && this.tool) {
        this.strokePushed = false;
        this.quietPick = null; // 同一处又点了一下：这回要说清为什么放不了
        this.refreshHover();
        this.act(this.hover);
        this.painting = !!(MOD[this.tool] && MOD[this.tool].paint);
      } else {
        // sx、sy：按下去的地方。抬起来时要是没挪过，就算点了一下
        this.drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, left: e.button === 0 };
        cv.classList.add('grabbing');
        this.setHover(null);
      }
    });

    const end = (e) => {
      if (isTouch(e)) {
        this.touchUp(e, e.type === 'pointercancel');
        return;
      }
      if (this.selDrag) this.moveUp();
      this.painting = false;
      this.strokePushed = false;
      if (this.drag) {
        const d = this.drag;
        this.drag = null;
        cv.classList.remove('grabbing');
        // 没选工具、没拖动，只是点了一下：点在海上会惊到鱼
        if (e && e.type === 'pointerup' && d.left && !this.tool && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5 && !this.greetAt(e.clientX, e.clientY, 14)) this.view.poke(e.clientX, e.clientY);
      }
      if (e && cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId);
      this.refreshHover();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);

    cv.addEventListener('pointerleave', (e) => {
      if (isTouch(e)) return;
      if (this.mouse) this.mouse.inside = false;
      if (!this.drag && !this.painting) this.setHover(null);
    });

    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.view.zoomBy(e.deltaY);
      },
      { passive: false },
    );

    // 手机上切走页面后随时可能被系统关掉，离开前先把存档写下去
    const flush = () => {
      if (!this.started) return;
      clearTimeout(this.saveTimer);
      this.save();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flush();
    });
    window.addEventListener('pagehide', flush);
    // 别的页面里存了同一座岛
    window.addEventListener('storage', (e) => {
      if (e.key === SAVE_KEY && e.newValue && this.started) this.yieldSave();
    });

    window.addEventListener('keydown', (e) => {
      // 在输入框里打字的时候，不当成游戏的快捷键
      if (!this.started || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      // 弹窗、图鉴、设置开着：按键不能动到后面的小岛，只认 Esc 关掉它
      if (this.ui.dialogOpen()) {
        if (k === 'escape') {
          this.ui.closeDialogs();
          e.preventDefault();
        }
        return;
      }
      // 带 Ctrl、⌘、Alt 的是浏览器自己的快捷键（刷新、关页面……），只留下撤销和重做
      if (e.altKey || ((e.ctrlKey || e.metaKey) && k !== 'z' && k !== 'y')) return;
      // Tab 用来切换工具栏的页；但正在用键盘在按钮之间走的话（Shift+Tab 可以走进去），还给浏览器
      if (k === 'tab' && (e.shiftKey || this.ui.keyFocus())) return;
      // 数字键选的是当前这一页里的模块：1 到 9 是前九个，按住 Shift 再按数字是第十个往后的
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '');
      const slot = digit ? Number(digit[1]) - 1 + (e.shiftKey ? 9 : 0) : -1;
      const mod = slot >= 0 ? MODULES.find((m) => m.tab === this.tab && m.slot === slot) : null;
      if (mod) {
        this.selectTool(mod.id);
      } else if (k === 'tab') {
        const i = TABS.findIndex((tab) => tab.id === this.tab);
        this.setTab(TABS[(i + 1) % TABS.length].id);
      } else if (k === 'r') {
        this.rotate();
      } else if (k === 'q') {
        this.view.rotateCam(-1);
        this.audio.rotate();
      } else if (k === 'e') {
        this.view.rotateCam(1);
        this.audio.rotate();
      } else if (k === 'm') {
        this.selectTool('move');
      } else if (k === 'x' || k === 'delete' || k === 'backspace') {
        this.selectTool('remove');
      } else if (k === 'z' && e.shiftKey) {
        this.redo();
      } else if (k === 'z') {
        this.undo();
      } else if (k === 'y') {
        this.redo();
      } else if (k === 'enter' && this.tool === 'move' && this.pend) {
        this.confirmMove();
      } else if (k === 'escape') {
        // 先取消圈选（还没确定的搬动作废），再按一次才放下工具
        if (this.sel) this.clearSelection();
        else if (this.tool) this.selectTool(this.tool);
      } else {
        return;
      }
      e.preventDefault();
    });
  }

  // ---------- 触屏 ----------
  // 单指拖动平移，双指捏合缩放。选了模块以后，点一下是"瞄准"（出现预览，居民的表情跟着变），
  // 再点同一处或按确认才放下；路、花园这些可以连着摆的，点一下直接放下。
  // 路、花园、刷子按住片刻再拖，就从那一格起一路铺（刷）过去。
  // 搬动工具和鼠标一样靠拖：拖出一块区域，再拖着它走，这时候平移画面用双指。

  setTouch(on) {
    if (this.touch === on) return;
    if (this.pend) this.clearSelection();
    this.touch = on;
    this.aim = null;
    this.pickKey = '';
    this.pointers.clear();
    this.tap = null;
    if (on) this.mouse = null;
    this.ui.setTouch(on);
    this.setHover(null);
    this.refreshAim();
  }

  // 两根手指之间的距离和中点
  pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

  touchDown(e) {
    const ps = this.pointers;
    ps.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.ui.hideTip();
    if (ps.size === 1) {
      this.tap = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, moved: false };
      if (this.tool === 'move') {
        this.moveDown(e);
        this.refreshAim();
      } else if (MOD[this.tool] && MOD[this.tool].paint) {
        this.holdTimer = setTimeout(() => this.startSweep(), HOLD_MS);
      }
    } else {
      // 第二根手指落下：改成缩放和平移，第一根手指正在做的事作废
      this.tap = null;
      this.endSweep();
      this.cancelMoveDrag();
      this.pinch = this.pinchState();
    }
  }

  touchMove(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size >= 2) {
      const now = this.pinchState();
      const was = this.pinch || now;
      if (was.d > 10 && now.d > 10) this.view.zoomScale(now.d / was.d);
      this.view.pan(now.cx - was.cx, now.cy - was.cy);
      this.pinch = now;
      return;
    }
    if (this.selDrag) {
      this.moveMove(e);
      return;
    }
    const tap = this.tap;
    if (this.sweep) {
      // 手机卡的时候，计时会比手指的消息先到：其实是一按就拖的，收回刚放的那一格，照常移动画面
      const s = this.sweep;
      if (!s.sure && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < TAP_SLOP) return; // 手指抖了一下，还没开始拖
      if (!s.sure && e.timeStamp - tap.at < HOLD_MS) {
        this.sweep = null;
        this.setHover(null);
        if (s.n) {
          this.undo();
          this.redoStack.length = 0; // 玩家没想放这一格，也就没有可重做的
        }
        tap.moved = true;
        this.view.pan(e.clientX - tap.x, e.clientY - tap.y);
        return;
      }
      s.sure = true;
      this.sweepTo(e.clientX, e.clientY);
      return;
    }
    if (tap && !tap.moved) {
      // 手指难免抖一下：挪出一小段距离才算拖动，否则还算点击
      if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < TAP_SLOP) return;
      tap.moved = true;
      clearTimeout(this.holdTimer);
    }
    this.view.pan(dx, dy);
  }

  touchUp(e, cancelled) {
    const ps = this.pointers;
    if (!ps.has(e.pointerId)) return;
    ps.delete(e.pointerId);
    this.pinch = ps.size >= 2 ? this.pinchState() : null;
    if (ps.size) return; // 还有手指在屏幕上：接着平移，不算点击
    const tap = this.tap;
    this.tap = null;
    clearTimeout(this.holdTimer);
    if (this.sweep) {
      const s = this.sweep;
      this.endSweep();
      // 点得慢了点、又正好点在放不了的地方：和快点一下一样，说清为什么放不了
      if (!s.n && !s.sure && !cancelled) this.handleTap(tap.x, tap.y);
      return;
    }
    if (this.selDrag) {
      this.moveUp(cancelled);
      this.refreshAim();
      return;
    }
    if (cancelled || !tap || tap.moved || tap.id !== e.pointerId) return;
    this.handleTap(tap.x, tap.y);
  }

  // 按住没动：从这一格起，手指拖到哪儿就铺到哪儿。一笔算一步撤销
  startSweep() {
    const tap = this.tap;
    if (!tap || tap.moved || this.pointers.size !== 1 || !MOD[this.tool] || !MOD[this.tool].paint) return;
    this.aim = null;
    this.rotOverride = false;
    this.strokePushed = false;
    this.sweep = { x: tap.x, y: tap.y, n: 0, done: new Set(), last: null, brush: !!MOD[this.tool].brush };
    this.audio.snap();
    this.setHover(this.lay(this.pickTap(tap.x, tap.y)));
  }

  // 一笔里的一格：能放就放下。返回该亮着的那一格；这一笔刚铺过的不说"这里已经有了"，不然像是没铺上
  lay(pick) {
    const s = this.sweep;
    const h = this.computeHover(pick);
    if (!h) return null;
    const key = `${h.x},${h.z}`;
    if (h.valid && this.act(h, true)) {
      s.n++;
      s.done.add(key);
      s.last = h;
    }
    return !h.valid && s.done.has(key) ? s.last : h;
  }

  sweepTo(x, y) {
    const s = this.sweep;
    const steps = Math.max(1, Math.ceil(Math.hypot(x - s.x, y - s.y) / SWEEP_STEP));
    let h = null;
    for (let i = 1; i <= steps; i++) h = this.lay(this.view.pick(s.x + ((x - s.x) * i) / steps, s.y + ((y - s.y) * i) / steps));
    s.x = x;
    s.y = y;
    this.setHover(h); // 手指底下那一格亮着，看得出正在铺
  }

  endSweep() {
    clearTimeout(this.holdTimer);
    const s = this.sweep;
    if (!s) return;
    this.sweep = null;
    this.strokePushed = false;
    this.setHover(null);
    // 手机上没有撤销键：铺歪了一整笔，一格格拆太费事
    if (s.n > 1 && this.ui.phone.matches) this.ui.toast(t('toast.swept', s.n, s.brush), 4, { label: t('act.undo'), run: () => this.undo(), once: true, undo: true });
  }

  // 圈选或搬到一半时第二根手指落下：这次拖动不算数
  cancelMoveDrag() {
    const d = this.selDrag;
    if (!d) return;
    if (d.mode === 'box') {
      this.clearSelection();
      return;
    }
    this.selDrag = null; // 拖着预览的：预览留在原地
  }

  handleTap(x, y) {
    const tool = this.tool;
    if (!tool) {
      // 点在住着人的房子上，多半是想看谁住这儿：手指得更准地点在门口那个人身上，才算和他打招呼
      const lived = this.livedAt(x, y);
      if (this.greetAt(x, y, lived ? 14 : 22)) return;
      this.peekAt(lived);
      this.view.poke(x, y); // 点在海上会惊到鱼
      return;
    }
    if (tool === 'move') {
      this.sendTo(x, y);
      return;
    }
    const pick = this.pickTap(x, y);
    if (!pick) {
      this.cancelAim();
      return;
    }
    if (MOD[tool] && MOD[tool].paint) {
      // 可以连着摆的：点一下就放下，每一下各算一步撤销
      this.aim = null;
      this.rotOverride = false;
      this.strokePushed = false;
      this.act(this.computeHover(pick));
      this.strokePushed = false;
      return;
    }
    if (this.aim && this.hover && this.sameSpot(pick, x, y)) {
      this.confirmAim();
      return;
    }
    this.aim = pick;
    this.rotOverride = false;
    this.audio.hover();
    this.refreshHover();
  }

  // 拿着拆除时，正点在红框上的就是它：红框隔着前面的楼也看得见，别拆成前面那栋
  pickBad(x, y) {
    const list = this.where ? this.where.bad : [];
    let best = null;
    let least = SNAP_BAD;
    for (const p of list) {
      const n = this.world.heightOf(this.world.cell(p.x, p.z));
      const q = this.view.project(this.view.cellCenter(p.x, p.z, Math.max(n * H, 0.3) / 2));
      const d = Math.hypot(q.x - x, q.y - y);
      if (d < least) [best, least] = [{ x: p.x, z: p.z, face: -1, level: Math.max(0, n - 1) }, d];
    }
    return best;
  }

  // 拿着这样模块时，眼下岛上标着的地方（引路正指着的，或者点了居民标出来的）
  marksFor(tool) {
    if (this.guide) return this.guide.tool === tool ? this.guide.wants : []; // 刚换了模块、引路还没跟上的那一小会儿不算
    const w = this.where;
    const { brush } = MOD[tool];
    if (!w || (w.tool !== tool && !(w.tool === 'paint' && brush))) return [];
    if (brush === 'roof') return w.roofs;
    return brush || tool === 'balcony' ? w.walls : w.put;
  }

  // 标着的那一处在屏幕上离 (x, y) 多远：[横, 竖]。墙和阳台看那一间的中间，别的看那一格最上面
  markOffset(tool, p, x, y) {
    const onWall = tool === 'balcony' || MOD[tool].brush === 'wall';
    const c = this.view.cellCenter(p.x, p.z, (onWall ? p.level + 0.5 : this.world.heightOf(this.world.cell(p.x, p.z))) * H);
    if (tool === 'balcony') c.add({ x: DIRS[p.dir].x / 2, y: 0, z: DIRS[p.dir].z / 2 });
    const q = this.view.project(c);
    return [q.x - x, q.y - y];
  }

  // list 里离 (x, y) 最近、又不超过 max 像素的那一处，写成和 view.pick 一样的样子，外加 d：多远
  nearest(tool, list, x, y, max) {
    const onWall = tool === 'balcony' || MOD[tool].brush === 'wall';
    let best = null;
    let d = max;
    for (const p of list) {
      const far = Math.hypot(...this.markOffset(tool, p, x, y));
      if (far < d) [best, d] = [p, far];
    }
    if (!best) return null;
    const { x: bx, z: bz, dir = -1, level } = best;
    return { x: bx, z: bz, face: onWall ? dir : -1, level: onWall ? level : Math.max(0, this.world.heightOf(this.world.cell(bx, bz)) - 1), d };
  }

  // 点中的这一处，拿着这样东西能不能放（刷、装）
  fitsAt(tool, pick) {
    if (!pick) return false;
    const { brush, color } = MOD[tool];
    if (brush) return this.world.checkPaint(brush, pick.x, pick.z, pick.level, color).ok;
    if (tool === 'balcony') return pick.face >= 0 && this.world.check('balcony', pick.x, pick.z, { level: pick.level, dir: pick.face }).ok;
    return this.world.check(tool, pick.x, pick.z).ok;
  }

  // 鼠标指得准，用不着猜。只有一种情况：标记（红框也是）透过前面的房子看得见，鼠标压在标记上，指中的却是前面那座房子
  pickMouse(x, y) {
    const { tool } = this;
    const pick = this.view.pick(x, y, tool === 'remove');
    if (tool === 'remove') return this.pickBad(x, y) || pick;
    if (!MOD[tool] || this.fitsAt(tool, pick)) return pick;
    const marks = this.marksFor(tool);
    return (marks.length && this.nearest(tool, marks, x, y, this.view.unit() * 0.5)) || pick;
  }

  // 手指这一下指的是哪一格。标着的格子（点了居民、引路正指着的）点得够近就算点中；
  // 点在放不了的地方、旁边紧挨着就有放得下的，算点歪了
  pickTap(x, y) {
    const { tool, world } = this;
    const pick = this.view.pick(x, y, tool === 'remove');
    if (tool === 'remove') return this.pickBad(x, y) || pick;
    if (!MOD[tool]) return pick;
    const marks = this.marksFor(tool);
    const onWall = tool === 'balcony' || MOD[tool].brush === 'wall';
    const same = (p) => !!pick && p.x === pick.x && p.z === pick.z && (!onWall || (p.level === pick.level && (tool !== 'balcony' || p.dir === pick.face)));
    if (marks.some(same)) return pick;
    const good = this.fitsAt(tool, pick);
    // 装阳台、粉刷：标着的墙可能在别的楼后面（标记透得过来），正点在标记上的就算它。
    // 点中的那面也能刷、能装的，要正点在标着的那一间上才算（一间在屏幕上宽、矮，横竖分开算）
    if (onWall || MOD[tool].brush) {
      const on = (p) => {
        const [dx, dy] = this.markOffset(tool, p, x, y);
        return Math.hypot(dx / 0.6, dy / 0.34) < this.view.unit();
      };
      return this.nearest(tool, good ? marks.filter(on) : marks, x, y, good ? Infinity : SNAP_MARK) || pick;
    }
    const mark = this.nearest(tool, marks, x, y, SNAP_MARK);
    if (mark && (!good || mark.d ** 2 < Math.hypot(...this.markOffset(tool, pick, x, y)) ** 2 + SNAP_LEAN)) return mark;
    if (good || !pick) return pick;
    const round = [];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) round.push({ x: pick.x + dx, z: pick.z + dz });
    const open = round.filter((p) => world.check(tool, p.x, p.z).ok && !this.view.hiddenAt(p.x, p.z, this.view.az));
    return this.nearest(tool, open, x, y, SNAP_NEAR) || pick;
  }

  // 第二下算不算"再点一次同一处"。手指点不了那么准，所以不要求点中同一个面：
  // 照这一下做出来的结果和虚影一样（往同一栋楼上叠，点墙点屋顶都行），或者点中的就是虚影，都算
  sameSpot(pick, x, y) {
    const h = this.hover;
    const rot = this.rot;
    const n = this.computeHover(pick);
    this.rot = rot; // computeHover 会顺手把阳台的朝向改成点中的那面墙；这里只是问一问，改回来
    // 按"转向"换过朝向的阳台，又去点了另一面墙：是想装到那面墙上
    const other = this.rotOverride && h.type === 'balcony' && pick.face >= 0 && pick.face !== this.aim.face && pick.face !== h.dir;
    if (n && !other && ['kind', 'type', 'x', 'z', 'level', 'dir'].every((k) => n[k] === h[k])) return true;
    if (h.kind !== 'place' || !h.valid || !this.view.hitsGhost(x, y)) return false;
    if (h.type === 'balcony') return true;
    // 虚影会盖住后面那一格的一部分。想改到那一格去的不能误放：离谁的中间近就算点谁。
    // 那一格的中间已经被虚影挡住的，玩家多半没在看它：得明显更近才算点它
    const at = (cx, cz, level) => this.view.project(this.view.cellCenter(cx, cz, level * H));
    const back = at(pick.x, pick.z, this.world.heightOf(this.world.cell(pick.x, pick.z)));
    const mid = at(h.x, h.z, h.level + (SOLO[h.type] || 1) / 2);
    const near = Math.hypot(mid.x - x, mid.y - y) * (this.view.hitsGhost(back.x, back.y) ? 0.7 : 1);
    return near <= Math.hypot(back.x - x, back.y - y);
  }

  // 把瞄准的那一下真的做掉
  confirmAim() {
    const h = this.aim && this.hover;
    if (!h) return;
    if (!h.valid) {
      this.act(h); // 放不了：说出原因，预览留着，方便换个朝向或位置
      return;
    }
    this.aim = null;
    this.pickKey = '';
    this.strokePushed = false;
    this.act(h);
    this.strokePushed = false;
    if (this.settings.tapHints < TAP_HINTS) {
      this.settings.tapHints++;
      this.saveSettings();
    }
  }

  cancelAim() {
    if (this.tool === 'move') {
      this.clearSelection();
      return;
    }
    this.aim = null;
    this.pickKey = '';
    this.refreshHover();
  }

  // 工具栏上方的那一条：现在该怎么做，以及转向、确认、取消几个按钮
  refreshAim() {
    const tool = this.tool;
    // 电脑上只有搬动用得到这一条：圈好以后要有地方点"确定"
    if (!this.started || !tool || (!this.touch && !(tool === 'move' && this.pend))) {
      this.ui.setAim(null);
      return;
    }
    if (tool === 'move') {
      const d = this.selDrag;
      const s = this.sel;
      const p = this.pend;
      if (d && d.mode === 'box') this.ui.setAim({ text: `${s.x1 - s.x0 + 1} × ${s.z1 - s.z0 + 1}` });
      else if (p) this.ui.setAim({ text: !p.valid ? '' : p.forHim && !p.changed && this.where ? t('aim.moveTo') : t(this.touch ? 'aim.dragSel' : 'aim.dragSelKeys'), short: '', bad: !p.valid, rot: true, ok: t('aim.confirm'), cancel: true });
      else this.ui.setAim(null); // 还没圈：怎么圈已经在选中时的气泡里说过了
      return;
    }
    const h = this.aim ? this.hover : null;
    if (!h) {
      this.ui.setAim(null);
      return;
    }
    const place = h.kind === 'place';
    const info = this.hoverText(h);
    const text = h.valid ? `${info ? `${info} · ` : ''}${t(place ? 'aim.again' : 'aim.againRemove')}` : info;
    // 没有"放下""取消"按钮：再点一次同一处就是确定，点别处就是换地方
    const short = this.settings.tapHints < TAP_HINTS ? text : info;
    this.ui.setAim({ text, short, bad: !h.valid, rot: !!h.rot });
  }

  // ---------- 每帧 ----------

  update(dt) {
    if (this.started) {
      // 切到别的页面再回来时，中间那一大段不算玩的时间
      const played = Math.min(dt, 1);
      this.log.play += played;
      this.log.total += played;
      this.t += dt / DAY_LENGTH;
      if (this.t >= 1) {
        // 过了一天。正好赶上换季的话，记下来，颜色慢慢变过去
        this.t %= 1;
        this.day++;
        if (this.day % SEASON_DAYS === 0) this.turnDay = this.day;
      }
    }
    if (this.fold) this.playFold(dt);
    // 停在开始画面的时候转了手机、拉了窗口：重新取一次景，不然岛会缩成一小块，或者压住标题和按钮
    if (!this.started && !this.leaving && this.framed !== `${this.view.w},${this.view.h}`) {
      this.view.frameStage((this.show || this).world.stage, true);
      this.titleFrame();
    }
    if (this.show) {
      if (!this.fold) {
        this.show.update(dt);
        this.view.setTime(this.show.t);
      }
      this.ui.updateTheme(this.view.night, dt);
      this.view.update(dt);
      this.ui.setChrome(`#${this.view.scene.background.getHexString()}`);
      return;
    }
    this.refreshSeason();
    this.view.setTime(this.t);
    const bright = 1 - this.view.night;
    if (Math.abs(bright - (this.lastBright ?? -1)) > 0.02) {
      this.lastBright = bright;
      this.audio.setBright(bright);
    }
    this.ui.updateTheme(this.view.night, dt);

    this.updateArrival(dt);
    if (this.guide) this.guide.update(dt);
    this.tickWhere(dt);
    this.tickIdle(dt);
    this.tickNudge();
    this.ideaTick -= dt;
    if (this.ideaTick <= 0) {
      this.ideaTick = 1;
      this.tickIdeas();
    }
    const env = { night: this.view.night, az: this.view.az };
    mingle(this.residents, dt);
    this.residents.forEach((r, i) => r.update(dt, this.world, this.t, this.results[i], env));
    this.visitors.update(dt);
    this.view.update(dt);

    const about = this.where || (this.ask && this.ask.room ? this.ask : null); // 正说着岛上某个地方的那位
    this.residents.forEach((r) => {
      const text = this.started ? r.speaking : null;
      if (text) {
        const p = this.view.project(r.anchor());
        this.ui.setBubble(r.def.id, text, p.x, about && about.id === r.def.id ? this.clearMarks(p) : p.y);
      } else {
        this.ui.setBubble(r.def.id, null);
      }
    });
    this.ui.placeBubbles();

    this.updateTags(dt);

    this.ui.setCompass(this.view.az, this.view.sunTheta, this.view.isDay);
    this.clockTimer -= dt;
    if (this.clockTimer <= 0) {
      this.clockTimer = 0.25;
      this.ui.setClock(this.t, this.view.isDay);
      this.ui.setChrome(`#${this.view.scene.background.getHexString()}`);
    }
    // 镜头在动的时候，鼠标没动也要更新落点。减弱动态效果时镜头一帧就转到位，所以还要和上一帧的角度比
    const { az, azGoal } = this.view;
    const turning = Math.abs(az - azGoal) > 0.002 || Math.abs(az - (this.lastAz ?? az)) > 0.01;
    this.lastAz = az;
    if (turning && !this.touch && this.mouse && this.mouse.inside && this.tool && !this.drag) this.refreshHover();
  }
}
