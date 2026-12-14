// Obelisk 2D map: 1000 x 1000 units, y grows downward. Dawn base bottom-left, Dusk base top-right.
// Layout follows the classic three-lane map (based on the reference map James supplied), simplified.
// Everything for Dusk is the point reflection of Dawn: (x, y) -> (1000 - x, 1000 - y).
import type { Side } from '../engine/types';

export interface Pt { x: number; y: number; }
export const mirror = (p: Pt): Pt => ({ x: 1000 - p.x, y: 1000 - p.y });
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export type LaneId = 'top' | 'mid' | 'bot';
export const LANES: LaneId[] = ['top', 'mid', 'bot'];

/** Rounds a corner: quadratic curve from `r` before the corner to `r` after it. */
function roundCorner(a: Pt, c: Pt, b: Pt, r: number, n = 10): Pt[] {
  const p0 = { x: c.x + (a.x - c.x) * r / dist(a, c), y: c.y + (a.y - c.y) * r / dist(a, c) };
  const p2 = { x: c.x + (b.x - c.x) * r / dist(b, c), y: c.y + (b.y - c.y) * r / dist(b, c) };
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push({ x: u * u * p0.x + 2 * u * t * c.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * c.y + t * t * p2.y });
  }
  return out;
}
const CORNER_R = 150;

/** Lane paths from the Dawn base to the Dusk base. Side lanes curve round their corner. */
export const LANE_PATHS: Record<LaneId, Pt[]> = {
  top: [{ x: 78, y: 770 }, ...roundCorner({ x: 78, y: 770 }, { x: 85, y: 85 }, { x: 770, y: 78 }, CORNER_R), { x: 770, y: 78 }],
  mid: [{ x: 200, y: 800 }, { x: 800, y: 200 }],
  bot: [{ x: 230, y: 922 }, ...roundCorner({ x: 230, y: 922 }, { x: 915, y: 915 }, { x: 922, y: 230 }, CORNER_R), { x: 922, y: 230 }],
};

/** Safe lane / off lane per side. */
export const SAFE_LANE: Record<Side, LaneId> = { dawn: 'bot', dusk: 'top' };
export const OFF_LANE: Record<Side, LaneId> = { dawn: 'top', dusk: 'bot' };

function laneLength(path: Pt[]) { let l = 0; for (let i = 1; i < path.length; i++) l += dist(path[i - 1], path[i]); return l; }
const LANE_LEN: Record<LaneId, number> = { top: laneLength(LANE_PATHS.top), mid: laneLength(LANE_PATHS.mid), bot: laneLength(LANE_PATHS.bot) };

/** Point along a lane at parameter t (0 = Dawn base, 1 = Dusk base), optionally shifted sideways. */
export function lanePoint(lane: LaneId, t: number, side = 0): Pt {
  const path = LANE_PATHS[lane];
  let d = Math.max(0, Math.min(1, t)) * LANE_LEN[lane];
  for (let i = 1; i < path.length; i++) {
    const seg = dist(path[i - 1], path[i]);
    if (d <= seg || i === path.length - 1) {
      const f = Math.min(1, d / seg);
      const a = path[i - 1], b = path[i];
      const nx = -(b.y - a.y) / seg, ny = (b.x - a.x) / seg;
      return { x: a.x + (b.x - a.x) * f + nx * side, y: a.y + (b.y - a.y) * f + ny * side };
    }
    d -= seg;
  }
  return path[path.length - 1];
}

/** Nearest lane parameter for a point (coarse search, used once at load). */
export function laneParamOf(lane: LaneId, p: Pt): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i <= 400; i++) { const t = i / 400; const d = dist(lanePoint(lane, t), p); if (d < bd) { bd = d; best = t; } }
  return best;
}

export type TowerTier = 1 | 2 | 3 | 4;
export interface TowerDef { id: string; side: Side; lane: LaneId | 'base'; tier: TowerTier; pos: Pt; t: number; maxHp: number; }
export interface BarracksDef { id: string; side: Side; lane: LaneId; pos: Pt; }

const TOWER_HP: Record<TowerTier, number> = { 1: 650, 2: 1500, 3: 2000, 4: 1700 };

const dawnTowers: { lane: LaneId | 'base'; tier: TowerTier; pos: Pt }[] = [
  { lane: 'top', tier: 1, pos: { x: 82, y: 390 } },
  { lane: 'top', tier: 2, pos: { x: 80, y: 575 } },
  { lane: 'top', tier: 3, pos: { x: 79, y: 715 } },
  { lane: 'mid', tier: 1, pos: { x: 405, y: 595 } },
  { lane: 'mid', tier: 2, pos: { x: 320, y: 680 } },
  { lane: 'mid', tier: 3, pos: { x: 245, y: 755 } },
  { lane: 'bot', tier: 1, pos: { x: 790, y: 919 } },
  { lane: 'bot', tier: 2, pos: { x: 440, y: 921 } },
  { lane: 'bot', tier: 3, pos: { x: 285, y: 922 } },
  { lane: 'base', tier: 4, pos: { x: 150, y: 835 } },
  { lane: 'base', tier: 4, pos: { x: 170, y: 855 } },
];

export const TOWERS: TowerDef[] = [];
for (const side of ['dawn', 'dusk'] as Side[]) {
  for (const d of dawnTowers) {
    const raw = side === 'dawn' ? d.pos : mirror(d.pos);
    // Point reflection swaps top and bottom lanes.
    const lane = side === 'dawn' || d.lane === 'mid' || d.lane === 'base' ? d.lane : d.lane === 'top' ? 'bot' : 'top';
    const t = lane === 'base' ? (side === 'dawn' ? 0 : 1) : laneParamOf(lane, raw);
    // Lane towers sit exactly on the (curved) lane.
    const pos = lane === 'base' ? raw : lanePoint(lane, t);
    TOWERS.push({ id: `${side}-${lane}-t${d.tier}${lane === 'base' ? (TOWERS.filter((x) => x.side === side && x.tier === 4).length ? 'b' : 'a') : ''}`, side, lane, tier: d.tier, pos, t, maxHp: TOWER_HP[d.tier] });
  }
}

export const BARRACKS: BarracksDef[] = [];
for (const side of ['dawn', 'dusk'] as Side[]) {
  const base: Record<LaneId, Pt> = { top: { x: 79, y: 750 }, mid: { x: 220, y: 780 }, bot: { x: 250, y: 922 } };
  for (const lane of LANES) {
    const real: LaneId = side === 'dawn' || lane === 'mid' ? lane : lane === 'top' ? 'bot' : 'top';
    BARRACKS.push({ id: `${side}-${real}-rax`, side, lane: real, pos: side === 'dawn' ? base[lane] : mirror(base[lane]) });
  }
}

export const FOUNTAIN: Record<Side, Pt> = { dawn: { x: 35, y: 965 }, dusk: { x: 965, y: 35 } };
export const OBELISK: Record<Side, Pt> = { dawn: { x: 120, y: 880 }, dusk: { x: 880, y: 120 } };
export const OBELISK_HP = 2600;

/** River polyline (top lane to bottom lane through the centre). */
export const RIVER: Pt[] = [{ x: 255, y: 82 }, { x: 300, y: 330 }, { x: 500, y: 500 }, { x: 700, y: 670 }, { x: 745, y: 918 }];

/** Behemoth (boss) pits: top pit by day, bottom pit by night. */
export const BEHEMOTH_PITS: Pt[] = [{ x: 335, y: 365 }, { x: 665, y: 635 }];
/** Shardkeepers: one in each half. */
export const SHARDKEEPER: Record<Side, Pt> = { dawn: { x: 585, y: 780 }, dusk: { x: 415, y: 220 } };
export const POWER_RUNES: Pt[] = [{ x: 375, y: 420 }, { x: 625, y: 580 }];
export const WISDOM_SHRINE: Record<Side, Pt> = { dawn: { x: 140, y: 470 }, dusk: { x: 860, y: 530 } };
export const LOTUS_POOL: Record<Side, Pt> = { dawn: { x: 600, y: 860 }, dusk: { x: 400, y: 140 } };

export interface CampDef { id: string; side: Side; pos: Pt; kind: 'small' | 'medium' | 'large' | 'ancient'; area: 'safe' | 'off' | 'triangle'; }
const dawnCamps: Omit<CampDef, 'id' | 'side'>[] = [
  { pos: { x: 455, y: 840 }, kind: 'small', area: 'safe' },
  { pos: { x: 540, y: 800 }, kind: 'large', area: 'safe' },
  { pos: { x: 470, y: 745 }, kind: 'medium', area: 'safe' },
  { pos: { x: 640, y: 760 }, kind: 'large', area: 'safe' },
  { pos: { x: 360, y: 790 }, kind: 'medium', area: 'safe' },
  { pos: { x: 200, y: 560 }, kind: 'large', area: 'triangle' },
  { pos: { x: 265, y: 610 }, kind: 'medium', area: 'triangle' },
  { pos: { x: 190, y: 650 }, kind: 'ancient', area: 'triangle' },
  { pos: { x: 175, y: 360 }, kind: 'medium', area: 'off' },
  { pos: { x: 240, y: 440 }, kind: 'large', area: 'off' },
];
export const CAMPS: CampDef[] = [];
for (const side of ['dawn', 'dusk'] as Side[]) dawnCamps.forEach((c, i) => CAMPS.push({ ...c, id: `${side}-camp${i}`, side, pos: side === 'dawn' ? c.pos : mirror(c.pos) }));

/** Ward spots per side (own half and offensive spots in the enemy half), from questionnaire O19. */
const dawnOwnWards: Pt[] = [{ x: 440, y: 560 }, { x: 560, y: 700 }, { x: 350, y: 880 }, { x: 200, y: 500 }, { x: 300, y: 600 }, { x: 600, y: 860 }, { x: 130, y: 300 }];
// Offensive spots inside the Dusk half: jungle entrances, camps, high-ground cliffs and runes,
// used to set up smokes and track the enemy's farming patterns.
const dawnDeepWards: Pt[] = [
  { x: 500, y: 205 }, { x: 405, y: 285 }, { x: 600, y: 250 }, { x: 560, y: 330 },  // their safe jungle
  { x: 760, y: 470 }, { x: 835, y: 385 }, { x: 700, y: 430 },                      // their triangle
  { x: 720, y: 600 }, { x: 800, y: 560 },                                           // their off-lane jungle
  { x: 470, y: 360 }, { x: 640, y: 520 },                                           // river entrances on their side
];
export const WARD_SPOTS: Record<Side, { own: Pt[]; deep: Pt[] }> = {
  dawn: { own: dawnOwnWards, deep: dawnDeepWards },
  dusk: { own: dawnOwnWards.map(mirror), deep: dawnDeepWards.map(mirror) },
};

/** Which half of the map a point is on (diagonal split). Positive = Dusk half. */
export const halfOf = (p: Pt): Side => (p.x - p.y > 0 ? 'dusk' : 'dawn');
export function riverDist(p: Pt) {
  let best = Infinity;
  for (let i = 1; i < RIVER.length; i++) {
    const a = RIVER[i - 1], b = RIVER[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * f), p.y - (a.y + dy * f)));
  }
  return best;
}
