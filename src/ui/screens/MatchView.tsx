import { useEffect, useMemo, useRef, useState } from 'react';
import { simulateMatch, type MatchResult, type Occasion } from '../../engine/match';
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
            <canvas ref={canvas} className="map" />
            <div className="row" style={{ marginTop: 6 }}>
              <label className="small"><input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} /> Hero names</label>
              <span className="note">Squares are towers, triangles barracks, B is the Behemoth, yellow dots are wards. Small dots on each lane show where the creep waves meet.</span>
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
            {(['dawn', 'dusk'] as Side[]).map((s, si) => (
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
