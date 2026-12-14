// Calibration constants. Tuned with `npm run calibrate` until simulated games match James's
// benchmarks (questionnaire section 12). Change here, not in the engine.
export const TUNING = {
  // Economy (X3 GPM/XPM per position, 1.13/2.14/3.13 NW at 20 min)
  passiveGpm: 85,
  passiveXpm: 50,
  farmBase: 250,
  farmSlope: 34,
  farmCap: 1900,
  xpBase: 640,
  xpSlope: 34,
  xpCap: 1800,
  posFarm: [1.12, 1.05, 0.82, 0.42, 0.34],
  posXp: [1.0, 1.15, 0.95, 0.65, 0.6],
  goldPerCreep: 42,
  jungleEff: 0.92,
  farmSkillWeight: 0.15,
  lhWeight: 0.18,
  laneFarmSwing: 0.25,
  formFarm: 0.5,
  territory: 0.6,
  killXpBase: 120,
  killXpLevel: 40,
  planFarm: 0.35,
  planFarmLate: 0.6,
  catchUp: 1100,
  obsRestock: 135,       // observer restock seconds (James)
  obsStart: 2,
  obsMax: 4,
  obsDuration: 360,      // 6 minutes
  dewardGold: 100,
  dewardGoldPerMin: 4,
  dewardXp: 50,          // XP assumed: 50 + 5/min (James: 'scaling XP')
  dewardXpPerMin: 5,

  // Lanes
  laneDomK: 1.0,
  laneSkillWeight: 0.22,
  laneKillBase: 0.00025,
  laneKillDom: 0.002,

  // Structures
  pushBase: 6,
  pushLevel: 0.3,
  planShove: 0.005,
  safeLaneEq: 0.38,
  backdoor: 0.1,
  escortSpeed: 0.011,
  earlyPush: 0.8,
  pushNw: 4000,

  // Objectives
  roshBase: 18,
  behemothWeight: 3.5,
  shardWeight: 0.85,
  smokeWeight: 7,
  behemothHpBase: 6000,
  behemothHpPerMin: 180,
  shardHp: 3500,

  // Fights (F7, F8)
  fightK: 5,
  engageRange: 48,
  fightRadius: 95,
  joinRadius: 260,
  levelWeight: 0.055,
  nwExp: 0.8,
  smallNoKill: 0.5,
  skillWeight: 0.19,
  formWeight: 0.5,
  formSd: 0.06,
  teamFormSd: 0.12,
  stageWeight: 0.05,
  counterWeight: 0.14,
  metaWeight: 0.6,
  initWeight: 0.12,
  ultWeight: 0.14,
  tfWeight: 0.6,
  posWeight: 0.1,
  visionWeight: 0.04,
  hgDefense: 1.15,
  surprise: 0.78,
  composureWeight: 0.06,
  luck: 0.16,
  brilliance: 0.12,
  misread: 0.25,
  smokeSpotted: 0.2,

  // Team edges (draft/strategy)
  synergyWeight: 0.1,
  viabilityWeight: 0.04,
  flawWeight: 0.06,
  strategyWeight: 0.035,
  styleMatchupWeight: 0.35,
  leaderWeight: 0.02,
  chemistryWeight: 0.03,
  fitWeight: 0.05,

  // GG rule
  ggShare: 0.38,
  openingFight: 0.4,
  hgWeight: 1.6,
  exploitBase: 0.6,
};
