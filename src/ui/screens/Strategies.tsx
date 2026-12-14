import { LANE_SETUPS, PLAYSTYLES, TOGGLES } from '../../data/strategies';
import type { Player, Pos, Strategy } from '../../engine/types';
import type { GameState } from '../App';
import { POS_NAMES } from '../common';

export function StrategyEditor({ strategy, onChange, familiarity }: { strategy: Strategy; onChange: (s: Strategy) => void; familiarity?: Record<string, number> }) {
  return (
    <div className="stack">
      <div className="grid2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {PLAYSTYLES.map((p) => (
          <button key={p.id} className={`btn ${strategy.playstyle === p.id ? 'on' : ''}`} style={{ textAlign: 'left', padding: 10 }} onClick={() => onChange({ ...strategy, playstyle: p.id })} title={`${p.idea}\nNeeds: ${p.needs}\nCountered by: ${p.counter}`}>
            <div style={{ fontWeight: 700 }}>{p.name}</div>
            <div className="note">Peaks {p.peak[0]}-{p.peak[1]} min{familiarity ? ` · familiarity ${familiarity[p.id]}` : ''}</div>
          </button>
        ))}
      </div>
      <div className="row">
        <span className="muted">Lane setup</span>
        {LANE_SETUPS.map((l) => <button key={l.id} className={`btn small ${strategy.laneSetup === l.id ? 'on' : ''}`} title={l.desc} onClick={() => onChange({ ...strategy, laneSetup: l.id })}>{l.name}</button>)}
      </div>
      {TOGGLES.map((t) => (
        <div className="row" key={t.key}>
          <span className="muted" style={{ width: 230 }}>{t.name}</span>
          {t.levels.map((lv, i) => <button key={lv} className={`btn small ${(strategy as any)[t.key] === i ? 'on' : ''}`} onClick={() => onChange({ ...strategy, [t.key]: i } as Strategy)}>{lv}</button>)}
        </div>
      ))}
    </div>
  );
}

export function Strategies({ gs, update, playerById }: { gs: GameState; update: (p: Partial<GameState>) => void; playerById: Map<string, Player> }) {
  const style = PLAYSTYLES.find((p) => p.id === gs.strategy.playstyle)!;
  return (
    <>
      <div className="topbar"><h1>Strategies</h1><div className="spacer" /><span className="muted small">Set before the match; you can change it at the end of the draft</span></div>
      <div className="content">
        <div className="panel">
          <h2>Playstyle and team instructions</h2>
          <StrategyEditor strategy={gs.strategy} onChange={(s) => update({ strategy: s })} familiarity={gs.myTeam.familiarity} />
        </div>
        <div className="grid2">
          <div className="panel">
            <h2>{style.name}</h2>
            <div className="kv">
              <span className="muted">Idea</span><span>{style.idea}</span>
              <span className="muted">Needs</span><span>{style.needs}</span>
              <span className="muted">Countered by</span><span>{style.counter}</span>
              <span className="muted">Hero traits that fit</span><span>{style.fitTraits.join(', ')}</span>
            </div>
          </div>
          <div className="panel">
            <h2>Captain and draft</h2>
            <div className="stack">
              <label className="row">Captain (shotcaller)
                <select className="select" value={gs.captainPos} onChange={(e) => update({ captainPos: Number(e.target.value) as Pos })}>
                  {([1, 2, 3, 4, 5] as Pos[]).map((p) => {
                    const pl = gs.roster[p - 1] ? playerById.get(gs.roster[p - 1]!) : undefined;
                    return <option key={p} value={p}>Pos {p} {POS_NAMES[p]}{pl ? ` · ${pl.tag} (Leadership ${pl.attrs.leadership})` : ''}</option>;
                  })}
                </select>
              </label>
              <div className="note">The captain's Leadership affects shotcalling in the game. You draft yourself; the coach's suggestions use the captain's Drafting attribute.</div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
