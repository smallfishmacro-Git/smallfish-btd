import { useMemo, useState } from "react";
import { TF_LIST, useZoom } from "./shared.js";
import { HORIZONS, backtest } from "./backtest.js";
import { pct, tone, whole } from "./parts.jsx";
import { day } from "./taillight/tokens.js";
import { Range, Section, Segmented, Signal, Stat, Stats, ZoomSlider } from "./taillight/ui.jsx";
import { TimeChart } from "./taillight/chart.jsx";

// The Backtest tab of Buy window and Breadth thrust, laid out like the one of Buy the dip. The calculation is in backtest.js.

const FOUR_OR_TWO = { gridTemplateColumns: "repeat(auto-fit, minmax(clamp(25% - 18px, (464px - 100%) * 999, 50% - 12px), 1fr))" }; // four figures side by side, two where there is no room for four
const HOLDS = HORIZONS.map((h) => [h.days, h.key]);
const HOLD_NAMES = { "1W": "one week", "1M": "one month", "3M": "three months", "6M": "six months", "1Y": "one year" };
/** Change over the days in view, written at the end of its line. */
const change = (v) => { const c = (v[v.length - 1] / v[0] - 1) * 100; return `${c >= 0 ? "+" : ""}${Math.abs(c) >= 1000 ? whole(c) : c.toFixed(1)}%`; };
const share = (v) => (v == null ? "—" : `${Math.round(v * 100)}%`);

// Growth of 100 (log) with a dot for every purchase, and the drawdown of each line under it
function GrowthChart({ b, from, to, nameOf, colorOf }) {
  const z = (a) => a.slice(from, to + 1), dates = z(b.dates), strategy = z(b.strategy), hold = z(b.buyHold), fall = z(b.fall), fallHold = z(b.fallHold);
  if (dates.length < 2) return null;
  const at = new Map(dates.map((d, i) => [d, i])), bought = b.trades.filter((t) => t.taken && at.has(t.buy)), on = new Map(bought.map((t) => [t.buy, t])), sold = new Set(bought.map((t) => t.sell));
  const all = [...strategy, ...hold], low = Math.min(...all), high = Math.max(...all), deep = Math.min(-0.02, ...fall, ...fallHold);
  return (
    <TimeChart
      dates={dates} height={470} label="Growth of 100 with the strategy and with buy and hold, and the drawdown of each"
      panels={[
        { share: 2.4, scale: "log", domain: [low / 1.04, high * 1.04], format: whole,
          lines: [{ name: "Buy and hold", values: hold, tone: "g2", end: change(hold) }, { name: "Strategy", values: strategy, tone: "light", fish: true, end: change(strategy) }],
          marks: bought.map((t) => { const color = colorOf(t); return { i: at.get(t.buy), y: strategy[at.get(t.buy)], kind: color ? "on" : "event", r: color ? 3.6 : 2.6, color }; }) },
        { title: "Drawdown", share: 1, domain: [deep * 1.05, 0], format: (v) => `${Math.round(v * 100)}%`, count: 3, lines: [{ values: fallHold, tone: "g2", area: 0.14 }, { values: fall, tone: "light", area: 0.12 }] },
      ]}
      tip={(i) => { const t = on.get(dates[i]); return { head: day(dates[i]), rows: [
        ["Strategy", strategy[i].toFixed(1), true], ["Buy and hold", hold[i].toFixed(1)], ["Strategy, from its peak", pct(fall[i])], ["Buy and hold, from its peak", pct(fallHold[i])],
        sold.has(dates[i]) && ["Sold", "At this close"], t && [`Bought after ${day(t.date)}`, nameOf(t), colorOf(t) || true],
      ] }; }}
    />
  );
}

/**
 * picks: [[value, label, signals]], what can be tested, and first the one it opens with. nameOf(trade), colorOf(trade): its name, and its colour if it has one (codes.js).
 * columns: [[head, trade => cell, "r" for a number]], between the price and the returns in the log. about: what counts as a signal.
 */
export default function BacktestView({ dates, spx, since, pickLabel, picks, first, nameOf, colorOf, columns, about }) {
  const [pick, setPick] = useState(first);
  const [hold, setHold] = useState(126);
  const [range, setRange] = useState("ALL");
  const signals = picks.find((p) => p[0] === pick)[2];
  const b = useMemo(() => backtest({ dates, spx, signals, hold, range, since }), [dates, spx, signals, hold, range, since]);
  const { zoomStart, zoomEnd, setZoom } = useZoom(b.dates.length);
  const s = b.stats, signalsOf = `${s.n} ${s.n === 1 ? "signal" : "signals"}`, holdKey = HORIZONS.find((h) => h.days === hold).key, any = b.horizons.find((h) => h.key === holdKey);
  return (
    <>
      <div className="tl-bar">
        <Segmented label={pickLabel} options={picks.map(([value, label]) => [value, label])} value={pick} onChange={setPick} />
        <Segmented label="Hold" options={HOLDS} value={hold} onChange={setHold} />
        <Range options={TF_LIST} value={range} onChange={setRange} count={s.n} unit={s.n === 1 ? "signal" : "signals"} className="tl-bar-end" />
      </div>

      <div className="tl-cols">
        <Section title="Equity curve" sub="Growth of 100, log scale" note={<>
          <b>How to read it.</b> {about} The S&P 500 is bought at the next close and sold after {HOLD_NAMES[holdKey]}; a dot marks each purchase. The curve holds one purchase at a time: a signal that comes while it is invested is not bought again, but it counts in the averages and in the log.
          In between the money is in cash. Prices only: no dividends, no interest on the cash.
        </>}>
          <GrowthChart b={b} from={zoomStart} to={zoomEnd} nameOf={nameOf} colorOf={colorOf} />
          <ZoomSlider totalCount={b.dates.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={b.dates} />
        </Section>

        <div className="tl-stack">
          <Section title="Summary" sub={`Hold ${holdKey}`} note={<><b>Average return</b> is the mean over all trades, <b>win rate</b> the share that made money. <b>{s.short ? "Return" : "A year"}</b> and <b>max drawdown</b> belong to the curve: its {s.short ? "growth over the period" : "yearly growth"}, and its largest fall from a peak, day by day.</>}>
            <Stats style={FOUR_OR_TWO}>
              <Stat label="Average return" value={pct(s.average)} tone="lit" sub={<>Any day <b>{pct(any.any)}</b></>} />
              <Stat label="Win rate" value={share(s.wins)} sub={<>Any day <b>{share(any.anyWins)}</b></>} />
              <Stat label="Best trade" value={pct(s.best?.back)} sub={day(s.best?.date)} />
              <Stat label="Worst trade" value={pct(s.worst?.back)} sub={day(s.worst?.date)} />
              <Stat label="Trades" value={s.n} sub={`${s.taken} in the curve`} />
              <Stat label="In the market" value={share(s.invested)} sub="of the time" />
              <Stat label={s.short ? "Return" : "A year"} value={pct(s.taken ? s.yearly : null)} sub={<>S&P 500 <b>{pct(s.yearlyHold)}</b></>} />
              <Stat label="Max drawdown" value={pct(s.taken ? s.deepest : null)} sub={<>S&P 500 <b>{pct(s.deepestHold)}</b></>} />
            </Stats>
          </Section>

          <Section title="Average forward returns" sub="S&P 500" note={<><b>After a signal</b> is the average S&P 500 return after a purchase at the next close. <b>Any day</b> is the average over the same time from any day, the baseline. A signal that keeps beating it has a real edge.</>}>
            <div className="tl-scroll">
              <table className="tl-table">
                <thead><tr><th scope="col">Horizon</th><th scope="col" className="r">After a signal</th><th scope="col" className="r">Win rate</th><th scope="col" className="r">Trades</th><th scope="col" className="r">Any day</th><th scope="col" className="r">Win rate</th><th scope="col" className="r">Days</th></tr></thead>
                <tbody>
                  {b.horizons.map((h) => (
                    <tr key={h.key}>
                      <th scope="row">{h.key}</th>
                      <td className="r lit">{pct(h.average)}</td>
                      <td className="r up">{share(h.wins)}</td>
                      <td className="r">{h.n}</td>
                      <td className="r dim">{pct(h.any)}</td>
                      <td className="r dim">{share(h.anyWins)}</td>
                      <td className="r dim">{whole(h.days)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      </div>

      <Section title="Trade log" sub={`${signalsOf}, S&P 500 return after each`} style={{ marginTop: 30 }}>
        <div className="tl-scroll" style={{ maxHeight: 420 }} tabIndex={0} role="group" aria-label="Trade log">
          <table className="tl-table stick tight">
            <thead><tr><th scope="col">Signal</th><th scope="col" className="r">Bought at</th>{columns.map(([head, , side]) => <th key={head} scope="col" className={side}>{head}</th>)}<th scope="col">In the curve</th>{HORIZONS.map((h) => <th key={h.key} scope="col" className="r">{h.key}</th>)}</tr></thead>
            <tbody>
              {b.trades.slice().reverse().map((t) => (
                <tr key={t.date} className="rail" style={{ whiteSpace: "nowrap", "--code": colorOf(t) }}>
                  <th scope="row">{day(t.date)}</th>
                  <td className="r">{t.price == null ? "Next close" : whole(t.price)}</td>
                  {columns.map(([head, cell, side]) => <td key={head} className={side}>{cell(t)}</td>)}
                  <td><Signal kind={t.taken ? "on" : "off"}>{t.taken ? "Bought" : t.buy ? "Already invested" : "Next close"}</Signal></td>
                  {HORIZONS.map((h) => <td key={h.key} className={`r ${tone(t.fwd[h.key])}`}>{pct(t.fwd[h.key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
