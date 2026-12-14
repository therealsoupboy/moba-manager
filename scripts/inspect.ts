// Prints a timeline of one simulated game for debugging. Run: npx tsx scripts/inspect.ts [seed]
import { buildWorld } from '../src/data/world';
import { autoDraft, drafterSkill } from '../src/engine/draft';
import { simulateMatch, formatClock } from '../src/engine/match';
import { Rng } from '../src/engine/rng';
import { TOWERS } from '../src/data/map';
import type { Strategy, Team } from '../src/engine/types';

const seed = Number(process.argv[2] ?? 7);
const ti = Number(process.argv[3] ?? 0), tj = Number(process.argv[4] ?? 1);
const world = buildWorld();
const P = new Map(world.players.map((p) => [p.id, p]));
const playersOf = (t: Team) => t.playerIds.map((id) => P.get(id)!);
const style = (t: Team) => (Object.entries(t.familiarity).sort((a, b) => b[1] - a[1])[0][0]) as Strategy['playstyle'];
const strat = (t: Team): Strategy => ({ playstyle: style(t), laneSetup: 'standard', aggression: 1, vision: 1, objectives: 1, supportFarm: 1, hgCaution: 1 });
const a = world.teams[ti], b = world.teams[tj];
const d = autoDraft({ players: playersOf(a), style: style(a), drafting: drafterSkill(playersOf(a)) }, { players: playersOf(b), style: style(b), drafting: drafterSkill(playersOf(b)) }, new Rng(seed));
const r = simulateMatch({ dawn: { team: a, players: playersOf(a), heroes: d.dawn, strategy: strat(a) }, dusk: { team: b, players: playersOf(b), heroes: d.dusk, strategy: strat(b) }, seed });
console.log(a.short, d.dawn.map((h) => h.name).join(', '));
console.log(b.short, d.dusk.map((h) => h.name).join(', '));
console.log('Winner', r.winner, 'in', formatClock(r.duration), r.endReason, 'kills', r.teams.dawn.kills, '-', r.teams.dusk.kills);
for (let m = 0; m < r.frames.length; m += 300) {
  const f = r.frames[m];
  const tasks: Record<string, number> = {};
  f.task.forEach((t) => (tasks[t] = (tasks[t] ?? 0) + 1));
  let tw = 0; for (let i = 0; i < TOWERS.length; i++) if (!(f.towers & (1 << i))) tw++;
  console.log(formatClock(f.t), 'K', f.kills.join('-'), 'NW', f.nw.join('-'), 'towersDown', tw, 'fronts', f.lanes.map((x) => x.toFixed(2)).join(','), JSON.stringify(tasks));
}
const counts: Record<string, number> = {};
for (const e of r.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
console.log(counts);
for (const e of r.events.filter((e) => e.t > Number(process.env.FROM ?? 0) && (process.env.ALL || e.type !== "kill")).slice(0, Number(process.env.MAXE ?? 60))) console.log(formatClock(e.t), e.type, e.text);
console.table(r.heroes.map((h) => ({ side: h.side, pos: h.pos, hero: h.heroName, k: h.kills, d: h.deaths, a: h.assists, gpm: h.gpm, xpm: h.xpm, lvl: h.level, nw: h.netWorth, lh: h.lastHits })));
console.log(r.debug)
