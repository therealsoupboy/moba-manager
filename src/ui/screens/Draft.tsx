import { useEffect, useMemo, useState } from 'react';
import { HEROES } from '../../data/heroes.generated';
import { META_STRENGTH } from '../../data/meta';
import { aiDraftAction, applyDraft, assignPositions, draftDone, heroById, heroValue, newDraft, taken, drafterSkill, type DraftSideInfo, type DraftState } from '../../engine/draft';
import { counterPressure, evaluateDraft } from '../../engine/draftEval';
import { Rng } from '../../engine/rng';
import type { HeroDef, Pos, Side, Strategy } from '../../engine/types';
import type { GameState, Setup } from '../App';
import { comfortLabel, POS_NAMES } from '../common';
import { StrategyEditor } from './Strategies';

interface Props { gs: GameState; setup: Setup; update: (p: Partial<GameState>) => void; onDone: (s: Setup) => void; onCancel: () => void; }

const ATTR_GROUPS: { id: HeroDef['attr']; name: string }[] = [
  { id: 'str', name: 'Strength' }, { id: 'agi', name: 'Agility' }, { id: 'int', name: 'Intelligence' }, { id: 'uni', name: 'Universal' },
];

export function DraftScreen({ gs, setup, update, onDone, onCancel }: Props) {
  const mySide = setup.mySide;
  const enemySide: Side = mySide === 'dawn' ? 'dusk' : 'dawn';
  const my = setup[mySide], them = setup[enemySide];
  const [first] = useState<Side>(() => (new Rng(setup.seed).chance(0.5) ? 'dawn' : 'dusk'));
  const [draft, setDraft] = useState<DraftState>(() => newDraft(first));
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState('');
  const [pendingHero, setPendingHero] = useState<string | null>(null);
  const [strategy, setStrategy] = useState<Strategy>(my.strategy);
  const [order, setOrder] = useState<HeroDef[] | null>(null);
  const rng = useMemo(() => new Rng(setup.seed ^ 0x5bd1e995), [setup.seed]);
  const info = (side: Side): DraftSideInfo => {
    const l = setup[side];
    return { players: l.players, style: side === mySide ? strategy.playstyle : l.strategy.playstyle, drafting: drafterSkill(l.players, l.team.drafterId) };
  };
  const done = draftDone(draft);
  const cur = draft.order[draft.step];
  const myTurn = !done && cur.side === mySide;
  const used = taken(draft);

  // AI turn
  useEffect(() => {
    if (done || cur.side === mySide) return;
    const id = setTimeout(() => {
      const act = aiDraftAction(draft, cur.side, info(cur.side), info(mySide), rng);
      applyDraft(draft, act.heroId, act.pos);
      setDraft({ ...draft });
      setTick((x) => x + 1);
    }, 550);
    return () => clearTimeout(id);
  }, [draft.step, done]);

  // Position assignment once the draft ends.
  useEffect(() => {
    if (done && !order) setOrder(assignPositions(draft.picks[mySide], my.players));
  }, [done]);

  const myPicks = draft.picks[mySide].map(heroById);
  const enemyPicks = draft.picks[enemySide].map(heroById);
  const openPos = ([1, 2, 3, 4, 5] as Pos[]).filter((p) => !draft.plannedPos[mySide].includes(p));

  // Coach suggestions (uses the captain's Drafting via noise-free ranking here).
  const suggestions = useMemo(() => {
    if (!myTurn) return [] as { h: HeroDef; v: number; pos?: Pos }[];
    const avail = HEROES.filter((h) => !used.has(h.id));
    if (cur.kind === 'pick') {
      return avail.map((h) => {
        let best = -99, bp: Pos = openPos[0];
        for (const p of openPos) { const v = heroValue(h, p, info(mySide), myPicks, enemyPicks); if (v > best) { best = v; bp = p; } }
        return { h, v: best, pos: bp };
      }).sort((a, b) => b.v - a.v).slice(0, 6);
    }
    const enemyOpen = ([1, 2, 3, 4, 5] as Pos[]).filter((p) => !draft.plannedPos[enemySide].includes(p));
    return avail.map((h): { h: HeroDef; v: number; pos?: Pos } => ({ h, v: Math.max(...enemyOpen.map((p) => (h.pos[p - 1] ? heroValue(h, p, info(enemySide), enemyPicks, myPicks) : -99))) }))
      .sort((a, b) => b.v - a.v).slice(0, 6);
  }, [draft.step, myTurn, strategy.playstyle]);
  const suggestIds = new Set(suggestions.map((s) => s.h.id));

  const choose = (id: string) => {
    if (!myTurn || used.has(id)) return;
    if (cur.kind === 'ban') { applyDraft(draft, id); setDraft({ ...draft }); return; }
    setPendingHero(id);
  };
  const confirmPick = (pos: Pos) => {
    if (!pendingHero) return;
    applyDraft(draft, pendingHero, pos);
    setPendingHero(null);
    setDraft({ ...draft });
  };

  const reportMine = evaluateDraft(myPicks, strategy.playstyle);
  const reportThem = evaluateDraft(enemyPicks, them.strategy.playstyle);
  const counters = counterPressure(myPicks, enemyPicks).notes.concat(counterPressure(enemyPicks, myPicks).notes.map((n) => `⚠ ${n}`));
  const filtered = HEROES.filter((h) => !q || h.name.toLowerCase().includes(q.toLowerCase()));

  const startMatch = () => {
    const heroes = order!;
    const mine = { ...my, heroes, strategy };
    const enemyHeroes = assignPositions(draft.picks[enemySide], them.players);
    const theirs = { ...them, heroes: enemyHeroes };
    update({ strategy });
    onDone({ ...setup, [mySide]: mine, [enemySide]: theirs } as Setup);
  };
  const swap = (i: number, j: number) => { if (!order) return; const o = [...order]; [o[i], o[j]] = [o[j], o[i]]; setOrder(o); };

  return (
    <>
      <div className="topbar">
        <h1>Draft · {my.team.short} vs {them.team.short}</h1>
        <span className={`pill ${mySide}`}>You are {mySide === 'dawn' ? 'Dawn' : 'Dusk'}</span>
        <span className="pill">{first === mySide ? 'You have first pick' : `${them.team.short} has first pick`}</span>
        <div className="spacer" />
        {!done && <span>{myTurn ? <strong style={{ color: 'var(--accent)' }}>Your {cur.kind}</strong> : <span className="muted">{them.team.short} is thinking…</span>}</span>}
        <button className="btn small" onClick={onCancel}>Leave</button>
      </div>
      <div className="content">
        <div className="panel">
          <div className="draft-seq">
            {draft.order.map((a, i) => {
              const side = a.side;
              const list = a.kind === 'ban' ? draft.bans[side] : draft.picks[side];
              const n = draft.order.slice(0, i + 1).filter((x) => x.side === side && x.kind === a.kind).length - 1;
              const hid = i < draft.step ? list[n] : undefined;
              return (
                <div key={i} className={`draft-step ${a.kind} ${side} ${i === draft.step ? 'cur' : ''}`}>
                  <div className="muted">{a.kind === 'ban' ? 'Ban' : 'Pick'} · {setup[side].team.short}</div>
                  <div style={{ fontWeight: 600, textDecoration: a.kind === 'ban' ? 'line-through' : undefined }}>{hid ? heroById(hid).name : ''}</div>
                </div>
              );
            })}
          </div>
        </div>
        {!done ? (
          <div className="grid2" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
            <div className="panel">
              <div className="row" style={{ marginBottom: 8 }}>
                <input className="search" placeholder="Search hero" value={q} onChange={(e) => setQ(e.target.value)} />
                <span className="note">Gold border = coach suggestion. Hover a hero for details.</span>
              </div>
              {pendingHero && (
                <div className="panel" style={{ background: 'var(--panel-2)' }}>
                  <div className="row"><strong>{heroById(pendingHero).name}</strong> — play as:
                    {openPos.filter((p) => heroById(pendingHero).pos[p - 1] > 0).map((p) => <button key={p} className="btn small" onClick={() => confirmPick(p)}>Pos {p} ({heroById(pendingHero).pos[p - 1]}/10)</button>)}
                    {openPos.filter((p) => heroById(pendingHero).pos[p - 1] > 0).length === 0 && <span className="warn">Doesn't fit any open position, but you can still take it:</span>}
                    {openPos.filter((p) => heroById(pendingHero).pos[p - 1] === 0).map((p) => <button key={p} className="btn small" onClick={() => confirmPick(p)}>Pos {p} (off-role)</button>)}
                    <button className="btn small" onClick={() => setPendingHero(null)}>Cancel</button>
                  </div>
                </div>
              )}
              {ATTR_GROUPS.map((g) => (
                <div key={g.id} style={{ marginBottom: 10 }}>
                  <div className="nav-title" style={{ padding: '4px 0' }}>{g.name.toUpperCase()}</div>
                  <div className="hero-grid">
                    {filtered.filter((h) => h.attr === g.id).map((h) => {
                      const isTaken = used.has(h.id);
                      const comfortBest = Math.max(...my.players.map((p, i) => (h.pos[i] ? p.comfort[h.id] ?? 0 : 0)));
                      const m = META_STRENGTH[h.id] ?? 0;
                      return (
                        <button key={h.id} disabled={isTaken || !myTurn} className={`hero-card ${isTaken ? 'taken' : ''} ${suggestIds.has(h.id) ? 'suggest' : ''}`}
                          onClick={() => choose(h.id)} title={`${h.name}\nPositions: ${h.pos.map((v, i) => (v ? `P${i + 1}:${v}` : '')).filter(Boolean).join(' ')}\nTraits: ${h.traits.join(', ')} · peak ${h.scaling}\nBest comfort on your team: ${comfortLabel(comfortBest)}`}>
                          <div style={{ fontWeight: 600 }}>{h.name}</div>
                          <div className="meta">{h.pos.map((v, i) => (v >= 6 ? i + 1 : '')).join('')} · {h.scaling}{m > 0.05 ? ' · meta' : m < -0.05 ? ' · weak' : ''}{comfortBest >= 76 ? ' · ★' : ''}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div>
              <div className="panel">
                <h2>Coach suggestions {cur.kind === 'ban' ? '(ban)' : '(pick)'}</h2>
                {myTurn ? suggestions.map((s) => (
                  <div key={s.h.id} className="row" style={{ marginBottom: 4 }}>
                    <button className="btn small" onClick={() => choose(s.h.id)}>{s.h.name}</button>
                    <span className="muted small">{s.pos ? `Pos ${s.pos} ${POS_NAMES[s.pos]}` : 'their best option'}</span>
                  </div>
                )) : <span className="muted">Waiting for {them.team.short}.</span>}
              </div>
              <DraftReportPanel title={`${my.team.short} (you)`} heroes={myPicks} report={reportMine} />
              <DraftReportPanel title={them.team.short} heroes={enemyPicks} report={reportThem} />
              {counters.length > 0 && <div className="panel"><h2>Counters</h2>{counters.slice(0, 8).map((c, i) => <div key={i} className="small">{c}</div>)}</div>}
            </div>
          </div>
        ) : order && (
          <div className="grid2">
            <div className="panel">
              <h2>Your lineup</h2>
              <table><tbody>
                {order.map((h, i) => {
                  const p = my.players[i];
                  const c = p.comfort[h.id] ?? 0;
                  return (
                    <tr key={h.id}>
                      <td className="muted">Pos {i + 1}</td><td><strong>{p.tag}</strong></td><td>{h.name}</td>
                      <td className="small" style={{ color: h.pos[i] >= 7 ? 'var(--good)' : h.pos[i] >= 5 ? 'var(--mid)' : 'var(--bad)' }}>fit {h.pos[i] || 0}/10</td>
                      <td className="small">{comfortLabel(c)}</td>
                      <td>{i > 0 && <button className="btn small" onClick={() => swap(i, i - 1)}>↑</button>}{i < 4 && <button className="btn small" onClick={() => swap(i, i + 1)}>↓</button>}</td>
                    </tr>
                  );
                })}
              </tbody></table>
              <div className="note" style={{ marginTop: 6 }}>Swap heroes between players if you want a different position split.</div>
              <h2 style={{ marginTop: 14 }}>Opponent</h2>
              <div>{assignPositions(draft.picks[enemySide], them.players).map((h, i) => <span key={h.id} className="tag">P{i + 1} {h.name}</span>)}</div>
              <div className="row" style={{ marginTop: 14 }}><button className="btn primary" onClick={startMatch}>Start match</button></div>
            </div>
            <div className="panel">
              <h2>Final strategy (last chance to change)</h2>
              <StrategyEditor strategy={strategy} onChange={setStrategy} familiarity={my.team.familiarity} />
              <DraftReportPanel title="Draft check" heroes={order} report={evaluateDraft(order, strategy.playstyle)} />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function DraftReportPanel({ title, heroes, report }: { title: string; heroes: HeroDef[]; report: ReturnType<typeof evaluateDraft> }) {
  return (
    <div className="panel">
      <h2>{title}</h2>
      <div className="row small">{heroes.map((h) => <span key={h.id} className="tag">{h.name}</span>)}</div>
      {heroes.length > 0 && (
        <div className="kv small" style={{ marginTop: 6 }}>
          <span className="muted">Viability</span><span>{Math.round(report.viability)}/100</span>
          <span className="muted">Synergy</span><span><div className="bar" style={{ width: 140 }}><div style={{ width: `${Math.min(100, report.synergy * 60)}%` }} /></div></span>
          <span className="muted">Strategy fit</span><span><div className="bar" style={{ width: 140 }}><div style={{ width: `${report.fit * 100}%` }} /></div></span>
          {report.flaws.length > 0 && <><span className="muted">Flaws</span><span className="warn">{report.flaws.join(', ')}</span></>}
          {report.combos.length > 0 && <><span className="muted">Combos</span><span>{report.combos.join('; ')}</span></>}
        </div>
      )}
    </div>
  );
}
