// The colours of a code: thrust scores and buy tiers. The hotter, the stronger; blue is a dip that nothing backs up yet.
// They stay on the thing they stand for (its dot, its bar, its name), everything around it stays grey and mint.
export const HEAT = { red: "#ff5c5c", orange: "#ff9f40", yellow: "#ffe169", blue: "#4d9dff" };

/** Breadth thrust score: 1 is an early sign, 2 a confirmation, 3 or 4 a strong one. */
export const scoreColor = (s) => (s >= 3 ? HEAT.red : s === 2 ? HEAT.orange : s === 1 ? HEAT.yellow : undefined);
/** The first version of that model counted nine signals: 2 is worth watching, 3 is Level 3, 5 or more a strong cluster. */
export const countColor = (c) => (c >= 5 ? HEAT.red : c >= 3 ? HEAT.orange : c === 2 ? HEAT.yellow : undefined);
/** Buy tiers: 1 to 3 inside the buy window, 4 a clean dip outside it. */
export const TIER_COLOR = { 1: HEAT.red, 2: HEAT.orange, 3: HEAT.yellow, 4: HEAT.blue };
