import type { LaneSetupId, PlaystyleId, Trait } from '../engine/types';

export interface PlaystyleDef {
  id: PlaystyleId;
  name: string;
  idea: string;
  needs: string;
  counter: string;
  /** Minutes where the style is at its strongest (questionnaire 9b). */
  peak: [number, number];
  /** Hero traits that fit the style (questionnaire H15). */
  fitTraits: Trait[];
  /** Behaviour levers for the team AI. 1 = neutral. */
  mods: {
    group: number;      // how much the team moves as 5 in the mid game
    smoke: number;      // smoke gank frequency
    push: number;       // tower pushing appetite
    split: number;      // side-lane split pushing
    objective: number;  // Behemoth / Shardkeeper appetite
    farm: number;       // time spent farming
    fight: number;      // willingness to take fights
  };
}

export const PLAYSTYLES: PlaystyleDef[] = [
  { id: 'tempo', name: 'Early aggression / tempo', idea: 'Win lanes and skirmishes early to snowball map control and objectives.', needs: 'Strong laners, early nukes/disables, active pos 2 and pos 4.', counter: 'Defensive wave clear, sustain/saves, surviving to 25-30 min.', peak: [8, 22], fitTraits: ['BUR', 'STN', 'INI', 'VIS'], mods: { group: 1.1, smoke: 1.4, push: 1.3, split: 0.8, objective: 1.2, farm: 0.85, fight: 1.35 } },
  { id: 'deathball', name: 'Deathball / 5-man push', idea: 'Group early as five to take towers, Shardkeeper and Behemoth and choke the map.', needs: 'Auras, summons, sustain, siege.', counter: 'AoE wave clear, counter-initiation, split pressure.', peak: [12, 25], fitTraits: ['PSH', 'AUR', 'ILL', 'SAV', 'TNK', 'RSH'], mods: { group: 1.6, smoke: 0.7, push: 1.6, split: 0.4, objective: 1.3, farm: 0.8, fight: 1.15 } },
  { id: 'split', name: 'Split push', idea: 'Pressure side lanes and towers evasively to force rotations and avoid 5v5s.', needs: 'Mobility, illusions/summons, wave clear and tower damage.', counter: 'Gap closers/catch, hard 5v5 pushes before it pays off.', peak: [18, 35], fitTraits: ['ESC', 'ILL', 'WC', 'PSH', 'GLB'], mods: { group: 0.6, smoke: 0.8, push: 1.2, split: 1.8, objective: 0.9, farm: 1.1, fight: 0.75 } },
  { id: 'pickoff', name: 'Pick-off / smoke ganks', idea: 'Use smoke and vision to catch isolated cores, then take objectives 5v4.', needs: 'Smoke catch, single-target burst, invis/mobility.', counter: 'Grouping as 5, defensive wards, saves.', peak: [10, 28], fitTraits: ['BUR', 'STN', 'SIL', 'ESC', 'VIS'], mods: { group: 0.9, smoke: 1.9, push: 1.0, split: 0.8, objective: 1.0, farm: 0.9, fight: 1.1 } },
  { id: 'teamfight', name: 'Teamfight (big ultimates)', idea: 'Avoid low-value skirmishes; fight decisively when big ultimates are up.', needs: 'AoE ultimates, counter-initiation, teamfight synergy.', counter: 'Baiting ultimates and re-engaging on cooldown windows.', peak: [20, 40], fitTraits: ['INI', 'STN', 'SUS', 'SAV', 'DSP'], mods: { group: 1.3, smoke: 0.7, push: 1.0, split: 0.6, objective: 1.1, farm: 1.0, fight: 0.9 } },
  { id: 'scale', name: 'Farm and scale', idea: 'Maximise team gold and XP to out-value opponents past the mid game.', needs: 'Multiple scaling cores, wave clear, defence.', counter: 'Early tempo before cores hit 2-3 items.', peak: [30, 50], fitTraits: ['WC', 'SUS', 'ESC', 'TNK'], mods: { group: 0.75, smoke: 0.6, push: 0.75, split: 1.0, objective: 0.8, farm: 1.3, fight: 0.7 } },
  { id: 'protect', name: 'Protect the one', idea: 'Funnel space, saves and protection into one hyper carry.', needs: 'Hard scaling pos 1, save/stun/aura supports.', counter: 'Catching the carry before saves land, or ending early.', peak: [30, 45], fitTraits: ['SAV', 'DSP', 'AUR', 'STN'], mods: { group: 0.95, smoke: 0.8, push: 0.85, split: 0.7, objective: 0.9, farm: 1.15, fight: 0.85 } },
  { id: 'global', name: 'Global / TP heavy', idea: 'Punish movements anywhere with global spells and cross-map pressure.', needs: 'Global/TP heroes, skirmishers, fast pushers.', counter: 'Forced grouped 5v5 pushes where numbers are not split.', peak: [12, 35], fitTraits: ['GLB', 'VIS', 'BUR', 'STN', 'ESC'], mods: { group: 0.8, smoke: 1.0, push: 1.2, split: 1.4, objective: 1.0, farm: 1.0, fight: 1.2 } },
];
export const PLAYSTYLE_BY_ID = Object.fromEntries(PLAYSTYLES.map((p) => [p.id, p])) as Record<PlaystyleId, PlaystyleDef>;

/** Strategy matchups from questionnaire S4: [winner, loser, winner's win rate]. */
export const STYLE_MATCHUPS: [PlaystyleId, PlaystyleId, number][] = [
  ['tempo', 'scale', 0.60],
  ['deathball', 'split', 0.60],
  ['pickoff', 'protect', 0.58],
  ['teamfight', 'deathball', 0.58],
];

/** Traits whose late-game "anchor" property the 'scale' and 'protect' styles need. */
export interface LaneSetupDef { id: LaneSetupId; name: string; desc: string; }
export const LANE_SETUPS: LaneSetupDef[] = [
  { id: 'standard', name: 'Standard 2-1-2', desc: 'Safe lane 1+5, mid solo, off lane 3+4 with active pos 4 rune and shrine roams.' },
  { id: 'roam4', name: 'Roaming pos 4', desc: 'Pos 4 leaves the off lane early for mid and rune kills. More tempo, off lane is left 1v2.' },
  { id: 'trilane', name: 'Safe-lane trilane', desc: 'Pos 4 joins the safe lane to crush the enemy off laner. Mid and off lane give up XP.' },
  { id: 'dualmid', name: 'Dual mid', desc: 'Pos 4 shares mid for rune control. Off laner plays solo.' },
];

export const TOGGLES = [
  { key: 'aggression', name: 'Aggression / tempo', levels: ['Passive', 'Balanced', 'Hyper-aggressive'] },
  { key: 'vision', name: 'Vision', levels: ['Defensive', 'Balanced', 'Deep'] },
  { key: 'objectives', name: 'Behemoth & Shardkeeper priority', levels: ['Low', 'Normal', 'High'] },
  { key: 'supportFarm', name: 'Support farm', levels: ['Pure playmakers', 'Balanced', 'Greedy supports'] },
  { key: 'hgCaution', name: 'High-ground caution', levels: ['Committed', 'Balanced', 'Patient (Heartstone-gated)'] },
] as const;
