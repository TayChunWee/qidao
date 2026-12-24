// 居民自己的东西，摆在他家外墙上：住得满意（lv 1）有第一样，惊喜了（lv 2）再多一样。
// 每样东西都照着图鉴里那个人的介绍来。第二样多半立着一根高过屋檐的杆，或者夜里会亮，在电脑上不用凑近也认得出；手机上要放大了看。
//
// 局部坐标：墙面在 z = Z，朝 +z；窗子让到了左边（见 viewmodel.js 里窗的第 3 种样子），东西摆在右边 x = X 附近；y 从这一层的地面算起。
// 阿星住塔上、阿汀住水上小屋，位置另算，见 models.js 的 case 'charm'。
import * as THREE from './vendor/three.module.min.js';
import { C, HALF } from './config.js';

const Z = HALF;
const X = 0.17;
const TAU = Math.PI * 2;
const K = { red: '#e0604c', orange: '#ee9a4e', yellow: '#f3c65a', green: '#7fb56c', teal: '#5fa8a0', blue: '#6fa3cf', purple: '#a58cd0', pink: '#f0a0b4', white: '#fffaf0', cream: '#f6e6c4', gold: '#d9a441', iron: '#5f5c68', steel: '#c3c7d0', dark: '#4a3d44' };

// ---- 常用的几样小零件 ----
const bar = (g, w, h, d, x, y, z, color, rz = 0, rx = 0, ry = 0) => g.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, ry, rx, rz);
// 朝前的圆片、圆环
const disc = (g, r, color, x, y, z, seg = 14, t = 0.03) => g.add(new THREE.CylinderGeometry(r, r, t, seg), color, x, y, z, 0, Math.PI / 2);
const ring = (g, r, tube, color, x, y, z, arc = TAU, turn = 0) => g.add(new THREE.TorusGeometry(r, tube, 5, 14, arc).rotateZ(turn), color, x, y, z);
const blob = (g, r, sx, sy, sz, color, x, y, z, rz = 0) => g.add(new THREE.IcosahedronGeometry(r, 1).scale(sx, sy, sz), color, x, y, z, 0, 0, rz);
// 墙上的搁板
const shelf = (g, y, w = 0.36, x = X) => {
  g.box(w, 0.025, 0.15, x, y, Z + 0.075, C.wood);
  for (const s of [-1, 1]) g.box(0.025, 0.07, 0.09, x + s * (w / 2 - 0.05), y - 0.065, Z + 0.045, C.woodDark);
};
// 从墙上伸出来的横杆，东西吊在下面
const arm = (g, y = 0.56, len = 0.24, x = X) => g.box(0.024, 0.024, len, x, y, Z + len / 2, C.woodDark);
// 贴着墙立的一根杆，高过屋檐，顶上挂东西
const PX = 0.35;
const PZ = Z + 0.12;
const pole = (g, top, x = PX) => {
  g.box(0.028, top - 0.04, 0.028, x, 0.04, PZ, C.woodDark);
  for (const y of [0.12, 0.48]) g.box(0.02, 0.02, 0.12, x, y, Z + 0.06, C.woodDark);
};
// 花盆
const pot = (g, x, y, z, r = 0.06) => g.cyl(r, r * 0.72, r * 1.3, 8, x, y, z, C.terracotta);
// 纸灯笼：夜里会亮
const paperLamp = (g, fx, x, y, z, r = 0.075) => {
  fx.add(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.85, 1), '#fff', x, y, z);
  for (const s of [-1, 1]) g.box(r * 0.9, 0.014, r * 0.9, x, y + s * r * 0.8 - 0.007, z, K.red);
  g.box(0.01, 0.05, 0.01, x, y + r * 0.8, z, K.dark);
};
// 蹲着的猫
const cat = (g, x, y, color, mark) => {
  const z = Z + 0.08;
  blob(g, 0.07, 0.85, 1.15, 0.9, color, x, y + 0.075, z);
  blob(g, 0.052, 1.1, 0.95, 0.95, color, x, y + 0.18, z + 0.02);
  for (const s of [-1, 1]) g.cone(0.022, 0.045, 4, x + s * 0.032, y + 0.21, z + 0.02, mark);
  blob(g, 0.03, 0.8, 0.6, 0.6, K.white, x, y + 0.168, z + 0.062);
  bar(g, 0.03, 0.15, 0.03, x + 0.085, y + 0.06, z, mark, -0.5);
};
// 音符
const note = (g, x, y, z, color, s = 1) => {
  blob(g, 0.045 * s, 1.15, 0.85, 0.6, color, x, y, z);
  g.box(0.016 * s, 0.17 * s, 0.016 * s, x + 0.042 * s, y, z, color);
  bar(g, 0.07 * s, 0.03 * s, 0.016 * s, x + 0.07 * s, y + 0.15 * s, z, color, -0.45);
};

// g：不发光的零件；lv：1 满意，2 惊喜；fx：夜里会亮的零件
export const CHARM = {
  // 追日落的人：一枚落日牌子；杆上一幅晚霞色的长幡
  tang(g, lv) {
    disc(g, 0.105, K.orange, X, 0.34, Z + 0.035);
    for (let i = 0; i < 10; i++) bar(g, 0.03, 0.055, 0.02, X + Math.cos((i / 10) * TAU) * 0.15, 0.34 + Math.sin((i / 10) * TAU) * 0.15, Z + 0.025, K.yellow, (i / 10) * TAU + Math.PI / 2);
    if (lv < 2) return;
    pole(g, 1.12);
    g.box(0.2, 0.022, 0.022, PX - 0.09, 1.08, PZ, C.woodDark);
    ['#f7c873', '#f2966a', '#d9708a', '#9a74b8'].forEach((c, i) => g.box(0.16, 0.1, 0.014, PX - 0.1, 0.98 - i * 0.1, PZ, c));
  },
  // 种花的老人：搁板上的浇水壶；爬满月季的花架
  mo(g, lv) {
    shelf(g, 0.12);
    g.cyl(0.062, 0.075, 0.12, 9, X - 0.05, 0.145, Z + 0.08, K.teal);
    bar(g, 0.14, 0.024, 0.024, X + 0.07, 0.235, Z + 0.08, K.teal, 0.65);
    ring(g, 0.05, 0.012, K.teal, X - 0.05, 0.27, Z + 0.08, Math.PI);
    if (lv < 2) return;
    for (const x of [0.08, 0.2, 0.32, 0.44]) g.box(0.018, 1.0, 0.018, x, 0.05, PZ + 0.02, C.woodLight);
    for (const y of [0.34, 0.6, 0.86]) g.box(0.42, 0.018, 0.018, 0.26, y, PZ + 0.02, C.woodLight);
    for (let i = 0; i < 15; i++) {
      const x = 0.07 + ((i * 37) % 40) / 100;
      const y = 0.4 + ((i * 53) % 66) / 100;
      g.ball(0.05, x, y, PZ + 0.04, i % 2 ? C.leafA : C.leafB);
      if (i % 2) g.ball(0.036, x + 0.03, y + 0.03, PZ + 0.075, i % 4 === 1 ? K.pink : K.red);
    }
  },
  // 早起的人：一口晨钟；报晓的公鸡
  chen(g, lv) {
    arm(g, 0.54, 0.22);
    g.cyl(0.045, 0.1, 0.16, 10, X, 0.32, Z + 0.17, K.gold);
    g.cyl(0.112, 0.112, 0.022, 10, X, 0.31, Z + 0.17, '#b98432');
    g.ball(0.026, X, 0.295, Z + 0.17, K.iron);
    if (lv < 2) return;
    pole(g, 0.98);
    blob(g, 0.09, 1.2, 0.9, 0.7, '#c8743c', PX - 0.01, 1.05, PZ);
    blob(g, 0.052, 0.9, 1.2, 0.8, '#e8a24a', PX - 0.09, 1.16, PZ, 0.3);
    bar(g, 0.055, 0.05, 0.02, PX - 0.095, 1.235, PZ, K.red);
    g.add(new THREE.ConeGeometry(0.02, 0.05, 4), K.yellow, PX - 0.155, 1.16, PZ, 0, 0, Math.PI / 2);
    for (const [r, c] of [[-0.3, '#3f6f5f'], [-0.7, '#2f5a6a'], [-1.1, '#a8452f']]) g.add(new THREE.BoxGeometry(0.035, 0.18, 0.025).translate(0, 0.09, 0), c, PX + 0.07, 1.05, PZ, 0, 0, r);
  },
  // 小店老板娘：算盘；幌子
  gui(g, lv) {
    g.box(0.34, 0.24, 0.03, X, 0.22, Z + 0.02, C.woodDark);
    g.box(0.3, 0.2, 0.03, X, 0.24, Z + 0.026, K.cream);
    for (let i = 0; i < 5; i++) {
      g.box(0.008, 0.2, 0.012, X - 0.11 + i * 0.055, 0.24, Z + 0.045, C.woodDark);
      for (const y of [0.26, 0.3, 0.345, 0.4]) g.box(0.042, 0.03, 0.03, X - 0.11 + i * 0.055, y + ((i * 3) % 4) * 0.004, Z + 0.05, K.red);
    }
    if (lv < 2) return;
    pole(g, 1.12);
    g.box(0.24, 0.022, 0.022, PX - 0.1, 1.08, PZ, C.woodDark);
    g.box(0.19, 0.42, 0.014, PX - 0.11, 0.66, PZ, K.red);
    g.box(0.19, 0.03, 0.018, PX - 0.11, 0.65, PZ, K.gold);
    disc(g, 0.06, K.gold, PX - 0.11, 0.9, PZ, 12, 0.026);
    g.box(0.032, 0.032, 0.032, PX - 0.11, 0.884, PZ, K.red);
  },
  // 铁匠：马蹄铁；大铁锤和一盆炭火
  tie(g, lv, fx) {
    g.box(0.34, 0.32, 0.03, X, 0.18, Z + 0.015, C.woodDark);
    ring(g, 0.1, 0.032, K.steel, X, 0.35, Z + 0.055, Math.PI * 1.35, -Math.PI * 0.175);
    if (lv < 2) return;
    bar(g, 0.036, 0.62, 0.036, 0.34, 0.46, PZ, '#d2a878', -0.2);
    bar(g, 0.24, 0.13, 0.12, 0.4, 0.79, PZ, K.iron, -0.2);
    g.cyl(0.08, 0.055, 0.09, 8, 0.05, 0.02, Z + 0.12, K.iron);
    fx.add(new THREE.IcosahedronGeometry(0.065, 0).scale(1, 0.55, 1), '#fff', 0.05, 0.12, Z + 0.12);
  },
  // 看星星的人（住塔上）：架在外面的望远镜；塔尖旁边一颗夜里会亮的星
  xing(g, lv, fx) {
    g.box(0.05, 0.05, 0.16, X, 0.24, Z + 0.06, K.iron);
    g.add(new THREE.CylinderGeometry(0.05, 0.062, 0.24, 9), K.gold, X, 0.36, Z + 0.16, 0, 0.75);
    g.add(new THREE.CylinderGeometry(0.072, 0.06, 0.16, 9), '#4f6a9a', X, 0.48, Z + 0.27, 0, 0.75);
    if (lv < 2) return;
    g.box(0.024, 0.98, 0.024, X + 0.2, 0.2, Z + 0.06, C.woodDark);
    for (const r of [0, Math.PI / 4]) fx.add(new THREE.BoxGeometry(0.13, 0.13, 0.04), '#fff', X + 0.2, 1.26, Z + 0.06, 0, 0, r);
  },
  // 出海的人：船桨和浮标；一面小帆
  chao(g, lv) {
    bar(g, 0.034, 0.56, 0.03, X - 0.02, 0.3, Z + 0.05, C.woodLight, -0.5);
    bar(g, 0.085, 0.17, 0.024, X + 0.125, 0.545, Z + 0.05, C.wood, -0.5);
    for (const [x, y, c] of [[0.28, 0.22, K.red], [0.36, 0.15, K.white], [0.28, 0.1, K.orange]]) g.ball(0.05, x, y, Z + 0.07, c, 1);
    if (lv < 2) return;
    pole(g, 1.2);
    g.tri([PX - 0.02, 1.16, PZ + 0.016], [PX - 0.02, 0.66, PZ + 0.016], [PX - 0.36, 0.66, PZ + 0.016], K.white, [PX - 0.1, 0.8, PZ]);
    g.tri([PX - 0.02, 1.16, PZ - 0.016], [PX - 0.02, 0.66, PZ - 0.016], [PX - 0.36, 0.66, PZ - 0.016], K.white, [PX - 0.1, 0.8, PZ]);
    bar(g, 0.34, 0.02, 0.02, PX - 0.18, 0.65, PZ, C.woodDark);
    g.box(0.12, 0.06, 0.012, PX + 0.07, 1.13, PZ, K.red);
  },
  // 爱凑热闹的人：檐下一串彩旗；两只红灯笼
  nao(g, lv, fx) {
    const cols = [K.red, K.yellow, K.blue, K.green, K.pink, K.orange];
    g.box(0.86, 0.012, 0.012, 0, 0.575, Z + 0.07, K.dark);
    cols.forEach((c, i) => g.add(new THREE.ConeGeometry(0.075, 0.13, 4).scale(1, 1, 0.25), c, -0.36 + i * 0.145, 0.51, Z + 0.07, 0, Math.PI, 0));
    if (lv < 2) return;
    for (const x of [0.08, 0.34]) {
      g.box(0.02, 0.02, 0.2, x, 0.6, Z + 0.1, C.woodDark);
      paperLamp(g, fx, x, 0.47, Z + 0.19, 0.09);
    }
  },
  // 林子里的隐士：墙上的鸟屋；高杆上的鸟屋和一只来做客的鸟
  song(g, lv) {
    const house = (x, y, z, col) => {
      g.box(0.16, 0.17, 0.13, x, y, z, col);
      for (const s of [-1, 1]) bar(g, 0.14, 0.022, 0.18, x + s * 0.05, y + 0.2, z, '#8a5a44', s * -0.75);
      disc(g, 0.034, K.dark, x, y + 0.09, z + 0.062, 8, 0.012);
      g.box(0.014, 0.014, 0.06, x, y + 0.025, z + 0.09, C.woodDark);
    };
    house(X, 0.24, Z + 0.075, C.woodLight);
    if (lv < 2) return;
    pole(g, 0.92);
    house(PX, 0.92, PZ, '#9dbb84');
    blob(g, 0.045, 1.35, 0.9, 0.8, K.blue, PX - 0.02, 1.245, PZ);
    g.ball(0.03, PX - 0.07, 1.285, PZ, K.blue, 1);
    bar(g, 0.09, 0.018, 0.03, PX + 0.07, 1.255, PZ, '#4f7fa8', 0.35);
  },
  // 画水的画家：画架上一幅海；高处挂着调色板
  he(g, lv) {
    for (const [x, r] of [[X - 0.1, -0.14], [X + 0.1, 0.14]]) bar(g, 0.022, 0.5, 0.022, x, 0.25, Z + 0.13, C.woodDark, r);
    g.box(0.3, 0.02, 0.05, X, 0.16, Z + 0.15, C.wood);
    g.box(0.28, 0.24, 0.02, X, 0.18, Z + 0.16, K.white);
    g.box(0.24, 0.09, 0.026, X, 0.31, Z + 0.16, '#cfe6ee');
    g.box(0.24, 0.06, 0.026, X, 0.25, Z + 0.16, '#6fb6cf');
    g.box(0.24, 0.05, 0.026, X, 0.2, Z + 0.16, '#3f86b0');
    if (lv < 2) return;
    pole(g, 0.9);
    g.add(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 14).scale(1.2, 1, 0.9), C.woodLight, PX - 0.02, 1.0, PZ, 0, Math.PI / 2);
    [[K.red, -0.1, 0.05], [K.yellow, -0.01, 0.085], [K.blue, 0.08, 0.045], [K.green, 0.08, -0.04]].forEach(([c, x, y]) => g.ball(0.034, PX - 0.02 + x, 1.0 + y, PZ + 0.02, c, 1));
    g.ball(0.026, PX - 0.08, 0.95, PZ + 0.012, K.dark, 1);
  },
  // 养花的人：两只吊篮；屋檐下一整排花
  hua(g, lv) {
    for (const [x, y] of [[0.06, 0.27], [0.3, 0.16]]) {
      g.box(0.008, 0.26, 0.008, x, y + 0.06, Z + 0.1, C.woodDark);
      g.cone(0.1, 0.1, 7, x, y - 0.05, Z + 0.1, C.wood);
      for (let i = 0; i < 7; i++) g.ball(0.05, x + Math.cos(i * 0.9) * 0.07, y + 0.06 + (i % 2) * 0.035, Z + 0.1 + Math.sin(i * 0.9) * 0.055, i % 3 === 2 ? C.leafA : C.flowers[(i * 2) % 5]);
    }
    if (lv < 2) return;
    for (let i = 0; i < 13; i++) {
      const x = -0.45 + i * 0.075;
      g.ball(0.062, x, 0.63 + Math.sin(i * 2.1) * 0.02, Z + 0.09, i % 2 ? C.leafB : C.leafA);
      g.ball(0.046, x + 0.02, 0.66 + Math.sin(i * 1.7) * 0.03, Z + 0.135, C.flowers[(i * 3) % 5]);
    }
  },
  // 爱登高的人：测风的布筒；一只云朵风筝
  yun(g, lv) {
    pole(g, 1.0);
    [[0.062, K.red], [0.054, K.white], [0.046, K.red], [0.038, K.white]].forEach(([r, c], i) => g.add(new THREE.CylinderGeometry(r - 0.008, r, 0.085, 8), c, PX - 0.06 - i * 0.082, 0.97 - i * 0.012, PZ, 0, 0, Math.PI / 2 + 0.12));
    if (lv < 2) return;
    bar(g, 0.007, 0.5, 0.007, PX - 0.06, 1.23, PZ, K.white, 0.28);
    for (const [x, y, r] of [[-0.15, 1.52, 0.09], [-0.04, 1.56, 0.115], [0.08, 1.52, 0.085]]) blob(g, r, 1.1, 0.85, 0.6, '#ffffff', PX - 0.08 + x, y, PZ);
    for (const s of [-1, 1]) bar(g, 0.04, 0.12, 0.012, PX - 0.08 + s * 0.05, 1.4, PZ, s > 0 ? K.blue : K.yellow, s * 0.2);
  },
  // 爱游泳的人：救生圈；冲浪板和一盏小灯（怕黑）
  hai(g, lv, fx) {
    for (let i = 0; i < 8; i++) g.add(new THREE.TorusGeometry(0.135, 0.046, 6, 4, Math.PI / 4).rotateZ((i * Math.PI) / 4), i % 2 ? K.white : K.red, X, 0.33, Z + 0.055);
    if (lv < 2) return;
    blob(g, 0.13, 0.75, 3.7, 0.24, K.teal, 0.42, 0.5, PZ, -0.08);
    blob(g, 0.13, 0.16, 3.2, 0.32, K.white, 0.42, 0.5, PZ, -0.08);
    g.box(0.07, 0.016, 0.07, 0.02, 0.6, Z + 0.09, K.iron);
    fx.box(0.055, 0.09, 0.055, 0.02, 0.51, Z + 0.09, '#fff');
  },
  // 读书的老先生：一搁板的书；窗外一盏读书灯
  shu(g, lv, fx) {
    shelf(g, 0.15);
    ['#7a4a3a', '#5f6f4a', '#a8793f', '#4f5f7a', '#7a4a3a', '#8a7a4a'].forEach((c, i) => g.box(0.046, 0.16 + ((i * 7) % 4) * 0.024, 0.11, X - 0.14 + i * 0.054, 0.175, Z + 0.08, c));
    if (lv < 2) return;
    pole(g, 0.86);
    g.box(0.22, 0.022, 0.022, PX - 0.1, 0.85, PZ, C.woodDark);
    g.cone(0.1, 0.09, 8, PX - 0.19, 0.75, PZ, '#4f7a5f');
    fx.add(new THREE.IcosahedronGeometry(0.05, 1), '#fff', PX - 0.19, 0.745, PZ);
    ['#a8793f', '#4f5f7a', '#7a4a3a'].forEach((c, i) => g.box(0.17 - i * 0.02, 0.045, 0.12, X - 0.02, 0.0 + i * 0.045, Z + 0.1, c, i * 0.3));
  },
  // 爱串门的孩子：一只气球；一把气球
  dou(g, lv) {
    const cols = [K.red, K.yellow, K.blue, K.green];
    const at = lv < 2 ? [[0.0, 0.72]] : [[-0.02, 0.98], [-0.17, 0.8], [0.14, 0.82], [0.02, 0.72]];
    g.box(0.06, 0.035, 0.08, X, 0.2, Z + 0.04, C.wood);
    at.forEach(([x, y], i) => {
      const len = Math.hypot(x, y - 0.24);
      g.add(new THREE.BoxGeometry(0.008, len, 0.008).translate(0, len / 2, 0), C.frame, X, 0.22, Z + 0.1, 0, 0, -Math.atan2(x, y - 0.24));
      blob(g, 0.105, 1, 1.15, 1, cols[i], X + x, y + 0.08, Z + 0.14);
      g.cone(0.02, 0.03, 5, X + x, y - 0.055, Z + 0.14, cols[i]);
    });
  },
  // 守井的婆婆：两只水桶；一排晾着的草药和一摞陶罐
  jing(g, lv) {
    g.box(0.42, 0.026, 0.026, X - 0.01, 0.4, Z + 0.1, C.woodLight);
    for (const s of [-1, 1]) {
      const x = X - 0.01 + s * 0.16;
      ring(g, 0.055, 0.008, K.iron, x, 0.3, Z + 0.1, Math.PI);
      g.cyl(0.075, 0.06, 0.13, 9, x, 0.16, Z + 0.1, C.wood);
      g.cyl(0.078, 0.076, 0.018, 9, x, 0.21, Z + 0.1, K.iron);
      g.cyl(0.066, 0.066, 0.01, 9, x, 0.285, Z + 0.1, C.water);
    }
    if (lv < 2) return;
    g.box(0.88, 0.014, 0.014, 0, 0.66, Z + 0.1, K.dark);
    for (let i = 0; i < 6; i++) {
      g.box(0.03, 0.03, 0.03, -0.37 + i * 0.148, 0.62, Z + 0.1, K.cream);
      g.cone(0.055, -0.15, 5, -0.37 + i * 0.148, 0.62, Z + 0.1, ['#8fae6a', '#a88fc0', '#c9b25a'][i % 3]);
    }
  },
  // 钓鱼的老人：窗边晾着的鱼；两条鲤鱼旗
  yubo(g, lv) {
    g.box(0.44, 0.028, 0.028, X, 0.53, Z + 0.12, C.woodDark);
    for (const s of [-1, 1]) g.box(0.028, 0.028, 0.13, X + s * 0.2, 0.53, Z + 0.06, C.woodDark);
    for (let i = 0; i < 3; i++) {
      const x = X - 0.14 + i * 0.14;
      const c = ['#7fb0cf', '#e8a06a', '#8fc4c0'][i];
      g.box(0.008, 0.05, 0.008, x, 0.48, Z + 0.12, C.frame);
      blob(g, 0.07, 0.75, 1.75, 0.45, c, x, 0.37, Z + 0.12);
      g.cone(0.06, 0.09, 4, x, 0.2, Z + 0.12, c);
    }
    if (lv < 2) return;
    pole(g, 1.3);
    g.ball(0.035, PX, 1.31, PZ, K.gold, 1);
    [[1.17, K.red], [0.98, '#4f86c6']].forEach(([y, c]) => {
      g.add(new THREE.CylinderGeometry(0.045, 0.066, 0.3, 8), c, PX - 0.17, y, PZ, 0, 0, Math.PI / 2 + 0.1);
      g.add(new THREE.ConeGeometry(0.075, 0.1, 4).scale(1, 1, 0.4), c, PX - 0.35, y - 0.02, PZ, 0, 0, -Math.PI / 2);
      for (const s of [-1, 1]) g.ball(0.022, PX - 0.06, y + 0.015, PZ + s * 0.05, K.white, 1);
    });
  },
  // 种地的人：一挂玉米；草帽、锄头和大南瓜
  tian(g, lv) {
    arm(g, 0.56, 0.16);
    for (let i = 0; i < 6; i++) {
      const x = X - 0.09 + (i % 3) * 0.09;
      const y = 0.38 - Math.floor(i / 3) * 0.14;
      blob(g, 0.04, 0.8, 1.9, 0.8, i % 2 ? '#f0c04a' : '#e8a93a', x, y, Z + 0.12);
      g.cone(0.045, 0.09, 5, x, y + 0.04, Z + 0.12, '#b9c27a');
    }
    if (lv < 2) return;
    pole(g, 0.94);
    bar(g, 0.15, 0.05, 0.02, PX - 0.06, 0.95, PZ, K.steel, 0.15);
    g.cyl(0.13, 0.15, 0.025, 12, PX, 0.98, PZ, C.straw);
    g.cyl(0.07, 0.085, 0.08, 10, PX, 1.0, PZ, C.straw);
    g.cyl(0.087, 0.09, 0.022, 10, PX, 1.0, PZ, K.red);
    blob(g, 0.1, 1.15, 0.8, 1.15, K.orange, 0.06, 0.08, Z + 0.14);
    g.box(0.022, 0.045, 0.022, 0.06, 0.14, Z + 0.14, '#6f8f4a');
  },
  // 磨坊的人：麦穗环；一架小风车和面粉袋
  mai(g, lv) {
    ring(g, 0.13, 0.036, '#e2b84e', X, 0.35, Z + 0.05);
    for (let i = 0; i < 12; i++) g.add(new THREE.ConeGeometry(0.024, 0.08, 4), '#f0d076', X + Math.cos((i / 12) * TAU) * 0.15, 0.35 + Math.sin((i / 12) * TAU) * 0.15, Z + 0.08, 0, 0, (i / 12) * TAU + 0.4);
    for (const s of [-1, 1]) bar(g, 0.08, 0.05, 0.02, X + s * 0.04, 0.22, Z + 0.09, K.red, s * 0.5);
    if (lv < 2) return;
    pole(g, 1.05);
    for (let i = 0; i < 4; i++) g.add(new THREE.BoxGeometry(0.085, 0.2, 0.014).translate(0.03, 0.13, 0), i % 2 ? K.white : '#f0d9a8', PX, 1.05, PZ + 0.035, 0, 0, (i * Math.PI) / 2 + 0.35);
    g.ball(0.03, PX, 1.05, PZ + 0.05, K.red, 1);
    blob(g, 0.085, 1, 1.1, 0.85, K.white, 0.07, 0.09, Z + 0.13);
    g.box(0.07, 0.03, 0.05, 0.07, 0.17, Z + 0.13, '#d8c49a');
  },
  // 面包师：面包招牌；一篮长棍面包和暖烘烘的炉口
  su(g, lv, fx) {
    disc(g, 0.175, C.wood, X, 0.36, Z + 0.03, 16);
    disc(g, 0.15, K.white, X, 0.36, Z + 0.036, 16);
    blob(g, 0.1, 1.2, 0.78, 0.6, '#d9953f', X, 0.36, Z + 0.07);
    for (const s of [-1, 0, 1]) bar(g, 0.02, 0.09, 0.02, X + s * 0.052, 0.375, Z + 0.125, '#f9e2b4', -0.5);
    if (lv < 2) return;
    g.cyl(0.1, 0.075, 0.16, 8, 0.37, 0.02, PZ, C.woodLight);
    [[-0.22, '#d9953f'], [0.02, '#e2a956'], [0.24, '#c98235']].forEach(([r, c], i) => g.add(new THREE.CylinderGeometry(0.036, 0.036, 0.5, 7).translate(0, 0.34, 0), c, 0.35 + i * 0.022, 0.08, PZ + (i - 1) * 0.03, 0, 0, -r));
    g.box(0.2, 0.15, 0.03, 0.06, 0.01, Z + 0.02, C.brick);
    fx.box(0.13, 0.09, 0.03, 0.06, 0.03, Z + 0.03, '#fff');
  },
  // 木匠：靠墙的木板和锯子；杆上一只木头鸟
  yu(g, lv) {
    [[0.05, '#d9b284'], [0.13, '#c2925f'], [0.21, '#e0c094']].forEach(([x, c], i) => bar(g, 0.07, 0.5 + i * 0.04, 0.025, x, 0.27 + i * 0.02, Z + 0.06 + i * 0.012, c, -0.06));
    bar(g, 0.3, 0.075, 0.014, 0.3, 0.42, Z + 0.1, K.steel, -0.35);
    bar(g, 0.07, 0.1, 0.03, 0.43, 0.37, Z + 0.1, '#a8452f', -0.35);
    if (lv < 2) return;
    pole(g, 0.98);
    blob(g, 0.1, 1.45, 0.75, 0.6, '#c2925f', PX - 0.02, 1.05, PZ, -0.15);
    blob(g, 0.055, 1, 1, 0.9, '#b07f4e', PX - 0.15, 1.14, PZ);
    g.add(new THREE.ConeGeometry(0.022, 0.09, 4), '#e8a24a', PX - 0.225, 1.135, PZ, 0, 0, Math.PI / 2);
    bar(g, 0.15, 0.06, 0.025, PX + 0.14, 1.09, PZ, '#a06f42', 0.3);
  },
  // 养花草的人：两盆蕨；爬山虎爬满半面墙
  jue(g, lv) {
    for (const [x, y] of [[0.07, 0.3], [0.31, 0.18]]) {
      g.box(0.008, 0.24, 0.008, x, y + 0.06, Z + 0.12, C.woodDark);
      pot(g, x, y - 0.02, Z + 0.12, 0.065);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU;
        g.add(new THREE.ConeGeometry(0.03, 0.18, 3).translate(0, 0.08, 0), i % 2 ? '#7fbf6f' : '#5fa35c', x, y + 0.05, Z + 0.12, a, 1.25);
      }
    }
    if (lv < 2) return;
    for (let i = 0; i < 34; i++) {
      const x = -0.44 + ((i * 29) % 88) / 100;
      const y = 0.68 - (((i * 17) % 34) / 34) ** 1.6 * (0.62 - Math.abs(x) * 0.7);
      g.add(new THREE.IcosahedronGeometry(0.062, 0).scale(1, 1, 0.5), ['#6fae62', '#5c9a58', '#86c074'][i % 3], x, y, Z + (y > 0.55 ? 0.085 : 0.03));
    }
  },
  // 诗人：一幅字；几竿翠竹
  yin(g, lv) {
    for (const y of [0.52, 0.13]) g.box(0.24, 0.03, 0.03, X, y, Z + 0.03, C.woodDark);
    g.box(0.19, 0.38, 0.012, X, 0.145, Z + 0.025, K.white);
    for (const [x, y, w] of [[0.045, 0.44, 0.03], [0.045, 0.38, 0.05], [0.045, 0.31, 0.035], [0.045, 0.24, 0.045], [-0.03, 0.42, 0.03], [-0.03, 0.35, 0.045]]) g.box(w, 0.035, 0.016, X + x, y, Z + 0.026, K.dark);
    g.box(0.03, 0.03, 0.016, X - 0.03, 0.2, Z + 0.027, K.red);
    if (lv < 2) return;
    pot(g, 0.37, 0, PZ, 0.085);
    [[0.32, 0.92, 0.04], [0.38, 1.1, -0.03], [0.43, 0.8, -0.09]].forEach(([x, h, r], i) => {
      g.add(new THREE.CylinderGeometry(0.015, 0.018, h, 6).translate(0, h / 2, 0), i % 2 ? '#7fae58' : '#94bf68', x, 0.08, PZ, 0, 0, r);
      for (let k = 0; k < 5; k++) {
        const y = 0.08 + h * (0.5 + k * 0.11);
        const s = k % 2 ? 1 : -1;
        g.add(new THREE.ConeGeometry(0.026, 0.17, 3).translate(0, 0.08, 0), k % 2 ? '#6fa352' : '#8fbe66', x - Math.sin(r) * (y - 0.08), y, PZ, k, 0, s * 1.15);
      }
    });
  },
  // 摆摊的：几筐货；一把大花伞
  fu(g, lv) {
    for (const [x, y, c] of [[0.06, 0.0, K.red], [0.28, 0.0, K.green], [0.17, 0.17, K.yellow]]) {
      g.box(0.2, 0.12, 0.16, x, y, Z + 0.1, C.woodLight);
      g.box(0.2, 0.02, 0.165, x, y + 0.05, Z + 0.1, C.wood);
      for (let i = 0; i < 4; i++) g.ball(0.045, x - 0.055 + (i % 2) * 0.11, y + 0.13, Z + 0.065 + Math.floor(i / 2) * 0.07, c, 1);
    }
    if (lv < 2) return;
    pole(g, 0.98);
    g.cone(0.33, 0.16, 8, PX, 0.92, PZ + 0.03, K.red);
    g.cone(0.21, 0.11, 8, PX, 0.99, PZ + 0.03, K.yellow);
    g.cone(0.1, 0.07, 8, PX, 1.055, PZ + 0.03, K.red);
  },
  // 吹笛子的人：挂着的长笛；风铃和一个大音符
  di(g, lv) {
    bar(g, 0.44, 0.04, 0.04, X, 0.34, Z + 0.05, '#a8c06a', 0.45);
    for (let i = 0; i < 4; i++) bar(g, 0.018, 0.018, 0.02, X - 0.06 + i * 0.055, 0.315 + i * 0.027, Z + 0.075, K.dark, 0.45);
    g.box(0.01, 0.12, 0.01, X - 0.18, 0.13, Z + 0.06, K.red);
    g.cone(0.03, -0.08, 6, X - 0.18, 0.14, Z + 0.06, K.red);
    if (lv < 2) return;
    pole(g, 0.94);
    note(g, PX - 0.05, 1.03, PZ, '#7a63b8', 1.7);
    arm(g, 0.6, 0.2, 0.0);
    g.cyl(0.07, 0.07, 0.015, 8, 0.0, 0.57, Z + 0.17, C.wood);
    for (let i = 0; i < 5; i++) g.cyl(0.01, 0.01, 0.14 + (i % 3) * 0.035, 5, Math.cos((i / 5) * TAU) * 0.05, 0.4 - (i % 3) * 0.035, Z + 0.17 + Math.sin((i / 5) * TAU) * 0.05, K.gold);
  },
  // 灯塔看守：一盏船灯；一只船舵
  deng(g, lv, fx) {
    arm(g, 0.58, 0.2);
    ring(g, 0.04, 0.01, K.gold, X, 0.53, Z + 0.17, Math.PI);
    g.cyl(0.05, 0.08, 0.05, 8, X, 0.48, Z + 0.17, K.gold);
    fx.cyl(0.062, 0.062, 0.15, 8, X, 0.33, Z + 0.17, '#fff');
    for (let i = 0; i < 4; i++) g.box(0.014, 0.16, 0.014, X + (i % 2 ? 1 : -1) * 0.055, 0.325, Z + 0.17 + (i < 2 ? 1 : -1) * 0.055, K.gold);
    g.cyl(0.085, 0.085, 0.035, 8, X, 0.295, Z + 0.17, K.gold);
    if (lv < 2) return;
    pole(g, 0.86);
    ring(g, 0.16, 0.026, C.wood, PX, 1.0, PZ + 0.03);
    for (let i = 0; i < 4; i++) bar(g, 0.44, 0.026, 0.024, PX, 1.0, PZ + 0.03, C.woodDark, (i * Math.PI) / 4);
    disc(g, 0.05, K.gold, PX, 1.0, PZ + 0.035, 10, 0.05);
  },
  // 爱颜色的画家：几桶颜料；墙上画了一道彩虹
  cai(g, lv) {
    shelf(g, 0.08, 0.42);
    [K.red, K.yellow, K.blue].forEach((c, i) => {
      const x = X - 0.13 + i * 0.13;
      g.cyl(0.055, 0.05, 0.11, 9, x, 0.105, Z + 0.08, K.steel);
      g.cyl(0.058, 0.058, 0.03, 9, x, 0.2, Z + 0.08, c);
      g.box(0.022, 0.09 - i * 0.015, 0.012, x + 0.02, 0.12 + i * 0.012, Z + 0.135, c);
    });
    if (lv < 2) return;
    [[0.27, K.red], [0.225, K.yellow], [0.18, K.green], [0.135, K.blue]].forEach(([r, c]) => g.add(new THREE.TorusGeometry(r, 0.026, 4, 16, Math.PI).scale(1, 1.15, 0.7), c, X, 0.3, Z + 0.02));
    pole(g, 0.9, 0.42);
    g.add(new THREE.CylinderGeometry(0.032, 0.05, 0.14, 7), '#e8c48a', 0.42, 0.98, PZ);
    g.cone(0.05, 0.14, 7, 0.42, 1.04, PZ, K.purple);
  },
  // 爱整齐的人：一模一样的两盆；四面小旗一字排开
  qi(g, lv) {
    for (const x of [0.05, 0.32]) {
      g.box(0.13, 0.1, 0.13, x, 0, Z + 0.12, '#8fa9c4');
      g.cyl(0.014, 0.014, 0.12, 5, x, 0.1, Z + 0.12, C.woodDark);
      g.ball(0.085, x, 0.27, Z + 0.12, '#79ad68', 1);
      g.ball(0.055, x, 0.39, Z + 0.12, '#79ad68', 1);
    }
    if (lv < 2) return;
    for (let i = 0; i < 4; i++) {
      const x = -0.36 + i * 0.24;
      g.box(0.02, 0.36, 0.02, x, 0.56, Z + 0.1, C.woodDark);
      g.box(0.13, 0.1, 0.014, x + 0.07, 0.8, Z + 0.1, i % 2 ? K.white : '#6f93bd');
    }
  },
  // 爱鲜亮的人：四条彩带；六色的风车
  hong(g, lv) {
    g.box(0.42, 0.026, 0.026, X - 0.01, 0.55, Z + 0.1, C.woodDark);
    for (const s of [-1, 1]) g.box(0.026, 0.026, 0.1, X - 0.01 + s * 0.19, 0.55, Z + 0.05, C.woodDark);
    [K.red, K.yellow, K.green, K.purple].forEach((c, i) => g.box(0.085, 0.3 + (i % 2) * 0.08, 0.014, X - 0.155 + i * 0.097, 0.25 - (i % 2) * 0.08, Z + 0.1, c));
    if (lv < 2) return;
    pole(g, 1.08);
    [K.red, K.orange, K.yellow, K.green, K.blue, K.purple].forEach((c, i) => g.add(new THREE.ConeGeometry(0.085, 0.2, 3).scale(1, 1, 0.25).translate(0.03, 0.13, 0), c, PX, 1.08, PZ + 0.035, 0, 0, (i / 6) * TAU));
    g.ball(0.035, PX, 1.08, PZ + 0.05, K.white, 1);
  },
  // 老水手：船锚；一面蓝白旗
  lan(g, lv) {
    ring(g, 0.042, 0.016, '#4f6480', X, 0.54, Z + 0.06);
    g.box(0.038, 0.36, 0.034, X, 0.14, Z + 0.045, '#4f6480');
    g.box(0.18, 0.034, 0.034, X, 0.42, Z + 0.045, '#4f6480');
    ring(g, 0.135, 0.026, '#4f6480', X, 0.26, Z + 0.06, Math.PI * 0.86, Math.PI * 1.07);
    for (const s of [-1, 1]) g.add(new THREE.ConeGeometry(0.045, 0.08, 4), '#4f6480', X + s * 0.135, 0.25, Z + 0.06, 0, 0, s * -0.35);
    if (lv < 2) return;
    pole(g, 1.2);
    g.ball(0.03, PX, 1.21, PZ, K.gold, 1);
    ['#4f86c6', K.white, '#4f86c6'].forEach((c, i) => g.box(0.3, 0.075, 0.014, PX - 0.165, 1.08 - i * 0.075, PZ, c));
  },
  // 爱梅花的人：瓶里一枝红梅；一大枝伸过屋檐
  mei(g, lv) {
    shelf(g, 0.1);
    g.cyl(0.03, 0.062, 0.15, 9, X - 0.04, 0.125, Z + 0.08, '#f2f6f8');
    g.cyl(0.036, 0.036, 0.016, 9, X - 0.04, 0.27, Z + 0.08, '#b9cddc');
    const branch = (x, y, len, r, blooms, z) => {
      g.add(new THREE.BoxGeometry(0.018, len, 0.018).translate(0, len / 2, 0), '#5a4038', x, y, z, 0, 0, -r);
      for (const [k, side, c] of blooms) g.ball(0.036, x + Math.sin(r) * len * k + side, y + Math.cos(r) * len * k, z + 0.012, c, 1);
    };
    const [a, b, d] = ['#d8445a', '#f08a9a', '#c22f48'];
    branch(X - 0.04, 0.27, 0.32, 0.35, [[0.35, 0.02, a], [0.6, -0.03, b], [0.8, 0.03, a], [1, 0, d]], Z + 0.08);
    branch(X - 0.01, 0.36, 0.2, 1.0, [[0.5, 0, b], [1, 0, a]], Z + 0.08);
    if (lv < 2) return;
    branch(0.36, 0.0, 0.62, 0.05, [], PZ);
    branch(0.39, 0.6, 0.5, -0.5, [[0.2, 0.03, a], [0.42, -0.04, b], [0.6, 0.04, d], [0.8, -0.03, a], [1, 0, b]], PZ);
    branch(0.38, 0.55, 0.42, 0.35, [[0.4, 0.04, b], [0.65, -0.03, a], [0.85, 0.03, d], [1, 0, a]], PZ);
    branch(0.2, 0.88, 0.22, 0.4, [[0.5, 0.02, a], [1, 0, b]], PZ);
  },
  // 喜欢紫色的人：檐下几串紫藤；开满一整排
  zi(g, lv) {
    const n = lv < 2 ? 3 : 7;
    const x0 = lv < 2 ? 0.05 : -0.4;
    g.box(lv < 2 ? 0.42 : 0.94, 0.05, 0.07, lv < 2 ? X + 0.01 : 0, 0.6, Z + 0.07, C.leafB);
    for (let i = 0; i < n; i++) {
      const x = x0 + i * 0.135;
      const long = lv < 2 ? 4 : 4 + (i % 3);
      for (let k = 0; k < long; k++) g.ball(0.052 - k * 0.006, x + (k % 2 ? 0.012 : -0.012), 0.57 - k * 0.07, Z + 0.085, ['#8d6fc4', '#a98ada', '#c5aeea'][Math.min(2, Math.floor(k / 2))]);
      g.ball(0.055, x + 0.06, 0.645, Z + 0.08, i % 2 ? C.leafA : C.leafC);
    }
  },
  // 路尽头的老人：一只晒太阳的猫；又来了一只，还有门灯（等人来串门）
  wan(g, lv, fx) {
    shelf(g, 0.16, 0.26);
    cat(g, X, 0.185, '#e0a15e', '#b9713a');
    if (lv < 2) return;
    shelf(g, 0.52, 0.24, 0.0);
    cat(g, 0.0, 0.545, '#f4efe6', '#8a8494');
    arm(g, 0.6, 0.16, 0.38);
    paperLamp(g, fx, 0.38, 0.47, Z + 0.15, 0.08);
  },
  // 送信的：红信箱；一只信鸽，叼着信
  xin(g, lv) {
    g.box(0.25, 0.23, 0.15, X, 0.16, Z + 0.075, '#d9503f');
    g.add(new THREE.CylinderGeometry(0.125, 0.125, 0.15, 12, 1, false, 0, Math.PI), '#d9503f', X, 0.39, Z + 0.075, Math.PI / 2, Math.PI / 2, 0);
    g.box(0.16, 0.024, 0.02, X, 0.36, Z + 0.15, '#7c2a20');
    g.box(0.15, 0.1, 0.012, X, 0.21, Z + 0.153, K.white);
    bar(g, 0.1, 0.012, 0.014, X - 0.035, 0.28, Z + 0.16, '#c9b8a0', -0.6);
    bar(g, 0.1, 0.012, 0.014, X + 0.035, 0.28, Z + 0.16, '#c9b8a0', 0.6);
    if (lv < 2) return;
    pole(g, 0.96, 0.4);
    blob(g, 0.085, 1.4, 0.85, 0.8, '#ffffff', 0.38, 1.03, PZ, -0.15);
    blob(g, 0.05, 1, 1, 0.9, '#ffffff', 0.27, 1.12, PZ);
    bar(g, 0.13, 0.03, 0.09, 0.51, 1.06, PZ, '#dfe5ea', 0.25);
    for (const s of [-1, 1]) bar(g, 0.14, 0.09, 0.02, 0.4, 1.08, PZ + s * 0.07, '#e9eef2', 0.3, s * 0.5);
    g.box(0.13, 0.085, 0.014, 0.17, 1.05, PZ, K.cream);
    g.box(0.03, 0.03, 0.02, 0.17, 1.075, PZ, K.red);
  },
  // 爱桥的人：一座小桥模型；桥头那种红灯笼
  qiao(g, lv, fx) {
    shelf(g, 0.14, 0.42);
    g.add(new THREE.TorusGeometry(0.15, 0.035, 4, 12, Math.PI).scale(1.1, 0.75, 1.6), '#c0563f', X, 0.165, Z + 0.08);
    for (const x of [-0.12, -0.04, 0.04, 0.12]) g.box(0.014, 0.08, 0.014, X + x, 0.165 + Math.sqrt(1 - (x / 0.2) ** 2) * 0.12, Z + 0.135, '#8f3a2a');
    g.box(0.4, 0.012, 0.12, X, 0.166, Z + 0.08, '#8fc6d6');
    if (lv < 2) return;
    pole(g, 1.06);
    g.box(0.3, 0.026, 0.026, PX - 0.12, 1.05, PZ, C.woodDark);
    paperLamp(g, fx, PX - 0.23, 0.9, PZ, 0.1);
  },
  // 种果树的：一筐果子；靠墙的梯子和另一筐
  guo(g, lv) {
    const basket = (x, y, c) => {
      g.cyl(0.115, 0.085, 0.11, 9, x, y, Z + 0.13, C.woodLight);
      g.cyl(0.12, 0.12, 0.02, 9, x, y + 0.1, Z + 0.13, C.wood);
      for (let i = 0; i < 6; i++) g.ball(0.046, x + Math.cos(i) * 0.065, y + 0.13 + (i % 2) * 0.03, Z + 0.13 + Math.sin(i) * 0.065, c[i % c.length], 1);
    };
    shelf(g, 0.2, 0.3);
    basket(X, 0.225, [K.red, '#e8784a', K.red]);
    if (lv < 2) return;
    for (const x of [0.32, 0.46]) g.add(new THREE.BoxGeometry(0.024, 1.02, 0.024).translate(0, 0.51, 0), C.woodLight, x, 0, Z + 0.24, 0, -0.17);
    for (let i = 0; i < 6; i++) g.box(0.16, 0.02, 0.02, 0.39, 0.12 + i * 0.15, Z + 0.22 - i * 0.026, C.wood);
    basket(0.06, 0, [K.yellow, K.orange]);
  },
  // 书屋主人：翻开的大书；一盏书灯
  juan(g, lv, fx) {
    for (const s of [-1, 1]) {
      g.add(new THREE.BoxGeometry(0.17, 0.25, 0.025), '#8c4a5a', X + s * 0.08, 0.34, Z + 0.06, s * -0.35);
      g.add(new THREE.BoxGeometry(0.15, 0.22, 0.03), K.white, X + s * 0.076, 0.34, Z + 0.075, s * -0.35);
      for (let i = 0; i < 4; i++) g.add(new THREE.BoxGeometry(0.1, 0.012, 0.03), '#b9a98f', X + s * 0.078, 0.41 - i * 0.045, Z + 0.081, s * -0.35);
    }
    g.box(0.02, 0.14, 0.02, X, 0.1, Z + 0.08, K.red);
    if (lv < 2) return;
    pole(g, 0.95);
    g.cone(0.13, 0.12, 8, PX, 0.92, PZ, '#7d8fb3');
    fx.add(new THREE.IcosahedronGeometry(0.075, 1), '#fff', PX, 0.9, PZ);
  },
  // 爱发呆的人：几只彩色玻璃瓶；一弯会亮的月亮
  wang(g, lv, fx) {
    g.box(0.4, 0.024, 0.024, X, 0.55, Z + 0.1, C.woodDark);
    for (const s of [-1, 1]) g.box(0.024, 0.024, 0.1, X + s * 0.17, 0.55, Z + 0.05, C.woodDark);
    [['#7fc4c9', 0.22], ['#e8a06a', 0.3], ['#a7c777', 0.17]].forEach(([c, y], i) => {
      const x = X - 0.13 + i * 0.13;
      g.box(0.008, 0.5 - y, 0.008, x, y + 0.06, Z + 0.1, C.frame);
      g.cyl(0.03, 0.05, 0.05, 8, x, y, Z + 0.1, c);
      g.cyl(0.05, 0.045, 0.09, 8, x, y - 0.09, Z + 0.1, c);
      g.cyl(0.018, 0.018, 0.03, 6, x, y + 0.045, Z + 0.1, C.woodLight);
    });
    if (lv < 2) return;
    pole(g, 0.9);
    fx.add(new THREE.TorusGeometry(0.105, 0.036, 6, 14, Math.PI * 1.25).rotateZ(Math.PI * 0.55), '#fff', PX + 0.02, 1.02, PZ);
  },
  // 爱乘凉的人：大遮阳伞；一只火烈鸟泳圈
  lu(g, lv) {
    pole(g, 1.22);
    g.cone(0.34, 0.15, 10, PX - 0.02, 1.16, PZ, K.orange);
    g.cone(0.225, 0.105, 10, PX - 0.02, 1.215, PZ, K.white);
    g.cone(0.11, 0.07, 10, PX - 0.02, 1.27, PZ, K.orange);
    if (lv < 2) return;
    ring(g, 0.13, 0.05, '#f39ab0', X - 0.03, 0.22, Z + 0.07);
    bar(g, 0.045, 0.2, 0.045, X - 0.11, 0.44, Z + 0.08, '#f39ab0', 0.12);
    blob(g, 0.05, 1.2, 0.9, 0.9, '#f39ab0', X - 0.14, 0.55, Z + 0.08);
    g.add(new THREE.ConeGeometry(0.024, 0.07, 4), K.dark, X - 0.215, 0.535, Z + 0.08, 0, 0, Math.PI / 2 + 0.4);
  },
  // 住在水上的人（水上小屋，坐标照 case 'stilt'）：廊角一根杆挂着渔网和浮标；一盏桅灯
  ting(g, lv, fx) {
    g.box(0.03, 0.82, 0.03, 0.42, 0.02, 0.42, C.woodDark);
    g.box(0.03, 0.03, 0.72, 0.42, 0.62, 0.08, C.woodDark);
    for (let i = 0; i < 6; i++) g.box(0.01, 0.3 + Math.sin(i * 1.3) * 0.05, 0.01, 0.42, 0.3 - Math.sin(i * 1.3) * 0.05, -0.2 + i * 0.11, '#7fa9a2');
    for (const y of [0.36, 0.46, 0.55]) g.box(0.01, 0.01, 0.58, 0.42, y, 0.075, '#7fa9a2');
    for (let i = 0; i < 4; i++) g.ball(0.045, 0.43, 0.29 + (i % 2) * 0.03, -0.18 + i * 0.17, i % 2 ? K.white : K.red, 1);
    if (lv < 2) return;
    g.box(0.024, 0.5, 0.024, 0.42, 0.8, 0.42, C.woodDark);
    fx.cyl(0.055, 0.055, 0.1, 8, 0.42, 1.18, 0.42, '#fff');
    g.cone(0.075, 0.06, 8, 0.42, 1.28, 0.42, K.iron);
    g.cyl(0.07, 0.07, 0.02, 8, 0.42, 1.165, 0.42, K.iron);
    g.box(0.014, 0.11, 0.17, 0.42, 1.0, 0.33, K.teal);
  },
  // 敲钟的：一口铜钟；一只布谷鸟钟
  zhong(g, lv) {
    arm(g, 0.6, 0.24);
    g.cyl(0.05, 0.115, 0.18, 10, X, 0.34, Z + 0.17, '#b8863a');
    g.cyl(0.128, 0.128, 0.026, 10, X, 0.325, Z + 0.17, '#96692a');
    g.ball(0.03, X, 0.31, Z + 0.17, K.iron);
    g.box(0.01, 0.14, 0.01, X, 0.15, Z + 0.17, K.red);
    if (lv < 2) return;
    pole(g, 0.86);
    g.box(0.22, 0.24, 0.13, PX - 0.02, 0.86, PZ, '#9c6a44');
    for (const s of [-1, 1]) bar(g, 0.21, 0.028, 0.18, PX - 0.02 + s * 0.075, 1.14, PZ, '#5f7a4a', s * -0.7);
    disc(g, 0.07, K.white, PX - 0.02, 0.95, PZ + 0.07, 12, 0.016);
    bar(g, 0.012, 0.055, 0.012, PX - 0.02, 0.975, PZ + 0.085, K.dark);
    bar(g, 0.045, 0.012, 0.012, PX, 0.95, PZ + 0.085, K.dark);
    g.ball(0.03, PX - 0.02, 1.085, PZ + 0.085, K.yellow, 1);
    for (const s of [-1, 1]) g.box(0.03, 0.05, 0.03, PX - 0.02 + s * 0.05, 0.77, PZ, '#6f8f5a');
  },
};
