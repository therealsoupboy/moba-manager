import { useMemo, useState } from 'react';
import { META_STRENGTH, PATCH } from '../../data/meta';
import type { HeroDef } from '../../engine/types';
import { SCALING_NAMES, TRAIT_NAMES } from '../common';
import { HeroDetail, HeroPortrait } from '../heroUi';

export function HeroesScreen({ heroes }: { heroes: HeroDef[] }) {
  const [q, setQ] = useState('');
  const [viewing, setViewing] = useState<HeroDef | null>(null);
  const [pos, setPos] = useState(0);
  const [sort, setSort] = useState<'name' | 'meta' | 'pos'>('meta');
  const list = useMemo(() => heroes
    .filter((h) => (!q || h.name.toLowerCase().includes(q.toLowerCase())) && (!pos || h.pos[pos - 1] > 0))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'meta' ? (META_STRENGTH[b.id] ?? 0) - (META_STRENGTH[a.id] ?? 0) : (pos ? b.pos[pos - 1] - a.pos[pos - 1] : 0)), [heroes, q, pos, sort]);
  return (
    <>
      <div className="topbar"><h1>Heroes & Meta</h1><div className="spacer" /><span className="muted small">{heroes.length} heroes · {PATCH.name}</span></div>
      <div className="content">
        <div className="panel">
          <div className="row" style={{ marginBottom: 8 }}>
            <input className="search" placeholder="Search hero" value={q} onChange={(e) => setQ(e.target.value)} />
            {[0, 1, 2, 3, 4, 5].map((x) => <button key={x} className={`btn small ${pos === x ? 'on' : ''}`} onClick={() => { setPos(x); if (x) setSort('pos'); }}>{x ? `Pos ${x}` : 'All'}</button>)}
            <span className="muted small">Sort</span>
            {(['meta', 'pos', 'name'] as const).map((s) => <button key={s} className={`btn small ${sort === s ? 'on' : ''}`} onClick={() => setSort(s)}>{s}</button>)}
          </div>
          <table>
            <thead><tr><th>Hero</th><th>Attr</th><th>P1</th><th>P2</th><th>P3</th><th>P4</th><th>P5</th><th>Difficulty</th><th>Peak</th><th>Meta</th><th>Traits</th></tr></thead>
            <tbody>
              {list.map((h) => {
                const m = META_STRENGTH[h.id] ?? 0;
                return (
                  <tr key={h.id} className="click" onClick={() => setViewing(h)}>
                    <td><div className="row" style={{ gap: 8 }}><HeroPortrait hero={h} size={24} /><strong>{h.name}</strong></div></td><td className="muted">{h.attr.toUpperCase()}</td>
                    {h.pos.map((v, i) => <td key={i} style={{ color: v >= 9 ? 'var(--good)' : v >= 7 ? 'var(--ok)' : v >= 5 ? 'var(--mid)' : v ? 'var(--bad)' : '#3a4658' }}>{v || '·'}</td>)}
                    <td>{'●'.repeat(h.diff)}<span style={{ color: '#3a4658' }}>{'●'.repeat(5 - h.diff)}</span></td>
                    <td>{SCALING_NAMES[h.scaling]}</td>
                    <td style={{ color: m > 0 ? 'var(--good)' : m < 0 ? 'var(--bad)' : 'var(--muted)' }}>{m > 0 ? '+' : ''}{Math.round(m * 100)}%</td>
                    <td className="small">{h.traits.map((t) => <span key={t} className="tag">{TRAIT_NAMES[t]}</span>)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {viewing && <HeroDetail hero={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
