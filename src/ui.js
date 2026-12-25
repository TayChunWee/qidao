// 界面层：全部是叠在画布上的普通网页元素。
import { MODULES, TABS, VERSION, AUTHOR } from './config.js';
import { avatar } from './avatars.js';
import { LEVELS, unlockLevel } from './progression.js';
import { FPS_CHOICES, QUALITY_MODES } from './perf.js';
import { TRACKS } from './music.js';
import { t, nameOf, descOf, LANGS, getLang } from './i18n.js';
import { feedbackOn, cooling, KINDS, MAX_LEN, MIN_LEN } from './feedback.js';

const svg = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const ICON = {
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  redo: svg('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
  remove: svg('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>'),
  // 转镜头：一座小房子，底下一道绕着它转的箭头（不能画成单独的圆箭头，会被当成撤销和重做）
  camLeft: svg('<path d="m7.8 8.6 4.2-3.6 4.2 3.6v5H7.8z"/><path d="M20.5 12.5c0 3.4-3.8 6.2-8.5 6.2-3.9 0-7.2-1.9-8.2-4.5"/><path d="m2.6 17.4.9-3.7 3.7 1"/>'),
  camRight: svg('<path d="m7.8 8.6 4.2-3.6 4.2 3.6v5H7.8z"/><path d="M3.5 12.5c0 3.4 3.8 6.2 8.5 6.2 3.9 0 7.2-1.9 8.2-4.5"/><path d="m21.4 17.4-.9-3.7-3.7 1"/>'),
  settings: svg('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  album: svg('<path d="M5.5 4h10.5a2.5 2.5 0 0 1 2.5 2.5V20H8a2.5 2.5 0 0 1-2.5-2.5z"/><path d="M5.5 17.5A2.5 2.5 0 0 1 8 15h10.5"/><circle cx="12" cy="8.2" r="1.7"/><path d="M9.4 12.4a2.7 2.7 0 0 1 5.2 0"/>'),
  tags: svg('<path d="M3.5 11.5 12 4.5l8.5 7"/><path d="M6 9.8V19.5h12V9.8"/><circle cx="12" cy="13" r="1.9"/><path d="M8.8 19.5a3.2 3.2 0 0 1 6.4 0"/>'),
  help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8"/><path d="M12 17v.2"/>'),
  music: svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
  sound: svg('<path d="M4 10v4h3l5 4V6L7 10z"/><path d="M16 9a4 4 0 0 1 0 6"/>'),
  waves: svg('<path d="M3 8.5c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2"/><path d="M3 13.5c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2"/><path d="M3 18.5c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2"/>'),
  gauge: svg('<path d="M3.34 19a10 10 0 1 1 17.32 0"/><path d="m12 14 4-4"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  move: svg('<rect x="3.5" y="3.5" width="11" height="11" rx="2" stroke-dasharray="3 2.6"/><path d="M12.5 12.5 20 20M20 14.5V20h-5.5"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  next: svg('<path d="M6 5.5 15 12l-9 6.5z"/><path d="M18.5 5.5v13"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  left: svg('<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>'),
  right: svg('<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>'),
  turn: svg('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>'),
  mark: svg('<path d="M12 6.5 21 12l-9 5.5L3 12z"/><path d="M12 10v4M10 12h4"/>'),
  hand: svg('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M11 11V4.5a1.5 1.5 0 0 1 3 0V11"/><path d="M14 11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-.5a6 6 0 0 1-5-2.7L3.3 14a1.5 1.5 0 0 1 2.5-1.6L8 15"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c-5 5-5 13 0 18c5-5 5-13 0-18"/>'),
  layers: svg('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  leaf: svg('<path d="M5 19c0-8 5-13 14-14 0 9-5 14-14 14z"/><path d="M5 19 13 11"/>'),
  cloud: svg('<path d="M7 17a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.6 1.5A3.3 3.3 0 0 1 17.5 17z"/><path d="M9 20v1M13 20v1M17 20v1"/>'),
};

const $ = (s) => document.querySelector(s);
// 会盖住小岛的面板和弹窗：开着的时候，键盘快捷键不管小岛
const DIALOGS = ['#settings', '#feedback', '#credits', '#backup', '#faq', '#reset-ask', '#album'];
// 界面的明暗。每一项：样式变量、白天的颜色、夜里的颜色、是不是"字"；写成 rgb 的三个数，中间的过渡现算。
// 名字以 -rgb 结尾的只给三个数（样式里配上各自的透明度用），--edge 另带透明度。
// 底色在整段时间里慢慢变；字要从深色翻成浅色，翻到一半时和底色最接近、最难认，
// 所以字只在底色变到一半的那一小段里很快翻过去
const THEME = [
  ['--ink', [90, 74, 64], [240, 231, 219], true],
  ['--ink-soft', [116, 100, 90], [190, 182, 184], true],
  ['--accent-ink', [178, 76, 52], [243, 155, 134], true],
  ['--tint-rgb', [120, 90, 60], [255, 238, 220], true],
  ['--good', [79, 138, 66], [163, 214, 146], true],
  ['--warn', [185, 84, 63], [244, 164, 146], true],
  ['--paper-rgb', [255, 249, 238], [44, 43, 64], false],
  ['--raise-rgb', [255, 255, 255], [82, 79, 110], false],
  ['--edge', [255, 255, 255, 0.75], [255, 255, 255, 0.12], false],
];
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const THEMES = ['auto', 'light', 'dark'];
const THEME_FADE = 5; // 入夜、天亮时界面换颜色用几秒
const THEME_QUICK = 0.5; // 玩家自己在设置里换的时候

// 手机的版式（和 styles.css 里那条 @media 一致）：竖着拿的窄屏，或者横着拿的矮屏
const PHONE = '(max-width: 700px), (max-height: 500px)';
// 其中横着拿的那一种（和 styles.css 里横屏那条 @media 一致）。竖着拿的才用单手版式
const LANDSCAPE = '(max-height: 500px) and (min-width: 560px)';
const AIM_ROOM = 48; // 工具栏上面给确认条留多高（像素）
// 图鉴这本书的三种版式（和 styles.css 里 #album[data-mode] 那几条一致）：two 一次看两页；目录每页几列几行头像
const AL_LAYOUT = { wide: { two: true, cols: 3, rows: 3 }, tall: { two: false, cols: 3, rows: 4 }, flat: { two: true, cols: 4, rows: 2 } };
const AL_FLIP = 620; // 翻一页用多少毫秒（不短于样式里那几段动画）
const HANDS = ['left', 'right'];

export class UI {
  constructor(h) {
    this.h = h;
    this.toolEls = new Map();
    this.tabEls = new Map();
    this.wishEls = new Map();
    this.bubbleEls = new Map();
    this.lastClock = '';
    this.tab = TABS[0].id;
    this.unlocked = new Set();
    this.toolNames = new Map(); // 工具栏每个按钮的名字（换语言时要重新取）
    this.touch = false;
    this.themeMode = 'auto';
    this.themeAt = null; // 界面现在有多"夜"：0 浅色，1 深色；null 是还没定过
    this.themeK = -1;
    this.themeInk = -1;
    this.themeQuick = false;
    this.phone = window.matchMedia ? window.matchMedia(PHONE) : { matches: false };
    this.land = window.matchMedia ? window.matchMedia(LANDSCAPE) : { matches: false };
    this.dock = false; // 单手版式：头像和转镜头的按钮挪到了工具栏上方
    this.lastAim = null;
    this.hand = 'right';
    this.hzPeak = 0;
    this.chrome = '';
    this.openWishId = null;
    this.quote = null; // 卡片里要写的那句话 { id, line }
    this.wishDetail = $('#wish-detail');
    this.buildToolbar();
    this.buildTop();
    this.wishBox = $('#wishes');
    this.arrival = document.createElement('button'); // 真的按钮：键盘才走得到
    this.arrival.className = 'arrival';
    this.arrival.addEventListener('click', () => {
      this.h.clickSound();
      this.openAlbum();
    });
    this.wishBox.appendChild(this.arrival);
    // 横着拿的手机上，头像那一排夹在等级和居民数中间，要给两头让出多宽（字数随语言和人数变）
    if (window.ResizeObserver) {
      for (const [el, name] of [[this.arrival, '--arrival-w'], [$('#prosper'), '--prosper-w']]) {
        new ResizeObserver(() => document.body.style.setProperty(name, `${el.offsetWidth}px`)).observe(el);
      }
    }
    this.watchWishBox();
    this.albumFresh = false;
    this.albumNew = new Set(); // 图鉴里刚点亮、玩家还没翻到过的人
    this.tagBox = $('#tags');
    this.tagEls = new Map();
    this.hint = $('#hint');
    this.toastEl = $('#toast');
    this.toastOn = null; // 正露着的那条带按钮的提示
    this.toastQueue = []; // 等它收起来以后再露的
    this.tooltip = $('#tooltip');
    $('#btn-start').addEventListener('click', () => h.start());
    this.wishDetail.addEventListener('click', () => this.openWish(null));
    const relayout = () => this.relayout();
    for (const q of [this.phone, this.land]) {
      if (q.addEventListener) q.addEventListener('change', relayout);
      else if (q.addListener) q.addListener(relayout);
    }
    // 焦点是怎么来的：鼠标、手指点过之后算 true；用 Shift+Tab 走进界面算 false（见 keyFocus）
    this.byPointer = true;
    document.addEventListener('pointerdown', () => (this.byPointer = true), true);
    document.addEventListener('keydown', (e) => e.key === 'Tab' && e.shiftKey && (this.byPointer = false), true);
    this.relayout();
    this.guardPage();
    this.applyLang();
  }

  // ---------- 语言 ----------

  // 把界面上已经写出来的文字按当前语言重写一遍。居民的评价、繁荣度这些由 game.js 重新算了再送进来
  applyLang() {
    document.title = t('title');
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
    for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
    for (const b of $('#fb-kind').children) b.textContent = t(`fb.kind.${b.dataset.kind}`);
    this.setFeedbackMsg();
    this.renderCredits();
    this.renderFaq();
    if (!$('#album').hidden) this.renderAlbum();
    for (const [id, el] of this.tabEls) el.querySelector('span').textContent = t(`tab.${id}`);
    this.tabTip.innerHTML = t('tab.tip');
    for (const [id, name] of this.toolNames) this.toolEls.get(id).querySelector('.name').textContent = name();
    // 还没解锁的模块写小岛到几级解锁，和图鉴里的写法一样
    for (const m of MODULES) this.toolEls.get(m.id).querySelector('.need em').textContent = t('al.lv', unlockLevel(m.id) + 1);
    this.resetBtn.textContent = t('set.reset');

    const track = $('#track');
    const chosen = track.value || 'shuffle';
    track.innerHTML =
      `<option value="shuffle">${t('music.shuffle')}</option>` +
      TRACKS.map((k, i) => `<option value="${k.id}">${String(i + 1).padStart(2, '0')} ${k.title}</option>`).join('') +
      `<option value="synth">${t('music.synth')}</option>`;
    track.value = chosen;
    this.setNowPlaying(this.nowTrack, this.nowResting);

    for (const b of $('#hand-seg').children) b.textContent = t(`hand.${b.dataset.hand}`);
    for (const b of $('#mark-seg').children) b.textContent = t(`marks.${b.dataset.v}`);
    for (const b of $('#quality-seg').children) b.textContent = t(`q.${b.dataset.v}`);
    for (const b of $('#season-seg').children) b.textContent = t('season', +b.dataset.v);
    for (const b of $('#wx-seg').children) b.textContent = t(`wx.${b.dataset.v}`);
    if (this.season !== undefined) this.setSeason(this.season);
    $('#theme').innerHTML = THEMES.map((m) => `<option value="${m}">${t(`theme.${m}`)}</option>`).join('');
    $('#theme').value = this.themeMode;

    const lang = getLang();
    $('#lang').value = lang;
    for (const b of $('#start-langs').children) b.classList.toggle('on', b.dataset.lang === lang);

    this.fpsNote = null;
    this.refreshFpsNote();
    this.lastClock = '';
    for (const w of this.wishEls.values()) {
      w.el.querySelector('.wish-top b').textContent = w.spec.name;
      w.el.querySelector('.wish-text').textContent = w.spec.wish;
    }
    for (const b of this.bubbleEls.values()) b.shown = '';
    this.quote = null; // 还是上一种语言写的
    if (this.lastArrival) this.setArrival(...this.lastArrival);
    if (this.tutRender) this.tutRender();
    this.renderGuide();
  }

  // ---------- 工具栏 ----------

  buildToolbar() {
    const tabs = $('#tabs');
    for (const tab of TABS) {
      const b = document.createElement('button');
      b.className = 'tab';
      b.innerHTML = '<span></span><i class="dot"></i>';
      b.addEventListener('click', () => this.h.setTab(tab.id));
      tabs.appendChild(b);
      this.tabEls.set(tab.id, b);
    }
    this.tabTip = document.createElement('span');
    this.tabTip.className = 'tab-tip';
    tabs.appendChild(this.tabTip);

    const bar = $('#tool-list');
    const acts = $('#acts');
    this.toolBar = bar;
    // 这一排放不下所有模块的时候可以左右滚。barGoal：正在滑向的位置，没在滑就是 null
    this.barGoal = null;
    const maxScroll = () => Math.max(0, bar.scrollWidth - bar.clientWidth);
    // 哪一头还有没露出来的模块（样式据此把那一头淡出）
    this.syncBar = () => {
      bar.classList.toggle('more-l', bar.scrollLeft > 2);
      bar.classList.toggle('more-r', bar.scrollLeft < maxScroll() - 2);
    };
    const glide = () => {
      if (this.barGoal === null) return;
      const d = this.barGoal - bar.scrollLeft;
      const was = bar.scrollLeft;
      if (Math.abs(d) >= 1) bar.scrollLeft += Math.abs(d * 0.28) < 1 ? Math.sign(d) : d * 0.28;
      // 到了，或者挪不动了
      if (Math.abs(d) < 1 || bar.scrollLeft === was) {
        this.barGoal = null;
        return;
      }
      requestAnimationFrame(glide);
    };
    this.scrollBar = (to) => {
      const idle = this.barGoal === null;
      this.barGoal = Math.min(maxScroll(), Math.max(0, to));
      if (idle) requestAnimationFrame(glide);
    };
    // 鼠标停在这一排上滚滚轮，或者触控板双指左右滑，都是左右滚
    bar.addEventListener(
      'wheel',
      (e) => {
        if (maxScroll() <= 0) return;
        e.preventDefault();
        e.stopPropagation();
        const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? bar.clientWidth : 1;
        const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
        if (!d) return;
        if (e.deltaMode === 0 && Math.abs(d) < 40) {
          // 触控板一次只挪一点点：直接跟着手指走
          this.barGoal = null;
          bar.scrollLeft += d;
        } else {
          // 鼠标滚轮一格跳得远：滑过去
          this.scrollBar((this.barGoal ?? bar.scrollLeft) + d);
        }
      },
      { passive: false },
    );
    bar.addEventListener('scroll', this.syncBar, { passive: true });
    window.addEventListener('resize', this.syncBar);
    for (const m of MODULES) {
      const b = document.createElement('button');
      b.className = 'tool';
      b.innerHTML =
        `<span class="key">${m.key}</span><img alt="" draggable="false"><span class="name"></span>` +
        `<span class="need">${ICON.lock}<em></em></span>`;
      b.addEventListener('click', () => this.h.selectTool(m.id));
      const name = () => nameOf(m.id);
      this.bindTip(b, name, () => (this.unlocked.has(m.id) ? descOf(m.id) : t('tool.locked', unlockLevel(m.id) + 1, LEVELS[unlockLevel(m.id)].need)));
      bar.appendChild(b);
      this.toolEls.set(m.id, b);
      this.toolNames.set(m.id, name);
    }
    const act = (id, icon, key, fn) => {
      const b = document.createElement('button');
      b.className = 'tool act';
      b.dataset.id = id;
      b.innerHTML = `<span class="key">${key}</span><span class="glyph">${icon}</span><span class="name"></span>`;
      b.addEventListener('click', fn);
      const name = () => t(`act.${id}`);
      this.bindTip(b, name, () => t(`act.${id}.desc`));
      acts.appendChild(b);
      this.toolEls.set(id, b);
      this.toolNames.set(id, name);
      return b;
    };
    act('move', ICON.move, 'M', () => this.h.selectTool('move'));
    act('remove', ICON.remove, 'X', () => this.h.selectTool('remove'));
    this.undoBtn = act('undo', ICON.undo, 'Z', () => this.h.undo());
    this.redoBtn = act('redo', ICON.redo, 'Y', () => this.h.redo());
    this.setTab(this.tab);

    // 触屏上工具栏上方的那一条
    this.aimBar = $('#aimbar');
    this.aimText = $('#aim-text');
    this.aimRot = $('#aim-rot');
    this.aimOk = $('#aim-ok');
    this.aimNo = $('#aim-no');
    this.aimRot.innerHTML = ICON.turn;
    this.aimOk.innerHTML = `${ICON.check}<span></span>`;
    this.aimNo.innerHTML = ICON.close;
    this.aimRot.addEventListener('click', () => this.h.rotate());
    this.aimOk.addEventListener('click', () => this.h.aimConfirm());
    this.aimNo.addEventListener('click', () => this.h.aimCancel());
  }

  // title、desc 都是函数：提示出现的那一刻才按当前语言取文字
  bindTip(el, title, desc) {
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return; // 手指点上去不算"移上去"，说明改在选中时弹出
      this.h.hoverSound();
      this.tooltip.innerHTML = `<b>${title()}</b><span>${desc()}</span>`;
      const r = el.getBoundingClientRect();
      const w = this.tooltip.offsetWidth;
      const x = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
      // 提示放在工具栏上面那排分页按钮的上方，免得被挡住
      const top = Math.min(r.top, $('#tabs').getBoundingClientRect().top);
      this.tooltip.style.left = `${x}px`;
      this.tooltip.style.bottom = `${window.innerHeight - top + 10}px`;
      this.tooltip.classList.add('show');
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.tooltip.classList.remove('show'); // 手指抬起不算"移开"：触屏的说明由 showTip 自己计时收起
    });
  }

  // 触屏上选中一个模块或工具：在它上方弹出名字、说明和用法，三秒后淡出；手指一碰小岛也会收起
  showTip(id, desc, how) {
    const el = this.toolEls.get(id);
    if (!el) return;
    this.tooltip.innerHTML = `<b>${this.toolNames.get(id)()}</b>${desc ? `<span>${desc}</span>` : ''}${how ? `<span class="how">${how}</span>` : ''}`;
    const r = el.getBoundingClientRect();
    const w = this.tooltip.offsetWidth;
    const x = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
    // 贴在分页那一排的上面：单手版式里正好盖住头像那一排，不再多占小岛的画面
    const top = Math.min(r.top, $('#tabrow').getBoundingClientRect().top);
    const box = $('#ui').getBoundingClientRect();
    this.tooltip.style.left = `${x - box.left}px`;
    this.tooltip.style.bottom = `${box.bottom - top + 6}px`;
    this.tooltip.classList.add('show');
    clearTimeout(this.tipTimer);
    this.tipTimer = setTimeout(() => this.tooltip.classList.remove('show'), 3000);
  }

  hideTip() {
    if (!this.touch) return;
    clearTimeout(this.tipTimer);
    this.tooltip.classList.remove('show');
  }

  // 有没有面板或弹窗开着
  dialogOpen() {
    return DIALOGS.some((id) => !$(id).hidden);
  }

  closeDialogs() {
    $('#settings').hidden = true;
    $('#scrim').click();
  }

  // 玩家是不是正用键盘在按钮之间走。鼠标点过的按钮也有焦点，但那不算；
  // 不能用 :focus-visible 判断：按下 Tab 的那一刻，浏览器已经把刚点过的按钮也算进去了
  keyFocus() {
    const el = document.activeElement;
    return !this.byPointer && !!el && el !== document.body;
  }

  setThumbs(map) {
    for (const [id, url] of Object.entries(map)) {
      const el = this.toolEls.get(id);
      if (el) el.querySelector('img').src = url;
    }
  }

  // 切到工具栏的某一页
  setTab(id) {
    this.tab = id;
    for (const [k, el] of this.tabEls) {
      el.classList.toggle('on', k === id);
      if (k === id) el.classList.remove('fresh', 'want-hit');
    }
    for (const m of MODULES) this.toolEls.get(m.id).hidden = m.tab !== id;
    const want = this.toolBar.querySelector('.want-hit');
    // 换了一页：从头看起；这一页里有刚解锁的就直接滚到它那儿
    const bar = this.toolBar;
    this.barGoal = null;
    bar.scrollLeft = 0;
    this.revealFresh();
    if (want) this.revealTool(want); // 翻到这一页就是为了它
    this.syncBar();
  }

  // 把某个模块滚进这一排看得见的地方（本来就看得见的不动）。搬动、拆除固定在这一排外面，不用滚
  revealTool(el) {
    const bar = this.toolBar;
    if (!el || !bar.contains(el) || !el.offsetParent || bar.scrollWidth <= bar.clientWidth) return;
    const r = el.getBoundingClientRect();
    const br = bar.getBoundingClientRect();
    const pad = 40; // 两头淡出的那一段不算看得见
    const from = this.barGoal ?? bar.scrollLeft; // 正滚着的（刚解锁的模块在另一头）：按滚完以后的位置算
    const left = r.left - (from - bar.scrollLeft);
    const right = left + r.width;
    if (left < br.left + pad) this.scrollBar(from - (br.left + pad - left));
    else if (right > br.right - pad) this.scrollBar(from + (right - (br.right - pad)));
  }

  // 当前这一页里刚解锁的模块如果在外面，滚过去让玩家看见
  revealFresh() {
    for (const m of MODULES) {
      const el = this.toolEls.get(m.id);
      if (m.tab === this.tab && el.classList.contains('fresh')) {
        this.revealTool(el);
        return;
      }
    }
  }

  // 哪些模块已经解锁。fresh：这次刚解锁的，高亮提示一下
  setUnlocked(set, fresh = []) {
    this.unlocked = set;
    if (!fresh.length) for (const el of this.tabEls.values()) el.classList.remove('fresh');
    for (const m of MODULES) {
      const el = this.toolEls.get(m.id);
      el.classList.toggle('locked', !set.has(m.id));
      if (!set.has(m.id)) el.classList.remove('fresh');
      if (fresh.includes(m.id)) {
        el.classList.add('fresh');
        if (m.tab !== this.tab) this.tabEls.get(m.tab).classList.add('fresh');
        // 一直没去点的话，过一阵也不再闪
        setTimeout(() => el.classList.remove('fresh'), 45000);
      }
    }
    if (fresh.length) this.revealFresh();
  }

  setTool(id) {
    for (const [k, el] of this.toolEls) {
      el.classList.toggle('on', k === id);
      if (k !== id) continue;
      el.classList.remove('fresh', 'want-hit');
      // 选中的模块如果在外面或者压在淡出的边上，把它挪进来
      this.revealTool(el);
    }
  }

  // ---------- 触屏 ----------

  // 玩家这会儿用的是手指还是鼠标
  setTouch(on) {
    this.touch = on;
    document.body.classList.toggle('touch', on);
    this.tooltip.classList.remove('show');
    if (this.tutRender) this.tutRender();
    this.renderGuide();
  }

  // 工具栏上方的那一条。s 为空就收起；text 一句话，bad 标红，rot、cancel 要不要转向和取消按钮，ok 是确认按钮上的字
  setAim(s) {
    this.lastAim = s;
    if (!s) {
      this.aimBar.hidden = true;
      document.body.classList.remove('aiming');
      this.aimKey = '';
      clearTimeout(this.aimTimer);
      return;
    }
    // 单手版式里这一条挤在分页那一排，地方小：只留要紧的字（朝向、第几层、摆放时放不下的原因）
    const text = this.dock && s.short !== undefined ? s.short : s.text;
    const plain = !s.rot && !s.cancel && !s.ok;
    if (plain && !text) {
      // 没有字也没有按钮：不用出现
      this.aimBar.hidden = true;
      document.body.classList.remove('aiming');
      this.aimKey = '';
      clearTimeout(this.aimTimer);
      return;
    }
    this.aimBar.hidden = false;
    document.body.classList.add('aiming'); // 电脑版式里，提示条要给这一条让位
    // 只有一句提示、没有按钮的时候：露两秒就慢慢淡出，不一直挡着小岛。换了一句话会重新露出来
    const key = `${plain ? 1 : 0}${text}`;
    if (key !== this.aimKey) {
      this.aimKey = key;
      clearTimeout(this.aimTimer);
      this.aimBar.classList.remove('fade');
      this.aimBar.classList.toggle('plain', plain);
      if (plain) this.aimTimer = setTimeout(() => this.aimBar.classList.add('fade'), 2000);
    }
    if (this.aimText.textContent !== text) this.aimText.textContent = text;
    this.aimBar.classList.toggle('bad', !!s.bad);
    this.aimRot.hidden = !s.rot;
    this.aimNo.hidden = !s.cancel;
    this.aimOk.hidden = !s.ok;
    if (s.ok) this.aimOk.lastChild.textContent = s.ok;
  }

  // 窗口大小或手机方向变了：竖着拿的手机用单手版式，把居民头像、愿望和转镜头的两个按钮
  // 挪进屏幕下方工具栏那一摞里（位置由 styles.css 里 body.dock 那几条管）；别的版式再挪回原处
  relayout() {
    const dock = this.phone.matches && !this.land.matches;
    if (dock !== this.dock) {
      this.dock = dock;
      document.body.classList.toggle('dock', dock);
      const cams = [$('#cam-left'), $('#cam-right')];
      const wrap = $('#toolbar-wrap');
      const row = $('#tabrow');
      if (dock) {
        // 头像那一排：居民数固定在一头，头像在剩下的地方左右滑
        const people = $('#people');
        people.appendChild(this.arrival);
        people.appendChild(this.wishBox);
        wrap.insertBefore(this.toastEl, people);
        row.insertBefore(this.aimBar, row.firstChild); // 确认、转向、取消这几个按钮并进分页那一排，不另占一行
        for (const b of cams) $('#cams').appendChild(b);
      } else {
        const ui = $('#ui');
        ui.insertBefore(this.wishBox, this.wishDetail);
        ui.insertBefore(this.toastEl, this.hint.nextSibling);
        wrap.insertBefore(this.aimBar, row);
        const pill = $('#topbar .pill');
        pill.insertBefore(cams[1], pill.firstChild);
        pill.insertBefore(cams[0], cams[1]);
      }
      this.aimKey = '';
      if (this.lastAim) this.setAim(this.lastAim);
    }
    // 居民数那颗：横着拿的手机上放在头像那一排的右头，不跟着滑，也不压住头像；电脑上排在愿望卡片里
    if (!dock) {
      if (this.sideways) $('#ui').insertBefore(this.arrival, this.wishBox);
      else if (this.arrival.parentNode !== this.wishBox) this.wishBox.appendChild(this.arrival);
    }
    this.renderWishDetail();
    if (this.tutRender) this.tutRender();
    this.renderGuide();
  }

  setQuality(mode) {
    for (const b of $('#quality-seg').children) b.classList.toggle('on', b.dataset.v === mode);
  }

  // 时钟旁边写着现在是哪个季节
  setSeason(s) {
    this.season = s;
    $('#clock-season').textContent = t('season', s);
  }

  // 测试用的那两行开关：只在测试地址和本机上露出来
  showTest(on) {
    for (const el of document.querySelectorAll('.test-only')) el.hidden = !on;
  }

  setTest(season, wx) {
    for (const b of $('#season-seg').children) b.classList.toggle('on', +b.dataset.v === season);
    for (const b of $('#wx-seg').children) b.classList.toggle('on', b.dataset.v === wx);
  }

  // 用哪只手拿手机：常点的按钮靠那一边
  setHand(hand) {
    this.hand = HANDS.includes(hand) ? hand : 'right';
    document.body.classList.toggle('hand-left', this.hand === 'left');
    for (const b of $('#hand-seg').children) b.classList.toggle('on', b.dataset.hand === this.hand);
  }

  // 手机上居民只显示头像，点一下在屏幕上方展开他的愿望；露三秒后淡出、自己收起，不一直挡着小岛。id 为空就收起
  openWish(id) {
    this.openWishId = id;
    clearTimeout(this.wishTimer);
    this.wishDetail.classList.remove('fade');
    this.renderWishDetail();
    if (!id || !this.phone.matches) return;
    this.wishTimer = setTimeout(() => {
      this.wishDetail.classList.add('fade');
      this.wishTimer = setTimeout(() => this.openWish(null), 900);
    }, 3000);
  }

  // 手机上小岛没被界面盖住的那一块：上面到愿望卡（横屏时不算，它只占左边一角），下面到头像或者模块栏。
  // byCard：横屏时也让开愿望卡，只算它右边的（卡上那句话说的就是岛上某一间，不能把那间压住）
  openArea(byCard = false) {
    const h = window.innerHeight;
    const a = { l: 0, r: window.innerWidth, t: 0, b: h };
    const list = ['#prosper', '#topbar', '#wishes', '#tabrow', '#toolbar'];
    if (h > 500) list.push('#wish-detail');
    list.push('#guide');
    for (const q of list) {
      const r = $(q) && $(q).getBoundingClientRect();
      if (!r || !r.height) continue;
      // 靠在左边的：电脑上竖着排的愿望卡片，横着拿的手机上的引路
      if ((q === '#wishes' && !this.phone.matches) || (q === '#guide' && this.sideways)) a.l = Math.max(a.l, r.right);
      else if (r.top + r.height / 2 < h / 2) a.t = Math.max(a.t, r.bottom);
      else a.b = Math.min(a.b, r.top);
    }
    if (byCard && this.sideways) a.l = Math.max(a.l, this.wishDetail.getBoundingClientRect().right);
    if (this.touch && !this.dock) a.b -= AIM_ROOM; // 除了竖着拿的手机，摆放的确认条都浮在工具栏上面。鼠标用不着它
    return a;
  }

  // 是不是横着拿的手机
  get sideways() {
    return this.phone.matches && this.land.matches;
  }

  // 岛上正标着谁缺的东西。手机上地方小：别人的话先不冒出来；armed：已经照着拿起模块了，他自己的话和愿望卡也让开
  setMarking(id, armed = false) {
    document.body.classList.toggle('marking', !!id);
    document.body.classList.toggle('armed', !!id && armed);
    for (const [k, b] of this.bubbleEls) b.el.classList.toggle('who', k === id);
    if (id && armed && this.phone.matches) this.openWish(null);
  }

  renderWishDetail() {
    const box = this.wishDetail;
    const w = this.phone.matches ? this.wishEls.get(this.openWishId) : null;
    for (const [id, x] of this.wishEls) x.el.classList.toggle('open', !!w && id === this.openWishId);
    if (!w) {
      box.hidden = true;
      return;
    }
    const has = (c) => (w.el.classList.contains(c) ? ` ${c}` : '');
    box.className = `panel${has('guest')}${has('has-bonus')}${has('bonus-done')}${has('up')}${has('down')}${box.classList.contains('fade') ? ' fade' : ''}`;
    box.innerHTML = '';
    box.appendChild(w.el.querySelector('.wish-body').cloneNode(true));
    if (this.quote && this.quote.id === this.openWishId) {
      const say = document.createElement('div');
      say.className = 'wish-say';
      say.textContent = this.quote.line;
      box.firstChild.appendChild(say);
    }
    box.hidden = false;
    // 头像那一排里标签是藏着的，量不到宽度：在这里展开以后再量
    if (has('up') || has('down')) box.querySelector('.wish-top').style.setProperty('--pill', `${box.querySelector('.wish-preview').offsetWidth}px`);
  }

  // 手机浏览器会把手势当成"缩放网页""下拉刷新""拖动整页"，这里拦掉；能滚动的几块照常滚
  guardPage() {
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener(
      'touchmove',
      (e) => {
        if (!e.target.closest || !e.target.closest('#wishes, #tool-list, #settings, #feedback, #credits, #backup, #faq, #reset-ask, #album')) e.preventDefault();
      },
      { passive: false },
    );
  }

  setUndoState(canUndo, canRedo) {
    this.undoBtn.disabled = !canUndo;
    this.redoBtn.disabled = !canRedo;
  }

  // ---------- 顶部 ----------

  buildTop() {
    $('#cam-left').innerHTML = ICON.camLeft;
    $('#cam-right').innerHTML = ICON.camRight;
    $('#btn-help').innerHTML = ICON.help;
    $('#btn-tags').innerHTML = ICON.tags;
    $('#btn-tags').addEventListener('click', () => this.h.toggleTags());
    $('#btn-settings').innerHTML = ICON.settings;
    $('#ico-music').innerHTML = ICON.music;
    $('#ico-ambient').innerHTML = ICON.waves;
    $('#ico-sfx').innerHTML = ICON.sound;
    $('#cam-left').addEventListener('click', () => this.h.rotateCam(-1));
    $('#cam-right').addEventListener('click', () => this.h.rotateCam(1));
    $('#btn-help').addEventListener('click', () => {
      this.h.clickSound();
      this.showTutorial(this.tutDone); // 第一次看到一半又点了“?”：从头看，看完照样记下来
    });
    const panel = $('#settings');
    $('#btn-settings').addEventListener('click', () => {
      this.h.clickSound();
      panel.hidden = !panel.hidden;
    });
    $('#vol-music').addEventListener('input', (e) => this.h.setMusic(e.target.value / 100));
    $('#vol-ambient').addEventListener('input', (e) => this.h.setAmbient(e.target.value / 100));
    $('#vol-sfx').addEventListener('input', (e) => this.h.setSfx(e.target.value / 100));
    $('#vol-sfx').addEventListener('change', () => this.h.clickSound());
    $('#ico-fps').innerHTML = ICON.gauge;
    $('#ico-lang').innerHTML = ICON.globe;
    $('#ico-theme').innerHTML = ICON.moon;
    $('#ico-hand').innerHTML = ICON.hand;
    // 左手还是右手：只在手机版式里出现。按钮上的字在 applyLang 里填
    const hands = $('#hand-seg');
    hands.innerHTML = HANDS.map((x) => `<button data-hand="${x}"></button>`).join('');
    hands.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.h.clickSound();
      this.h.setHand(b.dataset.hand);
    });
    // 点居民时，岛上标不标出能放的地方：只在前几级、一直、从不
    $('#ico-mark').innerHTML = ICON.mark;
    const marks = $('#mark-seg');
    marks.innerHTML = ['early', 'always', 'never'].map((v) => `<button data-v="${v}"></button>`).join('');
    marks.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.h.clickSound();
      this.h.setMarks(b.dataset.v);
    });
    // 设置开着的时候，点它以外的地方就关掉
    $('#shade').addEventListener('click', () => (panel.hidden = true));
    this.themeMeta = document.querySelector('meta[name="theme-color"]');
    // 界面明暗：跟着游戏里的昼夜，或者固定浅色、深色。选项在 applyLang 里填
    $('#theme').addEventListener('change', (e) => {
      this.h.clickSound();
      this.h.setTheme(e.target.value);
    });
    // 弹窗后面的暗幕：点一下就把弹窗关掉
    $('#scrim').addEventListener('click', () => {
      $('#feedback').hidden = true;
      $('#credits').hidden = true;
      $('#backup').hidden = true;
      $('#faq').hidden = true;
      this.closeResetAsk();
      this.closeAlbum();
      this.setFeedbackMsg('');
    });
    $('#btn-next').innerHTML = ICON.next;
    // 曲目：随机轮播、指定一首单曲循环，或者换回合成音乐。选项在 applyLang 里填
    $('#track').addEventListener('change', (e) => {
      this.h.clickSound();
      this.h.setTrack(e.target.value);
    });
    $('#btn-next').addEventListener('click', () => this.h.nextTrack());
    this.nowTrack = null;
    this.nowResting = false;
    // 语言：设置里一个选单，开始画面上再放一排按钮，第一次打开就能换
    $('#lang').innerHTML = LANGS.map((l) => `<option value="${l.id}">${l.name}</option>`).join('');
    $('#lang').addEventListener('change', (e) => this.h.setLang(e.target.value));
    const langs = $('#start-langs');
    langs.innerHTML = LANGS.map((l) => `<button data-lang="${l.id}">${l.name}</button>`).join('');
    langs.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) this.h.setLang(b.dataset.lang);
    });
    const seg = $('#fps-seg');
    seg.innerHTML = FPS_CHOICES.map((f) => `<button data-fps="${f}">${f}</button>`).join('');
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.h.clickSound();
      this.h.setFps(+b.dataset.fps);
    });
    $('#show-fps').addEventListener('change', (e) => this.h.setShowFps(e.target.checked));
    // 画质，以及测试地址上才有的换季节、换天气。按钮上的字在 applyLang 里填
    $('#ico-quality').innerHTML = ICON.layers;
    $('#ico-season').innerHTML = ICON.leaf;
    $('#ico-wx').innerHTML = ICON.cloud;
    const segOf = (id, values, pick) => {
      const el = $(id);
      el.innerHTML = values.map((v) => `<button data-v="${v}"></button>`).join('');
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        this.h.clickSound();
        pick(b.dataset.v);
      });
    };
    segOf('#quality-seg', QUALITY_MODES, (v) => this.h.setQuality(v));
    segOf('#season-seg', [0, 1, 2, 3], (v) => this.h.setSeason(+v));
    segOf('#wx-seg', ['auto', 'clear', 'wet'], (v) => this.h.setWx(v));
    this.fpsEl = $('#fps');
    this.fpsCap = 144;
    this.hz = 0;
    this.fpsNote = '';
    this.resetBtn = $('#btn-reset');
    this.buildFeedback(panel);
    this.buildCredits(panel);
    this.buildAlbum(panel);
    this.buildBackup(panel);
    this.buildFaq(panel);
    this.buildResetAsk(panel);
    // 手机横着拿时盖在最上面的那张提示。“保持横屏”：这一回不再出现。
    // “切换竖屏”：网页只有在全屏时才能锁方向，所以先进全屏再锁成竖的（安卓的浏览器可以，顺带地址栏也收起来了；
    // 退出全屏后方向就不再锁着）。iPhone 和一些 App 里的浏览器锁不了：退出刚进的全屏，改说请手动竖过来
    $('#rot-keep').addEventListener('click', () => document.body.classList.add('keep-land'));
    $('#rot-go').addEventListener('click', async () => {
      const root = document.documentElement;
      try {
        if (!document.fullscreenElement) await root.requestFullscreen({ navigationUI: 'hide' });
        await window.screen.orientation.lock('portrait');
        $('#rot-note').hidden = true;
      } catch (e) {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        $('#rot-note').hidden = false;
      }
    });
    this.clockIcon = $('#clock-icon');
    this.clockText = $('#clock-text');
    this.dial = $('#dial');
    this.skySun = $('#sky-sun');
    this.skyMoon = $('#sky-moon');
    this.prosper = $('#prosper');
    this.prLv = $('#pr-lv');
    this.prFill = $('#pr-fill');
    this.prNum = $('#pr-num');
    this.prNumS = $('#pr-num-s'); // 手机上地方小，只写数字
    this.prDelta = $('#pr-delta');
    this.prNext = $('#pr-next');
    this.prLowEl = $('#pr-low');
    // 繁荣度掉到本级门槛以下时，点一下（手机上那一块放不下字）再说一遍是怎么回事
    this.prosper.addEventListener('click', () => {
      if (this.prLow) this.toast(t('toast.prLow', this.prFrom), 6);
    });
  }

  setVolumes(music, ambient, sfx) {
    $('#vol-music').value = Math.round(music * 100);
    $('#vol-ambient').value = Math.round(ambient * 100);
    $('#vol-sfx').value = Math.round(sfx * 100);
  }

  // 背景音乐选了哪种放法
  setTrack(mode) {
    $('#track').value = mode;
    $('#btn-next').disabled = mode === 'synth';
  }

  // 设置里的一行小字：现在放的是哪一首。resting：两首之间的空当
  setNowPlaying(track, resting) {
    this.nowTrack = track;
    this.nowResting = resting;
    const el = $('#now-playing');
    el.textContent = track ? t('music.now', track.title, track.by) : resting ? t('music.rest') : '';
    el.hidden = !el.textContent;
  }

  // 界面明暗选了哪种。quick：玩家刚在设置里换的，很快换过去，不用等几秒
  setThemeMode(mode, quick = false) {
    this.themeMode = THEMES.includes(mode) ? mode : 'auto';
    this.themeQuick = quick;
    $('#theme').value = this.themeMode;
  }

  // 每帧调用。night：场景现在有多暗（0 白天，1 深夜）。
  // 天黑过半以后界面在几秒钟里从浅色换成深色，天亮时再换回来；不是一直跟着天色变，
  // 因为底色和字的颜色换到一半的时候最难认，那一段要尽快过去
  updateTheme(night, dt) {
    const goal = this.themeMode === 'dark' ? 1 : this.themeMode === 'light' ? 0 : night > 0.5 ? 1 : 0;
    if (this.themeAt === goal) return;
    const step = Math.min(dt, 0.1) / (this.themeQuick ? THEME_QUICK : THEME_FADE);
    if (this.themeAt === null) this.themeAt = goal;
    else this.themeAt = goal > this.themeAt ? Math.min(goal, this.themeAt + step) : Math.max(goal, this.themeAt - step);
    const a = this.themeAt;
    if (a === goal) this.themeQuick = false;
    const k = ease(a);
    const ink = ease((a - 0.44) / 0.12);
    // 颜色几乎没变的那几帧不去动样式
    if (a !== goal && Math.abs(k - this.themeK) < 0.003 && Math.abs(ink - this.themeInk) < 0.003) return;
    this.themeK = k;
    this.themeInk = ink;
    const root = document.documentElement;
    for (const [name, day, dark, isInk] of THEME) {
      const f = isInk ? ink : k;
      const v = day.map((d, i) => (i < 3 ? Math.round(d + (dark[i] - d) * f) : +(d + (dark[i] - d) * f).toFixed(3)));
      root.style.setProperty(name, name.endsWith('-rgb') ? v.join(', ') : `${v.length > 3 ? 'rgba' : 'rgb'}(${v.join(', ')})`);
    }
    // 滑杆、选单这些浏览器自带的控件也跟着换
    root.style.colorScheme = a > 0.5 ? 'dark' : 'light';
  }

  // 浏览器自己的边栏（手机底部的导航条、顶上的状态栏）和网页的底色跟着海面的颜色走，
  // 不然到了晚上，深色的小岛下面会露出一条白天的浅蓝
  setChrome(hex) {
    if (hex === this.chrome) return;
    this.chrome = hex;
    if (this.themeMeta) this.themeMeta.content = hex;
    document.documentElement.style.backgroundColor = hex;
    document.body.style.backgroundColor = hex;
  }

  // 帧率上限选了哪个、要不要在角落显示实际帧率
  setFpsChoice(fps, show) {
    this.fpsCap = fps;
    for (const b of $('#fps-seg').children) b.classList.toggle('on', +b.dataset.fps === fps);
    $('#show-fps').checked = show;
    this.fpsEl.hidden = !show;
    this.refreshFpsNote();
  }

  // 每秒一次。fps：实际帧率；hz：屏幕刷新率；scale：现在的渲染分辨率倍数（掉帧时会自动调低）
  setPerf({ fps, hz, scale }) {
    // 不少手机闲下来会自己把刷新降到 60，手指一碰又升回去；提示按见过的最高值算，不跟着来回变
    this.hzPeak = Math.max(this.hzPeak, hz);
    this.hz = this.hzPeak;
    if (!this.fpsEl.hidden) this.fpsEl.textContent = t('perf.fps', fps) + (scale < 1 ? `\n${t('perf.scale', Math.round(scale * 100))}` : '');
    this.refreshFpsNote();
  }

  refreshFpsNote() {
    const text = this.hz && this.fpsCap > this.hz * 1.03 ? t('set.fpsNote', this.hz) : '';
    if (text === this.fpsNote) return;
    this.fpsNote = text;
    const note = $('#fps-note');
    note.textContent = text;
    note.hidden = !text;
  }

  setClock(time, isDay) {
    const hours = (6 + time * 24) % 24;
    const hh = Math.floor(hours);
    const mm = Math.floor(((hours - hh) * 60) / 10) * 10;
    const text = t('clock', hh, String(mm).padStart(2, '0'));
    if (text !== this.lastClock) {
      this.lastClock = text;
      this.clockText.textContent = text;
    }
    if (isDay !== this.lastDay) {
      this.lastDay = isDay;
      this.clockIcon.innerHTML = isDay ? ICON.sun : ICON.moon;
      this.clockIcon.classList.toggle('moon', !isDay);
      $('#vignette').style.opacity = isDay ? 1 : 1.6;
    }
  }

  // az：镜头方位角；sunTheta：太阳在东→西弧线上的位置
  setCompass(az, sunTheta, isDay) {
    // 这里每帧都会调用：数值没变就不碰样式
    const rot = az.toFixed(4);
    if (rot !== this.lastRot) {
      this.lastRot = rot;
      this.dial.style.setProperty('--rot', `${rot}rad`);
    }
    const sun = (isDay ? 'd' : 'n') + sunTheta.toFixed(3);
    if (sun === this.lastSun) return;
    this.lastSun = sun;
    // 太阳骑在罗盘外圈上：东边升起，经过南边，西边落下；夜里换成月亮，标的是月光照过来的方向。
    // 只挪当前亮着的那一个，另一个留在原地慢慢淡掉
    (isDay ? this.skySun : this.skyMoon).style.setProperty('--a', `${(Math.PI / 2 + sunTheta).toFixed(3)}rad`);
    this.skySun.classList.toggle('on', isDay);
    this.skyMoon.classList.toggle('on', !isDay);
  }

  // 繁荣度。p：现在的繁荣度；level：等级（从 0 起）；from、to：这一级的起点和升下一级要的数；
  // next：下一级会带来什么；没有下一级时 to 为 null
  setProsperity({ p, level, from, to, next }) {
    this.prLv.textContent = t('pr.level', level + 1);
    if (to === null) {
      this.prNum.textContent = t('pr.num', p, null);
      this.prNumS.textContent = `${p}`;
      this.prFill.style.width = '100%';
      this.prNext.textContent = t('pr.done');
    } else {
      this.prNum.textContent = t('pr.num', p, to);
      this.prNumS.textContent = `${p} / ${to}`;
      this.prFill.style.width = `${Math.max(0, Math.min(1, (p - from) / (to - from))) * 100}%`;
      this.prNext.innerHTML = `<b>${t('pr.to', to)}</b>${next.map((line) => `<span>${line}</span>`).join('')}`;
    }
    // 繁荣度掉到本级门槛以下：等级不降，进度条空着。写一句说明，免得玩家以为出了错；刚掉下去的那一下再用提示条说一遍
    const low = to !== null && p < from;
    this.prosper.classList.toggle('low', low);
    this.prLowEl.textContent = low ? t('pr.low') : '';
    if (low && this.prLow === false) this.toast(t('toast.prLow', from), 6);
    this.prLow = low;
    this.prFrom = from;
    if (this.lastP !== undefined && p > this.lastP) {
      this.prosper.classList.remove('bump');
      void this.prosper.offsetWidth;
      this.prosper.classList.add('bump');
    }
    this.lastP = p;
  }

  // 放下之后：繁荣度变了多少，在数字旁边弹一下，过一会儿自己消失
  popProsper(delta) {
    const el = this.prDelta;
    el.textContent = `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`;
    el.className = `pr-delta ${delta > 0 ? 'up' : 'down'}`;
    void el.offsetWidth; // 连着弹两次时，动画从头再来
    el.classList.add('pop');
    clearTimeout(this.popTimer);
    this.popTimer = setTimeout(() => {
      el.textContent = '';
      el.className = 'pr-delta';
    }, 1900);
  }

  // 升级提示：盖在画面中间，几秒后自己消失
  levelUp(level, p, lines, final) {
    const box = $('#levelup');
    box.innerHTML =
      `<div class="lu-card"><div class="lu-kicker">${t('lu.kicker', p)}</div><h2>${final ? t('lu.final') : t('lu.title', level + 1)}</h2>` +
      `<ul>${lines.map((line) => `<li>${line}</li>`).join('')}</ul></div>`;
    box.classList.remove('show');
    void box.offsetWidth;
    box.classList.add('show');
    clearTimeout(this.luTimer);
    this.luTimer = setTimeout(() => box.classList.remove('show'), final ? 7000 : 4600);
  }

  // ---------- 居民愿望 ----------

  // spec：wishes.js 里的居民模板。animate：新来的居民卡片会滑进来
  addResident(spec, animate) {
    const el = document.createElement('button');
    el.className = `wish${spec.guest ? ' guest' : ''}${animate ? ' enter' : ''}`;
    el.innerHTML =
      `<div class="avatar" style="--c:${spec.look.body}"></div>` +
      `<div class="wish-body"><div class="wish-top"><b>${spec.name}</b><span class="tier"></span><span class="pips"><i></i><i></i><i></i><i class="star"></i></span></div>` +
      `<div class="wish-text">${spec.wish}</div><div class="wish-need"></div><div class="wish-bonus"></div><div class="wish-preview"></div></div>`;
    el.addEventListener('click', () => {
      this.h.focusResident(spec.id);
      this.openWish(spec.id); // 已经开着的也重新露三秒：开局那张是自己弹出来的，再点一下多半是想看，不是想收。要收点卡片
    });
    // 单手版式里那行"居民数"不在这个盒子里
    if (this.arrival.parentNode === this.wishBox) this.wishBox.insertBefore(el, this.arrival);
    else this.wishBox.appendChild(el);
    this.wishEls.set(spec.id, { el, spec, mood: -1, tier: 0, bonus: false, guest: !!spec.guest });
    const b = document.createElement('div');
    b.className = 'bubble';
    $('#bubbles').appendChild(b);
    this.bubbleEls.set(spec.id, { el: b, text: '', shown: '', spec, up: 0, fresh: true });
    if (animate) requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }

  // 一位旅客走了：卡片、气泡、房子上的标签都收掉
  removeResident(id) {
    const w = this.wishEls.get(id);
    if (w) w.el.remove();
    const b = this.bubbleEls.get(id);
    if (b) b.el.remove();
    const g = this.tagEls.get(id);
    if (g) g.el.remove();
    this.wishEls.delete(id);
    this.bubbleEls.delete(id);
    this.tagEls.delete(id);
    if (this.openWishId === id) this.openWish(null);
  }

  clearResidents() {
    for (const w of this.wishEls.values()) w.el.remove();
    for (const b of this.bubbleEls.values()) b.el.remove();
    for (const g of this.tagEls.values()) g.el.remove();
    this.wishEls.clear();
    this.bubbleEls.clear();
    this.tagEls.clear();
    this.openWish(null);
  }

  // 居民卡片放不下的时候：电脑上在底下露一颗小箭头，点了往下滚；手机版式是横着的一排，滚轮也能让它左右滚
  watchWishBox() {
    const box = this.wishBox;
    const more = document.createElement('button');
    more.className = 'wish-more';
    more.innerHTML = `<i>${ICON.right}</i>`;
    more.tabIndex = -1; // 键盘走到卡片上时会自己滚过去
    more.addEventListener('click', () => box.scrollBy({ top: box.clientHeight * 0.8, behavior: 'smooth' }));
    box.appendChild(more);
    // 量高度会逼浏览器当场排版：攒到下一帧再量，刚改完卡片的那一帧不多花时间
    let queued = false;
    this.syncWishBox = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        more.classList.toggle('show', box.scrollHeight - box.clientHeight - box.scrollTop > 40);
      });
    };
    box.addEventListener('scroll', this.syncWishBox, { passive: true });
    window.addEventListener('resize', this.syncWishBox);
    box.addEventListener(
      'wheel',
      (e) => {
        if (!this.phone.matches || Math.abs(e.deltaX) > Math.abs(e.deltaY) || box.scrollWidth <= box.clientWidth) return;
        e.preventDefault();
        // 右手的单手版式里这一排是从右往左排的
        box.scrollLeft += e.deltaY * (getComputedStyle(box).direction === 'rtl' ? -1 : 1);
      },
      { passive: false },
    );
  }

  // 卡片排第几。刚庆祝过的先留在原地，等动画放完再挪，不然它一升档就跳到屏幕外面去了
  placeWish(w, order) {
    w.order = order;
    const wait = (w.holdUntil || 0) - performance.now();
    if (wait <= 0 || order <= Number(w.el.style.order || 0)) {
      w.el.style.order = order;
      return;
    }
    clearTimeout(w.orderTimer);
    w.orderTimer = setTimeout(() => (w.el.style.order = w.order), wait);
  }

  setWishes(results) {
    for (const r of results) {
      const w = this.wishEls.get(r.id);
      if (!w) continue;
      w.tier = r.tier;
      w.bonus = !!(r.bonus && r.bonus.done);
      const el = w.el;
      // 已经满意的居民收成一行，鼠标移上去再展开；还需要照顾的排在前面，再是满意但还能更进一步的，然后是有新想法没实现的，心满意足的排最后
      el.classList.toggle('compact', r.tier >= 2);
      // 旅客排在最前面。他们只有两个心愿，卡片上写"旅客"，表情比如愿的个数高一档（刚到时也是笑着的）
      this.placeWish(w, r.guest ? -1 : r.tier < 2 ? 0 : r.tier === 2 ? 1 : r.bonus && !r.bonus.done ? 2 : 3);
      el.querySelector('.tier').textContent = r.guest ? t('g.tag') : t('tier', r.tier);
      if (r.guest) el.querySelector('.wish-text').textContent = r.wish;
      el.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < 3 ? i < r.tier : w.bonus));
      el.querySelector('.wish-need').innerHTML = r.need.map((n) => `<span>${n}</span>`).join('');
      el.classList.toggle('full', !!r.full); // 头一条是“得再盖一处”：电脑上收着的卡片也要露出第二条，不然不知道盖什么样的
      el.classList.toggle('has-bonus', !!r.bonus);
      el.classList.toggle('bonus-done', w.bonus);
      el.querySelector('.wish-bonus').innerHTML = r.bonus ? `<em>${t(w.bonus ? 'wish.bonusDone' : 'wish.bonus')}</em>${r.bonus.text}` : '';
      this.setMood(w, r.tier + (r.guest ? 1 : 0));
    }
    this.renderWishDetail();
    this.syncWishBox();
  }

  // 居民数，以及还有没有新居民要来。电脑版式里那句说明收起来了，光标指上去才浮现（和繁荣度一样用浏览器自带的提示）
  setArrival(state, n, max) {
    this.lastArrival = [state, n, max];
    this.arrival.className = `arrival show ${state}${this.albumFresh ? ' fresh' : ''}`;
    this.arrival.innerHTML = `<i class="al-ico">${ICON.album}</i><b>${t('arrival.count', n, max)}</b><span>${t(`arrival.${state}`)}</span>`;
    this.arrival.title = `${t(`arrival.${state}`)}\n${t('al.open')}`;
  }

  // ---------- 图鉴 ----------
  // 一本摊开的书。电脑和横着拿的手机上一次看左右两页，竖着拿的手机上一次看一页。
  // 前面是目录（一页几个头像），最后一页是收录情况；点头像翻到那个人的专页，专页之间可以接着往前往后翻，左上角和底下都能翻回目录。
  // this.al.view：现在翻到哪儿。{ kind: 'index', at } 是目录的第几摊（单页版式里是第几页），{ kind: 'person', id } 是某个人的专页

  buildAlbum(settingsPanel) {
    const box = $('#album');
    this.albumSettings = settingsPanel;
    this.al = { view: { kind: 'index', at: 0 }, mode: 'wide', busy: false, timer: 0, settle: null, swiped: 0, seen: new Set() };
    $('#al-close').innerHTML = ICON.close;
    $('#al-prev').innerHTML = ICON.left;
    $('#al-next').innerHTML = ICON.right;
    $('#al-close').addEventListener('click', () => {
      this.h.clickSound();
      this.closeAlbum();
    });
    $('#al-prev').addEventListener('click', () => this.albumStep(-1));
    $('#al-next').addEventListener('click', () => this.albumStep(1));
    $('#al-index').addEventListener('click', () => this.albumToIndex());
    // 左右方向键翻页；Esc 先从专页回目录，在目录里再按才合上书。按键不再往下传，免得同时动了镜头
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.al.view.kind === 'person') this.albumToIndex();
        else this.closeAlbum();
      } else if (e.key === 'ArrowLeft') this.albumStep(-1);
      else if (e.key === 'ArrowRight') this.albumStep(1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    const book = $('#al-book');
    book.addEventListener('click', (e) => {
      if (performance.now() - this.al.swiped < 350) return;
      if (e.target.closest('.bk-back')) {
        this.albumToIndex();
        return;
      }
      // 专页上的“去看看 TA 的家”：合上书，镜头移过去（和点居民卡片一样）
      const go = e.target.closest('.pf-go');
      if (go) {
        this.closeAlbum();
        this.h.focusResident(go.dataset.id);
        this.openWish(go.dataset.id); // 手机上那张卡片也换成他的，不然标着他的地方、写着别人的话
        return;
      }
      const cell = e.target.closest('.al-cell');
      if (!cell) return;
      this.albumGo({ kind: 'person', id: cell.dataset.id }, 1);
    });
    // 在书上左右划一下也翻页（上下划是滚动那一页，不算）
    let from = null;
    book.addEventListener('pointerdown', (e) => {
      from = { x: e.clientX, y: e.clientY };
    });
    book.addEventListener('pointercancel', () => {
      from = null;
    });
    book.addEventListener('pointerup', (e) => {
      if (!from) return;
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      from = null;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      this.al.swiped = performance.now();
      this.albumStep(dx < 0 ? 1 : -1);
    });
    $('#al-flip').addEventListener('animationend', (e) => {
      if (e.target === e.currentTarget) this.albumSettle();
    });
    // 窗口大小变了、手机转了方向：版式不一样了就重排
    window.addEventListener('resize', () => {
      if (!box.hidden && this.albumMode() !== this.al.mode) this.renderAlbum();
    });
  }

  // 图鉴里新点亮了一个人：居民数那一颗描上金边，等玩家打开看；目录里那一格角上标“新”
  flagAlbum(id) {
    this.albumFresh = true;
    this.albumNew.add(id);
    this.arrival.classList.add('fresh');
  }

  // 打开：有新点亮的人就直接翻到目录里有他的那一页，没有就从头看
  openAlbum() {
    this.albumFresh = false;
    this.arrival.classList.remove('fresh');
    this.albumSettings.hidden = true;
    $('#feedback').hidden = true;
    $('#credits').hidden = true;
    $('#backup').hidden = true;
    $('#faq').hidden = true;
    const lay = AL_LAYOUT[this.albumMode()];
    const first = this.h.albumData().findIndex((p) => this.albumIsNew(p));
    const page = Math.floor(Math.max(0, first) / (lay.cols * lay.rows));
    this.al.view = { kind: 'index', at: lay.two ? Math.floor(page / 2) : page };
    $('#album').hidden = false;
    this.renderAlbum();
  }

  // 合上：这一回翻到过的人，“新”就算看过了，下回打开不再标
  closeAlbum() {
    this.albumSettle();
    $('#album').hidden = true;
    for (const id of this.al.seen) this.albumNew.delete(id);
    this.al.seen.clear();
  }

  albumIsNew(p) {
    return this.albumNew.has(p.id) && (p.state === 'res' || p.state === 'vis');
  }

  // 现在该用哪种版式：flat 横着拿的手机（屏幕矮），tall 竖着拿的手机（屏幕窄），wide 其余
  albumMode() {
    const q = (s) => !!window.matchMedia && window.matchMedia(s).matches;
    return q('(max-height: 500px)') ? 'flat' : q('(max-width: 700px)') ? 'tall' : 'wide';
  }

  // 不带翻页动画，照现在翻到的地方重画一遍（打开、换语言、换版式的时候）
  renderAlbum() {
    this.albumSettle();
    this.al.mode = this.albumMode();
    $('#album').dataset.mode = this.al.mode;
    for (const [id, key] of [['#al-prev', 'al.prev'], ['#al-next', 'al.next'], ['#al-close', 'cr.close']]) {
      $(id).title = t(key);
      $(id).setAttribute('aria-label', t(key));
    }
    this.albumGo(this.al.view, 0);
  }

  // 往前（-1）或往后（1）翻：目录里翻一摊，专页里翻到上一个、下一个人
  albumStep(d) {
    const v = this.al.view;
    if (v.kind === 'index') {
      const at = v.at + d;
      if (at < 0 || at >= this.al.count) return;
      this.albumGo({ kind: 'index', at }, d);
      return;
    }
    const list = this.h.albumData();
    const p = list[list.findIndex((q) => q.id === v.id) + d];
    if (p) this.albumGo({ kind: 'person', id: p.id }, d);
  }

  // 从专页翻回目录里有这个人的那一页
  albumToIndex() {
    const v = this.al.view;
    if (v.kind !== 'person') return;
    const lay = AL_LAYOUT[this.al.mode];
    const i = Math.max(0, this.h.albumData().findIndex((q) => q.id === v.id));
    const page = Math.floor(i / (lay.cols * lay.rows));
    this.albumGo({ kind: 'index', at: lay.two ? Math.floor(page / 2) : page }, -1);
  }

  // 目录的每一页。头像一页排满了换下一页，最后是收录情况；两页版式里凑成双数
  albumIndexPages(list, lay) {
    const per = lay.cols * lay.rows;
    const lit = list.filter((p) => p.state === 'res' || p.state === 'vis').length;
    const full = lit >= list.length;
    const count = `<b${full ? ' class="full"' : ''}>${t('al.count', lit, list.length)}</b>`;
    const pages = [];
    // 页眉：左页写书名，右页写收了多少；单页版式里两样都写。页脚是页码
    const frame = (inner) => {
      const n = pages.length;
      const left = !lay.two || n % 2 === 0;
      const right = !lay.two || n % 2 === 1;
      const side = !lay.two ? 'c' : left ? 'l' : 'r';
      pages.push(`<div class="bk-head"><span>${left ? t('al.title') : ''}</span>${right ? count : ''}</div>${inner}<div class="bk-foot ${side}">${n + 1}</div>`);
    };
    // 每一格：头像、名字；电脑上名字下面再写一行称号（手机上一页格子多，放不下）。
    // 头像上的小记号：住在岛上的标现在的评价（三颗点，和居民卡片上的一样），没见过又要等小岛升级的标几级，
    // 刚收进来还没翻到过的，角上标“新”
    const wide = this.al.mode === 'wide';
    for (let i = 0; i < list.length; i += per) {
      const cells = list.slice(i, i + per).map((p) => {
        const known = p.state !== 'off';
        const mark =
          p.state === 'res'
            ? `<i class="al-pips">${[0, 1, 2].map((k) => `<b${k < p.tier ? ' class="on"' : ''}></b>`).join('')}</i>`
            : p.state === 'off' && p.locked
              ? `<i class="al-lv">${ICON.lock}${t('al.lv', p.lv + 1)}</i>`
              : '';
        const fresh = this.albumIsNew(p) ? `<i class="al-new">${t('al.new')}</i>` : '';
        return (
          `<button class="al-cell ${p.state}" data-id="${p.id}">` +
          `<div class="al-face"><div class="avatar" style="--c:${p.look.body}">${avatar(p.id, p.look, p.face)}</div>${mark}${fresh}</div>` +
          `<span>${known ? p.name : t('al.unknown')}</span>${wide && known ? `<small>${p.title}</small>` : ''}</button>`
        );
      });
      frame(`<div class="al-grid" style="--cols:${lay.cols};--rows:${lay.rows}">${cells.join('')}</div>`);
    }
    // 最后一页：收录情况。同一张脸照四种样子各画一遍（挑一位住在岛上的人来示范），旁边写这种样子是什么意思、现在有几位；
    // 上面一条进度：珊瑚色是住在岛上的，青绿是来做过客的
    const tally = { res: 0, vis: 0, now: 0, off: 0 };
    for (const p of list) tally[p.state]++;
    const demo = list.find((p) => p.state === 'res') || list[0];
    const rows = ['res', 'vis', 'now', 'off'].map(
      (s) =>
        `<li class="${s}"><div class="avatar" style="--c:${demo.look.body}">${avatar(demo.id, demo.look, s === 'off' ? 1 : 3)}</div>` +
        `<div><b>${t(`al.${s}`)}</b><small>${t(`al.${s}.d`)}</small></div><em>${tally[s]}</em></li>`,
    );
    const bar = ['res', 'vis'].map((s) => `<i class="${s}" style="width:${(tally[s] / list.length) * 100}%"></i>`).join('');
    frame(`<div class="al-guide"><h5>${t('al.guide')}</h5><div class="al-bar">${bar}</div><ul>${rows.join('')}</ul><p class="al-end">${t(full ? 'al.full' : 'al.note')}</p></div>`);
    if (lay.two && pages.length % 2) pages.push(`<div class="al-blank">${ICON.album}</div>`);
    return pages;
  }

  // 专页的上半（两页版式里是左页）：照片、名字、称号，盖一个章；人在岛上的话，底下一颗按钮带镜头过去
  albumHero(p) {
    const known = p.state !== 'off';
    return (
      `<div class="pf-hero ${p.state}${p.go ? ' go' : ''}"><div class="pf-photo"><div class="avatar" style="--c:${p.look.body}">${avatar(p.id, p.look, p.face)}</div>` +
      `<i>No.${String(p.no).padStart(2, '0')}</i></div><div class="pf-who"><h4>${known ? p.name : t('al.unknown')}</h4>` +
      `<p>${known ? p.title : t('al.off')}</p>${known ? `<em class="pf-stamp ${p.state}">${t(`al.stamp.${p.state}`)}</em>` : ''}` +
      `${p.go ? `<button class="pf-go" data-id="${p.id}">${ICON.tags}${t(`al.go.${p.go}`)}</button>` : ''}</div></div>`
    );
  }

  // 专页的下半（右页）：介绍、住处和性子、心愿；住在岛上的再写上现在的评价和这时候会说的话，
  // 正在做客的提醒一句还差什么。没见过的人只给一句提示
  albumBody(p) {
    if (p.state === 'off') {
      return `<div class="pf-body"><h5>${t('al.sec.bio')}</h5><p>${t('al.offBio')}</p><p class="pf-hint">${p.locked ? t('al.hintLv', p.lv + 1) : t('al.hintAny')}</p></div>`;
    }
    const last =
      p.state === 'res'
        ? `<h5>${t('al.sec.say', t('tier', p.tier))}</h5><blockquote>${p.say}</blockquote>`
        : p.state === 'now'
          ? `<p class="pf-hint">${t('al.hintNow')}</p>`
          : '';
    // 实现过的新想法，新的在前
    const deeds = p.deeds.length ? `<h5>${t('al.sec.deeds')}</h5><ul class="pf-deeds">${p.deeds.map((s) => `<li>${s}</li>`).join('')}</ul>` : '';
    return (
      `<div class="pf-body"><h5>${t('al.sec.bio')}</h5><p>${p.bio}</p>` +
      `<dl><dt>${t('al.sec.home')}</dt><dd>${t(`al.home.${p.home}`)}</dd><dt>${t('al.sec.mood')}</dt><dd>${t(`al.mood.${p.mood}`)}</dd></dl>` +
      `<h5>${t('al.sec.wish')}</h5><p>${p.wish}</p>${last}${deeds}</div>`
    );
  }

  // 翻到 view 那儿该看见什么：{ view, l, r, count, pos }。l、r 是左右两页（单页版式只用 r），count 目录一共几摊，pos 底下那一栏写的位置
  albumPages(view, list, lay) {
    const p = view.kind === 'person' ? list.find((q) => q.id === view.id) : null;
    if (p) {
      const state = `<b>${t(`al.${p.state}`)}</b>`;
      const pos = `${p.no} / ${list.length}`;
      // 专页的页眉左边不写书名，放一颗翻回目录的按钮
      const back = `<button class="bk-back">${ICON.left}${t('al.index')}</button>`;
      if (!lay.two) return { view, l: '', r: `<div class="bk-head">${back}${state}</div><div class="pf-one">${this.albumHero(p)}${this.albumBody(p)}</div>`, pos };
      return {
        view,
        l: `<div class="bk-head">${back}</div>${this.albumHero(p)}<div class="bk-foot l"></div>`,
        r: `<div class="bk-head"><span></span>${state}</div>${this.albumBody(p)}<div class="bk-foot r"></div>`,
        pos,
      };
    }
    const pages = this.albumIndexPages(list, lay);
    const count = lay.two ? pages.length / 2 : pages.length;
    const at = Math.min(Math.max(0, view.at || 0), count - 1);
    const pos = `${at + 1} / ${count}`;
    return lay.two ? { view: { kind: 'index', at }, l: pages[at * 2], r: pages[at * 2 + 1], count, pos } : { view: { kind: 'index', at }, l: '', r: pages[at], count, pos };
  }

  // 翻到 view。dir：1 往后翻，-1 往前翻，0 不带动画直接换。
  // 两页版式：往后翻是右页绕着书脊翻到左边，它的背面就是新的左页，底下露出新的右页；往前翻反过来。
  // 单页版式：往后翻是这一页朝左掀走，往前翻是上一页从左边盖回来
  albumGo(view, dir = 0) {
    const a = this.al;
    this.albumSettle();
    const lay = AL_LAYOUT[a.mode];
    const list = this.h.albumData();
    const pg = this.albumPages(view, list, lay);
    a.view = pg.view;
    if (pg.count) a.count = pg.count;
    // 这一回翻到过谁记下来，合上书的时候用
    if (pg.view.kind === 'person') a.seen.add(pg.view.id);
    else {
      const n = lay.cols * lay.rows * (lay.two ? 2 : 1);
      for (const p of list.slice(pg.view.at * n, pg.view.at * n + n)) a.seen.add(p.id);
    }
    const person = pg.view.kind === 'person';
    $('#al-index').hidden = !person;
    $('#al-pos').textContent = pg.pos;
    const at = person ? list.findIndex((q) => q.id === pg.view.id) : pg.view.at;
    $('#al-prev').disabled = at <= 0;
    $('#al-next').disabled = at >= (person ? list.length : a.count) - 1;
    const box = $('#album');
    const L = $('#al-l');
    const R = $('#al-r');
    const calm = !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!dir || box.hidden || calm) {
      L.innerHTML = pg.l;
      R.innerHTML = pg.r;
    } else {
      const F = $('#al-flip');
      const front = $('#al-f');
      const back = $('#al-b');
      this.h.pageSound();
      if (!lay.two) {
        if (dir > 0) {
          front.innerHTML = R.innerHTML;
          R.innerHTML = pg.r;
        } else front.innerHTML = pg.r;
      } else if (dir > 0) {
        front.innerHTML = R.innerHTML;
        back.innerHTML = pg.l;
        R.innerHTML = pg.r;
      } else {
        front.innerHTML = L.innerHTML;
        back.innerHTML = pg.r;
        L.innerHTML = pg.l;
      }
      void F.offsetWidth; // 上一次的动画刚收掉，先让浏览器结一次样式，下面的动画才会从头放
      F.className = `bk-flip ${dir > 0 ? 'fwd' : 'back'}`;
      F.hidden = false;
      a.busy = true;
      a.settle = () => {
        L.innerHTML = pg.l;
        R.innerHTML = pg.r;
      };
      // 动画没放完也照样收尾（页面在后台、浏览器省掉了动画的时候）
      a.timer = setTimeout(() => this.albumSettle(), AL_FLIP + 150);
    }
    // 被换掉的那一页上原来有焦点的话，焦点还留在书上，方向键和 Esc 才接得到
    if (!box.hidden && !box.contains(document.activeElement)) box.focus({ preventScroll: true });
  }

  // 翻页动画收尾：两页都换成新的，翻起来的那一页收掉
  albumSettle() {
    const a = this.al;
    if (!a.busy) return;
    a.busy = false;
    clearTimeout(a.timer);
    a.settle();
    a.settle = null;
    const F = $('#al-flip');
    F.hidden = true;
    F.className = 'bk-flip';
    $('#al-f').innerHTML = '';
    $('#al-b').innerHTML = '';
  }

  setMood(w, mood) {
    if (w.mood === mood) return;
    w.mood = mood;
    w.el.querySelector('.avatar').innerHTML = avatar(w.spec.id, w.spec.look, mood);
  }

  // 摆放前的预览：这一步会让居民的评价变成什么。preview：[{ id, tier, bonus }]
  setPreview(preview) {
    for (const [id, w] of this.wishEls) {
      const p = preview && preview.find((x) => x.id === id);
      const delta = p ? p.tier - w.tier : 0;
      const bonus = p && !delta ? Number(p.bonus) - Number(w.bonus) : 0;
      w.el.classList.toggle('up', delta > 0 || bonus > 0);
      w.el.classList.toggle('down', delta < 0 || bonus < 0);
      const tag = w.el.querySelector('.wish-preview');
      let text = '';
      if (p && p.love) {
        text = t('preview.love');
        this.setMood(w, 3);
      } else if (delta) {
        text = t(delta > 0 ? 'preview.up' : 'preview.down', t(w.guest ? 'g.tier' : 'tier', p.tier));
        this.setMood(w, delta < 0 ? 4 : p.tier + (w.guest ? 1 : 0));
      } else if (bonus) {
        text = t(bonus > 0 ? 'preview.bonusUp' : 'preview.bonusDown');
        this.setMood(w, bonus < 0 ? 4 : 3);
      } else {
        this.setMood(w, w.tier + (w.guest ? 1 : 0));
      }
      // 标签多宽，名字就让出多宽（styles.css 里用 --pill）。只在字变了的时候量一次
      if (text && tag.textContent !== text) {
        tag.textContent = text;
        w.el.querySelector('.wish-top').style.setProperty('--pill', `${tag.offsetWidth}px`);
      }
    }
    // 手机上头像排成一行，人多了要左右滑：这一步会影响到的人（先看会变差的）自己滑进来，不用玩家去找
    if (this.touch && preview) {
      const first = this.wishBox.querySelector('.wish.down') || this.wishBox.querySelector('.wish.up');
      if (first) first.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
    if (this.openWishId) this.renderWishDetail();
  }

  celebrate(id) {
    const w = this.wishEls.get(id);
    if (!w) return;
    const el = w.el;
    w.holdUntil = performance.now() + 2600;
    el.classList.remove('celebrate');
    void el.offsetWidth;
    el.classList.add('celebrate');
  }

  // 这位居民想让玩家注意到他：头像（卡片）亮一圈金边，不在眼前就滑进来。点开或者过一会儿就收
  beckon(id) {
    clearTimeout(this.beckonTimer);
    for (const w of this.wishEls.values()) w.el.classList.remove('beckon');
    const w = this.wishEls.get(id);
    if (!w) return;
    w.el.classList.add('beckon');
    w.el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    this.beckonTimer = setTimeout(() => this.beckon(''), 9000);
  }

  setBubble(id, text, x, y) {
    const b = this.bubbleEls.get(id);
    if (!b) return;
    if (!text) {
      if (b.text) {
        b.text = b.shown = '';
        b.fresh = true;
        b.el.classList.remove('show');
      }
      return;
    }
    // shown：气泡里现在写着的那句。换了语言会被清掉，名字就按新语言重写
    if (b.shown !== text) {
      b.text = b.shown = text;
      b.el.innerHTML = `<b>${b.spec.name}</b>${text}`;
      b.el.classList.add('show');
      // 尺寸只在文字变了的时候量一次，不要每帧都逼浏览器重新排版
      // 折了行的，框收窄到刚好包住最长那一行，少挡一点岛
      b.el.style.width = '';
      const words = document.createRange();
      words.selectNodeContents(b.el);
      const { paddingLeft, paddingRight } = getComputedStyle(b.el);
      b.el.style.width = `${Math.ceil(words.getBoundingClientRect().width + parseFloat(paddingLeft) + parseFloat(paddingRight)) + 1}px`;
      b.w = b.el.offsetWidth;
      b.h = b.el.offsetHeight;
    }
    b.x = Math.min(window.innerWidth - b.w - 8, Math.max(8, x + 6));
    b.y = y - b.h - 6;
  }

  // 这一帧要显示的气泡都报上来以后（setBubble）一起摆：挨在一起说话的，上面那个再往上让，不然字叠着字谁的都看不清。
  // 让多少是慢慢变的，两个人走着走着换了高低，气泡也不会跳
  placeBubbles() {
    const list = [...this.bubbleEls.values()].filter((b) => b.text).sort((a, b) => b.y - a.y);
    const GAP = 4;
    const hit = (b, o) => Math.abs(b.x + b.w / 2 - o.x - o.w / 2) < (b.w + o.w) / 2 + GAP && b.at + b.h + GAP > o.at && b.at < o.at + o.h + GAP;
    // 摆好的（done）不动，后来的让；让开这个可能又碰上那个，让到谁都不碰为止
    const clear = (b, done, go) => {
      for (let n = done.length; n > 0; n--) {
        const o = done.find((q) => hit(b, q));
        if (!o) return;
        b.at = go(o);
      }
    };
    list.forEach((b, i) => {
      b.at = b.y;
      clear(b, list.slice(0, i), (o) => o.at - b.h - GAP);
    });
    // 顶到屏幕上沿没处让了：从最上面那个起，底下的依次往下挪
    list.sort((a, b) => a.at - b.at).forEach((b, i) => {
      b.at = Math.max(8, b.at);
      clear(b, list.slice(0, i), (o) => o.at + o.h + GAP);
    });
    for (const b of list) {
      const up = b.y - b.at;
      b.up = b.fresh ? up : b.up + (up - b.up) * 0.18;
      b.fresh = false;
      b.el.style.transform = `translate(${b.x}px, ${Math.max(8, b.y - b.up)}px)`;
    }
  }

  // 手机上标记和气泡会撞在一起：点居民时他说的那句写进上方的卡片里（renderWishDetail）。line 为空就不写
  setQuote(id, line) {
    this.quote = line ? { id, line } : null;
    if (this.openWishId === id) this.renderWishDetail();
  }

  // ---------- 认房子 ----------

  // 顶栏上"住户标签"那个开关亮不亮
  setMarksMode(mode) {
    for (const b of $('#mark-seg').children) b.classList.toggle('on', b.dataset.v === mode);
  }

  setTagsOn(on) {
    const b = $('#btn-tags');
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  }

  // 房子上的住户标签。list：这一帧要显示的 [{ id, x, y, near }]，不在里面的收起来。
  // 头像直接用居民卡片上现在的表情，摆放前的预览也会跟着变
  setTags(list) {
    if (!list.length && !this.tagsShown) return;
    const seen = new Set();
    for (const s of list) {
      const w = this.wishEls.get(s.id);
      if (!w) continue;
      let g = this.tagEls.get(s.id);
      if (!g) {
        const el = document.createElement('div');
        el.className = 'tag';
        el.innerHTML = `<div class="avatar" style="--c:${w.spec.look.body}"></div><b></b>`;
        this.tagBox.appendChild(el);
        g = { el, key: '' };
        this.tagEls.set(s.id, g);
      }
      const key = `${w.mood}|${w.spec.name}|${s.paint}`;
      if (g.key !== key) {
        g.key = key;
        g.el.firstChild.innerHTML = avatar(s.id, w.spec.look, w.mood);
        g.el.lastChild.textContent = w.spec.name;
        if (s.paint) {
          const i = document.createElement('i');
          i.textContent = s.paint;
          g.el.lastChild.appendChild(i);
        }
      }
      g.el.classList.add('show');
      g.el.classList.toggle('near', !!s.near);
      g.el.style.transform = `translate(${s.x}px, ${s.y}px)`;
      seen.add(s.id);
    }
    for (const [id, g] of this.tagEls) if (!seen.has(id)) g.el.classList.remove('show');
    this.tagsShown = seen.size > 0;
  }

  // 鼠标指着或点中的那座房子里住的人：他们的卡片描一圈边。reveal：顺便把第一张卡片滚到看得见的地方
  setPeek(ids, reveal = false) {
    for (const [id, w] of this.wishEls) w.el.classList.toggle('peek', ids.includes(id));
    const first = reveal && this.wishEls.get(ids[0]);
    if (first) first.el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }

  // ---------- 提示 ----------

  setHint(text, x, y, bad) {
    if (!text) {
      this.hint.classList.remove('show');
      return;
    }
    // 宽度只在字变了的时候量一次；靠右、靠下时往回收，不让它伸出画面
    if (this.hint.textContent !== text) {
      this.hint.textContent = text;
      this.hintW = this.hint.offsetWidth;
      this.hintTop = $('#toolbar-wrap').getBoundingClientRect().top;
    }
    this.hint.classList.toggle('bad', !!bad);
    this.hint.classList.add('show');
    const px = Math.max(8, Math.min(x + 18, window.innerWidth - this.hintW - 8));
    // 快碰到底下的工具栏和分页了：翻到光标上方，免得被挡住
    const py = y + 46 > this.hintTop ? y - 38 : y + 20;
    this.hint.style.transform = `translate(${px}px, ${py}px)`;
  }

  // ---------- 反馈与建议 ----------

  buildFeedback(settingsPanel) {
    const box = $('#feedback');
    const text = $('#fb-text');
    const contact = $('#fb-contact');
    const send = $('#fb-send');
    const kinds = $('#fb-kind');
    this.fbMsg = $('#fb-msg');
    let kind = ''; // 一开始哪类都不选：要玩家自己点一下，寄来的信标题里的分类才可信
    let busy = false;
    text.maxLength = MAX_LEN;
    kinds.innerHTML = KINDS.map((k) => `<button data-kind="${k}"></button>`).join('');
    const pick = (k) => {
      kind = k;
      for (const b of kinds.children) b.classList.toggle('on', b.dataset.kind === k);
      kinds.classList.remove('ask');
    };
    kinds.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.h.clickSound();
      pick(b.dataset.kind);
      this.setFeedbackMsg('');
      text.focus();
    });
    const close = () => {
      box.hidden = true;
      this.setFeedbackMsg('');
    };
    // 没配收件钥匙的版本不出现入口
    const open = $('#btn-feedback');
    open.hidden = !feedbackOn();
    open.addEventListener('click', () => {
      this.h.clickSound();
      settingsPanel.hidden = true;
      $('#credits').hidden = true;
      $('#faq').hidden = true;
      box.hidden = false;
      if (kind) text.focus();
    });
    $('#fb-cancel').addEventListener('click', close);
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // 不再往下传，免得顺带把后面小岛上选中的工具也放下
      close();
    });
    text.addEventListener('input', () => this.setFeedbackMsg(''));
    send.addEventListener('click', async () => {
      if (busy) return;
      if (!kind) {
        kinds.classList.add('ask');
        return this.setFeedbackMsg('fb.pick', true);
      }
      const body = text.value.trim();
      if (body.length < MIN_LEN) return this.setFeedbackMsg('fb.short', true);
      if (cooling()) return this.setFeedbackMsg('fb.wait', true);
      busy = true;
      send.disabled = true;
      this.setFeedbackMsg('fb.sending');
      const ok = await this.h.sendFeedback({ kind, text: body, contact: contact.value.trim() });
      busy = false;
      send.disabled = false;
      if (ok) {
        text.value = '';
        pick('');
        close();
        this.toast(t('fb.sent'), 2.6);
      } else this.setFeedbackMsg('fb.fail', true);
    });
  }

  // 面板底下那行小字。记的是文字的键，换语言时能跟着换
  setFeedbackMsg(key, bad = false) {
    if (!this.fbMsg) return;
    if (key !== undefined) this.fbMsgKey = [key, bad];
    const [k, isBad] = this.fbMsgKey || ['', false];
    this.fbMsg.textContent = k ? t(k) : '';
    this.fbMsg.classList.toggle('bad', isBad);
  }

  // ---------- 存档备份 ----------

  // 导出：把小岛写成一段文字让玩家自己收好；导入：贴回这段文字，先看一眼里面是什么，再按一次才真的换掉。
  // 还有平时藏着的第三页：以前有存档没读出来的话，把当时留下的原文给玩家复制走
  buildBackup(settingsPanel) {
    const box = $('#backup');
    const text = $('#bk-text');
    const go = $('#bk-go');
    const modes = $('#bk-mode');
    const msg = $('#bk-msg');
    let mode = 'out';
    let ready = null; // 已经检查通过、等玩家再按一次确认的那段文字
    let doneTimer = 0;
    const say = (s, bad = false) => {
      msg.textContent = s;
      msg.classList.toggle('bad', bad);
      msg.classList.remove('good');
    };
    // 复制成功的样子收回去
    const undone = () => {
      clearTimeout(doneTimer);
      go.classList.remove('done');
      box.classList.remove('copied');
    };
    const setMode = (m) => {
      mode = m;
      ready = null;
      for (const b of modes.children) b.classList.toggle('on', b.dataset.mode === m);
      text.readOnly = m !== 'in';
      text.value = m === 'out' ? this.h.exportSave() : m === 'old' ? this.h.brokenSave() : '';
      text.placeholder = m === 'in' ? t('bk.paste') : '';
      text.scrollTop = 0;
      $('#bk-note').textContent = t(`bk.${m}Note`);
      undone();
      go.textContent = t(m === 'in' ? 'bk.load' : 'bk.copy');
      say('');
    };
    const close = () => (box.hidden = true);
    const selectAll = () => {
      text.focus();
      text.setSelectionRange(0, text.value.length);
    };
    const copy = async () => {
      let ok = false;
      try {
        await navigator.clipboard.writeText(text.value);
        ok = true;
      } catch (e) {
        // 有些内置浏览器不给用剪贴板接口：退回老办法，选中后让浏览器复制
        try {
          selectAll();
          ok = document.execCommand('copy');
        } catch (e2) {
          /* 两种都不行，就请玩家自己长按复制 */
        }
      }
      if (!ok) selectAll();
      say(t(ok ? 'bk.copiedNote' : 'bk.copyFail'), !ok);
      // 复制成了要看得出来：按钮变绿打勾跳一下，文字框描一圈绿边，提示变绿；过几秒按钮变回“复制”
      undone();
      if (ok) {
        msg.classList.add('good');
        box.classList.add('copied');
        go.innerHTML = `${ICON.check}<span>${t('bk.copied')}</span>`;
        void go.offsetWidth;
        go.classList.add('done');
        doneTimer = setTimeout(() => {
          undone();
          if (mode !== 'in') go.textContent = t('bk.copy');
        }, 3000);
      }
      // 自动复制不成的也算：文字已经替玩家选中了，接下来是手动复制
      if (mode === 'out') this.h.backedUp();
    };
    // m：直接翻到哪一页（'old' 是没读出来的那份）
    this.openBackup = (m = 'out') => {
      this.h.clickSound();
      settingsPanel.hidden = true;
      $('#feedback').hidden = true;
      $('#credits').hidden = true;
      $('#faq').hidden = true;
      this.closeAlbum();
      const old = !!this.h.brokenSave();
      modes.querySelector('[data-mode="old"]').hidden = !old;
      setMode(m === 'old' && old ? 'old' : 'out');
      box.hidden = false;
    };
    $('#btn-backup').addEventListener('click', () => this.openBackup());
    modes.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.dataset.mode === mode) return;
      this.h.clickSound();
      setMode(b.dataset.mode);
      if (mode === 'in') text.focus();
    });
    // 导出时点一下文字就整段选中，手动复制也方便
    text.addEventListener('click', () => {
      if (mode !== 'in') selectAll();
    });
    text.addEventListener('input', () => {
      if (mode !== 'in') return;
      ready = null;
      go.textContent = t('bk.load');
      say('');
    });
    go.addEventListener('click', () => {
      this.h.clickSound();
      if (mode !== 'in') return copy();
      const code = text.value;
      if (!code.trim()) return say(t('bk.empty'), true);
      if (ready === code) {
        if (!this.h.applyImport(code)) say(t('bk.fail'), true);
        return;
      }
      const res = this.h.checkImport(code);
      if (!res.ok) return say(t(res.why), true);
      ready = code;
      say(t('bk.found', res.level, res.people));
      go.textContent = t('bk.replace');
    });
    $('#bk-close').addEventListener('click', close);
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // 不再往下传，免得顺带把后面小岛上选中的工具也放下
      close();
    });
  }

  // ---------- 常见问题 ----------

  buildFaq(settingsPanel) {
    const box = $('#faq');
    const close = () => (box.hidden = true);
    $('#btn-faq').addEventListener('click', () => {
      this.h.clickSound();
      settingsPanel.hidden = true;
      $('#feedback').hidden = true;
      $('#credits').hidden = true;
      $('#backup').hidden = true;
      box.hidden = false;
      $('#faq-body').scrollTop = 0;
      $('#faq-close').focus();
    });
    $('#faq-close').addEventListener('click', close);
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // 不再往下传，免得顺带把后面小岛上选中的工具也放下
      close();
    });
  }

  // 问答写在文字表的 faq 里：[[问, 答], …]，答里用换行分段。点问题展开回答，第一条先展开着
  renderFaq() {
    $('#faq-body').innerHTML = t('faq')
      .map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${q}</summary>${a.split('\n').map((p) => `<p>${p}</p>`).join('')}</details>`)
      .join('');
  }

  // ---------- 重新开始 ----------

  // 先弹一张确认：写明会清掉什么，劝玩家先导出一份存档（给一颗直接去备份的按钮）；
  // “清空重来”那颗要等三秒才点得动，免得手快连点两下小岛就没了
  buildResetAsk(settingsPanel) {
    const box = $('#reset-ask');
    const go = $('#rs-go');
    let timer = 0;
    const close = () => {
      clearInterval(timer);
      box.hidden = true;
    };
    this.closeResetAsk = close;
    this.resetBtn.addEventListener('click', () => {
      this.h.clickSound();
      settingsPanel.hidden = true;
      const info = this.h.islandInfo();
      $('#rs-what').textContent = t('rs.what', info.level, info.people);
      let left = 3;
      go.disabled = true;
      go.textContent = t('rs.wait', left);
      clearInterval(timer);
      timer = setInterval(() => {
        left--;
        if (left > 0) {
          go.textContent = t('rs.wait', left);
          return;
        }
        clearInterval(timer);
        go.disabled = false;
        go.textContent = t('rs.go');
      }, 1000);
      box.hidden = false;
      $('#rs-cancel').focus();
    });
    $('#rs-cancel').addEventListener('click', close);
    $('#rs-backup').addEventListener('click', () => {
      close();
      this.openBackup();
    });
    go.addEventListener('click', () => {
      if (go.disabled) return;
      close();
      this.h.reset();
    });
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // 不再往下传，免得顺带把后面小岛上选中的工具也放下
      close();
    });
  }

  // ---------- 制作与鸣谢 ----------

  buildCredits(settingsPanel) {
    const box = $('#credits');
    const close = () => (box.hidden = true);
    $('#btn-credits').addEventListener('click', () => {
      this.h.clickSound();
      settingsPanel.hidden = true;
      $('#feedback').hidden = true;
      $('#faq').hidden = true;
      box.hidden = false;
      $('#cr-close').focus();
    });
    $('#cr-close').addEventListener('click', close);
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // 不再往下传，免得顺带把后面小岛上选中的工具也放下
      close();
    });
  }

  // 名单按 music.js 里的曲目现排，换了曲目不用另外改这里
  renderCredits() {
    $('#cr-body').innerHTML =
      `<h4>${t('cr.by')}</h4><p>${AUTHOR}</p><h4>${t('cr.music')}</h4><ul class="cr-list">` +
      TRACKS.map((k) => `<li><a href="${k.url}" target="_blank" rel="noopener">${k.title}</a><span>${k.by}</span></li>`).join('') +
      `</ul><p class="s-note">${t('cr.musicNote')}</p><h4>${t('cr.tech')}</h4><p>${t('cr.techNote')}</p><p>${t('cr.thanks')}</p>`;
    $('#cr-ver').textContent = t('cr.version', VERSION);
  }

  // 一直留在画面上方、要玩家自己关掉的通知：只用来说和存档有关的大事。action：带一颗按钮（{ label, run }）
  notice(text, action = null) {
    let el = $('#notice');
    if (!el) {
      el = document.createElement('div');
      el.id = 'notice';
      el.setAttribute('role', 'alert');
      $('#ui').appendChild(el);
    }
    el.textContent = '';
    const p = document.createElement('p');
    p.textContent = text;
    el.appendChild(p);
    const add = (cls, label, run) => {
      const b = document.createElement('button');
      b.className = cls;
      b.textContent = label;
      b.addEventListener('click', () => {
        el.hidden = true;
        if (run) run();
      });
      el.appendChild(b);
    };
    if (action) add('go', action.label, action.run);
    add('', t('cr.close'));
    el.hidden = false;
  }

  // action：提示条上带一颗按钮（{ label, run }），这时提示条才点得到。once：过期就算了，不用再补一次；
  // wait：有别的带按钮的正露着，就排在它后面，不去顶它。谁上岛了、换季了这些自己冒出来的消息没有按钮，也带上 wait：
  // 手机上的“撤销”只露几秒，给顶掉就反悔不了了。
  // 带按钮的那条要是露了没几秒就被别的提示顶掉（比如正好有居民的评价变了），等顶它的那条收起来以后再露一次，只补这一次
  toast(text, seconds = 1.8, action = null, came = false) {
    const el = this.toastEl;
    const shown = el.classList.contains('show');
    const on = shown ? this.toastOn : null; // 正露着的、带按钮的那条
    if (action && action.wait && ((on && on.text !== text) || (shown && this.toastUndo))) {
      this.toastQueue.push({ text, seconds, action });
      return;
    }
    if (action && !action.label) action = null;
    if (on && !on.came && on.text !== text && performance.now() - on.at < 6000) this.toastQueue.push({ ...on, came: true });
    this.toastOn = action && !action.once ? { text, seconds, action, at: performance.now(), came } : null;
    this.toastUndo = !!action && !!action.undo;
    el.textContent = text;
    el.classList.toggle('act', !!action);
    if (action) {
      const b = document.createElement('button');
      b.textContent = action.label;
      b.addEventListener('click', () => {
        this.endToast();
        action.run();
      });
      el.appendChild(b);
    }
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.endToast(), seconds * 1000);
  }

  // 这一条收起来；后面还排着的，隔一小会儿接着露
  endToast() {
    this.toastEl.classList.remove('show');
    this.toastUndo = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      const next = this.toastQueue.shift();
      if (next) this.toast(next.text, next.seconds, next.action, next.came);
    }, 400);
  }

  // 又动了别的东西：还露着的那条“拆掉了 [撤销]”收起来，不然点下去撤掉的是后来那一步
  dropUndoToast() {
    if (this.toastUndo) this.endToast();
  }

  hideStart() {
    $('#start').classList.add('gone');
    document.body.classList.remove('titled');
  }

  // 开始画面一上来是一片雾（只有标题和按钮），后面的岛准备好了雾再散开
  clearMist() {
    requestAnimationFrame(() => $('#start').classList.add('clear'));
  }

  // 头一次来的玩家按下开始：标题和按钮退掉，写一句话，后面的岛自己收回去。这时候再点一下就跳过
  foldStart(line) {
    const el = $('#start');
    el.querySelector('.start-line').textContent = line;
    el.classList.add('fold');
    // 有人习惯连点两下：过一会儿才开始认，不然第二下就把整段跳过去了
    setTimeout(() => el.addEventListener('pointerdown', () => this.h.start()), 600);
  }

  // 界面快出来了：那句话先退掉，不和卡片叠在一起
  hushStart() {
    $('#start').classList.add('hush');
  }

  // 不演动画的版本：雾合上，写一句话，趁看不见的时候换岛，再散开
  coverStart(line, swap) {
    const el = $('#start');
    el.querySelector('.start-line').textContent = line;
    el.classList.add('cover');
    el.classList.remove('clear');
    setTimeout(swap, 1500);
  }

  // from：从第几步开始（老玩家只需要看新加的最后一步）
  showTutorial(onDone, from = 0) {
    const box = $('#tutorial');
    this.tutDone = onDone;
    // 触屏的说法不一样；其中"居民在哪"那一步只有手机版式才换
    const tutSteps = () => {
      if (!this.touch) return this.phone.matches ? t('tut').map((s, k) => (k === 3 ? t('tut.touch')[3] : s)) : t('tut');
      if (this.dock) return t('tut.dock');
      return t('tut.touch').map((s, k) => (k === 3 && !this.phone.matches ? t('tut')[3] : s));
    };
    let i = from < 0 ? t('tut').length + from : from;
    const done = () => {
      box.hidden = true;
      this.tutRender = null;
      this.tutDone = null;
      if (onDone) onDone();
    };
    const render = () => {
      const steps = tutSteps();
      const [title, text] = steps[i];
      const last = i === steps.length - 1;
      box.innerHTML =
        `<h3>${title}</h3><p>${text}</p><div class="tut-foot"><span class="dots">` +
        (from ? '' : steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')) +
        `</span>${last ? '' : `<button class="tut-skip">${t('tut.skip')}</button>`}<button class="tut-next">${t(last ? 'tut.go' : 'tut.next')}</button></div>`;
      box.querySelector('.tut-next').addEventListener('click', () => {
        this.h.clickSound();
        if (last) done();
        else {
          i++;
          render();
        }
      });
      const skip = box.querySelector('.tut-skip');
      if (skip) skip.addEventListener('click', done);
    };
    box.hidden = false;
    this.tutRender = render; // 说明开着的时候换语言，要重画这一步
    render();
  }

  // 点了某位居民：他还缺的那样东西在工具栏里亮一会儿（secs 秒）。busy：手里正拿着东西，不替玩家翻页，只亮它所在的分页
  pointTool(id, busy, secs = 0) {
    clearTimeout(this.pointTimer);
    for (const el of document.querySelectorAll('.want-hit')) el.classList.remove('want-hit');
    const m = MODULES.find((x) => x.id === id);
    const tab = m ? m.tab : id === 'paint' ? 'paint' : ''; // 'paint'：哪种颜色都行，只指到粉刷那一页
    const on = (!!tab || id === 'move') && !this.guide; // 引路正指着别的按钮：只亮一处
    document.body.classList.toggle('pointing', on);
    if (!on) return;
    if (tab && tab !== this.tab && !busy) this.h.setTab(tab, true);
    if (tab && (tab !== this.tab || !m)) this.tabEls.get(tab).classList.add('want-hit');
    if (m || id === 'move') {
      this.toolEls.get(id).classList.add('want-hit');
      this.revealTool(this.toolEls.get(id));
    }
    this.pointTimer = setTimeout(() => this.pointTool(''), secs * 1000);
  }

  // 要标的格子全被楼挡着：把该按的转镜头按钮也圈亮。dir：-1 左、1 右、0 不用转
  pointCam(dir) {
    $('#cam-left').classList.toggle('want-hit', dir < 0);
    $('#cam-right').classList.toggle('want-hit', dir > 0);
  }

  // 新手引路（guide.js）：一句为什么、一句怎么做，再把该点的按钮圈亮。g 为空就收起。
  // why、how：文字的键；tool 该拿哪样模块；cam 该往哪边转镜头；who 说的是哪位居民；end 跳过或看完
  setGuide(g) {
    // 要拿的模块不在眼前这一页，就先指它所在的分页
    const tab = g && g.tool ? MODULES.find((m) => m.id === g.tool).tab : '';
    const key = g ? [g.why, g.how, g.once, g.tool, tab === this.tab, g.cam].join() : '';
    if (key === this.guideKey) return;
    this.guideKey = key;
    this.guide = g;
    const hit = !g ? null : g.cam ? $(g.cam < 0 ? '#cam-left' : '#cam-right') : !g.tool ? null : tab === this.tab ? this.toolEls.get(g.tool) : this.tabEls.get(tab);
    for (const el of document.querySelectorAll('.guide-hit')) if (el !== hit) el.classList.remove('guide-hit');
    if (hit) {
      hit.classList.add('guide-hit');
      this.revealTool(hit);
    }
    for (const [id, w] of this.wishEls) w.el.classList.toggle('guide-who', !!g && g.who === id);
    this.guideHit = hit && g.tool ? (tab === this.tab ? `name.${g.tool}` : `tab.${tab}`) : '';
    this.renderGuide();
  }

  renderGuide() {
    const box = $('#guide');
    const g = this.guide;
    box.hidden = !g;
    document.body.classList.toggle('guiding', !!g);
    if (!g) return;
    const how = t(g.how, { touch: this.touch, once: g.once, phone: this.phone.matches, name: this.guideHit ? t(this.guideHit) : '' });
    const dots = Array.from({ length: g.parts }, (_, k) => `<i class="${k <= g.part ? 'on' : ''}"></i>`).join('');
    box.innerHTML = `<div class="guide-say" role="status"><b>${t(g.why, ...g.names.map((n) => t(n)))}</b><p>${how}</p><span class="dots" aria-hidden="true">${dots}</span></div><button class="${g.last ? 'tut-next' : 'tut-skip'}">${t(g.last ? 'guide.ok' : 'tut.skip')}</button>`;
    box.querySelector('button').addEventListener('click', () => {
      this.h.clickSound();
      g.end();
    });
  }
}
