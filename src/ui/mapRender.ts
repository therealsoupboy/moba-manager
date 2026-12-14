// 2D map renderer. The static map (ground, river, lanes, jungle, bases) is drawn once to an
// offscreen canvas; each frame draws structures, wards, creep fronts, fights and heroes on top.
import { BARRACKS, BEHEMOTH_PITS, CAMPS, FOUNTAIN, LANE_PATHS, LANES, OBELISK, POWER_RUNES, RIVER, SHARDKEEPER, TOWERS, WISDOM_SHRINE, lanePoint, type Pt } from '../data/map';
import { Rng } from '../engine/rng';
import type { Frame } from '../engine/match';
import type { Side } from '../engine/types';

export const SIDE_COLOR: Record<Side, string> = { dawn: '#3fc48a', dusk: '#e0603f' };

export function drawStaticMap(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d')!;
  const s = size / 1000;
  const P = (p: Pt) => [p.x * s, p.y * s] as const;
  // Ground: two halves split along the river diagonal.
  g.fillStyle = '#15221b'; g.fillRect(0, 0, size, size);
  g.fillStyle = '#231a1c';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(size, 0); g.lineTo(size, size); g.closePath(); g.fill();
  // soften the split with a gradient band
  const grad = g.createLinearGradient(0, size, size, 0);
  grad.addColorStop(0, 'rgba(40,70,52,0.55)'); grad.addColorStop(0.5, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(70,40,40,0.5)');
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  // Jungle: seeded clumps of trees, avoiding lanes, river and bases.
  const rng = new Rng(42);
  for (let i = 0; i < 900; i++) {
    const p = { x: rng.range(20, 980), y: rng.range(20, 980) };
    if (nearLane(p, 34) || riverDistance(p) < 40 || Math.hypot(p.x - 100, p.y - 900) < 190 || Math.hypot(p.x - 900, p.y - 100) < 190) continue;
    const dusk = p.x - p.y > 0;
    g.fillStyle = dusk ? `rgba(${70 + rng.int(0, 30)},${38 + rng.int(0, 15)},${40 + rng.int(0, 15)},0.85)` : `rgba(${30 + rng.int(0, 15)},${70 + rng.int(0, 30)},${44 + rng.int(0, 15)},0.85)`;
    g.beginPath(); g.arc(p.x * s, p.y * s, rng.range(5, 11) * s, 0, Math.PI * 2); g.fill();
  }
  // River
  g.strokeStyle = '#1f4a63'; g.lineWidth = 46 * s; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); RIVER.forEach((p, i) => (i ? g.lineTo(...P(p)) : g.moveTo(...P(p)))); g.stroke();
  g.strokeStyle = 'rgba(90,160,200,0.25)'; g.lineWidth = 30 * s; g.stroke();
  // Lanes
  for (const lane of LANES) {
    g.strokeStyle = '#5b5140'; g.lineWidth = 24 * s;
    g.beginPath(); LANE_PATHS[lane].forEach((p, i) => (i ? g.lineTo(...P(p)) : g.moveTo(...P(p)))); g.stroke();
    g.strokeStyle = '#6d6250'; g.lineWidth = 14 * s; g.stroke();
  }
  // Bases
  for (const side of ['dawn', 'dusk'] as Side[]) {
    const o = OBELISK[side];
    g.fillStyle = side === 'dawn' ? 'rgba(63,196,138,0.12)' : 'rgba(224,96,63,0.12)';
    g.beginPath(); g.arc(o.x * s, o.y * s, 150 * s, 0, Math.PI * 2); g.fill();
    const f = FOUNTAIN[side];
    g.fillStyle = side === 'dawn' ? 'rgba(63,196,138,0.35)' : 'rgba(224,96,63,0.35)';
    g.beginPath(); g.arc(f.x * s, f.y * s, 26 * s, 0, Math.PI * 2); g.fill();
  }
  // Camps, runes, shrines, pits
  for (const camp of CAMPS) { g.fillStyle = 'rgba(220,210,170,0.35)'; g.beginPath(); g.arc(camp.pos.x * s, camp.pos.y * s, (camp.kind === 'ancient' ? 6 : 4) * s, 0, Math.PI * 2); g.fill(); }
  for (const r of POWER_RUNES) { g.strokeStyle = 'rgba(140,200,255,0.6)'; g.lineWidth = 2 * s; g.beginPath(); g.arc(r.x * s, r.y * s, 7 * s, 0, Math.PI * 2); g.stroke(); }
  for (const side of ['dawn', 'dusk'] as Side[]) {
    const w = WISDOM_SHRINE[side]; g.fillStyle = 'rgba(180,140,255,0.5)'; g.fillRect((w.x - 6) * s, (w.y - 6) * s, 12 * s, 12 * s);
    const sk = SHARDKEEPER[side]; g.strokeStyle = 'rgba(200,170,255,0.7)'; g.lineWidth = 2 * s; g.strokeRect((sk.x - 9) * s, (sk.y - 9) * s, 18 * s, 18 * s);
  }
  for (const pit of BEHEMOTH_PITS) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(pit.x * s, pit.y * s, 22 * s, 16 * s, -0.7, 0, Math.PI * 2); g.fill(); }
  return c;
}

function nearLane(p: Pt, r: number) {
  for (const lane of LANES) for (let i = 0; i <= 60; i++) { const q = lanePoint(lane, i / 60); if (Math.hypot(q.x - p.x, q.y - p.y) < r) return true; }
  return false;
}
function riverDistance(p: Pt) {
  let best = Infinity;
  for (let i = 1; i < RIVER.length; i++) {
    const a = RIVER[i - 1], b = RIVER[i]; const dx = b.x - a.x, dy = b.y - a.y;
    const f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * f), p.y - (a.y + dy * f)));
  }
  return best;
}

export interface HeroLabel { pos: number; name: string; side: Side; }

export function drawFrame(g: CanvasRenderingContext2D, bg: HTMLCanvasElement, a: Frame, b: Frame, f: number, labels: HeroLabel[], highlight: number | null, showNames: boolean) {
  const size = g.canvas.width;
  const s = size / 1000;
  g.drawImage(bg, 0, 0, size, size);
  // Creep fronts
  a.lanes.forEach((front, i) => {
    const lane = LANES[i];
    const ft = front + ((b.lanes[i] ?? front) - front) * f;
    const p = lanePoint(lane, ft);
    g.fillStyle = 'rgba(63,196,138,0.9)'; const p1 = lanePoint(lane, ft - 0.012);
    g.beginPath(); g.arc(p1.x * s, p1.y * s, 3 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(224,96,63,0.9)'; const p2 = lanePoint(lane, ft + 0.012);
    g.beginPath(); g.arc(p2.x * s, p2.y * s, 3 * s, 0, Math.PI * 2); g.fill();
    void p;
  });
  // Structures
  TOWERS.forEach((t, i) => {
    const alive = (a.towers & (1 << i)) !== 0;
    g.fillStyle = alive ? SIDE_COLOR[t.side] : 'rgba(120,120,120,0.35)';
    g.strokeStyle = '#0a0f14'; g.lineWidth = 1.5 * s;
    const r = (t.tier === 4 ? 8 : 7) * s;
    g.beginPath(); g.rect(t.pos.x * s - r, t.pos.y * s - r, r * 2, r * 2); g.fill(); g.stroke();
  });
  BARRACKS.forEach((r, i) => {
    const alive = (a.rax & (1 << i)) !== 0;
    g.fillStyle = alive ? SIDE_COLOR[r.side] : 'rgba(120,120,120,0.35)';
    g.beginPath(); g.moveTo(r.pos.x * s, (r.pos.y - 8) * s); g.lineTo((r.pos.x + 7) * s, (r.pos.y + 6) * s); g.lineTo((r.pos.x - 7) * s, (r.pos.y + 6) * s); g.closePath(); g.fill();
  });
  for (const side of ['dawn', 'dusk'] as Side[]) {
    const o = OBELISK[side];
    g.fillStyle = SIDE_COLOR[side]; g.strokeStyle = '#0a0f14'; g.lineWidth = 2 * s;
    g.beginPath(); g.moveTo(o.x * s, (o.y - 18) * s); g.lineTo((o.x + 8) * s, (o.y + 12) * s); g.lineTo((o.x - 8) * s, (o.y + 12) * s); g.closePath(); g.fill(); g.stroke();
  }
  // Behemoth
  const pit = Math.floor(a.t / 300) % 2 === 0 ? BEHEMOTH_PITS[0] : BEHEMOTH_PITS[1];
  if (a.behemothAlive) { g.fillStyle = '#c9a227'; g.beginPath(); g.arc(pit.x * s, pit.y * s, 9 * s, 0, Math.PI * 2); g.fill(); g.fillStyle = '#0a0f14'; g.font = `bold ${10 * s}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('B', pit.x * s, pit.y * s + 0.5); }
  // Wards
  for (const w of a.wards) {
    g.fillStyle = w.side === 'dawn' ? 'rgba(63,196,138,0.08)' : 'rgba(224,96,63,0.08)';
    g.beginPath(); g.arc(w.x * s, w.y * s, 115 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f3e27a'; g.beginPath(); g.arc(w.x * s, w.y * s, 2.5 * s, 0, Math.PI * 2); g.fill();
  }
  // Fights
  for (const ft of a.fights) {
    const pulse = 0.5 + 0.5 * Math.sin((a.t + f) * 3);
    g.strokeStyle = `rgba(255,220,120,${0.4 + 0.4 * pulse})`; g.lineWidth = 2.5 * s;
    g.beginPath(); g.arc(ft.x * s, ft.y * s, ft.r * s * (0.9 + 0.15 * pulse), 0, Math.PI * 2); g.stroke();
  }
  // Heroes
  for (let i = 0; i < a.x.length; i++) {
    if (!a.alive[i]) continue;
    const bx = b.alive[i] ? b.x[i] : a.x[i], by = b.alive[i] ? b.y[i] : a.y[i];
    const x = (a.x[i] + (bx - a.x[i]) * f) * s, y = (a.y[i] + (by - a.y[i]) * f) * s;
    const lab = labels[i];
    const r = 10.5 * s;
    if (a.heartstone === i) { g.strokeStyle = '#ffd34d'; g.lineWidth = 3 * s; g.beginPath(); g.arc(x, y, r + 4 * s, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = a.smoked[i] ? 0.45 : 1;
    g.fillStyle = SIDE_COLOR[lab.side];
    g.strokeStyle = highlight === i ? '#ffffff' : '#0a0f14'; g.lineWidth = (highlight === i ? 3 : 2) * s;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#0a0f14'; g.font = `bold ${12 * s}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(lab.pos), x, y + 0.5);
    if (showNames) { g.fillStyle = 'rgba(230,236,245,0.9)'; g.font = `${9.5 * s}px sans-serif`; g.fillText(lab.name, x, y + r + 8 * s); }
    g.globalAlpha = 1;
  }
}
