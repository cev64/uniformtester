// Camera views the interface asks for. The stage owns its own list; these
// fill in for any it does not have yet.
import { VIEWS } from '../three/stage.js';

const OWN = {
  chest: { theta: 0.2, phi: 1.5, r: 2.4, target: [0, 1.32, 0] },
  legs: { theta: 0.62, phi: 1.5, r: 3, target: [0, 0.72, 0] },
  feet: { theta: 0.7, phi: 1.3, r: 1.7, target: [0, 0.2, 0] },
};

// Where the camera goes for each slot when there is one team on screen
export const SLOT_VIEW = { look: 'three', h: 'helmet', j: 'chest', p: 'legs', s: 'feet', player: 'three' };

export function viewFor(name, mirror) {
  const v = VIEWS[name] || OWN[name] || VIEWS.three;
  return mirror ? { ...v, theta: -v.theta } : v;
}
