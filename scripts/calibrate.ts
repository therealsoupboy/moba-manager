// Calibration harness: simulates many games and compares them with James's benchmarks
// (questionnaire section 12 and the position tables). Run: npm run calibrate [-- games]
import { buildWorld } from '../src/data/world';
import { autoDraft, drafterSkill } from '../src/engine/draft';
import { simulateMatch, type MatchResult } from '../src/engine/match';
import { Rng } from '../src/engine/rng';
import type { Lineup, Player, Side, Strategy, Team } from '../src/engine/types';

const N = Number(process.argv[2] ?? 300);
const world = buildWorld();
const P = new Map(world.players.map((p) => [p.id, p]));
const playersOf = (t: Team) => t.playerIds.map((id) => P.get(id)!);
const bestStyle = (t: Team) => (Object.entries(t.familiarity).sort((a, b) => b[1] - a[1])[0][0]) as Strategy['playstyle'];
const strat = (t: Team): Strategy => ({ playstyle: bestStyle(t), laneSetup: 'standard', aggression: 1, vision: 1, objectives: 1, supportFarm: 1, hgCaution: 1 });

function play(a: Team, b: Team, seed: number): MatchResult {
  const rng = new Rng(seed);
  const pa = playersOf(a), pb = playersOf(b);
  const d = autoDraft({ players: pa, style: bestStyle(a), drafting: drafterSkill(pa, a.drafterId) }, { players: pb, style: bestStyle(b), drafting: drafterSkill(pb, b.drafterId) }, rng);
  const dawn: Lineup = { team: a, players: pa, heroes: d.dawn, strategy: strat(a) };
  const dusk: Lineup = { team: b, players: pb, heroes: d.dusk, strategy: strat(b) };
  return simulateMatch({ dawn, dusk, seed, recordFrames: false });
}

const tiers = { 1: world.teams.filter((t) => t.tier === 1), 2: world.teams.filter((t) => t.tier === 2), 3: world.teams.filter((t) => t.tier === 3) };
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
const pct = (a: boolean[]) => (100 * a.filter(Boolean).length) / Math.max(1, a.length);
const r1 = (x: number) => Math.round(x * 10) / 10;

// 1) Same-tier games: pacing and economy benchmarks.
const games: MatchResult[] = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const tier = ([1, 2, 1, 2, 3] as const)[i % 5];
  const pool = tiers[tier];
  const a = pool[i % pool.length], b = pool[(i + 1 + Math.floor(i / 7)) % pool.length];
  if (a === b) continue;
  const flip = i % 2 === 0;
  games.push(play(flip ? a : b, flip ? b : a, 1000 + i));
}
const ms = (Date.now() - t0) / games.length;
const dur = games.map((g) => g.duration / 60);
const kills = games.map((g) => g.teams.dawn.kills + g.teams.dusk.kills);
const nwAt = (g: MatchResult, m: number) => { const p = g.graph[Math.min(m, g.graph.length - 1)]; return p ? Math.abs(p.nwDawn - p.nwDusk) : 0; };
const aheadAt20 = games.filter((g) => g.graph.length > 20).map((g) => { const p = g.graph[20]; return (p.nwDawn > p.nwDusk ? 'dawn' : 'dusk') === g.winner; });
const posStat = (pos: number, f: (h: MatchResult['heroes'][number]) => number) => r1(mean(games.flatMap((g) => g.heroes.filter((h) => h.pos === pos).map(f))));
const row = (name: string, val: string | number, target: string) => console.log(`${name.padEnd(34)} ${String(val).padEnd(14)} target ${target}`);

console.log(`\n=== ${games.length} same-tier games (${r1(ms)} ms/game) ===`);
row('Game length (min)', r1(mean(dur)), '35-44');
row('  under 30 / 30-45 / 45+ (%)', `${r1(pct(dur.map((d) => d < 30)))} / ${r1(pct(dur.map((d) => d >= 30 && d < 45)))} / ${r1(pct(dur.map((d) => d >= 45)))}`, '15-25 / 45-55 / 25-35');
row('Total kills', r1(mean(kills)), '45-55 (25-80)');
row('First blood (min)', r1(mean(games.map((g) => g.firstBloodAt / 60))), '~1:45');
row('First blood before 3:00 (%)', r1(pct(games.map((g) => g.firstBloodAt < 180 && g.firstBloodAt >= 0))), '55-70');
row('First tower (min)', r1(mean(games.map((g) => g.firstTowerAt / 60))), '8.5-13');
row('Towers by 20:00', r1(mean(games.map((g) => g.towersBy20))), '5-7');
row('Behemoth kills', r1(mean(games.map((g) => g.teams.dawn.behemoths + g.teams.dusk.behemoths))), '2.0-2.8');
row('Shardkeeper kills', r1(mean(games.map((g) => g.teams.dawn.shardkeepers + g.teams.dusk.shardkeepers))), '1.5-2.5');
row('Buybacks', r1(mean(games.map((g) => g.buybacks))), '3-6');
row('Smokes per team', r1(mean(games.map((g) => (g.teams.dawn.smokes + g.teams.dusk.smokes) / 2))), '6-10');
row('NW gap at 10:00', Math.round(mean(games.map((g) => nwAt(g, 10)))), '1.5k-3k');
row('NW gap at 25:00', Math.round(mean(games.filter((g) => g.graph.length > 25).map((g) => nwAt(g, 25)))), '6k-12k');
const teamNwAt = (m: number) => Math.round(mean(games.filter((g) => g.graph.length > m).map((g) => (g.graph[m].nwDawn + g.graph[m].nwDusk) / 2)));
row('Avg team NW at 10 / 20 / 30', `${teamNwAt(10)} / ${teamNwAt(20)} / ${teamNwAt(30)}`, '~15k / ~31k / ~55k');
row('Team ahead at 20 wins (%)', r1(pct(aheadAt20)), '70-78');
row('Dawn win rate (%)', r1(pct(games.map((g) => g.winner === 'dawn'))), '50-54');
const dbgAvg = (k: string) => r1(mean(games.filter((g) => g.debug?.[k] !== undefined).map((g) => g.debug![k])));
row('First T2 / first T3 fall (min)', `${dbgAvg('firstT2')} / ${dbgAvg('firstT3')}`, '~18-25 / ~25-35');
row('HG fights won by attacker', `${dbgAvg('hgfight_att_win')} vs ${dbgAvg('hgfight_att_loss')}`, '');
row('Push fights won by attacker', `${dbgAvg('pushfight_att_win')} vs ${dbgAvg('pushfight_att_loss')}`, '');
row('HG plans started / arrived', `${dbgAvg('start_highground')} / ${dbgAvg('arrive_highground')}`, '');
const lateKeys = new Set(games.flatMap((g) => Object.keys(g.debug ?? {}).filter((k) => (process.env.LATE && k.startsWith('late_')) || k.startsWith('start_') || k.startsWith('arrive_') || k.startsWith('fight_') || k.startsWith('fb') || k.startsWith('behend') || k.startsWith('pushend') || k.startsWith('escort'))));
for (const k of [...lateKeys].sort()) row(k, r1(mean(games.map((g) => g.debug?.[k] ?? 0))), '');
row('Ended by GG (%)', r1(pct(games.map((g) => g.endReason === 'gg'))), 'some');
for (const pos of [1, 2, 3, 4, 5]) {
  row(`Pos ${pos} GPM / XPM / deaths`, `${posStat(pos, (h) => h.gpm)} / ${posStat(pos, (h) => h.xpm)} / ${posStat(pos, (h) => h.deaths)}`, ['600-719 / 680-799 / 3.2-4.5', '560-669 / 660-779 / 4-5.5', '460-549 / 540-639 / 5.2-6.8', '310-379 / 400-479 / 6.2-8', '260-319 / 350-419 / 6.5-8.5'][pos - 1]);
}
row('Pos 1 last hits at end', posStat(1, (h) => h.lastHits), '~300-450');
row('Observers per team', r1(mean(games.map((g) => g.heroes.filter((h) => h.side === 'dawn').reduce((s, h) => s + h.obsPlaced, 0)))), '~13-18 (max ~19 with 135s restock)');

// 2) Tier gaps (A2) and upsets (A3).
function series(ta: Team[], tb: Team[], n: number, seed: number) {
  let wins = 0;
  for (let i = 0; i < n; i++) {
    const a = ta[i % ta.length], b = tb[(i + 1) % tb.length];
    const flip = i % 2 === 0;
    const g = play(flip ? a : b, flip ? b : a, seed + i);
    const aSide: Side = flip ? 'dawn' : 'dusk';
    if (g.winner === aSide) wins++;
  }
  return (100 * wins) / n;
}
const M = Math.max(60, Math.round(N / 3));
console.log(`\n=== Tier gaps (${M} games each) ===`);
row('T1 vs T2 (T1 win %)', r1(series(tiers[1], tiers[2], M, 50000)), '70-78');
row('T1 vs T3 (T1 win %)', r1(series(tiers[1], tiers[3], M, 60000)), '85-92');
row('T2 vs T3 (T2 win %)', r1(series(tiers[2], tiers[3], M, 70000)), '~70-78');
