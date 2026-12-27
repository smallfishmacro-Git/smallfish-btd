// The colours of a code: the strong signals only. The hotter, the stronger.
// Whatever is weaker keeps the light or stays grey: tiers 3 and 4, an early sign, a BTD trigger, the bars of a score.
// They stay on the thing they stand for (its dot, its name, the edge of its row), everything around it stays grey and mint.
export const HEAT = { red: "#ff5c5c", orange: "#ff9f40" };

/** Breadth thrust score: 2 is a confirmation, 3 or 4 a strong one. */
export const scoreColor = (s) => (s >= 3 ? HEAT.red : s === 2 ? HEAT.orange : undefined);
/** The first version of that model counted nine signals: 3 is Level 3, 5 or more a strong cluster. */
export const countColor = (c) => (c >= 5 ? HEAT.red : c >= 3 ? HEAT.orange : undefined);
/** Buy tiers: 1 a full tranche, 2 a half. */
export const TIER_COLOR = { 1: HEAT.red, 2: HEAT.orange };
