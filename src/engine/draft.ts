// Captains Mode draft and the AI drafter (questionnaire 1a: D1-D9).
import { HEROES } from '../data/heroes.generated';
import { META_STRENGTH } from '../data/meta';
import { PLAYSTYLE_BY_ID } from '../data/strategies';
import { counterPressure, evaluateDraft } from './draftEval';
import { af, comfortMod, posFitMod } from './heroModel';
import { Rng } from './rng';
import type { HeroDef, Player, PlaystyleId, Pos, Side } from './types';

export type DraftAction = { side: Side; kind: 'ban' | 'pick' };

/** Captains Mode order (24 actions). `first` = the side with first pick. */
export function cmOrder(first: Side): DraftAction[] {
  const A = first, B: Side = first === 'dawn' ? 'dusk' : 'dawn';
  const seq: [Side, 'ban' | 'pick'][] = [
    [A, 'ban'], [B, 'ban'], [B, 'ban'], [A, 'ban'], [A, 'ban'], [B, 'ban'], [B, 'ban'],
    [A, 'pick'], [B, 'pick'],
    [A, 'ban'], [A, 'ban'], [B, 'ban'],
    [B, 'pick'], [A, 'pick'], [A, 'pick'], [B, 'pick'], [B, 'pick'], [A, 'pick'],
    [A, 'ban'], [B, 'ban'], [B, 'ban'], [A, 'ban'],
    [A, 'pick'], [B, 'pick'],
  ];
  return seq.map(([side, kind]) => ({ side, kind }));
}

export interface DraftSideInfo { players: Player[]; style: PlaystyleId; drafting: number; }
export interface DraftState {
  order: DraftAction[];
  step: number;
  bans: Record<Side, string[]>;
  picks: Record<Side, string[]>;
  /** Planned position for each pick (AI bookkeeping). */
  plannedPos: Record<Side, Pos[]>;
}

export const HERO_BY_ID = new Map(HEROES.map((h) => [h.id, h]));
export const heroById = (id: string) => HERO_BY_ID.get(id)!;

export function newDraft(first: Side): DraftState {
  return { order: cmOrder(first), step: 0, bans: { dawn: [], dusk: [] }, picks: { dawn: [], dusk: [] }, plannedPos: { dawn: [], dusk: [] } };
}

export const draftDone = (d: DraftState) => d.step >= d.order.length;
export const taken = (d: DraftState) => new Set([...d.bans.dawn, ...d.bans.dusk, ...d.picks.dawn, ...d.picks.dusk]);

export function applyDraft(d: DraftState, heroId: string, pos?: Pos) {
  const a = d.order[d.step];
  if (!a) throw new Error('Draft is over');
  if (taken(d).has(heroId)) throw new Error('Hero already taken');
  if (a.kind === 'ban') d.bans[a.side].push(heroId);
  else { d.picks[a.side].push(heroId); if (pos) d.plannedPos[a.side].push(pos); }
  d.step++;
}

/** D1: which position the AI fills at each pick phase. */
const PHASE_POS: Record<number, number[]> = {
  1: [5, 10, 20, 35, 30], // phase 1: pos1..pos5 %
  2: [10, 25, 30, 25, 10],
  3: [45, 25, 15, 10, 5],
};

function pickPhase(d: DraftState, side: Side): number {
  const n = d.picks[side].length;
  return n === 0 ? 1 : n < 4 ? 2 : 3;
}

/** How valuable a hero is for a side in a given position right now. */
export function heroValue(h: HeroDef, pos: Pos, info: DraftSideInfo, own: HeroDef[], enemy: HeroDef[]): number {
  const player = info.players[pos - 1];
  const fit = h.pos[pos - 1];
  if (!fit) return -99;
  let v = 0;
  v += (META_STRENGTH[h.id] ?? 0) * 6;                                  // meta strength
  v += comfortMod(player?.comfort[h.id] ?? 0, h.diff) * 9;               // comfort (D8: comfort beats meta)
  v += posFitMod(h, pos) * 8 + fit * 0.06;                               // role fit
  if (own.length) {
    const withH = evaluateDraft([...own, h], info.style), without = evaluateDraft(own, info.style);
    v += (withH.synergy - without.synergy) * 4;
    v += (withH.fit - without.fit) * 2.5;
    v += (withH.viability - without.viability) / 25 - (withH.flawPenalty - without.flawPenalty) * 0.5;
  } else {
    v += evaluateDraft([h], info.style).fit * 0.6;
  }
  if (enemy.length) {
    v += counterPressure([h], enemy).perHero.reduce((a, b) => a + b, 0) * 1.6; // we counter them
    v -= counterPressure(enemy, [h]).perHero[0] * 2.2;                        // they counter us
  }
  // D2: early picks favour flexible, hard-to-counter heroes.
  if (own.length < 2) v += (h.pos.filter((x) => x >= 6).length - 1) * 0.12;
  return v;
}

/** One AI draft action for `side`. Drafting skill sets how close it gets to the best option. */
export function aiDraftAction(d: DraftState, side: Side, mine: DraftSideInfo, theirs: DraftSideInfo, rng: Rng): { heroId: string; pos?: Pos } {
  const a = d.order[d.step];
  const used = taken(d);
  const own = d.picks[side].map(heroById);
  const other: Side = side === 'dawn' ? 'dusk' : 'dawn';
  const enemy = d.picks[other].map(heroById);
  const openPos = ([1, 2, 3, 4, 5] as Pos[]).filter((p) => !d.plannedPos[side].includes(p));
  const enemyOpen = ([1, 2, 3, 4, 5] as Pos[]).filter((p) => !d.plannedPos[other].includes(p));
  const noise = 0.25 + 0.55 * (1 - (mine.drafting - 1) / 19); // drafting 20 -> 0.25, 1 -> 0.8
  const avail = HEROES.filter((h) => !used.has(h.id));
  if (a.kind === 'pick') {
    const phase = pickPhase(d, side);
    const weights = openPos.map((p) => PHASE_POS[phase][p - 1] + 1);
    const pos = rng.weighted(openPos, weights);
    let best: HeroDef | null = null, bv = -Infinity;
    for (const h of avail) {
      // Last picks lean on counter-picking (D5).
      const v = heroValue(h, pos, mine, own, enemy) + rng.normal() * noise;
      if (v > bv) { bv = v; best = h; }
    }
    return { heroId: best!.id, pos };
  }
  // Ban logic (D4): ~55% meta-best, ~25% counters to our plan, ~20% opponent signatures.
  const mode = rng.weighted(['meta', 'counter', 'signature'], [55, 25, 20]);
  let best: HeroDef | null = null, bv = -Infinity;
  for (const h of avail) {
    let v = 0;
    if (mode === 'meta') {
      // What the enemy would most like to pick next.
      v = Math.max(...enemyOpen.map((p) => (h.pos[p - 1] ? heroValue(h, p, theirs, enemy, own) : -99)));
    } else if (mode === 'counter') {
      v = own.length ? counterPressure([h], own).perHero.reduce((x, y) => x + y, 0) * 3 + (META_STRENGTH[h.id] ?? 0) * 3 : (META_STRENGTH[h.id] ?? 0) * 6;
    } else {
      v = Math.max(...theirs.players.map((p, i) => (h.pos[i] ? (p.comfort[h.id] ?? 0) / 25 : 0))) + (META_STRENGTH[h.id] ?? 0) * 3;
    }
    v += rng.normal() * noise;
    if (v > bv) { bv = v; best = h; }
  }
  return { heroId: best!.id };
}

/** Assign 5 heroes to positions 1-5 to maximise fit and comfort (brute force over 120 orders). */
export function assignPositions(heroIds: string[], players: Player[]): HeroDef[] {
  const hs = heroIds.map(heroById);
  let best: HeroDef[] = hs, bv = -Infinity;
  const perm = (arr: HeroDef[], l: number) => {
    if (l === arr.length) {
      let v = 0;
      arr.forEach((h, i) => { v += posFitMod(h, (i + 1) as Pos) * 3 + comfortMod(players[i]?.comfort[h.id] ?? 0, h.diff) * 2 + (h.pos[i] ? 0 : -50); });
      if (v > bv) { bv = v; best = [...arr]; }
      return;
    }
    for (let i = l; i < arr.length; i++) { [arr[l], arr[i]] = [arr[i], arr[l]]; perm(arr, l + 1); [arr[l], arr[i]] = [arr[i], arr[l]]; }
  };
  perm([...hs], 0);
  return best;
}

/** Full AI vs AI draft (used for AI matches and calibration). */
export function autoDraft(dawn: DraftSideInfo, dusk: DraftSideInfo, rng: Rng, first: Side = rng.chance(0.5) ? 'dawn' : 'dusk') {
  const d = newDraft(first);
  while (!draftDone(d)) {
    const side = d.order[d.step].side;
    const act = aiDraftAction(d, side, side === 'dawn' ? dawn : dusk, side === 'dawn' ? dusk : dawn, rng);
    applyDraft(d, act.heroId, act.pos);
  }
  return { state: d, dawn: assignPositions(d.picks.dawn, dawn.players), dusk: assignPositions(d.picks.dusk, dusk.players) };
}

export const drafterSkill = (players: Player[], drafterId?: string) => {
  const p = players.find((x) => x.id === drafterId) ?? players[4];
  return p.attrs.drafting;
};

export { af };
export const styleName = (s: PlaystyleId) => PLAYSTYLE_BY_ID[s].name;
