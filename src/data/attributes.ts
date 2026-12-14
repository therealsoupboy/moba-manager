import type { AttrKey } from '../engine/types';

export interface AttrInfo { key: AttrKey; label: string; cat: 'Technical' | 'Mental' | 'Personal'; desc: string; }

/** The 30 agreed attributes (1-20) with James's per-position weights (0-5) from questionnaire 10a. */
export const ATTRS: (AttrInfo & { w: [number, number, number, number, number] })[] = [
  { key: 'lastHitting', label: 'Last Hitting', cat: 'Technical', desc: 'Last hits and denies, lane gold conversion', w: [5, 5, 4, 2, 2] },
  { key: 'laning', label: 'Laning', cat: 'Technical', desc: 'Trading, harass, lane equilibrium', w: [4, 5, 5, 5, 5] },
  { key: 'farming', label: 'Farming', cat: 'Technical', desc: 'Farm routes, jungle and stack efficiency', w: [5, 4, 4, 2, 1] },
  { key: 'mechanics', label: 'Mechanics', cat: 'Technical', desc: 'Spell combos and kill execution', w: [4, 5, 4, 4, 3] },
  { key: 'positioning', label: 'Positioning', cat: 'Technical', desc: 'Fight survival and damage uptime', w: [5, 4, 3, 4, 5] },
  { key: 'initiation', label: 'Initiation', cat: 'Technical', desc: 'Engage timing and target choice', w: [2, 3, 5, 4, 2] },
  { key: 'itemisation', label: 'Itemisation', cat: 'Technical', desc: 'Situational items and timings', w: [5, 4, 5, 4, 4] },
  { key: 'vision', label: 'Vision', cat: 'Technical', desc: 'Ward and deward quality', w: [1, 2, 2, 4, 5] },
  { key: 'supportPlay', label: 'Support Play', cat: 'Technical', desc: 'Saves, pulls, stacks, rune contests', w: [1, 1, 2, 5, 5] },
  { key: 'laneSurvival', label: 'Lane Survival', cat: 'Technical', desc: 'Staying alive and getting XP in a hard lane', w: [4, 3, 5, 3, 3] },
  { key: 'spaceCreation', label: 'Space Creation', cat: 'Technical', desc: 'Drawing attention, freeing farm for cores', w: [2, 4, 5, 4, 2] },
  { key: 'pushing', label: 'Pushing', cat: 'Technical', desc: 'Tower damage and objective conversion', w: [4, 3, 4, 2, 2] },
  { key: 'gameSense', label: 'Game Sense', cat: 'Mental', desc: 'Map reading, gank avoidance, TP responses', w: [5, 5, 4, 4, 4] },
  { key: 'decisionMaking', label: 'Decision Making', cat: 'Mental', desc: 'Fight or farm, objectives, buybacks', w: [5, 5, 4, 3, 4] },
  { key: 'mapMovement', label: 'Map Movement', cat: 'Mental', desc: 'Rotations, smokes, rune timings', w: [3, 5, 4, 5, 4] },
  { key: 'teamwork', label: 'Teamwork', cat: 'Mental', desc: 'Follow-up and coordination', w: [4, 4, 4, 5, 5] },
  { key: 'leadership', label: 'Leadership', cat: 'Mental', desc: 'Shotcalling when captain', w: [2, 3, 3, 4, 4] },
  { key: 'drafting', label: 'Drafting', cat: 'Mental', desc: 'Draft quality when assigned drafter', w: [2, 3, 3, 4, 4] },
  { key: 'composure', label: 'Composure', cat: 'Mental', desc: 'Clutch moments: Behemoth, high ground, last fight', w: [5, 4, 4, 3, 4] },
  { key: 'concentration', label: 'Concentration', cat: 'Mental', desc: 'Mistake rate in long games', w: [5, 4, 4, 3, 4] },
  { key: 'resilience', label: 'Resilience', cat: 'Mental', desc: 'Playing from behind without tilting', w: [4, 4, 4, 4, 4] },
  { key: 'aggression', label: 'Aggression', cat: 'Mental', desc: 'Risk appetite (style, not quality)', w: [3, 4, 4, 4, 3] },
  { key: 'consistency', label: 'Consistency', cat: 'Personal', desc: 'Spread between best and worst games', w: [4, 4, 4, 4, 4] },
  { key: 'stagePresence', label: 'Stage Presence', cat: 'Personal', desc: 'Performance on big occasions', w: [4, 4, 4, 4, 4] },
  { key: 'stamina', label: 'Stamina', cat: 'Personal', desc: 'Fatigue over long series', w: [4, 4, 4, 4, 4] },
  { key: 'adaptability', label: 'Adaptability', cat: 'Personal', desc: 'Learning heroes, patch shifts', w: [4, 4, 4, 4, 4] },
  { key: 'professionalism', label: 'Professionalism', cat: 'Personal', desc: 'Training gains', w: [3, 3, 3, 3, 3] },
  { key: 'ambition', label: 'Ambition', cat: 'Personal', desc: 'Drive to improve', w: [3, 3, 3, 3, 3] },
  { key: 'temperament', label: 'Temperament', cat: 'Personal', desc: 'Team chemistry, conflict risk', w: [3, 3, 3, 3, 3] },
  { key: 'flair', label: 'Flair', cat: 'Personal', desc: 'Flashy high-risk plays', w: [3, 5, 4, 5, 1] },
];

/** Attributes that make up in-game position ability (Leadership/Drafting only count for the
 *  assigned captain/drafter; Personal attrs act as global modifiers, not position skill;
 *  Aggression is a style, not quality). */
export const SKILL_ATTRS: AttrKey[] = ATTRS
  .filter((a) => a.cat !== 'Personal' && !['leadership', 'drafting', 'aggression'].includes(a.key))
  .map((a) => a.key);

export const ATTR_BY_KEY = Object.fromEntries(ATTRS.map((a) => [a.key, a])) as Record<AttrKey, (typeof ATTRS)[number]>;
