import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { TF_LIST, tfCutoff, sliceByTf, useZoom } from "./shared.js";
import { day } from "./taillight/tokens.js";
import { Failure, Footer, Header, Item, Loading, Pill, Range, Section, Segmented, Signal, Stat, Stats, ZoomSlider } from "./taillight/ui.jsx";
import { Key, TimeChart, extent } from "./taillight/chart.jsx";

// ═══════════════════════════════════════════════════════════════
// API
// ═══════════════════════════════════════════════════════════════
const API = "/api/data";
async function fetchData(force = false) {
  const url = force ? `${API}?force=true` : API;
  const res = await fetch(url, force ? { cache: "no-store" } : undefined);
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

// ═══════════════════════════════════════════════════════════════
// Indicator configs
// ═══════════════════════════════════════════════════════════════
const IND_ORDER = [
  "r3fd", "acwi", "mcclellan", "putcall", "feargreed",
  "lowry", "zweig", "volcurve", "highs52w",
];
const IND_NUMS = {
  r3fd: "1", acwi: "2", mcclellan: "3", putcall: "4", feargreed: "5",
  lowry: "6", zweig: "7", volcurve: "8", highs52w: "9",
};

// ═══════════════════════════════════════════════════════════════
// Helper
// ═══════════════════════════════════════════════════════════════
function isSignalActive(ind) {
  if (!ind.signals || ind.signals.length === 0) return false;
  const last = ind.signals[ind.signals.length - 1];
  const lastDate = new Date(last);
  const now = new Date();
  const diffDays = (now - lastDate) / (1000 * 60 * 60 * 24);
  return diffDays <= 10;
}

// ═══════════════════════════════════════════════════════════════
// Backtest computation
// ═══════════════════════════════════════════════════════════════
const HORIZONS = [
  { key: "1W", days: 5 },
  { key: "1M", days: 21 },
  { key: "3M", days: 63 },
  { key: "6M", days: 126 },
  { key: "1Y", days: 252 },
];

// 1 when the S&P 500 closed at its lowest close of the last 10 sessions.
// The pipeline publishes it as composite.low2w; older JSON files don't have
// it yet, so it is rebuilt from the S&P 500 closes in that case.
function lowFlags(composite) {
  const { spx, low2w } = composite;
  if (Array.isArray(low2w) && low2w.length === spx.length) return low2w;
  return spx.map((v, i) => {
    if (!(v > 0)) return 0;
    let min = Infinity;
    for (let j = Math.max(0, i - 9); j <= i; j++) {
      if (spx[j] > 0 && spx[j] < min) min = spx[j];
    }
    return v <= min ? 1 : 0;
  });
}

// Spacing rule for repeat ▲ BUY signals. The pipeline publishes it as
// composite.rule (market-dashboard/compute_btd_json.py), so changing it there is
// enough; these defaults only apply to older JSON files that don't carry it.
function spacingRule(composite) {
  const r = composite?.rule || {};
  const num = (v, d) => (Number.isFinite(v) ? v : d);
  return {
    minGap: num(r.minGap, 5),
    retestWindow: num(r.retestWindow, 15),
    retestDrop: num(r.retestDrop, 0.02),
    exceptionDrop: num(r.exceptionDrop, 0.03),
  };
}

const pctLabel = (x) => `${+(x * 100).toFixed(1)}%`;

function computeBacktest(composite, minScore, holdDays, dateRange) {
  if (!composite?.dates?.length) return null;

  const { dates, scores, spx } = composite;
  const n = dates.length;
  const low = lowFlags(composite);

  // Date range filter
  const cutoff = tfCutoff(dateRange);
  const cutStr = cutoff ? cutoff.toISOString().split("T")[0] : null;
  const startIdx = cutStr ? dates.findIndex((d) => d >= cutStr) : 0;
  const si = Math.max(0, startIdx);

  // Same rule as the live ▲ BUY signal (market-dashboard/compute_btd_json.py):
  // score >= minScore AND the S&P 500 at a 2-week closing low, spaced out. Against
  // the previous signal (gap in sessions, drop = how far the close is below it) it
  // needs: gap > RETEST_WINDOW, or gap > MIN_GAP and drop >= RETEST_DROP, or
  // drop >= EXCEPTION_DROP at any gap. Run over the full history, so a shorter
  // range starts with the same ▲ as the chart.
  const {
    minGap: MIN_GAP, retestWindow: RETEST_WINDOW, retestDrop: RETEST_DROP, exceptionDrop: EXCEPTION_DROP,
  } = spacingRule(composite);
  const triggers = [];
  let last = -1;
  for (let i = 0; i < n; i++) {
    if (!(scores[i] >= minScore && low[i] && spx[i] > 0)) continue;
    if (last >= 0) {
      const gap = i - last;
      const drop = 1 - spx[i] / spx[last];
      const allowed = gap > RETEST_WINDOW
        || (gap > MIN_GAP && drop >= RETEST_DROP - 1e-12)
        || drop >= EXCEPTION_DROP - 1e-12;
      if (!allowed) continue;
    }
    last = i;
    if (i >= si) triggers.push(i);
  }

  // Forward returns for each trigger at all horizons
  const trades = triggers.map((idx) => {
    const entry = spx[idx];
    const fwd = {};
    for (const h of HORIZONS) {
      const exitIdx = idx + h.days;
      if (exitIdx < n && spx[exitIdx] > 0) {
        fwd[h.key] = (spx[exitIdx] - entry) / entry;
      } else {
        fwd[h.key] = null;
      }
    }
    return { idx, date: dates[idx], entry, score: scores[idx], fwd };
  });

  // Equity curve: compound returns for selected holding period
  let equity = 100;
  let holdUntil = -1;
  const eqDates = [];
  const eqStrategy = [];
  const eqBuyHold = [];
  const firstSpx = si < n ? spx[si] : 1;
  const trigSet = new Set(triggers);

  for (let i = si; i < n; i++) {
    if (spx[i] <= 0) continue;
    eqDates.push(dates[i]);
    eqBuyHold.push(100 * spx[i] / firstSpx);

    if (trigSet.has(i) && i >= holdUntil) {
      const exitIdx = Math.min(i + holdDays, n - 1);
      if (spx[exitIdx] > 0) {
        const ret = (spx[exitIdx] - spx[i]) / spx[i];
        equity *= (1 + ret);
      }
      holdUntil = i + holdDays;
    }
    eqStrategy.push(equity);
  }

  // Summary stats for selected hold period
  const holdKey = HORIZONS.find((h) => h.days === holdDays)?.key || "1M";
  const returns = trades.map((t) => t.fwd[holdKey]).filter((r) => r != null);
  const wins = returns.filter((r) => r > 0).length;
  const avgReturn = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const bestTrade = returns.length ? Math.max(...returns) : 0;
  const worstTrade = returns.length ? Math.min(...returns) : 0;

  // Max drawdown of strategy equity curve
  let peak = 0, maxDD = 0;
  for (const v of eqStrategy) {
    if (v > peak) peak = v;
    const dd = (peak - v) / peak;
    if (dd > maxDD) maxDD = dd;
  }

  // Forward return stats per horizon (signal days + all days baseline)
  const horizonStats = HORIZONS.map((h) => {
    const rets = trades.map((t) => t.fwd[h.key]).filter((r) => r != null);
    const avg = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
    const w = rets.length ? rets.filter((r) => r > 0).length / rets.length : 0;
    // All-days baseline: average forward return from any random day
    let allDayRets = [];
    for (let j = si; j < n - h.days; j++) {
      if (spx[j] > 0 && spx[j + h.days] > 0) {
        allDayRets.push((spx[j + h.days] - spx[j]) / spx[j]);
      }
    }
    const allDayAvg = allDayRets.length ? allDayRets.reduce((a, b) => a + b, 0) / allDayRets.length : 0;
    const allDayWin = allDayRets.length ? allDayRets.filter((r) => r > 0).length / allDayRets.length : 0;
    return { key: h.key, avg, winRate: w, count: rets.length, allDayAvg, allDayWin, allDayCount: allDayRets.length };
  });

  return {
    trades,
    equity: { dates: eqDates, strategy: eqStrategy, buyHold: eqBuyHold },
    stats: {
      numTrades: trades.length,
      avgReturn,
      winRate: returns.length ? wins / returns.length : 0,
      bestTrade,
      worstTrade,
      maxDrawdown: maxDD,
      holdKey,
    },
    horizonStats,
    triggerIndices: triggers,
  };
}

// ═══════════════════════════════════════════════════════════════
// Numbers and scales
// ═══════════════════════════════════════════════════════════════
const whole = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });
const pct = (v) => v == null ? "—" : `${(v * 100) >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
const tone = (v) => v == null ? "dim" : v >= 0 ? "up" : "down";
const indexOf = (dates) => { const at = new Map(); dates.forEach((d, i) => at.set(d, i)); return at; };
const spxDomain = (spx) => {
  const v = spx.filter((x) => x != null && x > 0);
  return [Math.exp(Math.log(Math.min(...v)) - 0.04), Math.exp(Math.log(Math.max(...v)) + 0.04)];
};
/** A dot on the S&P 500 line for every signal in view. */
const dotsOn = (dates, values, signals, kind = "on", r = 4) => {
  const at = indexOf(dates);
  return signals.map((d) => at.get(d)).filter((i) => i != null && values[i] > 0).map((i) => ({ i, y: values[i], kind, r }));
};

// ═══════════════════════════════════════════════════════════════
// Charts
// ═══════════════════════════════════════════════════════════════
function CompositeChart({ dates, spx, scores, triggers }) {
  if (dates.length < 2) return null;
  const buys = new Set(triggers);
  return (
    <TimeChart
      dates={dates} height={470} label="S&P 500 with the buy triggers, and how many of the nine indicators are on"
      panels={[
        { title: "S&P 500, log scale", share: 2.5, scale: "log", domain: spxDomain(spx), format: whole,
          lines: [{ name: "S&P 500", values: spx, tone: "soft", end: true }], marks: dotsOn(dates, spx, triggers) },
        { title: "Indicators on, of nine", share: 1, domain: [0, 9], ticks: [0, 3, 6, 9],
          bars: [{ values: scores, tone: (v) => (v >= 3 ? "g2" : "off") }] },
      ]}
      tip={(i) => ({ head: day(dates[i]), rows: [["S&P 500", spx[i]?.toLocaleString("en-US", { maximumFractionDigits: 1 })], ["Indicators on", `${scores[i]} of 9`], buys.has(dates[i]) && [<Signal key="buy" kind="on">Buy trigger</Signal>]] })}
    />
  );
}

function IndicatorChart({ dates, spx, values, name, signals, threshold }) {
  const fmt = (v) => Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
  return (
    <TimeChart
      dates={dates} height={360} label={`S&P 500 and ${name}`}
      panels={[
        { title: "S&P 500", share: 0.55, domain: extent([spx]), format: whole, count: 3, lines: [{ name: "S&P 500", values: spx, tone: "g2" }], marks: dotsOn(dates, spx, signals) },
        { title: name, share: 0.45, domain: extent([values]), format: fmt, count: 3, lines: [
          ...(threshold != null ? [{ name: "Threshold", values: values.map(() => threshold), tone: "g1", dots: true, end: fmt(threshold) }] : []), { name: "Now", values, tone: "text", end: true }] },
      ]}
      tip={(i) => ({ head: day(dates[i]), rows: [["S&P 500", spx[i]?.toLocaleString("en-US", { maximumFractionDigits: 2 })], [name, values[i]?.toFixed(3)]] })}
    />
  );
}

function EquityCurveChart({ dates, strategy, buyHold, triggerDates }) {
  if (dates.length < 2) return null;
  const all = [...strategy, ...buyHold].filter((v) => v != null && isFinite(v));
  const total = (a) => (a.length >= 2 ? (a[a.length - 1] / a[0] - 1) * 100 : 0);
  const signed = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
  return (
    <TimeChart
      dates={dates} height={390} label="Growth of 100 with the strategy and with buy and hold"
      panels={[{
        domain: [Math.min(...all) * 0.98, Math.max(...all) * 1.02], format: whole, base: 100, count: 5,
        lines: [{ name: "Buy and hold", values: buyHold, tone: "g2", end: signed(total(buyHold)) }, { name: "Strategy", values: strategy, tone: "light", fish: true, end: signed(total(strategy)) }],
        marks: dotsOn(dates, strategy, triggerDates || [], "event", 2.6),
      }]}
      tip={(i) => ({ head: day(dates[i]), rows: [["Strategy", strategy[i]?.toFixed(1), true], ["Buy and hold", buyHold[i]?.toFixed(1)]] })}
    />
  );
}

// ═══════════════════════════════════════════════════════════════
// IndicatorRow: opens to the history of the indicator
// ═══════════════════════════════════════════════════════════════
function IndicatorRow({ id, indicator, isActive }) {
  const [expanded, setExpanded] = useState(false);
  const [tf, setTf] = useState("2Y");

  const { dates: slD, arrays: [slSpx, slVal] } = useMemo(
    () => sliceByTf(indicator.dates, [indicator.spx, indicator.values], tf),
    [indicator, tf]
  );

  const { zoomStart, zoomEnd, setZoom } = useZoom(slD.length);
  const zDates = useMemo(() => slD.slice(zoomStart, zoomEnd + 1), [slD, zoomStart, zoomEnd]);
  const zSpx = useMemo(() => slSpx.slice(zoomStart, zoomEnd + 1), [slSpx, zoomStart, zoomEnd]);
  const zVal = useMemo(() => slVal.slice(zoomStart, zoomEnd + 1), [slVal, zoomStart, zoomEnd]);

  return (
    <Item no={IND_NUMS[id]} name={indicator.name} open={expanded} onToggle={() => setExpanded(!expanded)}
      aside={<Signal kind={isActive ? "on" : "off"}>{isActive ? "BUY" : "Idle"}</Signal>}>
      <div style={{ marginBottom: 12 }}><Range options={TF_LIST} value={tf} onChange={setTf} count={zDates.length} /></div>
      <IndicatorChart dates={zDates} spx={zSpx} values={zVal} name={indicator.name} signals={indicator.signals} threshold={indicator.threshold} />
      <ZoomSlider totalCount={slD.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={slD} />
    </Item>
  );
}

// ═══════════════════════════════════════════════════════════════
// BacktestView
// ═══════════════════════════════════════════════════════════════
function BacktestView({ data }) {
  const [minScore, setMinScore] = useState(3);
  const [holdDays, setHoldDays] = useState(21);
  const [dateRange, setDateRange] = useState("ALL");

  const bt = useMemo(
    () => computeBacktest(data?.composite, minScore, holdDays, dateRange),
    [data, minScore, holdDays, dateRange]
  );
  const rule = spacingRule(data?.composite);

  const eqLen = bt?.equity?.dates?.length || 0;
  const { zoomStart: eqZS, zoomEnd: eqZE, setZoom: setEqZoom } = useZoom(eqLen);
  const eqZoomed = useMemo(() => {
    if (!bt) return null;
    return {
      dates: bt.equity.dates.slice(eqZS, eqZE + 1),
      strategy: bt.equity.strategy.slice(eqZS, eqZE + 1),
      buyHold: bt.equity.buyHold.slice(eqZS, eqZE + 1),
    };
  }, [bt, eqZS, eqZE]);

  if (!bt) return null;
  const s = bt.stats, holdName = HORIZONS.find((h) => h.days === holdDays)?.key || "—";

  return (
    <>
      <div className="tl-bar">
        <Segmented label="Minimum score" options={[2, 3, 4, 5]} value={minScore} onChange={setMinScore} />
        <Segmented label="Hold" options={HORIZONS.map((h) => ({ value: h.days, label: h.key }))} value={holdDays} onChange={setHoldDays} />
        <Range options={TF_LIST} value={dateRange} onChange={setDateRange} count={bt.trades.length} unit="signals" className="tl-bar-end" />
      </div>

      <div className="tl-cols">
        <div className="tl-stack">
          <Section title="Equity curve" sub="Growth of 100" note={<>
            <b>How to read it.</b> A trade is taken when the composite score is at least the minimum score and the S&P 500 closes at a 2-week low (lowest close of the last 10 sessions). Signals within {rule.minGap} sessions of the previous trade are skipped unless the S&P 500 is at least {pctLabel(rule.exceptionDrop)} below the previous entry, and within {rule.retestWindow} sessions a new trade also needs the S&P 500 at least {pctLabel(rule.retestDrop)} below the previous entry. At a minimum score of 3 the trades are exactly the BUY signals of the live tab. The lit line is the cumulative return of buying the S&P 500 at each trade and holding for the selected period; the grey line is buy and hold; a white dot marks each entry. The strategy captures short-term mean reversion after broad market stress.
          </>}>
            {eqZoomed && <EquityCurveChart dates={eqZoomed.dates} strategy={eqZoomed.strategy} buyHold={eqZoomed.buyHold} triggerDates={bt.trades.map((t) => t.date)} />}
            {bt.equity.dates.length > 0 && <ZoomSlider totalCount={eqLen} zoomStart={eqZS} zoomEnd={eqZE} onChange={setEqZoom} dates={bt.equity.dates} />}
          </Section>
        </div>

        <div className="tl-stack">
          <Section title="Summary" sub={`Hold ${holdName}`} note={<><b>Average return</b> is the mean over all trades. <b>Win rate</b> is the share of trades that made money. <b>Max drawdown</b> is the largest fall of the strategy from a peak.</>}>
            <Stats min={120}>
              <Stat label="Average return" value={pct(s.avgReturn)} tone="lit" />
              <Stat label="Win rate" value={`${(s.winRate * 100).toFixed(0)}%`} />
              <Stat label="Trades" value={s.numTrades} />
              <Stat label="Best trade" value={pct(s.bestTrade)} />
              <Stat label="Worst trade" value={pct(s.worstTrade)} />
              <Stat label="Max drawdown" value={`-${(s.maxDrawdown * 100).toFixed(1)}%`} />
            </Stats>
          </Section>

          <Section title="Average forward returns" sub="S&P 500" note={<><b>After a signal</b> is the average S&P 500 return after a BUY signal. <b>Any day</b> is the average over the same time from any day, the baseline. A signal that keeps beating it has a real edge.</>}>
            <div className="tl-scroll">
              <table className="tl-table">
                <thead><tr><th scope="col">Horizon</th><th scope="col" className="r">After a signal</th><th scope="col" className="r">Win rate</th><th scope="col" className="r">Trades</th><th scope="col" className="r">Any day</th><th scope="col" className="r">Win rate</th><th scope="col" className="r">Days</th></tr></thead>
                <tbody>
                  {bt.horizonStats.map((h) => (
                    <tr key={h.key}>
                      <th scope="row">{h.key}</th>
                      <td className="r lit">{pct(h.avg)}</td>
                      <td className="r up">{(h.winRate * 100).toFixed(0)}%</td>
                      <td className="r">{h.count}</td>
                      <td className="r dim">{pct(h.allDayAvg)}</td>
                      <td className="r dim">{(h.allDayWin * 100).toFixed(0)}%</td>
                      <td className="r dim">{h.allDayCount.toLocaleString("en-US")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      </div>

      <Section title="Trade log" sub={`${bt.trades.length} signals, S&P 500 return after each`} style={{ marginTop: 30 }}>
        <div className="tl-scroll" style={{ maxHeight: 420 }} tabIndex={0} role="group" aria-label="Trade log">
          <table className="tl-table stick tight">
            <thead><tr><th scope="col">Date</th><th scope="col" className="r">S&P 500</th><th scope="col" className="r">Score</th>{HORIZONS.map((h) => <th key={h.key} scope="col" className="r">{h.key}</th>)}</tr></thead>
            <tbody>
              {bt.trades.slice().reverse().map((t) => (
                <tr key={t.date}>
                  <th scope="row">{day(t.date)}</th>
                  <td className="r">{whole(t.entry)}</td>
                  <td className="r">{t.score}</td>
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

// ═══════════════════════════════════════════════════════════════
// LiveSignalView: the main BTD content
// ═══════════════════════════════════════════════════════════════
function LiveSignalView({ data }) {
  const [compTf, setCompTf] = useState("ALL");
  const rule = spacingRule(data?.composite);

  const compSliced = useMemo(() => {
    if (!data?.composite) return null;
    const { dates, arrays: [spx, scores, ma2] } = sliceByTf(
      data.composite.dates,
      [data.composite.spx, data.composite.scores, data.composite.ma2],
      compTf
    );
    const dateSet = new Set(dates);
    const triggers = (data.composite.triggers || []).filter((t) => dateSet.has(t));
    return { dates, spx, scores, ma2, triggers };
  }, [data, compTf]);

  const compLen = compSliced?.dates?.length || 0;
  const { zoomStart: compZS, zoomEnd: compZE, setZoom: setCompZoom } = useZoom(compLen);
  const compZoomed = useMemo(() => {
    if (!compSliced) return null;
    const zd = compSliced.dates.slice(compZS, compZE + 1);
    const dateSet = new Set(zd);
    return {
      dates: zd,
      spx: compSliced.spx.slice(compZS, compZE + 1),
      scores: compSliced.scores.slice(compZS, compZE + 1),
      triggers: compSliced.triggers.filter((t) => dateSet.has(t)),
    };
  }, [compSliced, compZS, compZE]);

  const activeCount = data?.indicators
    ? IND_ORDER.filter((id) => data.indicators[id] && isSignalActive(data.indicators[id])).length
    : 0;

  return (
    <>
      <div className="tl-bar">
        <Key style={{ margin: 0 }} items={[{ name: "Buy trigger", shape: "on" }, { name: "Three or more indicators on", shape: "bar", tone: "g2" }, { name: "One or two", shape: "bar", tone: "off" }]} />
        <Range options={TF_LIST} value={compTf} onChange={setCompTf} count={compZoomed?.dates.length} className="tl-bar-end" />
      </div>
      <div className="tl-cols">
        <Section title="Composite signal" note={<>
          <b>How to read it.</b> The composite counts how many of the nine indicators are on at the same time. When three or more fire within a 10-day window and the S&P 500 closes at a 2-week low (lowest close of the last 10 sessions), the model gives a BUY signal, the lit dot. Repeat signals are spaced out: at least {rule.minGap + 1} sessions apart unless the S&P 500 closes at least {pctLabel(rule.exceptionDrop)} below the last one, and within {rule.retestWindow} sessions of the last one it must be at least {pctLabel(rule.retestDrop)} lower. Clustered signals have come before meaningful S&P 500 bounces.
        </>}>
          {compZoomed && <CompositeChart dates={compZoomed.dates} spx={compZoomed.spx} scores={compZoomed.scores} triggers={compZoomed.triggers} />}
          {compSliced && <ZoomSlider totalCount={compLen} zoomStart={compZS} zoomEnd={compZE} onChange={setCompZoom} dates={compSliced.dates} />}
        </Section>

        <Section title="Indicators" sub={`${activeCount} of 9 on`} aside={<span className="tl-sub">Open a row for its history</span>} note={<>
          Each indicator watches a different side of market stress: breadth, sentiment, volatility, momentum. <b>BUY</b> means it has fired within the last 10 days, <b>Idle</b> that it has not.
        </>}>
          <div>
            {data?.indicators && IND_ORDER.map((id) => {
              const ind = data.indicators[id];
              if (!ind) return null;
              return <IndicatorRow key={id} id={id} indicator={ind} isActive={isSignalActive(ind)} />;
            })}
          </div>
        </Section>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// Main App
// ═══════════════════════════════════════════════════════════════
export default function App() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [subTab, setSubTab] = useState("LIVE SIGNAL");
  const lastLoad = useRef(0), busy = useRef(false);

  // quiet: a reload in the background; if it fails, the page keeps the data it has
  const loadData = useCallback(async (force = false, quiet = false) => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (force) setRefreshing(true);
      else setLoading(true);
      if (!quiet) setError(null);
      const d = await fetchData(force);
      setData(d);
      setError(null);
      lastLoad.current = Date.now();
    } catch (e) {
      if (!quiet) setError(e.message);
    } finally {
      busy.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // A tab left open (common on phones) keeps the data it first loaded. When it comes
  // back into view with data over 10 minutes old, it fetches the latest file.
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible" || !lastLoad.current) return;
      if (Date.now() - lastLoad.current > 10 * 60 * 1000) loadData(true, true);
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, [loadData]);

  const fetchedAt = data?.computedAt || data?.fetchedAt;
  const m = data?.metrics || {};
  const scoreKind = m.btdScore >= 3 ? "on" : m.btdScore >= 1 ? "armed" : "off";
  const scoreLabel = m.btdScore >= 3 ? "Elevated" : m.btdScore >= 1 ? "Moderate" : "Normal";

  return (
    <div className="tl-app">
      <Header
        title="Buy the dip"
        state={data && <>
          <Pill kind={scoreKind}>{scoreLabel}, {m.btdScore}/9</Pill>
          <span>Last signal <b>{day(m.lastSignalDate) || "—"}</b></span>
          <span>Last trigger <b>{day(m.lastTriggerDate) || "—"}</b></span>
        </>}
        tabs={[["LIVE SIGNAL", "Live signal"], ["BACKTEST", "Backtest"]]} tab={subTab} onTab={setSubTab}
        updated={fetchedAt} onRefresh={() => loadData(true)} refreshing={refreshing}
      />
      <main className="tl-main">
        {loading ? <Loading>Fetching the indicators</Loading>
          : error ? <Failure onRetry={() => loadData(true)}>The data service answered: {error}</Failure>
          : subTab === "LIVE SIGNAL" ? <LiveSignalView data={data} /> : <BacktestView data={data} />}
      </main>
      <Footer>Barchart data, updated through GitHub Actions. Research on past prices, not advice.</Footer>
    </div>
  );
}
