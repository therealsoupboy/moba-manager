import type { MatchResult } from '../../engine/match';
import type { Side } from '../../engine/types';
import type { Setup } from '../App';
import { fmtClock, k } from '../common';
import { SIDE_COLOR } from '../mapRender';

export function ResultScreen({ result, setup, onBack }: { result: MatchResult; setup: Setup; onBack: () => void }) {
  const mine = setup.mySide;
  const won = result.winner === mine;
  const name = (s: Side) => setup[s].team.name;
  const keyTypes = new Set(['firstblood', 'tower', 'barracks', 'behemoth', 'shardkeeper', 'highground', 'gg', 'end', 'megacreeps', 'lane', 'buyback']);
  const bigFights = result.events.filter((e) => e.type === 'fight');
  return (
    <>
      <div className="topbar">
        <h1>Result</h1>
        <div className="spacer" />
        <button className="btn primary" onClick={onBack}>Back to overview</button>
      </div>
      <div className="content">
        <div className="panel" style={{ borderColor: won ? 'var(--good)' : 'var(--bad)' }}>
          <div className="big-result" style={{ color: won ? 'var(--good)' : 'var(--bad)' }}>{won ? 'Victory' : 'Defeat'}</div>
          <div className="row" style={{ fontSize: 16 }}>
            <span style={{ color: SIDE_COLOR.dawn }}>{name('dawn')}</span>
            <strong>{result.teams.dawn.kills} – {result.teams.dusk.kills}</strong>
            <span style={{ color: SIDE_COLOR.dusk }}>{name('dusk')}</span>
            <span className="muted">· {fmtClock(result.duration)} · {result.endReason === 'gg' ? `${name(result.winner === 'dawn' ? 'dusk' : 'dawn')} called GG` : 'Obelisk destroyed'}</span>
          </div>
        </div>
        {(['dawn', 'dusk'] as Side[]).map((s) => (
          <div className="panel" key={s}>
            <h2 style={{ color: SIDE_COLOR[s] }}>{name(s)}{s === mine ? ' (you)' : ''} {result.winner === s ? '· winner' : ''}</h2>
            <table>
              <thead><tr><th>Pos</th><th>Player</th><th>Hero</th><th>Rating</th><th>K</th><th>D</th><th>A</th><th>LH/DN</th><th>GPM</th><th>XPM</th><th>Net worth</th><th>Lvl</th><th>Hero dmg</th><th>Tower dmg</th><th>Healing</th><th>Obs/Sen</th><th>Dewards</th><th>Stacks</th><th>BB</th></tr></thead>
              <tbody>
                {result.heroes.filter((h) => h.side === s).map((h) => (
                  <tr key={h.idx}>
                    <td>{h.pos}</td><td><strong>{h.playerTag}</strong></td><td>{h.heroName}</td>
                    <td style={{ color: h.rating >= 7.5 ? 'var(--good)' : h.rating >= 6.5 ? 'var(--ok)' : h.rating >= 5.5 ? 'var(--mid)' : 'var(--bad)', fontWeight: 700 }}>{h.rating.toFixed(1)}</td>
                    <td>{h.kills}</td><td>{h.deaths}</td><td>{h.assists}</td><td>{h.lastHits}/{h.denies}</td><td>{h.gpm}</td><td>{h.xpm}</td><td>{k(h.netWorth)}</td><td>{h.level}</td>
                    <td>{k(h.heroDamage)}</td><td>{k(h.towerDamage)}</td><td>{k(h.healing)}</td><td>{h.obsPlaced}/{h.sentriesPlaced}</td><td>{h.wardsKilled}</td><td>{h.stacks}</td><td>{h.buybacks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <div className="grid2">
          <div className="panel">
            <h2>Net worth and XP lead</h2>
            <LeadGraph result={result} />
          </div>
          <div className="panel">
            <h2>Team stats</h2>
            <table>
              <thead><tr><th></th><th style={{ color: SIDE_COLOR.dawn }}>{setup.dawn.team.short}</th><th style={{ color: SIDE_COLOR.dusk }}>{setup.dusk.team.short}</th></tr></thead>
              <tbody>
                {([
                  ['Kills', 'kills'], ['Towers', 'towers'], ['Barracks', 'barracks'], ['Behemoth', 'behemoths'], ['Shardkeepers', 'shardkeepers'],
                  ['Smokes', 'smokes'], ['Fights won', 'fightsWon'], ['Net worth', 'netWorth'], ['XP', 'xp'],
                ] as const).map(([label, key]) => (
                  <tr key={key}><td className="muted">{label}</td><td>{key === 'netWorth' || key === 'xp' ? k(result.teams.dawn[key]) : result.teams.dawn[key]}</td><td>{key === 'netWorth' || key === 'xp' ? k(result.teams.dusk[key]) : result.teams.dusk[key]}</td></tr>
                ))}
                {(['top', 'mid', 'bot'] as const).map((l) => <tr key={l}><td className="muted">{l} lane at 10:00</td><td colSpan={2}>{result.teams.dawn.laneResults[l] || '—'}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
        <div className="grid2">
          <div className="panel">
            <h2>Key moments</h2>
            <div className="feed" style={{ maxHeight: 420 }}>
              {result.events.filter((e) => keyTypes.has(e.type) || (e.type === 'fight')).map((e, i) => (
                <div key={i}><span className="muted">{fmtClock(e.t)}</span> <span style={{ color: e.side ? SIDE_COLOR[e.side] : undefined }}>{e.text}</span></div>
              ))}
            </div>
            <div className="note" style={{ marginTop: 6 }}>{bigFights.length} notable fights.</div>
          </div>
          <div className="panel">
            <h2>Draft review</h2>
            {(['dawn', 'dusk'] as Side[]).map((s) => {
              const d = result.draft[s];
              return (
                <div key={s} style={{ marginBottom: 10 }}>
                  <div style={{ color: SIDE_COLOR[s], fontWeight: 700 }}>{setup[s].team.short} · {setup[s].heroes.map((h) => h.name).join(', ')}</div>
                  <div className="small">Viability {Math.round(d.viability)}/100 · strategy fit {Math.round(d.fit * 100)}% · synergy {d.synergy.toFixed(2)}{d.flaws.length ? ` · flaws: ${d.flaws.join(', ')}` : ''}</div>
                  {d.combos.length > 0 && <div className="small muted">Combos: {d.combos.join('; ')}</div>}
                  {d.counterNotes.slice(0, 4).map((n, i) => <div key={i} className="small muted">{n}</div>)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}

function LeadGraph({ result }: { result: MatchResult }) {
  const W = 560, H = 220, pad = 30;
  const pts = result.graph;
  if (pts.length < 2) return null;
  const maxT = pts[pts.length - 1].t;
  const maxAbs = Math.max(2000, ...pts.map((p) => Math.abs(p.nwDawn - p.nwDusk)), ...pts.map((p) => Math.abs(p.xpDawn - p.xpDusk)));
  const x = (t: number) => pad + ((W - pad * 2) * t) / maxT;
  const y = (v: number) => H / 2 - ((H / 2 - 12) * v) / maxAbs;
  const line = (f: (p: (typeof pts)[number]) => number) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(f(p)).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }}>
      <rect x={pad} y={0} width={W - pad * 2} height={H / 2} fill="rgba(63,196,138,0.05)" />
      <rect x={pad} y={H / 2} width={W - pad * 2} height={H / 2} fill="rgba(224,96,63,0.05)" />
      <line x1={pad} x2={W - pad} y1={H / 2} y2={H / 2} stroke="#33445c" />
      {[10, 20, 30, 40, 50, 60, 70].filter((m) => m * 60 < maxT).map((m) => <g key={m}><line x1={x(m * 60)} x2={x(m * 60)} y1={0} y2={H} stroke="#1f2b3b" /><text x={x(m * 60)} y={H - 2} fontSize="10" fill="#8794a8" textAnchor="middle">{m}</text></g>)}
      <path d={line((p) => p.xpDawn - p.xpDusk)} fill="none" stroke="#6aa8ff" strokeWidth="1.5" strokeDasharray="4 3" />
      <path d={line((p) => p.nwDawn - p.nwDusk)} fill="none" stroke="#e0b84a" strokeWidth="2.2" />
      <text x={pad + 4} y={12} fontSize="10" fill="#3fc48a">Dawn ahead ▲ {k(maxAbs)}</text>
      <text x={pad + 4} y={H - 14} fontSize="10" fill="#e0603f">Dusk ahead ▼</text>
      <text x={W - pad} y={12} fontSize="10" fill="#e0b84a" textAnchor="end">— net worth</text>
      <text x={W - pad} y={24} fontSize="10" fill="#6aa8ff" textAnchor="end">- - XP</text>
    </svg>
  );
}
