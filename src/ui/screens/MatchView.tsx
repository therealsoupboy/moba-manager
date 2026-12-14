import { useEffect, useMemo, useRef, useState } from 'react';
import { simulateMatch, type Frame, type MatchResult, type Occasion } from '../../engine/match';
import { HeroPortrait } from '../heroUi';
import type { Side } from '../../engine/types';
import type { Setup } from '../App';
import { fmtClock, k } from '../common';
import { drawFrame, drawStaticMap, SIDE_COLOR, type HeroLabel } from '../mapRender';

/** Game seconds shown per real second at 1x. A 40-minute game takes about 5 minutes at 1x. */
export const BASE_RATE = 8;

export function MatchView({ setup, occasion, onFinish }: { setup: Setup; occasion: Occasion; onFinish: (r: MatchResult) => void }) {
  const result = useMemo(() => simulateMatch({ dawn: setup.dawn, dusk: setup.dusk, seed: setup.seed, occasion }), [setup, occasion]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bg = useRef<HTMLCanvasElement | null>(null);
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [t, setT] = useState(0);
  const [names, setNames] = useState(true);
  const [hl, setHl] = useState<number | null>(null);
  const [tab, setTab] = useState<'board' | 'nw'>('board');
  const tRef = useRef(0);
  const last = result.frames.length - 1;
  const labels: HeroLabel[] = useMemo(() => [...setup.dawn.heroes.map((h, i) => ({ pos: i + 1, name: h.name, side: 'dawn' as Side })), ...setup.dusk.heroes.map((h, i) => ({ pos: i + 1, name: h.name, side: 'dusk' as Side }))], [setup]);

  useEffect(() => {
    const c = canvas.current!;
    const size = Math.round(Math.min(760, c.clientWidth || 760) * (window.devicePixelRatio || 1));
    c.width = size; c.height = size;
    bg.current = drawStaticMap(size);
    let raf = 0, prev = performance.now();
    const loop = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - prev) / 1000)); prev = now;
      if (!pausedRef.current) tRef.current = Math.min(last, tRef.current + dt * BASE_RATE * speedRef.current);
      const i = Math.max(0, Math.min(last, Math.floor(tRef.current))), f = Math.max(0, tRef.current - i);
      const a = result.frames[i], b = result.frames[Math.min(last, i + 1)];
      drawFrame(c.getContext('2d')!, bg.current!, a, b, f, labels, hlRef.current, namesRef.current);
      setT((old) => (Math.floor(old) !== i ? tRef.current : old));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [result]);
  const speedRef = useRef(speed); speedRef.current = speed;
  const pausedRef = useRef(paused); pausedRef.current = paused;
  const hlRef = useRef(hl); hlRef.current = hl;
  const namesRef = useRef(names); namesRef.current = names;

  const highlights = useMemo(() => buildHighlights(result, setup), [result]);
  // Each pop-up stays about 3 real seconds whatever the speed.
  const live = highlights.filter((h) => t >= h.t && t < h.t + 3 * BASE_RATE * speed).slice(-2);
  const frame = result.frames[Math.floor(t)];
  const over = Math.floor(t) >= last;
  const shown = result.events.filter((e) => e.t <= t);
  const kd = useMemo(() => {
    const kills = Array(10).fill(0), deaths = Array(10).fill(0);
    for (const e of shown) if ((e.type === 'kill' || e.type === 'firstblood') && e.heroes && !e.text.includes('Heartstone')) { kills[e.heroes[0]]++; deaths[e.heroes[1]]++; }
    return { kills, deaths };
  }, [shown.length]);
  const lead = frame.nw[0] - frame.nw[1];
  const team = (s: Side) => setup[s].team;
  const mine = setup.mySide;

  return (
    <>
      <div className="topbar">
        <div className="score">
          <span className="dawn">{team('dawn').short}{mine === 'dawn' ? ' (you)' : ''}</span>
          <span>{frame.kills[0]} – {frame.kills[1]}</span>
          <span className="dusk">{team('dusk').short}{mine === 'dusk' ? ' (you)' : ''}</span>
        </div>
        <span className="pill" style={{ fontSize: 16 }}>{fmtClock(frame.t)}</span>
        <span className={lead >= 0 ? 'dawn' : 'dusk'}>Net worth lead {k(Math.abs(lead))} {lead >= 0 ? team('dawn').short : team('dusk').short}</span>
        <div className="spacer" />
        <button className={`btn small ${paused ? 'on' : ''}`} onClick={() => setPaused(!paused)}>{paused ? '▶ Play' : '❚❚ Pause'}</button>
        {[1, 2, 4].map((x) => <button key={x} className={`btn small ${speed === x && !paused ? 'on' : ''}`} onClick={() => { setSpeed(x); setPaused(false); }}>{x}x</button>)}
        <button className="btn small" onClick={() => { tRef.current = last; setT(last); }}>Skip to end</button>
        {over && <button className="btn primary" onClick={() => onFinish(result)}>Result & stats</button>}
      </div>
      <div className="content">
        <div className="viewer">
          <div>
            <div style={{ position: 'relative' }}>
              <canvas ref={canvas} className="map" />
              <div className="toasts">
                {live.map((h) => (
                  <div key={h.id} className={`toast ${h.side}`}>
                    <div className="toast-title">{h.title}</div>
                    <div className="toast-sub">{h.sub}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <label className="small"><input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} /> Hero names</label>
              <span className="note">Squares are towers, triangles barracks, B is the Behemoth, yellow dots are wards, ringed dots are neutral camps. Small dots on the lanes are creep waves.</span>
            </div>
          </div>
          <div>
            {over && (
              <div className="panel" style={{ borderColor: 'var(--accent)' }}>
                <div className="big-result">{result.winner === mine ? 'Victory' : 'Defeat'}</div>
                <div>{result.events[result.events.length - 1]?.text}</div>
                <button className="btn primary" style={{ marginTop: 8 }} onClick={() => onFinish(result)}>Result & stats</button>
              </div>
            )}
            <div className="row" style={{ marginBottom: 10 }}>
              <button className={`btn small ${tab === 'board' ? 'on' : ''}`} onClick={() => setTab('board')}>Scoreboard</button>
              <button className={`btn small ${tab === 'nw' ? 'on' : ''}`} onClick={() => setTab('nw')}>Net worth & last hits</button>
            </div>
            {tab === 'nw' && <NetWorthPanel frame={frame} setup={setup} hl={hl} setHl={setHl} />}
            {tab === 'board' && (['dawn', 'dusk'] as Side[]).map((s, si) => (
              <div className="panel" key={s}>
                <h2 style={{ color: SIDE_COLOR[s] }}>{team(s).name}</h2>
                <table>
                  <thead><tr><th>Pos</th><th>Player</th><th>Hero</th><th>Lvl</th><th>K/D</th><th>NW</th></tr></thead>
                  <tbody>
                    {setup[s].heroes.map((h, i) => {
                      const idx = si * 5 + i;
                      return (
                        <tr key={h.id} className={`click ${hl === idx ? 'sel' : ''}`} onMouseEnter={() => setHl(idx)} onMouseLeave={() => setHl(null)} style={{ opacity: frame.alive[idx] ? 1 : 0.45 }}>
                          <td>{i + 1}</td><td>{setup[s].players[i].tag}</td><td>{h.name}{frame.heartstone === idx ? ' ◆' : ''}</td>
                          <td>{frame.lvl[idx]}</td><td>{kd.kills[idx]}/{kd.deaths[idx]}</td><td>{k(frame.hnw[idx])}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
            <div className="panel">
              <h2>Match feed</h2>
              <div className="feed">
                {shown.slice().reverse().filter((e) => e.type !== 'kill' || shown.length < 400).map((e, i) => (
                  <div key={i}><span className="muted">{fmtClock(e.t)}</span> <span style={{ color: e.side ? SIDE_COLOR[e.side] : undefined }}>{e.text}</span></div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function NetWorthPanel({ frame, setup, hl, setHl }: { frame: Frame; setup: Setup; hl: number | null; setHl: (i: number | null) => void }) {
  const rows = Array.from({ length: 10 }, (_, idx) => {
    const side: Side = idx < 5 ? 'dawn' : 'dusk';
    const i = idx % 5;
    return { idx, side, hero: setup[side].heroes[i], player: setup[side].players[i], nw: frame.hnw[idx], lh: frame.lh?.[idx] ?? 0, dn: frame.dn?.[idx] ?? 0 };
  }).sort((a, b) => b.nw - a.nw);
  const max = Math.max(1, ...rows.map((r) => r.nw));
  return (
    <div className="panel">
      <table className="nw-table">
        <thead><tr><th>Hero</th><th>LH / DN</th><th style={{ width: '45%' }}>Net worth</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.idx} className={`click ${hl === r.idx ? 'sel' : ''}`} onMouseEnter={() => setHl(r.idx)} onMouseLeave={() => setHl(null)} style={{ opacity: frame.alive[r.idx] ? 1 : 0.5 }}>
              <td><div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><HeroPortrait hero={r.hero} size={26} /><span><strong>{r.hero.name}</strong><br /><span className="muted small">{r.player.tag} · lvl {frame.lvl[r.idx]}</span></span></div></td>
              <td>{r.lh} / {r.dn}</td>
              <td>
                <div style={{ fontWeight: 700, color: '#f3d36b' }}>{r.nw.toLocaleString()}</div>
                <div className="bar" style={{ width: '100%' }}><div style={{ width: `${(r.nw / max) * 100}%`, background: SIDE_COLOR[r.side] }} /></div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Highlight { id: string; t: number; side?: Side; title: string; sub: string; }
const STREAK = ['', '', 'Double kill', 'Triple kill', 'Ultra kill', 'Rampage'];

/** Pop-up moments: multi-kills, wipes, huge plays, first blood, Behemoth, mega creeps, comebacks. */
function buildHighlights(result: MatchResult, setup: Setup): Highlight[] {
  const who = (idx: number) => {
    const side: Side = idx < 5 ? 'dawn' : 'dusk';
    const i = idx % 5;
    return { side, label: `Pos ${i + 1} ${setup[side].heroes[i].name}`, tag: setup[side].players[i].tag };
  };
  const out: Highlight[] = [];
  const chain = new Map<number, { n: number; last: number }>();
  for (const e of result.events) {
    const id = `${e.t}-${out.length}`;
    if ((e.type === 'kill' || e.type === 'firstblood') && e.heroes && !e.text.includes('Heartstone')) {
      const k = e.heroes[0];
      const c = chain.get(k);
      const n = c && e.t - c.last <= 18 ? c.n + 1 : 1;
      chain.set(k, { n, last: e.t });
      if (n >= 2) { const w = who(k); out.push({ id, t: e.t, side: w.side, title: `${w.label}: ${STREAK[Math.min(5, n)]}!`, sub: w.tag }); }
      if (e.type === 'firstblood') { const w = who(k); out.push({ id: id + 'fb', t: e.t, side: w.side, title: 'First blood!', sub: `${w.tag} (${w.label})` }); }
    } else if (e.type === 'fight' && e.text.includes('game-changing play') && e.heroes?.length) {
      const w = who(e.heroes[0]); out.push({ id, t: e.t, side: w.side, title: `${w.label}: huge play!`, sub: `${w.tag} turns the fight` });
    } else if (e.type === 'fight' && e.text.includes('wipe')) {
      out.push({ id, t: e.t, side: e.side, title: 'Team wipe!', sub: e.text });
    } else if (e.type === 'behemoth') {
      out.push({ id, t: e.t, side: e.side, title: 'Behemoth slain', sub: e.text.split('. ')[1] ?? '' });
    } else if (e.type === 'megacreeps' || e.type === 'comeback' || e.type === 'gg') {
      out.push({ id, t: e.t, side: e.side, title: e.type === 'megacreeps' ? 'Mega creeps!' : e.type === 'gg' ? 'GG called' : 'Comeback!', sub: e.text });
    } else if (e.type === 'kill' && e.text.includes('Heartstone') && e.heroes) {
      const w = who(e.heroes[1]); out.push({ id, t: e.t, side: w.side, title: 'Heartstone saves the day', sub: `${w.label} comes back to life` });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
