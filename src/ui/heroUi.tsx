import { useEffect } from 'react';
import { META_STRENGTH } from '../data/meta';
import { counterPressure, evaluateDraft } from '../engine/draftEval';
import type { HeroDef, Player } from '../engine/types';
import { comfortLabel, POS_NAMES, SCALING_NAMES, TRAIT_NAMES } from './common';

const ATTR_COLOR: Record<HeroDef['attr'], [string, string]> = {
  str: ['#7a2a24', '#d9553f'], agi: ['#1f5a35', '#45c07a'], int: ['#1f3f72', '#4f8ee0'], uni: ['#4d2d6e', '#a070d8'],
};
export const ATTR_NAME: Record<HeroDef['attr'], string> = { str: 'Strength', agi: 'Agility', int: 'Intelligence', uni: 'Universal' };

function hash(s: string) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/** Placeholder portrait until real hero art exists: attribute colours + a seeded emblem + initials. */
export function HeroPortrait({ hero, size = 40 }: { hero: HeroDef; size?: number }) {
  const [dark, light] = ATTR_COLOR[hero.attr];
  const h = hash(hero.id);
  const sides = 3 + (h % 4), rot = (h >> 3) % 360, r = 30 + ((h >> 8) % 8);
  const pts = Array.from({ length: sides }, (_, i) => {
    const a = (rot + (i * 360) / sides) * Math.PI / 180;
    return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`;
  }).join(' ');
  const initials = hero.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ borderRadius: 6, flex: 'none', display: 'block' }} aria-hidden>
      <defs><radialGradient id={`g${h}`} cx="35%" cy="30%"><stop offset="0" stopColor={light} /><stop offset="1" stopColor={dark} /></radialGradient></defs>
      <rect width="100" height="100" fill={`url(#g${h})`} />
      <polygon points={pts} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="3" />
      <text x="50" y="59" textAnchor="middle" fontSize="28" fontWeight="700" fill="#fff" fontFamily="inherit">{initials}</text>
    </svg>
  );
}

/** Role description in words, no numbers, so the draft still needs judgement. */
export function roleWords(hero: HeroDef) {
  const main = hero.pos.map((v, i) => (v >= 8 ? POS_NAMES[(i + 1) as 1] : '')).filter(Boolean);
  const can = hero.pos.map((v, i) => (v >= 5 && v < 8 ? POS_NAMES[(i + 1) as 1] : '')).filter(Boolean);
  const rare = hero.pos.map((v, i) => (v > 0 && v < 5 ? POS_NAMES[(i + 1) as 1] : '')).filter(Boolean);
  return { main, can, rare };
}

const TRAIT_DESC: Record<string, string> = {
  STN: 'Reliable stuns or lockdown', SIL: 'Silences casters', BUR: 'Fast burst damage', SUS: 'Damage over a long fight', WC: 'Clears creep waves fast',
  PSH: 'Knocks towers down quickly', SAV: 'Can save allies', INI: 'Starts fights', ESC: 'Hard to catch', VIS: 'Gives vision or scouting',
  GLB: 'Reaches anywhere on the map', ILL: 'Illusions or summons', TNK: 'Very hard to kill', DSP: 'Removes debuffs', AUR: 'Team-wide aura',
  RSH: 'Takes Behemoth and objectives fast', PHY: 'Physical damage', MAG: 'Magic damage', PUR: 'Pure damage',
};

export function TraitTags({ hero }: { hero: HeroDef }) {
  return <>{hero.traits.map((t) => <span key={t} className="tag" title={TRAIT_DESC[t]}>{TRAIT_NAMES[t]}</span>)}</>;
}

/** Hero detail window. `action` adds the Pick / Ban button. */
export function HeroDetail({ hero, players, onClose, action }: {
  hero: HeroDef; players?: Player[]; onClose: () => void; action?: { label: string; onClick: () => void; disabled?: boolean };
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const roles = roleWords(hero);
  const m = META_STRENGTH[hero.id] ?? 0;
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={hero.name}>
        <button className="modal-x" onClick={onClose} aria-label="Close">×</button>
        <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
          <HeroPortrait hero={hero} size={128} />
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 22 }}>{hero.name}</h2>
            <div className="muted">{ATTR_NAME[hero.attr]} · {SCALING_NAMES[hero.scaling]} game peak · Difficulty {'●'.repeat(hero.diff)}<span style={{ color: '#3a4658' }}>{'●'.repeat(5 - hero.diff)}</span></div>
            {Math.abs(m) > 0.05 && <div className={m > 0 ? 'good' : 'warn'} style={{ marginTop: 4 }}>{m > 0 ? 'Strong in the current patch' : 'Weak in the current patch'}</div>}
            <div className="kv" style={{ marginTop: 10 }}>
              <span className="muted">Main roles</span><span>{roles.main.join(', ') || '—'}</span>
              <span className="muted">Can flex to</span><span>{roles.can.join(', ') || '—'}</span>
              {roles.rare.length > 0 && <><span className="muted">Rarely</span><span>{roles.rare.join(', ')}</span></>}
            </div>
          </div>
        </div>
        <div className="nav-title" style={{ padding: '14px 0 6px' }}>TRAITS</div>
        <div>{hero.traits.map((t) => <div key={t} className="small" style={{ marginBottom: 3 }}><span className="tag">{TRAIT_NAMES[t]}</span>{TRAIT_DESC[t]}</div>)}</div>
        {players && (
          <>
            <div className="nav-title" style={{ padding: '14px 0 6px' }}>YOUR PLAYERS ON THIS HERO</div>
            <div className="row">{players.map((p) => <span key={p.id} className="tag">{p.tag}: {comfortLabel(p.comfort[hero.id] ?? 0)}</span>)}</div>
          </>
        )}
        {action && (
          <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
            <button className="btn" onClick={onClose}>Close</button>
            <button className="btn primary" disabled={action.disabled} onClick={action.onClick}>{action.label}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Short reasons the coach gives for a suggested pick or ban.
 * For a ban, `side` is the opponent: we look at what the hero would do for them.
 */
export function coachReasons(hero: HeroDef, kind: 'pick' | 'ban', ourPlayers: Player[], theirPlayers: Player[], ourPicks: HeroDef[], theirPicks: HeroDef[]): string[] {
  const out: string[] = [];
  const forPlayers = kind === 'pick' ? ourPlayers : theirPlayers;
  const allies = kind === 'pick' ? ourPicks : theirPicks;
  const foes = kind === 'pick' ? theirPicks : ourPicks;
  const best = [...forPlayers].sort((a, b) => (b.comfort[hero.id] ?? 0) - (a.comfort[hero.id] ?? 0))[0];
  const c = best ? best.comfort[hero.id] ?? 0 : 0;
  if (c >= 70) out.push(kind === 'pick' ? `${comfortLabel(c)} hero for ${best.tag}` : `${comfortLabel(c)} hero for their ${best.tag}`);
  const m = META_STRENGTH[hero.id] ?? 0;
  if (m > 0.05) out.push('strong this patch');
  const ctr = counterPressure([hero], foes).notes;
  if (ctr.length) out.push(kind === 'pick' ? `counters their ${ctr[0].split(' counters ')[1].split(':')[0]}` : `would counter our ${ctr[0].split(' counters ')[1].split(':')[0]}`);
  const combos = evaluateDraft([...allies, hero], 'teamfight').combos.filter((x) => x.includes(hero.name));
  if (combos.length) out.push(kind === 'pick' ? `combo with our ${combos[0].split(':')[0].replace(hero.name, '').replace(' + ', '').trim()}` : `combo with their ${combos[0].split(':')[0].replace(hero.name, '').replace(' + ', '').trim()}`);
  if (allies.length) {
    const before = new Set(evaluateDraft(allies, 'teamfight').flaws);
    const fixed = [...before].filter((f) => !evaluateDraft([...allies, hero], 'teamfight').flaws.includes(f));
    if (fixed.length) out.push(kind === 'pick' ? `fixes our ${fixed[0].toLowerCase()}` : `would fix their ${fixed[0].toLowerCase()}`);
  }
  if (!out.length) out.push(kind === 'pick' ? 'solid fit for our lineup' : 'one of their best options');
  return out.slice(0, 3);
}
