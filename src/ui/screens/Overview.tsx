import { useState } from 'react';
import type { MatchResult, Occasion } from '../../engine/match';
import { currentAbility, positionRating } from '../../engine/heroModel';
import type { Lineup, Player, Pos } from '../../engine/types';
import type { GameState, Screen, Setup } from '../App';
import { POS_NAMES, Stars, fmtClock } from '../common';
import { PLAYSTYLE_BY_ID } from '../../data/strategies';

interface Props {
  gs: GameState; update: (p: Partial<GameState>) => void; playerById: Map<string, Player>;
  go: (s: Screen) => void; onStart: (s: Setup) => void; result: MatchResult | null;
}

const teamRating = (ps: Player[]) => Math.round(ps.reduce((s, p, i) => s + positionRating(p, (i + 1) as Pos), 0) / ps.length * 10);

export function Overview({ gs, update, playerById, go, onStart, result }: Props) {
  const [side, setSide] = useState<'random' | 'dawn' | 'dusk'>('random');
  const opp = gs.teams.find((t) => t.id === gs.opponentId)!;
  const mine = gs.roster.map((id) => (id ? playerById.get(id) ?? null : null));
  const oppPlayers = opp.playerIds.map((id) => playerById.get(id)!);
  const clash = mine.filter((p) => p && p.teamId === opp.id);
  const ready = mine.every(Boolean) && clash.length === 0;
  const myStrength = ready ? teamRating(mine as Player[]) : 0;
  const oppStrength = teamRating(oppPlayers);

  const start = () => {
    const seed = Math.floor(Math.random() * 1e9);
    const mySide = side === 'random' ? (Math.random() < 0.5 ? 'dawn' : 'dusk') : side;
    const my: Lineup = { team: { ...gs.myTeam, playerIds: gs.roster as string[], captainId: gs.roster[gs.captainPos - 1]!, drafterId: gs.roster[gs.captainPos - 1]! }, players: mine as Player[], heroes: [], strategy: gs.strategy };
    const bestStyle = Object.entries(opp.familiarity).sort((a, b) => b[1] - a[1])[0][0] as any;
    const them: Lineup = { team: opp, players: oppPlayers, heroes: [], strategy: { playstyle: bestStyle, laneSetup: 'standard', aggression: 1, vision: 1, objectives: 1, supportFarm: 1, hgCaution: 1 } };
    onStart({ dawn: mySide === 'dawn' ? my : them, dusk: mySide === 'dawn' ? them : my, mySide, seed });
  };

  return (
    <>
      <div className="topbar"><h1>Overview</h1><div className="spacer" /><span className="muted small">Milestone 1 · exhibition match</span></div>
      <div className="content">
        <div className="grid2">
          <div className="panel">
            <h2>Next match</h2>
            <div className="stack">
              <label className="row">Opponent
                <select className="select" value={gs.opponentId} onChange={(e) => update({ opponentId: e.target.value })}>
                  {[1, 2, 3].map((tier) => (
                    <optgroup key={tier} label={`Tier ${tier}`}>
                      {gs.teams.filter((t) => t.tier === tier).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.short})</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="row">Occasion
                <select className="select" value={gs.occasion} onChange={(e) => update({ occasion: e.target.value as Occasion })}>
                  <option value="regular">League match</option>
                  <option value="playoff">Playoffs (LAN)</option>
                  <option value="final">Grand final</option>
                </select>
                <span className="note">Big occasions bring Stage Presence into play.</span>
              </label>
              <label className="row">Side
                <select className="select" value={side} onChange={(e) => setSide(e.target.value as any)}>
                  <option value="random">Coin toss</option><option value="dawn">Dawn (bottom-left)</option><option value="dusk">Dusk (top-right)</option>
                </select>
              </label>
              <div className="row">
                <span>Your strength <strong>{myStrength || '—'}</strong></span>
                <span>vs <strong>{opp.short}</strong> {oppStrength} <span className="muted">(Tier {opp.tier}, {opp.region}, plays {PLAYSTYLE_BY_ID[Object.entries(opp.familiarity).sort((a, b) => b[1] - a[1])[0][0] as keyof typeof PLAYSTYLE_BY_ID].name})</span></span>
              </div>
              {!mine.every(Boolean) && <div className="warn">Pick a player for every position on the Roster screen.</div>}
              {clash.length > 0 && <div className="warn">{clash.map((p) => p!.tag).join(', ')} play for {opp.short}. Pick someone else or another opponent.</div>}
              <div className="row"><button className="btn primary" disabled={!ready} onClick={start}>Go to draft</button>
                <button className="btn" onClick={() => go('strategies')}>Strategy: {PLAYSTYLE_BY_ID[gs.strategy.playstyle].name}</button></div>
            </div>
          </div>
          <div className="panel">
            <h2>Your five</h2>
            <table><tbody>
              {mine.map((p, i) => (
                <tr key={i}><td className="muted">Pos {i + 1}</td><td>{POS_NAMES[(i + 1) as Pos]}</td>
                  <td>{p ? <strong>{p.tag}</strong> : <span className="warn">empty</span>}</td>
                  <td>{p && <Stars value={currentAbility(p)} />}</td>
                  <td className="muted small">{p && (p.teamId ? gs.teams.find((t) => t.id === p.teamId)?.short : 'Free agent')}{p && gs.captainPos === i + 1 ? ' · Captain' : ''}</td></tr>
              ))}
            </tbody></table>
            <div className="row" style={{ marginTop: 10 }}><button className="btn" onClick={() => go('roster')}>Change roster</button></div>
          </div>
        </div>
        {result && (
          <div className="panel">
            <h2>Last result</h2>
            <div>{result.events[result.events.length - 1]?.text} after {fmtClock(result.duration)} ({result.teams.dawn.kills}-{result.teams.dusk.kills} kills).</div>
          </div>
        )}
        <div className="panel">
          <h2>How a match works</h2>
          <div className="note" style={{ fontSize: 13, lineHeight: 1.5 }}>
            You pick five players and a strategy, then draft against the AI in Captains Mode. Once the game starts it is down to the players:
            their attributes, hero comfort, the draft's synergy and counters, how well the heroes fit your strategy, and a share of luck decide it.
            Watch it on the 2D map at 1x, 2x or 4x, then see the result and stats.
          </div>
        </div>
      </div>
    </>
  );
}
