import { useEffect, useMemo, useState } from 'react';
import { HEROES } from '../../data/heroes.generated';
import { aiDraftAction, applyDraft, assignPositions, draftDone, heroById, heroValue, newDraft, taken, drafterSkill, type DraftSideInfo, type DraftState } from '../../engine/draft';
import { adviseStrategy, counterPressure, evaluateDraft } from '../../engine/draftEval';
import { PLAYSTYLE_BY_ID } from '../../data/strategies';
import { Rng } from '../../engine/rng';
import type { HeroDef, Pos, Side, Strategy } from '../../engine/types';
import type { GameState, Setup } from '../App';
import { comfortLabel, SCALING_NAMES } from '../common';

const SHORT_ROLE: Record<string, string> = { Carry: 'Carry', Mid: 'Mid', Offlane: 'Off', 'Soft support': 'Sup 4', 'Hard support': 'Sup 5' };
import { coachReasons, HeroDetail, HeroPortrait, roleWords, TraitTags } from '../heroUi';
import { StrategyEditor } from './Strategies';

interface Props { gs: GameState; setup: Setup; update: (p: Partial<GameState>) => void; onDone: (s: Setup) => void; onCancel: () => void; }

/** Placeholder Head Coach until staff exist: Drafting 14. */
const COACH_DRAFTING = 14;
type Drafter = 'gm' | 'coach' | 'captain';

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
  const [viewing, setViewing] = useState<string | null>(null);
  const [drafter, setDrafter] = useState<Drafter | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [strategy, setStrategy] = useState<Strategy>(my.strategy);
  const [order, setOrder] = useState<HeroDef[] | null>(null);
  const rng = useMemo(() => new Rng(setup.seed ^ 0x5bd1e995), [setup.seed]);
  const info = (side: Side): DraftSideInfo => {
    const l = setup[side];
    const drafting = side === mySide && drafter === 'coach' ? COACH_DRAFTING : drafterSkill(l.players, l.team.drafterId);
    return { players: l.players, style: side === mySide ? strategy.playstyle : l.strategy.playstyle, drafting };
  };
  const done = draftDone(draft);
  const cur = draft.order[draft.step];
  const auto = drafter !== null && drafter !== 'gm';
  const myTurn = !done && cur.side === mySide && drafter === 'gm';
  const used = taken(draft);

  // AI turn
  useEffect(() => {
    if (done || !drafter || (cur.side === mySide && !auto)) return;
    const id = setTimeout(() => {
      const act = aiDraftAction(draft, cur.side, info(cur.side), info(mySide), rng);
      if (cur.side === mySide) {
        const h = heroById(act.heroId);
        const why = coachReasons(h, cur.kind, my.players, them.players, draft.picks[mySide].map(heroById), draft.picks[enemySide].map(heroById));
        setLog((l) => [`${cur.kind === 'ban' ? 'Ban' : 'Pick'} ${h.name}: ${why.join(', ')}`, ...l]);
      }
      applyDraft(draft, act.heroId, act.pos);
      setDraft({ ...draft });
      setTick((x) => x + 1);
    }, cur.side === mySide ? 1100 : 550);
    return () => clearTimeout(id);
  }, [draft.step, done, drafter]);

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
    setViewing(null);
    if (cur.kind === 'ban') { applyDraft(draft, id); setDraft({ ...draft }); return; }
    // No role is chosen at pick time: the roles are set after the draft, so flex picks stay open.
    // Internally we note the most likely role so the coach's later suggestions stay sensible.
    const h = heroById(id);
    let bp: Pos = openPos[0] ?? 5, best = -99;
    for (const p of openPos) { const v = heroValue(h, p, info(mySide), myPicks, enemyPicks); if (v > best) { best = v; bp = p; } }
    applyDraft(draft, id, bp);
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
  const advice = useMemo(() => (done ? adviseStrategy(order ?? myPicks, enemyPicks, my.team.familiarity, drafter === 'coach' ? COACH_DRAFTING : drafterSkill(my.players, my.team.drafterId), setup.seed) : []), [done, order]);
  // When the coach or captain drafted, they also set the plan they recommend.
  useEffect(() => { if (auto && advice.length) setStrategy((st) => ({ ...st, playstyle: advice[0].style })); }, [advice]);
  const captain = my.players.find((p) => p.id === my.team.drafterId) ?? my.players[4];
  const swap = (i: number, j: number) => { if (!order) return; const o = [...order]; [o[i], o[j]] = [o[j], o[i]]; setOrder(o); };

  return (
    <>
      <div className="topbar">
        <h1>Draft · {my.team.short} vs {them.team.short}</h1>
        <span className={`pill ${mySide}`}>You are {mySide === 'dawn' ? 'Dawn' : 'Dusk'}</span>
        <span className="pill">{first === mySide ? 'You have first pick' : `${them.team.short} has first pick`}</span>
        <div className="spacer" />
        {!done && drafter && <span>{myTurn ? <strong style={{ color: 'var(--accent)' }}>Your {cur.kind}</strong> : cur.side === mySide ? <span className="muted">{drafter === 'coach' ? 'Your head coach' : captain.tag} is choosing…</span> : <span className="muted">{them.team.short} is thinking…</span>}</span>}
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
        {!drafter ? (
          <div className="panel" style={{ maxWidth: 760 }}>
            <h2>Who drafts?</h2>
            <p className="muted small" style={{ marginTop: 0 }}>Choose who runs the picks and bans for this game. The coach or captain drafts with their own Drafting skill, so a weaker drafter makes more mistakes.</p>
            {([
              { id: 'gm', name: 'You (GM)', who: 'You make every pick and ban. Your coach still gives suggestions with reasons.' },
              { id: 'coach', name: 'Head coach', who: `Drafting ${COACH_DRAFTING}. Drafts for you and sets the game plan they recommend.` },
              { id: 'captain', name: `Captain: ${captain.tag}`, who: `Drafting ${captain.attrs.drafting}. Drafts for you and sets the game plan they recommend.` },
            ] as { id: Drafter; name: string; who: string }[]).map((o) => (
              <div key={o.id} className="coach-pick row">
                <div style={{ flex: 1 }}><strong>{o.name}</strong><div className="small muted">{o.who}</div></div>
                <button className="btn primary small" onClick={() => setDrafter(o.id)}>Start draft</button>
              </div>
            ))}
            <div className="note">You can still change the lineup and the final plan after the draft.</div>
          </div>
        ) : !done ? (
          <div className="grid2" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
            <div className="panel">
              <div className="row" style={{ marginBottom: 8 }}>
                <input className="search" placeholder="Search hero" value={q} onChange={(e) => setQ(e.target.value)} />
                <span className="note">Click a hero to see details, then pick or ban it. Gold border = coach suggestion.</span>
              </div>
              {ATTR_GROUPS.map((g) => (
                <div key={g.id} style={{ marginBottom: 10 }}>
                  <div className="nav-title" style={{ padding: '4px 0' }}>{g.name.toUpperCase()}</div>
                  <div className="hero-grid">
                    {filtered.filter((h) => h.attr === g.id).map((h) => {
                      const isTaken = used.has(h.id);
                      return (
                        <button key={h.id} disabled={isTaken} className={`hero-card ${isTaken ? 'taken' : ''} ${myTurn && suggestIds.has(h.id) ? 'suggest' : ''}`}
                          onClick={() => setViewing(h.id)}>
                          <HeroPortrait hero={h} size={30} />
                          <span>
                            <span className="hc-name">{h.name}</span>
                            <span className="meta" title="Best roles and when the hero peaks">{roleWords(h).main.map((r) => SHORT_ROLE[r]).join(' / ') || 'Flex'} · {SCALING_NAMES[h.scaling]} peak</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div>
              <div className="panel">
                <h2>{auto ? 'Draft calls' : `Coach suggestions ${cur.kind === 'ban' ? '(ban)' : '(pick)'}`}</h2>
                {myTurn ? suggestions.map((s) => (
                  <div key={s.h.id} style={{ marginBottom: 6 }}>
                    <button className="btn small" onClick={() => setViewing(s.h.id)}>{s.h.name}</button>
                    <span className="muted small" style={{ marginLeft: 8 }}>{coachReasons(s.h, cur.kind, my.players, them.players, myPicks, enemyPicks).join(' · ')}</span>
                  </div>
                )) : auto ? <div><div className="muted small" style={{ marginBottom: 6 }}>{drafter === 'coach' ? 'Your head coach' : captain.tag} is drafting. Their reasoning:</div>{log.map((x, i) => <div key={i} className="small" style={{ marginBottom: 4 }}>{x}</div>)}</div> : <span className="muted">Waiting for {them.team.short}.</span>}
              </div>
              <DraftReportPanel title="Your heroes" heroes={myPicks} report={reportMine} onView={setViewing} />
              <DraftReportPanel title={`${them.team.short} heroes`} heroes={enemyPicks} report={reportThem} onView={setViewing} />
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
                      <td className="small" style={{ color: h.pos[i] >= 8 ? 'var(--good)' : h.pos[i] >= 5 ? 'var(--mid)' : 'var(--bad)' }}>{h.pos[i] >= 8 ? 'Main role' : h.pos[i] >= 5 ? 'Flex' : h.pos[i] > 0 ? 'Unusual' : 'Off-role'}</td>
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
              <h2>Final team talk</h2>
              <p className="muted small" style={{ marginTop: 0 }}>Your coach's read on both drafts, your team's familiarity and the matchup. Apply a suggestion or set the plan yourself.</p>
              {advice.slice(0, 3).map((a, i) => (
                <div key={a.style} className={`coach-pick ${i === 0 ? 'top' : ''}`}>
                  <div className="row"><strong>{i === 0 ? 'Coach recommends: ' : ''}{PLAYSTYLE_BY_ID[a.style].name}</strong><div className="spacer" />
                    {strategy.playstyle === a.style ? <span className="good">Selected</span> : <button className="btn small" onClick={() => setStrategy({ ...strategy, playstyle: a.style })}>Use this</button>}</div>
                  <div className="small muted">{a.reasons.join(', ')}.</div>
                </div>
              ))}
              <h2 style={{ marginTop: 14 }}>Strategy and toggles</h2>
              <StrategyEditor strategy={strategy} onChange={setStrategy} familiarity={my.team.familiarity} />
              <DraftReportPanel title="Draft check" heroes={order} report={evaluateDraft(order, strategy.playstyle)} onView={setViewing} />
            </div>
          </div>
        )}
      </div>
      {viewing && (
        <HeroDetail hero={heroById(viewing)} players={my.players} onClose={() => setViewing(null)}
          action={myTurn && !used.has(viewing) ? { label: cur.kind === 'ban' ? 'Ban hero' : 'Pick hero', onClick: () => choose(viewing) } : undefined} />
      )}
    </>
  );
}

function DraftReportPanel({ title, heroes, report, onView }: { title: string; heroes: HeroDef[]; report: ReturnType<typeof evaluateDraft>; onView?: (id: string) => void }) {
  return (
    <div className="panel">
      <h2>{title}</h2>
      {heroes.length === 0 && <span className="muted small">No heroes yet.</span>}
      {heroes.map((h) => (
        <div key={h.id} className="team-hero">
          <button className="btn" style={{ padding: 0, border: 0 }} onClick={() => onView?.(h.id)}><HeroPortrait hero={h} size={36} /></button>
          <div><div style={{ fontWeight: 600 }}>{h.name}</div><div className="small"><TraitTags hero={h} /></div></div>
        </div>
      ))}
      {heroes.length > 0 && (
        <div className="kv small" style={{ marginTop: 8 }}>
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
