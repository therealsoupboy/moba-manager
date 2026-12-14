// Side-balance check: a team plays an identical copy of itself many times.
import { buildWorld } from '../src/data/world';
import { autoDraft, drafterSkill } from '../src/engine/draft';
import { simulateMatch } from '../src/engine/match';
import { Rng } from '../src/engine/rng';
import type { Strategy } from '../src/engine/types';
const world = buildWorld();
const P = new Map(world.players.map((p) => [p.id, p]));
const t = world.teams[Number(process.argv[3] ?? 3)];
const ps = t.playerIds.map((id) => P.get(id)!);
const strat: Strategy = { playstyle: 'teamfight', laneSetup: 'standard', aggression: 1, vision: 1, objectives: 1, supportFarm: 1, hgCaution: 1 };
const N = Number(process.argv[2] ?? 100);
let dawn = 0, len = 0;
const acc: Record<string, number> = {};
const add = (k: string, v: number) => (acc[k] = (acc[k] ?? 0) + v / N);
for (let i = 0; i < N; i++) {
  const rng = new Rng(9000 + i);
  const info = { players: ps, style: strat.playstyle, drafting: drafterSkill(ps) };
  const d = autoDraft(info, info, rng);
  // Same heroes both sides: swap drafts every other game.
  const heroes = i % 2 ? d.dawn : d.dusk;
  const r = simulateMatch({ dawn: { team: t, players: ps, heroes, strategy: strat }, dusk: { team: t, players: ps, heroes, strategy: strat }, seed: 9000 + i, recordFrames: false });
  if (r.winner === 'dawn') dawn++;
  len += r.duration / 60;
  for (const s of ['dawn', 'dusk'] as const) {
    const tm = r.teams[s];
    add(s + ' kills', tm.kills); add(s + ' towers', tm.towers); add(s + ' beh', tm.behemoths); add(s + ' shard', tm.shardkeepers); add(s + ' fightsWon', tm.fightsWon);
    add(s + ' nw10', r.graph[10] ? (s === 'dawn' ? r.graph[10].nwDawn : r.graph[10].nwDusk) : 0);
    add(s + ' nw20', r.graph[20] ? (s === 'dawn' ? r.graph[20].nwDawn : r.graph[20].nwDusk) : 0);
  }
  for (const [k, v] of Object.entries(r.debug ?? {})) if (k.includes('_g_') || k.includes('_t_')) add(k, v);
  for (const h of r.heroes) { add(`${h.side} p${h.pos} lh`, h.lastHits / r.duration * 600); add(`${h.side} p${h.pos} deaths`, h.deaths); }
  for (const [lane, res] of Object.entries(r.teams.dawn.laneResults)) add(lane + ' dawnLaneWin', res.startsWith('Dawn') ? 1 : res.startsWith('Dusk') ? -1 : 0);
}
console.log(acc);
console.log(`Mirror ${N} games: Dawn ${(100 * dawn / N).toFixed(1)}%, avg ${(len / N).toFixed(1)} min`);
