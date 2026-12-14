import { ATTRS } from '../data/attributes';
import { currentAbility } from '../engine/heroModel';
import type { HeroDef, Player, Pos } from '../engine/types';

export const POS_NAMES: Record<Pos, string> = { 1: 'Carry', 2: 'Mid', 3: 'Offlane', 4: 'Soft support', 5: 'Hard support' };
export const TRAIT_NAMES: Record<string, string> = {
  STN: 'Stun', SIL: 'Silence', BUR: 'Burst', SUS: 'Sustained dmg', WC: 'Wave clear', PSH: 'Tower push', SAV: 'Save',
  INI: 'Initiation', ESC: 'Escape', VIS: 'Vision', GLB: 'Global', ILL: 'Illusions/summons', TNK: 'Tanky', DSP: 'Dispel',
  AUR: 'Aura', RSH: 'Objective melt', PHY: 'Physical', MAG: 'Magic', PUR: 'Pure',
};
export const SCALING_NAMES = { E: 'Early', M: 'Mid', L: 'Late' } as const;

export function Attr({ v }: { v: number }) {
  const c = v >= 16 ? 'a4' : v >= 11 ? 'a3' : v >= 6 ? 'a2' : 'a1';
  return <span className={`attr ${c}`}>{v}</span>;
}

export function Stars({ value }: { value: number }) {
  // CA 0-200 -> 0.5..5 stars in half-star steps, drawn FM-style (gold over grey).
  const s = Math.max(0.5, Math.min(5, Math.round((value / 200) * 10) / 2));
  return (
    <span className="stars" title={`${s} stars`} aria-label={`${s} out of 5 stars`}>
      ★★★★★<span className="on" style={{ width: `${(s / 5) * 100}%` }}>★★★★★</span>
    </span>
  );
}

export function comfortLabel(c: number) {
  if (c >= 85) return 'Signature';
  if (c >= 70) return 'Comfortable';
  if (c >= 45) return 'Competent';
  if (c >= 25) return 'Unfamiliar';
  return 'Unplayed';
}

export function PlayerCard({ p, heroes }: { p: Player; heroes: HeroDef[] }) {
  const top = Object.entries(p.comfort).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const byId = new Map(heroes.map((h) => [h.id, h]));
  const cats = ['Technical', 'Mental', 'Personal'] as const;
  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 16 }}>{p.tag}</strong>
        <span className="muted">{p.realName} · {p.nationality} · {p.age}</span>
        <span className="pill">Pos {p.pos} {POS_NAMES[p.pos]}</span>
        <Stars value={currentAbility(p)} />
      </div>
      <div className="grid3">
        {cats.map((cat) => (
          <div key={cat}>
            <div className="nav-title" style={{ padding: '2px 0 6px' }}>{cat.toUpperCase()}</div>
            <table><tbody>
              {ATTRS.filter((a) => a.cat === cat).map((a) => (
                <tr key={a.key} title={a.desc}><td style={{ padding: '2px 4px' }}>{a.label}</td><td style={{ padding: '2px 4px', textAlign: 'right' }}><Attr v={p.attrs[a.key]} /></td></tr>
              ))}
            </tbody></table>
          </div>
        ))}
      </div>
      <div className="nav-title" style={{ padding: '10px 0 6px' }}>HERO POOL</div>
      <div className="row">
        {top.map(([id, c]) => <span key={id} className="tag" title={`${c}/100`}>{byId.get(id)?.name} · {comfortLabel(c)}</span>)}
      </div>
    </div>
  );
}

export const fmtClock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const k = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));
