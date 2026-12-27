import { Fragment, useState, useEffect, useMemo } from "react";
import { TF_LIST, sliceByTf, useZoom } from "./shared.js";
import { useLatest } from "./taillight/latest.js";
import { Coded, H_KEYS, HistoryItem, pct, spxDomain, tone, wear } from "./parts.jsx";
import { TIER_COLOR } from "./codes.js";
import BacktestView from "./Backtest.jsx";
import { TL, day as dayOf, slate } from "./taillight/tokens.js";
import { Failure, Footer, Header, KV, Loading, Note, Pill, Range, Section, Segmented, Signal, Stat, Stats, ZoomSlider } from "./taillight/ui.jsx";
import { Key, TimeChart, stretches } from "./taillight/chart.jsx";

// ═══════════════════════════════════════════════════════════════
// BUY WINDOW page, version 2 (22 December 2026): buy window + clean dips, opened with ?view=window
// Data: data/datasets/btd_window.json (market-dashboard, compute_buy_window_json.py) via /api/window
// CLEAN = fear gap (z of VIX minus z of MOVE, 756 sessions) of 1 or more, and WTI below its level on the day of the last S&P 500 high
// ═══════════════════════════════════════════════════════════════
const TABS = ["LIVE", "SIGNALS", "BACKTEST", "FINDINGS"];
const BUYS = [1, 2, 3, 4];
const FILTERS = { "All purchases": BUYS, "Tier 1": [1], "Tier 2": [2], "Tier 3": [3], "Tier 4": [4], Skipped: [0], "Panic days": [5] };
// The size of the dot is the size of the purchase: a full tranche, a half, a quarter. The newest rule is an outline, a panic day a ring. Tiers 1 and 2 have a colour (codes.js).
const TIERS = {
  1: { name: "HIGH CONVICTION", dot: { kind: "on", r: 6.6 }, act: "A full tranche (the cash you set aside for one dip). Best held 3 to 12 months." },
  2: { name: "STRONG", dot: { kind: "on", r: 5 }, act: "Half a tranche, for 1 to 12 months." },
  3: { name: "TACTICAL", dot: { kind: "on", r: 3.6 }, act: "A quarter of a tranche, for up to 6 months." },
  4: { name: "CLEAN DIP", dot: { kind: "armed", r: 3.8 }, act: "A quarter of a tranche, for up to 6 months. The newest rule: treat it as unproven." },
  0: { name: "SKIP", dot: { kind: "dot", r: 2.3, dy: 7 }, act: "Do not add. These dips earned less than an average day." },
  5: { name: "PANIC DAY", dot: { kind: "ring", r: 4 }, act: "No purchase by itself. It opens the window." },
};
const OPENED = { 2: TIER_COLOR[1], 1: TIER_COLOR[2] }; // a window opened by a thrust (2) or a panic (1), in the colour of the tier a BTD trigger gets in it
const lampOf = (t) => (t === 4 ? "armed" : BUYS.includes(t) ? "on" : t === 5 ? "ring" : "off");
const day = (d) => (d ? dayOf(d) : "—");
const fmt = (v) => v == null ? "—" : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
const num = (v) => v == null ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: 0 });
const pc = (v) => v == null ? "—" : `${Math.round(v * 100)}%`;
const cap = (s) => s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s;
/** Event names come in capitals: "FIRST CLOSE -5%" reads "First close -5%". */
const eventName = (s) => cap(s).replace(/\bbtd\b/gi, "BTD");
const plain = (v, d = 1) => v == null ? "—" : `${(v * 100).toFixed(d)}%`;

function useNarrow(limit = 700) {
  const [narrow, setNarrow] = useState(window.innerWidth < limit);
  useEffect(() => {
    const f = () => setNarrow(window.innerWidth < limit);
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [limit]);
  return narrow;
}

// S&P 500 (log) with the buy window as bands and one dot per event; under it the fear gap on the same dates,
// filled where it is 1 or more; the strip marks clean days (oil below its level at the high as well).
// A band says on top which tier a BTD trigger gets in it
function WindowChart({ dates, spx, win, gap, oil, marks, need }) {
  if (dates.length < 2) return null;
  const dots = []; for (let i = 0; i < dates.length; i++) { const e = marks[dates[i]]; if (e && spx[i] > 0) dots.push({ i, y: spx[i], tier: e.tier, color: TIER_COLOR[e.tier], ...TIERS[e.tier].dot }); }
  dots.sort((a, b) => BUYS.includes(a.tier) - BUYS.includes(b.tier));
  const clipped = gap.map((g) => (g == null ? null : Math.max(-4, Math.min(5, g))));
  const bands = [2, 1].flatMap((k) => stretches(win, (w) => w === k).map(([from, to]) => ({ from, to, lit: OPENED[k] })));
  return (
    <TimeChart
      dates={dates} height={500} label="S&P 500 with the buy window and every signal, and the fear gap"
      panels={[
        { title: "S&P 500, log scale", share: 3, scale: "log", domain: spxDomain(spx, 0.05), format: num, bands, lines: [{ name: "S&P 500", values: spx, tone: "soft", end: true }], marks: dots },
        { title: "Fear gap: VIX minus MOVE, in standard deviations", share: 1.1, domain: [-4, 5], ticks: [-4, 0, need, 4], format: (v) => String(v),
          bars: [{ values: clipped.map((g) => (g != null && g >= need ? g : null)), base: need, tone: "g3", fill: 1 }],
          lines: [{ name: "Fear gap", values: clipped, tone: "g1", gaps: true, end: fmt(gap[gap.length - 1]) }],
          strips: stretches(gap, (g, i) => g >= need && oil[i] < 0).map(([from, to]) => ({ from, to, tone: "light" })) },
      ]}
      tip={(i) => { const e = marks[dates[i]]; return { head: day(dates[i]), rows: [
        ["S&P 500", spx[i]?.toLocaleString("en-US", { maximumFractionDigits: 1 })],
        ["Fear gap", gap[i] == null ? "—" : gap[i].toFixed(2), gap[i] >= 1], ["Oil since the high", pct(oil[i]), oil[i] < 0],
        ["Window", win[i] === 2 ? "Open after a thrust" : win[i] === 1 ? "Open after a panic" : "Closed", OPENED[win[i]]],
        e && [eventName(e.kind), `${BUYS.includes(e.tier) ? `Tier ${e.tier} ` : ""}${TIERS[e.tier].name}`, TIER_COLOR[e.tier] || BUYS.includes(e.tier)],
      ] }; }}
    />
  );
}

function verdict(data) {
  const w = data.now, m = w.macro, t = w.tierToday, thrust = w.open && w.openedBy === "THRUST";
  if (BUYS.includes(t)) return { kind: lampOf(t), color: TIER_COLOR[t], head: `BUY signal, tier ${t}`, text: `${w.dipToday.length ? `Today: ${w.dipToday.join(", ")}. ` : ""}${TIERS[t].act} Buy at the next close.` };
  const why = [!m.gapOk && `the fear gap is ${fmt(m.gap)} and has to be ${m.gapMin} or more`, !m.oilOk && `oil is above its level of ${day(m.highDate)}`].filter(Boolean).join(", and ");
  if (!m.known) return { kind: "ring", head: "No reading", text: `${m.oilChange == null ? "The oil price" : "The VIX or MOVE"} is missing for the last session, so the macro question cannot be answered today.` };
  if (t === 5) return { kind: "ring", head: "Panic day", text: `The stress gauges reached their extremes close to the high. That opens the window for ${data.rule.window} sessions. It is not a purchase by itself: the next BTD trigger or ten-day low counts if it is clean.` };
  if (w.dipToday.length) return { kind: "off", head: "Skip this dip", text: `Today: ${w.dipToday.join(", ")}. ${w.open && w.dipToday.every((x) => x.startsWith("first close")) ? "While the window is open only BTD triggers and ten-day lows count." : `It is not clean: ${why}.`}` };
  const lows = `a BTD trigger, or a close below ${num(w.nextLow)} (ten-day low)${!w.open && w.fivePercentLevel ? `, or the first close below ${num(w.fivePercentLevel)} (5% off the high)` : ""}`;
  if (thrust) return { kind: "armed", head: "No dip today", text: `A thrust is live, so the next dip counts without the macro question: ${lows}.` };
  if (m.clean) return { kind: "armed", head: "Clean, waiting for a dip", text: `The next dip signal would count: ${lows}.` };
  return { kind: "off", head: "No purchase today", text: `No dip signal, and not clean: ${why}. The next dip counts only if it is clean, or after a breadth thrust.${m.gapOk ? "" : ` With MOVE where it is, the VIX would have to be ${fmt(m.vixNeeded)} or more.`}` };
}

function TodayPanel({ data }) {
  const w = data.now, m = w.macro, v = verdict(data);
  const yes = (on) => <Signal kind={on ? "on" : "off"}>{on ? "Yes" : "No"}</Signal>;
  const rel = (z) => z == null ? "—" : `${Math.abs(z).toFixed(2)} ${z >= 0 ? "above" : "below"}`;
  const of = (d) => d && d !== data.asOf ? ` of ${day(d)}` : "";      // the MOVE of the day can arrive after the first evening run
  return (
    <>
      <div className="tl-callout" style={{ marginBottom: 6 }}>
        <p style={{ fontSize: 20, lineHeight: 1.2, fontWeight: 780, fontStretch: "108%", letterSpacing: "-0.018em", color: v.color || (v.kind === "on" ? "var(--tl-light)" : "var(--tl-text)") }}>{v.head}</p>
        <p style={{ marginTop: 5 }}>{v.text}</p>
      </div>
      <KV label={`1. Fear only in stocks? Gap ${fmt(m.gap)}, needs ${m.gapMin}`} sub={`VIX ${fmt(m.vix)}${of(m.vixDate)} is ${rel(m.zVix)} its three-year average, MOVE ${fmt(m.move)}${of(m.moveDate)} is ${rel(m.zMove)} (standard deviations)`}>{yes(m.gapOk)}</KV>
      <KV label={`2. Oil below its level at the last high? ${pct(m.oilChange)}`} sub={`$${m.oil?.toFixed(2)} (price of ${day(m.oilDate)}${m.oilSource === "EIA" ? "" : ", futures"}) against $${m.oilAtHigh?.toFixed(2)} on ${day(m.highDate)}`}>{yes(m.oilOk)}</KV>
      <KV label="Clean: 1 and 2">{yes(m.clean)}</KV>
      <KV label="Buy window" sub={w.open ? `${cap(w.openedBy)} on ${day(w.openedOn)}, closes on ${day(w.closes)} (${w.sessionsLeft} sessions left)` : "Opens after a breadth thrust or a panic near the highs"}><Signal kind={w.open ? "on" : "off"}>{w.open ? "Open" : "Closed"}</Signal></KV>
      <KV label="Last purchase signal" sub={w.lastBuy ? `${day(w.lastBuy.date)} at ${num(w.lastBuy.spx)}, fear gap ${fmt(w.lastBuy.gap)}` : null}>{w.lastBuy ? <Coded color={TIER_COLOR[w.lastBuy.tier]}><Signal kind={lampOf(w.lastBuy.tier)}>Tier {w.lastBuy.tier}</Signal></Coded> : "—"}</KV>
      <KV label="From the 52-week high" sub={`${day(w.highDate)}, ${w.sessionsSinceHigh} sessions ago`}>{pct(w.belowHigh)}</KV>
      <KV label="Breadth thrust score" sub="2 is a confirmation: tier 1, and it opens the window">{w.thrustScore}/4</KV>
      <KV label="Stress gauges at an extreme" sub={`${w.needGauges} make a panic day if the high is less than ${data.rule.fresh} sessions old`}>{w.panicGauges}/{w.availableGauges}</KV>
    </>
  );
}

function GaugeRow({ num: no, g, data }) {
  const p = g.percentile;
  const series = useMemo(() => [data.gaugeSpx, g.values, g.uppers, g.values.map(() => null)], [data, g]);
  return (
    <HistoryItem no={no} name={g.name} triggerName="Extreme" height={310}
      aside={<>
        <span><b>{fmt(g.value)}</b> of {fmt(g.extreme)}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }} title="Five-year percentile">
          <span style={{ width: 64, height: 6, borderRadius: 3, background: TL.grid, display: "block", overflow: "hidden" }}><span style={{ display: "block", height: "100%", borderRadius: 3, width: `${Math.round((p || 0) * 100)}%`, background: g.active ? TL.light : p >= 0.8 ? TL.g1 : TL.g3 }} /></span>
          <span style={{ width: 24, textAlign: "right" }}>{p == null ? "—" : Math.round(p * 100)}</span>
        </span>
        <span style={{ minWidth: 74 }}><Signal kind={g.active ? "on" : "off"}>{g.active ? "Extreme" : "Normal"}</Signal></span>
      </>}
      rule={<><b>Rule.</b> At or above its own 97.5th percentile of the last five years (the dotted line), within the last five sessions. Last extreme {day(g.lastExtreme)}. Reading of {day(g.valueDate)}.</>}
      dates={data.gaugeDates} series={series} events={[]} />
  );
}

/** A table with its column names. left: the columns that read as words. */
function Table({ names, left = [], tight, children }) {
  return (
    <div className="tl-scroll"><table className={`tl-table${tight ? " tight" : ""}`}>
      <thead><tr>{names.map((h, i) => <th key={h} scope="col" className={i === 0 || left.includes(h) ? undefined : "r"}>{h}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table></div>
  );
}

function LiveView({ data }) {
  const [tf, setTf] = useState("10Y");
  const narrow = useNarrow();
  const cols = narrow ? [["1M", "m1"], ["6M", "m6"]] : [["1W", "w1"], ["1M", "m1"], ["3M", "m3"], ["6M", "m6"], ["1Y", "m12"]];
  const s = useMemo(() => {
    const c = data.series;
    const { dates, arrays: [spx, win, gap, oil] } = sliceByTf(c.dates, [c.spx, c.window, c.gap, c.oil], tf);
    return { dates, spx, win, gap, oil };
  }, [data, tf]);
  const marks = useMemo(() => Object.fromEntries(data.events.map((e) => [e.date, e])), [data]);
  const { zoomStart, zoomEnd, setZoom } = useZoom(s.dates.length);
  const z = (a) => a.slice(zoomStart, zoomEnd + 1);
  const d = data.study.days;
  const today = <Section title="Today" sub={`Close of ${day(data.asOf)}`}><TodayPanel data={data} /></Section>;
  return (
    <>
      <div className="tl-bar">
        <Key style={{ margin: 0 }} items={[...BUYS.map((k) => ({ name: `Tier ${k}`, shape: TIERS[k].dot.kind, r: Math.min(5.2, TIERS[k].dot.r), color: TIER_COLOR[k] })), { name: "Panic day", shape: "ring" }, { name: "Skipped dip", shape: "dot", r: 3 }]} />
        <Range options={TF_LIST} value={tf} onChange={setTf} count={narrow ? null : zoomEnd - zoomStart + 1} className="tl-bar-end" />
      </div>
      <div className="tl-cols">
        <div className="tl-stack">
          {narrow && today}
          <Section title="Clean dips and the buy window" note={<>
            <b>How to read it.</b> Before buying a dip, ask one question: is the fear only in stocks, or in bonds too? A dip is clean when the VIX is at least one standard deviation more stretched than MOVE, and oil is below its level at the last S&P 500 high.
            Since 1992 the index, when 3% or more below its high, gained {plain(d.clean6)} in six months on clean days and {plain(d.other6)} on all others. After a breadth thrust the question is not needed. Plan with half the historical edge.
            <br />The bands are the 63 sessions of an open window. The line on top wears the colour of the tier that a BTD trigger gets in it: tier 1 after a thrust, tier 2 after a panic if the dip is clean. The strip at the bottom marks clean days. The size of a dot is the size of the purchase.
          </>}>
            <WindowChart dates={z(s.dates)} spx={z(s.spx)} win={z(s.win)} gap={z(s.gap)} oil={z(s.oil)} marks={marks} need={data.rule.gapMin} />
            <ZoomSlider totalCount={s.dates.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={s.dates} />
          </Section>
          <Section title="What history says, and what to do" sub="S&P 500 return from the next close, average 1992 to 2026">
            <Table names={["Tier", "A year", ...cols.map((c) => c[0]), narrow ? "Up 6M" : "Up after 6M", "Worst 6M"]}>
              {data.study.tiers.map((r) => { const lit = data.now.tierToday === r.tier ? "lit" : undefined; return (
                <Fragment key={r.tier}>
                  <tr className={lit} style={wear(BUYS.includes(r.tier) ? TIER_COLOR[r.tier] : TL.text)}>
                    <th scope="row" className={TIER_COLOR[r.tier] && "lit"} style={{ whiteSpace: "nowrap" }}>{r.tier ? `${r.tier} ` : ""}{TIERS[r.tier].name}</th>
                    <td className="r">{r.perYear.toFixed(1)}</td>
                    {cols.map(([, k]) => <td key={k} className={`r ${tone(r[k])}`}>{pct(r[k])}</td>)}
                    <td className="r up">{pc(r.up6)}</td>
                    <td className={`r ${tone(r.worst6)}`}>{pct(r.worst6)}</td>
                  </tr>
                  <tr className="plain"><td colSpan={cols.length + 4} className="dim" style={{ lineHeight: 1.45 }}><div className="tl-stay">{r.what}. <span className="tl-text">{TIERS[r.tier].act}</span></div></td></tr>
                </Fragment>
              ); })}
            </Table>
          </Section>
        </div>
        <div className="tl-stack">
          {!narrow && today}
          <Section title="Stress gauges behind the panic day" aside={<span className="tl-sub">Value of extreme, five-year percentile. Open a row for its history</span>}>
            <div>{data.gauges.map((g, i) => <GaugeRow key={g.id} num={i + 1} g={g} data={data} />)}</div>
          </Section>
        </div>
      </div>
    </>
  );
}

function HistoryView({ data }) {
  const names = Object.keys(FILTERS);
  const [only, setOnly] = useState(names[0]);
  const rows = data.events.filter((r) => FILTERS[only].includes(r.tier));
  const avg = (k, t) => { const v = data.events.filter((r) => t.includes(r.tier)).map((r) => r[k]).filter((x) => x != null); return v.length ? { m: v.reduce((a, c) => a + c, 0) / v.length, up: v.filter((x) => x > 0).length / v.length, n: v.length } : { m: null, up: null, n: 0 }; };
  const a = avg("3M", BUYS), b = avg("6M", BUYS), c = avg("6M", [4]), d = avg("6M", [0]);
  return (
    <div className="tl-stack tl-first">
      <Stats min={170}>
        <Stat label="All purchases, after 6M" value={pct(b.m)} tone="lit" sub={`${pc(b.up)} higher`} />
        <Stat label="All purchases, after 3M" value={pct(a.m)} sub={`${a.n} signals since 1992, ${pc(a.up)} higher`} />
        <Stat label="Tier 4 alone, after 6M" value={pct(c.m)} sub={`${c.n} clean dips, ${pc(c.up)} higher`} />
        <Stat label="Skipped dips, after 6M" value={pct(d.m)} sub={`${d.n} dips, ${pc(d.up)} higher`} />
        <Stat label="Any day, after 6M" value={pct(data.baseline["6M"])} tone="dim" sub="Average since 1992" />
      </Stats>
      <Section title="Every signal" sub={`${rows.length} shown`} aside={<Segmented ariaLabel="Which signals" options={names} value={only} onChange={setOnly} />}
        note="Signals before 2006 come from the study, later ones are calculated here every day. A stand-in replaces the BTD trigger before March 2001. Returns count from the close of the next session.">
        <Table tight names={["Date", "S&P 500", "Below high", "Event", "Window", "Fear gap", "Oil since high", "Clean", "Tier", ...H_KEYS]} left={["Event", "Window", "Clean", "Tier"]}>
          {rows.slice().reverse().map((r) => (
            <tr key={`${r.date}${r.kind}`} className="rail" style={{ whiteSpace: "nowrap", "--code": TIER_COLOR[r.tier] }}>
              <th scope="row">{day(r.date)}</th>
              <td className="r">{num(r.spx)}</td>
              <td className="r">{pct(r.belowHigh)}</td>
              <td title={(r.gauges || []).join(", ")}>{eventName(r.kind)}{r.panic && r.tier !== 5 ? " and panic" : ""}</td>
              <td className={r.window ? "up" : "dim"}>{r.window ? cap(r.window) : "Closed"}</td>
              <td className={`r ${r.gap >= 1 ? "up" : "down"}`}>{r.gap == null ? "—" : r.gap.toFixed(1)}</td>
              <td className={`r ${r.oil < 0 ? "up" : "down"}`}>{pct(r.oil, 0)}</td>
              <td><Signal kind={r.clean ? "on" : "off"}>{r.clean ? "Yes" : "No"}</Signal></td>
              <td className={TIER_COLOR[r.tier] ? "lit" : BUYS.includes(r.tier) ? "up" : "dim"} style={wear(TIER_COLOR[r.tier])}>{BUYS.includes(r.tier) ? `${r.tier} ` : ""}{TIERS[r.tier].name}</td>
              {H_KEYS.map((k) => <td key={k} className={`r ${tone(r[k])}`}>{pct(r[k])}</td>)}
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Backtest: the purchases of the Signals tab, held for a fixed time
// ═══════════════════════════════════════════════════════════════
const tierName = (t) => `${BUYS.includes(t.tier) ? `Tier ${t.tier} ` : ""}${TIERS[t.tier].name}`, tierColor = (t) => TIER_COLOR[t.tier];
const TIER_PICKS = [["ALL", "All", BUYS], ["1-2", "1 and 2", [1, 2]], ["1", "1", [1]], ["2", "2", [2]], ["3", "3", [3]], ["4", "4", [4]], ["SKIP", "Skipped", [0]]];
const TRADE_COLUMNS = [
  ["Tier", (t) => <span className={TIER_COLOR[t.tier] ? "tl-lit" : BUYS.includes(t.tier) ? "tl-text" : "tl-quiet"} style={wear(TIER_COLOR[t.tier])}>{BUYS.includes(t.tier) ? `${t.tier} ` : ""}{TIERS[t.tier].name}</span>],
  ["Event", (t) => eventName(t.kind)],
];
function WindowBacktest({ data }) {
  const picks = useMemo(() => TIER_PICKS.map(([value, label, tiers]) => [value, label, data.events.filter((e) => tiers.includes(e.tier))]), [data]);
  return <BacktestView dates={data.series.dates} spx={data.series.spx} since={data.study.since} pickLabel="Tier" picks={picks} first="ALL" nameOf={tierName} colorOf={tierColor} columns={TRADE_COLUMNS}
    about="A trade is every purchase signal of this page since 1992, tier 1 to 4; every one is bought with the whole amount, whatever its tier. Skipped shows what the dips this page leaves out would have done." />;
}

const VROWS = ["VIX > +5", "0 to +5", "-5 to 0", "VIX < -5"], VCOLS = ["MOVE < -15", "-15 to 0", "0 to +15", "MOVE > +15"];
function MoveMap({ data }) {
  const m = data.now.macro, dv = m.vix - m.vixMean, dm = m.move - m.moveMean;
  const r0 = dv > 5 ? 0 : dv > 0 ? 1 : dv > -5 ? 2 : 3, c0 = dm > 15 ? 3 : dm > 0 ? 2 : dm > -15 ? 1 : 0;
  const cell = Object.fromEntries(data.study.cells.map((c) => [`${c.row}|${c.col}`, c]));
  return (
    <div className="tl-scroll">
      <table className="tl-table" style={{ borderCollapse: "separate", borderSpacing: 3, minWidth: 560, tableLayout: "fixed" }}>
        <thead><tr><th style={{ width: 104 }} />{["MOVE more than 15 below", "0 to 15 below", "0 to 15 above", "more than 15 above"].map((h) => <th key={h} scope="col" className="c">{h}</th>)}</tr></thead>
        <tbody>{VROWS.map((r, i) => (
          <tr key={r}>
            <th scope="row" className="dim" style={{ width: 104, border: 0, fontSize: 13, verticalAlign: "middle" }}>{["VIX more than 5 above", "0 to 5 above", "0 to 5 below", "more than 5 below"][i]}</th>
            {VCOLS.map((c, j) => { const q = cell[`${r}|${c}`], here = i === r0 && j === c0; return (
              <td key={c} title={`${q.days} days in ${q.spells} separate spells`} style={{ textAlign: "center", padding: "9px 6px", border: 0, borderRadius: 5, background: here ? TL.light : slate(Math.max(0.02, Math.min(0.72, (q.mean - 0.02) * 2.9))), color: here ? TL.ink : TL.text }}>
                <div style={{ fontSize: 17, lineHeight: 1.15, fontWeight: 760 }}>{pct(q.mean, 0)}</div>
                <div style={{ fontSize: 12.5, fontWeight: 540, opacity: 0.88 }}>{pc(q.up)} up, {q.spells} spells{here ? ", now" : ""}</div>
              </td>); })}
          </tr>))}</tbody>
      </table>
    </div>
  );
}

function FindingsView({ data }) {
  const S = data.study, [since, setSince] = useState("SINCE 1992"), narrow = useNarrow();
  const rows = since === "SINCE 1992" ? S.compare : S.since2016, big = Math.max(...S.sameVix.map((q) => Math.max(q.calm6, q.wild6)));
  const bar = (v, c) => <span aria-hidden="true" style={{ display: "inline-block", width: narrow ? 34 : 104, height: 8, background: TL.grid, marginRight: 10, verticalAlign: "0.02em" }}><span style={{ display: "block", height: "100%", width: `${Math.max(0, v) / big * 100}%`, background: c }} /></span>;
  const vixName = { "VIX below its mean": "VIX below its average", "VIX 0 to 1 sd above": "0 to 1 deviations above", "VIX 1 to 2 sd above": "1 to 2 above", "VIX more than 2 sd above": "more than 2 above", "VIX 1 sd or more above": "1 or more above, together" };
  return (
    <div className="tl-cols tl-first" style={{ "--cols": "minmax(0, 1fr) minmax(0, 1fr)" }}>
      <div className="tl-stack">
        <Section title="The same VIX, calm or nervous bonds" sub="Dips since 1992, S&P 500 after six months" note={<><b>What it means.</b> A high VIX alone is not a reason to buy. With calm bonds it was followed by strong gains, with nervous bonds by almost none. This is what the fear gap measures.</>}>
          <Table names={narrow ? ["VIX", "Calm bonds", "Nervous bonds"] : ["VIX on the day of the dip", "Calmer half of MOVE", "More nervous half"]} left={["Calmer half of MOVE", "More nervous half", "Calm bonds", "Nervous bonds"]}>
            {S.sameVix.map((q) => (
              <tr key={q.vix}>
                <th scope="row">{vixName[q.vix] || q.vix}</th>
                <td>{bar(q.calm6, TL.light)}<b>{pct(q.calm6)}</b>, {pc(q.calmUp)} up</td>
                <td className="dim">{bar(q.wild6, TL.g2)}<b>{pct(q.wild6)}</b>, {pc(q.wildUp)} up</td>
              </tr>))}
          </Table>
        </Section>
        <Section title="VIX and MOVE against their three-year averages" sub="S&P 500 in the following year, days since 1992" note="In index points; the lit box is today. Days next to each other share their returns, so count the spells, not the days. Only two of the 16 boxes differ reliably from all other days: the direction is what counts.">
          <MoveMap data={data} />
        </Section>
        <Section title="Small pullbacks" sub="First close at each distance below the high, six months later">
          <Table names={["Pullback", "Clean", "Up", "Cases", "Not clean", "Up ", "Cases "]}>
            {S.pullbacks.map((q) => (
              <tr key={q.d}>
                <th scope="row">{q.d}</th>
                <td className="r lit">{pct(q.clean.m6)}</td><td className="r">{pc(q.clean.up)}</td><td className="r dim">{q.clean.n}</td>
                <td className="r">{pct(q.other.m6)}</td><td className="r">{pc(q.other.up)}</td><td className="r dim">{q.other.n}</td>
              </tr>))}
          </Table>
        </Section>
      </div>
      <Section title="Against the alternatives" sub="S&P 500 return from the next close" aside={<Segmented ariaLabel="Period" options={[["SINCE 1992", "Since 1992"], ["SINCE 2016", "Since 2016"]]} value={since} onChange={setSince} />}>
        <Table names={["Buying on", "A year", "1M", "3M", "6M", "1Y", "Up after 6M", "Worst 6M"]}>
          {rows.map((r) => (
            <tr key={r.name} className={r.name.startsWith("This page") ? "lit" : undefined}>
              <th scope="row">{r.name}</th>
              <td className="r">{r.name === "Any day" ? "—" : r.perYear.toFixed(1)}</td>
              {["m1", "m3", "m6", "m12"].map((k) => <td key={k} className={`r ${tone(r[k])}`}>{pct(r[k])}</td>)}
              <td className="r up">{pc(r.up6)}</td>
              <td className={`r ${tone(r.worst6)}`}>{pct(r.worst6)}</td>
            </tr>))}
        </Table>
        <Note style={{ marginTop: 18 }}>
          <b>What did not work.</b> Fed liquidity, the yield curve, credit spreads, bank lending and the Chicago Fed index changed direction after 2015. Of 21 macro features that looked good up to 2015, 11 kept their direction, which is a coin toss. Machine learning, regime models and a seven-question score were no more reliable than the plain fear gap.
        </Note>
        <Note>
          <b>How far to trust it.</b> The two conditions were combined after the test years had been seen. Among 5,670 rules, luck alone would produce one this good in 31 of 100 tries. Clean dips outside the window come about once a year, so proof will be slow. Since 2016 this page gives more signals than the old window, not higher returns.
          Drop the rule if 4 or more of the next 10 clean episodes are down after six months.
        </Note>
        <Note>
          <b>Two notes.</b> The study used 16 stress gauges for the panic day, this page the 11 that are updated daily; 147 of the 150 purchases since 2006 have the same tier in both. The study also grades clean dips by growth news, which has no free daily source and is not shown here. Study of {day(S.asOf)}.
        </Note>
      </Section>
    </div>
  );
}

async function getWindow(force) {
  const res = await fetch(force ? `/api/window?t=${Date.now()}` : "/api/window", force ? { cache: "no-store" } : undefined);
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

export default function BuyWindow() {
  const { data, error, refreshing, load } = useLatest(getWindow);
  const [subTab, setSubTab] = useState(TABS[0]);
  const w = data?.now, v = data && verdict(data);
  return (
    <div className="tl-app">
      <Header
        title="Buy window"
        state={w && <>
          <Coded color={v.color}><Pill kind={v.kind}>{v.head}</Pill></Coded>
          <span>Fear gap <b>{fmt(w.macro.gap)}</b></span>
          <span>Window <b>{w.open ? `open, ${w.sessionsLeft} left` : "closed"}</b></span>
          <span>Last signal <b>{w.lastBuy ? <>{day(w.lastBuy.date)}, <span style={{ color: TIER_COLOR[w.lastBuy.tier] }}>tier {w.lastBuy.tier}</span></> : "—"}</b></span>
          <span>As of <b>{day(data.asOf)}</b></span>
        </>}
        tabs={[["LIVE", "Live"], ["SIGNALS", "Signals"], ["BACKTEST", "Backtest"], ["FINDINGS", "Findings"]]} tab={subTab} onTab={setSubTab}
        updated={data?.computedAt} onRefresh={() => load(true)} refreshing={refreshing}
      />
      <main className="tl-main">
        {error ? <Failure onRetry={() => load(true)}>The data service answered: {error}</Failure>
          : !data ? <Loading>Fetching the signals and the stress gauges</Loading>
          : subTab === TABS[0] ? <LiveView data={data} /> : subTab === TABS[1] ? <HistoryView data={data} /> : subTab === TABS[2] ? <WindowBacktest data={data} /> : <FindingsView data={data} />}
      </main>
      <Footer>Barchart, CBOE, FRED and EIA. Research on past prices, not advice.</Footer>
    </div>
  );
}
