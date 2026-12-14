import { describe, expect, it } from 'vitest';
import { buildWorld } from '../src/data/world';
import { HEROES } from '../src/data/heroes.generated';
import { autoDraft, drafterSkill } from '../src/engine/draft';
import { simulateMatch } from '../src/engine/match';
import { Rng } from '../src/engine/rng';
import type { Strategy } from '../src/engine/types';

const world = buildWorld();
const P = new Map(world.players.map((p) => [p.id, p]));
const strat: Strategy = { playstyle: 'teamfight', laneSetup: 'standard', aggression: 1, vision: 1, objectives: 1, supportFarm: 1, hgCaution: 1 };
const roster = (i: number) => world.teams[i].playerIds.map((id) => P.get(id)!);

function play(a: number, b: number, seed: number, recordFrames = false) {
  const pa = roster(a), pb = roster(b);
  const d = autoDraft({ players: pa, style: strat.playstyle, drafting: drafterSkill(pa) }, { players: pb, style: strat.playstyle, drafting: drafterSkill(pb) }, new Rng(seed));
  return simulateMatch({
    dawn: { team: world.teams[a], players: pa, heroes: d.dawn, strategy: strat },
    dusk: { team: world.teams[b], players: pb, heroes: d.dusk, strategy: strat },
    seed, recordFrames,
  });
}

describe('data', () => {
  it('has the full hero pool with unique ids', () => {
    expect(HEROES.length).toBe(128);
    expect(new Set(HEROES.map((h) => h.id)).size).toBe(128);
  });
});

describe('draft', () => {
  it('gives each side 5 different heroes and no shared picks', () => {
    const pa = roster(0), pb = roster(1);
    const d = autoDraft({ players: pa, style: 'tempo', drafting: 12 }, { players: pb, style: 'scale', drafting: 12 }, new Rng(7));
    const ids = [...d.dawn, ...d.dusk].map((h) => h.id);
    expect(d.dawn.length).toBe(5);
    expect(d.dusk.length).toBe(5);
    expect(new Set(ids).size).toBe(10);
  });
});

describe('match', () => {
  it('is deterministic for the same seed', () => {
    const a = play(0, 3, 42), b = play(0, 3, 42);
    expect(a.winner).toBe(b.winner);
    expect(a.duration).toBe(b.duration);
    expect(a.events.length).toBe(b.events.length);
  });

  it('always finishes in a sensible time and records frames', () => {
    const r = play(1, 4, 5, true);
    expect(r.duration).toBeGreaterThan(15 * 60);
    expect(r.duration).toBeLessThan(80 * 60);
    expect(r.frames.length).toBeGreaterThanOrEqual(r.duration);
    expect(r.heroes.length).toBe(10);
  });

  it('lets a T1 team beat a T3 team most of the time', () => {
    let wins = 0;
    for (let i = 0; i < 20; i++) if (play(0, 6, 100 + i).winner === 'dawn') wins++;
    expect(wins).toBeGreaterThanOrEqual(14);
  });
});
