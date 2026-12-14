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
  // Jungle: a few soft, low-contrast tree groves only, to keep the map clean and readable.
  const rng = new Rng(42);
  let groves = 0;
  for (let i = 0; i < 400 && groves < 14; i++) {
    const p = { x: rng.range(60, 940), y: rng.range(60, 940) };
    if (nearLane(p, 70) || riverDistance(p) < 75 || Math.hypot(p.x - 100, p.y - 900) < 230 || Math.hypot(p.x - 900, p.y - 100) < 230) continue;
    if (CAMPS.some((c) => Math.hypot(c.pos.x - p.x, c.pos.y - p.y) < 45)) continue;
    groves++;
    const dusk = p.x - p.y > 0;
    g.fillStyle = dusk ? 'rgba(90,50,52,0.35)' : 'rgba(44,92,60,0.35)';
    for (let j = 0; j < 3; j++) { g.beginPath(); g.arc((p.x + rng.range(-16, 16)) * s, (p.y + rng.range(-16, 16)) * s, rng.range(14, 22) * s, 0, Math.PI * 2); g.fill(); }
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
  for (const camp of CAMPS) {
    const big = camp.kind === 'ancient';
    const r = (big ? 9 : 7) * s;
    g.fillStyle = 'rgba(12,16,20,0.55)'; g.strokeStyle = big ? 'rgba(230,200,120,0.7)' : 'rgba(220,210,170,0.55)'; g.lineWidth = 1.5 * s;
    g.beginPath(); g.arc(camp.pos.x * s, camp.pos.y * s, r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = big ? 'rgba(230,200,120,0.8)' : 'rgba(220,210,170,0.6)';
    g.beginPath(); g.arc(camp.pos.x * s, camp.pos.y * s, r * 0.35, 0, Math.PI * 2); g.fill();
  }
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
  // Creep waves: the two waves meeting at each lane's front, plus fresh waves (every 30s)
  // walking up from each base until they join the fight at the front.
  const T = a.t + f;
  const creep = (lane: typeof LANES[number], t: number, side: Side, n: number) => {
    for (let k = 0; k < n; k++) {
      const p = lanePoint(lane, t + (side === 'dawn' ? -1 : 1) * k * 0.009);
      const off = (k % 2 ? 1 : -1) * 4;
      g.fillStyle = side === 'dawn' ? 'rgba(120,230,170,0.95)' : 'rgba(250,140,110,0.95)';
      g.beginPath(); g.arc(p.x * s + off * s, p.y * s - off * s, 3.4 * s, 0, Math.PI * 2); g.fill();
    }
  };
  a.lanes.forEach((front, i) => {
    const lane = LANES[i];
    const ft = front + ((b.lanes[i] ?? front) - front) * f;
    creep(lane, ft - 0.012, 'dawn', 3);
    creep(lane, ft + 0.012, 'dusk', 3);
    if (T < 0) return;
    for (const side of ['dawn', 'dusk'] as Side[]) {
      for (let w = Math.floor(T / 30); w >= 0; w--) {
        const age = T - w * 30;
        const start = side === 'dawn' ? 0.04 : 0.96;
        const pos = side === 'dawn' ? start + age * 0.011 : start - age * 0.011;
        if (side === 'dawn' ? pos >= ft - 0.03 : pos <= ft + 0.03) break;
        creep(lane, pos, side, 4);
      }
    }
  });
  // Structures
  TOWERS.forEach((t, i) => {
    const alive = (a.towers & (1 << i)) !== 0;
    g.fillStyle = alive ? SIDE_COLOR[t.side] : 'rgba(120,120,120,0.35)';
    g.strokeStyle = '#0a0f14'; g.lineWidth = 1.5 * s;
    const r = (t.tier === 4 ? 12 : 10.5) * s;
    g.beginPath(); g.rect(t.pos.x * s - r, t.pos.y * s - r, r * 2, r * 2); g.fill(); g.stroke();
  });
  BARRACKS.forEach((r, i) => {
    const alive = (a.rax & (1 << i)) !== 0;
    g.fillStyle = alive ? SIDE_COLOR[r.side] : 'rgba(120,120,120,0.35)';
    g.strokeStyle = '#0a0f14'; g.lineWidth = 1.5 * s; g.beginPath(); g.moveTo(r.pos.x * s, (r.pos.y - 12) * s); g.lineTo((r.pos.x + 11) * s, (r.pos.y + 9) * s); g.lineTo((r.pos.x - 11) * s, (r.pos.y + 9) * s); g.closePath(); g.fill(); g.stroke();
  });
  for (const side of ['dawn', 'dusk'] as Side[]) {
    const o = OBELISK[side];
    g.fillStyle = SIDE_COLOR[side]; g.strokeStyle = '#0a0f14'; g.lineWidth = 2 * s;
    g.beginPath(); g.moveTo(o.x * s, (o.y - 28) * s); g.lineTo((o.x + 13) * s, (o.y + 18) * s); g.lineTo((o.x - 13) * s, (o.y + 18) * s); g.closePath(); g.fill(); g.stroke();
  }
  // Behemoth
  const pit = Math.floor(a.t / 300) % 2 === 0 ? BEHEMOTH_PITS[0] : BEHEMOTH_PITS[1];
  if (a.behemothAlive) { g.fillStyle = '#c9a227'; g.strokeStyle = '#0a0f14'; g.lineWidth = 2 * s; g.beginPath(); g.arc(pit.x * s, pit.y * s, 15 * s, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = '#0a0f14'; g.font = `bold ${16 * s}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('B', pit.x * s, pit.y * s + 0.5); }
  // Wards
  for (const w of a.wards) {
    g.fillStyle = w.side === 'dawn' ? 'rgba(63,196,138,0.08)' : 'rgba(224,96,63,0.08)';
    g.beginPath(); g.arc(w.x * s, w.y * s, 115 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f3e27a'; g.strokeStyle = '#0a0f14'; g.lineWidth = 1.2 * s; g.beginPath(); g.arc(w.x * s, w.y * s, 4.5 * s, 0, Math.PI * 2); g.fill(); g.stroke();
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
    // Heroes holding a spot (laning, farming) shuffle around it like they would last-hitting.
    const still = Math.hypot(bx - a.x[i], by - a.y[i]) < 1.5;
    const wob = still ? 6 : 0;
    const x = (a.x[i] + (bx - a.x[i]) * f + wob * Math.sin(T * 0.9 + i * 1.7)) * s, y = (a.y[i] + (by - a.y[i]) * f + wob * Math.cos(T * 0.7 + i * 2.3)) * s;
    const lab = labels[i];
    const r = 17 * s;
    if (a.heartstone === i) { g.strokeStyle = '#ffd34d'; g.lineWidth = 3 * s; g.beginPath(); g.arc(x, y, r + 4 * s, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = a.smoked[i] ? 0.45 : 1;
    g.fillStyle = SIDE_COLOR[lab.side];
    g.strokeStyle = highlight === i ? '#ffffff' : '#0a0f14'; g.lineWidth = (highlight === i ? 3 : 2) * s;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#0a0f14'; g.font = `bold ${19 * s}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(lab.pos), x, y + 1);
    if (showNames) { g.font = `600 ${13 * s}px sans-serif`; g.lineWidth = 3 * s; g.strokeStyle = 'rgba(8,12,18,0.85)'; g.strokeText(lab.name, x, y + r + 10 * s); g.fillStyle = '#eef2f8'; g.fillText(lab.name, x, y + r + 10 * s); }
    g.globalAlpha = 1;
  }
}
