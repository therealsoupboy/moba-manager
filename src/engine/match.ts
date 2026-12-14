// Obelisk match engine.
//
// The whole match is simulated up front, one game-second per tick, and recorded as frames plus
// an event log. The viewer then replays it at 1x/2x/4x. Nothing the manager does after the
// draft changes the result (FM-style): the players' attributes, heroes, draft and strategy do.
//
// Sources for every number are James's match-model questionnaire (section codes in comments,
// e.g. F7 = fight weights) and the heat-map movement model (movement-model.json).

import {
  BARRACKS, BEHEMOTH_PITS, CAMPS, FOUNTAIN, LANES, OBELISK, OBELISK_HP, OFF_LANE, POWER_RUNES,
  SAFE_LANE, SHARDKEEPER, TOWERS, WARD_SPOTS, WISDOM_SHRINE, LOTUS_POOL, dist, halfOf, lanePoint, mirror,
  type LaneId, type Pt,
} from '../data/map';
import { PLAYSTYLE_BY_ID } from '../data/strategies';
import { MOVEMENT } from './movement';
import { counterPressure, evaluateDraft, styleMatchup, type DraftReport } from './draftEval';
import { af, comfortMod, has, heroCurve, heroProfile, metaMod, posFitMod, positionRating, type HeroProfile } from './heroModel';
import { Rng } from './rng';
import type { HeroDef, Lineup, Player, Pos, Side, Strategy } from './types';
import { TUNING as K } from './tuning';

// ---------------------------------------------------------------------------------------------
// Public types

export type Occasion = 'regular' | 'playoff' | 'final';
export interface MatchInput { dawn: Lineup; dusk: Lineup; seed: number; occasion?: Occasion; recordFrames?: boolean; }

export type TaskKind = 'lane' | 'jungle' | 'stack' | 'ward' | 'rune' | 'roam' | 'base' | 'plan' | 'fight' | 'dead' | 'retreat' | 'shrine';

export interface Frame {
  t: number;
  x: number[]; y: number[];
  alive: boolean[];
  task: TaskKind[];
  towers: number;      // bitmask of alive towers (index into TOWERS)
  rax: number;         // bitmask of alive barracks
  kills: [number, number];
  nw: [number, number];
  fights: { x: number; y: number; r: number }[];
  wards: { x: number; y: number; side: Side }[];
  behemothAlive: boolean;
  heartstone: number;       // hero index holding the Heartstone, -1 if none
  lanes: number[];     // lane fronts top/mid/bot (0 = at Dawn base, 1 = at Dusk base)
  smoked: boolean[];
  lvl: number[];
  hnw: number[];
  lh: number[];       // last hits per hero
  dn: number[];       // denies per hero
}

export type EventType =
  | 'firstblood' | 'kill' | 'fight' | 'tower' | 'barracks' | 'behemoth' | 'shardkeeper' | 'buyback'
  | 'smoke' | 'gank' | 'highground' | 'gg' | 'end' | 'lane' | 'megacreeps' | 'rune' | 'comeback';
export interface MatchEvent { t: number; type: EventType; side?: Side; text: string; x?: number; y?: number; heroes?: number[]; }

export interface HeroStats {
  idx: number; side: Side; pos: Pos; heroId: string; heroName: string; playerId: string; playerTag: string;
  kills: number; deaths: number; assists: number; lastHits: number; denies: number;
  netWorth: number; gpm: number; xpm: number; level: number; heroDamage: number; towerDamage: number;
  healing: number; obsPlaced: number; sentriesPlaced: number; wardsKilled: number; stacks: number; buybacks: number;
  rating: number; // match rating 1-10 (FM-style)
}
export interface TeamStats {
  kills: number; towers: number; barracks: number; behemoths: number; shardkeepers: number;
  smokes: number; netWorth: number; xp: number; fightsWon: number; fightsLost: number;
  laneResults: Record<LaneId, string>;
}
export interface MatchResult {
  seed: number;
  winner: Side;
  duration: number;
  endReason: 'obelisk' | 'gg';
  frames: Frame[];
  events: MatchEvent[];
  heroes: HeroStats[];
  teams: Record<Side, TeamStats>;
  graph: { t: number; nwDawn: number; nwDusk: number; xpDawn: number; xpDusk: number }[];
  draft: Record<Side, DraftReport & { counterNotes: string[] }>;
  firstBloodAt: number;
  firstTowerAt: number;
  towersBy20: number;
  buybacks: number;
  edges: Record<Side, Record<string, number>>;
  debug?: Record<string, number>;
}

// ---------------------------------------------------------------------------------------------
// Internal state

interface SimHero {
  idx: number; side: Side; pos: Pos; player: Player; hero: HeroDef; prof: HeroProfile;
  x: number; y: number; dest: Pt; speed: number;
  alive: boolean; respawnAt: number; hp: number;
  nw: number; xp: number; level: number;
  task: TaskKind; taskLane?: LaneId; taskUntil: number; planId: number;
  ultReadyAt: number; buybackReadyAt: number; smokedUntil: number; heartstoneUntil: number;
  shard: boolean; streak: number; lastDeathAt: number; earned: number;
  // static per-match modifiers
  form: number; skill: number; fightSkill: number; laneSkill: number; farmSkill: number;
  heroMod: number; counter: number;
  stats: HeroStats;
}

interface Tower { def: (typeof TOWERS)[number]; hp: number; alive: boolean; idx: number; glyphUntil: number; }
interface Rax { def: (typeof BARRACKS)[number]; hp: number; alive: boolean; idx: number; }
interface Ward { side: Side; x: number; y: number; until: number; deep: boolean; }

type PlanKind = 'push' | 'smoke' | 'behemoth' | 'shard' | 'defend' | 'highground' | 'group' | 'retreat' | 'contest';
interface Plan {
  id: number; side: Side; kind: PlanKind; target: Pt; members: number[]; startedAt: number; until: number;
  towerIdx?: number; raxIdx?: number; victim?: number; progress: number; arrived: boolean;
}

interface Fight {
  x: number; y: number; endsAt: number; members: number[]; result: () => void; big: boolean;
}

interface TeamState {
  side: Side; lineup: Lineup; strategy: Strategy; draft: DraftReport;
  heroes: SimHero[]; plan: Plan | null; nextPlanCheck: number;
  kills: number; obsStock: number; obsNextAt: number;
  smokesUsed: number; lastFightWonAt: number; lastFightLostAt: number;
  edge: Record<string, number>; teamMult: number; leadership: number; chemistry: number;
  stats: TeamStats; nwHistory: number[]; ggChecks: number; warHornUntil: number;
}

const otherSide = (s: Side): Side => (s === 'dawn' ? 'dusk' : 'dawn');
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const minute = (t: number) => t / 60;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** Cumulative XP needed for each level (index = level). */
const LEVEL_XP: number[] = [0, 0];
for (let l = 2; l <= 30; l++) LEVEL_XP[l] = LEVEL_XP[l - 1] + 180 + 120 * (l - 2);
const levelFor = (xp: number) => { let l = 1; while (l < 30 && xp >= LEVEL_XP[l + 1]) l++; return l; };

// ---------------------------------------------------------------------------------------------

export function simulateMatch(input: MatchInput): MatchResult {
  return new MatchSim(input).run();
}

class MatchSim {
  rng: Rng;
  t = 0;
  heroes: SimHero[] = [];
  teams: Record<Side, TeamState>;
  towers: Tower[];
  rax: Rax[];
  obeliskHp: Record<Side, number> = { dawn: OBELISK_HP, dusk: OBELISK_HP };
  wards: Ward[] = [];
  plans: Plan[] = [];
  fights: Fight[] = [];
  events: MatchEvent[] = [];
  frames: Frame[] = [];
  graph: MatchResult['graph'] = [];
  lanes: Record<LaneId, { front: number; dom: number }> = { top: { front: 0.5, dom: 0 }, mid: { front: 0.5, dom: 0 }, bot: { front: 0.5, dom: 0 } };
  behemoth = { alive: false, respawnAt: 0, kills: 0, hpMax: 0 };
  shardkeeper: Record<Side, { alive: boolean; respawnAt: number; kills: number }> = { dawn: { alive: false, respawnAt: 15 * 60, kills: 0 }, dusk: { alive: false, respawnAt: 15 * 60, kills: 0 } };
  pairCooldown = new Map<number, number>();
  firstBloodAt = -1;
  firstTowerAt = -1;
  towersBy20 = 0;
  winner: Side | null = null;
  endReason: 'obelisk' | 'gg' = 'obelisk';
  planSeq = 1;
  occasion: Occasion;
  record: boolean;

  constructor(private input: MatchInput) {
    this.rng = new Rng(input.seed);
    this.occasion = input.occasion ?? 'regular';
    this.record = input.recordFrames !== false;
    this.towers = TOWERS.map((def, idx) => ({ def, hp: def.maxHp, alive: true, idx, glyphUntil: 0 }));
    this.rax = BARRACKS.map((def, idx) => ({ def, hp: 1100, alive: true, idx }));
    const mk = (side: Side): TeamState => {
      const lineup = side === 'dawn' ? input.dawn : input.dusk;
      const draft = evaluateDraft(lineup.heroes, lineup.strategy.playstyle);
      return {
        side, lineup, strategy: lineup.strategy, draft, heroes: [], plan: null, nextPlanCheck: 30,
        kills: 0, obsStock: K.obsStart, obsNextAt: K.obsRestock, smokesUsed: 0, lastFightWonAt: -999, lastFightLostAt: -999,
        edge: {}, teamMult: 1, leadership: 0, chemistry: 0, nwHistory: [], ggChecks: 0, warHornUntil: 0,
        stats: { kills: 0, towers: 0, barracks: 0, behemoths: 0, shardkeepers: 0, smokes: 0, netWorth: 0, xp: 0, fightsWon: 0, fightsLost: 0, laneResults: { top: '', mid: '', bot: '' } },
      };
    };
    this.teams = { dawn: mk('dawn'), dusk: mk('dusk') };
    for (const side of ['dawn', 'dusk'] as Side[]) this.initTeam(side);
    this.computeEdges();
  }

  // -------------------------------------------------------------------------------------------
  // Setup

  initTeam(side: Side) {
    const team = this.teams[side];
    const enemy = side === 'dawn' ? this.input.dusk : this.input.dawn;
    const cp = counterPressure(enemy.heroes, team.lineup.heroes);
    (team as any).counterNotes = counterPressure(team.lineup.heroes, enemy.heroes).notes;
    team.lineup.players.forEach((player, i) => {
      const pos = (i + 1) as Pos;
      const hero = team.lineup.heroes[i];
      const a = player.attrs;
      const idx = this.heroes.length;
      const rating = positionRating(player, pos);
      // Match-day form: Consistency narrows the spread (10b, Personal attributes as global modifiers).
      const formSd = K.formSd * (1.35 - 0.7 * (a.consistency / 20));
      let form = this.rng.normal() * formSd;
      if (this.occasion !== 'regular') form += K.stageWeight * af(a.stagePresence) * (this.occasion === 'final' ? 1 : 0.6);
      const mechW = 0.12 + 0.05 * hero.diff; // hero difficulty sets how much Mechanics matters
      const fightSkill = (mechW * af(a.mechanics) + 0.24 * af(a.positioning) + 0.14 * af(a.decisionMaking) + 0.14 * af(a.teamwork)
        + 0.1 * af(a.gameSense) + 0.1 * af(a.itemisation) + (pos === 3 || pos === 4 ? 0.08 : 0.03) * af(a.initiation)) / (0.95 + mechW - 0.17);
      const laneSkill = 0.4 * af(a.laning) + 0.25 * af(a.lastHitting) + 0.15 * af(a.laneSurvival) + 0.1 * af(a.mechanics) + (pos >= 4 ? 0.2 : 0.05) * af(a.supportPlay);
      const farmSkill = pos <= 3 ? 0.45 * af(a.farming) + 0.35 * af(a.lastHitting) + 0.2 * af(a.mapMovement) : 0.5 * af(a.supportPlay) + 0.3 * af(a.farming) + 0.2 * af(a.mapMovement);
      const heroMod = (1 + comfortMod(player.comfort[hero.id] ?? 0, hero.diff)) * (1 + posFitMod(hero, pos)) * (1 + metaMod(hero) * K.metaWeight);
      const sh: SimHero = {
        idx, side, pos, player, hero, prof: heroProfile(hero),
        x: FOUNTAIN[side].x, y: FOUNTAIN[side].y, dest: FOUNTAIN[side], speed: 17,
        alive: true, respawnAt: 0, hp: 1, nw: 600, xp: 0, level: 1,
        task: 'base', taskUntil: 0, planId: 0, ultReadyAt: 0, buybackReadyAt: 0, smokedUntil: 0, heartstoneUntil: 0,
        shard: false, streak: 0, lastDeathAt: -999, earned: 0,
        form, skill: (rating - 10) / 10, fightSkill, laneSkill, farmSkill, heroMod, counter: cp.perHero[i],
        stats: {
          idx, side, pos, heroId: hero.id, heroName: hero.name, playerId: player.id, playerTag: player.tag,
          kills: 0, deaths: 0, assists: 0, lastHits: 0, denies: 0, netWorth: 600, gpm: 0, xpm: 0, level: 1,
          heroDamage: 0, towerDamage: 0, healing: 0, obsPlaced: 0, sentriesPlaced: 0, wardsKilled: 0, stacks: 0, buybacks: 0, rating: 6,
        },
      };
      this.heroes.push(sh);
      team.heroes.push(sh);
    });
    // Team-wide form on the day (a good or bad day for the whole roster): the source of upsets.
    const teamForm = this.rng.normal() * K.teamFormSd;
    for (const h of team.heroes) h.form += teamForm;
    const cap = team.lineup.players.find((p) => p.id === team.lineup.team.captainId) ?? team.lineup.players[4];
    team.leadership = af(cap.attrs.leadership);
    team.chemistry = team.lineup.players.reduce((s, p) => s + af(p.attrs.teamwork) * 0.6 + af(p.attrs.temperament) * 0.4, 0) / 5;
  }

  /** Team-level multipliers from draft, strategy and fit. Stored for the stats screen. */
  computeEdges() {
    for (const side of ['dawn', 'dusk'] as Side[]) {
      const tm = this.teams[side], en = this.teams[otherSide(side)];
      const d = tm.draft;
      const fam = (tm.lineup.team.familiarity?.[tm.strategy.playstyle] ?? 60) / 100;
      const synergy = K.synergyWeight * (d.synergy - 0.9);
      const viability = K.viabilityWeight * ((d.viability - 75) / 25) - K.flawWeight * d.flawPenalty;
      const strategy = K.strategyWeight * ((fam - 0.6) / 0.4 + styleMatchup(tm.strategy.playstyle, en.strategy.playstyle) * 10 * K.styleMatchupWeight) + K.leaderWeight * tm.leadership + K.chemistryWeight * tm.chemistry;
      const fit = K.fitWeight * (d.fit - 0.55) / 0.45;
      tm.edge = { synergy, viability, strategy, fit };
      tm.teamMult = Math.exp(synergy + viability + strategy + fit);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Main loop

  run(): MatchResult {
    this.openingEvents();
    const maxT = 100 * 60;
    for (this.t = 0; this.t < maxT && !this.winner; this.t++) {
      this.tick();
    }
    if (!this.winner) {
      // Safety net (very rare): decide on net worth.
      this.end(this.teamNw('dawn') >= this.teamNw('dusk') ? 'dawn' : 'dusk', 'obelisk');
    }
    return this.result();
  }

  tick() {
    const t = this.t;
    this.objectiveTimers();
    const order = t % 2 ? this.heroes : [...this.heroes].reverse();
    for (const h of order) this.updateHero(h);
    this.updateLanes();
    if (t % 10 === 0) for (const s of (t % 20 === 0 ? ['dawn', 'dusk'] : ['dusk', 'dawn']) as Side[]) this.teamBrain(s);
    this.progressPlans();
    this.detectEncounters();
    this.resolveFights();
    this.updateWards();
    if (t % 60 === 0) this.minuteTick();
    if (this.record) this.recordFrame();
  }

  // -------------------------------------------------------------------------------------------
  // Opening: runes, level-1 fights (P1, P2)

  openingEvents() {
    // Rune/level-1 skirmish in 45-60% of games, more with aggressive early lineups.
    const early = (s: Side) => this.teams[s].lineup.heroes.filter((h) => h.scaling === 'E' || has(h, 'STN')).length;
    const aggr = (this.teams.dawn.strategy.aggression + this.teams.dusk.strategy.aggression) / 4;
    const p = clamp(K.openingFight + 0.03 * (early('dawn') + early('dusk') - 6) + 0.1 * aggr, 0.2, 0.7);
    if (this.rng.chance(p)) {
      const spot = this.rng.pick(POWER_RUNES);
      (this as any).openingFight = { at: this.rng.int(10, 40), spot };
    }
  }

  // -------------------------------------------------------------------------------------------
  // Heroes: respawn, economy, decisions, movement

  updateHero(h: SimHero) {
    const t = this.t;
    if (!h.alive) {
      if (t >= h.respawnAt) this.respawn(h);
      else return;
    }
    if (h.task === 'fight') return;
    this.economy(h);
    // regen
    const atBase = dist(h, FOUNTAIN[h.side]) < 80;
    h.hp = clamp(h.hp + (atBase ? 0.06 : 0.0025), 0, 1);
    if (h.hp < 0.25 && h.task !== 'base' && h.task !== 'plan') this.setTask(h, 'base', FOUNTAIN[h.side], 999);
    if (h.task === 'base' && h.hp >= 0.98 && atBase) h.taskUntil = t;
    // decisions
    const plan = h.planId ? this.plans.find((p) => p.id === h.planId) : undefined;
    if (h.planId && !plan) h.planId = 0;
    if (!plan && t >= h.taskUntil) this.decide(h);
    this.move(h);
  }

  respawn(h: SimHero) {
    h.alive = true; h.hp = 1; h.x = FOUNTAIN[h.side].x; h.y = FOUNTAIN[h.side].y;
    h.task = 'base'; h.taskUntil = this.t; h.planId = 0;
  }

  heroSpeed(h: SimHero) {
    // ~17 map units/s at start, boots and items push it to ~23.
    return 17 + Math.min(6, h.nw / 4000) + (h.smokedUntil > this.t ? 2 : 0);
  }

  move(h: SimHero) {
    const d = dist(h, h.dest);
    const sp = this.heroSpeed(h);
    if (d <= sp) { h.x = h.dest.x; h.y = h.dest.y; return; }
    h.x += ((h.dest.x - h.x) / d) * sp;
    h.y += ((h.dest.y - h.y) / d) * sp;
  }

  setTask(h: SimHero, task: TaskKind, dest: Pt, dur: number, lane?: LaneId) {
    h.task = task; h.dest = { x: dest.x, y: dest.y }; h.taskUntil = this.t + dur; h.taskLane = lane;
  }

  /** Gold and XP per second. Calibrated against X3 (GPM/XPM per position) and 1.4/2.4/3.5 (CS at 10). */
  economy(h: SimHero) {
    const m = minute(this.t);
    const tm = this.teams[h.side];
    let gold = K.passiveGpm / 60;
    let xp = K.passiveXpm / 60;
    const arrived = dist(h, h.dest) < 25;
    const farmCurve = Math.min(K.farmCap, K.farmBase + K.farmSlope * m);
    const xpCurve = Math.min(K.xpCap, K.xpBase + K.xpSlope * m);
    const posFarm = K.posFarm[h.pos - 1] * this.supportFarmMult(h);
    const skill = 1 + K.farmSkillWeight * h.farmSkill + K.formFarm * h.form;
    let farming = 0;
    if (arrived && h.task === 'lane' && h.taskLane) {
      const lane = this.lanes[h.taskLane];
      const dom = h.side === 'dawn' ? lane.dom : -lane.dom;
      const laneMult = clamp(1 + K.laneFarmSwing * dom, 0.55, 1.4);
      // allies sharing the lane split creeps (supports take little)
      const sharers = tm.heroes.filter((o) => o !== h && o.alive && o.task === 'lane' && o.taskLane === h.taskLane && dist(o, h) < 120);
      const share = sharers.some((o) => o.pos <= 3) && h.pos <= 3 ? 0.62 : 1;
      const lhSkill = 1 + K.lhWeight * (0.6 * af(h.player.attrs.lastHitting) + 0.4 * h.laneSkill);
      farming = farmCurve * posFarm * laneMult * share * lhSkill * (1 + K.formFarm * h.form) * h.prof.farm ** 0.5;
      xp += (xpCurve * K.posXp[h.pos - 1] * clamp(1 + 0.22 * dom, 0.7, 1.25)) / 60;
      h.stats.lastHits += (farming / 60) / K.goldPerCreep * (h.pos >= 4 ? 0.4 : 1);
      if (h.pos <= 3 && m < 12) h.stats.denies += (0.9 * (1 + af(h.player.attrs.lastHitting)) * clamp(1 + dom, 0.3, 1.7)) / 60;
    } else if (arrived && (h.task === 'jungle' || h.task === 'stack')) {
      const enemyJungle = halfOf(h) !== h.side;
      farming = farmCurve * posFarm * skill * h.prof.farm * K.jungleEff * (enemyJungle ? 1.1 : 1);
      if (h.task === 'stack') farming *= 0.5;
      xp += (xpCurve * K.posXp[h.pos - 1] * 0.85) / 60;
      h.stats.lastHits += (farming / 60) / K.goldPerCreep * (h.pos >= 4 ? 0.4 : 1);
    } else if (h.task === 'plan' || h.task === 'roam' || h.task === 'ward' || h.task === 'rune') {
      // moving with the team still picks up some waves and camps on the way
      farming = farmCurve * posFarm * (m >= 25 ? K.planFarmLate : K.planFarm) * skill;
      xp += (xpCurve * K.posXp[h.pos - 1] * (m >= 25 ? 0.75 : 0.5)) / 60;
      h.stats.lastHits += (farming / 60) / K.goldPerCreep * (h.pos >= 4 ? 0.4 : 1);
    }
    // Territory: the team ahead controls more of the map's gold (movement model, territory).
    farming *= clamp(1 + K.territory * clamp((m - 8) / 10, 0, 1) * this.nwGapShare(h.side), 0.6, 1.35);
    gold += farming / 60;
    this.gain(h, gold, xp);
  }

  supportFarmMult(h: SimHero) {
    if (h.pos < 4) return 1;
    const lvl = this.teams[h.side].strategy.supportFarm;
    return lvl === 0 ? 0.8 : lvl === 2 ? 1.25 : 1;
  }

  gain(h: SimHero, gold: number, xp: number) {
    h.nw += gold;
    h.earned += gold;
    h.xp += xp;
    const l = levelFor(h.xp);
    if (l !== h.level) {
      h.level = l;
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Individual decisions: where to go next. Zone shares come from movement-model.json and are
  // shifted by game state (territory), strategy, player style and attributes.

  phaseOf(m: number): 'P1' | 'P2' | 'P3' { return m < 12 ? 'P1' : m < 25 ? 'P2' : 'P3'; }

  decide(h: SimHero) {
    const t = this.t, m = minute(t);
    const tm = this.teams[h.side];
    const a = h.player.attrs;
    // Map Movement: slower, less purposeful rotations for weak players (tier differences).
    const hesitation = Math.max(0, -af(a.mapMovement)) * 6;
    // Rune timings pull mids and pos 4 (2.6, 4.9, O20).
    if (m < 14 && (h.pos === 2 || h.pos === 4 || h.pos === 5) && t >= 200) {
      const next = Math.ceil((t + 20) / 120) * 120;
      if (next - t <= 22 && next - t > 0 && this.rng.chance((h.pos === 2 ? 0.45 : h.pos === 4 ? 0.5 : 0.2) * (1 + 0.3 * af(a.mapMovement)))) {
        const rune = this.nearest(h, POWER_RUNES);
        this.setTask(h, 'rune', jitter(this.rng, rune, 10), next - t + 8);
        return;
      }
    }
    // Wisdom shrine at 7:00 and every 7 min after (4.9, 5.6).
    if (m >= 6.6 && m < 22 && (h.pos === 4 || h.pos === 5) && Math.abs((t % 420) - 405) < 10 && this.rng.chance(0.55)) {
      this.setTask(h, 'shrine', WISDOM_SHRINE[h.side], 40);
      return;
    }
    // Supports keep observers on the map when stock is up (O16/5.11).
    if (h.pos >= 4 && tm.obsStock >= 1 && this.rng.chance((h.pos === 5 ? 0.7 : 0.45) * (tm.obsStock >= 2 ? 1.6 : 1))) { this.wardTask(h, m >= 12 && this.rng.chance(0.5)); return; }
    const phase = this.phaseOf(m);
    const shares = this.zoneShares(h, phase, m);
    const zones = Object.keys(shares);
    const zone = this.rng.weighted(zones, zones.map((z) => shares[z]));
    const dur = this.rng.range(25, 55) + hesitation;
    switch (zone) {
      case 'SAFE': case 'MID': case 'OFF': {
        const lane: LaneId = zone === 'MID' ? 'mid' : zone === 'SAFE' ? SAFE_LANE[h.side] : OFF_LANE[h.side];
        // Pos 4 going to an enemy-held lane early = a gank (5.5 destination split).
        if ((h.pos === 4 || (h.pos === 2 && m > 6)) && m < 14 && this.laneOwner(h, lane) !== h.pos) {
          const victim = this.gankTarget(h.side, lane);
          if (victim) { this.setTask(h, 'roam', victim, 35); return; }
        }
        this.setTask(h, 'lane', this.laneSpot(h, lane), (h.pos <= 3 ? 1.5 : 1) * dur, lane);
        return;
      }
      case 'OJ': {
        if (h.pos >= 4 && m < 20 && this.rng.chance(0.45)) { // pulls and stacks
          const camp = this.rng.pick(CAMPS.filter((c) => c.side === h.side && c.area === 'safe'));
          this.setTask(h, 'stack', jitter(this.rng, camp.pos, 12), 30);
          h.stats.stacks += this.rng.chance(0.6) ? 1 : 0;
          return;
        }
        if (h.pos >= 4 && this.rng.chance(0.3)) { this.wardTask(h, false); return; }
        const camps = CAMPS.filter((c) => c.side === h.side);
        const camp = this.pickNearWeighted(h, camps.map((c) => c.pos));
        this.setTask(h, 'jungle', jitter(this.rng, camp, 10), dur);
        return;
      }
      case 'EJ': {
        if (h.pos >= 4 && this.rng.chance(0.5)) { this.wardTask(h, true); return; }
        const camps = CAMPS.filter((c) => c.side !== h.side);
        const camp = this.pickNearWeighted(h, camps.map((c) => c.pos));
        this.setTask(h, 'jungle', jitter(this.rng, camp, 10), dur * 0.8);
        return;
      }
      case 'RIV': {
        if (h.pos >= 4 && this.rng.chance(0.5)) { this.wardTask(h, this.rng.chance(0.4)); return; }
        const spots = [...POWER_RUNES, ...BEHEMOTH_PITS, LOTUS_POOL[h.side]];
        const s = this.pickNearWeighted(h, spots);
        this.setTask(h, h.pos >= 4 ? 'roam' : 'rune', jitter(this.rng, s, 25), dur * 0.7);
        return;
      }
      default:
        this.setTask(h, 'base', jitter(this.rng, FOUNTAIN[h.side], 15), 20);
    }
  }

  /** Zone shares for one decision, from the heat-map movement model plus state modifiers. */
  zoneShares(h: SimHero, phase: 'P1' | 'P2' | 'P3', m: number): Record<string, number> {
    const tm = this.teams[h.side];
    const a = h.player.attrs;
    const style = PLAYSTYLE_BY_ID[tm.strategy.playstyle].mods;
    let base: Record<string, number>;
    if (phase === 'P3') {
      // Late game: the team mostly moves as a group via plans; outside plans heroes farm.
      // Pos 1 splits off to farm; supports sit at the edge of the group / river / enemy jungle.
      base = { ...MOVEMENT.baseZoneShare.P2['pos' + h.pos] };
      if (h.pos >= 4) { base.RIV += 10; base.EJ += 5; }
    } else base = { ...MOVEMENT.baseZoneShare[phase]['pos' + h.pos] };
    delete (base as any)._note;
    // First minutes: everyone in lane (laneTimings).
    if (m < 3 && h.pos === 4 && tm.strategy.laneSetup !== 'roam4') base = tm.strategy.laneSetup === 'trilane' ? { SAFE: 90, RIV: 10 } : tm.strategy.laneSetup === 'dualmid' ? { MID: 85, RIV: 15 } : { OFF: 85, RIV: 15 };
    if (m < 4 && h.pos !== 4) {
      const own = h.pos === 2 ? 'MID' : h.pos === 3 ? 'OFF' : 'SAFE';
      base = { [own]: 92, OJ: h.pos === 5 ? 8 : 4, RIV: 4 };
    }
    // Lane setups (S1/S2).
    const setup = tm.strategy.laneSetup;
    if (h.pos === 4 && m < 12) {
      if (setup === 'roam4') { base.OFF *= 0.4; base.MID += 12; base.SAFE += 6; base.RIV += 8; }
      if (setup === 'trilane') { base = { SAFE: 70, OJ: 10, RIV: 10, MID: 5, OFF: 5 }; }
      if (setup === 'dualmid') { base = { MID: 65, RIV: 20, OFF: 10, OJ: 5 }; }
      if (m < 3 && setup === 'standard') { base = { OFF: 75, RIV: 15, MID: 10 }; }
    }
    // Pos 1 leaves the safe lane for its own jungle at 12-15 min (earlier when ahead).
    const g = this.nwGapShare(h.side);
    // Territory from net worth gap share (movement model: steady lead gains a zone per ~5k early).
    if (g < -0.05) {
      const s = clamp(-g / 0.25, 0, 1);
      base.EJ = (base.EJ ?? 0) * (1 - 0.9 * s);
      base.RIV = (base.RIV ?? 0) * (1 - 0.5 * s);
      base.OJ = (base.OJ ?? 0) * (1 + 0.4 * s);
      base.BASE = (base.BASE ?? 0) + 15 * s;
    } else if (g > 0.05) {
      const s = clamp(g / 0.25, 0, 1);
      base.EJ = (base.EJ ?? 0) * (1 + 1.2 * s) + 5 * s;
      base.OJ = (base.OJ ?? 0) * (1 - 0.3 * s);
      base.BASE = (base.BASE ?? 0) * (1 - 0.5 * s);
    }
    // Lanes whose outer towers are gone are farmed less (danger) when behind.
    // Style and player risk appetite.
    const risk = 1 + 0.25 * af(a.aggression) + 0.15 * (tm.strategy.aggression - 1);
    base.EJ = (base.EJ ?? 0) * risk * (tm.strategy.vision === 2 && h.pos >= 4 ? 1.4 : 1);
    base.RIV = (base.RIV ?? 0) * (0.8 + 0.2 * risk);
    const farmMod = style.farm;
    for (const z of ['SAFE', 'MID', 'OFF', 'OJ']) if (base[z] !== undefined) base[z] *= farmMod;
    if (style.split > 1 && h.pos <= 3 && phase !== 'P1') { base.SAFE = (base.SAFE ?? 0) * style.split; base.OFF = (base.OFF ?? 0) * style.split; }
    // Game Sense: good players avoid dark areas when enemies are missing.
    base.EJ *= 1 + 0.15 * af(a.gameSense) * (g < 0 ? -1 : 0.5);
    return base;
  }

  laneOwner(h: SimHero, lane: LaneId): Pos {
    return lane === 'mid' ? 2 : lane === SAFE_LANE[h.side] ? 1 : 3;
  }

  laneSpot(h: SimHero, lane: LaneId): Pt {
    const f = this.lanes[lane].front;
    // Stand on own side of the front; losing heroes play closer to their tower.
    const back = h.pos >= 4 ? 0.04 : 0.02;
    const tt = h.side === 'dawn' ? f - back : f + back;
    return lanePoint(lane, tt + this.rng.range(-0.015, 0.015), this.rng.range(-8, 8));
  }

  gankTarget(side: Side, lane: LaneId): Pt | null {
    const enemies = this.teams[otherSide(side)].heroes.filter((e) => e.alive && e.task === 'lane' && e.taskLane === lane);
    if (!enemies.length) return null;
    const v = this.rng.pick(enemies);
    return { x: v.x, y: v.y };
  }

  wardTask(h: SimHero, deep: boolean) {
    const tm = this.teams[h.side];
    const spots = WARD_SPOTS[h.side];
    const g = this.nwGapShare(h.side);
    // O16: ahead -> more offensive wards, behind -> defensive.
    if (minute(this.t) < 4) deep = false;
    // Offensive warding: more when ahead, with a vision-heavy plan, aggressive players or
    // strong game sense; behind teams mostly ward at home.
    const sense = af(h.player.attrs.vision) * 0.15 + af(h.player.attrs.aggression) * 0.1;
    const pDeep = minute(this.t) < 4 ? 0 : clamp((deep ? 0.65 : 0.42) + g * 1.2 + (tm.strategy.vision - 1) * 0.2 + sense, 0.08, 0.88);
    const useDeep = this.rng.chance(pDeep);
    const spot = this.rng.pick(useDeep ? spots.deep : spots.own);
    this.setTask(h, 'ward', jitter(this.rng, spot, 15), useDeep ? 45 : 30);
    (h as any).wardDeep = useDeep;
    // Deep wards are usually placed by the two supports together, for safety.
    if (useDeep) {
      const buddy = tm.heroes.find((o) => o !== h && o.pos >= 4 && o.alive && (o.task === 'lane' || o.task === 'roam' || o.task === 'jungle' || o.task === 'stack') && dist(o, h) < 350);
      if (buddy && this.rng.chance(0.6)) { this.setTask(buddy, 'roam', jitter(this.rng, spot, 30), 45); }
    }
  }

  nearest(h: Pt, pts: Pt[]): Pt { let b = pts[0], bd = Infinity; for (const p of pts) { const d = dist(h, p); if (d < bd) { bd = d; b = p; } } return b; }
  pickNearWeighted(h: Pt, pts: Pt[]): Pt { return this.rng.weighted(pts, pts.map((p) => 1 / (60 + dist(h, p)))); }

  // ---------------------------------------------------------------------------------------------
  // Lanes: dominance, fronts, lane kills, tower pressure from creeps

  updateLanes() {
    const m = minute(this.t);
    for (const lane of LANES) {
      const L = this.lanes[lane];
      const pres = { dawn: 0, dusk: 0 };
      const present: Record<Side, SimHero[]> = { dawn: [], dusk: [] };
      for (const h of this.heroes) {
        if (!h.alive || h.task !== 'lane' || h.taskLane !== lane || dist(h, h.dest) > 60) continue;
        present[h.side].push(h);
        pres[h.side] += this.lanePower(h);
      }
      // Dominance (from Dawn's view). Missing side = heavily dominated.
      const pd = pres.dawn + 0.25, pu = pres.dusk + 0.25;
      const target = Math.tanh(K.laneDomK * Math.log(pd / pu));
      L.dom += (target - L.dom) * (m < 12 ? 0.02 : 0.05);
      // Equilibrium sits between the outermost alive towers of each side.
      const dawnT = Math.max(...this.towers.filter((t) => t.alive && t.def.side === 'dawn' && t.def.lane === lane).map((t) => t.def.t), 0.03);
      const duskT = Math.min(...this.towers.filter((t) => t.alive && t.def.side === 'dusk' && t.def.lane === lane).map((t) => t.def.t), 0.97);
      // Side lanes: the natural meeting point sits closer to the safe-lane tower (it protects
      // the carry from dives) and far from the off-lane tower (a harder, more gankable lane).
      const safeShare = K.safeLaneEq;
      let eq = lane === 'mid' ? (dawnT + duskT) / 2 : lane === 'bot' ? dawnT + safeShare * (duskT - dawnT) : duskT - safeShare * (duskT - dawnT);
      // Barracks down -> super/mega creeps push that lane (F21).
      const raxDown = (s: Side) => this.rax.filter((r) => !r.alive && r.def.side === s).length;
      const laneRaxDown = (s: Side) => this.rax.some((r) => !r.alive && r.def.side === s && r.def.lane === lane);
      if (laneRaxDown('dusk')) eq += 0.18 + (raxDown('dusk') === 3 ? 0.15 : 0);
      if (laneRaxDown('dawn')) eq -= 0.18 + (raxDown('dawn') === 3 ? 0.15 : 0);
      if (this.teams.dawn.warHornUntil > this.t) eq += 0.12;
      if (this.teams.dusk.warHornUntil > this.t) eq -= 0.12;
      // Heroes shove the wave towards the enemy (more after laning).
      const shove = (m < 8 ? 0.1 : 0.25) * (present.dawn.length - present.dusk.length);
      const tgt = clamp(eq + 0.12 * L.dom + shove * 0.12, dawnT - 0.05, duskT + 0.05);
      L.front += clamp(tgt - L.front, -0.0025, 0.0025);
      // Lane kills during laning (1.5, 3.4, P6).
      if (m < 14 && present.dawn.length && present.dusk.length) this.laneKillChance(lane, present, L.dom);
      // Creeps (and heroes standing at the front) hit towers when the wave reaches them.
      this.laneTowerPressure(lane, present);
    }
  }

  lanePower(h: SimHero): number {
    const m = minute(this.t);
    const lvl = 1 + 0.08 * h.level;
    return lvl * h.prof.lane * heroCurve(h.hero, m) * h.heroMod * (1 - K.counterWeight * h.counter)
      * (1 + K.laneSkillWeight * h.laneSkill + K.formFarm * h.form) * (h.pos >= 4 ? 0.7 + 0.25 * af(h.player.attrs.supportPlay) : 1) * (0.5 + 0.5 * h.hp);
  }

  laneKillChance(lane: LaneId, present: Record<Side, SimHero[]>, dom: number) {
    const m = minute(this.t);
    const aggr = [...present.dawn, ...present.dusk].reduce((s, h) => s + af(h.player.attrs.aggression), 0) / (present.dawn.length + present.dusk.length);
    const early = 1;
    const rate = (K.laneKillBase + K.laneKillDom * Math.abs(dom)) * (1 + 0.4 * aggr) * early * Math.sqrt(present.dawn.length * present.dusk.length);
    if (!this.rng.chance(rate)) return;
    // Losing side more likely to lose the hero; lane survival saves some.
    const loser: Side = this.rng.chance(0.5 + 0.42 * Math.abs(dom)) ? (dom >= 0 ? 'dusk' : 'dawn') : (dom >= 0 ? 'dawn' : 'dusk');
    const victims = present[loser];
    const killers = present[otherSide(loser)];
    const victim = this.rng.weighted(victims, victims.map((v) => (v.pos >= 4 ? 1.3 : 1) * (1.2 - 0.5 * af(v.player.attrs.laneSurvival)) * (1.3 - v.hp)));
    // Lane Survival / Game Sense let the victim escape (just burned HP and TP).
    if (this.rng.chance(0.35 + 0.25 * af(victim.player.attrs.laneSurvival) + 0.1 * victim.prof.escape)) { victim.hp = Math.max(0.15, victim.hp - 0.4); return; }
    const killer = this.rng.weighted(killers, killers.map((k) => (k.pos <= 3 ? 1.3 : 1) * (1 + 0.3 * af(k.player.attrs.mechanics))));
    this.killHero(victim, killer, killers.filter((k) => k !== killer));
    // Trade in ~10% of lane kills.
    if (this.rng.chance(0.12) && victims.length > 1) {
      const v2 = killers[0]; const k2 = victims.find((v) => v !== victim)!;
      if (v2 && k2 && v2.alive) this.killHero(v2, k2, []);
    }
  }

  laneTowerPressure(lane: LaneId, present: Record<Side, SimHero[]>) {
    const L = this.lanes[lane];
    for (const side of ['dawn', 'dusk'] as Side[]) {
      const enemy = otherSide(side);
      // Next alive enemy tower in this lane.
      const tw = this.nextTower(enemy, lane);
      if (!tw) {
        // all lane towers down: creeps hit barracks / T4s through plans only
        continue;
      }
      const reach = side === 'dawn' ? L.front >= tw.def.t - 0.035 : L.front <= tw.def.t + 0.035;
      if (!reach) continue;
      const mega = this.rax.filter((r) => !r.alive && r.def.side === enemy && r.def.lane === lane).length > 0;
      let dps = mega ? 6 : 0.6;
      if (this.teams[side].warHornUntil > this.t) dps *= 4;
      for (const h of present[side]) if (dist(h, tw.def.pos) < 90) dps += this.pushDps(h);
      // Defenders at their tower stop creep damage.
      if (present[enemy].some((h) => dist(h, tw.def.pos) < 90)) dps *= 0.35;
      this.damageTower(tw, dps, present[side]);
    }
  }

  nextTower(side: Side, lane: LaneId): Tower | undefined {
    const ts = this.towers.filter((t) => t.alive && t.def.side === side && t.def.lane === lane && t.def.tier <= 3);
    if (!ts.length) return undefined;
    return ts.reduce((a, b) => (a.def.tier < b.def.tier ? a : b));
  }

  pushDps(h: SimHero) {
    return (K.pushBase + K.pushLevel * h.level + h.nw / K.pushNw) * h.prof.push * (1 + 0.25 * af(h.player.attrs.pushing)) * this.teamMultFor(h) ** 0.5;
  }

  teamMultFor(h: SimHero) { return this.teams[h.side].teamMult; }

  damageTower(tw: Tower, dps: number, by: SimHero[]) {
    if (tw.glyphUntil > this.t) return;
    // Glyph (O6) on the first heavy hit of a T2/T3.
    if (tw.def.tier >= 2 && tw.hp < tw.def.maxHp * 0.55 && !(tw as any).glyphed && dps > 20) { (tw as any).glyphed = true; tw.glyphUntil = this.t + 6; return; }
    tw.hp -= dps;
    for (const h of by) h.stats.towerDamage += dps / Math.max(1, by.length) * 3;
    if (tw.hp <= 0) this.destroyTower(tw, by);
  }

  destroyTower(tw: Tower, by: SimHero[]) {
    tw.alive = false; tw.hp = 0;
    if (tw.def.tier === 3 && this.dbg.firstT3 === undefined) this.dbg.firstT3 = this.t / 60;
    if (tw.def.tier === 2 && this.dbg.firstT2 === undefined) this.dbg.firstT2 = this.t / 60;
    const side = otherSide(tw.def.side);
    const tm = this.teams[side];
    tm.stats.towers++;
    if (this.firstTowerAt < 0) this.firstTowerAt = this.t;
    if (this.t <= 20 * 60) this.towersBy20++;
    // Team gold for towers (O5 value): T1 ~ 1.1k team, T2 1.4k, T3 1.7k, T4 1.8k.
    const teamGold = [0, 1100, 1400, 1700, 1800][tw.def.tier];
    for (const h of tm.heroes) if (h.alive || true) this.gain(h, teamGold / 5, 0);
    const laneName = tw.def.lane === 'base' ? 'base' : tw.def.lane;
    this.event('tower', side, `${this.teamName(side)} destroy the ${this.teamName(tw.def.side)} ${laneName === 'base' ? 'T4' : `${laneName} T${tw.def.tier}`} tower`, tw.def.pos);
    // T4s and Obelisk.
  }

  // ---------------------------------------------------------------------------------------------
  // Objectives: Behemoth, Shardkeepers, timers

  objectiveTimers() {
    const t = this.t;
    if (!this.behemoth.alive && t >= this.behemoth.respawnAt) {
      this.behemoth.alive = true;
    }
    for (const s of ['dawn', 'dusk'] as Side[]) {
      const sk = this.shardkeeper[s];
      if (!sk.alive && t >= sk.respawnAt) sk.alive = true;
    }
  }

  behemothPit(): Pt { return Math.floor(this.t / 300) % 2 === 0 ? BEHEMOTH_PITS[0] : BEHEMOTH_PITS[1]; }
  behemothHp(): number { return K.behemothHpBase + K.behemothHpPerMin * minute(this.t); }

  // ---------------------------------------------------------------------------------------------
  // Team AI: plans (push, smoke, Behemoth, Shardkeeper, defend, high ground, group)

  teamBrain(side: Side) {
    const tm = this.teams[side];
    const t = this.t, m = minute(t);

    if (tm.plan) {
      if (t > tm.plan.until || tm.plan.members.every((i) => !this.heroes[i].alive)) this.endPlan(tm.plan);
      else return;
    }
    const enemyTeam = this.teams[otherSide(side)];
    const alive = tm.heroes.filter((h) => h.alive);
    const enemyAlive = enemyTeam.heroes.filter((h) => h.alive).length;
    if (alive.length < 2) return;
    const style = PLAYSTYLE_BY_ID[tm.strategy.playstyle];
    const mods = style.mods;
    const g = this.nwGapShare(side);
    const ratio = this.teamPowerEstimate(side) / this.teamPowerEstimate(otherSide(side));
    const advantage = alive.length - enemyAlive;
    const inPeak = m >= style.peak[0] && m <= style.peak[1] ? 1.25 : 0.9;
    const objPri = 0.6 + 0.4 * tm.strategy.objectives;
    const decision = alive.reduce((s, h) => s + af(h.player.attrs.decisionMaking), 0) / alive.length;
    const shotcall = 1 + 0.15 * tm.leadership;
    const opts: { kind: PlanKind; w: number; build: () => Plan | null }[] = [];

    // Defend a tower under push (O3): defend if not outnumbered/outscaled, else concede.
    const threatened = this.threatenedTower(side);
    if (threatened) {
      const tier = threatened.def.tier;
      const want = (tier >= 3 ? 3 : 1) * (ratio > 0.8 ? 1 : 0.25) * (advantage >= 0 ? 1 : 0.4);
      opts.push({ kind: 'defend', w: want * 3, build: () => this.makePlan(side, 'defend', threatened.def.pos, this.pickMembers(side, tier >= 3 ? 5 : 3, threatened.def.pos), 60, { towerIdx: threatened.idx }) });
    }
    // Late game grouping (P3, groupedShare 0.55 / 0.9 after 60).
    if (m >= 25) {
      const grouped = m >= 60 ? 0.9 : 0.55;
      opts.push({ kind: 'push', w: grouped * 2.2 * mods.group * mods.push * (0.7 + 0.6 * clamp(ratio - 0.6, 0, 1)) * shotcall, build: () => this.buildPush(side, true) });
    }
    // After a won fight: push/objective in 55-70% of cases (O4).
    if (t - tm.lastFightWonAt < 25 && m >= 8 && advantage >= 0) {
      opts.push({ kind: 'push', w: 4.5 * mods.push, build: () => this.buildPush(side, m >= 18) });
      if (this.behemoth.alive && m >= 14) opts.push({ kind: 'behemoth', w: 3.5 * objPri * mods.objective * (advantage >= 2 ? 2 : 1), build: () => this.makePlan(side, 'behemoth', this.behemothPit(), this.pickMembers(side, 5, this.behemothPit()), 75) });
    }
    // Mid-game pushes (O1/O2): groups of 2-4 take outer towers; deathball groups more.
    if (m >= 7 && m < 25) {
      const p = (m < 12 ? K.earlyPush : 1.4) * mods.push * mods.group * (0.6 + 0.8 * clamp(0.5 + g * 3, 0, 1.2)) * inPeak;
      opts.push({ kind: 'push', w: p, build: () => this.buildPush(side, false) });
    }
    // Smoke ganks (F1: ~1-2 laning, 3-5 mid, 2-3 late per team).
    const smokeRate = (m < 12 ? 0.11 : m < 25 ? 0.26 : 0.14) * K.smokeWeight;
    if (m >= 4) opts.push({ kind: 'smoke', w: smokeRate * mods.smoke * (1 + 0.2 * (tm.strategy.aggression - 1)) * (g < -0.1 ? 1.3 : 1), build: () => this.buildSmoke(side) });
    // Behemoth (O10/O11): tempo ~16-21, standard ~21-25, farming 24-30+.
    if (this.behemoth.alive && m >= 15) {
      const lean = tm.draft.earlyPower >= 2 || mods.objective > 1.1 ? 1.4 : tm.strategy.playstyle === 'scale' ? 0.6 : 1;
      const w = K.behemothWeight * lean * objPri * mods.objective * clamp(0.3 + ratio - 0.8 + advantage * 0.4, 0.05, 3) * (m < 18 ? 0.6 : 1);
      opts.push({ kind: 'behemoth', w, build: () => this.makePlan(side, 'behemoth', this.behemothPit(), this.pickMembers(side, 5, this.behemothPit()), 80) });
    }
    // Shardkeeper (O7/O8): 15:00-18:00, 3-5 heroes. We take our own-side one by default.
    for (const s of ['dawn', 'dusk'] as Side[]) {
      const sk = this.shardkeeper[s];
      if (!sk.alive || m < 15) continue;
      const own = s === side;
      if (!own && this.nwGapShare(side) < 0.1) continue;
      const w = (own ? K.shardWeight : K.shardWeight * 0.3) * objPri * mods.objective * clamp(ratio, 0.4, 2) * (m < 20 ? 1.6 : 1);
      opts.push({ kind: 'shard', w, build: () => this.makePlan(side, 'shard', SHARDKEEPER[s], this.pickMembers(side, own ? 4 : 5, SHARDKEEPER[s]), 70, { victim: s === 'dawn' ? 0 : 1 }) });
    }
    // High ground (F17/F18): needs a lane with its T2 down and either the Heartstone, a big lead or numbers.
    const hgLane = LANES.find((l) => !this.nextTower(otherSide(side), l) || (this.nextTower(otherSide(side), l)!.def.tier === 3));
    if (hgLane && m >= 18) {
      const heartstone = tm.heroes.some((h) => h.heartstoneUntil > t && h.alive);
      const caution = tm.strategy.hgCaution; // 0 committed, 2 patient
      const ready = (heartstone ? 1.6 : 0.5) * (1 + 0.9 * Math.max(0, advantage)) * (g > 0.12 ? 1.5 : g > 0.05 ? 1 : g > -0.05 ? 0.6 : 0.25) * (advantage < 0 ? 0.15 : 1);
      const patience = caution === 2 ? (heartstone || advantage >= 2 ? 0.8 : 0.2) : caution === 0 ? 1.5 : 1;
      // Decision Making: good teams do not force bad high grounds (1.19, F16).
      const judgement = ready < 0.6 ? clamp(0.6 - 0.5 * decision, 0.2, 1) : 1;
      const wonFight = t - tm.lastFightWonAt < 25 ? 2.5 : 1;
      opts.push({ kind: 'highground', w: K.hgWeight * ready * patience * judgement * wonFight * (m > 45 ? 1.5 : 1) * (m > 60 ? 2 : 1), build: () => this.buildHighGround(side, hgLane) });
    }
    // Base pressure once barracks are falling or game is late.
    if (!opts.length) return;
    // "Nothing" option keeps heroes farming.
    const idle = (m < 12 ? 9 : m < 25 ? 4.5 : 2.4) * mods.farm;
    const kinds = [...opts, { kind: 'group' as PlanKind, w: idle, build: () => null }];
    const choice = this.rng.weighted(kinds, kinds.map((o) => o.w));
    const plan = choice.build();
    if (plan) this.startPlan(plan);
  }

  teamPowerEstimate(side: Side): number {
    let p = 0;
    for (const h of this.teams[side].heroes) if (h.alive) p += this.heroPower(h, false);
    return p * this.teams[side].teamMult + 0.01;
  }

  threatenedTower(side: Side): Tower | undefined {
    for (const pl of this.plans) {
      if (pl.side === side || pl.towerIdx === undefined) continue;
      if (pl.kind !== 'push' && pl.kind !== 'highground') continue;
      const tw = this.towers[pl.towerIdx];
      if (tw.alive && pl.arrived) return tw;
    }
    // Creep-only pressure on a T2/T3 also pulls defenders.
    for (const lane of LANES) {
      const tw = this.nextTower(side, lane);
      if (tw && tw.def.tier >= 2 && tw.hp < tw.def.maxHp * 0.6) return tw;
    }
    return undefined;
  }

  pickMembers(side: Side, n: number, target: Pt, exclude: number[] = []): number[] {
    const tm = this.teams[side];
    const m = minute(this.t);
    const style = tm.strategy.playstyle;
    const cands = tm.heroes.filter((h) => h.alive && h.task !== 'fight' && !exclude.includes(h.idx) && h.hp > 0.35);
    // Protect-the-one / farm styles leave pos 1 farming more often; pos 1 joins on objectives (1.12).
    const score = (h: SimHero) => {
      let s = 1000 - dist(h, target);
      if (h.pos === 1 && m < 25) s -= style === 'protect' || style === 'scale' ? 500 : 250;
      if (h.pos === 1 && m >= 25) s -= 120;
      s += 60 * af(h.player.attrs.teamwork);
      return s;
    };
    return cands.sort((a, b) => score(b) - score(a)).slice(0, n).map((h) => h.idx);
  }

  makePlan(side: Side, kind: PlanKind, target: Pt, members: number[], dur: number, extra: Partial<Plan> = {}): Plan | null {
    if (members.length < (kind === 'smoke' ? 2 : kind === 'defend' ? 1 : 2)) return null;
    return { id: this.planSeq++, side, kind, target, members, startedAt: this.t, until: this.t + dur, progress: 0, arrived: false, ...extra };
  }

  buildPush(side: Side, late: boolean): Plan | null {
    const enemy = otherSide(side);
    const tm = this.teams[side];
    // Choose the weakest-defended outer tower, prefer lanes where the front is already up.
    const options: { tw: Tower; w: number }[] = [];
    for (const lane of LANES) {
      const tw = this.nextTower(enemy, lane);
      if (!tw) continue;
      const front = this.lanes[lane].front;
      const closeness = side === 'dawn' ? front - (tw.def.t - 0.25) : (tw.def.t + 0.25) - front;
      const tierPenalty = tw.def.tier === 3 ? 0.15 : tw.def.tier === 2 ? 0.7 : 1;
      options.push({ tw, w: Math.max(0.05, closeness) * tierPenalty });
    }
    if (!options.length) return this.buildHighGround(side, this.rng.pick(LANES));
    const pick = this.rng.weighted(options, options.map((o) => o.w)).tw;
    const n = late ? 5 : this.rng.int(2, 4) + (tm.strategy.playstyle === 'deathball' ? 1 : 0);
    const members = this.pickMembers(side, n, pick.def.pos);
    return this.makePlan(side, 'push', pick.def.pos, members, late ? 90 : 75, { towerIdx: pick.idx });
  }

  buildHighGround(side: Side, lane: LaneId): Plan | null {
    const enemy = otherSide(side);
    const tw = this.nextTower(enemy, lane);
    let target: Pt; let towerIdx: number | undefined; let raxIdx: number | undefined;
    if (tw) { target = tw.def.pos; towerIdx = tw.idx; }
    else {
      const r = this.rax.find((x) => x.alive && x.def.side === enemy && x.def.lane === lane);
      if (r) { target = r.def.pos; raxIdx = r.idx; }
      else {
        const t4 = this.towers.find((x) => x.alive && x.def.side === enemy && x.def.tier === 4);
        if (t4) { target = t4.def.pos; towerIdx = t4.idx; }
        else { target = OBELISK[enemy]; }
      }
    }
    const members = this.pickMembers(side, 5, target);
    if (members.length < 3) return null;
    return this.makePlan(side, 'highground', target, members, 100, { towerIdx, raxIdx });
  }

  buildSmoke(side: Side): Plan | null {
    const enemy = this.teams[otherSide(side)];
    // Isolated enemy heroes (F3): alone, in a farming task.
    const targets = enemy.heroes.filter((e) => e.alive && e.task !== 'fight' && e.task !== 'base' && e.task !== 'dead' &&
      !enemy.heroes.some((o) => o !== e && o.alive && dist(o, e) < 120));
    if (!targets.length) return null;
    const v = this.rng.weighted(targets, targets.map((e) => (e.pos <= 2 ? 1.5 : 1) * (e.task === 'jungle' ? 1.4 : 1)));
    const members = this.pickMembers(side, this.rng.int(3, 4), v);
    const plan = this.makePlan(side, 'smoke', { x: v.x, y: v.y }, members, 55, { victim: v.idx });
    if (plan) {
      this.teams[side].smokesUsed++;
      this.teams[side].stats.smokes++;
      for (const i of plan.members) this.heroes[i].smokedUntil = this.t + 40;
    }
    return plan;
  }

  dbg: Record<string, number> = {};
  bump(k: string, n = 1) { this.dbg[k] = (this.dbg[k] ?? 0) + n; }

  startPlan(plan: Plan) {
    this.bump('start_' + plan.kind);
    this.plans.push(plan);
    this.teams[plan.side].plan = plan;
    for (const i of plan.members) {
      const h = this.heroes[i];
      h.planId = plan.id;
      this.setTask(h, 'plan', jitter(this.rng, plan.target, 18), plan.until - this.t);
    }
    if (plan.kind === 'smoke') this.event('smoke', plan.side, `${this.teamName(plan.side)} smoke up (${plan.members.length} heroes)`, plan.target, plan.members);
    // Behemoth attempts may be contested (O12: 35-50%).
  }

  endPlan(plan: Plan) {
    if (plan.kind === 'behemoth') {
      const alive = plan.members.filter((i) => this.heroes[i].alive && this.heroes[i].planId === plan.id).length;
      this.bump(!this.behemoth.alive ? 'behend_done' : alive === 0 ? 'behend_dead' : this.t >= plan.until ? (plan.arrived ? 'behend_timeout_arr' : 'behend_timeout_walk') : 'behend_other');
    }
    if (plan.kind === 'push') {
      const pe = plan as Plan & { escortEnd?: number };
      const alive = plan.members.filter((i) => this.heroes[i].alive && this.heroes[i].planId === plan.id).length;
      this.bump(`pushend_${pe.escortEnd ? 'esc' : 'noesc'}_${plan.arrived ? 'arr' : 'notarr'}_${alive === 0 ? 'dead' : this.t >= plan.until ? 'timeout' : 'other'}`);
    }
    if (plan.kind === 'highground') {
      const alive = plan.members.filter((i) => this.heroes[i].alive && this.heroes[i].planId === plan.id).length;
      this.bump(alive === 0 ? 'hgend_dead' : this.t >= plan.until ? 'hgend_timeout' : 'hgend_other');
    }
    this.plans = this.plans.filter((p) => p !== plan);
    const tm = this.teams[plan.side];
    if (tm.plan === plan) tm.plan = null;
    for (const i of plan.members) {
      const h = this.heroes[i];
      if (h.planId === plan.id) { h.planId = 0; if (h.task === 'plan') h.taskUntil = this.t; }
    }
  }

  progressPlans() {
    for (const plan of [...this.plans]) {

      const members = plan.members.map((i) => this.heroes[i]).filter((h) => h.alive && h.planId === plan.id);
      if (!members.length) { this.endPlan(plan); continue; }
      // Smoke follows its victim.
      if (plan.kind === 'smoke' && plan.victim !== undefined) {
        const v = this.heroes[plan.victim];
        if (!v.alive) { this.endPlan(plan); continue; }
        plan.target = { x: v.x, y: v.y };
        for (const h of members) if (h.task !== 'fight') h.dest = { x: v.x, y: v.y };
        // Smoke spotted / bumped (F4: 15-25%) handled by encounter detection.
        continue;
      }
      // Pushing follows the creep wave: towers have backdoor protection, so the group clears
      // the enemy wave and walks down the lane with its own creeps before hitting the tower.
      if ((plan.kind === 'push' || plan.kind === 'highground') && plan.towerIdx !== undefined && this.escortWave(plan, members)) continue;
      const near = members.filter((h) => dist(h, plan.target) < 70 && h.task !== 'fight');
      if (!plan.arrived && near.length >= Math.min(2, members.length)) {
        plan.arrived = true;
        this.bump('arrive_' + plan.kind);
        // Time on target, not counting the walk there.
        const stay = plan.kind === 'behemoth' ? 90 : plan.kind === 'shard' ? 60 : plan.kind === 'defend' ? 45 : 50;
        plan.until = Math.max(plan.until, this.t + stay);
      }
      if (!plan.arrived) continue;
      switch (plan.kind) {
        case 'push': case 'highground': case 'defend': this.planSiege(plan, near); break;
        case 'behemoth': this.planBehemoth(plan, near); break;
        case 'shard': this.planShard(plan, near); break;
      }
    }
  }

  /** Returns true while the group is still bringing its wave up to the target tower. */
  escortWave(plan: Plan, members: SimHero[]): boolean {
    const tw = this.towers[plan.towerIdx!];
    if (!tw.alive || tw.def.lane === 'base') return false;
    const lane = tw.def.lane;
    const L = this.lanes[lane];
    const dir = plan.side === 'dawn' ? 1 : -1;
    const gap = (tw.def.t - L.front) * dir; // > 0: our wave has not reached the tower yet
    const p = plan as Plan & { escortEnd?: number; escortTower?: number; escorting?: boolean };
    if (p.escortTower !== plan.towerIdx) { p.escortTower = plan.towerIdx; p.escortEnd = undefined; }
    const release = () => {
      // Wave is at the tower (or we gave up waiting): move onto the tower itself.
      if (p.escorting) for (const h of members) if (h.task === 'plan') h.dest = jitter(this.rng, plan.target, 18);
      p.escorting = false;
      return false;
    };
    if (gap <= 0.05) return release();
    p.escortEnd ??= this.t + 150;
    if (this.t > p.escortEnd) return release();
    p.escorting = true;
    const wavePt = lanePoint(lane, L.front - dir * 0.015);
    const withWave = members.filter((h) => dist(h, wavePt) < 80 && h.task !== 'fight');
    if (withWave.length) L.front += dir * K.escortSpeed * Math.min(1, 0.5 + 0.2 * withWave.length);
    plan.until = Math.max(plan.until, this.t + 20);
    for (const h of members) if (h.task === 'plan') { h.dest = jitter(this.rng, wavePt, 16); h.taskUntil = Math.max(h.taskUntil, plan.until); }
    this.bump('escort_tick');
    return true;
  }

  planSiege(plan: Plan, near: SimHero[]) {
    const enemy = otherSide(plan.side);
    if (plan.kind === 'defend') {
      // Defenders stand at the tower; encounters resolve it. End when attackers leave.
      if (!this.plans.some((p) => p.side === enemy && p.towerIdx === plan.towerIdx)) plan.until = Math.min(plan.until, this.t + 10);
      return;
    }
    // Attack the target structure if no enemy defender standing on it.
    const defenders = this.teams[enemy].heroes.filter((h) => h.alive && h.task !== 'base' && h.task !== 'retreat' && dist(h, plan.target) < 110);
    // Defenders standing on the structure stall the siege until a fight decides it.
    const stall = defenders.length ? (defenders.length >= near.length ? 0 : 0.4) : 1;
    if (!stall) { this.bump('siege_blocked'); return; }
    this.bump('siege_tick');
    const dps = (near.reduce((s, h) => s + this.pushDps(h), 0) + (this.teams[plan.side].warHornUntil > this.t ? 10 : 2)) * stall;
    if (plan.towerIdx !== undefined) {
      const tw = this.towers[plan.towerIdx];
      if (!tw.alive) { this.advanceSiege(plan); return; }
      // Towers are hard to take without creeps: backdoor protection.
      const lane = tw.def.lane;
      // Heroes clear the wave on the way in, pulling the lane front up to the tower.
      if (lane !== 'base') {
        const L = this.lanes[lane];
        L.front += clamp(tw.def.t - L.front, -K.planShove, K.planShove);
      }
      // Without a friendly wave at the tower it takes far less damage (backdoor protection).
      const creeps = lane === 'base' ? 0.7 : Math.abs(this.lanes[lane].front - tw.def.t) < 0.06 ? 1 : K.backdoor;
      // Tower shots wear attackers down.
      for (const h of near) h.hp -= 0.0022 * (tw.def.tier >= 3 ? 1.4 : 1) * (creeps < 1 ? 1.4 : 1);
      this.damageTower(tw, dps * creeps, near);
      if (!tw.alive) this.advanceSiege(plan);
    } else if (plan.raxIdx !== undefined) {
      const r = this.rax[plan.raxIdx];
      if (!r.alive) { this.advanceSiege(plan); return; }
      r.hp -= dps * 0.9;
      for (const h of near) h.hp -= 0.003;
      if (r.hp <= 0) this.destroyRax(r, near);
      if (!r.alive) this.advanceSiege(plan);
    } else {
      // Obelisk
      if (this.towers.some((x) => x.alive && x.def.side === enemy && x.def.tier === 4)) { this.advanceSiege(plan); return; }
      this.obeliskHp[enemy] -= dps;
      if (this.obeliskHp[enemy] <= 0) this.end(plan.side, 'obelisk');
    }
  }

  /** After a structure falls, keep sieging up the chain while it is safe (F17/O14). */
  advanceSiege(plan: Plan) {
    const m = minute(this.t);
    const enemy = otherSide(plan.side);
    const members = plan.members.map((i) => this.heroes[i]).filter((h) => h.alive);
    const enemyAlive = this.teams[enemy].heroes.filter((h) => h.alive).length;
    const healthy = members.filter((h) => h.hp > 0.35).length;
    const heartstone = members.some((h) => h.heartstoneUntil > this.t);
    const keepGoing = (plan.kind === 'highground' || m >= 28) && healthy >= 3 && (healthy - enemyAlive >= 0 || heartstone || this.nwGapShare(plan.side) > 0.15);
    if (!keepGoing) { plan.until = this.t; return; }
    let lane: LaneId | undefined = plan.towerIdx !== undefined && this.towers[plan.towerIdx].def.lane !== 'base' ? (this.towers[plan.towerIdx].def.lane as LaneId) : plan.raxIdx !== undefined ? this.rax[plan.raxIdx].def.lane : undefined;
    const next = this.buildHighGround(plan.side, lane ?? 'mid');
    if (!next) { plan.until = this.t; return; }
    plan.kind = 'highground'; plan.target = next.target; plan.towerIdx = next.towerIdx; plan.raxIdx = next.raxIdx; plan.until = this.t + 60; plan.arrived = false;
    for (const h of members) if (h.task !== 'fight') { h.dest = jitter(this.rng, plan.target, 15); h.planId = plan.id; }
  }

  destroyRax(r: Rax, by: SimHero[]) {
    r.alive = false;
    const side = otherSide(r.def.side);
    this.teams[side].stats.barracks++;
    for (const h of this.teams[side].heroes) this.gain(h, 250, 0);
    this.event('barracks', side, `${this.teamName(side)} take the ${r.def.lane} barracks`, r.def.pos);
    if (this.rax.filter((x) => !x.alive && x.def.side === r.def.side).length === 3) this.event('megacreeps', side, `${this.teamName(side)} have mega creeps`, r.def.pos);
  }

  planBehemoth(plan: Plan, near: SimHero[]) {
    if (!this.behemoth.alive) { plan.until = this.t; return; }
    const dps = near.reduce((s, h) => s + (K.roshBase + 1.4 * h.level + h.nw / 650) * h.prof.rosh, 0);
    plan.progress += dps;
    for (const h of near) h.hp -= 0.0025;
    // Enemy notices (vision on pit, smoke breaks): contest decision (O12).
    if (!(plan as any).contestChecked && plan.progress > 0.15 * this.behemothHp()) {
      (plan as any).contestChecked = true;
      this.maybeContest(plan);
    }
    if (plan.progress >= this.behemothHp()) {
      this.behemoth.alive = false;
      this.behemoth.kills++;
      // Respawn 8-11 min, 1 min faster per kill down to 5 (O questionnaire notes).
      const base = this.rng.range(8, 11) - Math.min(3, this.behemoth.kills - 1);
      this.behemoth.respawnAt = this.t + Math.max(5, base) * 60;
      const tm = this.teams[plan.side];
      tm.stats.behemoths++;
      for (const h of tm.heroes) this.gain(h, 180, 150);
      // Heartstone to pos 1 (75-85%), else pos 2 (O13).
      const pos1 = tm.heroes.find((h) => h.pos === 1 && h.alive);
      const pos2 = tm.heroes.find((h) => h.pos === 2 && h.alive);
      const holder = (pos1 && this.rng.chance(0.8)) || !pos2 ? (pos1 ?? near[0]) : pos2;
      holder.heartstoneUntil = this.t + 300;
      this.event('behemoth', plan.side, `${this.teamName(plan.side)} slay the Behemoth${this.behemoth.kills > 1 ? ` (#${this.behemoth.kills})` : ''}. ${holder.hero.name} takes the Heartstone`, plan.target, [holder.idx]);
      tm.lastFightWonAt = this.t; // triggers a push window (O14: HG within 0-2.5 min)
      plan.until = this.t;
    }
  }

  planShard(plan: Plan, near: SimHero[]) {
    const s: Side = plan.victim === 0 ? 'dawn' : 'dusk';
    const sk = this.shardkeeper[s];
    if (!sk.alive) { plan.until = this.t; return; }
    const dps = near.reduce((acc, h) => acc + (K.roshBase + 1.3 * h.level + h.nw / 700) * h.prof.rosh, 0);
    plan.progress += dps;
    for (const h of near) h.hp -= 0.002;
    if (!(plan as any).contestChecked && plan.progress > 0.2 * (K.shardHp + 60 * minute(this.t))) { (plan as any).contestChecked = true; this.maybeContest(plan, 0.6); }
    if (plan.progress >= K.shardHp + 60 * minute(this.t)) {
      sk.alive = false; sk.kills++; sk.respawnAt = this.t + 10 * 60;
      const tm = this.teams[plan.side];
      tm.stats.shardkeepers++;
      for (const h of tm.heroes) this.gain(h, 120, 100);
      // War Horn: all-lane mega creep surge for a while (O9).
      tm.warHornUntil = this.t + 150;
      // Shard for the hero who benefits most (from the second kill on; first gives the team buff).
      const cand = tm.heroes.filter((h) => !h.shard && h.alive);
      if (cand.length && (sk.kills >= 2 || this.rng.chance(0.6))) this.rng.pick(cand).shard = true;
      this.event('shardkeeper', plan.side, `${this.teamName(plan.side)} take the ${s === plan.side ? 'own-side' : 'enemy'} Shardkeeper and blow the War Horn`, plan.target);
      plan.until = this.t;
    }
  }

  maybeContest(plan: Plan, scale = 1) {
    const enemy = otherSide(plan.side);
    const em = this.teams[enemy];
    // Vision on the pit makes contests likely.
    const seen = this.wards.some((w) => w.side === enemy && dist(w, plan.target) < 160) || em.heroes.some((h) => h.alive && dist(h, plan.target) < 250);
    const ratio = this.teamPowerEstimate(enemy) / this.teamPowerEstimate(plan.side);
    const p = clamp((seen ? 0.65 : 0.3) * scale * (0.4 + ratio * 0.6) * (em.plan ? 0.6 : 1), 0, 0.9);
    if (!this.rng.chance(p)) return;
    if (em.plan) this.endPlan(em.plan);
    const members = this.pickMembers(enemy, 5, plan.target);
    const c = this.makePlan(enemy, 'contest', plan.target, members, 45);
    if (c) this.startPlan(c);
  }

  // ---------------------------------------------------------------------------------------------
  // Encounters and fights (section 8)

  visibleTo(side: Side, p: Pt, smoked = false): boolean {
    if (!smoked && this.wards.some((w) => w.side === side && dist(w, p) < 115)) return true;
    if (!smoked && this.towers.some((t) => t.alive && t.def.side === side && dist(t.def.pos, p) < 95)) return true;
    return this.teams[side].heroes.some((h) => h.alive && dist(h, p) < (smoked ? 45 : 80));
  }

  detectEncounters() {
    const t = this.t, m = minute(t);
    // Opening rune fight.
    const of = (this as any).openingFight;
    if (of && t === of.at) {
      const sides = { dawn: this.teams.dawn.heroes.filter((h) => h.pos >= 4 || h.pos === 2), dusk: this.teams.dusk.heroes.filter((h) => h.pos >= 4 || h.pos === 2) };
      const parts = [...sides.dawn.slice(0, this.rng.int(1, 3)), ...sides.dusk.slice(0, this.rng.int(1, 3))];
      for (const h of parts) { h.x = of.spot.x + this.rng.range(-20, 20); h.y = of.spot.y + this.rng.range(-20, 20); }
      this.startFight(of.spot, parts, null, 'rune');
      this.event('rune', undefined, 'Level-1 fight at the bounty runes', of.spot);
    }
    const dawn = this.teams.dawn.heroes, dusk = this.teams.dusk.heroes;
    for (const a of dawn) {
      for (const b of dusk) {
        if (!a.alive || !b.alive || a.task === 'fight' || b.task === 'fight') continue;
        if (dist(a, b) > K.engageRange) continue;
        // Before ~2:30 lanes are settling: only the rune fight and deliberate ganks produce fights.
        if (t < 150 && a.task !== 'roam' && b.task !== 'roam') continue;
        // Laners in the same lane interact through the lane model, not as fights.
        if (m < 12 && a.task === 'lane' && b.task === 'lane' && a.taskLane === b.taskLane) continue;
        const key = a.idx * 16 + b.idx;
        if ((this.pairCooldown.get(key) ?? 0) > t) continue;
        this.pairCooldown.set(key, t + 18);
        this.engage(a, b);
      }
    }
  }

  /** Decide whether a contact becomes a fight, a pick-off or both sides backing off. */
  engage(a: SimHero, b: SimHero) {
    const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const t = this.t, m = minute(t);
    const sides: Record<Side, SimHero[]> = { dawn: [], dusk: [] };
    for (const h of this.heroes) {
      if (!h.alive || h.task === 'fight') continue;
      const d = dist(h, center);
      if (d < K.fightRadius) sides[h.side].push(h);
      else if (d < K.joinRadius && m >= 4) {
        // Joining from nearby: Decision Making + Teamwork; carries join on triggers (1.12).
        const a2 = h.player.attrs;
        let p = 0.35 + 0.15 * af(a2.teamwork) + 0.1 * af(a2.decisionMaking);
        if (h.pos === 1 && m < 25 && h.task === 'jungle') p -= 0.25;
        if (h.planId) p += 0.3;
        if (this.rng.chance(p)) sides[h.side].push(h);
      }
    }
    if (!sides.dawn.length || !sides.dusk.length) return;
    // Who initiated? A side with a smoke/gank/plan heading in.
    const intent = (s: Side) => sides[s].some((h) => h.smokedUntil > t || h.task === 'roam' || (h.planId && this.plans.find((p) => p.id === h.planId)?.kind !== 'defend'));
    let initiator: Side | null = intent('dawn') && !intent('dusk') ? 'dawn' : intent('dusk') && !intent('dawn') ? 'dusk' : null;
    // Surprise: the initiator was not seen coming (no ward / smoke).
    let surprised: Side | null = null;
    if (initiator) {
      const def = otherSide(initiator);
      const smoked = sides[initiator].some((h) => h.smokedUntil > t);
      const spotted = smoked ? this.rng.chance(K.smokeSpotted) : this.visibleTo(def, sides[initiator][0]) && this.rng.chance(0.85);
      if (!spotted) surprised = def;
    }
    const pd = this.sidePower(sides.dawn, center, 'dawn', surprised === 'dawn');
    const pu = this.sidePower(sides.dusk, center, 'dusk', surprised === 'dusk');
    // Perceived ratio (Decision Making + Game Sense reduce misreads).
    const perceive = (s: Side, mine: number, theirs: number) => {
      const dm = sides[s].reduce((acc, h) => acc + af(h.player.attrs.decisionMaking) + af(h.player.attrs.gameSense), 0) / (2 * sides[s].length);
      return (mine / theirs) * Math.exp(this.rng.normal() * K.misread * (1 - 0.6 * dm));
    };
    const rD = perceive('dawn', pd, pu), rU = perceive('dusk', pu, pd);
    const appetite = (s: Side) => {
      const tm = this.teams[s];
      const styleF = PLAYSTYLE_BY_ID[tm.strategy.playstyle].mods.fight;
      const aggr = sides[s].reduce((acc, h) => acc + af(h.player.attrs.aggression), 0) / sides[s].length;
      // Teamfight style waits for ultimates.
      const ults = sides[s].filter((h) => h.level >= 6 && h.ultReadyAt <= t).length / sides[s].length;
      const tfWait = tm.strategy.playstyle === 'teamfight' ? 0.6 + 0.5 * ults : 1;
      return styleF * (1 + 0.25 * aggr + 0.15 * (tm.strategy.aggression - 1)) * tfWait;
    };
    const wantD = rD * appetite('dawn'), wantU = rU * appetite('dusk');
    let fight = false;
    if (initiator) fight = true;
    else if (wantD > 1.15 || wantU > 1.15) fight = true;
    else fight = this.rng.chance((m < 4 ? 0.12 : 0.25) * (appetite('dawn') + appetite('dusk')) / 2);
    if (!fight) { this.backOff(sides.dawn); this.backOff(sides.dusk); return; }
    // The weaker side may escape before the fight starts.
    const aggressor: Side = initiator ?? (wantD >= wantU ? 'dawn' : 'dusk');
    const def = otherSide(aggressor);
    const defRatio = def === 'dawn' ? rD : rU;
    if (defRatio < 0.85) {
      const dh = sides[def];
      const sense = dh.reduce((acc, h) => acc + af(h.player.attrs.gameSense) * 0.6 + af(h.player.attrs.positioning) * 0.4, 0) / dh.length;
      const esc = dh.reduce((acc, h) => acc + h.prof.escape, 0) / dh.length;
      const seen = this.visibleTo(def, sides[aggressor][0], sides[aggressor].some((h) => h.smokedUntil > t));
      const pEsc = clamp(0.28 + 0.25 * sense + esc + (seen ? 0.2 : 0) - (surprised === def ? 0.25 : 0) - 0.06 * (sides[aggressor].length - dh.length), 0.03, 0.85);
      if (this.rng.chance(pEsc)) {
        for (const h of dh) { h.hp = Math.max(0.2, h.hp - 0.15); this.retreat(h); }
        this.backOff(sides[aggressor]);
        return;
      }
    }
    // Bring joiners to the fight.
    const all = [...sides.dawn, ...sides.dusk];
    this.startFight(center, all, surprised, initiator ? (sides[initiator].some((h) => h.smokedUntil > t) ? 'smoke' : 'gank') : 'skirmish');
  }

  backOff(hs: SimHero[]) {
    for (const h of hs) if (h.task !== 'lane' || minute(this.t) >= 12) { if (!h.planId) h.taskUntil = this.t; }
  }

  retreat(h: SimHero) {
    if (h.planId) { const p = this.plans.find((x) => x.id === h.planId); if (p) p.members = p.members.filter((i) => i !== h.idx); h.planId = 0; }
    // Fall back to heal; healthy heroes stop at a safe tower that is not under siege.
    const sieged = new Set(this.plans.filter((p) => p.side !== h.side && p.towerIdx !== undefined).map((p) => p.towerIdx));
    const safe = this.towers.filter((t) => t.alive && t.def.side === h.side && !sieged.has(t.idx) && dist(t.def.pos, FOUNTAIN[h.side]) < dist(h, FOUNTAIN[h.side]) - 60)
      .sort((a, b) => dist(a.def.pos, h) - dist(b.def.pos, h))[0];
    if (h.hp < 0.55 || !safe) this.setTask(h, 'base', FOUNTAIN[h.side], 999);
    else this.setTask(h, 'retreat', safe.def.pos, 20);
  }

  /** Fight power of a side at a location (F7 weights: NW/items 22, numbers 16, initiation 14,
   *  positioning 12, ultimates 12, teamfight strength 10, levels 8, vision 6). */
  sidePower(hs: SimHero[], at: Pt, side: Side, surprised: boolean): number {
    const t = this.t, m = minute(t);
    let p = 0;
    for (const h of hs) p += this.heroPower(h, true);
    const tm = this.teams[side];
    // Initiation quality: the best initiator's skill (3.11/3.12).
    const init = Math.max(...hs.map((h) => h.prof.init * (1 + 0.6 * af(h.player.attrs.initiation)) * (h.level >= 6 && h.ultReadyAt <= t ? 1 : 0.6)), 0);
    // Ultimates available.
    const ults = hs.filter((h) => h.level >= 6 && h.ultReadyAt <= t).length / hs.length;
    const tfAvg = hs.reduce((s, h) => s + h.prof.teamfight, 0) / hs.length;
    const posAvg = hs.reduce((s, h) => s + af(h.player.attrs.positioning), 0) / hs.length;
    const vision = this.wards.filter((w) => w.side === side && dist(w, at) < 200).length;
    let mult = tm.teamMult;
    mult *= 1 + K.initWeight * (init - 0.6);
    mult *= 1 + K.ultWeight * (m >= 7 ? ults - 0.6 : 0);
    mult *= 1 + K.tfWeight * (tfAvg - 1.1) * (hs.length >= 4 ? 1 : 0.4);
    mult *= 1 + K.posWeight * posAvg;
    mult *= 1 + K.visionWeight * Math.min(2, vision);
    // Structures: defenders near own towers, high ground (F18: HG must be a real factor).
    const ownTower = this.towers.find((tw) => tw.alive && tw.def.side === side && dist(tw.def.pos, at) < 110);
    if (ownTower) mult *= ownTower.def.tier >= 3 ? K.hgDefense : 1 + 0.08 * ownTower.def.tier;
    else if (dist(at, OBELISK[side]) < 220) mult *= K.hgDefense;
    if (surprised) mult *= K.surprise;
    // Clutch moments use Composure (Behemoth pit, high ground, late fights).
    const clutch = dist(at, this.behemothPit()) < 120 || ownTower?.def.tier === 3 || m >= 35 || hs.some((h) => h.heartstoneUntil > t);
    if (clutch) mult *= 1 + K.composureWeight * (hs.reduce((s, h) => s + af(h.player.attrs.composure), 0) / hs.length);
    return p * mult;
  }

  heroPower(h: SimHero, inFight: boolean): number {
    const t = this.t, m = minute(t);
    const a = h.player.attrs;
    let p = (1 + K.levelWeight * h.level) * Math.pow(h.nw + 1200, K.nwExp) / 120;
    p *= heroCurve(h.hero, m) * h.heroMod * (1 - K.counterWeight * h.counter);
    p *= 1 + K.skillWeight * h.fightSkill + K.formWeight * h.form;
    // Concentration matters as games drag on (long games).
    if (m > 38) p *= 1 + 0.05 * af(a.concentration) * Math.min(1, (m - 38) / 20);
    // Resilience when behind.
    if (this.nwGapShare(h.side) < -0.12) p *= 1 + 0.05 * af(a.resilience);
    if (h.heartstoneUntil > t) p *= 1.1;
    if (h.shard) p *= 1.03;
    if (inFight) p *= 0.4 + 0.6 * h.hp;
    return p;
  }

  startFight(at: Pt, members: SimHero[], surprised: Side | null, kind: string) {
    const t = this.t;
    const dawn = members.filter((h) => h.side === 'dawn'), dusk = members.filter((h) => h.side === 'dusk');
    if (!dawn.length || !dusk.length) return;
    const big = dawn.length >= 3 && dusk.length >= 3;
    const dur = big ? this.rng.int(20, 42) : this.rng.int(8, 18);
    for (const h of members) {
      h.task = 'fight';
      h.dest = jitter(this.rng, at, big ? 22 : 10);
      h.taskUntil = t + dur;
    }
    // Resolve at the end, using power at the start (+ luck).
    const pd = this.sidePower(dawn, at, 'dawn', surprised === 'dawn');
    const pu = this.sidePower(dusk, at, 'dusk', surprised === 'dusk');
    const luckD = Math.exp(this.rng.normal() * K.luck), luckU = Math.exp(this.rng.normal() * K.luck);
    // Moment of brilliance (F12): ~1-2 per game across both teams, big fights only.
    let swing = 1;
    if (big && this.rng.chance(K.brilliance)) {
      const s: Side = this.rng.chance(0.5) ? 'dawn' : 'dusk';
      const hs = s === 'dawn' ? dawn : dusk;
      const star = hs.reduce((a, b) => (af(b.player.attrs.mechanics) + af(b.player.attrs.flair) * 0.5 > af(a.player.attrs.mechanics) + af(a.player.attrs.flair) * 0.5 ? b : a));
      swing = s === 'dawn' ? 1.45 : 1 / 1.45;
      (this as any).brilliance = star;
    }
    const PD = pd * luckD * swing, PU = pu * luckU;
    const pDawn = PD ** K.fightK / (PD ** K.fightK + PU ** K.fightK);
    const dawnWins = this.rng.chance(pDawn);
    const star = (this as any).brilliance as SimHero | undefined;
    (this as any).brilliance = undefined;
    this.bump(big ? 'fight_big' : 'fight_small');
    this.fights.push({
      x: at.x, y: at.y, endsAt: t + dur, members: members.map((h) => h.idx), big,
      result: () => this.finishFight(dawn, dusk, dawnWins ? 'dawn' : 'dusk', Math.abs(pDawn - 0.5) * 2, kind, at, star),
    });
  }

  resolveFights() {
    for (const f of [...this.fights]) {
      if (this.t < f.endsAt) continue;
      this.fights = this.fights.filter((x) => x !== f);
      f.result();
    }
  }

  finishFight(dawn: SimHero[], dusk: SimHero[], winner: Side, margin: number, kind: string, at: Pt, star?: SimHero) {
    const t = this.t;
    const W = winner === 'dawn' ? dawn : dusk;
    const L = winner === 'dawn' ? dusk : dawn;
    const Wl = W.filter((h) => h.alive), Ll = L.filter((h) => h.alive);
    const big = W.length >= 3 && L.length >= 3;
    let lDeaths: number, wDeaths: number;
    if (!big) {
      lDeaths = Ll.length ? 1 + (Ll.length > 1 && this.rng.chance(0.25 + 0.4 * margin) ? 1 : 0) : 0;
      wDeaths = Wl.length > 1 && this.rng.chance(0.2 - 0.12 * margin) ? 1 : 0;
      // Some small fights end with no kill (burned spells and TP: 9a 25-30%).
      if (this.rng.chance(K.smallNoKill - 0.15 * margin)) { lDeaths = 0; wDeaths = 0; }
    } else {
      // F9 spread: ~25% wipe, ~50% decisive (2-3 vs 0-1), ~25% even trade.
      lDeaths = clamp(Math.round(Ll.length * (0.3 + 0.55 * margin + this.rng.normal() * 0.18)), 1, Ll.length);
      wDeaths = clamp(Math.round(Wl.length * (0.22 - 0.2 * margin + this.rng.normal() * 0.14)), 0, Math.max(0, Math.min(Wl.length - 1, lDeaths)));
    }
    const victimsL = this.pickVictims(Ll, lDeaths);
    const victimsW = this.pickVictims(Wl, wDeaths);
    const killersW = Wl.filter((h) => !victimsW.includes(h));
    const killersL = Ll.filter((h) => !victimsL.includes(h));
    for (const v of victimsW) if (killersL.length || Ll.length) this.killHero(v, this.pickKiller(killersL.length ? killersL : Ll), killersL);
    for (const v of victimsL) if (killersW.length) this.killHero(v, this.pickKiller(killersW), killersW);
    // Damage and healing for the scoreboard.
    for (const h of [...W, ...L]) {
      h.stats.heroDamage += this.heroPower(h, false) * (big ? 100 : 44) * this.rng.range(0.7, 1.3) * (h.pos <= 2 ? 1.2 : h.pos >= 4 ? 0.7 : 1);
      if (h.prof.save > 0 || has(h.hero, 'SUS')) h.stats.healing += (big ? 900 : 300) * this.rng.range(0.4, 1.2) * (h.prof.save > 0 ? 1 : 0.3);
      if (h.level >= 6) h.ultReadyAt = t + this.rng.int(60, 110);
      h.hp = clamp(h.hp - (W.includes(h) ? this.rng.range(0.05, 0.3) * (1 - 0.5 * margin) : this.rng.range(0.3, 0.7)), 0.08, 1);
    }
    const tmW = this.teams[winner], tmL = this.teams[otherSide(winner)];
    if (tmW.plan?.kind === 'highground' && W.some((h) => h.planId === tmW.plan!.id)) this.bump('hgfight_att_win');
    if (tmL.plan?.kind === 'highground' && L.some((h) => h.planId === tmL.plan!.id)) this.bump('hgfight_att_loss');
    if (tmW.plan?.kind === 'push' && W.some((h) => h.planId === tmW.plan!.id)) this.bump('pushfight_att_win');
    if (tmL.plan?.kind === 'push' && L.some((h) => h.planId === tmL.plan!.id)) this.bump('pushfight_att_loss');
    if (lDeaths + wDeaths > 0 || big) {
      tmW.stats.fightsWon++; tmL.stats.fightsLost++;
      tmW.lastFightWonAt = t; tmL.lastFightLostAt = t;
    }
    // Aftermath: losers retreat; winners free to push (team brain checks lastFightWonAt).
    for (const h of Ll) if (h.alive) this.retreat(h);
    for (const h of Wl) if (h.alive) { h.task = h.planId ? 'plan' : 'roam'; h.taskUntil = h.planId ? h.taskUntil : t; if (h.planId) { const p = this.plans.find((x) => x.id === h.planId); if (p) h.dest = jitter(this.rng, p.target, 15); } }
    // If the losing side's plan was a smoke/high ground, it is over.
    if (tmL.plan && (tmL.plan.kind === 'smoke' || tmL.plan.kind === 'highground' || tmL.plan.kind === 'behemoth' || tmL.plan.kind === 'contest' || tmL.plan.kind === 'shard')) {
      if (tmL.plan.kind === 'highground') this.event('highground', tmL.side, `${this.teamName(tmL.side)}'s high-ground push is held off`, at);
      this.endPlan(tmL.plan);
    }
    if (tmW.plan && tmW.plan.kind === 'smoke') this.endPlan(tmW.plan);
    if (tmW.plan && tmW.plan.kind === 'contest') this.endPlan(tmW.plan);
    if (big || lDeaths + wDeaths >= 3) {
      const wName = this.teamName(winner);
      const desc = lDeaths >= 4 && wDeaths <= 1 ? 'wipe' : lDeaths - wDeaths >= 2 ? 'win a decisive fight' : 'edge a scrappy trade';
      this.event('fight', winner, `${wName} ${desc === 'wipe' ? `win the teamfight and wipe ${this.teamName(otherSide(winner))}` : desc} (${lDeaths} for ${wDeaths})`, at, [...W, ...L].map((h) => h.idx));
    }
    // Convert a won fight straight into an objective (O4: 55-70%, higher with numbers up).
    if (lDeaths - wDeaths >= 2 && minute(this.t) >= 10) this.exploit(winner, lDeaths - wDeaths);
    if (star && (lDeaths >= 2)) this.event('fight', star.side, `${star.player.tag} (${star.hero.name}) lands a game-changing play`, at, [star.idx]);
  }

  exploit(side: Side, margin: number) {
    const tm = this.teams[side];
    const m = minute(this.t);
    if (tm.plan && (tm.plan.kind === 'highground' || tm.plan.kind === 'behemoth')) return;
    const decision = tm.heroes.reduce((acc, h) => acc + af(h.player.attrs.decisionMaking), 0) / 5;
    if (!this.rng.chance(clamp(K.exploitBase + 0.05 * margin + 0.12 * decision + 0.1 * tm.leadership, 0.2, 0.92))) return;
    if (tm.plan) this.endPlan(tm.plan);
    const enemy = otherSide(side);
    const hgLane = LANES.find((l) => !this.nextTower(enemy, l) || this.nextTower(enemy, l)!.def.tier === 3);
    let plan: Plan | null = null;
    const behemothOk = this.behemoth.alive && m >= 14 && !tm.heroes.some((h) => h.heartstoneUntil > this.t);
    if (hgLane && m >= 20 && margin >= 2 && this.rng.chance(0.7)) plan = this.buildHighGround(side, hgLane);
    else if (behemothOk && this.rng.chance(0.45 * (0.6 + 0.4 * tm.strategy.objectives))) plan = this.makePlan(side, 'behemoth', this.behemothPit(), this.pickMembers(side, 5, this.behemothPit()), 75);
    if (!plan) plan = this.buildPush(side, m >= 20);
    if (plan) this.startPlan(plan);
  }

  pickVictims(hs: SimHero[], n: number): SimHero[] {
    const pool = [...hs];
    const out: SimHero[] = [];
    while (out.length < n && pool.length) {
      const v = this.rng.weighted(pool, pool.map((h) => [0.72, 0.95, 1.15, 1.35, 1.45][h.pos - 1] * (1.2 - 0.45 * af(h.player.attrs.positioning)) * (1.3 - h.hp * 0.6) / (1 + 0.15 * h.prof.escape + 0.1 * h.prof.tank)));
      out.push(v); pool.splice(pool.indexOf(v), 1);
    }
    return out;
  }

  pickKiller(hs: SimHero[]): SimHero {
    return this.rng.weighted(hs, hs.map((h) => (h.pos <= 2 ? 1.6 : h.pos === 3 ? 1.2 : 0.8) * this.heroPower(h, false)));
  }

  killHero(v: SimHero, killer: SimHero, assisters: SimHero[]) {
    const t = this.t, m = minute(t);
    if (!v.alive) return;
    // Heartstone: revive in place instead of dying.
    if (v.heartstoneUntil > t) {
      v.heartstoneUntil = 0; v.hp = 1;
      this.event('kill', killer.side, `${killer.hero.name} kills ${v.hero.name}, but the Heartstone brings ${v.hero.name} back`, v, [killer.idx, v.idx]);
      return;
    }
    v.alive = false; v.task = 'dead'; v.streak = 0; v.lastDeathAt = t;
    if (v.planId) { const p = this.plans.find((x) => x.id === v.planId); if (p) p.members = p.members.filter((i) => i !== v.idx); v.planId = 0; }
    v.stats.deaths++;
    const respawn = 6 + 3.2 * v.level + (m > 50 ? 8 : 0);
    v.respawnAt = t + respawn;
    // Death gold loss.
    v.nw = Math.max(0, v.nw - Math.min(v.nw * 0.04, 25 * v.level));
    // Bounty, assist gold and catch-up gold.
    const kTeam = this.teams[killer.side];
    killer.stats.kills++;
    killer.streak++;
    const streakBonus = v.streak >= 3 ? Math.min(600, 60 * (v.streak - 2)) : 0;
    const gapBonus = Math.max(0, -this.nwGapShare(killer.side)) * K.catchUp;
    this.gain(killer, 110 + 7 * v.level + streakBonus + gapBonus * 0.4, 0);
    const helpers = assisters.filter((h) => h.alive && h !== killer && dist(h, v) < 250);
    for (const a of helpers) { a.stats.assists++; this.gain(a, (60 + v.nw * 0.025 + gapBonus * 0.6) / Math.max(1, helpers.length), 0); }
    const xp = (K.killXpBase + K.killXpLevel * v.level) / (1 + helpers.length);
    this.gain(killer, 0, xp);
    for (const a of helpers) this.gain(a, 0, xp);
    kTeam.kills++;
    kTeam.stats.kills++;
    if (this.firstBloodAt < 0) {
      this.firstBloodAt = t;
      this.gain(killer, 150, 0);
      this.event('firstblood', killer.side, `First blood! ${killer.player.tag} (${killer.hero.name}) kills ${v.player.tag} (${v.hero.name})`, v, [killer.idx, v.idx]);
    } else {
      this.event('kill', killer.side, `${killer.player.tag} (${killer.hero.name}) kills ${v.player.tag} (${v.hero.name})`, v, [killer.idx, v.idx]);
    }
    // Buyback (1.17, 2.19, 4.15): when a big objective or the base is at stake.
    this.considerBuyback(v);
  }

  considerBuyback(v: SimHero) {
    const t = this.t, m = minute(t);
    if (m < 22 || v.buybackReadyAt > t) return;
    const cost = 200 + v.nw / 13;
    if (v.nw < cost * 2.5) return;
    const enemyPlan = this.teams[otherSide(v.side)].plan;
    const baseThreat = enemyPlan && (enemyPlan.kind === 'highground' || (enemyPlan.kind === 'push' && enemyPlan.towerIdx !== undefined && this.towers[enemyPlan.towerIdx].def.tier >= 3));
    const rosh = enemyPlan?.kind === 'behemoth';
    const longRespawn = v.respawnAt - t > 40;
    if (!longRespawn) return;
    let p = baseThreat ? 0.4 : rosh ? 0.15 : m > 40 ? 0.03 : 0.01;
    p *= 0.8 + 0.4 * af(v.player.attrs.decisionMaking) * (baseThreat ? 1 : -1) + (v.pos <= 2 ? 0.1 : -0.1);
    if (!this.rng.chance(clamp(p, 0, 0.95))) return;
    v.nw -= cost;
    v.buybackReadyAt = t + 480;
    v.stats.buybacks++;
    v.respawnAt = t + 1;
    this.event('buyback', v.side, `${v.player.tag} buys back on ${v.hero.name}`, FOUNTAIN[v.side], [v.idx]);
  }

  // ---------------------------------------------------------------------------------------------
  // Vision

  updateWards() {
    const t = this.t;
    for (const s of ['dawn', 'dusk'] as Side[]) {
      const tm = this.teams[s];
      // Shop stock: start with 2, +1 every 135 s, max 4 (the timer only runs while below max).
      if (tm.obsStock >= K.obsMax) tm.obsNextAt = t + K.obsRestock;
      else if (t >= tm.obsNextAt) { tm.obsStock++; tm.obsNextAt = t + K.obsRestock; }
    }
    // Place wards when a support arrives at a ward spot.
    for (const h of this.heroes) {
      if (!h.alive || h.task !== 'ward' || dist(h, h.dest) > 6) continue;
      const tm = this.teams[h.side];
      if (tm.obsStock > 0) {
        tm.obsStock--;
        const q = af(h.player.attrs.vision);
        this.wards.push({ side: h.side, x: h.x, y: h.y, until: t + K.obsDuration, deep: !!(h as any).wardDeep });
        h.stats.obsPlaced++;
      }
      h.stats.sentriesPlaced += this.rng.chance(0.7 + 0.2 * af(h.player.attrs.vision)) ? 1 : 0;
      h.taskUntil = t;
      h.task = 'roam';
    }
    this.wards = this.wards.filter((w) => w.until > t);
    // Dewarding (O18: 45-60% of observers are eventually dewarded, mostly by pos 5/4).
    if (t % 15 === 0) {
      for (const w of [...this.wards]) {
        const hunters = this.teams[otherSide(w.side)].heroes.filter((h) => h.alive && dist(h, w) < 130);
        if (!hunters.length) continue;
        const best = hunters.reduce((a, b) => (af(b.player.attrs.vision) * (b.pos >= 4 ? 1.3 : 0.6) > af(a.player.attrs.vision) * (a.pos >= 4 ? 1.3 : 0.6) ? b : a));
        const p = (best.pos >= 4 ? 0.3 : 0.1) * (1 + 0.6 * af(best.player.attrs.vision)) * (w.deep ? 1.4 : 1);
        if (this.rng.chance(p)) { this.wards = this.wards.filter((x) => x !== w); best.stats.wardsKilled++; this.gain(best, K.dewardGold + K.dewardGoldPerMin * minute(t), K.dewardXp + K.dewardXpPerMin * minute(t)); }
      }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Minute tick: graph, GG rule

  minuteTick() {
    const m = minute(this.t);
    const nwD = this.teamNw('dawn'), nwU = this.teamNw('dusk');
    this.teams.dawn.nwHistory.push(nwD); this.teams.dusk.nwHistory.push(nwU);
    this.graph.push({ t: this.t, nwDawn: Math.round(nwD), nwDusk: Math.round(nwU), xpDawn: Math.round(this.teamXp('dawn')), xpDusk: Math.round(this.teamXp('dusk')) });
    if (m === 10) {
      for (const lane of LANES) {
        const d = this.lanes[lane].dom;
        const res = Math.abs(d) < 0.15 ? 'Even' : d > 0 ? (d > 0.45 ? 'Dawn stomp' : 'Dawn win') : (d < -0.45 ? 'Dusk stomp' : 'Dusk win');
        this.teams.dawn.stats.laneResults[lane] = res; this.teams.dusk.stats.laneResults[lane] = res;
        this.event('lane', d >= 0 ? 'dawn' : 'dusk', `Laning phase over: ${lane} lane ${res.toLowerCase()}`);
      }
    }
    if (m >= 15) this.ggCheck();
  }

  /** GG rule draft approved by James (movement-model.json "gg"): only shortens a decided game. */
  ggCheck() {
    for (const side of ['dawn', 'dusk'] as Side[]) {
      const tm = this.teams[side], en = this.teams[otherSide(side)];
      const mine = tm.nwHistory[tm.nwHistory.length - 1], theirs = en.nwHistory[en.nwHistory.length - 1];
      const gap = theirs - mine;
      const share = gap / theirs;
      if (share < K.ggShare) continue;
      // Not shrinking over the last 5 minutes.
      const n = tm.nwHistory.length;
      if (n < 6) continue;
      const gap5 = en.nwHistory[n - 6] - tm.nwHistory[n - 6];
      if (gap < gap5 * 0.95) continue;
      // Confined to base: lost at least one T3 or most outer towers.
      const lostT3 = this.towers.filter((t) => !t.alive && t.def.side === side && t.def.tier === 3).length;
      const lostOuter = this.towers.filter((t) => !t.alive && t.def.side === side && t.def.tier <= 2).length;
      if (lostT3 < 1 && !(lostOuter >= 6 && share >= K.ggShare + 0.1)) continue;
      // Scaling lineups turtle instead.
      const scaling = tm.lineup.heroes.filter((h) => h.scaling === 'L').length;
      if (scaling >= 2 && share < K.ggShare + 0.12) continue;
      if (!this.rng.chance(0.25)) continue;
      this.event('gg', side, `${this.teamName(side)} type GG`);
      this.end(otherSide(side), 'gg');
      return;
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Helpers

  teamNw(side: Side) { return this.teams[side].heroes.reduce((s, h) => s + h.nw, 0); }
  teamXp(side: Side) { return this.teams[side].heroes.reduce((s, h) => s + h.xp, 0); }
  nwGapShare(side: Side) { const a = this.teamNw(side), b = this.teamNw(otherSide(side)); return (a - b) / Math.max(a, b); }
  teamName(side: Side) { return this.teams[side].lineup.team.short; }

  event(type: EventType, side: Side | undefined, text: string, at?: Pt, heroes?: number[]) {
    this.events.push({ t: this.t, type, side, text, x: at?.x, y: at?.y, heroes });
  }

  end(winner: Side, reason: 'obelisk' | 'gg') {
    if (this.winner) return;
    this.winner = winner;
    this.endReason = reason;
    if (reason === 'obelisk') this.event('end', winner, `${this.teamName(winner)} destroy the Obelisk!`, OBELISK[otherSide(winner)]);
    else this.event('end', winner, `${this.teamName(winner)} win`);
  }

  recordFrame() {
    let towers = 0, rax = 0;
    this.towers.forEach((t, i) => { if (t.alive) towers |= 1 << i; });
    // 22 towers fit in a 32-bit int
    this.rax.forEach((r, i) => { if (r.alive) rax |= 1 << i; });
    const heartstone = this.heroes.find((h) => h.heartstoneUntil > this.t && h.alive);
    this.frames.push({
      t: this.t,
      x: this.heroes.map((h) => Math.round(h.x)), y: this.heroes.map((h) => Math.round(h.y)),
      alive: this.heroes.map((h) => h.alive), task: this.heroes.map((h) => h.task),
      towers, rax, kills: [this.teams.dawn.kills, this.teams.dusk.kills], nw: [Math.round(this.teamNw('dawn')), Math.round(this.teamNw('dusk'))],
      fights: this.fights.map((f) => ({ x: f.x, y: f.y, r: f.big ? 45 : 25 })),
      wards: this.wards.map((w) => ({ x: w.x, y: w.y, side: w.side })),
      behemothAlive: this.behemoth.alive, heartstone: heartstone ? heartstone.idx : -1,
      lanes: LANES.map((l) => this.lanes[l].front),
      smoked: this.heroes.map((h) => h.smokedUntil > this.t),
      lvl: this.heroes.map((h) => h.level),
      hnw: this.heroes.map((h) => Math.round(h.nw)),
      lh: this.heroes.map((h) => Math.floor(h.stats.lastHits)),
      dn: this.heroes.map((h) => Math.floor(h.stats.denies)),
    });
  }

  result(): MatchResult {
    const dur = this.t;
    const mins = Math.max(1, dur / 60);
    for (const h of this.heroes) {
      const s = h.stats;
      s.netWorth = Math.round(h.nw); s.level = h.level;
      s.gpm = Math.round((h.earned + 600) / mins); s.xpm = Math.round(h.xp / mins);
      s.lastHits = Math.round(s.lastHits); s.denies = Math.round(s.denies);
      s.heroDamage = Math.round(s.heroDamage); s.towerDamage = Math.round(s.towerDamage); s.healing = Math.round(s.healing);
    }
    // FM-style match ratings 1-10 relative to position expectations.
    for (const h of this.heroes) {
      const s = h.stats;
      const won = h.side === this.winner;
      const kda = (s.kills + s.assists * 0.6) / Math.max(1, s.deaths);
      const expectedGpm = [660, 615, 505, 345, 290][h.pos - 1];
      let r = 6.4 + (won ? 0.5 : -0.4) + clamp((kda - 2) * 0.35, -1.2, 1.4) + clamp((s.gpm - expectedGpm) / expectedGpm * 2.2, -1, 1.2);
      if (h.pos >= 4) r += clamp((s.obsPlaced + s.wardsKilled) / mins * 1.5 - 0.6, -0.4, 0.6);
      s.rating = Math.round(clamp(r, 3, 10) * 10) / 10;
    }
    for (const s of ['dawn', 'dusk'] as Side[]) { this.teams[s].stats.netWorth = Math.round(this.teamNw(s)); this.teams[s].stats.xp = Math.round(this.teamXp(s)); }
    return {
      seed: this.input.seed,
      winner: this.winner!, duration: dur, endReason: this.endReason,
      frames: this.frames, events: this.events, heroes: this.heroes.map((h) => h.stats),
      teams: { dawn: this.teams.dawn.stats, dusk: this.teams.dusk.stats },
      graph: this.graph,
      draft: { dawn: { ...this.teams.dawn.draft, counterNotes: (this.teams.dawn as any).counterNotes }, dusk: { ...this.teams.dusk.draft, counterNotes: (this.teams.dusk as any).counterNotes } },
      firstBloodAt: this.firstBloodAt, firstTowerAt: this.firstTowerAt, towersBy20: this.towersBy20,
      buybacks: this.heroes.reduce((s, h) => s + h.stats.buybacks, 0),
      edges: { dawn: this.teams.dawn.edge, dusk: this.teams.dusk.edge },
      debug: this.dbg,
    };
  }
}

function jitter(rng: Rng, p: Pt, r: number): Pt { return { x: p.x + rng.range(-r, r), y: p.y + rng.range(-r, r) }; }

export { fmt as formatClock, mirror };
