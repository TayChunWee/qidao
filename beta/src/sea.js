// 海面。一整块平面，颜色由着色器现算：
// 1. 离岸越近越浅、越透（看得见水下的沙滩和礁石），越远越深；
// 2. 岸边有一道道往岸上推的浪线，浅水里有晃动的光网，远处有顺着风的浪尖和零星的闪光；
// 3. 整片海有大块的、慢慢挪动的明暗起伏。
// "离岸多远"事先按地图算成一张图（陆地和沙洲的形状不会变，只算一次），鱼群也用它认路。
import * as THREE from './vendor/three.module.min.js';
import { SIZE } from './config.js';

const PAD = 8; // 地图外面再算多宽一圈（格）
const PER = 8; // 一格分成几小格
const N = (SIZE + PAD * 2) * PER; // 那张图的边长（小格）
const SPAN = SIZE + PAD * 2; // 那张图盖住多宽（世界单位）
const ORG = -SIZE / 2 - PAD; // 那张图左上角的世界坐标
const DMAX = 5; // 离岸超过这么远一律算远海
export const SEA_LEVEL = -0.2;

// 每个小格离最近的陆地（含还没长出来的沙洲）多远。陆地上是 0，远海封顶 DMAX
function shoreField(world) {
  const half = SIZE / 2;
  const land = new Uint8Array(SIZE * SIZE);
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) if (!world.cell(x, z).water) land[z * SIZE + x] = 1;
  const isLand = (x, z) => x >= 0 && z >= 0 && x < SIZE && z < SIZE && land[z * SIZE + x] === 1;
  // 只有靠水的陆地格才可能是"最近的陆地"
  const edge = [];
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      if (!land[z * SIZE + x]) continue;
      let wet = false;
      for (let dz = -1; dz <= 1 && !wet; dz++) for (let dx = -1; dx <= 1; dx++) if (!isLand(x + dx, z + dz)) wet = true;
      if (wet) edge.push(x - half + 0.5, z - half + 0.5);
    }
  }
  const dist = new Float32Array(N * N);
  const pond = new Uint8Array(N * N); // 岛上的池塘：水是静的，不起浪
  for (let j = 0; j < N; j++) {
    const pz = ORG + (j + 0.5) / PER;
    for (let i = 0; i < N; i++) {
      const px = ORG + (i + 0.5) / PER;
      const cx = Math.floor(px + half);
      const cz = Math.floor(pz + half);
      if (isLand(cx, cz)) continue;
      const c = world.cell(cx, cz);
      if (c && c.pond) pond[j * N + i] = 1;
      let best = DMAX;
      for (let k = 0; k < edge.length; k += 2) {
        const dx = Math.abs(px - edge[k]) - 0.5;
        if (dx >= best) continue;
        const dz = Math.abs(pz - edge[k + 1]) - 0.5;
        if (dz >= best) continue;
        const d = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
        if (d < best) best = d;
      }
      dist[j * N + i] = best;
    }
  }
  return { dist, pond };
}

// 红：离岸多远；绿：是不是池塘
function shoreTexture(dist, pond) {
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.round((dist[i] / DMAX) * 255);
    data[i * 4 + 1] = pond[i] * 255;
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// 一张能无缝平铺的花纹图，三个通道各管一样：
// 红：网格状的亮线（浅水的光网）；绿：大块柔和的起伏；蓝：细碎一些的起伏（浪线的断口、浪尖、闪光）
function noiseTexture() {
  const S = 256;
  let seed = 20261205;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const lattice = (p) => {
    const a = new Float32Array(p * p);
    for (let i = 0; i < a.length; i++) a[i] = rnd();
    return { a, p };
  };
  const value = (l, u, v) => {
    const x = u * l.p;
    const y = v * l.p;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    let fx = x - x0;
    let fy = y - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const at = (i, j) => l.a[(((j % l.p) + l.p) % l.p) * l.p + (((i % l.p) + l.p) % l.p)];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return top + (bot - top) * fy;
  };
  const G = 6; // 光网一行有几个网眼
  const pts = new Float32Array(G * G * 2);
  for (let i = 0; i < G * G; i++) {
    pts[i * 2] = 0.12 + rnd() * 0.76;
    pts[i * 2 + 1] = 0.12 + rnd() * 0.76;
  }
  const big = [lattice(4), lattice(8), lattice(16)];
  const fine = [lattice(16), lattice(32)];
  const stretch = (v) => Math.min(1, Math.max(0, (v - 0.5) * 1.9 + 0.5));
  const data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const u = (i + 0.5) / S;
      const v = (j + 0.5) / S;
      // 到最近、第二近的网眼中心各多远：两者相差很小的地方就是网线
      const gx = u * G;
      const gy = v * G;
      const cx = Math.floor(gx);
      const cy = Math.floor(gy);
      let f1 = 9;
      let f2 = 9;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = ((((cy + dy) % G) + G) % G) * G + ((((cx + dx) % G) + G) % G);
          const d = Math.hypot(cx + dx + pts[k * 2] - gx, cy + dy + pts[k * 2 + 1] - gy);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      }
      const e = Math.min(1, (f2 - f1) / 0.17);
      const o = (j * S + i) * 4;
      data[o] = Math.round((1 - e * e * (3 - 2 * e)) * 255);
      data[o + 1] = Math.round(stretch(value(big[0], u, v) * 0.5 + value(big[1], u, v) * 0.3 + value(big[2], u, v) * 0.2) * 255);
      data[o + 2] = Math.round(stretch(value(fine[0], u, v) * 0.6 + value(fine[1], u, v) * 0.4) * 255);
      data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */ `
varying vec2 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// DETAIL：0 只有深浅和起伏；1 加上浪线、光网、浪尖；2 光网再叠一层，加上闪光
const FRAG = /* glsl */ `
uniform sampler2D uShore;
uniform sampler2D uNoise;
uniform vec3 uShallow;
uniform vec3 uSea;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform float uGlow;
uniform float uClear;
uniform float uPhase;
uniform vec4 uS0;
uniform vec4 uS1;
uniform vec4 uS3;
uniform float uTime;
uniform float uDrift;
varying vec2 vW;

#if DETAIL > 0
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
// 把海面分成一格格长条，有的格子里躺着一道浪尖。p：世界坐标
float crests(vec2 p) {
  vec2 g = vec2(p.x / 1.15, p.y / 2.4);
  float column = floor(g.x);
  g.y += hash(vec2(column, 3.0)) * 7.0; // 每一列错开，不排成横排
  vec2 id = vec2(column, floor(g.y));
  vec2 f = fract(g);
  float r1 = hash(id);
  float r2 = hash(id + 17.0);
  float r3 = hash(id + 41.0);
  float life = max(sin(uTime * (0.3 + r1 * 0.35) + r2 * 6.2832), 0.0);
  float on = step(0.68, r3) * life * life;
  float along = (f.y - 0.5) * 2.4;
  float halfLen = 0.22 + r1 * 0.36;
  float across = (f.x - 0.5 - (r2 - 0.5) * 0.36) * 1.15 - along * along * (r3 - 0.84) * 1.6;
  float body = 1.0 - smoothstep(0.022, 0.046, abs(across));
  return on * body * smoothstep(halfLen, halfLen * 0.55, abs(along));
}
#endif

void main() {
  vec4 shore = texture2D(uShore, clamp((vW - vec2(ORG)) / SPAN, 0.0, 1.0));
  float d = shore.r * DMAX;
  float open = 1.0 - shore.g; // 池塘里是 0
  vec4 a = texture2D(uNoise, vW * 0.045 + uS0.xy);
  vec4 b = texture2D(uNoise, vW * 0.083 + uS0.zw);
  float swell = a.g + b.g - 1.0;
  float dd = d + swell * 0.32;

  vec3 col = mix(uShallow, uSea, smoothstep(0.0, 1.5, dd));
  col = mix(col, uDeep, smoothstep(1.6, 4.8, dd));
  col *= 1.0 + swell * 0.07;
  float alpha = mix(uClear, 0.95, smoothstep(0.0, 1.45, dd));
  float white = 0.0;

#if DETAIL > 0
  // 岸边一道道往岸上推的浪线，有断口
  float near = smoothstep(1.55, 0.45, d) * smoothstep(0.05, 0.22, d);
  float line = smoothstep(0.8, 0.95, sin(d * 6.2 + uPhase + swell * 2.6));
  white += line * near * smoothstep(0.28, 0.44, b.b) * (0.45 + 0.4 * uGlow) * open;
  // 浅水里晃动的光网
  vec2 cuv = vW * 0.34 + (b.gb - 0.5) * 0.12;
  float net = texture2D(uNoise, cuv + uS1.xy).r * 0.7;
#if DETAIL > 1
  net += texture2D(uNoise, cuv * 0.62 + uS1.zw).r * 0.45;
#endif
  white += net * smoothstep(2.0, 0.6, dd) * smoothstep(0.0, 0.12, d) * 0.22 * uGlow;
  // 远处的浪尖：一小段一小段略弯的亮线，忽明忽暗，顺着风慢慢漂
  white += crests(vec2(vW.x - uDrift, vW.y)) * smoothstep(1.0, 2.6, d) * 0.36 * uGlow;
#endif
#if DETAIL > 1
  // 零星的闪光
  float sp = texture2D(uNoise, vW * 1.37 + uS3.xy).b * texture2D(uNoise, vW * 0.93 + uS3.zw).b;
  white += smoothstep(0.83, 0.88, sp) * smoothstep(0.6, 1.8, d) * 0.6 * uGlow;
#endif

  white = clamp(white, 0.0, 1.0);
  col = mix(col, uFoam, white);
  alpha = min(1.0, alpha + white * 0.6);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const _w = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
const frac = (v) => v - Math.floor(v);

export class Sea {
  constructor(world) {
    const field = shoreField(world);
    this.dist = field.dist;
    this.uniforms = {
      uShore: { value: shoreTexture(field.dist, field.pond) },
      uNoise: { value: noiseTexture() },
      uShallow: { value: new THREE.Color() },
      uSea: { value: new THREE.Color() },
      uDeep: { value: new THREE.Color() },
      uFoam: { value: new THREE.Color() },
      uGlow: { value: 1 },
      uClear: { value: 0.42 },
      uPhase: { value: 0 },
      uS0: { value: new THREE.Vector4() },
      uS1: { value: new THREE.Vector4() },
      uS3: { value: new THREE.Vector4() },
      uTime: { value: 0 },
      uDrift: { value: 0 },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      defines: { DETAIL: 2, ORG: ORG.toFixed(1), SPAN: SPAN.toFixed(1), DMAX: DMAX.toFixed(1) },
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = SEA_LEVEL;
    this.mesh.renderOrder = 1;
    this.deep = new THREE.Color(); // 现在的深水色，鱼的影子照着它调
    this.night = 0;
  }

  // 这一点离岸多远（世界单位，远海封顶 5）。陆地上是 0
  depth(x, z) {
    const fx = Math.min(N - 1.001, Math.max(0, (x - ORG) * PER - 0.5));
    const fz = Math.min(N - 1.001, Math.max(0, (z - ORG) * PER - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const d = this.dist;
    const k = j * N + i;
    return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + N] * (1 - u) + d[k + N + 1] * u) * v;
  }

  setDetail(n) {
    if (this.mat.defines.DETAIL === n) return;
    this.mat.defines.DETAIL = n;
    this.mat.needsUpdate = true;
  }

  // sea：这一刻的海水色；night：夜有多深（0-1）；wet：天有多阴（0-1）
  light(sea, night, wet) {
    const u = this.uniforms;
    this.night = night;
    u.uSea.value.copy(sea);
    // 浅水：亮一些、偏绿一些，也透一些（夜里别太透，不然水下的沙滩在暗处白花花一圈）；深水：暗一点、蓝一点
    u.uShallow.value.copy(sea).lerp(_w.set('#dcfbe6'), 0.34 - night * 0.24);
    u.uClear.value = 0.42 + night * 0.24;
    sea.getHSL(_hsl);
    u.uDeep.value.setHSL(_hsl.h + 0.01, Math.min(1, _hsl.s + 0.03), _hsl.l * (0.94 + night * 0.04));
    this.deep.copy(u.uDeep.value);
    // 浪花和高光：夜里、阴雨天都收着点
    u.uFoam.value.set('#ffffff').lerp(sea, night * 0.68 + wet * 0.12);
    u.uGlow.value = (1 - night * 0.78) * (1 - wet * 0.55);
  }

  update(time) {
    const u = this.uniforms;
    // 花纹挪到哪儿了。在这里取小数部分再交给显卡：玩得再久，显卡拿到的数也不会大到失去精度
    u.uS0.value.set(frac(time * 0.0031), frac(time * 0.0019), frac(-time * 0.0043), frac(time * 0.0027));
    u.uS1.value.set(frac(time * 0.011), frac(time * 0.006), frac(-time * 0.008), frac(time * 0.009));
    u.uS3.value.set(frac(time * 0.021), frac(time * 0.013), frac(-time * 0.017), frac(-time * 0.019));
    u.uPhase.value = (time * 0.75) % 6.2831853;
    u.uTime.value = time % 20000;
    u.uDrift.value = (time * 0.045) % 1150;
    this.mesh.position.y = SEA_LEVEL + Math.sin(time * 0.8) * 0.012;
  }
}
