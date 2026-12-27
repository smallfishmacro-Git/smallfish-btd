import { tfCutoff } from "./shared.js";

// The backtest behind the Backtest tabs of Buy window and Breadth thrust. No drawing here.
// A signal is known at the close, so the S&P 500 is bought at the close of the next session, like in the other tables of
// these two pages, and sold a fixed number of sessions later. Prices only: no dividends, and the cash earns nothing.

export const HORIZONS = [{ key: "1W", days: 5 }, { key: "1M", days: 21 }, { key: "3M", days: 63 }, { key: "6M", days: 126 }, { key: "1Y", days: 252 }];

const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const share = (v) => (v.length ? v.filter((x) => x > 0).length / v.length : null);
/** Fall from the highest value so far, 0 at a high. */
const falls = (v) => { let top = -Infinity; return v.map((x) => { top = Math.max(top, x); return x / top - 1; }); };

/**
 * dates, spx: every session. signals: [{ date, ...anything }], oldest first. since: the first day on which the model could speak.
 * hold: sessions. range: "1Y", "ALL" and so on, counted back from today.
 * trades: every signal of the range with its returns; taken says whether the curve bought it, because one purchase is held at a time.
 */
export function backtest({ dates, spx, signals, hold, range = "ALL", since }) {
  const n = dates.length, at = new Map(dates.map((d, i) => [d, i])), cut = tfCutoff(range)?.toISOString().slice(0, 10) ?? "", from = Math.max(0, dates.findIndex((d) => d >= (since > cut ? since : cut)));
  const after = (i, days) => (i + days < n && spx[i] > 0 ? spx[i + days] / spx[i] - 1 : null);

  let free = 0; // first session on which the curve can buy again
  const trades = signals.filter((s) => at.get(s.date) >= from).map((s) => {
    const buy = at.get(s.date) + 1, known = buy < n, taken = known && buy >= free; // a signal of the last close is bought tomorrow
    if (taken) free = buy + hold;
    return { ...s, buy: known ? dates[buy] : null, price: known ? spx[buy] : null, sell: known && buy + hold < n ? dates[buy + hold] : null, taken, fwd: Object.fromEntries(HORIZONS.map((h) => [h.key, known ? after(buy, h.days) : null])) };
  });

  // the curve moves with the S&P 500 from the close it buys to the close it sells, and stands still in between
  const held = new Uint8Array(n); // 1: the purchase is held over the night before this close
  for (const t of trades) if (t.taken) for (let i = at.get(t.buy) + 1; i <= Math.min(n - 1, at.get(t.buy) + hold); i++) held[i] = 1;
  const strategy = [], buyHold = []; let value = 100, days = 0;
  for (let i = from; i < n; i++) { if (i > from && held[i]) { value *= spx[i] / spx[i - 1]; days++; } strategy.push(value); buyHold.push((100 * spx[i]) / spx[from]); }

  const years = (n - 1 - from) / 252, growth = (v) => (v[v.length - 1] / v[0]) ** (1 / Math.max(1, years)) - 1; // a year, or the whole period when it is shorter
  const key = HORIZONS.find((h) => h.days === hold).key, done = trades.filter((t) => t.fwd[key] != null).map((t) => ({ date: t.date, back: t.fwd[key] })), own = done.map((t) => t.back), fall = falls(strategy), fallHold = falls(buyHold);
  const most = (better) => done.reduce((a, b) => (a && !better(b.back, a.back) ? a : b), null);
  return {
    trades, dates: dates.slice(from), strategy, buyHold, fall, fallHold,
    stats: {
      n: trades.length, taken: trades.filter((t) => t.taken).length, average: mean(own), wins: share(own), best: most((x, y) => x > y), worst: most((x, y) => x < y), // best and worst with the day of their signal
      deepest: Math.min(...fall), deepestHold: Math.min(...fallHold), yearly: growth(strategy), yearlyHold: growth(buyHold), short: years < 0.95, invested: days / Math.max(1, n - 1 - from),
    },
    horizons: HORIZONS.map((h) => {
      const v = trades.map((t) => t.fwd[h.key]).filter((x) => x != null), any = [];
      for (let i = from + 1; i + h.days < n; i++) any.push(after(i, h.days)); // bought at the next close too, from any day
      return { key: h.key, average: mean(v), wins: share(v), n: v.length, any: mean(any), anyWins: share(any), days: any.length };
    }),
  };
}

/** The first days a score reaches a level, each one after 21 quiet sessions: the way the breadth thrust page counts its cases. */
export function firstDays(dates, score, level, quiet = 21) {
  const out = []; let last = -Infinity;
  for (let i = 0; i < dates.length; i++) if (score[i] >= level && !(score[i - 1] >= level)) { if (i - last > quiet) out.push(dates[i]); last = i; }
  return out;
}
