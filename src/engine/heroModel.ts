// Player and hero ratings that feed the match engine.
import { ATTRS, SKILL_ATTRS } from '../data/attributes';
import { META_STRENGTH } from '../data/meta';
import type { AttrKey, HeroDef, Player, Pos } from './types';

const W: Record<AttrKey, number[]> = Object.fromEntries(ATTRS.map((a) => [a.key, a.w])) as any;

/** Position ability 1-20: weighted average of skill attributes with James's per-position weights. */
export function positionRating(p: Player, pos: Pos = p.pos): number {
  let s = 0, w = 0;
  for (const k of SKILL_ATTRS) { const wt = W[k][pos - 1]; s += p.attrs[k] * wt; w += wt; }
  // Playing off-position costs ability (e.g. a carry forced to pos 5).
  const offPos = pos === p.pos ? 0 : Math.abs(pos - p.pos) <= 1 ? 1.2 : 2.5;
  return s / w - offPos;
}

/** CA-style 1-200 number shown in the UI (CA = weighted avg x 10). */
export const currentAbility = (p: Player) => Math.round(positionRating(p) * 10);

/** Map a 1-20 attribute to a centred factor: 10 -> 0, 20 -> +1, 1 -> -0.9. */
export const af = (v: number) => (v - 10) / 10;

/** Comfort 0-100 to performance modifier (H5: signature +8..+15%, rarely played -10..-20%). */
export function comfortMod(c: number, diff: number): number {
  const base = c >= 50 ? ((c - 50) / 50) * 0.13 : -((50 - c) / 50) * 0.19;
  // Hard heroes punish low comfort more and reward mastery more.
  return base * (0.8 + 0.1 * diff);
}

/** How well a hero suits the position it is played in (hero sheet 1-10). */
export function posFitMod(h: HeroDef, pos: Pos): number {
  const f = h.pos[pos - 1];
  if (f >= 9) return 0.03;
  if (f >= 7) return 0;
  if (f >= 5) return -0.05;
  if (f >= 3) return -0.11;
  return -0.22;
}

export const metaMod = (h: HeroDef) => META_STRENGTH[h.id] ?? 0;

/** Hero power curve by scaling tag, interpolated per minute (H3: derived from scaling tags). */
const CURVES: Record<string, [number, number][]> = {
  E: [[0, 1.12], [10, 1.14], [20, 1.03], [30, 0.93], [40, 0.88], [60, 0.85]],
  M: [[0, 1.0], [10, 1.02], [20, 1.07], [30, 1.02], [40, 0.98], [60, 0.95]],
  L: [[0, 0.86], [10, 0.86], [20, 0.94], [30, 1.06], [40, 1.14], [60, 1.2]],
};
export function heroCurve(h: HeroDef, minute: number): number {
  const c = CURVES[h.scaling];
  for (let i = 1; i < c.length; i++) {
    if (minute <= c[i][0]) { const [m0, v0] = c[i - 1], [m1, v1] = c[i]; return v0 + ((v1 - v0) * (minute - m0)) / (m1 - m0); }
  }
  return c[c.length - 1][1];
}

export const has = (h: HeroDef, t: string) => h.traits.includes(t);

/** Trait-derived hero profile used by lanes, farming, fights and objectives. */
export interface HeroProfile {
  lane: number; farm: number; teamfight: number; pickoff: number; push: number; rosh: number;
  escape: number; tank: number; init: number; save: number; vision: number; global: number;
}
export function heroProfile(h: HeroDef): HeroProfile {
  const t = (x: string) => (has(h, x) ? 1 : 0);
  return {
    lane: 1 + 0.08 * t('BUR') + 0.06 * t('STN') + 0.05 * t('SUS') + (h.scaling === 'E' ? 0.1 : h.scaling === 'L' ? -0.08 : 0),
    farm: 1 + 0.12 * t('WC') + 0.1 * t('ILL') + 0.04 * t('SUS') + (h.scaling === 'L' ? 0.06 : 0) - (h.scaling === 'E' ? 0.04 : 0),
    teamfight: 1 + 0.06 * t('INI') + 0.05 * t('STN') + 0.05 * t('AUR') + 0.04 * t('SAV') + 0.03 * t('SUS') + 0.03 * t('DSP'),
    pickoff: 1 + 0.07 * t('BUR') + 0.06 * t('STN') + 0.05 * t('SIL') + 0.04 * t('VIS') + 0.03 * t('ESC'),
    push: 1 + 0.35 * t('PSH') + 0.12 * t('ILL') + 0.1 * t('WC'),
    rosh: 1 + 0.45 * t('RSH') + 0.1 * t('ILL'),
    escape: 0.2 * t('ESC') + 0.08 * t('TNK') + 0.06 * t('ILL'),
    tank: t('TNK'),
    init: t('INI') + 0.4 * t('STN'),
    save: t('SAV') + 0.5 * t('DSP'),
    vision: t('VIS'),
    global: t('GLB'),
  };
}
