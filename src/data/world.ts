// Generated starting world for milestone 1: teams across tiers T1/T2/T3 plus free agents.
// Everything is seeded so the same world is produced every time.
import { HEROES } from './heroes.generated';
import { META_STRENGTH } from './meta';
import { ATTRS } from './attributes';
import { Rng, hashSeed } from '../engine/rng';
import type { Attributes, AttrKey, Player, PlaystyleId, Pos, Team, Tier } from '../engine/types';
import { ATTRIBUTE_KEYS } from '../engine/types';
import { PLAYSTYLES } from './strategies';

const NATIONS: { code: string; first: string[]; last: string[] }[] = [
  { code: 'UA', first: ['Danylo', 'Oleh', 'Taras', 'Bohdan', 'Ihor'], last: ['Kovalenko', 'Bondar', 'Tkachuk', 'Melnyk', 'Shevchuk'] },
  { code: 'RU', first: ['Ilya', 'Artem', 'Nikita', 'Kirill', 'Roman'], last: ['Sokolov', 'Volkov', 'Lebedev', 'Orlov', 'Belov'] },
  { code: 'SE', first: ['Oskar', 'Linus', 'Viktor', 'Elias', 'Hugo'], last: ['Lindqvist', 'Berg', 'Holm', 'Sandberg', 'Ek'] },
  { code: 'DK', first: ['Mads', 'Rasmus', 'Kasper', 'Emil', 'Jonas'], last: ['Kjaer', 'Lund', 'Dahl', 'Bach', 'Holt'] },
  { code: 'DE', first: ['Lukas', 'Felix', 'Jonas', 'Moritz', 'Tim'], last: ['Becker', 'Krause', 'Vogel', 'Brandt', 'Hahn'] },
  { code: 'PL', first: ['Kacper', 'Mateusz', 'Jakub', 'Piotr', 'Szymon'], last: ['Nowak', 'Wrona', 'Kowal', 'Mazur', 'Sowa'] },
  { code: 'PE', first: ['Diego', 'Renzo', 'Joaquin', 'Mateo', 'Bruno'], last: ['Quispe', 'Huaman', 'Rojas', 'Vargas', 'Flores'] },
  { code: 'BR', first: ['Thiago', 'Caio', 'Rafael', 'Igor', 'Lucas'], last: ['Silva', 'Costa', 'Moura', 'Araujo', 'Teixeira'] },
  { code: 'PH', first: ['Carlo', 'Miguel', 'Jerome', 'Paolo', 'Kevin'], last: ['Santos', 'Reyes', 'Bautista', 'Dizon', 'Ramos'] },
  { code: 'MY', first: ['Hafiz', 'Amir', 'Jun Wei', 'Arif', 'Daniel'], last: ['Rahman', 'Tan', 'Lim', 'Ismail', 'Wong'] },
  { code: 'CN', first: ['Hao', 'Yifan', 'Zihan', 'Jun', 'Ming'], last: ['Zhang', 'Liu', 'Chen', 'Wang', 'Zhao'] },
  { code: 'US', first: ['Tyler', 'Ethan', 'Jordan', 'Mason', 'Ryan'], last: ['Parker', 'Hayes', 'Collins', 'Reed', 'Brooks'] },
  { code: 'GB', first: ['Callum', 'Owen', 'Harry', 'Jamie', 'Lewis'], last: ['Price', 'Walsh', 'Hughes', 'Fletcher', 'Moss'] },
  { code: 'FI', first: ['Eetu', 'Aleksi', 'Juho', 'Onni', 'Lauri'], last: ['Virtanen', 'Laine', 'Heikkinen', 'Koski', 'Salo'] },
  { code: 'JO', first: ['Omar', 'Yazan', 'Khaled', 'Laith', 'Zaid'], last: ['Haddad', 'Nasser', 'Saleh', 'Khoury', 'Mansour'] },
];
const TAG_A = ['Ash', 'Nyx', 'Vel', 'Kor', 'Zen', 'Rift', 'Mor', 'Sol', 'Kai', 'Lux', 'Dra', 'Fen', 'Gal', 'Hex', 'Iro', 'Jin', 'Ky', 'Lo', 'Mi', 'No', 'Pyr', 'Qu', 'Ra', 'Sy', 'Tor', 'Ul', 'Vex', 'Wy', 'Xa', 'Yo'];
const TAG_B = ['ra', 'x', 'en', 'is', 'o', 'ik', 'yn', 'ar', 'ul', 'e', 'oth', 'ix', 'an', 'el', 'us', 'ka', 'mo', 'ri', 'zo', 'th'];

const TEAMS: { name: string; short: string; tier: Tier; region: string; color: string; style: PlaystyleId }[] = [
  { name: 'Northwind Vanguard', short: 'NWV', tier: 1, region: 'Western Europe', color: '#4fa3ff', style: 'teamfight' },
  { name: 'Crimson Lotus', short: 'CRL', tier: 1, region: 'China', color: '#e0474c', style: 'tempo' },
  { name: 'Iron Owls', short: 'OWL', tier: 1, region: 'Eastern Europe', color: '#c9a227', style: 'scale' },
  { name: 'Saltmarsh Rangers', short: 'SMR', tier: 2, region: 'North America', color: '#3cc08a', style: 'deathball' },
  { name: 'Blue Hour', short: 'BLH', tier: 2, region: 'South America', color: '#7a6cf0', style: 'pickoff' },
  { name: 'Kestrel Gaming', short: 'KES', tier: 2, region: 'Southeast Asia', color: '#f08a3c', style: 'global' },
  { name: 'Basement Kings', short: 'BSK', tier: 3, region: 'Western Europe', color: '#9aa4b1', style: 'split' },
  { name: 'Tidewater Five', short: 'TW5', tier: 3, region: 'Southeast Asia', color: '#36b5c4', style: 'protect' },
  { name: 'Lowland Wolves', short: 'LLW', tier: 3, region: 'Eastern Europe', color: '#b5636a', style: 'tempo' },
];

const TIER_MEAN: Record<Tier, number> = { 1: 15, 2: 12.3, 3: 10.4 };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function makeAttrs(rng: Rng, tier: Tier | 0, pos: Pos): Attributes {
  const mean = tier === 0 ? rng.range(9, 13.5) : TIER_MEAN[tier] + rng.normal() * 0.7;
  const a = {} as Attributes;
  for (const info of ATTRS) {
    const w = info.w[pos - 1];
    let v: number;
    if (info.cat === 'Personal') v = 11 + rng.normal() * 3.2 + (mean - 12) * 0.25;
    else v = mean + (w - 3) * 0.9 + rng.normal() * 1.6;
    if (info.key === 'aggression' || info.key === 'flair') v = 10 + rng.normal() * 4 + (info.key === 'flair' ? (w - 3) * 1.2 : 0);
    a[info.key as AttrKey] = Math.round(clamp(v, 1, 20));
  }
  return a;
}

function makeComfort(rng: Rng, pos: Pos, tier: Tier | 0): Record<string, number> {
  const comfort: Record<string, number> = {};
  const pool = HEROES.filter((h) => h.pos[pos - 1] >= 5);
  const ranked = rng.shuffle([...pool]).sort((a, b) =>
    (b.pos[pos - 1] + (META_STRENGTH[b.id] ?? 0) * 20 + rng.range(-3, 3)) - (a.pos[pos - 1] + (META_STRENGTH[a.id] ?? 0) * 20 + rng.range(-3, 3)));
  const high = rng.int(4, 7) + (tier === 1 ? 1 : 0);
  const mid = rng.int(4, 6);
  ranked.forEach((h, i) => {
    if (i < high) comfort[h.id] = rng.int(76, 100);
    else if (i < high + mid) comfort[h.id] = rng.int(45, 72);
    else comfort[h.id] = rng.int(15, 42);
  });
  for (const h of HEROES) if (comfort[h.id] === undefined && h.pos[pos - 1] > 0) comfort[h.id] = rng.int(5, 25);
  return comfort;
}

function makePlayer(rng: Rng, id: string, pos: Pos, tier: Tier | 0, usedTags: Set<string>): Player {
  const nat = rng.pick(NATIONS);
  let tag = '';
  do { tag = rng.pick(TAG_A) + rng.pick(TAG_B) + (rng.chance(0.2) ? String(rng.int(1, 99)) : ''); } while (usedTags.has(tag));
  usedTags.add(tag);
  return {
    id, tag, nationality: nat.code, realName: `${rng.pick(nat.first)} ${rng.pick(nat.last)}`,
    age: rng.int(17, 29), pos, attrs: makeAttrs(rng, tier, pos), comfort: makeComfort(rng, pos, tier),
  };
}

export interface World { teams: Team[]; players: Player[]; }

export function buildWorld(seed = 2026): World {
  const rng = new Rng(hashSeed('world', seed));
  const used = new Set<string>();
  const players: Player[] = [];
  const teams: Team[] = TEAMS.map((t, ti) => {
    const ids: string[] = [];
    for (const pos of [1, 2, 3, 4, 5] as Pos[]) {
      const p = makePlayer(rng, `p${ti}-${pos}`, pos, t.tier, used);
      p.teamId = `t${ti}`;
      players.push(p); ids.push(p.id);
    }
    const familiarity = Object.fromEntries(PLAYSTYLES.map((s) => [s.id, s.id === t.style ? rng.int(80, 95) : rng.int(35, 70)])) as Record<PlaystyleId, number>;
    return { id: `t${ti}`, name: t.name, short: t.short, tier: t.tier, region: t.region, color: t.color, playerIds: ids, familiarity, captainId: ids[4], drafterId: ids[4] };
  });
  // Free agents: a spread of abilities for every position.
  for (let i = 0; i < 20; i++) {
    const pos = ((i % 5) + 1) as Pos;
    const tier = (i < 5 ? 1 : i < 10 ? 2 : 0) as Tier | 0;
    players.push(makePlayer(rng, `fa${i}`, pos, tier, used));
  }
  return { teams, players };
}

export function ensureAttrKeys(a: Partial<Attributes>): Attributes {
  const out = {} as Attributes;
  for (const k of ATTRIBUTE_KEYS) out[k] = a[k] ?? 10;
  return out;
}
