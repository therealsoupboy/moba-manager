// Heat-map movement model (from 12 T1 + 2 T2 pro games, see /heatmaps/position-movement.md).
import model from '../data/movement-model.json';

type Zones = Record<string, number>;
export const MOVEMENT = model as unknown as {
  baseZoneShare: { P1: Record<string, Zones>; P2: Record<string, Zones>; P3: { groupedShare: Record<string, number> } } & Record<string, any>;
  laneTimings: Record<string, unknown>;
  gg: Record<string, unknown>;
};
