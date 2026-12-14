// Draft evaluation: synergy, counters, viability, strategy fit (questionnaire sections 1a, 9, 11).
import { COMBOS, COUNTERS } from '../data/overrides';
import { HEROES } from '../data/heroes.generated';
import { PLAYSTYLE_BY_ID, STYLE_MATCHUPS } from '../data/strategies';
import type { HeroDef, PlaystyleId } from './types';
import { has } from './heroModel';

const byName = new Map(HEROES.map((h) => [h.name, h.id]));
const ids = (names: string[]) => names.map((n) => { const id = byName.get(n); if (!id) throw new Error('Unknown hero in overrides: ' + n); return id; });
const COMBO_IDX = COMBOS.map((c) => ({ a: ids(c.a), b: ids(c.b), s: c.strength, why: c.why }));
const COUNTER_IDX = COUNTERS.map((c) => ({ c: ids(c.counter), d: ids(c.countered), s: c.strength, why: c.why }));

/** Synergy pair rules from H10 (ranked; earlier = stronger). */
const SYN_RULES: [string[], string[], number][] = [
  [['STN'], ['BUR'], 1.0], [['SAV'], ['INI', 'TNK'], 0.9], [['SAV'], ['L'], 0.85], [['INI'], ['SUS'], 0.8],
  [['ILL'], ['AUR'], 0.75], [['PSH'], ['AUR'], 0.7], [['RSH'], ['INI'], 0.65], [['WC'], ['PSH'], 0.6],
  [['GLB'], ['INI', 'BUR'], 0.55], [['DSP'], ['SUS'], 0.5], [['SIL'], ['STN'], 0.5], [['VIS'], ['BUR', 'INI'], 0.45],
  [['ESC'], ['GLB'], 0.4], [['PHY'], ['AUR'], 0.4], [['MAG', 'PUR'], ['STN'], 0.35], [['E'], ['L'], 0.35],
];
/** Counter rules from H12: [counter tags, countered tags, weight]. */
const CTR_RULES: [string[], string[], number][] = [
  [['STN', 'SIL'], ['ESC'], 1.0], [['DSP'], ['SAV', 'AUR'], 0.9], [['PUR', 'BUR'], ['TNK', 'SUS'], 0.8],
  [['INI'], ['WC', 'GLB'], 0.6], [['WC'], ['ILL', 'PSH'], 0.7], [['ILL', 'SUS'], ['BUR'], 0.5],
  [['VIS'], ['ESC', 'INI'], 0.5], [['SIL'], ['INI', 'SAV'], 0.6], [['RSH'], ['VIS'], 0.2],
];
const hasTag = (h: HeroDef, t: string) => (t === 'E' || t === 'M' || t === 'L' ? h.scaling === t : has(h, t));
const anyTag = (h: HeroDef, tags: string[]) => tags.some((t) => hasTag(h, t));

export interface DraftReport {
  synergy: number;      // roughly 0..1+, rule hits normalised
  combos: string[];
  viability: number;    // 0-100 (D7 checklist)
  flaws: string[];
  flawPenalty: number;  // 0..1
  fit: number;          // 0..1 share of the playstyle's traits covered
  lateAnchor: number;   // count of late-scaling cores
  earlyPower: number;   // count of early heroes
}

export function evaluateDraft(heroes: HeroDef[], style: PlaystyleId): DraftReport {
  let syn = 0;
  const combos: string[] = [];
  for (let i = 0; i < heroes.length; i++) for (let j = 0; j < heroes.length; j++) {
    if (i === j) continue;
    for (const [a, b, w] of SYN_RULES) if (anyTag(heroes[i], a) && anyTag(heroes[j], b)) syn += w;
  }
  syn = Math.min(1.6, syn / 18); // ~0.8-1.0 for a typical draft
  for (const c of COMBO_IDX) {
    const ha = heroes.find((h) => c.a.includes(h.id)), hb = heroes.find((h) => c.b.includes(h.id));
    if (ha && hb) { syn += c.s / 25; combos.push(`${ha.name} + ${hb.name}: ${c.why}`); }
  }
  // D7 viability checklist.
  const count = (t: string) => heroes.filter((h) => hasTag(h, t)).length;
  let viability = 0;
  viability += Math.min(1, count('STN') / 2) * 25;
  viability += Math.min(1, (count('WC') + count('PSH')) / 2) * 25;
  viability += Math.min(1, count('INI') / 1) * 20;
  viability += Math.min(1, (count('SAV') + count('SUS') * 0.5 + count('DSP') * 0.5) / 1.5) * 15;
  const lateAnchor = heroes.filter((h, i) => i <= 2 && h.scaling === 'L').length + heroes.filter((h, i) => i <= 2 && h.scaling === 'M').length * 0.4;
  viability += Math.min(1, lateAnchor) * 15;
  // D6 flaws.
  const flaws: string[] = [];
  let flaw = 0;
  if (count('STN') === 0) { flaws.push('No stun / lockdown'); flaw += 0.8; }
  if (count('WC') === 0) { flaws.push('No wave clear'); flaw += 0.7; }
  if (count('SAV') === 0) { flaws.push('No save'); flaw += 0.6; }
  const phy = count('PHY'), mag = count('MAG') + count('PUR');
  if (phy === 0 || mag === 0) { flaws.push(phy === 0 ? 'All magic damage' : 'All physical damage'); flaw += 0.65; }
  const fitTraits = PLAYSTYLE_BY_ID[style].fitTraits;
  let fitHits = 0;
  for (const t of fitTraits) fitHits += Math.min(1, count(t) / 2);
  let fit = fitHits / fitTraits.length;
  // Style-specific needs (S5: a style that clashes with the draft is heavily punished).
  if ((style === 'scale' || style === 'protect') && lateAnchor < 1) fit *= 0.55;
  if (style === 'tempo' && heroes.filter((h) => h.scaling === 'E').length < 2) fit *= 0.75;
  if (style === 'split' && count('ESC') + count('ILL') < 2) fit *= 0.6;
  if (style === 'deathball' && count('PSH') < 2) fit *= 0.65;
  if (style === 'global' && count('GLB') < 1) fit *= 0.55;
  return { synergy: syn, combos, viability, flaws, flawPenalty: Math.min(1, flaw / 2.5), fit, lateAnchor, earlyPower: heroes.filter((h) => h.scaling === 'E').length };
}

/** Counter pressure that `mine` puts on `theirs`: per enemy hero index, 0..1. */
export function counterPressure(mine: HeroDef[], theirs: HeroDef[]): { perHero: number[]; notes: string[] } {
  const perHero = theirs.map(() => 0);
  const notes: string[] = [];
  theirs.forEach((t, ti) => {
    let p = 0;
    for (const m of mine) {
      for (const [a, b, w] of CTR_RULES) if (anyTag(m, a) && anyTag(t, b)) p += w * 0.06;
      for (const c of COUNTER_IDX) if (c.c.includes(m.id) && c.d.includes(t.id)) { p += c.s / 18; notes.push(`${m.name} counters ${t.name}: ${c.why}`); }
    }
    // Late scaling heroes with no protection are punished by early lockdown + burst (rule 10).
    if (t.scaling === 'L' && !has(t, 'ESC') && !has(t, 'SAV')) p += 0.03 * mine.filter((m) => has(m, 'STN') && has(m, 'BUR')).length;
    perHero[ti] = Math.min(1, p);
  });
  return { perHero, notes };
}

/** S4 strategy matchup: returns A's edge (-0.1..+0.1) in win share. */
export function styleMatchup(a: PlaystyleId, b: PlaystyleId): number {
  for (const [w, l, wr] of STYLE_MATCHUPS) {
    if (w === a && l === b) return wr - 0.5;
    if (w === b && l === a) return -(wr - 0.5);
  }
  return 0;
}
