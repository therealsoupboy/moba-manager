import { useMemo, useState } from 'react';
import { HEROES } from '../data/heroes.generated';
import { buildWorld } from '../data/world';
import { PLAYSTYLES } from '../data/strategies';
import type { MatchResult, Occasion } from '../engine/match';
import type { HeroDef, Lineup, Player, PlaystyleId, Pos, Strategy, Team } from '../engine/types';
import { Overview } from './screens/Overview';
import { Roster } from './screens/Roster';
import { Strategies } from './screens/Strategies';
import { HeroesScreen } from './screens/Heroes';
import { DraftScreen } from './screens/Draft';
import { MatchView } from './screens/MatchView';
import { ResultScreen } from './screens/Result';

export type Screen = 'overview' | 'roster' | 'strategies' | 'heroes' | 'draft' | 'match' | 'result';

export interface GameState {
  players: Player[];
  teams: Team[];
  myTeam: Team;
  roster: (string | null)[]; // player ids for pos 1-5
  strategy: Strategy;
  captainPos: Pos;
  drafter: 'manager' | 'captain';
  opponentId: string;
  occasion: Occasion;
}

const MY_FAMILIARITY = Object.fromEntries(PLAYSTYLES.map((p) => [p.id, 60])) as Record<PlaystyleId, number>;

function initialState(): GameState {
  const world = buildWorld();
  const fa = world.players.filter((p) => !p.teamId);
  // Start with a T2-level squad of free agents (the user can swap anyone in).
  const roster = ([1, 2, 3, 4, 5] as Pos[]).map((pos) => fa.filter((p) => p.pos === pos)[1]?.id ?? null);
  const myTeam: Team = { id: 'me', name: 'Your Team', short: 'YOU', tier: 2, region: 'Western Europe', color: '#e2384d', playerIds: [], familiarity: MY_FAMILIARITY };
  return {
    players: world.players, teams: world.teams, myTeam, roster,
    strategy: { playstyle: 'teamfight', laneSetup: 'standard', aggression: 1, vision: 1, objectives: 1, supportFarm: 1, hgCaution: 1 },
    captainPos: 5, drafter: 'manager', opponentId: world.teams[3].id, occasion: 'regular',
  };
}

export function App() {
  const [gs, setGs] = useState<GameState>(initialState);
  const [screen, setScreen] = useState<Screen>('overview');
  const [lineups, setLineups] = useState<{ dawn: Lineup; dusk: Lineup; mySide: 'dawn' | 'dusk'; seed: number } | null>(null);
  const [result, setResult] = useState<MatchResult | null>(null);
  const playerById = useMemo(() => new Map(gs.players.map((p) => [p.id, p])), [gs.players]);
  const update = (patch: Partial<GameState>) => setGs((s) => ({ ...s, ...patch }));
  const inMatch = screen === 'draft' || screen === 'match';

  const nav: { group: string; items: { id: Screen | string; label: string; icon: string }[] }[] = [
    { group: 'HOME', items: [{ id: 'overview', label: 'Overview', icon: '▦' }, { id: 'calendar', label: 'Calendar', icon: '▤' }] },
    { group: 'TEAM', items: [{ id: 'roster', label: 'Roster', icon: '☰' }, { id: 'staff', label: 'Staff', icon: '◎' }, { id: 'training', label: 'Training', icon: '⚑' }, { id: 'strategies', label: 'Strategies', icon: '◉' }, { id: 'heroes', label: 'Heroes & Meta', icon: '⛉' }] },
    { group: 'MARKET', items: [{ id: 'scouting', label: 'Scouting', icon: '⌕' }, { id: 'negotiations', label: 'Negotiations', icon: '✎' }] },
    { group: 'COMPETITION', items: [{ id: 'championships', label: 'Championships', icon: '♛' }, { id: 'teamcenter', label: 'Team Center', icon: '▥' }, { id: 'scene', label: 'Competitive Scene', icon: '◍' }] },
    { group: 'CLUB', items: [{ id: 'org', label: 'Organization', icon: '▣' }, { id: 'finances', label: 'Finances', icon: '$' }] },
  ];
  const live: Screen[] = ['overview', 'roster', 'strategies', 'heroes'];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">OBELISK <span>MANAGER</span></div>
        {nav.map((g) => (
          <div className="nav-group" key={g.group}>
            <div className="nav-title">{g.group}</div>
            {g.items.map((it) => {
              const enabled = live.includes(it.id as Screen) && !inMatch;
              return (
                <button key={it.id} className={`nav-item ${screen === it.id ? 'active' : ''}`} disabled={!enabled} onClick={() => setScreen(it.id as Screen)}>
                  <span style={{ width: 16, textAlign: 'center' }}>{it.icon}</span>{it.label}
                  {!live.includes(it.id as Screen) && <span className="soon">later</span>}
                </button>
              );
            })}
          </div>
        ))}
        {inMatch && <div className="note" style={{ padding: 10 }}>Menus are locked while a match is in progress.</div>}
      </aside>
      <main className="main">
        {screen === 'overview' && <Overview gs={gs} update={update} playerById={playerById} go={setScreen}
          onStart={(l) => { setLineups(l); setScreen('draft'); }} result={result} />}
        {screen === 'roster' && <Roster gs={gs} update={update} />}
        {screen === 'strategies' && <Strategies gs={gs} update={update} playerById={playerById} />}
        {screen === 'heroes' && <HeroesScreen heroes={HEROES} />}
        {screen === 'draft' && lineups && <DraftScreen gs={gs} setup={lineups} update={update}
          onDone={(l) => { setLineups(l); setScreen('match'); }} onCancel={() => setScreen('overview')} />}
        {screen === 'match' && lineups && <MatchView setup={lineups} occasion={gs.occasion} onFinish={(r) => { setResult(r); setScreen('result'); }} />}
        {screen === 'result' && lineups && result && <ResultScreen result={result} setup={lineups} onBack={() => setScreen('overview')} />}
      </main>
    </div>
  );
}

export type Setup = { dawn: Lineup; dusk: Lineup; mySide: 'dawn' | 'dusk'; seed: number };
export const heroList: HeroDef[] = HEROES;
