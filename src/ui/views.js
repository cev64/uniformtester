// Camera views the interface asks for: the stage's own list, plus a few framings
// that suit one slot of the picker.
import { VIEWS } from '../three/stage.js';

const OWN = {
  jersey: { theta: 0.2, phi: 1.5, r: 2.7, target: [0, 1.4, 0], w: 0.92 },     // helmet to hips, clear of the top bar
  patch: { theta: 0.16, phi: 1.5, r: 2.25, target: [0, 1.5, 0], w: 0.84 },     // the chest, close enough to see the chrome
  legs: { theta: 0.62, phi: 1.5, r: 2.5, target: [0, 0.62, 0], w: 0.8 },
  feet: { theta: 0.7, phi: 1.3, r: 1.7, target: [0, 0.2, 0] },
};

// Where the camera goes for each slot when there is one team on screen
export const SLOT_VIEW = { look: 'three', h: 'helmet', j: 'jersey', p: 'legs', s: 'feet', sb: 'patch', player: 'three' };

export const viewFor = (name) => VIEWS[name] || OWN[name] || VIEWS.three;
