'use strict';
// The order the levels are played in, by id. The levels are in js/levels.js (the first six, v0.1) and js/levels_a.js /
// js/levels_b.js (six more, v0.4). Saves remember levels by their place in LEVELS, so when this list changes, raise
// LEVEL_LAYOUT and teach migrateLevels() (js/game.js) the old order. Never remove a level.
const LEVEL_ORDER = ['hospital', 'downtown', 'police', 'subway', 'school', 'mall', 'stadium', 'sewers', 'power', 'airport', 'highway', 'bunker', 'lab'];
const LEVEL_LAYOUT = 3;   // 1 = the first six levels (v0.1 - v0.3), 2 = twelve (v0.4 - v0.6), 3 = with The Highway (v0.7)
(function () {
  const all = [...LEVELS, ...(typeof LEVELS_A !== 'undefined' ? LEVELS_A : []), ...(typeof LEVELS_B !== 'undefined' ? LEVELS_B : []), ...(typeof LEVELS_C !== 'undefined' ? LEVELS_C : [])];
  const ordered = LEVEL_ORDER.map(id => all.find(L => L.id === id)).filter(Boolean);
  for (const L of all) if (!ordered.includes(L)) ordered.splice(ordered.length - 1, 0, L);   // not in the list: before the last
  LEVELS.length = 0;
  LEVELS.push(...ordered);
})();
