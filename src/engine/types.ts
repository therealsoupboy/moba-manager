// Core data types for the Obelisk match model.

export type Trait =
  | 'STN' | 'SIL' | 'BUR' | 'SUS' | 'WC' | 'PSH' | 'SAV' | 'INI' | 'ESC' | 'VIS'
  | 'GLB' | 'ILL' | 'TNK' | 'DSP' | 'AUR' | 'RSH' | 'PHY' | 'MAG' | 'PUR';
export type Scaling = 'E' | 'M' | 'L';
export type Side = 'dawn' | 'dusk';
export type Pos = 1 | 2 | 3 | 4 | 5;
export const POSITIONS: Pos[] = [1, 2, 3, 4, 5];

export interface HeroDef {
  id: string;
  name: string;
  attr: 'str' | 'agi' | 'int' | 'uni';
  /** Fit per position 1-5 on a 1-10 scale, 0 = never played there. */
  pos: number[];
  /** Execution difficulty 1-5. */
  diff: number;
  traits: string[];
  scaling: Scaling;
}

export const ATTRIBUTE_KEYS = [
  // Technical
  'lastHitting', 'laning', 'farming', 'mechanics', 'positioning', 'initiation', 'itemisation',
  'vision', 'supportPlay', 'laneSurvival', 'spaceCreation', 'pushing',
  // Mental
  'gameSense', 'decisionMaking', 'mapMovement', 'teamwork', 'leadership', 'drafting',
  'composure', 'concentration', 'resilience', 'aggression',
  // Personal
  'consistency', 'stagePresence', 'stamina', 'adaptability', 'professionalism', 'ambition',
  'temperament', 'flair',
] as const;
export type AttrKey = (typeof ATTRIBUTE_KEYS)[number];
export type Attributes = Record<AttrKey, number>;

export interface Player {
  id: string;
  tag: string;
  realName: string;
  nationality: string;
  age: number;
  pos: Pos;
  attrs: Attributes;
  /** Hero comfort 0-100 by hero id. Missing = unplayed (0). */
  comfort: Record<string, number>;
  teamId?: string;
}

export type Tier = 1 | 2 | 3;

export interface Team {
  id: string;
  name: string;
  short: string;
  tier: Tier;
  region: string;
  color: string;
  playerIds: string[];
  /** Preferred playstyle and familiarity 0-100 per playstyle. */
  familiarity: Record<PlaystyleId, number>;
  captainId?: string;
  drafterId?: string;
}

export type PlaystyleId =
  | 'tempo' | 'deathball' | 'split' | 'pickoff' | 'teamfight' | 'scale' | 'protect' | 'global';
export type LaneSetupId = 'standard' | 'roam4' | 'trilane' | 'dualmid';
export type Level3 = 0 | 1 | 2; // low / balanced / high

export interface Strategy {
  playstyle: PlaystyleId;
  laneSetup: LaneSetupId;
  aggression: Level3;   // passive / balanced / hyper
  vision: Level3;       // defensive / balanced / deep
  objectives: Level3;   // Behemoth & Shardkeeper priority
  supportFarm: Level3;  // playmaker / balanced / greedy supports
  hgCaution: Level3;    // committed / balanced / patient (waits for the Heartstone)
}

export interface Lineup {
  team: Team;
  /** Index = position-1. */
  players: Player[];
  heroes: HeroDef[];
  strategy: Strategy;
}
