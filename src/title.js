// 开始画面后面的那座岛。头一次来的玩家看到的是一座已经住满了人的小岛，天色从下午慢慢走到日落；
// 按下开始，这座岛当着他的面一格格收回去，只剩中间那一小片，正好是他自己的岛（见 game.js 的 rewind）。
// 有存档的玩家看到的一直是自己的岛，不走这里。
import { World } from './world.js';
import { ARCHETYPES, evaluateAll } from './wishes.js';
import { Resident, mingle, walkable } from './residents.js';
import { decodeSave } from './savecode.js';
import { SIZE } from './config.js';
import { MAX_LV, stageFor } from './progression.js';
import { SHOWCASE } from './showcase.js';

const FROM = 0.43; // 下午四点多
const TO = 0.545; // 日落：头几扇窗刚亮，人还在外面走。再晚字就看不清了
const SPAN = 45; // 从下午走到日落用几秒
const DRIFT = 0.022; // 镜头绕着岛慢慢转，每秒多少弧度

export class TitleShow {
  // ctxOf：按评价算出椅子、长凳、挂件该怎么画（和游戏里用同一份）
  constructor(view, ctxOf) {
    const save = decodeSave(SHOWCASE);
    this.view = view;
    this.t = FROM;
    this.world = new World(stageFor(MAX_LV));
    this.world.load(save.world);
    const roster = save.roster.map((r) => ({ spec: ARCHETYPES[r.id], homeKey: r.home || null, bonus: null, happy: 0 }));
    this.results = evaluateAll(this.world, roster);
    view.setWorld(this.world);
    view.sync(this.world, ctxOf(this.results, this.world), 'init');
    const free = [];
    for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) if (walkable(this.world, x, z) && this.world.cell(x, z).g) free.push({ x, z });
    this.people = roster.map((r, i) => new Resident(r.spec, view.scene, free[(i * 37) % free.length], false));
  }

  update(dt) {
    this.t = Math.min(TO, this.t + (dt * (TO - FROM)) / SPAN);
    if (!this.view.calm) this.view.azGoal += dt * DRIFT;
    const env = { night: this.view.night, az: this.view.az };
    mingle(this.people, dt);
    this.people.forEach((r, i) => r.update(dt, this.world, this.t, this.results[i], env));
  }

  dispose() {
    for (const r of this.people) r.dispose();
    this.people = [];
  }
}
