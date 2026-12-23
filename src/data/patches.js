// The patches the chest can wear, one at a time: the Thanksgiving patch and the logo of any Super Bowl.
//
//   id, name, img, thumb   as in superbowls.js; `id` is what `player.patch.id` holds
//   w       width on the jersey in metres (the Super Bowl logos are sized by their area: patch.js)
//   finish  'woven': always embroidered cloth, never chrome
//   dull    thread without lustre, which keeps the dark ground dark under the lights
import { SUPER_BOWLS } from './superbowls.js';

export const THANKSGIVING = { id: 'TG', name: 'Thanksgiving', img: 'TG_patch', thumb: 'public/thumbs/sb/TG_patch.webp', w: 0.072, finish: 'woven', dull: true };

// in the order the stepper goes through them
export const PATCHES = [THANKSGIVING, ...SUPER_BOWLS];
export const PATCH_BY_ID = Object.fromEntries(PATCHES.map((p) => [p.id, p]));
