import { useMemo, useState } from 'react';
import { HEROES } from '../../data/heroes.generated';
import { currentAbility, positionRating } from '../../engine/heroModel';
import type { Player, Pos } from '../../engine/types';
import type { GameState } from '../App';
import { Attr, PlayerCard, POS_NAMES, Stars } from '../common';

export function Roster({ gs, update }: { gs: GameState; update: (p: Partial<GameState>) => void }) {
  const [pos, setPos] = useState<Pos | 0>(0);
  const [focus, setFocus] = useState<string | null>(gs.roster[0]);
  const [q, setQ] = useState('');
  const teamName = (p: Player) => (p.teamId ? gs.teams.find((t) => t.id === p.teamId)!.short : 'FA');
  const list = useMemo(() => gs.players
    .filter((p) => (!pos || p.pos === pos) && (!q || p.tag.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => currentAbility(b) - currentAbility(a)), [gs.players, pos, q]);
  const focused = gs.players.find((p) => p.id === focus);
  const setSlot = (p: Player) => {
    const roster = [...gs.roster];
    const existing = roster.indexOf(p.id);
    if (existing >= 0) roster[existing] = null;
    roster[p.pos - 1] = p.id;
    update({ roster });
  };
  return (
    <>
      <div className="topbar"><h1>Roster</h1><div className="spacer" /><span className="muted small">Pick one player per position</span></div>
      <div className="content">
        <div className="panel">
          <h2>Starting five</h2>
          <div className="row">
            {([1, 2, 3, 4, 5] as Pos[]).map((ps) => {
              const p = gs.players.find((x) => x.id === gs.roster[ps - 1]);
              return (
                <div key={ps} className={`slot ${p ? 'filled' : ''}`} onClick={() => p && setFocus(p.id)} style={{ cursor: 'pointer' }}>
                  <div className="pos">Pos {ps} · {POS_NAMES[ps]}</div>
                  <div><strong>{p?.tag ?? '—'}</strong> {p && <Stars value={currentAbility(p)} />}</div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="grid2" style={{ gridTemplateColumns: '1.1fr 1fr' }}>
          <div className="panel">
            <div className="row" style={{ marginBottom: 8 }}>
              {[0, 1, 2, 3, 4, 5].map((x) => <button key={x} className={`btn small ${pos === x ? 'on' : ''}`} onClick={() => setPos(x as Pos | 0)}>{x ? `Pos ${x}` : 'All'}</button>)}
              <input className="search" placeholder="Search player" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <table>
              <thead><tr><th>Player</th><th>Pos</th><th>Team</th><th>Age</th><th>Ability</th><th>Lane</th><th>Mech</th><th>Sense</th><th>Dec</th><th></th></tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className={`click ${focus === p.id ? 'sel' : ''}`} onClick={() => setFocus(p.id)}>
                    <td><strong>{p.tag}</strong> <span className="muted small">{p.nationality}</span></td>
                    <td>{p.pos}</td><td className="muted">{teamName(p)}</td><td>{p.age}</td>
                    <td><Stars value={currentAbility(p)} /> <span className="muted small">{Math.round(positionRating(p) * 10)}</span></td>
                    <td><Attr v={p.attrs.laning} /></td><td><Attr v={p.attrs.mechanics} /></td><td><Attr v={p.attrs.gameSense} /></td><td><Attr v={p.attrs.decisionMaking} /></td>
                    <td>{gs.roster.includes(p.id) ? <span className="pill">In five</span> : <button className="btn small" onClick={(e) => { e.stopPropagation(); setSlot(p); }}>Pick</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="note" style={{ marginTop: 8 }}>For this milestone you can pick anyone, including players signed to other teams. Contracts and transfers come later.</div>
          </div>
          <div className="panel">{focused ? <PlayerCard p={focused} heroes={HEROES} /> : <span className="muted">Select a player</span>}</div>
        </div>
      </div>
    </>
  );
}
