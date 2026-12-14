# Obelisk Manager

An esports manager game for **Obelisk**, an original MOBA. Every hero, item, map feature and team
name is original; the game's mechanics are modelled on a 5v5 three-lane MOBA so the simulation
behaves like the real pro scene.

This is milestone 1: pick five players, set a strategy, draft against the AI in Captains Mode,
watch the match play out on a 2D map at 1x / 2x / 4x, then read the result and stats.

## Running it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev        # opens the game at http://localhost:5173
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Builds a static copy of the game into `dist/` (later wrapped for Steam) |
| `npm test` | Runs the automated checks (draft, determinism, match always ends, tier gaps) |
| `npm run calibrate 150` | Simulates many games and prints the numbers next to the benchmark targets |
| `npx tsx scripts/mirror.ts 200` | Side-balance check: a team plays a copy of itself |
| `npx tsx scripts/inspect.ts` | Prints a single game's timeline |

## How a match works

* The match is simulated second by second before it is shown, from a seed, so the same seed always
  gives the same game. The viewer then replays it. At 1x the clock runs 8 game seconds per real
  second, so a 40 minute game takes about 5 minutes; 4x takes just over a minute.
* There is no manager input once the game starts. Strategy and toggles are set in the draft.
* The outcome is built from the agreed weights: player skill 34, hero comfort 14, hero synergy 16,
  strategy 12, hero fit 10, randomness 14.
* Movement follows the heat-map model (`src/data/movement-model.json`): zone shares per position
  and phase, lane timings, fronts and objectives.

## Names used in game

| In game | Meaning |
| --- | --- |
| Dawn / Dusk | The two sides (bottom-left / top-right) |
| Obelisk | Each side's ancient; destroy it to win (or the other team calls GG) |
| Behemoth | The big neutral boss in the river pit; drops the Heartstone (extra life) |
| Shardkeeper | Mid-game neutral that gives a shard to the team that kills it |
| Veil | Smoke (hides a group moving on the map) |

## Project layout

```
src/data/      heroes, attributes and weights, strategies, map, teams and players
src/engine/    draft AI, hero/draft evaluation, the match simulation, tuning numbers
src/ui/        screens (Overview, Roster, Strategies, Heroes, Draft, Match, Result)
scripts/       calibration and inspection tools
tests/         automated checks
tools/         build-time helpers (hero table generator); never shipped with the game
```

All balance numbers live in `src/engine/tuning.ts`.

## Calibration (150 simulated games)

| Benchmark | Sim | Target |
| --- | --- | --- |
| Game length | 38.0 min | 35-44 |
| Total kills | 55 | 45-55 |
| First tower | ~9.5 min | 8.5-13 |
| Towers by 20:00 | ~5.6 | 5-7 |
| Team net worth at 10 / 20 / 30 | ~16.5k / 33k / 53k | 15k / 31k / 55k |
| Net worth gap at 25:00 | 11.1k | 6-12k |
| Team ahead at 20:00 wins | 78-82% | 70-78% |
| Shardkeeper kills | 1.7 | 1.5-2.5 |
| Behemoth kills | 1.7 | 2.0-2.8 (still low) |
| Observers per team | 14.5 | 13-18 (stock: 2 at start, +1 per 135 s, max 4) |
| Dawn win rate (mirror test, 200 games) | 52.5% | 50-54% |
| T1 vs T2 / T1 vs T3 / T2 vs T3 | 68% / 90-95% / 72-77% | 70-78 / 85-92 / 70-78 |

Still open: Behemoth is taken a bit too rarely, first blood happens before 3:00 in about 90% of
games (the questionnaire target is 55-70%), and tier gaps need more games per pairing to settle.
Randomness stays at the agreed 14% share.
